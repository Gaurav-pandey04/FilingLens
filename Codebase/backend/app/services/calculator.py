from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import FinancialFact
from app.schemas import CalculateRequest, CalculateResponse, MetricInput, RatioResult

_UNIT_MULTIPLIERS: dict[str, Decimal] = {
    "unit": Decimal("1"),
    "thousand": Decimal("1000"),
    "lakh": Decimal("100000"),
    "million": Decimal("1000000"),
    "crore": Decimal("10000000"),
    "billion": Decimal("1000000000"),
}


def extract_scale(unit_str: str) -> Decimal:
    low = unit_str.lower()
    for name, mult in _UNIT_MULTIPLIERS.items():
        if name in low:
            return mult
    return Decimal("1")


def normalize_to_target_unit(value: float | Decimal, from_unit: str, target_unit: str) -> Decimal:
    """Normalize numeric financial values across crore, lakh, million, billion, thousand."""
    d_val = Decimal(str(value))
    from_scale = extract_scale(from_unit)
    to_scale = extract_scale(target_unit)
    return (d_val * from_scale) / to_scale


def validate_same_basis_and_currency(
    operands: list[MetricInput],
    expected_basis: str,
    expected_currency: str,
) -> None:
    for op in operands:
        if op.basis.lower() != expected_basis.lower():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Basis mismatch: expected '{expected_basis}', got '{op.basis}'.",
            )
        if op.currency.upper() != expected_currency.upper():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Currency mismatch: expected '{expected_currency}', got '{op.currency}'.",
            )


def _round_dec(val: Decimal, places: int = 2) -> float:
    q = Decimal("10") ** (-places)
    return float(val.quantize(q, rounding=ROUND_HALF_UP))


def _fmt_input(val: Decimal | None, target_unit: str) -> str:
    if val is None:
        return "missing"
    return f"{_round_dec(val, 2):,.2f} {target_unit}"


def compute_ratios_from_inputs(
    metrics: dict[str, MetricInput],
    *,
    ratios: list[str],
    basis: str,
    currency: str,
    target_unit: str,
) -> CalculateResponse:
    """Pure Python deterministic financial ratio calculator (never LLM math)."""
    validate_same_basis_and_currency(list(metrics.values()), basis, currency)

    def get_norm(key: str) -> Decimal | None:
        item = metrics.get(key)
        if item is None:
            return None
        return normalize_to_target_unit(item.value, item.unit, target_unit)

    resolved_metrics: dict[str, float] = {}
    for key in metrics:
        norm_val = get_norm(key)
        if norm_val is not None:
            resolved_metrics[key] = _round_dec(norm_val, 2)

    results: list[RatioResult] = []

    for ratio_name in ratios:
        if ratio_name == "operating_margin":
            op_profit = get_norm("operating_profit")
            rev = get_norm("revenue")
            inputs = {
                "operating_profit": _fmt_input(op_profit, target_unit),
                "revenue": _fmt_input(rev, target_unit),
            }
            if op_profit is None or rev is None or rev == 0:
                results.append(
                    RatioResult(
                        ratio="operating_margin",
                        value=None,
                        display="unavailable",
                        formula="operating_profit / revenue * 100",
                        basis=basis,
                        currency=currency,
                        note="Requires non-zero revenue and operating_profit.",
                        inputs_used=inputs,
                    )
                )
            else:
                pct = _round_dec((op_profit / rev) * Decimal("100"), 2)
                results.append(
                    RatioResult(
                        ratio="operating_margin",
                        value=pct,
                        display=f"{pct}%",
                        formula="operating_profit / revenue * 100",
                        basis=basis,
                        currency=currency,
                        inputs_used=inputs,
                    )
                )

        elif ratio_name == "yoy_growth":
            curr = get_norm("revenue")
            prev = get_norm("previous_revenue")
            inputs = {
                "revenue": _fmt_input(curr, target_unit),
                "previous_revenue": _fmt_input(prev, target_unit),
            }
            if curr is None or prev is None:
                results.append(
                    RatioResult(
                        ratio="yoy_growth",
                        value=None,
                        display="unavailable",
                        formula="(current_revenue - previous_revenue) / previous_revenue * 100",
                        basis=basis,
                        currency=currency,
                        note="Requires revenue and previous_revenue.",
                        inputs_used=inputs,
                    )
                )
            elif prev <= 0:
                results.append(
                    RatioResult(
                        ratio="yoy_growth",
                        value="not meaningful",
                        display="not meaningful",
                        formula="(current_revenue - previous_revenue) / previous_revenue * 100",
                        basis=basis,
                        currency=currency,
                        note="Previous period value is <= 0.",
                        inputs_used=inputs,
                    )
                )
            else:
                pct = _round_dec(((curr - prev) / prev) * Decimal("100"), 2)
                results.append(
                    RatioResult(
                        ratio="yoy_growth",
                        value=pct,
                        display=f"{pct}%",
                        formula="(current_revenue - previous_revenue) / previous_revenue * 100",
                        basis=basis,
                        currency=currency,
                        inputs_used=inputs,
                    )
                )

        elif ratio_name == "return_on_equity":
            pat = get_norm("net_profit")
            open_eq = get_norm("opening_equity")
            close_eq = get_norm("closing_equity")
            total_eq = get_norm("total_equity")

            avg_eq: Decimal | None = None
            note = None
            if open_eq is not None and (close_eq is not None or total_eq is not None):
                end_eq = close_eq if close_eq is not None else total_eq
                avg_eq = (open_eq + end_eq) / Decimal("2")
                inputs = {
                    "net_profit": _fmt_input(pat, target_unit),
                    "opening_equity": _fmt_input(open_eq, target_unit),
                    "closing_equity": _fmt_input(end_eq, target_unit),
                }
            elif total_eq is not None or close_eq is not None:
                avg_eq = total_eq if total_eq is not None else close_eq
                note = "Used closing equity because opening_equity was not available."
                inputs = {
                    "net_profit": _fmt_input(pat, target_unit),
                    "total_equity": _fmt_input(avg_eq, target_unit),
                }
            else:
                inputs = {
                    "net_profit": _fmt_input(pat, target_unit),
                    "total_equity": "missing",
                }

            if pat is None or avg_eq is None or avg_eq == 0:
                results.append(
                    RatioResult(
                        ratio="return_on_equity",
                        value=None,
                        display="unavailable",
                        formula="net_profit / average_equity * 100",
                        basis=basis,
                        currency=currency,
                        note="Requires net_profit and opening/closing or total equity.",
                        inputs_used=inputs,
                    )
                )
            else:
                pct = _round_dec((pat / avg_eq) * Decimal("100"), 2)
                results.append(
                    RatioResult(
                        ratio="return_on_equity",
                        value=pct,
                        display=f"{pct}%",
                        formula="net_profit / average_equity * 100",
                        basis=basis,
                        currency=currency,
                        note=note,
                        inputs_used=inputs,
                    )
                )

        elif ratio_name == "debt_to_equity":
            debt = get_norm("total_debt")
            eq = get_norm("closing_equity") or get_norm("total_equity")
            inputs = {
                "total_debt": _fmt_input(debt, target_unit),
                "total_equity": _fmt_input(eq, target_unit),
            }
            lease_flag = (
                metrics["total_debt"].includes_lease_liabilities
                if "total_debt" in metrics
                else None
            )
            lease_note = (
                "Lease liabilities included in total_debt."
                if lease_flag is True
                else "Lease liabilities excluded from total_debt."
                if lease_flag is False
                else "Lease liability inclusion not explicitly specified in source."
            )
            if debt is None or eq is None or eq == 0:
                results.append(
                    RatioResult(
                        ratio="debt_to_equity",
                        value=None,
                        display="unavailable",
                        formula="total_debt / total_equity",
                        basis=basis,
                        currency=currency,
                        includes_lease_liabilities=lease_flag,
                        note=lease_note,
                        inputs_used=inputs,
                    )
                )
            else:
                ratio_val = _round_dec(debt / eq, 2)
                results.append(
                    RatioResult(
                        ratio="debt_to_equity",
                        value=ratio_val,
                        display=f"{ratio_val}x",
                        formula="total_debt / total_equity",
                        basis=basis,
                        currency=currency,
                        includes_lease_liabilities=lease_flag,
                        note=lease_note,
                        inputs_used=inputs,
                    )
                )

        elif ratio_name == "current_ratio":
            ca = get_norm("current_assets")
            cl = get_norm("current_liabilities")
            inputs = {
                "current_assets": _fmt_input(ca, target_unit),
                "current_liabilities": _fmt_input(cl, target_unit),
            }
            if ca is None or cl is None or cl == 0:
                results.append(
                    RatioResult(
                        ratio="current_ratio",
                        value=None,
                        display="unavailable",
                        formula="current_assets / current_liabilities",
                        basis=basis,
                        currency=currency,
                        note="Requires non-zero current_liabilities and current_assets.",
                        inputs_used=inputs,
                    )
                )
            else:
                ratio_val = _round_dec(ca / cl, 2)
                results.append(
                    RatioResult(
                        ratio="current_ratio",
                        value=ratio_val,
                        display=f"{ratio_val}x",
                        formula="current_assets / current_liabilities",
                        basis=basis,
                        currency=currency,
                        inputs_used=inputs,
                    )
                )

        elif ratio_name == "free_cash_flow":
            ocf = get_norm("operating_cash_flow")
            capex = get_norm("capex")
            inputs = {
                "operating_cash_flow": _fmt_input(ocf, target_unit),
                "capex": _fmt_input(capex, target_unit),
            }
            if ocf is None or capex is None:
                results.append(
                    RatioResult(
                        ratio="free_cash_flow",
                        value=None,
                        display="unavailable",
                        formula="operating_cash_flow - capex",
                        basis=basis,
                        currency=currency,
                        unit=target_unit,
                        note="Requires operating_cash_flow and capex.",
                        inputs_used=inputs,
                    )
                )
            else:
                fcf = _round_dec(ocf - abs(capex), 2)
                results.append(
                    RatioResult(
                        ratio="free_cash_flow",
                        value=fcf,
                        display=f"{fcf} {target_unit}",
                        formula="operating_cash_flow - capex",
                        basis=basis,
                        currency=currency,
                        unit=target_unit,
                        inputs_used=inputs,
                    )
                )

    return CalculateResponse(
        basis=basis,
        currency=currency,
        target_unit=target_unit,
        resolved_metrics=resolved_metrics,
        results=results,
    )


def _fact_priority_score(fact: FinancialFact) -> tuple[int, int, float, int]:
    """Deterministic ranking when multiple FinancialFact rows share a normalized_metric."""
    label = (fact.metric_name or "").strip().lower()
    is_total = 1 if ("total" in label or label in {"currentassets", "currentliabilities", "revenuefromoperations", "profitforperiod", "totalequity"}) else 0
    is_partial = 1 if any(bad in label for bad in ("other", "noncurrent", "non-current", "deferred", "proceeds")) else 0
    page_score = -(fact.page or 9999)
    return (is_total - is_partial * 2, 1 if float(fact.value) != 0 else 0, abs(float(fact.value)), page_score)


def _select_best_facts(rows: list[FinancialFact]) -> dict[str, FinancialFact]:
    best: dict[str, FinancialFact] = {}
    for row in rows:
        existing = best.get(row.normalized_metric)
        if existing is None or _fact_priority_score(row) > _fact_priority_score(existing):
            best[row.normalized_metric] = row
    return best


async def calculate_ratios_from_db(db: AsyncSession, req: CalculateRequest) -> CalculateResponse:
    metrics: dict[str, MetricInput] = {}
    selected_fy: str | None = req.fiscal_year
    prev_fy: str | None = req.previous_fiscal_year
    available_fys: list[str] = []

    if req.document_id is not None:
        stmt = select(FinancialFact).where(
            FinancialFact.document_id == req.document_id,
        )
        all_rows = [
            r
            for r in (await db.execute(stmt)).scalars().all()
            if r.basis.lower() == req.basis.lower() and r.currency.upper() == req.currency.upper()
        ]

        available_fys = sorted({r.fiscal_year for r in all_rows if r.fiscal_year}, reverse=True)
        if not selected_fy and available_fys:
            selected_fy = available_fys[0]
        if not prev_fy and selected_fy and selected_fy in available_fys:
            idx = available_fys.index(selected_fy)
            if idx + 1 < len(available_fys):
                prev_fy = available_fys[idx + 1]

        curr_rows = [r for r in all_rows if (not selected_fy or r.fiscal_year == selected_fy)]
        best_curr = _select_best_facts(curr_rows)
        for norm_name, r in best_curr.items():
            metrics[norm_name] = MetricInput(
                value=float(r.value),
                unit=r.unit,
                basis=r.basis,
                currency=r.currency,
                includes_lease_liabilities=r.includes_lease_liabilities,
            )

        if prev_fy:
            prev_rows = [r for r in all_rows if r.fiscal_year == prev_fy]
            best_prev = _select_best_facts(prev_rows)
            if "revenue" in best_prev:
                pr = best_prev["revenue"]
                metrics["previous_revenue"] = MetricInput(
                    value=float(pr.value),
                    unit=pr.unit,
                    basis=pr.basis,
                    currency=pr.currency,
                )
            if "opening_equity" not in metrics:
                eq_prev = best_prev.get("closing_equity") or best_prev.get("total_equity")
                if eq_prev is not None:
                    metrics["opening_equity"] = MetricInput(
                        value=float(eq_prev.value),
                        unit=eq_prev.unit,
                        basis=eq_prev.basis,
                        currency=eq_prev.currency,
                    )

    # Apply explicit overrides last (with strict basis/currency check inside compute_ratios_from_inputs)
    for key, val in req.overrides.items():
        metrics[key] = val

    resp = compute_ratios_from_inputs(
        metrics,
        ratios=req.ratios,
        basis=req.basis,
        currency=req.currency,
        target_unit=req.target_unit,
    )
    resp.selected_fiscal_year = selected_fy
    resp.previous_fiscal_year = prev_fy
    resp.available_fiscal_years = available_fys
    return resp
