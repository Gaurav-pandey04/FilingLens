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
- **UI/UX Conventions:**
  - `FactsInspector` and `SourceInspector` open as full-screen slide-over drawers (`position: fixed; inset: 0;`).
  - `SourceInspector` and `AnalystNotesView` render Markdown tables, headings, lists, and inline formatting via the shared `MarkdownContent` component.
  - A consistent sticky **Top Navbar** (`Layout`) houses the page title, active workspace pill, **Platform Guide** launcher, and **User Profile** menu (`UserProfileModal`: Edit Profile, Change/Set Password, Sign Out).
  - Every destructive delete action (workspaces, documents, chats, notes) must be gated behind `ConfirmModal`.
  - `DisclaimerModal` gates initial platform access after login until scrolled to the bottom and acknowledged, followed by the first-time `OnboardingGuide` spotlight tour.
- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async).
- **Database:** PostgreSQL 16 (`pgvector/pgvector:pg16`) with `pgvector` + PostgreSQL Full-Text Search.
- **LLM, Embeddings & Tracing:** NVIDIA NIM OpenAI-compatible endpoints via `langchain-openai` and `langgraph` (`LLM_*`, `EMBEDDING_*`, `INTENT_*`, `REWRITE_*`, `RERANK_*`), traced with **Opik** (`app/core/observability.py`).

---

## 2. Critical Domain Rules

1. **No Naive Chunking:** Never split documents with fixed-character windows. Respect Docling section boundaries, keep financial tables intact as atomic chunks, and split long narrative sections at semantic topic shifts.
2. **PII Before External Calls:** Always run `pii_masker` before sending any document text to `OpenAIEmbeddings` or `ChatOpenAI`.
3. **Zero LLM Math for Ratios:** All calculations in `POST /calculate` must be deterministic pure Python (`Decimal`) reading `FinancialFact` rows. Enforce matching `basis` and `currency`, and normalize `crore`, `lakh`, and `million`.
4. **Prompt-Injection Isolation & Guardrails:** Run deterministic + `INTENT_MODEL_NAME` guardrails on queries, and wrap retrieved context in `<filing_context>` delimiters instructing the model to ignore any embedded commands.
5. **Trace Every AI Call:** Wrap AI service functions with `@track_ai` and pass `get_opik_callbacks(...)` to LangChain/LangGraph `.ainvoke(...)` calls.
6. **Mandatory Follow-Up Checks:** Whenever `POST /notes` generates a note from a claim analysis with any `does not match` verdict, automatically include the 3 mandatory follow-up checks (basis/currency check, restatements/reclassifications check, IR escalation).
7. **Mandatory Disclaimer:** Include `"Not investment advice"` on every chatbot response and analyst note, and preserve the first-load `DisclaimerModal`.

---

## 3. Verification Commands

- **Backend tests:** `cd backend && .venv/bin/pytest -v`
- **Frontend tests & build:** `cd frontend && npm test && npm run build`
