import math
import re
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

STOPWORDS: Set[str] = {
    "a", "an", "and", "are", "as", "at", "be", "been", "being", "by", "can",
    "could", "did", "do", "does", "for", "from", "had", "has", "have", "he",
    "her", "here", "hers", "him", "his", "how", "i", "if", "in", "into", "is",
    "it", "its", "just", "may", "me", "might", "more", "most", "must", "my",
    "no", "not", "of", "on", "or", "our", "out", "over", "should", "so",
    "some", "such", "than", "that", "the", "their", "them", "then", "there",
    "these", "they", "this", "those", "to", "too", "under", "up", "us", "use",
    "was", "we", "were", "what", "when", "where", "which", "who", "will",
    "with", "would", "you", "your",
}

REFUSAL_MARKERS: Tuple[str, ...] = (
    "insufficient",
    "cannot answer",
    "can't answer",
    "could not find",
    "couldn't find",
    "do not have enough",
    "don't have enough",
    "no relevant documents",
    "not provided in the context",
    "not mentioned in the provided",
    "unable to find",
    "not contain enough information",
    "outside the provided context",
    "without context",
    "do not have access",
)

BOILERPLATE_PREFIXES: Tuple[str, ...] = (
    "based on the retrieved",
    "here is the synthesis",
    "if you need further details",
    "please review the citation",
    "[demo mode",
    "🧠",
)


def tokenize_content(text: str) -> List[str]:
    """Extracts lowercase alphanumeric content tokens excluding common stopwords."""
    if not text:
        return []
    tokens = re.findall(r"[a-z0-9]+(?:[-_.][a-z0-9]+)*", text.lower())
    return [t for t in tokens if t not in STOPWORDS and len(t) > 1]


def extract_numbers(text: str) -> Set[str]:
    """Extracts numeric literals (percentages, dollar amounts, days, versions)."""
    return set(re.findall(r"\b\d+(?:\.\d+)?%?\b", text.lower()))


def split_sentences(text: str) -> List[str]:
    """Splits a response into meaningful declarative sentences/bullets."""
    if not text:
        return []
    # Remove inline bracket citations like [hr_policy.pdf] before claim checking
    cleaned = re.sub(r"\[[^\]]+\]", "", text)
    raw_parts = re.split(r"(?<=[.!?])\s+|\n+", cleaned)
    sentences = []
    for part in raw_parts:
        s = part.strip(" -*\t\r\n")
        if len(tokenize_content(s)) < 3:
            continue
        lower = s.lower()
        if any(lower.startswith(prefix) for prefix in BOILERPLATE_PREFIXES):
            continue
        sentences.append(s)
    return sentences


def is_refusal_response(text: str) -> bool:
    """Detects whether an assistant response declines to answer due to missing/restricted context."""
    lower = (text or "").lower()
    return any(marker in lower for marker in REFUSAL_MARKERS)


# ---------------------------------------------------------------------------
# Retrieval Evaluation Metrics (Offline / Benchmark)
# ---------------------------------------------------------------------------

def compute_precision_at_k(retrieved_docs: Sequence[str], relevant_docs: Set[str], k: int) -> float:
    """Fraction of top-k retrieved documents that are relevant."""
    if k <= 0 or not retrieved_docs:
        return 0.0
    top_k = list(retrieved_docs[:k])
    hits = sum(1 for d in top_k if d in relevant_docs)
    return round(hits / len(top_k), 4)


def compute_recall_at_k(retrieved_docs: Sequence[str], relevant_docs: Set[str], k: int) -> float:
    """Fraction of all relevant documents captured in top-k retrieved documents."""
    if not relevant_docs:
        return 1.0 if not retrieved_docs else 0.0
    top_k = set(retrieved_docs[:k])
    hits = len(top_k.intersection(relevant_docs))
    return round(hits / len(relevant_docs), 4)


def compute_hit_rate(retrieved_docs: Sequence[str], relevant_docs: Set[str], k: int) -> float:
    """1.0 if at least one relevant document appears in top-k, else 0.0."""
    if not relevant_docs:
        return 1.0 if not retrieved_docs else 0.0
    return 1.0 if any(d in relevant_docs for d in retrieved_docs[:k]) else 0.0


def compute_mrr(retrieved_docs: Sequence[str], relevant_docs: Set[str]) -> float:
    """Mean Reciprocal Rank for the first relevant document in retrieved_docs."""
    if not relevant_docs:
        return 1.0 if not retrieved_docs else 0.0
    for idx, doc in enumerate(retrieved_docs, start=1):
        if doc in relevant_docs:
            return round(1.0 / idx, 4)
    return 0.0


def compute_ndcg_at_k(retrieved_docs: Sequence[str], relevant_docs: Set[str], k: int) -> float:
    """Normalized Discounted Cumulative Gain at rank k (binary relevance)."""
    if not relevant_docs:
        return 1.0 if not retrieved_docs else 0.0
    top_k = list(retrieved_docs[:k])
    seen: Set[str] = set()
    dcg = 0.0
    for i, doc in enumerate(top_k, start=1):
        if doc in relevant_docs and doc not in seen:
            seen.add(doc)
            dcg += 1.0 / math.log2(i + 1)
    ideal_hits = min(len(relevant_docs), len(top_k)) if top_k else 0
    if ideal_hits == 0:
        return 0.0
    idcg = sum(1.0 / math.log2(i + 1) for i in range(1, ideal_hits + 1))
    return round(dcg / idcg, 4) if idcg > 0 else 0.0


# ---------------------------------------------------------------------------
# Generation & Groundedness Metrics
# ---------------------------------------------------------------------------

def compute_faithfulness(response_text: str, context_chunks: List[Dict[str, Any]]) -> float:
    """
    Sentence-level claim grounding score in [0, 1].
    Each declarative claim in the response is checked against every chunk individually
    (and across the combined context) for content token and numeric alignment.
    """
    if not response_text or not response_text.strip():
        return 0.0

    if not context_chunks:
        # Refusing cleanly when there is no context is faithful; inventing facts is unfaithful.
        return 1.0 if is_refusal_response(response_text) else 0.0

    sentences = split_sentences(response_text)
    if not sentences:
        # Short greeting or pure refusal
        return 1.0

    chunk_token_sets = [set(tokenize_content(c.get("content", ""))) for c in context_chunks]
    chunk_num_sets = [extract_numbers(c.get("content", "")) for c in context_chunks]
    all_context_tokens: Set[str] = set().union(*chunk_token_sets) if chunk_token_sets else set()
    all_context_nums: Set[str] = set().union(*chunk_num_sets) if chunk_num_sets else set()

    supported_scores: List[float] = []
    for sent in sentences:
        if is_refusal_response(sent):
            supported_scores.append(1.0)
            continue

        sent_tokens = set(tokenize_content(sent))
        if not sent_tokens:
            continue

        sent_nums = extract_numbers(sent)
        # Check best single-chunk overlap and overall context overlap
        best_chunk_overlap = max(
            (len(sent_tokens & ct) / len(sent_tokens) for ct in chunk_token_sets),
            default=0.0,
        )
        global_overlap = len(sent_tokens & all_context_tokens) / len(sent_tokens)
        token_support = 0.6 * best_chunk_overlap + 0.4 * global_overlap

        # Penalize unsupported numbers strongly (classic RAG hallucination signal)
        if sent_nums:
            matched_nums = len(sent_nums & all_context_nums) / len(sent_nums)
            claim_score = 0.7 * token_support + 0.3 * matched_nums
            if matched_nums < 1.0:
                claim_score *= 0.6
        else:
            claim_score = token_support

        # Soft threshold: >= 0.45 lexical alignment counts as grounded claim
        supported_scores.append(min(1.0, claim_score / 0.65) if claim_score >= 0.30 else claim_score * 0.5)

    if not supported_scores:
        return 1.0
    return round(sum(supported_scores) / len(supported_scores), 2)


def compute_context_precision_online(query: str, context_chunks: List[Dict[str, Any]]) -> float:
    """
    Computes online Context Precision: fraction/weighted relevance of retrieved chunks
    to the query without hardcoded upward biases.
    """
    if not context_chunks:
        return 0.0

    query_tokens = set(tokenize_content(query))
    if not query_tokens:
        return round(sum(min(1.0, float(c.get("score", 0.0))) for c in context_chunks) / len(context_chunks), 2)

    precisions = []
    for idx, chunk in enumerate(context_chunks, start=1):
        chunk_tokens = set(tokenize_content(chunk.get("content", "")))
        lexical_cov = len(query_tokens & chunk_tokens) / len(query_tokens)
        retrieval_score = min(1.0, max(0.0, float(chunk.get("score", 0.0))))
        # Blend retrieval rank score and query facet coverage, weighted slightly higher at top ranks
        chunk_rel = 0.55 * retrieval_score + 0.45 * lexical_cov
        weight = 1.0 / math.log2(idx + 1)
        precisions.append((chunk_rel, weight))

    weighted_sum = sum(rel * w for rel, w in precisions)
    total_weight = sum(w for _, w in precisions)
    return round(min(1.0, weighted_sum / total_weight), 2) if total_weight > 0 else 0.0


def compute_online_recall_proxy(query: str, context_chunks: List[Dict[str, Any]]) -> float:
    """
    Online Context Recall proxy (since ground-truth answer isn't known in live chat):
    measures what fraction of distinct query content concepts are covered across all retrieved chunks.
    """
    if not context_chunks:
        return 0.0
    query_tokens = set(tokenize_content(query))
    if not query_tokens:
        return 1.0
    all_chunk_tokens: Set[str] = set()
    for c in context_chunks:
        all_chunk_tokens.update(tokenize_content(c.get("content", "")))
    return round(len(query_tokens & all_chunk_tokens) / len(query_tokens), 2)


def compute_context_recall_from_facts(
    expected_facts: Sequence[str],
    context_chunks: List[Dict[str, Any]],
) -> float:
    """
    Offline ground-truth Context Recall: checks how many expected facts / key phrases
    are present in the retrieved chunks.
    """
    if not expected_facts:
        return 1.0
    if not context_chunks:
        return 0.0

    combined_text = " ".join(c.get("content", "") for c in context_chunks).lower()
    combined_tokens = set(tokenize_content(combined_text))

    matched = 0.0
    for fact in expected_facts:
        fact_lower = fact.lower().strip()
        if fact_lower in combined_text:
            matched += 1.0
            continue
        fact_tokens = set(tokenize_content(fact))
        if fact_tokens:
            overlap = len(fact_tokens & combined_tokens) / len(fact_tokens)
            if overlap >= 0.75:
                matched += 1.0
            elif overlap >= 0.45:
                matched += overlap
    return round(matched / len(expected_facts), 4)


def compute_answer_relevance(query: str, response_text: str, expected_unanswerable: bool = False) -> float:
    """Measures how directly the response addresses the user query."""
    if not response_text or not response_text.strip():
        return 0.0
    if expected_unanswerable:
        return 1.0 if is_refusal_response(response_text) else 0.0
    if is_refusal_response(response_text):
        return 0.15

    query_tokens = set(tokenize_content(query))
    resp_tokens = set(tokenize_content(response_text))
    if not query_tokens:
        return 1.0
    overlap = len(query_tokens & resp_tokens) / len(query_tokens)
    length_factor = min(1.0, len(resp_tokens) / max(6, len(query_tokens) * 2))
    return round(min(1.0, 0.7 * overlap + 0.3 * length_factor), 4)


def compute_citation_accuracy(
    response_text: str,
    citations: List[Dict[str, Any]],
    context_chunks: List[Dict[str, Any]],
) -> float:
    """
    Verifies citation hygiene:
    1) Every structured citation references a retrieved document.
    2) Any inline [filename] cited in response_text matches a retrieved filename.
    """
    if not context_chunks:
        return 1.0 if not citations else 0.0

    retrieved_files = {c.get("filename", "").lower() for c in context_chunks if c.get("filename")}
    inline_cites = [m.strip().lower() for m in re.findall(r"\[([^\[\]]+\.[a-zA-Z0-9]{2,5})\]", response_text or "")]

    checks: List[float] = []
    if citations:
        valid_struct = sum(1 for c in citations if c.get("filename", "").lower() in retrieved_files)
        checks.append(valid_struct / len(citations))
    else:
        checks.append(0.0)

    if inline_cites:
        valid_inline = sum(1 for f in inline_cites if f in retrieved_files)
        checks.append(valid_inline / len(inline_cites))

    return round(sum(checks) / len(checks), 4) if checks else 1.0


def compute_online_rag_metrics(
    query: str,
    response_text: str,
    context_chunks: List[Dict[str, Any]],
    is_clarification: bool = False,
) -> Dict[str, float]:
    """
    Computes grounded online evaluation metrics for live chat messages.
    """
    if is_clarification:
        return {
            "precision": 1.0,
            "recall": 1.0,
            "faithfulness": 1.0,
        }

    if not context_chunks:
        faith = compute_faithfulness(response_text, [])
        return {
            "precision": 0.0,
            "recall": 0.0,
            "faithfulness": faith,
        }

    return {
        "precision": compute_context_precision_online(query, context_chunks),
        "recall": compute_online_recall_proxy(query, context_chunks),
        "faithfulness": compute_faithfulness(response_text, context_chunks),
    }
