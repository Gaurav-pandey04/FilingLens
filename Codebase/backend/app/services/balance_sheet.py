from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import Document, DocumentChunk, FinancialFact
from app.schemas import BalanceSheetResponse, BalanceSheetSegment, CitationDetail
from app.services.calculator import _select_best_facts, normalize_to_target_unit

ASSET_SEGMENTS: list[tuple[str, str]] = [
    ("property_plant_equipment", "Property, Plant & Equipment"),
    ("goodwill", "Goodwill"),
    ("intangible_assets", "Intangible Assets"),
    ("non_current_investments", "Non-Current Investments"),
    ("current_investments", "Current Investments"),
    ("trade_receivables", "Trade Receivables"),
    ("cash_and_equivalents", "Cash & Equivalents"),
    ("other_assets", "Other Assets"),
]

FUNDING_SEGMENTS: list[tuple[str, str]] = [
    ("total_equity", "Total Equity"),
    ("total_debt", "Borrowings"),
    ("lease_liabilities", "Lease Liabilities"),
    ("trade_payables", "Trade Payables"),
    ("other_liabilities", "Other Liabilities"),
]


def _r2(val: Decimal) -> float:
    return float(val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _norm_fact(fact: FinancialFact | None, target_unit: str) -> float | None:
    if fact is None:
        return None
    return _r2(normalize_to_target_unit(float(fact.value), fact.unit, target_unit))


def build_balance_sheet_payload(
    *,
    doc: Document,
    all_facts: list[FinancialFact],
    chunks_by_id: dict[UUID, DocumentChunk],
    basis: str | None = None,
    fiscal_year: str | None = None,
) -> BalanceSheetResponse:
    """Pure-Python deterministic Balance Sheet segment builder (never LLM math)."""
    available_bases = sorted({f.basis.lower() for f in all_facts if f.basis}) or [doc.basis or "consolidated"]
    selected_basis = (
        basis.lower()
        if basis and basis.lower() in available_bases
        else ("consolidated" if "consolidated" in available_bases else available_bases[0])
    )

    basis_facts = [f for f in all_facts if (f.basis or "").lower() == selected_basis]
    available_fys = sorted({f.fiscal_year for f in basis_facts if f.fiscal_year}, reverse=True)

    selected_fy = (
        fiscal_year
        if fiscal_year and fiscal_year in available_fys
        else (available_fys[0] if available_fys else doc.fiscal_year)
    )
    prev_fy: str | None = None
    if selected_fy and selected_fy in available_fys:
        idx = available_fys.index(selected_fy)
        if idx + 1 < len(available_fys):
            prev_fy = available_fys[idx + 1]

    curr_rows = [f for f in basis_facts if (not selected_fy or f.fiscal_year == selected_fy)]
    prev_rows = [f for f in basis_facts if prev_fy and f.fiscal_year == prev_fy]

    best_curr = _select_best_facts(curr_rows)
    best_prev = _select_best_facts(prev_rows)

    target_unit = doc.unit or (curr_rows[0].unit if curr_rows else "INR crore")
    target_currency = doc.currency or (curr_rows[0].currency if curr_rows else "INR")

    # Avoid double-counting investments: only show generic "investments" if neither split exists
    asset_defs = list(ASSET_SEGMENTS)
    has_split_inv = any(
        k in best_curr or k in best_prev for k in ("non_current_investments", "current_investments")
    )
    if not has_split_inv and ("investments" in best_curr or "investments" in best_prev):
        asset_defs.insert(3, ("investments", "Investments"))

    def _make_segment(key: str, label: str, category: str) -> BalanceSheetSegment:
        cf = best_curr.get(key)
        pf = best_prev.get(key)

        # Fallback: if total_equity is absent, sum share_capital + other_equity without double counting
        if key == "total_equity" and cf is None and ("share_capital" in best_curr or "other_equity" in best_curr):
            sc_v = _norm_fact(best_curr.get("share_capital"), target_unit) or 0.0
            oe_v = _norm_fact(best_curr.get("other_equity"), target_unit) or 0.0
            val: float | None = round(sc_v + oe_v, 2)
            cf_ref = best_curr.get("share_capital") or best_curr.get("other_equity")
        else:
            val = _norm_fact(cf, target_unit)
            cf_ref = cf

        if key == "total_equity" and pf is None and ("share_capital" in best_prev or "other_equity" in best_prev):
            sc_p = _norm_fact(best_prev.get("share_capital"), target_unit) or 0.0
            oe_p = _norm_fact(best_prev.get("other_equity"), target_unit) or 0.0
            pval: float | None = round(sc_p + oe_p, 2)
        else:
            pval = _norm_fact(pf, target_unit)

        change: float | None = round(val - pval, 2) if (val is not None and pval is not None) else None
        change_pct: float | None = (
            round(((val - pval) / abs(pval)) * 100.0, 2)
            if (val is not None and pval is not None and pval != 0)
            else None
        )

        chunk_obj = chunks_by_id.get(cf_ref.chunk_id) if (cf_ref and cf_ref.chunk_id) else None
        citation = (
            CitationDetail(
                document_name=doc.filename,
                section=chunk_obj.note_no or chunk_obj.section or (cf_ref.section if cf_ref else None),
                page=chunk_obj.page_from or (cf_ref.page if cf_ref else None),
                basis=selected_basis,
                unit=target_unit,
                text=chunk_obj.text,
                ocr_low_confidence=chunk_obj.ocr_low_confidence,
            )
            if chunk_obj is not None
            else None
        )

        return BalanceSheetSegment(
            key=key,
            label=label,
            category=category,  # type: ignore[arg-type]
            value=val,
            previous_value=pval,
            change=change,
            change_pct=change_pct,
            unit=target_unit,
            page=(cf_ref.page if cf_ref else None) or (chunk_obj.page_from if chunk_obj else None),
            chunk_id=(chunk_obj.chunk_code if chunk_obj else (str(cf_ref.chunk_id) if cf_ref and cf_ref.chunk_id else None)),
            citation=citation,
        )

    asset_segs = [_make_segment(k, lbl, "assets") for k, lbl in asset_defs]
    funding_segs = [_make_segment(k, lbl, "funding") for k, lbl in FUNDING_SEGMENTS]

    # Reported totals (never double counting parts + subtotals)
    rep_assets = _norm_fact(best_curr.get("total_assets"), target_unit)
    if rep_assets is None and ("current_assets" in best_curr or "non_current_assets" in best_curr):
        ca = _norm_fact(best_curr.get("current_assets"), target_unit) or 0.0
        nca = _norm_fact(best_curr.get("non_current_assets"), target_unit) or 0.0
        rep_assets = round(ca + nca, 2)

    prev_rep_assets = _norm_fact(best_prev.get("total_assets"), target_unit)
    if prev_rep_assets is None and ("current_assets" in best_prev or "non_current_assets" in best_prev):
        ca_p = _norm_fact(best_prev.get("current_assets"), target_unit) or 0.0
        nca_p = _norm_fact(best_prev.get("non_current_assets"), target_unit) or 0.0
        prev_rep_assets = round(ca_p + nca_p, 2)

    rep_funding = _norm_fact(best_curr.get("total_equity_and_liabilities"), target_unit)
    if rep_funding is None:
        eq_c = next((s.value for s in funding_segs if s.key == "total_equity"), None)
        liab_c = _norm_fact(best_curr.get("total_liabilities"), target_unit)
        if liab_c is None and ("current_liabilities" in best_curr or "non_current_liabilities" in best_curr):
            cl = _norm_fact(best_curr.get("current_liabilities"), target_unit) or 0.0
            ncl = _norm_fact(best_curr.get("non_current_liabilities"), target_unit) or 0.0
            liab_c = round(cl + ncl, 2)
        if eq_c is not None and liab_c is not None:
            rep_funding = round(eq_c + liab_c, 2)
        elif rep_assets is not None:
            rep_funding = rep_assets

    prev_rep_funding = _norm_fact(best_prev.get("total_equity_and_liabilities"), target_unit)
    if prev_rep_funding is None:
        eq_p = next((s.previous_value for s in funding_segs if s.key == "total_equity"), None)
        liab_p = _norm_fact(best_prev.get("total_liabilities"), target_unit)
        if liab_p is None and ("current_liabilities" in best_prev or "non_current_liabilities" in best_prev):
            cl_p = _norm_fact(best_prev.get("current_liabilities"), target_unit) or 0.0
            ncl_p = _norm_fact(best_prev.get("non_current_liabilities"), target_unit) or 0.0
            liab_p = round(cl_p + ncl_p, 2)
        if eq_p is not None and liab_p is not None:
            prev_rep_funding = round(eq_p + liab_p, 2)
        elif prev_rep_assets is not None:
            prev_rep_funding = prev_rep_assets

    # Unexplained & Exceed-Total checks
    sum_assets = round(sum(s.value for s in asset_segs if s.value is not None), 2)
    prev_sum_assets = round(sum(s.previous_value for s in asset_segs if s.previous_value is not None), 2)
    assets_exceed = bool(rep_assets is not None and rep_assets > 0 and sum_assets > rep_assets * 1.005)
    unexplained_assets = (
        round(rep_assets - sum_assets, 2)
        if (rep_assets is not None and not assets_exceed and rep_assets - sum_assets > 0.01)
        else None
    )
    prev_unexplained_assets = (
        round(prev_rep_assets - prev_sum_assets, 2)
        if (prev_rep_assets is not None and prev_rep_assets - prev_sum_assets > 0.01)
        else None
    )

    sum_funding = round(sum(s.value for s in funding_segs if s.value is not None), 2)
    prev_sum_funding = round(sum(s.previous_value for s in funding_segs if s.previous_value is not None), 2)
    funding_exceed = bool(rep_funding is not None and rep_funding > 0 and sum_funding > rep_funding * 1.005)
    unexplained_funding = (
        round(rep_funding - sum_funding, 2)
        if (rep_funding is not None and not funding_exceed and rep_funding - sum_funding > 0.01)
        else None
    )
    prev_unexplained_funding = (
        round(prev_rep_funding - prev_sum_funding, 2)
        if (prev_rep_funding is not None and prev_rep_funding - prev_sum_funding > 0.01)
        else None
    )

    return BalanceSheetResponse(
        document_id=doc.id,
        filename=doc.filename,
        basis=selected_basis,
        currency=target_currency,
        unit=target_unit,
        selected_fiscal_year=selected_fy,
        previous_fiscal_year=prev_fy,
        available_fiscal_years=available_fys,
        available_bases=available_bases,
        assets=asset_segs,
        funding=funding_segs,
        reported_total_assets=rep_assets,
        previous_reported_total_assets=prev_rep_assets,
        reported_total_funding=rep_funding,
        previous_reported_total_funding=prev_rep_funding,
        unexplained_assets=unexplained_assets,
        previous_unexplained_assets=prev_unexplained_assets,
        assets_exceed_total=assets_exceed,
        unexplained_funding=unexplained_funding,
        previous_unexplained_funding=prev_unexplained_funding,
        funding_exceed_total=funding_exceed,
        notice="Not investment advice",
    )


async def get_document_balance_sheet(
    db: AsyncSession,
    *,
    document_id: UUID,
    workspace_id: UUID,
    basis: str | None = None,
    fiscal_year: str | None = None,
) -> BalanceSheetResponse | None:
    doc = (
        await db.execute(
            select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not doc:
        return None

    facts = list(
        (
            await db.execute(
                select(FinancialFact).where(FinancialFact.document_id == document_id)
            )
        )
        .scalars()
        .all()
    )

    chunk_ids = list({f.chunk_id for f in facts if f.chunk_id is not None})
    chunks_by_id: dict[UUID, DocumentChunk] = {}
    if chunk_ids:
        chunk_rows = (
            await db.execute(
                select(DocumentChunk).where(DocumentChunk.id.in_(chunk_ids))
            )
        ).scalars().all()
        chunks_by_id = {c.id: c for c in chunk_rows}

    return build_balance_sheet_payload(
        doc=doc,
        all_facts=facts,
        chunks_by_id=chunks_by_id,
        basis=basis,
        fiscal_year=fiscal_year,
    )
