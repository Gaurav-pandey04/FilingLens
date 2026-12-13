import re

# Aadhaar: 12 digits optionally grouped in 4-4-4 (avoid matching plain financial numbers with decimals)
_AADHAAR_RE = re.compile(r"\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b")
# PAN: 5 uppercase letters, 4 digits, 1 uppercase letter
_PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
# Email addresses
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
# Phone numbers (Indian/international formats with +91, 0, or separators)
_PHONE_RE = re.compile(
    r"(?<!\d)(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,5}(?!\d)"
)
# Home/residential address patterns (explicit address labels or Indian/US street + PIN/ZIP)
_ADDRESS_LINE_RE = re.compile(
    r"(?i)\b(?:residing at|residential address|home address|permanent address|address\s*:)\s*[^\n.;]{6,120}"
)
_PIN_ADDRESS_RE = re.compile(
    r"(?i)\b\d{1,4}[,/]?\s+[A-Za-z0-9\s,.-]{3,60}\b(?:street|st\.|road|rd\.|lane|avenue|ave\.|nagar|colony|apartment|apt\.|flat|floor)\b[^\n.;]{0,50}\b\d{5,6}\b"
)
# Person names in private uploads (titled names or explicit Name: fields)
_TITLED_PERSON_RE = re.compile(
    r"\b(?:Mr\.?|Mrs\.?|Ms\.?|Dr\.?|Shri|Smt\.?)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\b"
)
_LABELED_PERSON_RE = re.compile(
    r"(?i)\b(?:name|employee|applicant|signatory|contact person)\s*:\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})"
)


def mask_pii(text: str, *, is_public_filing: bool = True) -> str:
    """Scrub PII before any LLM or embedding call.

    Always masks Aadhaar, PAN, phone numbers, email addresses, and home addresses.
    Masks person names only when `is_public_filing` is False (private user uploads),
    preserving directors' and KMP names in public filings.
    """
    if not text:
        return text

    masked = _EMAIL_RE.sub("[MASKED_EMAIL]", text)
    masked = _PAN_RE.sub("[MASKED_PAN]", masked)
    masked = _AADHAAR_RE.sub("[MASKED_AADHAAR]", masked)
    masked = _ADDRESS_LINE_RE.sub("[MASKED_ADDRESS]", masked)
    masked = _PIN_ADDRESS_RE.sub("[MASKED_ADDRESS]", masked)

    # Mask phone numbers only when they look like phone numbers (e.g. >= 10 digits or prefixed)
    def _replace_phone(match: re.Match[str]) -> str:
        raw = match.group(0)
        digits = re.sub(r"\D", "", raw)
        if len(digits) >= 10 and (
            raw.strip().startswith("+") or "-" in raw or " " in raw or len(digits) == 10
        ):
            return "[MASKED_PHONE]"
        return raw

    masked = _PHONE_RE.sub(_replace_phone, masked)

    if not is_public_filing:
        masked = _TITLED_PERSON_RE.sub("[MASKED_PERSON]", masked)
        masked = _LABELED_PERSON_RE.sub(
            lambda m: m.group(0).replace(m.group(1), "[MASKED_PERSON]"),
            masked,
        )

    return masked
