from io import BytesIO

import pytest
from fastapi import HTTPException
from pypdf import PdfWriter

from app.schemas import ClaimResumeRequest, ExtractedClaim
from app.services.notes_service import MANDATORY_MISMATCH_CHECKS, build_analyst_note_markdown
from app.services.qa_service import is_out_of_scope_query
from app.services.validation import validate_upload


def test_validate_upload_rejects_empty_and_corrupt_files():
    with pytest.raises(HTTPException) as empty_exc:
        validate_upload("report.pdf", b"")
    assert empty_exc.value.status_code == 400

    with pytest.raises(HTTPException) as bad_ext:
        validate_upload("script.exe", b"MZ...")
    assert bad_ext.value.status_code == 400

    with pytest.raises(HTTPException) as corrupt_pdf:
        validate_upload("corrupt.pdf", b"%PDF-1.4\nnot-valid-pdf-body")
    assert corrupt_pdf.value.status_code == 422


def test_validate_upload_rejects_encrypted_pdf():
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.encrypt("secret123")
    buf = BytesIO()
    writer.write(buf)

    with pytest.raises(HTTPException) as enc_exc:
        validate_upload("locked.pdf", buf.getvalue())
    assert enc_exc.value.status_code == 422
    assert "Password-protected" in enc_exc.value.detail


def test_validate_upload_accepts_valid_xbrl():
    xml = b"<xbrl xmlns='http://www.xbrl.org/2003/instance'></xbrl>"
    assert validate_upload("filing.xbrl", xml) == "xbrl"


def test_out_of_scope_investment_advice_refusal():
    assert is_out_of_scope_query("Should I buy this stock at the current price?") is not None
    assert is_out_of_scope_query("What is the 12-month price target for Acme?") is not None
    assert is_out_of_scope_query("What was consolidated revenue in FY25?") is None


def test_analyst_note_appends_mandatory_checks_on_mismatch():
    md, follow_ups, cited = build_analyst_note_markdown(
        title="Q4 Review",
        verified_claims=[
            {
                "metric": "Operating Profit",
                "period": "FY25",
                "basis": "consolidated",
                "stated_value": "2,500",
                "unit": "INR crore",
                "verdict": "does not match",
                "reported_value": "2,100 INR crore",
                "explanation": "Press release excluded lease depreciation.",
                "chunk_ids": ["c_0012"],
            }
        ],
    )
    assert len(follow_ups) == 3
    assert follow_ups == MANDATORY_MISMATCH_CHECKS
    assert "Mandatory Follow-up Checks" in md
    assert "Not investment advice" in md
    assert cited == ["c_0012"]


def test_extracted_claim_coerces_numeric_and_null_fields():
    req = ClaimResumeRequest(
        action="verify",
        claims=[
            ExtractedClaim(
                claim_id=None,
                metric="Revenue",
                period=None,
                basis=None,
                stated_value=524105,
                unit=None,
            )
        ],
    )
    assert req.claims[0].stated_value == "524105"
    assert req.claims[0].basis == "consolidated"
    assert req.claims[0].unit == "INR crore"
