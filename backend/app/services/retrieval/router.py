from app.core.embeddings import logger
import numpy as np
from typing import List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import text

from app.core.config import settings
from app.core.database import get_db
from app.core.embeddings import get_single_embedding
from app.models.models import User, Document, DocumentChunk
from app.schemas.schemas import QueryRequest, SearchResultChunk
from app.services.auth.router import get_current_user, has_required_role

router = APIRouter(prefix="/retrieve", tags=["retrieval"])

def normalize_scores(results: List[Dict[str, Any]], score_key: str) -> List[Dict[str, Any]]:
    """Normalizes the score_key values in list of dicts to range [0, 1]."""
    if not results:
        return results
    
    scores = [r[score_key] for r in results]
    min_score = min(scores)
    max_score = max(scores)
    
    denom = max_score - min_score
    for r in results:
        if denom > 0:
            r[f"norm_{score_key}"] = (r[score_key] - min_score) / denom
        else:
            r[f"norm_{score_key}"] = 1.0
            
    return results


def reciprocal_rank_fusion(
    vector_results: List[Dict[str, Any]],
    bm25_results: List[Dict[str, Any]],
    k: int = 60,
    vector_weight: float = 0.6,
    bm25_weight: float = 0.4,
) -> List[Dict[str, Any]]:
    """
    Combines dense vector and sparse BM25 rankings using Reciprocal Rank Fusion (RRF)
    blended with raw similarity signal so single-result queries are not inflated to 1.0.
    """
    chunks_map: Dict[Any, Dict[str, Any]] = {}
    max_rrf = (vector_weight + bm25_weight) / (k + 1)

    for rank, r in enumerate(vector_results, start=1):
        cid = r["chunk_id"]
        rrf = vector_weight / (k + rank)
        raw_sim = max(0.0, min(1.0, float(r.get("raw_vector_score", 0.0))))
        chunks_map[cid] = {
            **r,
            "rrf_score": rrf,
            "raw_vector_score": raw_sim,
            "raw_bm25_score": 0.0,
        }

    for rank, r in enumerate(bm25_results, start=1):
        cid = r["chunk_id"]
        rrf = bm25_weight / (k + rank)
        raw_bm25 = max(0.0, float(r.get("raw_bm25_score", 0.0)))
        if cid in chunks_map:
            chunks_map[cid]["rrf_score"] += rrf
            chunks_map[cid]["raw_bm25_score"] = raw_bm25
        else:
            chunks_map[cid] = {
                **r,
                "rrf_score": rrf,
                "raw_vector_score": 0.0,
                "raw_bm25_score": raw_bm25,
            }

    fused = []
    for data in chunks_map.values():
        norm_rrf = data["rrf_score"] / max_rrf if max_rrf > 0 else 0.0
        # Blend normalized RRF with raw vector/bm25 confidence
        raw_signal = max(data["raw_vector_score"], min(1.0, data["raw_bm25_score"]))
        final_score = 0.65 * norm_rrf + 0.35 * raw_signal
        fused.append({**data, "score": round(final_score, 4)})

    fused.sort(key=lambda x: x["score"], reverse=True)
    return fused


@router.post("/search", response_model=List[SearchResultChunk])
def hybrid_search(
    query_in: QueryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Performs hybrid search (BM25 + Vector) with security filters and version controls.
    """
    # 1. Check if user is allowed to access the requested security level filter (if any)
    user_role = current_user.role
    if query_in.security_filter:
        if not has_required_role(user_role, query_in.security_filter):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Security filter exceeds your access level."
            )

    # 2. Compute query embedding
    query_vector = get_single_embedding(query_in.query)

    # 3. Setup parameterized SQL filters for Role-Based Access Control and Version Control
    rbac_conditions = []
    filter_params: Dict[str, Any] = {}
    
    if user_role == settings.ROLE_EMPLOYEE:
        rbac_conditions.append("doc.security_level = 'Employee'")
    elif user_role == settings.ROLE_MANAGER:
        rbac_conditions.append("doc.security_level IN ('Employee', 'Manager')")
        if current_user.department:
            rbac_conditions.append("(doc.department = :user_dept OR doc.department IS NULL)")
            filter_params["user_dept"] = current_user.department
    # Admins have no RBAC conditions (can view everything)

    if query_in.security_filter:
        rbac_conditions.append("doc.security_level = :security_filter")
        filter_params["security_filter"] = query_in.security_filter

    rbac_sql_str = " AND ".join(rbac_conditions)
    if rbac_sql_str:
        rbac_sql_str = f"AND {rbac_sql_str}"

    # Base query template
    # Selects latest completed document version
    latest_version_sql = """
        doc.status = 'completed'
        AND doc.version = (
            SELECT MAX(d2.version) 
            FROM documents d2 
            WHERE d2.filename = doc.filename 
            AND d2.status = 'completed'
        )
    """

    # --- Vector Search Query ---
    # In pgvector, `<=>` computes cosine distance. Similarity = 1 - distance.
    vector_query = text(f"""
        SELECT 
            chunk.id as chunk_id, 
            chunk.document_id as document_id, 
            doc.filename as filename, 
            chunk.content as content, 
            doc.security_level as security_level,
            chunk.version as version,
            (1 - (chunk.embedding <=> :query_vector)) as score
        FROM document_chunks chunk
        JOIN documents doc ON chunk.document_id = doc.id
        WHERE {latest_version_sql} {rbac_sql_str}
        ORDER BY chunk.embedding <=> :query_vector
        LIMIT :limit
    """)

    # --- BM25 Full-text Search Query ---
    bm25_query = text(f"""
        SELECT 
            chunk.id as chunk_id, 
            chunk.document_id as document_id, 
            doc.filename as filename, 
            chunk.content as content, 
            doc.security_level as security_level,
            chunk.version as version,
            ts_rank_cd(to_tsvector('english', chunk.content), plainto_tsquery('english', :query_text)) as score
        FROM document_chunks chunk
        JOIN documents doc ON chunk.document_id = doc.id
        WHERE {latest_version_sql} {rbac_sql_str}
          AND to_tsvector('english', chunk.content) @@ plainto_tsquery('english', :query_text)
        ORDER BY score DESC
        LIMIT :limit
    """)

    try:
        # Run Vector Search
        vector_db_res = db.execute(
            vector_query, 
            {**filter_params, "query_vector": str(query_vector), "limit": query_in.top_k * 3}
        ).fetchall()
        
        vector_results = [
            {
                "chunk_id": r.chunk_id,
                "document_id": r.document_id,
                "filename": r.filename,
                "content": r.content,
                "security_level": r.security_level,
                "version": r.version,
                "raw_vector_score": float(r.score)
            }
            for r in vector_db_res
        ]

        # Run BM25 Search
        bm25_db_res = db.execute(
            bm25_query, 
            {**filter_params, "query_text": query_in.query, "limit": query_in.top_k * 3}
        ).fetchall()
        
        bm25_results = [
            {
                "chunk_id": r.chunk_id,
                "document_id": r.document_id,
                "filename": r.filename,
                "content": r.content,
                "security_level": r.security_level,
                "version": r.version,
                "raw_bm25_score": float(r.score)
            }
            for r in bm25_db_res
        ]

    except Exception as e:
        # Fallback if pgvector/fulltext extensions are not loaded or fail (mostly for development environment ease)
        logger.error(f"PostgreSQL advanced query error: {e}. Running fallback search.")
        fallback_query = text(f"""
            SELECT 
                chunk.id as chunk_id, 
                chunk.document_id as document_id, 
                doc.filename as filename, 
                chunk.content as content, 
                doc.security_level as security_level,
                chunk.version as version
            FROM document_chunks chunk
            JOIN documents doc ON chunk.document_id = doc.id
            WHERE {latest_version_sql} {rbac_sql_str}
            LIMIT :limit
        """)
        fallback_res = db.execute(fallback_query, {**filter_params, "limit": query_in.top_k}).fetchall()
        
        return [
            SearchResultChunk(
                chunk_id=r.chunk_id,
                document_id=r.document_id,
                filename=r.filename,
                content=r.content,
                score=0.5,
                version=r.version,
                security_level=r.security_level
            )
            for r in fallback_res
        ]

    # 4. Fuse rankings with Reciprocal Rank Fusion (RRF)
    fused_results = reciprocal_rank_fusion(vector_results, bm25_results)

    merged_results = [
        SearchResultChunk(
            chunk_id=data["chunk_id"],
            document_id=data["document_id"],
            filename=data["filename"],
            content=data["content"],
            score=data["score"],
            version=data["version"],
            security_level=data["security_level"]
        )
        for data in fused_results[:query_in.top_k]
    ]

    return merged_results
