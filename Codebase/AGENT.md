# Agent & Contributor Guidelines

This file defines the technical rules and guardrails for AI coding agents and contributors working on **FilingLens**.

---

## 1. Tech Stack Constraints

- **Frontend:** React + Vite in **JavaScript only** (`.jsx` / `.js`). **Do not use TypeScript** (`.ts` / `.tsx`).
- **API Layer:** All backend HTTP requests must go through the Axios service layer in `frontend/src/services/` (`apiClient.js`, `filingLensService.js`). Never call `fetch` or `axios` directly inside `.jsx` components.
- **Styling:** Pure **CSS Modules** (`*.module.css`) with CSS custom properties in `frontend/src/styles/tokens.css` (no Tailwind CSS) following the **Light Mode 60-30-10 Color Rule**:
  - **60% Primary Canvas:** `#F8FAFC` (app background), `#FFFFFF` (cards, chat surface).
  - **30% Secondary Structure:** `#F1F5F9` (sidebars/panels), `#E2E8F0` (borders), `#0F172A` / `#475569` (typography).
  - **10% Accent:** `#0F766E` (primary CTA/active), `#059669` (verified), `#D97706` (warning), `#DC2626` (mismatch/error).
- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async), Alembic.
- **Database:** PostgreSQL 16 (`pgvector/pgvector:pg16`) with `pgvector` + PostgreSQL Full-Text Search.
- **LLM & Embeddings:** NVIDIA NIM OpenAI-compatible endpoints via `langchain-openai` and `langgraph`, configured via `LLM_BASE_URL`, `LLM_MODEL_NAME`, `LLM_API_KEY`, `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL_NAME`, `EMBEDDING_API_KEY`.

---

## 2. Critical Domain Rules

1. **No Naive Chunking:** Never split documents with fixed-character windows. Always respect Docling section boundaries, keep financial tables intact as atomic chunks, and split long narrative sections at semantic topic shifts.
2. **PII Before External Calls:** Always run `pii_masker` before sending any document text to `OpenAIEmbeddings` or `ChatOpenAI`.
3. **Zero LLM Math for Ratios:** All calculations in `POST /calculate` must be deterministic pure Python (`Decimal`) reading `FinancialFact` rows. Enforce matching `basis` and `currency`, and normalize `crore`, `lakh`, and `million`.
4. **Prompt-Injection Isolation:** Always wrap retrieved document chunks in untrusted data delimiters.
5. **Mandatory Follow-Up Checks:** Whenever `POST /notes` generates a note from a claim analysis with any `does not match` verdict, automatically include the 3 mandatory follow-up checks (basis/currency check, restatements/reclassifications check, IR escalation).
6. **Mandatory Disclaimer:** Include `"Not investment advice"` on every chatbot response and analyst note.

---

## 3. Verification Commands

- **Backend tests:** `cd backend && pytest -v`
- **Frontend build:** `cd frontend && npm run build`
- **Full stack:** `docker compose up -d --build`
