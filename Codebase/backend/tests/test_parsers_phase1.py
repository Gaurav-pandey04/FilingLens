from types import SimpleNamespace
from uuid import uuid4

from app.services.chunker import ParsedBlock
from app.services.ingestion import _resolve_fact_chunk_id
from app.services.parsers import (
    PARSER_VERSION,
    _detect_section_context,
    _extract_facts_from_markdown_table,
    normalize_metric_name,
)


def test_extract_table_skips_note_column_and_extracts_all_year_columns():
    table_md = """
| Particulars | Note | FY2025 | FY2024 |
| --- | --- | --- | --- |
| Revenue from operations | 2.16 | 162,990 | 153,670 |
"""
    facts = _extract_facts_from_markdown_table(
        table_md,
        page=12,
        section="Consolidated Statement of Profit and Loss",
        fiscal_year="FY2025",
        basis="consolidated",
        currency="INR",
        unit="INR crore",
        source_block_index=0,
    )
    assert len(facts) == 2
    by_fy = {f.fiscal_year: f for f in facts}
    assert by_fy["FY2025"].value == 162990.0
    assert by_fy["FY2024"].value == 153670.0
    assert all(f.value != 2.16 for f in facts)
    assert all(f.normalized_metric == "revenue" for f in facts)


def test_per_section_basis_and_unit_detection():
    basis_s, curr_s, unit_s = _detect_section_context(
        "Standalone Balance Sheet (in INR lakh)",
        default_basis="consolidated",
        default_currency="INR",
        default_unit="INR crore",
    )
    assert basis_s == "standalone"
    assert curr_s == "INR"
    assert unit_s == "INR lakh"

    basis_c, curr_c, unit_c = _detect_section_context(
        "Consolidated Financial Statements ($ in million)",
        default_basis="standalone",
        default_currency="INR",
        default_unit="INR crore",
    )
    assert basis_c == "consolidated"
    assert curr_c == "USD"
    assert unit_c == "USD million"


def test_balance_sheet_line_items_normalization():
    expected = {
        "Property, plant and equipment": "property_plant_equipment",
        "Goodwill": "goodwill",
        "Other intangible assets": "intangible_assets",
        "Non-current investments": "non_current_investments",
        "Current investments": "current_investments",
        "Trade receivables": "trade_receivables",
        "Cash and cash equivalents": "cash_and_equivalents",
        "Other current assets": "other_assets",
        "Total equity": "total_equity",
        "Long-term borrowings": "total_debt",
        "Lease liabilities": "lease_liabilities",
        "Trade payables": "trade_payables",
        "Other current liabilities": "other_liabilities",
    }
    for label, canonical in expected.items():
        assert normalize_metric_name(label) == canonical, f"Failed for {label}"


def test_resolve_fact_chunk_id_links_to_matching_table_chunk():
    table_md = "| Particulars | Note | FY2025 | FY2024 |\n| --- | --- | --- | --- |\n| Trade receivables | 2.5 | 45,100 | 41,200 |"
    facts = _extract_facts_from_markdown_table(
        table_md,
        page=40,
        section="Balance Sheet",
        fiscal_year="FY2025",
        basis="consolidated",
        currency="INR",
        unit="INR crore",
        source_block_index=1,
    )
    masked_blocks = [
        ParsedBlock(text="Intro text", page_from=39, page_to=39, section="Overview", is_table=False),
        ParsedBlock(text=table_md, page_from=40, page_to=40, section="Balance Sheet", is_table=True),
    ]
    c1_id = uuid4()
    c2_id = uuid4()
    persisted_chunks = [
        SimpleNamespace(id=c1_id, page_from=39, is_table=False, section="Overview", text="Intro text"),
        SimpleNamespace(id=c2_id, page_from=40, is_table=True, section="Balance Sheet", text=table_md),
    ]
    assert len(facts) == 2
    for f in facts:
        assert _resolve_fact_chunk_id(f, masked_blocks, persisted_chunks) == c2_id
    assert PARSER_VERSION == "v2.0"
