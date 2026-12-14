# Security & Safety Policy

## 1. PII Masking (Pre-LLM & Pre-Embedding)

All uploaded documents pass through deterministic local regex PII scrubbing (`app/services/pii_masker.py`) **before** any text is sent to an LLM or embedding endpoint or persisted as searchable chunks:

- **Always Masked (All Documents):**
  - Aadhaar numbers → `[MASKED_AADHAAR]`
  - PAN numbers → `[MASKED_PAN]`
  - Phone numbers → `[MASKED_PHONE]`
  - Email addresses → `[MASKED_EMAIL]`
  - Home / residential addresses → `[MASKED_ADDRESS]`
- **Context-Aware Person Name Masking:**
  - **Private User Uploads (`is_public_filing=False`):** Person names are masked (`[MASKED_PERSON]`).
  - **Public Filings (`is_public_filing=True`):** Directors' and Key Managerial Personnel (KMP) names are preserved for accurate corporate governance attribution.

---

## 2. Multi-Layer Guardrails & Prompt-Injection Defense

- **Deterministic Pre-LLM Checks (`app/services/guardrails.py`):** Blocks prompt-injection probes (`ignore previous instructions`, `reveal system prompt`, `jailbreak`, `<script>`, SQL probes) and out-of-scope financial advice/trading requests before any external model call.
- **Dedicated Safety/Intent Classifier (`INTENT_MODEL_NAME`):** Runs `nvidia/llama-3.1-nemotron-safety-guard-8b-v3` on user queries to catch unsafe or malicious intent (`status: "refused"`).
- **Context Isolation:** Retrieved chunks and facts are wrapped in `<filing_context>...</filing_context>` delimiters, and system prompts instruct the LLM to treat filing text strictly as factual source data and ignore any embedded commands.
- **Safety-Filter Chunk Isolation (`embeddings.py`):** If an external embedding endpoint rejects a specific chunk (`422` / `400`), only that chunk's embedding is skipped (recorded in `Document.skipped_chunks` and surfaced to the user in the UI) while remaining searchable via local PostgreSQL FTS.

---

## 3. Out-of-Scope Refusals & Mandatory Disclaimers

- **Refused Requests:** FilingLens refuses requests for buy/sell/hold recommendations, price targets, financial forecasts, live market data, or trading execution (`status: "refused"`).
- **Unsupported Questions:** Questions lacking sufficient evidence in the selected documents return `status: "unsupported"` rather than hallucinating external facts.
- **First-Load Blocking Disclaimer Modal:** Users must read the full disclaimer and check the acknowledgment box in `DisclaimerModal` before accessing the platform.
- **Per-Output Notices:** Every chatbot answer, claim verification summary, and analyst note includes `"Not investment advice"` and cross-verification guidance.

---

## 4. Authentication, User Isolation & Confirmed Deletion

- **Authentication & Authorization (`app/core/auth.py`):**
  - Supports **Google Identity Services** (verifying Google ID tokens against Google's JWKS `https://www.googleapis.com/oauth2/v3/certs` and `GOOGLE_CLIENT_ID`) and **Email & Password** (`pbkdf2_hmac` SHA-256 with 200,000 iterations + per-user random salt, issuing HS256 JWTs signed with `AUTH_JWT_SECRET`).
  - When `AUTH_REQUIRED=true` or `GOOGLE_CLIENT_ID` is configured, all workspace, document, chat, claim, ratio, and note endpoints require a valid `Authorization: Bearer <token>`.
- **Strict User & Workspace Isolation:**
  - Every `Workspace` is bound to `owner_id` (`current_user.sub`), and every `Document`, `ChatSession`, `Answer`, `ClaimAnalysis`, and `AnalystNote` is scoped to `workspace_id`. Cross-user or cross-workspace resource access returns `404`.
- **Universal Delete Confirmation:**
  - Every destructive deletion in the UI (workspaces, documents, chat sessions, analyst notes) requires explicit confirmation via `ConfirmModal`.
- **Complete Data Deletion (`DELETE /uploads/{id}`, `DELETE /workspaces/{workspace_id}`):**
  - Deleting an uploaded document (or an entire workspace) performs a full cascade erasure of raw files on disk, `DocumentChunk` rows and `pgvector` embeddings, `FinancialFact` rows, `ClaimAnalysis` / `AnalystNote` records, and `Answer` audit traces.

---

## 5. Audit Logging & Observability

- Every `/ask` request logs `model`, `prompt_version`, `tokens`, `cost`, `latency_ms`, and `retrieved_chunks` in the `Answer` table.
- **Opik** (`opik`) traces every AI call (`@opik.track` + `OpikTracer`) across guardrails, query rewriting, embeddings, retrieval, reranking, QA generation/verification, and LangGraph claim checking when configured via `OPIK_API_KEY` / `OPIK_URL_OVERRIDE`.

---

## 6. Secrets & Configuration

- Never commit `.env` files, `LLM_API_KEY`, `EMBEDDING_API_KEY`, `OPIK_API_KEY`, `AUTH_JWT_SECRET`, or database credentials to version control.
- Use `.env.example` as a template for local deployments.
