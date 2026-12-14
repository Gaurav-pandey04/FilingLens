from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.schemas import MetricInput
from app.services.calculator import _select_best_facts, compute_ratios_from_inputs
from app.services.parsers import normalize_metric_name


def test_operating_margin_worked_example():
    # Previous period: Revenue 9,000, Operating Profit 2,070 => 23.0%
    prev = compute_ratios_from_inputs(
        {
            "revenue": MetricInput(value=9000, unit="INR crore", basis="consolidated", currency="INR"),
            "operating_profit": MetricInput(value=2070, unit="INR crore", basis="consolidated", currency="INR"),
        },
        ratios=["operating_margin"],
        basis="consolidated",
        currency="INR",
        target_unit="INR crore",
    )
    assert prev.results[0].value == 23.0
    assert prev.results[0].display == "23.0%"

    # Current period: Revenue 10,000, Operating Profit 2,100 => 21.0%
    curr = compute_ratios_from_inputs(
        {
            "revenue": MetricInput(value=10000, unit="INR crore", basis="consolidated", currency="INR"),
            "operating_profit": MetricInput(value=2100, unit="INR crore", basis="consolidated", currency="INR"),
            "previous_revenue": MetricInput(value=9000, unit="INR crore", basis="consolidated", currency="INR"),
        },
        ratios=["operating_margin", "yoy_growth"],
        basis="consolidated",
        currency="INR",
        target_unit="INR crore",
    )
    assert curr.results[0].value == 21.0
    assert curr.results[1].value == 11.11


def test_roe_worked_example():
    # Profit 1,600, Opening Equity 7,500, Closing Equity 8,500 => ROE 20.0%
    res = compute_ratios_from_inputs(
        {
            "net_profit": MetricInput(value=1600, unit="INR crore", basis="consolidated", currency="INR"),
            "opening_equity": MetricInput(value=7500, unit="INR crore", basis="consolidated", currency="INR"),
            "closing_equity": MetricInput(value=8500, unit="INR crore", basis="consolidated", currency="INR"),
        },
        ratios=["return_on_equity"],
        basis="consolidated",
        currency="INR",
        target_unit="INR crore",
    )
    assert res.results[0].value == 20.0
    assert res.results[0].display == "20.0%"


def test_yoy_growth_non_positive_previous():
    res = compute_ratios_from_inputs(
        {
            "revenue": MetricInput(value=500, unit="INR crore", basis="consolidated", currency="INR"),
            "previous_revenue": MetricInput(value=0, unit="INR crore", basis="consolidated", currency="INR"),
        },
        ratios=["yoy_growth"],
        basis="consolidated",
        currency="INR",
        target_unit="INR crore",
    )
    assert res.results[0].value == "not meaningful"


def test_unit_normalization_and_debt_to_equity():
    # 10,000 lakh = 100 crore; 500 million = 50 crore
    res = compute_ratios_from_inputs(
        {
            "total_debt": MetricInput(
                value=10000,
                unit="INR lakh",
                basis="consolidated",
                currency="INR",
                includes_lease_liabilities=True,
            ),
            "total_equity": MetricInput(value=500, unit="INR million", basis="consolidated", currency="INR"),
            "current_assets": MetricInput(value=300, unit="INR crore", basis="consolidated", currency="INR"),
            "current_liabilities": MetricInput(value=150, unit="INR crore", basis="consolidated", currency="INR"),
            "operating_cash_flow": MetricInput(value=250, unit="INR crore", basis="consolidated", currency="INR"),
            "capex": MetricInput(value=50, unit="INR crore", basis="consolidated", currency="INR"),
        },
        ratios=["debt_to_equity", "current_ratio", "free_cash_flow"],
        basis="consolidated",
        currency="INR",
        target_unit="INR crore",
    )
    assert res.results[0].value == 2.0
    assert res.results[0].includes_lease_liabilities is True
    assert "Lease liabilities included" in res.results[0].note
    assert res.results[1].value == 2.0
    assert res.results[2].value == 200.0


def test_basis_and_currency_mismatch_raises():
    with pytest.raises(HTTPException) as exc:
        compute_ratios_from_inputs(
            {
                "revenue": MetricInput(value=100, unit="INR crore", basis="standalone", currency="INR"),
            },
            ratios=["operating_margin"],
            basis="consolidated",
            currency="INR",
            target_unit="INR crore",
        )
    assert exc.value.status_code == 422

    with pytest.raises(HTTPException) as exc_curr:
        compute_ratios_from_inputs(
            {
                "revenue": MetricInput(value=100, unit="USD million", basis="consolidated", currency="USD"),
            },
            ratios=["operating_margin"],
            basis="consolidated",
            currency="INR",
            target_unit="INR crore",
        )
    assert exc_curr.value.status_code == 422


def test_normalize_metric_name_excludes_sub_items():
    assert normalize_metric_name("Current Assets") == "current_assets"
    assert normalize_metric_name("Other Current Assets") == "other_assets"
    assert normalize_metric_name("Noncurrent Assets") == "non_current_assets"
    assert normalize_metric_name("Other Noncurrent Assets") == "other_assets"
    assert normalize_metric_name("Deferred Revenue") is None
    assert normalize_metric_name("Revenue from Operations") == "revenue"
    assert normalize_metric_name("Proceeds from Borrowings") is None
    assert normalize_metric_name("Total Borrowings") == "total_debt"


def test_select_best_facts_prefers_totals_and_earlier_pages():
    rows = [
        SimpleNamespace(
            normalized_metric="current_assets",
            metric_name="Other Current Assets",
            value=500.0,
            page=120,
        ),
        SimpleNamespace(
            normalized_metric="current_assets",
            metric_name="Total Current Assets",
            value=4500.0,
            page=42,
        ),
    ]
    best = _select_best_facts(rows)
    assert best["current_assets"].metric_name == "Total Current Assets"
    assert best["current_assets"].value == 4500.0
