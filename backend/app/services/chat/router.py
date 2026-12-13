import uuid
import time
import json
import logging
from typing import Generator, List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db, SessionLocal
from app.core.llm import llm_generate_stream
from app.models.models import User, ChatSession, ChatMessage, AuditLog
from app.schemas.schemas import ChatMessageCreate, QueryRequest
from app.services.auth.router import get_current_user
from app.services.retrieval.router import hybrid_search
from app.services.evaluation.metrics import compute_online_rag_metrics, tokenize_content

router = APIRouter(prefix="/chat", tags=["chat"])
logger = logging.getLogger("chat")

GREETING_PHRASES = {"hi", "hello", "hey", "good morning", "good afternoon", "good evening", "how are you"}


class FeedbackCreate(BaseModel):
    session_id: str
    message_id: Optional[int] = None
    rating: str  # "up" or "down"
    comment: Optional[str] = None


# Quick state structure for multi-agent reasoning
class AgentState:
    def __init__(
        self,
        query: str,
        user: User,
        session_id: str,
        conversation_history: Optional[List[Dict[str, str]]] = None,
    ):
        self.query = query
        self.rewritten_query = query
        self.user = user
        self.session_id = session_id
        self.conversation_history = conversation_history or []

        self.is_clarification_needed = False
        self.is_greeting = False
        self.clarification_question = ""
        self.context_chunks: List[Dict[str, Any]] = []
        self.response_text = ""
        self.citations: List[Dict[str, Any]] = []
        self.metrics: Dict[str, float] = {}
        self.message_id: Optional[int] = None

        self.logs: List[str] = []


def load_recent_history(db: Session, session_id: str, user_id: int, limit: int = 6) -> List[Dict[str, str]]:
    """Loads recent messages for multi-turn conversation memory."""
    session = db.query(ChatSession).filter(ChatSession.id == session_id, ChatSession.user_id == user_id).first()
    if not session:
        return []
    messages = (
        db.query(ChatMessage)
        .filter(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at.desc())
        .limit(limit)
        .all()
    )
    messages.reverse()
    return [{"role": m.role, "content": m.content} for m in messages]


def run_query_agent(state: AgentState):
    """Query Agent: Checks completeness, detects greetings, and contextualizes follow-ups."""
    state.logs.append("QueryAgent: Analyzing question structure and intent...")
    cleaned = state.query.strip()
    query_lower = cleaned.lower()
    words = query_lower.split()

    if not words:
        state.is_clarification_needed = True
        state.clarification_question = "Please enter a question or topic you would like me to search in the knowledge base."
        state.logs.append("QueryAgent: Empty query detected. Routing to ClarificationAgent.")
        return

    if query_lower.strip(" ?!.") in GREETING_PHRASES:
        state.is_greeting = True
        state.logs.append("QueryAgent: Conversational greeting detected. Skipping heavy retrieval.")
        return

    # Heuristics for clarification trigger (vague single-keyword queries)
    vague_keywords = {"policy", "document", "rules", "vacation", "benefits", "salary", "code"}
    if len(words) <= 1 and words[0].strip("?!.") in vague_keywords:
        state.is_clarification_needed = True
        state.clarification_question = (
            f"I see you are asking about '{words[0]}'. Could you please specify which policy or department "
            f"document you are referring to? (e.g., HR Employee Handbook, Engineering Code Quality, or Finance Travel Reimbursement)"
        )
        state.logs.append("QueryAgent: Vague query detected. Routing to ClarificationAgent.")
        return

    # Contextualize follow-up queries with prior user turn when pronouns/short follow-ups appear
    followup_cues = {"it", "that", "they", "them", "those", "this", "more", "else"}
    if state.conversation_history and (len(words) <= 6 or any(w.strip("?.,!") in followup_cues for w in words)):
        prev_user_turns = [m["content"] for m in state.conversation_history if m.get("role") == "user"]
        if prev_user_turns:
            state.rewritten_query = f"{prev_user_turns[-1]} {cleaned}"
            state.logs.append("QueryAgent: Contextualized follow-up query with session history.")
            return

    state.logs.append("QueryAgent: Query clear. Routing to RetrievalAgent.")


def run_clarification_agent(state: AgentState, fast_mode: bool = False) -> Generator[str, None, None]:
    """Clarification Agent: Outputs the clarification prompt."""
    state.logs.append("ClarificationAgent: Formulating clarification question.")
    yield json.dumps({"type": "agent", "name": "ClarificationAgent", "message": "Query needs clarification."})
    yield "\n\n"

    state.response_text = state.clarification_question
    for token in state.clarification_question.split(" "):
        yield json.dumps({"type": "token", "content": token + " "})
        yield "\n\n"
        if not fast_mode:
            time.sleep(0.02)


def run_retrieval_agent(state: AgentState, db: Session) -> Generator[str, None, None]:
    """Retrieval Agent: Interacts with the hybrid search database module."""
    state.logs.append("RetrievalAgent: Initiating hybrid search (BM25 + pgvector)...")
    yield json.dumps({"type": "agent", "name": "RetrievalAgent", "message": "Initiating hybrid search (BM25 + pgvector)..."})
    yield "\n\n"

    req = QueryRequest(query=state.rewritten_query or state.query, top_k=6)
    chunks = hybrid_search(req, state.user, db)
    state.context_chunks = [
        {
            "chunk_id": c.chunk_id,
            "document_id": c.document_id,
            "filename": c.filename,
            "content": c.content,
            "score": c.score,
            "version": c.version,
            "security_level": c.security_level
        } for c in chunks
    ]

    state.logs.append(f"RetrievalAgent: Retrieved {len(state.context_chunks)} candidate chunks.")


def rerank_chunks(query: str, chunks: List[Dict[str, Any]], top_k: int = 4, min_score: float = 0.28) -> List[Dict[str, Any]]:
    """
    Query-aware reranker combining retrieval score with query term coverage,
    phrase proximity bonus, and deduplication. Filters out incidental 1-word matches.
    """
    if not chunks:
        return []

    query_tokens = set(tokenize_content(query))
    query_lower = query.lower().strip()
    reranked = []
    seen_contents = set()

    for chunk in chunks:
        content = chunk.get("content", "")
        content_norm = " ".join(content.lower().split())
        if not content_norm or content_norm in seen_contents:
            continue
        seen_contents.add(content_norm)

        chunk_tokens = set(tokenize_content(content))
        matched_tokens = len(query_tokens & chunk_tokens)
        lexical_cov = (matched_tokens / len(query_tokens)) if query_tokens else 0.0
        phrase_bonus = 0.15 if (len(query_lower) > 5 and query_lower in content_norm) else 0.0
        base_score = float(chunk.get("score", 0.0))

        # Require meaningful topic match for multi-word queries so incidental 1-word hits don't cause off-topic answers
        if len(query_tokens) >= 3 and matched_tokens < 2 and phrase_bonus == 0.0:
            continue

        # Reranked confidence score in [0, 1]
        rerank_score = min(1.0, round(0.55 * base_score + 0.40 * lexical_cov + phrase_bonus, 4))
        if rerank_score >= min_score and (lexical_cov > 0 or base_score >= 0.35):
            updated = dict(chunk)
            updated["score"] = rerank_score
            reranked.append(updated)

    reranked.sort(key=lambda x: x["score"], reverse=True)
    return reranked[:top_k]


def run_reranking_agent(state: AgentState) -> Generator[str, None, None]:
    """Reranking Agent: Re-scores, deduplicates, and filters retrieved context chunks."""
    state.logs.append("RerankingAgent: Re-scoring and filtering retrieved contexts...")
    yield json.dumps({"type": "agent", "name": "RerankingAgent", "message": "Compressing and formatting retrieved contexts..."})
    yield "\n\n"

    state.context_chunks = rerank_chunks(state.rewritten_query or state.query, state.context_chunks, top_k=4)

    state.citations = []
    for c in state.context_chunks:
        snippet = c["content"][:150] + ("..." if len(c["content"]) > 150 else "")
        state.citations.append({
            "document_id": c["document_id"],
            "filename": c["filename"],
            "chunk_index": c["chunk_id"],
            "text_snippet": snippet,
            "score": c["score"]
        })


def run_response_agent(state: AgentState, fast_mode: bool = False) -> Generator[str, None, None]:
    """Response Agent: Formulates final RAG prompt with conversation history and streams LLM output."""
    state.logs.append("ResponseAgent: Generating answer...")
    yield json.dumps({"type": "agent", "name": "ResponseAgent", "message": "Generating final response..."})
    yield "\n\n"

    context_text = ""
    for chunk in state.context_chunks:
        context_text += (
            f"\n[Document: {chunk['filename']}, Version: {chunk['version']}, Score: {chunk['score']}]\n"
            f"Content: {chunk['content']}\n"
        )

    history_text = ""
    if state.conversation_history:
        recent = state.conversation_history[-4:]
        history_lines = [f"{m['role'].capitalize()}: {m['content']}" for m in recent]
        history_text = "Recent Conversation:\n" + "\n".join(history_lines) + "\n\n"

    system_instruction = (
        "You are the Enterprise Knowledge Assistant. You MUST only answer questions based on the provided document context. "
        "Do not make up facts. Cite your sources in the text using bracket notation [filename]. "
        "If the query cannot be answered using the provided context, state that the context is insufficient. "
        "However, you may respond politely to basic conversational greetings (like 'hello', 'how are you') without requiring context."
    )

    prompt = f"{history_text}Query: {state.query}\n\nRetrieved Context:\n{context_text}\n\nAnswer:"

    assistant_text = ""
    for token in llm_generate_stream(prompt, system_instruction, state.context_chunks, fast_mode=fast_mode):
        assistant_text += token
        yield json.dumps({"type": "token", "content": token})
        yield "\n\n"

    state.response_text = assistant_text.strip()


def run_citation_formatter_agent(state: AgentState) -> Generator[str, None, None]:
    """Citation Formatter: Outputs structured citations."""
    state.logs.append("CitationFormatter: Appending source citations.")
    yield json.dumps({"type": "citations", "content": state.citations})
    yield "\n\n"


def compute_eval_metrics(state: AgentState):
    """Calculates grounded evaluation metrics (Precision, Recall, Faithfulness)."""
    state.metrics = compute_online_rag_metrics(
        query=state.query,
        response_text=state.response_text,
        context_chunks=state.context_chunks,
        is_clarification=state.is_clarification_needed or state.is_greeting,
    )


def agent_orchestrator(state: AgentState, db: Session, fast_mode: bool = False, persist_to_db: bool = True) -> Generator[str, None, None]:
    """Orchestrates agent execution and yields SSE items."""
    start_time = time.time()

    # 1. Run Query Analysis
    run_query_agent(state)
    yield json.dumps({"type": "status", "logs": state.logs})
    yield "\n\n"

    if state.is_clarification_needed:
        yield from run_clarification_agent(state, fast_mode=fast_mode)
    elif state.is_greeting:
        yield from run_response_agent(state, fast_mode=fast_mode)
    else:
        # 2. Run RAG Retrieval pipeline
        yield from run_retrieval_agent(state, db)
        yield json.dumps({"type": "status", "logs": state.logs})
        yield "\n\n"

        # 3. Run Reranker
        yield from run_reranking_agent(state)
        yield json.dumps({"type": "status", "logs": state.logs})
        yield "\n\n"

        # 4. Run Response Generator
        yield from run_response_agent(state, fast_mode=fast_mode)
        yield json.dumps({"type": "status", "logs": state.logs})
        yield "\n\n"

        # 5. Format Citations
        yield from run_citation_formatter_agent(state)

    latency_ms = int((time.time() - start_time) * 1000)
    compute_eval_metrics(state)

    yield json.dumps({"type": "evaluation", "content": state.metrics})
    yield "\n\n"

    if persist_to_db:
        write_chat_to_db(state, latency_ms)

    yield json.dumps({"type": "done", "session_id": state.session_id, "message_id": state.message_id})
    yield "\n\n"

def write_chat_to_db(state: AgentState, latency_ms: int):
    """Saves the conversation exchange and metrics to database."""
    db = SessionLocal()
    try:
        # Check if session exists, create if not
        session = db.query(ChatSession).filter(ChatSession.id == state.session_id).first()
        if not session:
            session = ChatSession(id=state.session_id, user_id=state.user.id)
            db.add(session)
            db.commit()

        # Create user query message record
        user_msg = ChatMessage(
            session_id=state.session_id,
            role="user",
            content=state.query,
            latency_ms=0,
            token_cost=0.0
        )
        db.add(user_msg)
        
        # Estimate simulated token cost ($0.00015 per message average)
        tokens = len(state.query.split()) + len(state.response_text.split())
        cost = tokens * 0.000002
        
        # Create assistant response message record
        assistant_msg = ChatMessage(
            session_id=state.session_id,
            role="assistant",
            content=state.response_text,
            citations=state.citations,
            latency_ms=latency_ms,
            token_cost=cost,
            eval_precision=state.metrics.get("precision", 1.0),
            eval_recall=state.metrics.get("recall", 1.0),
            eval_faithfulness=state.metrics.get("faithfulness", 1.0)
        )
        db.add(assistant_msg)
        db.flush()
        state.message_id = assistant_msg.id
        
        # Save audit logs
        audit_log = AuditLog(
            user_id=state.user.id,
            action="QUERY",
            target_type="CHAT",
            target_id=state.session_id,
            details=f"Asked query: '{state.query[:40]}...'. Generated response with {len(state.citations)} citations."
        )
        db.add(audit_log)
        db.commit()
    except Exception as e:
        logger.error(f"Failed writing chat history to database: {e}")
        db.rollback()
    finally:
        db.close()

@router.post("/message")
def chat_message_endpoint(
    msg_in: ChatMessageCreate,
    session_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    HTTP POST streaming endpoint. Yields Server-Sent Events (SSE).
    """
    active_session_id = session_id or str(uuid.uuid4())
    history = load_recent_history(db, active_session_id, current_user.id) if session_id else []
    state = AgentState(
        query=msg_in.content,
        user=current_user,
        session_id=active_session_id,
        conversation_history=history,
    )
    
    # We yield Stream generator wrapped in StreamingResponse
    return StreamingResponse(
        agent_orchestrator(state, db),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )

@router.get("/sessions", response_model=List[Dict[str, Any]])
def list_user_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Returns all session identifiers for the user."""
    sessions = db.query(ChatSession).filter(ChatSession.user_id == current_user.id).order_by(ChatSession.created_at.desc()).all()
    
    results = []
    for s in sessions:
        # Get last message text as session preview
        last_msg = db.query(ChatMessage).filter(ChatMessage.session_id == s.id).order_by(ChatMessage.created_at.desc()).first()
        preview = last_msg.content[:40] + "..." if last_msg else "Empty chat"
        results.append({
            "session_id": s.id,
            "preview": preview,
            "created_at": s.created_at
        })
    return results

@router.get("/history/{session_id}")
def get_session_history(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Fetches full message history in a session."""
    session = db.query(ChatSession).filter(ChatSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
        
    if session.user_id != current_user.id and current_user.role != settings.ROLE_ADMIN:
        raise HTTPException(status_code=403, detail="Unauthorized access to chat history.")
        
    messages = db.query(ChatMessage).filter(ChatMessage.session_id == session_id).order_by(ChatMessage.created_at.asc()).all()
    
    history = []
    for m in messages:
        history.append({
            "id": m.id,
            "role": m.role,
            "content": m.content,
            "citations": m.citations,
            "latency_ms": m.latency_ms,
            "token_cost": m.token_cost,
            "eval_precision": m.eval_precision,
            "eval_recall": m.eval_recall,
            "eval_faithfulness": m.eval_faithfulness,
            "created_at": m.created_at
        })
    return history


@router.post("/feedback")
def submit_message_feedback(
    feedback_in: FeedbackCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Records user thumbs-up/down feedback in audit logs for human-in-the-loop evaluation."""
    if feedback_in.rating not in {"up", "down"}:
        raise HTTPException(status_code=400, detail="rating must be 'up' or 'down'")

    audit_log = AuditLog(
        user_id=current_user.id,
        action="FEEDBACK",
        target_type="CHAT",
        target_id=feedback_in.session_id,
        details=(
            f"rating={feedback_in.rating}; message_id={feedback_in.message_id}; "
            f"comment={feedback_in.comment or ''}"
        ),
    )
    db.add(audit_log)
    db.commit()
    return {"status": "recorded", "rating": feedback_in.rating}
