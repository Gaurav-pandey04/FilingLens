from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class GoogleLoginRequest(BaseModel):
    credential: str = Field(min_length=10)


class AuthUserPayload(BaseModel):
    sub: str
    email: str | None = None
    name: str | None = None
    picture: str | None = None
    auth_provider: str = "email"
    has_password: bool = True
    auth_enabled: bool = True


class ProfileUpdateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)


class PasswordChangeRequest(BaseModel):
    current_password: str | None = None
    new_password: str = Field(min_length=8, max_length=128)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: AuthUserPayload


class WorkspaceCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)


class WorkspaceUpdateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)


class WorkspaceResponse(BaseModel):
    id: UUID
    owner_id: str = "local-dev-user"
    name: str
    is_default: bool = False
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class DocumentResponse(BaseModel):
    id: UUID
    filename: str
    file_type: str
    file_size_bytes: int
    file_hash: str | None = None
    parser_version: str | None = None
    is_public_filing: bool
    status: str
    progress_pct: int = 0
    progress_message: str | None = None
    skipped_chunks: list[dict[str, Any]] = Field(default_factory=list)
    error_message: str | None = None
    ocr_low_confidence: bool
    company: str | None = None
    fiscal_year: str | None = None
    period: str | None = None
    basis: str
    currency: str
    unit: str
    page_count: int | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class FinancialFactResponse(BaseModel):
    id: UUID
    document_id: UUID
    company: str | None = None
    fiscal_year: str | None = None
    period: str | None = None
    basis: str
    currency: str
    unit: str
    metric_name: str
    normalized_metric: str
    value: float
    raw_value: str
    includes_lease_liabilities: bool | None = None
    page: int | None = None
    section: str | None = None

    model_config = {"from_attributes": True}


class AskRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=2000)
    chat_id: UUID | None = None
    document_ids: list[UUID] = Field(default_factory=list)
    company: str | None = None
    fiscal_year: str | None = None


class AnswerSentence(BaseModel):
    text: str
    chunk_ids: list[str] = Field(default_factory=list)
    verified: bool


class CitationDetail(BaseModel):
    document_name: str | None = None
    section: str | None = None
    page: int | None = None
    basis: str = "consolidated"
    unit: str = "INR crore"
    text: str
    ocr_low_confidence: bool = False


class AskResponse(BaseModel):
    chat_id: UUID | None = None
    status: Literal["answered", "refused", "unsupported"]
    sentences: list[AnswerSentence] = Field(default_factory=list)
    citations: dict[str, CitationDetail] = Field(default_factory=dict)
    notice: str = "Not investment advice"
    reason: str | None = None


class ChatSessionCreateRequest(BaseModel):
    document_ids: list[UUID] = Field(..., min_length=1)


class ChatSessionUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    is_pinned: bool | None = None


class ChatMessageResponse(BaseModel):
    id: UUID
    chat_id: UUID
    message_index: int
    role: Literal["user", "assistant"]
    content: str
    response_json: dict[str, Any] | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ChatSessionResponse(BaseModel):
    id: UUID
    title: str
    document_ids: list[str]
    is_pinned: bool = False
    summary: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ChatSessionDetailResponse(ChatSessionResponse):
    messages: list[ChatMessageResponse] = Field(default_factory=list)


class ExtractedClaim(BaseModel):
    claim_id: str = "clm_1"
    metric: str = ""
    period: str = ""
    basis: str = "consolidated"
    stated_value: str = ""
    unit: str = "INR crore"
    source_quote: str | None = None

    @field_validator("claim_id", "metric", "period", "basis", "stated_value", "unit", mode="before")
    @classmethod
    def _coerce_str(cls, v: Any, info) -> str:
        if v is None:
            defaults = {"claim_id": "clm_1", "basis": "consolidated", "unit": "INR crore"}
            return defaults.get(info.field_name, "")
        return str(v)


class VerifiedClaim(ExtractedClaim):
    verdict: Literal["matches filing", "does not match", "cannot determine"]
    reported_value: str | None = None
    explanation: str
    chunk_ids: list[str] = Field(default_factory=list)


class ClaimAnalyseRequest(BaseModel):
    document_id: UUID | None = None
    claim_text: str | None = None
    reference_document_ids: list[UUID] = Field(default_factory=list)


class ClaimResumeRequest(BaseModel):
    action: Literal["verify", "cancel"]
    claims: list[ExtractedClaim] = Field(default_factory=list)


class ClaimAnalysisResponse(BaseModel):
    id: UUID
    document_id: UUID | None = None
    reference_document_ids: list[str]
    status: str
    extracted_claims: list[dict[str, Any]]
    verified_claims: list[dict[str, Any]]
    error_message: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class MetricInput(BaseModel):
    value: float
    unit: str = "INR crore"
    basis: str = "consolidated"
    currency: str = "INR"
    includes_lease_liabilities: bool | None = None


class CalculateRequest(BaseModel):
    document_id: UUID | None = None
    fiscal_year: str | None = None
    previous_fiscal_year: str | None = None
    basis: str = "consolidated"
    currency: str = "INR"
    target_unit: str = "INR crore"
    ratios: list[
        Literal[
            "operating_margin",
            "yoy_growth",
            "return_on_equity",
            "debt_to_equity",
            "current_ratio",
            "free_cash_flow",
        ]
    ] = Field(
        default_factory=lambda: [
            "operating_margin",
            "yoy_growth",
            "return_on_equity",
            "debt_to_equity",
            "current_ratio",
            "free_cash_flow",
        ]
    )
    overrides: dict[str, MetricInput] = Field(default_factory=dict)


class RatioResult(BaseModel):
    ratio: str
    value: float | str | None
    display: str
    formula: str
    basis: str
    currency: str
    unit: str | None = None
    includes_lease_liabilities: bool | None = None
    note: str | None = None
    inputs_used: dict[str, str] = Field(default_factory=dict)


class CalculateResponse(BaseModel):
    basis: str
    currency: str
    target_unit: str
    selected_fiscal_year: str | None = None
    previous_fiscal_year: str | None = None
    available_fiscal_years: list[str] = Field(default_factory=list)
    resolved_metrics: dict[str, float] = Field(default_factory=dict)
    results: list[RatioResult]


class BalanceSheetSegment(BaseModel):
    key: str
    label: str
    category: Literal["assets", "funding"]
    value: float | None = None
    previous_value: float | None = None
    change: float | None = None
    change_pct: float | None = None
    unit: str
    page: int | None = None
    chunk_id: str | None = None
    citation: CitationDetail | None = None


class BalanceSheetResponse(BaseModel):
    document_id: UUID
    filename: str
    basis: str
    currency: str
    unit: str
    selected_fiscal_year: str | None = None
    previous_fiscal_year: str | None = None
    available_fiscal_years: list[str] = Field(default_factory=list)
    available_bases: list[str] = Field(default_factory=list)
    assets: list[BalanceSheetSegment] = Field(default_factory=list)
    funding: list[BalanceSheetSegment] = Field(default_factory=list)
    reported_total_assets: float | None = None
    previous_reported_total_assets: float | None = None
    reported_total_funding: float | None = None
    previous_reported_total_funding: float | None = None
    unexplained_assets: float | None = None
    previous_unexplained_assets: float | None = None
    assets_exceed_total: bool = False
    unexplained_funding: float | None = None
    previous_unexplained_funding: float | None = None
    funding_exceed_total: bool = False
    notice: str = "Not investment advice"


class NoteCreateRequest(BaseModel):
    claim_analysis_id: UUID
    title: str | None = None


class NoteUpdateRequest(BaseModel):
    title: str | None = None
    content_markdown: str


class AnalystNoteResponse(BaseModel):
    id: UUID
    claim_analysis_id: UUID
    title: str
    content_markdown: str
    follow_up_checks: list[str]
    cited_chunk_ids: list[str]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
