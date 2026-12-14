import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from lxml import etree

from app.services.chunker import ParsedBlock

PARSER_VERSION = "v2.0"

_NOTE_NO_RE = re.compile(r"\bNote\s+(\d+(?:\.\d+)*)\b", re.IGNORECASE)
_FY_RE = re.compile(r"\b(FY\s?\d{2,4}(?:-\d{2,4})?|20\d{2}-\d{2,4})\b", re.IGNORECASE)
_NUMBER_RE = re.compile(r"^[\(\-]?\s*[\d,]+(?:\.\d+)?\s*[\)]?$")
_IGNORED_COL_RE = re.compile(
    r"\b(note|notes|note\s*no|ref|sr\.?\s*no|sl\.?\s*no|particulars|description|change|variance|yoy)\b|%",
    re.IGNORECASE,
)

# Order matters: more specific / "other *" items appear before broader totals.
_METRIC_ALIASES = {
    "revenue": ["revenue from operations", "total revenue", "net sales", "income from operations", "revenue", "sales"],
    "operating_profit": ["operating profit", "profit from operations", "operating income", "ebit"],
    "net_profit": ["net profit", "profit for the period", "profit for the year", "profit after tax", "net income", "pat"],
    "opening_equity": ["opening equity"],
    "closing_equity": ["closing equity"],
    "share_capital": ["equity share capital", "share capital"],
    "other_equity": ["other equity", "reserves and surplus"],
    "total_equity": ["total equity", "shareholders' equity", "shareholders funds", "net worth", "equity attributable to owners"],
    "lease_liabilities": ["non-current lease liabilities", "current lease liabilities", "lease liabilities", "lease liability"],
    "total_debt": ["total debt", "total borrowings", "long-term borrowings", "short-term borrowings", "borrowings"],
    "property_plant_equipment": [
        "property, plant and equipment",
        "property, plant & equipment",
        "property plant and equipment",
        "property plant & equipment",
        "tangible assets",
        "fixed assets",
    ],
    "goodwill": ["goodwill"],
    "intangible_assets": ["other intangible assets", "intangible assets", "intangibles"],
    "non_current_investments": ["non-current investments", "noncurrent investments", "long-term investments"],
    "current_investments": ["current investments", "short-term investments"],
    "investments": ["investments"],
    "trade_receivables": ["trade receivables", "accounts receivable", "sundry debtors"],
    "cash_and_equivalents": ["cash and cash equivalents", "cash & cash equivalents", "cash and bank balances"],
    "other_assets": [
        "other non-current assets",
        "other noncurrent assets",
        "other current assets",
        "other financial assets",
        "other assets",
        "deferred tax assets",
        "income tax assets",
    ],
    "non_current_assets": ["total non-current assets", "non-current assets", "noncurrent assets"],
    "current_assets": ["total current assets", "current assets"],
    "total_assets": ["total assets"],
    "trade_payables": ["trade payables", "accounts payable", "sundry creditors"],
    "other_liabilities": [
        "other non-current liabilities",
        "other noncurrent liabilities",
        "other current liabilities",
        "other financial liabilities",
        "other liabilities",
        "deferred tax liabilities",
        "provisions",
    ],
    "non_current_liabilities": ["total non-current liabilities", "non-current liabilities", "noncurrent liabilities"],
    "current_liabilities": ["total current liabilities", "current liabilities"],
    "total_liabilities": ["total liabilities"],
    "total_equity_and_liabilities": ["total equity and liabilities"],
    "operating_cash_flow": ["net cash from operating activities", "net cash generated from operating activities", "cash flow from operating activities", "operating cash flow"],
    "capex": ["capital expenditure", "purchase of property, plant and equipment", "capex"],
}

_METRIC_EXCLUSIONS: dict[str, tuple[str, ...]] = {
    "revenue": ("other ", "deferred ", "unearned ", "finance ", "tax "),
    "operating_profit": ("ebitda", "before tax", "after tax", "margin", "%"),
    "net_profit": ("before tax", "attributable to non-controlling", "margin", "%"),
    "total_equity": ("return on", "debt to", "debt-to-", "attributable to non-controlling", "and liabilities"),
    "total_debt": ("proceeds from", "repayment of", "interest on", "debt to equity", "debt-to-equity", "other "),
    "non_current_assets": ("other ", "tax "),
    "current_assets": ("non-current", "noncurrent", "other ", "tax "),
    "total_assets": ("net assets", "non-current", "noncurrent", "current ", "other "),
    "non_current_liabilities": ("other ", "tax "),
    "current_liabilities": ("non-current", "noncurrent", "other ", "tax "),
    "total_liabilities": ("non-current", "noncurrent", "current ", "other ", "equity and"),
    "investments": ("income from", "gain on", "loss on", "impairment", "sale of", "purchase of"),
    "property_plant_equipment": ("purchase of", "sale of", "depreciation", "capital work"),
}


@dataclass
class ExtractedFactItem:
    metric_name: str
    normalized_metric: str
    value: float
    raw_value: str
    fiscal_year: str | None = None
    period: str | None = None
    basis: str = "consolidated"
    currency: str = "INR"
    unit: str = "INR crore"
    includes_lease_liabilities: bool | None = None
    page: int | None = None
    section: str | None = None
    source_block_index: int | None = None


@dataclass
class ParsedDocumentResult:
    blocks: list[ParsedBlock] = field(default_factory=list)
    facts: list[ExtractedFactItem] = field(default_factory=list)
    company: str | None = None
    fiscal_year: str | None = None
    period: str | None = None
    basis: str = "consolidated"
    currency: str = "INR"
    unit: str = "INR crore"
    page_count: int | None = None
    ocr_low_confidence: bool = False


def normalize_metric_name(label: str) -> str | None:
    low = re.sub(r"\s+", " ", label.strip().lower())
    for canonical, aliases in _METRIC_ALIASES.items():
        exclusions = _METRIC_EXCLUSIONS.get(canonical, ())
        if any(ex in low for ex in exclusions):
            continue
        for alias in aliases:
            if re.search(rf"(?<![a-z]){re.escape(alias)}(?![a-z])", low):
                return canonical
    return None


def _parse_numeric(raw: str) -> float | None:
    cleaned = raw.strip()
    if not _NUMBER_RE.match(cleaned):
        return None
    negative = cleaned.startswith("(") and cleaned.endswith(")")
    cleaned = cleaned.strip("()").replace(",", "").strip()
    try:
        val = float(cleaned)
        return -val if negative else val
    except ValueError:
        return None


def _detect_doc_metadata(text_sample: str) -> tuple[str | None, str, str, str]:
    low = text_sample.lower()
    fy_match = _FY_RE.search(text_sample)
    fiscal_year = fy_match.group(1).replace(" ", "") if fy_match else None
    basis = "standalone" if "standalone" in low and "consolidated" not in low else "consolidated"
    currency = "USD" if ("$" in text_sample or "usd" in low) and "inr" not in low and "₹" not in text_sample else "INR"
    if "crore" in low:
        unit = f"{currency} crore"
    elif "lakh" in low:
        unit = f"{currency} lakh"
    elif "million" in low:
        unit = f"{currency} million"
    else:
        unit = f"{currency} crore"
    return fiscal_year, basis, currency, unit


def _extract_year_from_header(header_cell: str) -> str | None:
    text = header_cell.strip()
    if not text:
        return None
    m_fy4 = re.search(r"\bFY\s*(20\d{2})\b", text, re.IGNORECASE)
    if m_fy4:
        return f"FY{m_fy4.group(1)}"
    m_fy2 = re.search(r"\bFY\s*(\d{2})\b", text, re.IGNORECASE)
    if m_fy2:
        return f"FY20{m_fy2.group(1)}"
    m_span = re.search(r"\b20\d{2}\s*[-–]\s*(\d{2,4})\b", text)
    if m_span:
        end = m_span.group(1)
        return f"FY{end}" if len(end) == 4 else f"FY20{end}"
    m_yr = re.search(r"\b(20\d{2})\b", text)
    if m_yr:
        return f"FY{m_yr.group(1)}"
    return None


def _detect_section_context(
    context_text: str,
    *,
    default_basis: str = "consolidated",
    default_currency: str = "INR",
    default_unit: str = "INR crore",
) -> tuple[str, str, str]:
    low = context_text.lower()
    if "standalone" in low and "consolidated" not in low:
        basis = "standalone"
    elif "consolidated" in low and "standalone" not in low:
        basis = "consolidated"
    else:
        basis = default_basis

    if ("$" in context_text or "usd" in low or "us$" in low) and "inr" not in low and "₹" not in context_text:
        currency = "USD"
    elif "inr" in low or "₹" in context_text or "rupees" in low or "rs." in low:
        currency = "INR"
    else:
        currency = default_currency

    if "crore" in low:
        unit = f"{currency} crore"
    elif "lakh" in low:
        unit = f"{currency} lakh"
    elif "billion" in low:
        unit = f"{currency} billion"
    elif "million" in low:
        unit = f"{currency} million"
    elif "thousand" in low:
        unit = f"{currency} thousand"
    else:
        unit = default_unit if currency == default_currency else f"{currency} crore"

    return basis, currency, unit


def _extract_facts_from_markdown_table(
    table_md: str,
    *,
    page: int | None,
    section: str | None,
    fiscal_year: str | None,
    basis: str,
    currency: str,
    unit: str,
    source_block_index: int | None = None,
) -> list[ExtractedFactItem]:
    facts: list[ExtractedFactItem] = []
    lines = [ln.strip() for ln in table_md.splitlines() if "|" in ln]
    if len(lines) < 2:
        return facts

    header_cells = [c.strip() for c in lines[0].strip("|").split("|")]
    col_plans: list[tuple[int, str | None]] = []
    for col_idx, h_text in enumerate(header_cells):
        if col_idx == 0:
            continue
        if _IGNORED_COL_RE.search(h_text):
            continue
        col_fy = _extract_year_from_header(h_text)
        col_plans.append((col_idx, col_fy))

    # If header had no year columns (e.g. a 2-col table without year header), allow fallback
    has_explicit_years = any(fy is not None for _, fy in col_plans)
    local_basis, local_currency, local_unit = _detect_section_context(
        f"{section or ''}\n{lines[0]}",
        default_basis=basis,
        default_currency=currency,
        default_unit=unit,
    )

    includes_lease = "lease" in table_md.lower()
    for line in lines[1:]:
        cells = [c.strip() for c in line.strip("|").split("|")]
        if len(cells) < 2:
            continue
        label = cells[0]
        if not label or set(label) <= {"-", ":"}:
            continue
        canonical = normalize_metric_name(label)
        if not canonical:
            continue

        for col_idx, col_fy in col_plans:
            if col_idx >= len(cells):
                continue
            cell = cells[col_idx]
            val = _parse_numeric(cell)
            if val is None:
                continue
            if has_explicit_years and col_fy is None:
                continue
            facts.append(
                ExtractedFactItem(
                    metric_name=label,
                    normalized_metric=canonical,
                    value=val,
                    raw_value=cell,
                    fiscal_year=col_fy or fiscal_year,
                    basis=local_basis,
                    currency=local_currency,
                    unit=local_unit,
                    includes_lease_liabilities=includes_lease if canonical == "total_debt" else None,
                    page=page,
                    section=section,
                    source_block_index=source_block_index,
                )
            )
    return facts


def parse_pdf_with_docling(
    file_path: Path,
    on_page_progress: Callable[[int, int], None] | None = None,
) -> ParsedDocumentResult:
    """Parse PDF with Docling preserving layout, tables, section hierarchy, and pages.
    Includes OCR fallback, low-confidence OCR flagging, and per-page progress callback.
    """
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption

    pipeline_options = PdfPipelineOptions()
    pipeline_options.do_ocr = True
    pipeline_options.do_table_structure = True

    converter = DocumentConverter(
        format_options={
            InputFormat.PDF: PdfFormatOption(pipeline_options=pipeline_options),
        }
    )

    def _docling_cb(progress) -> None:
        if on_page_progress is not None and hasattr(progress, "completed_pages"):
            on_page_progress(int(progress.completed_pages), int(progress.total_pages))

    conv_res = converter.convert(str(file_path), progress_callback=_docling_cb)
    doc = conv_res.document

    blocks: list[ParsedBlock] = []
    heading_stack: list[str] = []
    current_section: str | None = None
    current_note: str | None = None
    low_ocr = False
    sample_texts: list[str] = []

    # Check Docling OCR confidence if reported on pages
    pages_dict = getattr(doc, "pages", {}) or {}
    page_count = len(pages_dict) if pages_dict else None
    for page_obj in pages_dict.values() if isinstance(pages_dict, dict) else []:
        conf = getattr(page_obj, "ocr_confidence", None)
        if conf is not None and conf < 0.7:
            low_ocr = True

    for item, level in doc.iterate_items():
        label = str(getattr(item, "label", "")).lower()
        prov = getattr(item, "prov", []) or []
        page_no = getattr(prov[0], "page_no", None) if prov else None

        if "heading" in label or "title" in label:
            heading_text = (getattr(item, "text", "") or "").strip()
            if heading_text:
                depth = max(0, min(level, 4))
                heading_stack = heading_stack[:depth] + [heading_text]
                current_section = heading_text
                note_match = _NOTE_NO_RE.search(heading_text)
                if note_match:
                    current_note = f"Note {note_match.group(1)}"
                continue

        parent_path = " > ".join(heading_stack) if heading_stack else current_section

        if "table" in label:
            try:
                table_md = item.export_to_markdown(doc=doc)
            except TypeError:
                table_md = item.export_to_markdown()
            table_md = (table_md or "").strip()
            if table_md:
                sample_texts.append(table_md[:500])
                blocks.append(
                    ParsedBlock(
                        text=table_md,
                        page_from=page_no,
                        page_to=page_no,
                        section=current_section,
                        note_no=current_note,
                        parent_path=parent_path,
                        is_table=True,
                        ocr_low_confidence=low_ocr,
                    )
                )
        else:
            text = (getattr(item, "text", "") or "").strip()
            if text:
                sample_texts.append(text[:500])
                note_match = _NOTE_NO_RE.search(text)
                note_no = f"Note {note_match.group(1)}" if note_match else current_note
                blocks.append(
                    ParsedBlock(
                        text=text,
                        page_from=page_no,
                        page_to=page_no,
                        section=current_section,
                        note_no=note_no,
                        parent_path=parent_path,
                        is_table=False,
                        ocr_low_confidence=low_ocr,
                    )
                )

    full_sample = "\n".join(sample_texts[:20])
    fiscal_year, basis, currency, unit = _detect_doc_metadata(full_sample)

    facts: list[ExtractedFactItem] = []
    page_context: dict[int | None, list[str]] = {}
    for blk in blocks:
        if not blk.is_table:
            page_context.setdefault(blk.page_from, []).append(blk.text[:400])

    for idx, blk in enumerate(blocks):
        if blk.is_table:
            sec_ctx = "\n".join(
                [
                    blk.parent_path or "",
                    blk.section or "",
                    *page_context.get(blk.page_from, [])[:4],
                ]
            )
            tbl_basis, tbl_currency, tbl_unit = _detect_section_context(
                sec_ctx,
                default_basis=basis,
                default_currency=currency,
                default_unit=unit,
            )
            facts.extend(
                _extract_facts_from_markdown_table(
                    blk.text,
                    page=blk.page_from,
                    section=blk.section,
                    fiscal_year=fiscal_year,
                    basis=tbl_basis,
                    currency=tbl_currency,
                    unit=tbl_unit,
                    source_block_index=idx,
                )
            )

    return ParsedDocumentResult(
        blocks=blocks,
        facts=facts,
        fiscal_year=fiscal_year,
        basis=basis,
        currency=currency,
        unit=unit,
        page_count=page_count,
        ocr_low_confidence=low_ocr,
    )


def parse_xbrl_file(file_path: Path) -> ParsedDocumentResult:
    """Parse structured XBRL / iXBRL XML filings into blocks and FinancialFact rows."""
    raw_bytes = file_path.read_bytes()
    parser = etree.XMLParser(resolve_entities=False, no_network=True, recover=True)
    root = etree.fromstring(raw_bytes, parser=parser)

    contexts: dict[str, dict] = {}
    units: dict[str, str] = {}
    facts: list[ExtractedFactItem] = []
    fact_lines: list[str] = ["| Metric | Period | Basis | Value | Unit |", "| --- | --- | --- | --- | --- |"]

    for elem in root.iter():
        tag = etree.QName(elem).localname.lower()
        if tag == "context":
            ctx_id = elem.get("id", "")
            period_txt = ""
            basis = "consolidated"
            for sub in elem.iter():
                stag = etree.QName(sub).localname.lower()
                if stag in {"instant", "enddate"} and sub.text:
                    period_txt = sub.text.strip()
                elif stag == "explicitmember" and sub.text and "standalone" in sub.text.lower():
                    basis = "standalone"
            contexts[ctx_id] = {"period": period_txt, "basis": basis}
        elif tag == "unit":
            uid = elem.get("id", "")
            measure = "".join(elem.itertext()).strip()
            units[uid] = measure.split(":")[-1] if ":" in measure else measure

    for elem in root.iter():
        ctx_ref = elem.get("contextRef")
        if not ctx_ref or not elem.text:
            continue
        val = _parse_numeric(elem.text)
        if val is None:
            continue
        local_name = etree.QName(elem).localname
        ctx = contexts.get(ctx_ref, {})
        unit_ref = elem.get("unitRef", "")
        currency = units.get(unit_ref, "INR") or "INR"
        if len(currency) > 8:
            currency = "INR"
        canonical = normalize_metric_name(re.sub(r"([a-z])([A-Z])", r"\1 \2", local_name))
        period_str = ctx.get("period", "")
        fy = period_str[:4] if len(period_str) >= 4 else None
        basis = ctx.get("basis", "consolidated")
        unit_label = f"{currency} unit"

        fact_lines.append(f"| {local_name} | {period_str or 'N/A'} | {basis} | {val} | {unit_label} |")
        if canonical:
            facts.append(
                ExtractedFactItem(
                    metric_name=local_name,
                    normalized_metric=canonical,
                    value=val,
                    raw_value=elem.text.strip(),
                    fiscal_year=fy,
                    period=period_str or None,
                    basis=basis,
                    currency=currency,
                    unit=unit_label,
                    page=1,
                    section="XBRL Facts",
                    source_block_index=0,
                )
            )

    blocks = [
        ParsedBlock(
            text="\n".join(fact_lines),
            page_from=1,
            page_to=1,
            section="XBRL Structured Filing",
            parent_path="XBRL Structured Filing",
            is_table=True,
        )
    ]

    return ParsedDocumentResult(
        blocks=blocks,
        facts=facts,
        basis="consolidated",
        currency="INR",
        unit="INR unit",
        page_count=1,
    )
