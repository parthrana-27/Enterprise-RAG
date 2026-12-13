import datetime
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, cast, Date
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.models import ChatMessage, ChatSession, EvaluationRun, User
from app.services.auth.router import RoleChecker
from app.services.evaluation.pipeline import run_evaluation_suite
from app.core.config import settings

router = APIRouter(prefix="/evaluate", tags=["evaluation"])


class EvalRunRequest(BaseModel):
    run_name: str = "golden-rag-eval"
    mode: str = "offline"  # "offline" or "live_db"


@router.get("/metrics")
def get_evaluation_metrics(
    days: int = Query(7, description="Number of historical days to pull"),
    current_user: User = Depends(RoleChecker([settings.ROLE_MANAGER, settings.ROLE_ADMIN])),
    db: Session = Depends(get_db)
):
    """
    Returns aggregated evaluation metrics over the past N days.
    Generates daily averages for faithfulness, precision, recall, and token counts.
    """
    cutoff_date = datetime.datetime.utcnow() - datetime.timedelta(days=days)
    
    # 1. Fetch message metrics grouped by day
    results = db.query(
        cast(ChatMessage.created_at, Date).label("date"),
        func.count(ChatMessage.id).label("total_queries"),
        func.avg(ChatMessage.eval_precision).label("avg_precision"),
        func.avg(ChatMessage.eval_recall).label("avg_recall"),
        func.avg(ChatMessage.eval_faithfulness).label("avg_faithfulness"),
        func.avg(ChatMessage.latency_ms).label("avg_latency_ms"),
        func.sum(ChatMessage.token_cost).label("total_token_cost")
    ).filter(
        ChatMessage.role == "assistant",
        ChatMessage.created_at >= cutoff_date
    ).group_by(
        cast(ChatMessage.created_at, Date)
    ).order_by(
        "date"
    ).all()
    
    chart_data = []
    date_list = [datetime.date.today() - datetime.timedelta(days=x) for x in range(days)]
    date_list.reverse()
    
    results_map = {r.date: r for r in results}
    
    for d in date_list:
        if d in results_map:
            row = results_map[d]
            chart_data.append({
                "date": d.strftime("%Y-%m-%d"),
                "queries": row.total_queries,
                "precision": round(row.avg_precision or 0.0, 2),
                "recall": round(row.avg_recall or 0.0, 2),
                "faithfulness": round(row.avg_faithfulness or 0.0, 2),
                "latency_ms": round(row.avg_latency_ms or 0.0, 0),
                "cost": round(row.total_token_cost or 0.0, 5)
            })
        else:
            chart_data.append({
                "date": d.strftime("%Y-%m-%d"),
                "queries": 0,
                "precision": 0.0,
                "recall": 0.0,
                "faithfulness": 0.0,
                "latency_ms": 0.0,
                "cost": 0.0
            })
            
    # Calculate overall summary metrics
    summary = db.query(
        func.count(ChatMessage.id).label("total_queries"),
        func.avg(ChatMessage.eval_precision).label("avg_precision"),
        func.avg(ChatMessage.eval_recall).label("avg_recall"),
        func.avg(ChatMessage.eval_faithfulness).label("avg_faithfulness"),
        func.avg(ChatMessage.latency_ms).label("avg_latency_ms"),
        func.sum(ChatMessage.token_cost).label("total_token_cost")
    ).filter(
        ChatMessage.role == "assistant"
    ).first()
    
    total_q = summary.total_queries or 0
    avg_faithfulness = summary.avg_faithfulness if (total_q > 0 and summary.avg_faithfulness is not None) else 0.0
    hallucination_rate = round((1.0 - avg_faithfulness) * 100, 1) if total_q > 0 else 0.0

    return {
        "summary": {
            "total_queries": total_q,
            "avg_precision": round(summary.avg_precision or 0.0, 2),
            "avg_recall": round(summary.avg_recall or 0.0, 2),
            "avg_faithfulness": round(avg_faithfulness, 2),
            "avg_latency_ms": round(summary.avg_latency_ms or 0.0, 0),
            "total_token_cost": round(summary.total_token_cost or 0.0, 4),
            "hallucination_rate_percent": max(0.0, hallucination_rate)
        },
        "history": chart_data
    }


@router.post("/run")
def trigger_evaluation_run(
    req: EvalRunRequest,
    current_user: User = Depends(RoleChecker([settings.ROLE_MANAGER, settings.ROLE_ADMIN])),
    db: Session = Depends(get_db),
):
    """
    Executes the end-to-end RAG evaluation pipeline and persists the benchmark report.
    """
    if req.mode not in {"offline", "live_db"}:
        raise HTTPException(status_code=400, detail="mode must be 'offline' or 'live_db'")

    report = run_evaluation_suite(mode=req.mode, db=db if req.mode == "live_db" else None)
    s = report["summary"]

    eval_record = EvaluationRun(
        run_name=req.run_name,
        mode=req.mode,
        total_cases=s["total_cases"],
        passed_cases=s["passed_cases"],
        pass_rate=s["pass_rate"],
        avg_hit_rate=s["avg_hit_rate"],
        avg_mrr=s["avg_mrr"],
        avg_precision=s["avg_precision"],
        avg_recall=s["avg_recall"],
        avg_faithfulness=s["avg_faithfulness"],
        avg_answer_relevance=s["avg_answer_relevance"],
        avg_citation_accuracy=s["avg_citation_accuracy"],
        rbac_leakage_rate=s["rbac_leakage_rate"],
        avg_latency_ms=s["avg_latency_ms"],
        passed_gate=1 if report["passed_gate"] else 0,
        report_json=report,
    )
    db.add(eval_record)
    db.commit()
    db.refresh(eval_record)

    return {"run_id": eval_record.id, **report}


@router.get("/runs")
def list_evaluation_runs(
    limit: int = Query(10, ge=1, le=50),
    current_user: User = Depends(RoleChecker([settings.ROLE_MANAGER, settings.ROLE_ADMIN])),
    db: Session = Depends(get_db),
):
    """Returns historical automated evaluation suite runs."""
    runs = db.query(EvaluationRun).order_by(EvaluationRun.created_at.desc()).limit(limit).all()
    return [
        {
            "id": r.id,
            "run_name": r.run_name,
            "mode": r.mode,
            "total_cases": r.total_cases,
            "passed_cases": r.passed_cases,
            "pass_rate": r.pass_rate,
            "avg_hit_rate": r.avg_hit_rate,
            "avg_mrr": r.avg_mrr,
            "avg_precision": r.avg_precision,
            "avg_recall": r.avg_recall,
            "avg_faithfulness": r.avg_faithfulness,
            "avg_answer_relevance": r.avg_answer_relevance,
            "avg_citation_accuracy": r.avg_citation_accuracy,
            "rbac_leakage_rate": r.rbac_leakage_rate,
            "avg_latency_ms": r.avg_latency_ms,
            "passed_gate": bool(r.passed_gate),
            "created_at": r.created_at,
        }
        for r in runs
    ]
