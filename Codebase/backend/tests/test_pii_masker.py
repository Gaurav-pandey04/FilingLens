from app.services.pii_masker import mask_pii


def test_masks_sensitive_identifiers_in_all_documents():
    raw = (
        "Director: Mr. Rajesh Sharma. PAN: ABCDE1234F, Aadhaar: 2345 6789 0123, "
        "Phone: +91 98765 43210, Email: rajesh@example.com, "
        "Home Address: 42 MG Road, Bengaluru 560001."
    )
    public_masked = mask_pii(raw, is_public_filing=True)
    assert "[MASKED_PAN]" in public_masked
    assert "[MASKED_AADHAAR]" in public_masked
    assert "[MASKED_PHONE]" in public_masked
    assert "[MASKED_EMAIL]" in public_masked
    assert "[MASKED_ADDRESS]" in public_masked
    # Director name preserved in public filing
    assert "Rajesh Sharma" in public_masked


def test_masks_person_names_in_private_uploads():
    raw = "Applicant: Priya Nair signed with Mr. Arjun Mehta."
    private_masked = mask_pii(raw, is_public_filing=False)
    assert "Priya Nair" not in private_masked
    assert "Arjun Mehta" not in private_masked
    assert "[MASKED_PERSON]" in private_masked
