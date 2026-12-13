"""CLI runner for the Enterprise-RAG end-to-end evaluation pipeline."""

import argparse
import json
import os
import sys

# Ensure backend package is importable regardless of cwd
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(BACKEND_DIR)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.services.evaluation.pipeline import run_evaluation_suite


def main() -> int:
    parser = argparse.ArgumentParser(description="Run Enterprise-RAG evaluation pipeline.")
    parser.add_argument(
        "--mode",
        choices=["offline", "live_db"],
        default="offline",
        help="Evaluation mode: 'offline' (golden in-memory corpus) or 'live_db' (PostgreSQL).",
    )
    parser.add_argument(
        "--dataset",
        default=None,
        help="Optional path to custom golden dataset JSON.",
    )
    parser.add_argument(
        "--output",
        default=os.path.join(ROOT_DIR, "evals", "last_report.json"),
        help="Path to write JSON evaluation report.",
    )
    args = parser.parse_args()

    db = None
    if args.mode == "live_db":
        from app.core.database import SessionLocal
        db = SessionLocal()

    try:
        report = run_evaluation_suite(mode=args.mode, db=db, dataset_path=args.dataset)
    finally:
        if db is not None:
            db.close()

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    s = report["summary"]
    print("\n=== Enterprise-RAG Evaluation Report ===")
    print(f"Mode               : {report['mode']}")
    print(f"Cases Passed       : {s['passed_cases']} / {s['total_cases']} ({s['pass_rate'] * 100:.1f}%)")
    print(f"Hit@K              : {s['avg_hit_rate']:.2f}")
    print(f"MRR                : {s['avg_mrr']:.2f}")
    print(f"Precision@K        : {s['avg_precision']:.2f}")
    print(f"Context Recall     : {s['avg_recall']:.2f}")
    print(f"Faithfulness       : {s['avg_faithfulness']:.2f}")
    print(f"Answer Relevance   : {s['avg_answer_relevance']:.2f}")
    print(f"Citation Accuracy  : {s['avg_citation_accuracy']:.2f}")
    print(f"RBAC Leakage Rate  : {s['rbac_leakage_rate']:.2f}")
    print(f"Avg Latency        : {s['avg_latency_ms']:.2f} ms")
    print(f"Quality Gate       : {'PASS' if report['passed_gate'] else 'FAIL'}")

    if report["gate_failures"]:
        print("Gate Failures:")
        for gf in report["gate_failures"]:
            print(f"  - {gf}")

    print("\nPer-Case Results:")
    for r in report["results"]:
        status = "PASS" if r["passed"] else "FAIL"
        m = r["metrics"]
        print(
            f"  [{status}] {r['id']} ({r['category']}) | "
            f"faith={m['faithfulness']} rel={m['answer_relevance']} "
            f"cite={m['citation_accuracy']} leak={m['rbac_leaked']}"
        )
        for err in r["failures"]:
            print(f"         -> {err}")

    print(f"\nSaved full JSON report to: {args.output}")
    return 0 if report["passed_gate"] else 1


if __name__ == "__main__":
    sys.exit(main())
