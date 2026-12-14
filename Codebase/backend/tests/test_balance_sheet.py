from uuid import uuid4

from app.models.entities import Document, DocumentChunk, FinancialFact
from app.services.balance_sheet import build_balance_sheet_payload


def _make_doc():
    return Document(
        id=uuid4(),
        workspace_id=uuid4(),
        filename="reliance_ar.pdf",
        file_hash="abc",
        file_path="/tmp/reliance_ar.pdf",
        file_type="pdf",
        status="ready",
        basis="consolidated",
        fiscal_year="2025",
        unit="INR crore",
        currency="INR",
    )


def _make_fact(doc_id, normalized_metric, value, fy, basis="consolidated", unit="INR crore", page=10, chunk_id=None):
    return FinancialFact(
        id=uuid4(),
        document_id=doc_id,
        chunk_id=chunk_id,
        normalized_metric=normalized_metric,
        metric_name=normalized_metric,
        raw_value=str(value),
        value=value,
        currency="INR",
        unit=unit,
        basis=basis,
        fiscal_year=fy,
        page=page,
        section="Balance Sheet",
    )


def test_balance_sheet_segments_and_changes():
    doc = _make_doc()
    chunk_ppe = DocumentChunk(
        id=uuid4(),
        chunk_code="c_test_1",
        document_id=doc.id,
        chunk_index=1,
        section="Balance Sheet",
        note_no="Note 2",
        page_from=42,
        page_to=42,
        is_table=True,
        ocr_low_confidence=False,
        basis="consolidated",
        unit="INR crore",
        text="| Property, Plant & Equipment | 1,200 | 1,000 |",
    )
    facts = [
        _make_fact(doc.id, "property_plant_equipment", 1200.0, "2025", page=42, chunk_id=chunk_ppe.id),
        _make_fact(doc.id, "property_plant_equipment", 1000.0, "2024", page=42, chunk_id=chunk_ppe.id),
        _make_fact(doc.id, "trade_receivables", 300.0, "2025", page=42),
        _make_fact(doc.id, "trade_receivables", 250.0, "2024", page=42),
        _make_fact(doc.id, "cash_and_equivalents", 200.0, "2025", page=42),
        _make_fact(doc.id, "total_assets", 2000.0, "2025", page=42),
        _make_fact(doc.id, "total_assets", 1600.0, "2024", page=42),
        _make_fact(doc.id, "total_equity", 1200.0, "2025", page=43),
        _make_fact(doc.id, "total_equity", 1000.0, "2024", page=43),
        _make_fact(doc.id, "total_debt", 600.0, "2025", page=43),
        _make_fact(doc.id, "total_debt", 500.0, "2024", page=43),
        _make_fact(doc.id, "total_equity_and_liabilities", 2000.0, "2025", page=43),
    ]

    res = build_balance_sheet_payload(
        doc=doc,
        all_facts=facts,
        chunks_by_id={chunk_ppe.id: chunk_ppe},
        basis="consolidated",
        fiscal_year="2025",
    )

    assert res.notice == "Not investment advice"
    assert res.selected_fiscal_year == "2025"
    assert res.previous_fiscal_year == "2024"
    assert res.reported_total_assets == 2000.0
    assert res.assets_exceed_total is False
    # 1200 + 300 + 200 = 1700 vs 2000 => 300 unexplained
    assert res.unexplained_assets == 300.0

    ppe = next(s for s in res.assets if s.key == "property_plant_equipment")
    assert ppe.value == 1200.0
    assert ppe.previous_value == 1000.0
    assert ppe.change == 200.0
    assert ppe.change_pct == 20.0
    assert ppe.chunk_id == "c_test_1"
    assert ppe.citation is not None
    assert ppe.citation.page == 42
    assert ppe.citation.document_name == "reliance_ar.pdf"

    # Missing items must be None, never 0
    goodwill = next(s for s in res.assets if s.key == "goodwill")
    assert goodwill.value is None
    assert goodwill.previous_value is None

    # Funding: 1200 + 600 = 1800 vs 2000 => 200 unexplained
    assert res.reported_total_funding == 2000.0
    assert res.unexplained_funding == 200.0
    assert res.funding_exceed_total is False


def test_balance_sheet_avoids_double_counting_and_flags_exceeding_total():
    doc = _make_doc()
    facts = [
        # Both generic investments and split investments exist -> only split should be counted
        _make_fact(doc.id, "investments", 500.0, "2025"),
        _make_fact(doc.id, "non_current_investments", 350.0, "2025"),
        _make_fact(doc.id, "current_investments", 150.0, "2025"),
        _make_fact(doc.id, "property_plant_equipment", 700.0, "2025"),
        # Reported total is 1000, while parts sum to 350 + 150 + 700 = 1200 -> exceeds total!
        _make_fact(doc.id, "total_assets", 1000.0, "2025"),
        # Equity fallback from share_capital + other_equity when total_equity is missing
        _make_fact(doc.id, "share_capital", 100.0, "2025"),
        _make_fact(doc.id, "other_equity", 400.0, "2025"),
        _make_fact(doc.id, "total_equity_and_liabilities", 500.0, "2025"),
    ]

    res = build_balance_sheet_payload(
        doc=doc,
        all_facts=facts,
        chunks_by_id={},
    )

    asset_keys = {s.key for s in res.assets}
    assert "investments" not in asset_keys
    assert "non_current_investments" in asset_keys
    assert "current_investments" in asset_keys
    assert res.assets_exceed_total is True
    assert res.unexplained_assets is None

    eq = next(s for s in res.funding if s.key == "total_equity")
    assert eq.value == 500.0
    assert res.unexplained_funding is None
    assert res.funding_exceed_total is False
