from pathlib import Path
from uuid import UUID

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.models.entities import Document, DocumentChunk, FinancialFact
from app.services.chunker import ParsedBlock, semantic_chunk_blocks
from app.services.embeddings import embed_texts_with_retry
from app.services.parsers import parse_pdf_with_docling, parse_xbrl_file
from app.services.pii_masker import mask_pii


async def run_document_ingestion(document_id: UUID) -> None:
    """Background ingestion pipeline:
    queued -> parsing -> chunking -> embedding -> ready (or failed).
    Applies PII masking before any LLM or embedding call.
    """
    async with AsyncSessionLocal() as db:
        doc = (await db.execute(select(Document).where(Document.id == document_id))).scalar_one_or_none()
        if not doc:
            return

        try:
            doc.status = "parsing"
            await db.commit()

            file_path = Path(doc.file_path)
            if doc.file_type == "pdf":
                parsed = parse_pdf_with_docling(file_path)
            else:
                parsed = parse_xbrl_file(file_path)

            doc.company = doc.company or parsed.company
            doc.fiscal_year = doc.fiscal_year or parsed.fiscal_year
            doc.period = doc.period or parsed.period
            doc.basis = parsed.basis or doc.basis
            doc.currency = parsed.currency or doc.currency
            doc.unit = parsed.unit or doc.unit
            doc.page_count = parsed.page_count
            doc.ocr_low_confidence = parsed.ocr_low_confidence

            # Scrub PII from all parsed blocks before chunking or embedding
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

            doc.status = "chunking"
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

            doc.status = "embedding"
            await db.commit()

            texts = [c.text for c in semantic_chunks]
            vectors = await embed_texts_with_retry(texts) if texts else []

            chunk_rows: list[DocumentChunk] = []
            for idx, sc in enumerate(semantic_chunks):
                chunk_code = f"c_{str(doc.id)[:4]}_{idx + 1:04d}"
                row = DocumentChunk(
                    chunk_code=chunk_code,
                    document_id=doc.id,
                    chunk_index=idx,
                    text=sc.text,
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
                    embedding=vectors[idx] if idx < len(vectors) else None,
                )
                db.add(row)
                chunk_rows.append(row)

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
                    )
                )

            doc.status = "ready"
            await db.commit()
        except Exception as exc:
            doc.status = "failed"
            doc.error_message = str(exc)
            await db.commit()
