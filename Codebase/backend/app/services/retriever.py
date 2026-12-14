import json
import re
from dataclasses import dataclass, field
from uuid import UUID

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI
from sqlalchemy import func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.observability import get_opik_callbacks, track_ai
from app.models.entities import Document, DocumentChunk, FinancialFact
from app.services.embeddings import embed_query
from app.services.query_rewriter import deterministic_keywords

_NOTE_REF_RE = re.compile(r"\bNotes?\s+(\d+(?:\.\d+)*)\b", re.IGNORECASE)


@dataclass
class RetrievalResult:
    chunks: list[DocumentChunk] = field(default_factory=list)
    facts: list[FinancialFact] = field(default_factory=list)
    scores: dict[str, float] = field(default_factory=dict)


def get_rerank_llm() -> ChatOpenAI:
    return ChatOpenAI(
        model=settings.RERANK_MODEL_NAME,
        openai_api_key=settings.RERANK_API_KEY or "missing-key",
        openai_api_base=settings.RERANK_BASE_URL,
        temperature=0.0,
        max_tokens=256,
        timeout=15,
    )


def _build_or_tsquery(keywords: list[str]) -> str:
    tokens: list[str] = []
    for kw in keywords:
        for word in re.findall(r"[a-zA-Z0-9]+", kw.lower()):
            if len(word) >= 2 and word not in tokens:
                tokens.append(word)
    return " | ".join(tokens[:12])


@track_ai(name="rag.neural_rerank", tags=["reranker"])
async def neural_rerank_chunks(
    query: str,
    chunks: list[DocumentChunk],
    rrf_scores: dict[UUID, float],
    *,
    top_k: int = 8,
    llm: ChatOpenAI | None = None,
) -> tuple[list[DocumentChunk], dict[str, float]]:
    """Rerank RRF candidates using a dedicated reranker model (`RERANK_MODEL_NAME`).
    Falls back to deterministic RRF order if the reranker call fails.
    """
    if not chunks:
        return [], {}

    max_rrf = max(rrf_scores.values()) if rrf_scores else 1.0
    candidates = chunks[: max(top_k * 2, 12)]

    try:
        reranker = llm or get_rerank_llm()
        candidate_text = "\n".join(
            f"[{c.chunk_code}] ({c.section or 'General'} p.{c.page_from or 1}): {c.text[:450]}"
            for c in candidates
        )
        sys_msg = (
            "You are a financial document passage reranker. Score each candidate passage from 0.0 to 1.0 "
            "for how directly it answers the user query (higher = contains exact figures or direct answer). "
            'Return valid JSON: {"scores": {"c_xxxx": 0.95, ...}}.'
        )
        msg = await reranker.ainvoke(
            [
                SystemMessage(content=sys_msg),
                HumanMessage(content=f"Query: {query}\n\nPassages:\n{candidate_text}"),
            ],
            config={"callbacks": get_opik_callbacks(tags=["reranker"])},
        )
        raw = str(msg.content).strip()
        if raw.startswith("```"):
            raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.DOTALL).strip()
        parsed = json.loads(raw)
        model_scores = parsed.get("scores", {})

        blended: dict[UUID, float] = {}
        for c in candidates:
            norm_rrf = rrf_scores.get(c.id, 0.0) / max(max_rrf, 1e-9)
            m_score = float(model_scores.get(c.chunk_code, 0.0))
            m_score = max(0.0, min(1.0, m_score))
            blended[c.id] = 0.65 * m_score + 0.35 * norm_rrf

        ordered = sorted(candidates, key=lambda c: blended.get(c.id, 0.0), reverse=True)[:top_k]
        return ordered, {c.chunk_code: blended[c.id] for c in ordered}
    except Exception:
        ordered = candidates[:top_k]
        return ordered, {c.chunk_code: rrf_scores.get(c.id, 0.0) for c in ordered}


@track_ai(name="rag.hybrid_retrieve", tags=["retriever", "rrf"])
async def hybrid_retrieve(
    db: AsyncSession,
    *,
    query: str,
    keywords: list[str] | None = None,
    document_ids: list[UUID] | None = None,
    workspace_id: UUID | None = None,
    company: str | None = None,
    fiscal_year: str | None = None,
    top_k: int = 8,
    rrf_k: int = 60,
    use_reranker: bool = True,
) -> RetrievalResult:
    """Hybrid retrieval combining:
    1. pgvector cosine similarity search
    2. PostgreSQL OR-based FTS + ILIKE keyword match (also covers embedding=None chunks)
    3. Structured FinancialFact lookup + linked page chunks
    4. Reciprocal Rank Fusion (RRF)
    5. Dedicated neural reranker (`RERANK_MODEL_NAME`)
    6. Parent section & referenced footnote expansion
    """
    kw_list = keywords or deterministic_keywords(query)

    chunk_filters = []
    fact_filters = []
    if document_ids:
        chunk_filters.append(DocumentChunk.document_id.in_(document_ids))
        fact_filters.append(FinancialFact.document_id.in_(document_ids))
    elif workspace_id is not None:
        ws_doc_subq = select(Document.id).where(Document.workspace_id == workspace_id)
        chunk_filters.append(DocumentChunk.document_id.in_(ws_doc_subq))
        fact_filters.append(FinancialFact.document_id.in_(ws_doc_subq))
    if company:
        chunk_filters.append(DocumentChunk.company.ilike(f"%{company}%"))
        fact_filters.append(FinancialFact.company.ilike(f"%{company}%"))
    if fiscal_year:
        chunk_filters.append(DocumentChunk.fiscal_year == fiscal_year)
        fact_filters.append(FinancialFact.fiscal_year == fiscal_year)

    # 1. Semantic vector similarity search
    vec_rows: list[DocumentChunk] = []
    try:
        query_vec = await embed_query(query)
        vec_stmt = (
            select(DocumentChunk)
            .where(*chunk_filters, DocumentChunk.embedding.is_not(None))
            .order_by(DocumentChunk.embedding.cosine_distance(query_vec))
            .limit(top_k * 2)
        )
        vec_rows = list((await db.execute(vec_stmt)).scalars().all())
    except Exception:
        vec_rows = []

    # 2. OR-based PostgreSQL Full-Text Search
    fts_rows: list[DocumentChunk] = []
    or_ts = _build_or_tsquery(kw_list)
    if or_ts:
        ts_query = text("to_tsquery('english', :q)").bindparams(q=or_ts)
        fts_stmt = (
            select(DocumentChunk)
            .where(*chunk_filters, DocumentChunk.tsv.op("@@")(ts_query))
            .order_by(text("ts_rank_cd(tsv, to_tsquery('english', :q)) DESC").bindparams(q=or_ts))
            .limit(top_k * 2)
        )
        fts_rows = list((await db.execute(fts_stmt)).scalars().all())

    # 3. Direct ILIKE keyword match (catches table cells & skipped-embedding chunks)
    ilike_rows: list[DocumentChunk] = []
    if kw_list:
        ilike_clauses = [DocumentChunk.text.ilike(f"%{kw}%") for kw in kw_list[:6]]
        ilike_stmt = (
            select(DocumentChunk)
            .where(*chunk_filters, or_(*ilike_clauses))
            .limit(top_k * 2)
        )
        ilike_rows = list((await db.execute(ilike_stmt)).scalars().all())

    # 4. Structured FinancialFact lookup + chunks from matching pages
    fact_rows: list[FinancialFact] = []
    if kw_list:
        fact_kw_clauses = []
        for kw in kw_list[:6]:
            fact_kw_clauses.append(FinancialFact.metric_name.ilike(f"%{kw}%"))
            fact_kw_clauses.append(FinancialFact.normalized_metric.ilike(f"%{kw}%"))
            fact_kw_clauses.append(FinancialFact.section.ilike(f"%{kw}%"))
        fact_stmt = (
            select(FinancialFact)
            .where(*fact_filters, or_(*fact_kw_clauses))
            .order_by(func.length(FinancialFact.metric_name).asc())
            .limit(15)
        )
        fact_rows = list((await db.execute(fact_stmt)).scalars().all())
    elif fact_filters:
        fact_rows = list(
            (
                await db.execute(
                    select(FinancialFact)
                    .where(*fact_filters)
                    .order_by(func.length(FinancialFact.metric_name).asc())
                    .limit(15)
                )
            )
            .scalars()
            .all()
        )

    fact_page_chunks: list[DocumentChunk] = []
    fact_pages = {(f.document_id, f.page) for f in fact_rows if f.page is not None}
    if fact_pages:
        page_clauses = [
            (DocumentChunk.document_id == did) & (DocumentChunk.page_from == pg)
            for did, pg in list(fact_pages)[:6]
        ]
        fact_page_chunks = list(
            (await db.execute(select(DocumentChunk).where(or_(*page_clauses)).limit(top_k))).scalars().all()
        )

    # 5. Reciprocal Rank Fusion (RRF)
    rrf_scores: dict[UUID, float] = {}
    chunk_map: dict[UUID, DocumentChunk] = {}

    for list_rows, weight in [
        (vec_rows, 1.0),
        (fts_rows, 1.0),
        (ilike_rows, 0.85),
        (fact_page_chunks, 0.9),
    ]:
        for rank, chunk in enumerate(list_rows, start=1):
            chunk_map[chunk.id] = chunk
            rrf_scores[chunk.id] = rrf_scores.get(chunk.id, 0.0) + weight / (rrf_k + rank)

    ranked_ids = sorted(rrf_scores.keys(), key=lambda cid: rrf_scores[cid], reverse=True)
    rrf_candidates = [chunk_map[cid] for cid in ranked_ids]

    # 6. Neural Reranking (dedicated model)
    if use_reranker and rrf_candidates:
        selected, final_scores = await neural_rerank_chunks(
            query, rrf_candidates, rrf_scores, top_k=top_k
        )
    else:
        selected = rrf_candidates[:top_k]
        final_scores = {c.chunk_code: rrf_scores.get(c.id, 0.0) for c in selected}

    # 7. Expand referenced footnotes and parent sections
    referenced_notes: set[str] = set()
    parent_paths: set[str] = set()
    doc_scope = {c.document_id for c in selected}

    for chunk in selected:
        for m in _NOTE_REF_RE.finditer(chunk.text):
            referenced_notes.add(f"Note {m.group(1)}")
        if chunk.parent_path:
            parent_paths.add(chunk.parent_path)

    existing_ids = {c.id for c in selected}
    if doc_scope and (referenced_notes or parent_paths):
        extra_filters = [DocumentChunk.document_id.in_(list(doc_scope))]
        or_clauses = []
        if referenced_notes:
            or_clauses.append(DocumentChunk.note_no.in_(list(referenced_notes)))
        if parent_paths:
            or_clauses.append(DocumentChunk.parent_path.in_(list(parent_paths)))

        if or_clauses:
            exp_stmt = (
                select(DocumentChunk)
                .where(*extra_filters, or_(*or_clauses), DocumentChunk.id.notin_(list(existing_ids)))
                .limit(4)
            )
            extra_chunks = list((await db.execute(exp_stmt)).scalars().all())
            selected.extend(extra_chunks)

    return RetrievalResult(chunks=selected, facts=fact_rows, scores=final_scores)
