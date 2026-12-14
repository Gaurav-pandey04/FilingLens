# FilingLens

**FilingLens** is a full-stack financial document analysis and RAG chatbot application. Upload annual reports, quarterly results, press releases, investor presentations, and XBRL filings; ask questions in persistent chat sessions with verifiable document-name citations and a Markdown Source Inspector; verify management claims against reported numbers; compute deterministic financial ratios; and draft exportable Markdown analyst notes.

> **Disclaimer:** FilingLens is an analytical tool for inspecting financial documents. Outputs are **not investment advice** and must always be cross-verified against original source filings.

---

## Key Features

- **Authentication & User-Level Isolation (`POST /auth/register`, `POST /auth/login`, `POST /auth/google`, `PATCH /auth/profile`, `POST /auth/password`):**
  - Direct **Google Sign-In** (Google Identity Services ID token verified via Google JWKS) and **Email & Password** authentication (`pbkdf2_hmac` + HS256 JWTs).
  - Consistent **Top Navbar** across all views with **User Profile** modal (Edit Profile, Change/Set Password, Sign Out) and **Platform Guide** launcher.
- **Multi-Workspace Isolation (`/workspaces`):**
  - Strictly isolates documents, chunks, facts, chat sessions, claim analyses, and analyst notes per user and per workspace (`X-Workspace-Id`).
  - Create, switch, rename, and delete workspaces with universal **Confirmation Modals** (`ConfirmModal`) guarding every delete action in the app.
- **Landing Page & Guided Onboarding:**
  - Animated **Landing Page** (`LandingView`) with interactive product previews → **Sign In / Create Account** (`LoginView`) → **DisclaimerModal** → **8-step Spotlight Onboarding Guide** (`OnboardingGuide`) with step-by-step workflow rail and skip option.
- **Document Upload, Hashing & Live Progress (`POST /documents`, `POST /documents/{id}/retry`, `DELETE /uploads/{id}`):**
  - Drag-and-drop PDF and XBRL uploads with live 4-stage progress (`queued` → `parsing` → `chunking` → `embedding` → `ready` / `failed`) including per-page Docling progress (`Parsed X of Y pages...`).
  - SHA-256 document-level and chunk-level deduplication to reuse cached chunks and embeddings.
  - Resilient embedding pipeline with per-chunk fallback on `422`/`400` safety-filter rejections and a **Skipped Chunks** viewer, plus **Retry from failed step** and automatic startup recovery.
  - Dedicated **FactsInspector** slide-over drawer with category filters (`P&L`, `Balance Sheet`, `Cash Flow`), search, and 1-click copy.
- **Session-Based Financial Chatbot (`POST /chats`, `POST /ask`):**
  - Persistent `chat_id` sessions stored in PostgreSQL with mandatory document selection via a searchable document picker, auto-naming from the first question, inline rename, pin, and delete.
  - 6-turn direct memory + rolling summary of older turns + sliding-window context-budget guard.
  - Multi-stage RAG pipeline: deterministic guardrails + dedicated safety/intent classifier (`INTENT_MODEL_NAME`) → query rewriter (`REWRITE_MODEL_NAME`) → hybrid retrieval (`pgvector` + OR-FTS + `ILIKE` + `FinancialFact`) with Reciprocal Rank Fusion (RRF) + neural reranker (`RERANK_MODEL_NAME`) → sufficiency check → grounded generation + faithfulness verifier.
  - Clickable document-name citation pills opening a full-screen **Source Inspector** drawer that renders Markdown tables, headings, lists, and code blocks.
- **LangGraph Claim Checker (`POST /claims/analyse`):** Component-by-component 3-step wizard with a human-in-the-loop checkpoint (without re-triggering extraction on resume) to review/edit extracted management claims before verifying them against reported filings (`matches filing`, `does not match`, `cannot determine`), showing `filename · section · p.X` citation pills.
- **Deterministic Ratio Calculator (`POST /calculate`):** Pure Python (`Decimal`) calculations for Operating Margin, YoY Growth, Return on Equity, Debt to Equity, Current Ratio, and Free Cash Flow with strict basis/currency checks, unit normalization (`crore`, `lakh`, `million`), automatic fiscal-year detection, deterministic fact ranking, and `inputs_used` transparency.
- **Balance Sheet Explorer (`GET /documents/{id}/balance-sheet`):** Interactive **Recharts** visualization of **"What it owns (Assets)"** and **"How it is funded (Equity & Liabilities)"** comparing current vs. prior fiscal year, with `"Unexplained"` residual tracking, exceeding-total safety warnings, `"Not found"` for missing line items, clickable segments & table rows opening **Source Inspector**, and **"Ask about this"** chat handoff.
- **Analyst Notes (`POST /notes`, `PUT /notes/{id}`, `DELETE /notes/{id}`):** Fixed-frame workspace with scrollable content, Preview/Edit/Split Markdown views, inline rename & confirmed delete in the sidebar, human-readable source citations, and 3 mandatory follow-up checks on mismatches.
- **Opik Observability:** End-to-end tracing across guardrails, query rewriting, embeddings, retrieval, reranking, QA generation/verification, and LangGraph claim checking.

---

## Tech Stack

- **Frontend:** React + Vite (JavaScript `.jsx`, no TypeScript), CSS Modules (`*.module.css`) with Light Mode 60-30-10 design tokens, Recharts, Axios service layer (`src/services/`)
- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async)
- **Database:** PostgreSQL 16 (`pgvector/pgvector:pg16`) with `pgvector` + PostgreSQL Full-Text Search
- **Document Parsing:** Docling (PDF layout, tables, OCR fallback) + `lxml` (XBRL)
- **LLM, Embeddings & Tracing:** NVIDIA NIM (OpenAI-compatible) via `langchain-openai` and `langgraph`, traced with **Opik**

---

## Quickstart

See [SETUP.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/SETUP.md) for the complete step-by-step setup guide for PostgreSQL (`pgvector`), the FastAPI backend, Opik tracing, and the React + Vite frontend.

---

## Project Documentation

- [SETUP.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/SETUP.md) — Step-by-step local setup guide for PostgreSQL, backend, Opik, and frontend
- [ARCHITECTURE.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/ARCHITECTURE.md) — System architecture, multi-stage RAG pipeline, chat memory, LangGraph workflow, and data model
- [SECURITY.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/SECURITY.md) — PII masking, guardrails, prompt-injection defense, refusals, and data deletion
- [AGENT.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/AGENT.md) — Development conventions and guardrails for AI agents and contributors
- [CHANGELOG.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/CHANGELOG.md) — Version history
