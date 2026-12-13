import re
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import DocumentChunk
from app.services.embeddings import embed_query

_NOTE_REF_RE = re.compile(r"\bNotes?\s+(\d+(?:\.\d+)*)\b", re.IGNORECASE)


async def hybrid_retrieve(
    db: AsyncSession,
    *,
    query: str,
    document_ids: list[UUID] | None = None,
    company: str | None = None,
    fiscal_year: str | None = None,
    top_k: int = 8,
    rrf_k: int = 60,
) -> list[DocumentChunk]:
    """Hybrid retrieval combining pgvector cosine similarity and PostgreSQL FTS
    via Reciprocal Rank Fusion (RRF), plus parent section and footnote expansion.
    """
    query_vec = await embed_query(query)

    filters = []
    if document_ids:
        filters.append(DocumentChunk.document_id.in_(document_ids))
    if company:
        filters.append(DocumentChunk.company.ilike(f"%{company}%"))
    if fiscal_year:
        filters.append(DocumentChunk.fiscal_year == fiscal_year)

    # 1. Vector similarity search
    vec_stmt = (
        select(DocumentChunk)
        .where(*filters, DocumentChunk.embedding.is_not(None))
        .order_by(DocumentChunk.embedding.cosine_distance(query_vec))
        .limit(top_k * 2)
    )
    vec_rows = list((await db.execute(vec_stmt)).scalars().all())

    # 2. PostgreSQL Full-Text Search
    ts_query = text("websearch_to_tsquery('english', :q)").bindparams(q=query)
    fts_stmt = (
        select(DocumentChunk)
        .where(*filters, DocumentChunk.tsv.op("@@")(ts_query))
        .order_by(text("ts_rank_cd(tsv, websearch_to_tsquery('english', :q)) DESC").bindparams(q=query))
        .limit(top_k * 2)
    )
    fts_rows = list((await db.execute(fts_stmt)).scalars().all())

    # 3. Reciprocal Rank Fusion
    scores: dict[UUID, float] = {}
    chunk_map: dict[UUID, DocumentChunk] = {}

    for rank, chunk in enumerate(vec_rows, start=1):
        chunk_map[chunk.id] = chunk
        scores[chunk.id] = scores.get(chunk.id, 0.0) + 1.0 / (rrf_k + rank)

    for rank, chunk in enumerate(fts_rows, start=1):
        chunk_map[chunk.id] = chunk
        scores[chunk.id] = scores.get(chunk.id, 0.0) + 1.0 / (rrf_k + rank)

    ranked_ids = sorted(scores.keys(), key=lambda cid: scores[cid], reverse=True)[:top_k]
    selected = [chunk_map[cid] for cid in ranked_ids]

    # 4. Expand referenced footnotes and parent sections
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
            from sqlalchemy import or_

            exp_stmt = (
                select(DocumentChunk)
                .where(*extra_filters, or_(*or_clauses), DocumentChunk.id.notin_(list(existing_ids)))
                .limit(4)
            )
            extra_chunks = list((await db.execute(exp_stmt)).scalars().all())
            selected.extend(extra_chunks)

    return selected
