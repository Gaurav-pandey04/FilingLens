import asyncio
import hashlib
from pathlib import Path
from uuid import UUID

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.models.entities import Document, DocumentChunk, FinancialFact
from app.services.chunker import ParsedBlock, semantic_chunk_blocks
from app.services.embeddings import embed_texts_resilient, embed_texts_with_retry
from app.services.parsers import PARSER_VERSION, ExtractedFactItem, parse_pdf_with_docling, parse_xbrl_file
from app.services.pii_masker import mask_pii


def compute_sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _resolve_fact_chunk_id(
    fact: ExtractedFactItem,
    masked_blocks: list[ParsedBlock],
    persisted_chunks: list[DocumentChunk],
) -> UUID | None:
    if not persisted_chunks:
        return None

    target_blk = (
        masked_blocks[fact.source_block_index]
        if fact.source_block_index is not None and 0 <= fact.source_block_index < len(masked_blocks)
        else None
    )

    # 1. Exact table/section/page + value/metric match
    if target_blk is not None:
        for c in persisted_chunks:
            if (
                c.page_from == target_blk.page_from
                and c.is_table == target_blk.is_table
                and c.section == target_blk.section
                and (fact.raw_value in c.text or fact.metric_name in c.text)
            ):
                return c.id
        for c in persisted_chunks:
            if c.page_from == target_blk.page_from and c.is_table == target_blk.is_table:
                return c.id

    # 2. Fallback by page + section / value
    for c in persisted_chunks:
        if c.page_from == fact.page and (fact.raw_value in c.text or fact.metric_name in c.text):
            return c.id
    for c in persisted_chunks:
        if c.page_from == fact.page and c.section == fact.section:
            return c.id
    for c in persisted_chunks:
        if c.page_from == fact.page:
            return c.id

    return persisted_chunks[0].id


async def run_document_ingestion(document_id: UUID) -> None:
    """Background ingestion pipeline with SHA-256 deduplication and live progress:
    queued -> parsing -> chunking -> embedding -> ready (or failed).
    Applies PII masking before any LLM or embedding call.
    """
    async with AsyncSessionLocal() as db:
        doc = (await db.execute(select(Document).where(Document.id == document_id))).scalar_one_or_none()
        if not doc:
            return

        try:
            doc.error_message = None

            # Check if chunks were already persisted (e.g. retry after embedding failure)
            persisted_chunks = list(
                (
                    await db.execute(
                        select(DocumentChunk)
                        .where(DocumentChunk.document_id == doc.id)
                        .order_by(DocumentChunk.chunk_index)
                    )
                )
                .scalars()
                .all()
            )
            facts_count = 0

            if not persisted_chunks:
                # 1. Document-level SHA-256 deduplication check
                if doc.file_hash:
                    cached_doc = (
                        await db.execute(
                            select(Document)
                            .where(
                                Document.file_hash == doc.file_hash,
                                Document.status == "ready",
                                Document.parser_version == PARSER_VERSION,
                                Document.is_public_filing == doc.is_public_filing,
                                Document.id != doc.id,
                            )
                            .limit(1)
                        )
                    ).scalar_one_or_none()

                    if cached_doc is not None:
                        doc.status = "parsing"
                        doc.progress_pct = 50
                        doc.progress_message = "Identical document hash found; reusing cached chunks & embeddings..."
                        await db.commit()

                        doc.company = doc.company or cached_doc.company
                        doc.fiscal_year = doc.fiscal_year or cached_doc.fiscal_year
                        doc.period = doc.period or cached_doc.period
                        doc.basis = cached_doc.basis
                        doc.currency = cached_doc.currency
                        doc.unit = cached_doc.unit
                        doc.page_count = cached_doc.page_count
                        doc.ocr_low_confidence = cached_doc.ocr_low_confidence
                        doc.parser_version = PARSER_VERSION

                        src_chunks = list(
                            (
                                await db.execute(
                                    select(DocumentChunk)
                                    .where(DocumentChunk.document_id == cached_doc.id)
                                    .order_by(DocumentChunk.chunk_index)
                                )
                            )
                            .scalars()
                            .all()
                        )
                        chunk_id_map: dict[UUID, UUID] = {}
                        cloned_chunks: list[tuple[UUID, DocumentChunk]] = []
                        for sc in src_chunks:
                            cloned = DocumentChunk(
                                chunk_code=f"c_{str(doc.id)[:4]}_{sc.chunk_index + 1:04d}",
                                document_id=doc.id,
                                chunk_index=sc.chunk_index,
                                text=sc.text,
                                content_hash=sc.content_hash or compute_sha256(sc.text),
                                section=sc.section,
                                note_no=sc.note_no,
                                parent_path=sc.parent_path,
                                page_from=sc.page_from,
                                page_to=sc.page_to,
                                is_table=sc.is_table,
                                ocr_low_confidence=sc.ocr_low_confidence,
                                company=doc.company,
                                fiscal_year=doc.fiscal_year,
                                period=doc.period,
                                basis=doc.basis,
                                currency=doc.currency,
                                unit=doc.unit,
                                embedding=sc.embedding,
                            )
                            db.add(cloned)
                            cloned_chunks.append((sc.id, cloned))
                        await db.flush()
                        for old_id, new_chunk in cloned_chunks:
                            chunk_id_map[old_id] = new_chunk.id

                        src_facts = list(
                            (
                                await db.execute(
                                    select(FinancialFact).where(FinancialFact.document_id == cached_doc.id)
                                )
                            )
                            .scalars()
                            .all()
                        )
                        for sf in src_facts:
                            db.add(
                                FinancialFact(
                                    document_id=doc.id,
                                    company=doc.company,
                                    fiscal_year=sf.fiscal_year,
                                    period=sf.period,
                                    basis=sf.basis,
                                    currency=sf.currency,
                                    unit=sf.unit,
                                    metric_name=sf.metric_name,
                                    normalized_metric=sf.normalized_metric,
                                    value=sf.value,
                                    raw_value=sf.raw_value,
                                    includes_lease_liabilities=sf.includes_lease_liabilities,
                                    page=sf.page,
                                    section=sf.section,
                                    chunk_id=chunk_id_map.get(sf.chunk_id) if sf.chunk_id else None,
                                )
                            )

                        doc.status = "ready"
                        doc.progress_pct = 100
                        doc.progress_message = (
                            f"Ready — reused {len(src_chunks)} chunks & {len(src_facts)} facts from document hash cache."
                        )
                        await db.commit()
                        return

                # 2. Parsing
                file_path = Path(doc.file_path)
                total_pages_est = 0
                if doc.file_type == "pdf":
                    try:
                        from pypdf import PdfReader

                        total_pages_est = len(PdfReader(str(file_path)).pages)
                        doc.page_count = total_pages_est
                    except Exception:
                        total_pages_est = 0

                doc.status = "parsing"
                doc.progress_pct = 15
                doc.progress_message = (
                    f"Parsing 0 of {total_pages_est} pages with Docling..."
                    if doc.file_type == "pdf" and total_pages_est > 0
                    else "Parsing PDF layout, tables & OCR with Docling..."
                    if doc.file_type == "pdf"
                    else "Parsing structured XBRL contexts and facts..."
                )
                await db.commit()

                if doc.file_type == "pdf":
                    page_progress = {"completed": 0, "total": total_pages_est}

                    def _on_page(completed: int, total: int) -> None:
                        page_progress["completed"] = completed
                        page_progress["total"] = total

                    parse_task = asyncio.create_task(
                        asyncio.to_thread(parse_pdf_with_docling, file_path, _on_page)
                    )
                    last_reported = -1
                    while not parse_task.done():
                        await asyncio.sleep(1.5)
                        done_p = page_progress["completed"]
                        tot_p = page_progress["total"] or total_pages_est
                        if done_p != last_reported and tot_p > 0:
                            last_reported = done_p
                            doc.progress_pct = 15 + int(30 * min(done_p / tot_p, 1.0))
                            doc.progress_message = f"Parsed {done_p} of {tot_p} pages..."
                            await db.commit()
                    parsed = await parse_task
                else:
                    parsed = await asyncio.to_thread(parse_xbrl_file, file_path)

                doc.company = doc.company or parsed.company
                doc.fiscal_year = doc.fiscal_year or parsed.fiscal_year
                doc.period = doc.period or parsed.period
                doc.basis = parsed.basis or doc.basis
                doc.currency = parsed.currency or doc.currency
                doc.unit = parsed.unit or doc.unit
                doc.page_count = parsed.page_count
                doc.ocr_low_confidence = parsed.ocr_low_confidence
                doc.parser_version = PARSER_VERSION
                doc.progress_pct = 45
                doc.progress_message = (
                    f"Parsed {len(parsed.blocks)} blocks across {doc.page_count or '?'} pages; scrubbing PII..."
                )
                await db.commit()

                # 3. Scrub PII before any LLM or embedding call
                masked_blocks: list[ParsedBlock] = []
                for blk in parsed.blocks:
                    masked_blocks.append(
                        ParsedBlock(
                            text=mask_pii(blk.text, is_public_filing=doc.is_public_filing),
                            page_from=blk.page_from,
                            page_to=blk.page_to,
                            section=blk.section,
                            note_no=blk.note_no,
                            parent_path=blk.parent_path,
                            is_table=blk.is_table,
                            ocr_low_confidence=blk.ocr_low_confidence,
                        )
                    )

                # 4. Semantic Chunking (pass embed_fn=None if we want fast lexical fallback on huge docs, or NIM)
                doc.status = "chunking"
                doc.progress_pct = 55
                doc.progress_message = f"Building semantic chunks & atomic tables from {len(masked_blocks)} blocks..."
                await db.commit()

                doc_meta = {
                    "company": doc.company,
                    "fiscal_year": doc.fiscal_year,
                    "period": doc.period,
                    "basis": doc.basis,
                    "currency": doc.currency,
                    "unit": doc.unit,
                }

                semantic_chunks = await semantic_chunk_blocks(
                    masked_blocks,
                    doc_metadata=doc_meta,
                    embed_fn=embed_texts_with_retry,
                )

                # Persist chunks & facts immediately so retries can resume from embedding
                for idx, sc in enumerate(semantic_chunks):
                    chunk_row = DocumentChunk(
                        chunk_code=f"c_{str(doc.id)[:4]}_{idx + 1:04d}",
                        document_id=doc.id,
                        chunk_index=idx,
                        text=sc.text,
                        content_hash=compute_sha256(sc.text),
                        section=sc.section,
                        note_no=sc.note_no,
                        parent_path=sc.parent_path,
                        page_from=sc.page_from,
                        page_to=sc.page_to,
                        is_table=sc.is_table,
                        ocr_low_confidence=sc.ocr_low_confidence,
                        company=doc.company,
                        fiscal_year=doc.fiscal_year,
                        period=doc.period,
                        basis=doc.basis,
                        currency=doc.currency,
                        unit=doc.unit,
                        embedding=None,
                    )
                    db.add(chunk_row)
                    persisted_chunks.append(chunk_row)

                await db.flush()

                for fact in parsed.facts:
                    db.add(
                        FinancialFact(
                            document_id=doc.id,
                            company=doc.company,
                            fiscal_year=fact.fiscal_year or doc.fiscal_year,
                            period=fact.period or doc.period,
                            basis=fact.basis or doc.basis,
                            currency=fact.currency or doc.currency,
                            unit=fact.unit or doc.unit,
                            metric_name=mask_pii(fact.metric_name, is_public_filing=doc.is_public_filing),
                            normalized_metric=fact.normalized_metric,
                            value=fact.value,
                            raw_value=fact.raw_value,
                            includes_lease_liabilities=fact.includes_lease_liabilities,
                            page=fact.page,
                            section=fact.section,
                            chunk_id=_resolve_fact_chunk_id(fact, masked_blocks, persisted_chunks),
                        )
                    )
                facts_count = len(parsed.facts)
                await db.commit()
            else:
                facts_count = len(
                    (
                        await db.execute(
                            select(FinancialFact.id).where(FinancialFact.document_id == doc.id)
                        )
                    ).all()
                )

            # 5. Chunk-level SHA-256 embedding cache + batched embedding with resume support
            doc.status = "embedding"
            doc.progress_pct = 65

            unembedded = [c for c in persisted_chunks if c.embedding is None]
            already_embedded = len(persisted_chunks) - len(unembedded)

            unique_hashes = list({c.content_hash for c in unembedded if c.content_hash})
            cached_vectors_by_hash: dict[str, list[float]] = {}
            if unique_hashes:
                existing_rows = (
                    await db.execute(
                        select(DocumentChunk.content_hash, DocumentChunk.embedding).where(
                            DocumentChunk.content_hash.in_(unique_hashes),
                            DocumentChunk.embedding.is_not(None),
                        )
                    )
                ).all()
                for c_hash, emb in existing_rows:
                    if c_hash and emb is not None and c_hash not in cached_vectors_by_hash:
                        cached_vectors_by_hash[c_hash] = list(emb)

            to_embed: list[DocumentChunk] = []
            reused_count = already_embedded
            for c in unembedded:
                if c.content_hash and c.content_hash in cached_vectors_by_hash:
                    c.embedding = cached_vectors_by_hash[c.content_hash]
                    reused_count += 1
                else:
                    to_embed.append(c)

            total_missing = len(to_embed)
            doc.progress_message = (
                f"Embedding {total_missing} remaining chunks ({reused_count} cached/done)..."
            )
            await db.commit()

            batch_size = 32
            skipped_count = 0
            skipped_details: list[dict] = []
            for start in range(0, total_missing, batch_size):
                batch_chunks = to_embed[start : start + batch_size]
                batch_texts = [c.text for c in batch_chunks]
                batch_vecs, batch_skipped = await embed_texts_resilient(
                    batch_texts, batch_size=batch_size
                )
                skipped_count += batch_skipped
                for c, vec in zip(batch_chunks, batch_vecs):
                    if vec is not None:
                        c.embedding = vec
                    else:
                        skipped_details.append(
                            {
                                "chunk_code": c.chunk_code,
                                "section": c.section or c.note_no or "General",
                                "page": c.page_from,
                                "reason": "Rejected by embedding safety screening (indexed via FTS only)",
                                "preview": c.text[:140] + ("..." if len(c.text) > 140 else ""),
                            }
                        )

                done = min(start + len(batch_chunks), total_missing)
                doc.progress_pct = 65 + int(30 * (done / max(total_missing, 1)))
                skip_note = f", {skipped_count} skipped by safety filter" if skipped_count else ""
                doc.progress_message = (
                    f"Embedded {done}/{total_missing} new chunks ({reused_count} cached/done{skip_note})..."
                )
                await db.commit()

            doc.skipped_chunks = skipped_details
            doc.status = "ready"
            doc.progress_pct = 100
            skip_summary = f", {skipped_count} skipped by safety filter" if skipped_count else ""
            doc.progress_message = (
                f"Ready — {len(persisted_chunks)} chunks ({reused_count} cached{skip_summary}) and {facts_count} facts indexed."
            )
            await db.commit()
        except Exception as exc:
            doc.status = "failed"
            doc.error_message = str(exc)
            doc.progress_message = f"Failed: {exc}"
            await db.commit()
