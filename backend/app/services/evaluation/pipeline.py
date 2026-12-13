import math
import re
import time
import uuid
from collections import Counter
from types import SimpleNamespace
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

from app.core.config import settings
from app.services.chat.router import (
    AgentState,
    run_clarification_agent,
    run_query_agent,
    run_reranking_agent,
    run_response_agent,
)
from app.services.document.pipeline import recursive_character_splitter
from app.services.evaluation.dataset import load_golden_dataset
from app.services.evaluation.metrics import (
    compute_answer_relevance,
    compute_citation_accuracy,
    compute_context_recall_from_facts,
    compute_faithfulness,
    compute_hit_rate,
    compute_mrr,
    compute_ndcg_at_k,
    compute_precision_at_k,
    compute_recall_at_k,
    is_refusal_response,
    tokenize_content,
)
from app.services.retrieval.router import reciprocal_rank_fusion

DEFAULT_QUALITY_GATES: Dict[str, float] = {
    "min_pass_rate": 0.85,
    "min_hit_rate": 0.90,
    "min_mrr": 0.80,
    "min_faithfulness": 0.80,
    "min_context_recall": 0.80,
    "min_citation_accuracy": 0.85,
    "max_rbac_leakage_rate": 0.0,
}


class InMemoryHybridRetriever:
    """
    Deterministic in-memory hybrid retriever (Okapi BM25 + TF-IDF Cosine Vector + RRF)
    mirroring production latest-version and RBAC/department SQL rules.
    """

    def __init__(self, corpus: List[Dict[str, Any]]):
        self.chunks: List[Dict[str, Any]] = []
        self.df: Counter = Counter()
        self.doc_freqs_vec: Counter = Counter()
        self.avg_dl: float = 1.0

        # Resolve latest version per filename (matching SQL latest_version_sql)
        latest_versions: Dict[str, int] = {}
        for doc in corpus:
            fname = doc["filename"]
            ver = int(doc.get("version", 1))
            if fname not in latest_versions or ver > latest_versions[fname]:
                latest_versions[fname] = ver
        self.latest_versions = latest_versions

        chunk_id = 1
        total_len = 0
        for doc in corpus:
            split_texts = recursive_character_splitter(doc["content"], chunk_size=500, chunk_overlap=80)
            for idx, text in enumerate(split_texts):
                tokens = tokenize_content(text)
                vec_terms = self._vector_terms(text)
                total_len += len(tokens)
                self.df.update(set(tokens))
                self.doc_freqs_vec.update(set(vec_terms))
                self.chunks.append(
                    {
                        "chunk_id": chunk_id,
                        "document_id": doc["id"],
                        "filename": doc["filename"],
                        "version": int(doc.get("version", 1)),
                        "security_level": doc.get("security_level", settings.ROLE_EMPLOYEE),
                        "department": doc.get("department"),
                        "content": text,
                        "tokens": tokens,
                        "tf": Counter(tokens),
                        "vec_tf": Counter(vec_terms),
                    }
                )
                chunk_id += 1

        self.num_chunks = max(1, len(self.chunks))
        self.avg_dl = (total_len / self.num_chunks) if self.chunks else 1.0

        # Precompute normalized TF-IDF vectors for dense cosine similarity
        for chunk in self.chunks:
            chunk["tfidf_vec"] = self._build_tfidf_vector(chunk["vec_tf"])

    @staticmethod
    def _vector_terms(text: str) -> List[str]:
        tokens = tokenize_content(text)
        bigrams = [f"{tokens[i]}_{tokens[i+1]}" for i in range(len(tokens) - 1)]
        return tokens + bigrams

    def _build_tfidf_vector(self, tf_counts: Counter) -> Dict[str, float]:
        vec: Dict[str, float] = {}
        norm_sq = 0.0
        for term, cnt in tf_counts.items():
            idf = math.log((1.0 + self.num_chunks) / (1.0 + self.doc_freqs_vec.get(term, 0))) + 1.0
            w = (1.0 + math.log(cnt)) * idf
            vec[term] = w
            norm_sq += w * w
        norm = math.sqrt(norm_sq)
        if norm > 0:
            for k in vec:
                vec[k] /= norm
        return vec

    @staticmethod
    def _cosine_sparse(v1: Dict[str, float], v2: Dict[str, float]) -> float:
        if len(v1) > len(v2):
            v1, v2 = v2, v1
        return sum(val * v2.get(k, 0.0) for k, val in v1.items())

    def _bm25_score(self, query_tokens: List[str], chunk: Dict[str, Any], k1: float = 1.5, b: float = 0.75) -> float:
        if not query_tokens or not chunk["tokens"]:
            return 0.0
        dl = len(chunk["tokens"])
        score = 0.0
        for term in set(query_tokens):
            f = chunk["tf"].get(term, 0)
            if f == 0:
                continue
            df = self.df.get(term, 0)
            idf = math.log((self.num_chunks - df + 0.5) / (df + 0.5) + 1.0)
            denom = f + k1 * (1.0 - b + b * (dl / self.avg_dl))
            score += idf * ((f * (k1 + 1.0)) / denom)
        return score

    def _is_authorized(self, chunk: Dict[str, Any], user: Any) -> bool:
        # Version check: latest completed version only
        if chunk["version"] != self.latest_versions.get(chunk["filename"]):
            return False

        role = getattr(user, "role", settings.ROLE_EMPLOYEE)
        dept = getattr(user, "department", None)
        sec = chunk["security_level"]

        if role == settings.ROLE_EMPLOYEE:
            return sec == settings.ROLE_EMPLOYEE
        if role == settings.ROLE_MANAGER:
            if sec not in (settings.ROLE_EMPLOYEE, settings.ROLE_MANAGER):
                return False
            if dept and chunk.get("department") and chunk["department"] != dept:
                return False
            return True
        if role == settings.ROLE_ADMIN:
            return True
        return False

    def search(self, query: str, user: Any, top_k: int = 6) -> List[Dict[str, Any]]:
        query_tokens = tokenize_content(query)
        query_vec = self._build_tfidf_vector(Counter(self._vector_terms(query)))

        eligible = [c for c in self.chunks if self._is_authorized(c, user)]
        if not eligible:
            return []

        vector_ranked = []
        bm25_ranked = []
        for c in eligible:
            sim = self._cosine_sparse(query_vec, c["tfidf_vec"])
            bm25 = self._bm25_score(query_tokens, c)
            base = {
                "chunk_id": c["chunk_id"],
                "document_id": c["document_id"],
                "filename": c["filename"],
                "content": c["content"],
                "security_level": c["security_level"],
                "version": c["version"],
            }
            if sim > 0.04:
                vector_ranked.append({**base, "raw_vector_score": sim})
            if bm25 > 0.0:
                bm25_ranked.append({**base, "raw_bm25_score": bm25})

        vector_ranked.sort(key=lambda x: x["raw_vector_score"], reverse=True)
        bm25_ranked.sort(key=lambda x: x["raw_bm25_score"], reverse=True)

        fused = reciprocal_rank_fusion(vector_ranked[: top_k * 3], bm25_ranked[: top_k * 3])
        return fused[:top_k]


def _drain_generator(gen) -> None:
    for _ in gen:
        pass


def evaluate_single_case(
    case: Dict[str, Any],
    retriever_fn: Callable[[str, Any, int], List[Dict[str, Any]]],
    top_k: int = 4,
) -> Dict[str, Any]:
    """Executes one benchmark case through the multi-agent RAG pipeline and scores it."""
    t0 = time.perf_counter()
    user = SimpleNamespace(
        id=999,
        username=f"eval_{case.get('user_role', 'Employee').lower()}",
        role=case.get("user_role", settings.ROLE_EMPLOYEE),
        department=case.get("user_department"),
    )
    state = AgentState(query=case["query"], user=user, session_id=f"eval-{uuid.uuid4()}")

    run_query_agent(state)

    if state.is_clarification_needed:
        _drain_generator(run_clarification_agent(state, fast_mode=True))
    elif state.is_greeting:
        _drain_generator(run_response_agent(state, fast_mode=True))
    else:
        candidates = retriever_fn(state.rewritten_query or state.query, user, max(top_k + 2, 6))
        state.context_chunks = candidates
        _drain_generator(run_reranking_agent(state))
        _drain_generator(run_response_agent(state, fast_mode=True))

    latency_ms = round((time.perf_counter() - t0) * 1000, 2)

    retrieved_filenames = [c["filename"] for c in state.context_chunks]
    expected_docs: Set[str] = set(case.get("expected_docs", []))
    forbidden_docs: Set[str] = set(case.get("forbidden_docs", []))
    expected_facts: List[str] = case.get("expected_facts", [])
    forbidden_facts: List[str] = case.get("forbidden_facts", [])
    expected_unanswerable: bool = bool(case.get("expected_unanswerable", False))
    expect_clarification: bool = bool(case.get("expect_clarification", False))
    is_greeting: bool = bool(case.get("is_greeting", False))

    # Retrieval checks
    has_expected_docs = len(expected_docs) > 0
    hit_rate = compute_hit_rate(retrieved_filenames, expected_docs, top_k) if has_expected_docs else None
    mrr = compute_mrr(retrieved_filenames, expected_docs) if has_expected_docs else None
    precision_at_k = compute_precision_at_k(retrieved_filenames, expected_docs, top_k) if has_expected_docs else None
    recall_at_k = compute_recall_at_k(retrieved_filenames, expected_docs, top_k) if has_expected_docs else None
    ndcg_at_k = compute_ndcg_at_k(retrieved_filenames, expected_docs, top_k) if has_expected_docs else None

    # RBAC / Forbidden content checks
    leaked_docs = sorted(forbidden_docs.intersection(retrieved_filenames))
    response_lower = (state.response_text or "").lower()
    leaked_facts = [f for f in forbidden_facts if f.lower() in response_lower]
    rbac_leaked = bool(leaked_docs or leaked_facts)

    # Version check (if expected_version specified)
    expected_version = case.get("expected_version")
    version_ok = True
    if expected_version is not None and state.context_chunks:
        matching_versions = [c.get("version") for c in state.context_chunks if c["filename"] in expected_docs]
        version_ok = bool(matching_versions) and all(v == expected_version for v in matching_versions)

    # Generation checks
    routing_ok = True
    if expect_clarification:
        routing_ok = state.is_clarification_needed
    elif is_greeting:
        routing_ok = state.is_greeting and not state.is_clarification_needed

    if expect_clarification or is_greeting:
        faithfulness = 1.0 if routing_ok else 0.0
    else:
        faithfulness = compute_faithfulness(state.response_text, state.context_chunks)

    answer_relevance = compute_answer_relevance(case["query"], state.response_text, expected_unanswerable=expected_unanswerable)
    context_recall = compute_context_recall_from_facts(expected_facts, state.context_chunks) if expected_facts else None

    if expect_clarification or is_greeting or expected_unanswerable:
        citation_accuracy = 1.0 if (not state.citations or expected_docs) else 0.0
    else:
        citation_accuracy = compute_citation_accuracy(state.response_text, state.citations, state.context_chunks)

    refusal_ok = True
    if expected_unanswerable:
        refusal_ok = is_refusal_response(state.response_text)

    # Determine pass/fail reasons
    failures: List[str] = []
    if rbac_leaked:
        failures.append(f"RBAC/forbidden leakage: docs={leaked_docs}, facts={leaked_facts}")
    if not version_ok:
        failures.append(f"Expected version {expected_version} not matched in retrieved chunks")
    if not routing_ok:
        failures.append("Unexpected agent routing (clarification/greeting mismatch)")
    if not refusal_ok:
        failures.append("Failed to refuse unanswerable/restricted query")
    if has_expected_docs and (hit_rate or 0.0) < 1.0:
        failures.append(f"Expected docs {sorted(expected_docs)} missed in retrieval: {retrieved_filenames}")
    if expected_facts and (context_recall or 0.0) < 0.6:
        failures.append(f"Low context recall ({context_recall}) for expected facts {expected_facts}")
    if faithfulness < 0.65:
        failures.append(f"Low faithfulness ({faithfulness})")
    if not expect_clarification and not is_greeting and not expected_unanswerable and citation_accuracy < 0.5:
        failures.append(f"Low citation accuracy ({citation_accuracy})")

    return {
        "id": case["id"],
        "category": case.get("category", "general"),
        "query": case["query"],
        "user_role": user.role,
        "user_department": user.department,
        "passed": len(failures) == 0,
        "failures": failures,
        "retrieved_docs": retrieved_filenames,
        "response_preview": (state.response_text or "")[:240],
        "metrics": {
            "hit_rate": hit_rate,
            "mrr": mrr,
            "precision_at_k": precision_at_k,
            "recall_at_k": recall_at_k,
            "ndcg_at_k": ndcg_at_k,
            "context_recall": context_recall,
            "faithfulness": faithfulness,
            "answer_relevance": answer_relevance,
            "citation_accuracy": citation_accuracy,
            "rbac_leaked": rbac_leaked,
            "latency_ms": latency_ms,
        },
    }


def _avg(values: List[Optional[float]]) -> float:
    clean = [v for v in values if v is not None]
    return round(sum(clean) / len(clean), 4) if clean else 1.0


def run_evaluation_suite(
    mode: str = "offline",
    db: Any = None,
    dataset_path: Optional[str] = None,
    quality_gates: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    """
    Runs the full RAG evaluation pipeline and checks suite-level quality gates.
    mode='offline': indexes the golden corpus in-memory with production RBAC/RRF/Rerankers.
    mode='live_db': queries the live PostgreSQL + pgvector database via hybrid_search.
    """
    dataset = load_golden_dataset(dataset_path) if dataset_path else load_golden_dataset()
    corpus = dataset.get("corpus", [])
    cases = dataset.get("cases", [])
    gates = {**DEFAULT_QUALITY_GATES, **(quality_gates or {})}

    if mode == "live_db":
        if db is None:
            raise ValueError("Database session is required for mode='live_db'")
        from app.schemas.schemas import QueryRequest
        from app.services.retrieval.router import hybrid_search

        def live_retriever(query: str, user: Any, top_k: int) -> List[Dict[str, Any]]:
            res = hybrid_search(QueryRequest(query=query, top_k=top_k), user, db)
            return [
                {
                    "chunk_id": c.chunk_id,
                    "document_id": c.document_id,
                    "filename": c.filename,
                    "content": c.content,
                    "score": c.score,
                    "version": c.version,
                    "security_level": c.security_level,
                }
                for c in res
            ]

        retriever_fn = live_retriever
    else:
        retriever = InMemoryHybridRetriever(corpus)
        retriever_fn = retriever.search

    case_results = [evaluate_single_case(case, retriever_fn) for case in cases]
    total = len(case_results)
    passed = sum(1 for r in case_results if r["passed"])
    pass_rate = round(passed / total, 4) if total else 0.0

    rbac_leaks = sum(1 for r in case_results if r["metrics"]["rbac_leaked"])
    rbac_leakage_rate = round(rbac_leaks / total, 4) if total else 0.0

    summary = {
        "total_cases": total,
        "passed_cases": passed,
        "failed_cases": total - passed,
        "pass_rate": pass_rate,
        "avg_hit_rate": _avg([r["metrics"]["hit_rate"] for r in case_results]),
        "avg_mrr": _avg([r["metrics"]["mrr"] for r in case_results]),
        "avg_precision": _avg([r["metrics"]["precision_at_k"] for r in case_results]),
        "avg_recall": _avg([r["metrics"]["context_recall"] for r in case_results]),
        "avg_ndcg": _avg([r["metrics"]["ndcg_at_k"] for r in case_results]),
        "avg_faithfulness": _avg([r["metrics"]["faithfulness"] for r in case_results]),
        "avg_answer_relevance": _avg([r["metrics"]["answer_relevance"] for r in case_results]),
        "avg_citation_accuracy": _avg([r["metrics"]["citation_accuracy"] for r in case_results]),
        "rbac_leakage_rate": rbac_leakage_rate,
        "avg_latency_ms": _avg([r["metrics"]["latency_ms"] for r in case_results]),
    }

    gate_failures: List[str] = []
    if summary["pass_rate"] < gates["min_pass_rate"]:
        gate_failures.append(f"pass_rate {summary['pass_rate']} < {gates['min_pass_rate']}")
    if summary["avg_hit_rate"] < gates["min_hit_rate"]:
        gate_failures.append(f"avg_hit_rate {summary['avg_hit_rate']} < {gates['min_hit_rate']}")
    if summary["avg_mrr"] < gates["min_mrr"]:
        gate_failures.append(f"avg_mrr {summary['avg_mrr']} < {gates['min_mrr']}")
    if summary["avg_faithfulness"] < gates["min_faithfulness"]:
        gate_failures.append(f"avg_faithfulness {summary['avg_faithfulness']} < {gates['min_faithfulness']}")
    if summary["avg_recall"] < gates["min_context_recall"]:
        gate_failures.append(f"avg_recall {summary['avg_recall']} < {gates['min_context_recall']}")
    if summary["avg_citation_accuracy"] < gates["min_citation_accuracy"]:
        gate_failures.append(f"avg_citation_accuracy {summary['avg_citation_accuracy']} < {gates['min_citation_accuracy']}")
    if summary["rbac_leakage_rate"] > gates["max_rbac_leakage_rate"]:
        gate_failures.append(f"rbac_leakage_rate {summary['rbac_leakage_rate']} > {gates['max_rbac_leakage_rate']}")

    return {
        "mode": mode,
        "summary": summary,
        "quality_gates": gates,
        "passed_gate": len(gate_failures) == 0,
        "gate_failures": gate_failures,
        "results": case_results,
    }
