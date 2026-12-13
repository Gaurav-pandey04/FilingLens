from io import BytesIO
from pathlib import Path

from fastapi import HTTPException, status
from lxml import etree
from pypdf import PdfReader

from app.core.config import settings

ALLOWED_EXTENSIONS = {".pdf", ".xml", ".xbrl", ".xhtml"}


def validate_upload(filename: str, content: bytes) -> str:
    """Validate uploaded PDF or XBRL file type, size, and readability.

    Returns normalized file_type ('pdf' or 'xbrl').
    Raises HTTPException with clear messages for invalid, corrupt, empty,
    or password-protected files.
    """
    if not filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Filename is required.",
        )

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed types: PDF, XBRL, XML, XHTML.",
        )

    if not content or len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_MB} MB.",
        )

    if ext == ".pdf":
        if not content.lstrip()[:5].startswith(b"%PDF-"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File does not have a valid PDF header.",
            )
        try:
            reader = PdfReader(BytesIO(content))
            if reader.is_encrypted:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Password-protected PDFs are not supported. Please upload an unlocked PDF.",
                )
            if len(reader.pages) == 0:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="PDF contains zero readable pages.",
                )
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Corrupt or unreadable PDF file: {exc}",
            ) from exc
        return "pdf"

    # XBRL / XML / XHTML validation
    try:
        parser = etree.XMLParser(resolve_entities=False, no_network=True, recover=False)
        etree.fromstring(content, parser=parser)
    except etree.XMLSyntaxError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Corrupt or malformed XBRL/XML file: {exc}",
        ) from exc

    return "xbrl"
