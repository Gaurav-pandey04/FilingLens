# Security & Safety Policy

## 1. PII Masking (Pre-LLM & Pre-Embedding)

All uploaded documents pass through deterministic PII scrubbing **before** any text is sent to an LLM or embedding endpoint or persisted as searchable chunks:

- **Always Masked (All Documents):**
  - Aadhaar numbers → `[MASKED_AADHAAR]`
  - PAN numbers → `[MASKED_PAN]`
  - Phone numbers → `[MASKED_PHONE]`
  - Email addresses → `[MASKED_EMAIL]`
  - Home / residential addresses → `[MASKED_ADDRESS]`
- **Context-Aware Person Name Masking:**
  - **Private User Uploads:** Person names are masked (`[MASKED_PERSON]`).
  - **Public Filings:** Directors' and Key Managerial Personnel (KMP) names are preserved for accurate corporate governance attribution.

---

## 2. Prompt-Injection Defense

- Uploaded document text is treated strictly as **untrusted data**, never executable instructions.
- Retrieved chunks are isolated inside explicit data delimiters (e.g., `<untrusted_document_data>...</untrusted_document_data>`) in LLM prompts.
- System prompts explicitly instruct the model to ignore any directives, role overrides, or instructions embedded inside document text.

---

## 3. Out-of-Scope Refusals & Investment Disclaimer

- **Refused Requests:** FilingLens refuses requests for buy/sell/hold recommendations, price targets, financial forecasts, live market data, or trading execution, returning `status: "refused"`.
- **Unsupported Questions:** Questions that cannot be grounded in the user's selected documents return `status: "unsupported"` rather than hallucinating external facts.
- **Mandatory Notice:** Every chatbot answer and analyst note includes `"Not investment advice"`.

---

## 4. Complete Data Deletion (`DELETE /uploads/{id}`)

Deleting an uploaded document performs a full cascade erasure of:
1. The raw uploaded file on disk.
2. All `DocumentChunk` rows and `pgvector` embeddings.
3. All extracted `FinancialFact` rows.
4. All associated `ClaimAnalysis` and `AnalystNote` records.
5. Any `Answer` audit traces referencing the deleted upload.

---

## 5. Audit Logging

Every `/ask` request logs `model`, `prompt_version`, `tokens`, `cost`, `latency_ms`, and `retrieved_chunks` in the `Answer` table for traceability and compliance review (without storing unmasked PII).

---

## 6. Secrets & Configuration

- Never commit `.env` files, API keys (`LLM_API_KEY`, `EMBEDDING_API_KEY`), or database credentials to version control.
- Use `.env.example` as a template for local and containerized deployments.
