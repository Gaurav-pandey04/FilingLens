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

    results: list[RatioResult] = []

    for ratio_name in ratios:
        if ratio_name == "operating_margin":
            op_profit = get_norm("operating_profit")
            rev = get_norm("revenue")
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
                    )
                )

        elif ratio_name == "yoy_growth":
            curr = get_norm("revenue")
            prev = get_norm("previous_revenue")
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
                    )
                )

        elif ratio_name == "return_on_equity":
            pat = get_norm("net_profit")
            open_eq = get_norm("opening_equity")
            close_eq = get_norm("closing_equity")
            total_eq = get_norm("total_equity")

            avg_eq: Decimal | None = None
            note = None
            if open_eq is not None and close_eq is not None:
                avg_eq = (open_eq + close_eq) / Decimal("2")
            elif total_eq is not None:
                avg_eq = total_eq
                note = "Used closing total_equity because opening_equity was not available."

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
                    )
                )

        elif ratio_name == "debt_to_equity":
            debt = get_norm("total_debt")
            eq = get_norm("closing_equity") or get_norm("total_equity")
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
                    )
                )

        elif ratio_name == "current_ratio":
            ca = get_norm("current_assets")
            cl = get_norm("current_liabilities")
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
                    )
                )

        elif ratio_name == "free_cash_flow":
            ocf = get_norm("operating_cash_flow")
            capex = get_norm("capex")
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
                    )
                )

    return CalculateResponse(
        basis=basis,
        currency=currency,
        target_unit=target_unit,
        results=results,
    )


async def calculate_ratios_from_db(db: AsyncSession, req: CalculateRequest) -> CalculateResponse:
    metrics: dict[str, MetricInput] = {}

    if req.document_id is not None:
        stmt = select(FinancialFact).where(
            FinancialFact.document_id == req.document_id,
            FinancialFact.basis == req.basis,
            FinancialFact.currency == req.currency,
        )
        if req.fiscal_year:
            stmt = stmt.where(FinancialFact.fiscal_year == req.fiscal_year)
        rows = list((await db.execute(stmt)).scalars().all())
        for r in rows:
            if r.normalized_metric not in metrics:
                metrics[r.normalized_metric] = MetricInput(
                    value=float(r.value),
                    unit=r.unit,
                    basis=r.basis,
                    currency=r.currency,
                    includes_lease_liabilities=r.includes_lease_liabilities,
                )

        if req.previous_fiscal_year:
            prev_stmt = select(FinancialFact).where(
                FinancialFact.document_id == req.document_id,
                FinancialFact.basis == req.basis,
                FinancialFact.currency == req.currency,
                FinancialFact.fiscal_year == req.previous_fiscal_year,
                FinancialFact.normalized_metric == "revenue",
            )
            prev_row = (await db.execute(prev_stmt)).scalars().first()
            if prev_row:
                metrics["previous_revenue"] = MetricInput(
                    value=float(prev_row.value),
                    unit=prev_row.unit,
                    basis=prev_row.basis,
                    currency=prev_row.currency,
                )

    # Apply explicit overrides last (with strict basis/currency check inside compute_ratios_from_inputs)
    for key, val in req.overrides.items():
        metrics[key] = val

    return compute_ratios_from_inputs(
        metrics,
        ratios=req.ratios,
        basis=req.basis,
        currency=req.currency,
        target_unit=req.target_unit,
    )
