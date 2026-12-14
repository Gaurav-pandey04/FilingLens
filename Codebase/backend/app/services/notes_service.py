from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import AnalystNote, ClaimAnalysis, Document, DocumentChunk

MANDATORY_MISMATCH_CHECKS = [
    "Basis & Currency Alignment Check: Verify whether the press release and reference filing use the same accounting basis (consolidated vs. standalone) and currency/unit (INR crore, lakh, million).",
    "Restatements & Reclassifications Check: Check footnotes and prior-period comparatives for any restatements, discontinued operations, or line-item reclassifications.",
    "Investor Relations (IR) Escalation: Flag the discrepancy to Investor Relations for formal management clarification before relying on the stated figure.",
]


def _format_citation_label(cid: str, citation_map: dict[str, str] | None) -> str:
    if citation_map and cid in citation_map:
        return citation_map[cid]
    return cid


def build_analyst_note_markdown(
    *,
    title: str,
    verified_claims: list[dict],
    citation_map: dict[str, str] | None = None,
) -> tuple[str, list[str], list[str]]:
    """Build an editable Markdown analyst note from verified claims.

    Automatically appends the 3 mandatory follow-up checks whenever any claim
    has verdict == 'does not match'. Always includes 'Not investment advice'.
    """
    has_mismatch = any(c.get("verdict") == "does not match" for c in verified_claims)
    cited_ids: list[str] = []

    lines = [
        f"# {title}",
        "",
        "## Claim Verification Summary",
        "",
        "| Claim | Period | Basis | Stated Value | Verdict | Reported Value | Citations |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]

    for c in verified_claims:
        cids = c.get("chunk_ids", []) or []
        for cid in cids:
            if cid not in cited_ids:
                cited_ids.append(cid)
        cite_labels = [_format_citation_label(cid, citation_map) for cid in cids]
        cite_str = "; ".join(cite_labels) if cite_labels else "—"
        lines.append(
            f"| {c.get('metric', '')} | {c.get('period', '')} | {c.get('basis', '')} | "
            f"{c.get('stated_value', '')} {c.get('unit', '')} | **{c.get('verdict', '')}** | "
            f"{c.get('reported_value') or 'N/A'} | {cite_str} |"
        )

    lines.extend(["", "## Detailed Findings", ""])
    for c in verified_claims:
        cids = c.get("chunk_ids", []) or []
        cite_labels = [_format_citation_label(cid, citation_map) for cid in cids]
        cite_str = f" (Sources: {'; '.join(cite_labels)})" if cite_labels else ""
        lines.append(f"- **{c.get('metric', '')} ({c.get('period', '')}):** {c.get('explanation', '')}{cite_str}")

    follow_ups: list[str] = []
    if has_mismatch:
        follow_ups = list(MANDATORY_MISMATCH_CHECKS)
        lines.extend(["", "## Mandatory Follow-up Checks (Mismatch Detected)", ""])
        for idx, check in enumerate(follow_ups, start=1):
            lines.append(f"{idx}. {check}")

    lines.extend(["", "---", "*Notice: Not investment advice.*"])
    return "\n".join(lines), follow_ups, cited_ids


async def create_analyst_note(
    db: AsyncSession,
    *,
    claim_analysis_id: UUID,
    title: str | None = None,
    workspace_id: UUID | None = None,
) -> AnalystNote:
    analysis = (
        await db.execute(select(ClaimAnalysis).where(ClaimAnalysis.id == claim_analysis_id))
    ).scalar_one_or_none()
    if not analysis:
        raise ValueError("ClaimAnalysis not found")

    verified_claims = analysis.verified_claims or []
    all_cids = {
        cid
        for c in verified_claims
        for cid in (c.get("chunk_ids") or [])
    }
    citation_map: dict[str, str] = {}
    for c in verified_claims:
        for cit in c.get("citations") or []:
            if isinstance(cit, dict) and cit.get("chunk_id") and cit.get("label"):
                citation_map[cit["chunk_id"]] = cit["label"]

    missing_cids = [cid for cid in all_cids if cid not in citation_map]
    if missing_cids:
        rows = (
            await db.execute(
                select(DocumentChunk, Document.filename)
                .join(Document, Document.id == DocumentChunk.document_id)
                .where(DocumentChunk.chunk_code.in_(missing_cids))
            )
        ).all()
        for chunk, filename in rows:
            p_from = chunk.page_from or 1
            p_to = chunk.page_to or p_from
            page_str = f"p.{p_from}" if p_from == p_to else f"p.{p_from}-{p_to}"
            sec = chunk.section or "General"
            citation_map[chunk.chunk_code] = f"{filename} · {sec} · {page_str}"

    note_title = title or f"Analyst Verification Note ({str(analysis.id)[:8]})"
    md, follow_ups, cited_ids = build_analyst_note_markdown(
        title=note_title,
        verified_claims=verified_claims,
        citation_map=citation_map,
    )

    note = AnalystNote(
        workspace_id=workspace_id or analysis.workspace_id,
        claim_analysis_id=analysis.id,
        title=note_title,
        content_markdown=md,
        follow_up_checks=follow_ups,
        cited_chunk_ids=cited_ids,
    )
    db.add(note)
    await db.commit()
    await db.refresh(note)
    return note
