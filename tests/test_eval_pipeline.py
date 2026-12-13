from types import SimpleNamespace
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.models.models import User
from app.services.auth.router import get_current_user
from app.services.chat.router import AgentState, router as chat_router, rerank_chunks, run_query_agent
from app.services.evaluation.metrics import (
    compute_citation_accuracy,
    compute_faithfulness,
    compute_hit_rate,
    compute_mrr,
    compute_ndcg_at_k,
    compute_online_rag_metrics,
    compute_precision_at_k,
    compute_recall_at_k,
)
from app.services.evaluation.pipeline import run_evaluation_suite
from app.services.evaluation.router import router as eval_router
from app.services.retrieval.router import reciprocal_rank_fusion


def test_retrieval_metrics_and_rrf():
    retrieved = ["doc_a.md", "doc_b.md", "doc_c.md"]
    relevant = {"doc_b.md", "doc_c.md"}

    assert compute_hit_rate(retrieved, relevant, k=3) == 1.0
    assert compute_mrr(retrieved, relevant) == 0.5
    assert compute_precision_at_k(retrieved, relevant, k=2) == 0.5
    assert compute_recall_at_k(retrieved, relevant, k=3) == 1.0
    assert compute_ndcg_at_k(retrieved, relevant, k=3) > 0.6

    vec = [
        {"chunk_id": 1, "raw_vector_score": 0.9, "content": "alpha"},
        {"chunk_id": 2, "raw_vector_score": 0.2, "content": "beta"},
    ]
    bm25 = [
        {"chunk_id": 2, "raw_bm25_score": 0.8, "content": "beta"},
        {"chunk_id": 1, "raw_bm25_score": 0.7, "content": "alpha"},
    ]
    fused = reciprocal_rank_fusion(vec, bm25)
    assert fused[0]["chunk_id"] == 1
    assert 0.0 < fused[1]["score"] < fused[0]["score"] <= 1.0


def test_faithfulness_distinguishes_grounded_vs_hallucinated():
    chunks = [
        {
            "filename": "hr_leave_policy.md",
            "content": "Full-time employees receive 20 days of paid annual vacation and 10 days of sick leave.",
        }
    ]
    grounded = "According to [hr_leave_policy.md], full-time employees receive 20 days of paid annual vacation."
    hallucinated = "Employees receive 99 days of vacation and a $50000 annual yacht stipend."

    assert compute_faithfulness(grounded, chunks) > 0.75
    assert compute_faithfulness(hallucinated, chunks) < 0.45

    # Empty context: honest refusal should score 1.0, fabricated claim should score 0.0
    assert compute_faithfulness("The provided context is insufficient to answer.", []) == 1.0
    assert compute_faithfulness("Employees receive 20 days of vacation.", []) == 0.0

    # Online metrics should not inflate empty retrieval to 1.0 precision/recall
    empty_metrics = compute_online_rag_metrics("What is the PTO policy?", "Context is insufficient.", [])
    assert empty_metrics["precision"] == 0.0
    assert empty_metrics["recall"] == 0.0


def test_citation_accuracy_and_reranking():
    chunks = [
        {"chunk_id": 1, "document_id": 1, "filename": "a.md", "content": "Vacation policy grants 20 days PTO.", "score": 0.6},
        {"chunk_id": 2, "document_id": 1, "filename": "a.md", "content": "Vacation policy grants 20 days PTO.", "score": 0.5},
        {"chunk_id": 3, "document_id": 2, "filename": "b.md", "content": "Cafeteria serves coffee on floor 2.", "score": 0.1},
    ]
    reranked = rerank_chunks("vacation PTO policy", chunks)
    # Deduplicated identical chunk and filtered unrelated low-score chunk
    assert len(reranked) == 1
    assert reranked[0]["chunk_id"] == 1

    citations = [{"filename": "a.md", "document_id": 1, "chunk_index": 1, "score": 0.8}]
    assert compute_citation_accuracy("According to [a.md], PTO is 20 days.", citations, chunks) == 1.0
    assert compute_citation_accuracy("According to [fake.pdf], PTO is 20 days.", citations, chunks) < 1.0


def test_query_agent_routing_and_followup_memory():
    user = SimpleNamespace(id=1, role="Employee", department="HR")

    empty_state = AgentState("", user, "s1")
    run_query_agent(empty_state)
    assert empty_state.is_clarification_needed is True

    vague_state = AgentState("policy", user, "s1")
    run_query_agent(vague_state)
    assert vague_state.is_clarification_needed is True

    followup_state = AgentState(
        "What about sick leave for it?",
        user,
        "s1",
        conversation_history=[{"role": "user", "content": "Tell me about the PTO policy"}],
    )
    run_query_agent(followup_state)
    assert followup_state.is_clarification_needed is False
    assert "PTO policy" in followup_state.rewritten_query


def test_golden_evaluation_pipeline_passes_quality_gates():
    report = run_evaluation_suite(mode="offline")
    summary = report["summary"]

    assert summary["total_cases"] == 12
    assert summary["rbac_leakage_rate"] == 0.0
    assert report["passed_gate"] is True, f"Eval gate failed: {report['gate_failures']}"
    assert summary["avg_hit_rate"] >= 0.90
    assert summary["avg_faithfulness"] >= 0.80


def test_evaluation_and_feedback_api_endpoints():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    db = TestingSessionLocal()
    admin_user = User(username="eval_admin", password_hash="x", role="Admin", department="IT")
    db.add(admin_user)
    db.commit()
    db.refresh(admin_user)

    app = FastAPI()
    app.include_router(eval_router, prefix="/api")
    app.include_router(chat_router, prefix="/api")

    def override_db():
        try:
            yield db
        finally:
            pass

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: admin_user

    client = TestClient(app)

    run_resp = client.post("/api/evaluate/run", json={"run_name": "pytest-smoke", "mode": "offline"})
    assert run_resp.status_code == 200
    body = run_resp.json()
    assert body["passed_gate"] is True
    assert body["run_id"] >= 1

    runs_resp = client.get("/api/evaluate/runs")
    assert runs_resp.status_code == 200
    assert len(runs_resp.json()) == 1
    assert runs_resp.json()[0]["run_name"] == "pytest-smoke"

    metrics_resp = client.get("/api/evaluate/metrics?days=7")
    assert metrics_resp.status_code == 200
    assert metrics_resp.json()["summary"]["total_queries"] == 0

    fb_resp = client.post(
        "/api/chat/feedback",
        json={"session_id": "sess-1", "message_id": 1, "rating": "up", "comment": "Accurate citation"},
    )
    assert fb_resp.status_code == 200
    assert fb_resp.json()["status"] == "recorded"

    db.close()
