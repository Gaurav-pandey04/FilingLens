# Changelog

All notable changes to **FilingLens** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- **Project Documentation & Configuration:**
  - `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `AGENT.md`, `SETUP.md`, `CHANGELOG.md`, `.env.example`, and `.gitignore`.
- **Backend (`backend/`):**
  - FastAPI application (`app/main.py`, `app/api/routes.py`) with Pydantic v2 schemas (`app/schemas.py`) and async SQLAlchemy 2.0 + `pgvector` models (`app/models/entities.py`, `app/core/database.py`).
  - Document upload validation (`app/services/validation.py`) rejecting corrupt, empty, and password-protected PDFs as well as malformed XBRL/XML.
  - Layout-aware PDF extraction via Docling (`asyncio.to_thread` + per-page `progress_callback`, OCR fallback, low-confidence OCR flagging) and structured XBRL parsing (`app/services/parsers.py`).
  - Pre-LLM/embedding PII scrubbing (`app/services/pii_masker.py`) for Aadhaar, PAN, phone numbers, emails, home addresses, and private-upload person names.
  - Semantic chunking (`app/services/chunker.py`) respecting Docling section boundaries, keeping financial tables atomic, and splitting long narrative sections at semantic topic shifts.
  - NVIDIA NIM OpenAI-compatible `OpenAIEmbeddings` (`nvidia/nemotron-3.5-embed-1b`, 2048-dim, `input_type` support) with resilient per-chunk fallback skipping `422`/`400` safety-rejected items (`app/services/embeddings.py`).
  - SHA-256 document (`file_hash`) and chunk (`content_hash`) deduplication, live `progress_pct` / `progress_message`, `skipped_chunks` tracking, `POST /documents/{id}/retry` resume-from-failed-step, and automatic startup recovery (`app/services/ingestion.py`, `app/main.py`).
  - Multi-stage RAG pipeline: deterministic guardrails + `INTENT_MODEL_NAME` safety classifier (`app/services/guardrails.py`), `REWRITE_MODEL_NAME` query rewriter (`app/services/query_rewriter.py`), hybrid `pgvector` + OR-FTS + `ILIKE` + `FinancialFact` lookup + RRF + `RERANK_MODEL_NAME` neural reranker (`app/services/retriever.py`), and sufficiency-checked grounded QA with fast verifier & `document_name` citations (`app/services/qa_service.py`).
  - Persistent Chat Sessions (`ChatSession`, `ChatMessage`), `/chats` CRUD + `PATCH /chats/{id}` (pin/rename), 6-message direct memory + rolling summary + sliding-window context guard (`app/services/chat_memory.py`).
  - Stateful LangGraph Claim Checker (`app/services/claim_checker.py`) with `interrupt()` HITL checkpoint and `verify` / `cancel` branches.
  - Deterministic Pure Python Ratio Calculator (`app/services/calculator.py`) using `Decimal`.
  - Editable, Markdown-exportable Analyst Notes (`app/services/notes_service.py`) with 3 mandatory follow-up checks on mismatches.
  - **Opik Observability (`app/core/observability.py`):** Full `@opik.track` and `OpikTracer` logging across guardrails, query rewriting, embeddings, retrieval, reranking, QA generation/verification, chat summarization, and LangGraph claim checking.
  - Backend unit test suite (`backend/tests/`): **41 passing tests** (including `test_auth.py`, `test_workspaces.py`, `test_parsers_phase1.py`, and `test_balance_sheet.py`).
  - **Parser v2.0 & Balance Sheet Explorer (Phase 1 & Phase 2):**
    - `parsers.py` (`PARSER_VERSION = "v2.0"`): Column-header fiscal year extraction (`_extract_year_from_header`), `"Note"` / `"Sr. No"` / `"%"` column skipping (`_IGNORED_COL_RE`), per-section/table `basis` and `unit` detection (`_detect_section_context`), Balance Sheet line-item normalization (`property_plant_equipment`, `goodwill`, `intangible_assets`, `non_current_investments`, `current_investments`, `trade_receivables`, `cash_and_equivalents`, `other_assets`, `share_capital`, `other_equity`, `total_equity`, `total_debt`, `lease_liabilities`, `trade_payables`, `other_liabilities`, etc.).
    - `ingestion.py` & `routes.py`: `FinancialFact.chunk_id` linking to source `DocumentChunk` rows, `parser_version` guard on SHA-256 document cache, schema migration columns in `init_db`, and `POST /documents/{id}/reprocess` endpoint.
    - `balance_sheet.py` & `GET /documents/{id}/balance-sheet`: Pure-Python (`Decimal`) Balance Sheet payload builder avoiding double-counting subtotals/parts, computing YoY changes, `unexplained_assets` / `unexplained_funding`, and `assets_exceed_total` / `funding_exceed_total` safety flags.
  - **Authentication & User Isolation:**
    - `User` entity (`users` table) and `Workspace.owner_id` enforcing strict per-user isolation across all workspaces, documents, chats, claim analyses, and analyst notes.
    - Direct Google Identity Services ID-token verification (`POST /auth/google`), Email/Password registration & login (`POST /auth/register`, `POST /auth/login`), and account management (`GET /auth/me`, `PATCH /auth/profile`, `POST /auth/password`).
  - **Multi-Workspace Support:** `Workspace` entity and `/workspaces` CRUD scoped via `X-Workspace-Id` header with automatic default-workspace provisioning and cascade cleanup.
  - **Calculator & Citation Enhancements:** Metric alias exclusion guards in `parsers.py`, automatic multi-year fiscal detection + deterministic fact priority ranking + `inputs_used` breakdown in `calculator.py`, and human-readable `filename · section · p.X` citations in `claim_checker.py` and `notes_service.py`.
  - **Claim Checker Resume Guard:** `get_state` checkpoint guard in `claim_checker.py` preventing re-extraction on claim approval.
- **Frontend (`frontend/`):**
  - React + Vite JavaScript (`.jsx`) application with pure **CSS Modules (`*.module.css`)**, Light Mode 60-30-10 design tokens (`src/styles/tokens.css`), and centralized Axios service layer (`src/services/`) injecting `Authorization` and `X-Workspace-Id` headers.
  - **Animated Landing Page (`LandingView`):** Hero with interactive 3-tab product preview (`Cited Q&A`, `Claim Check`, `Ratios`), 6-card capabilities grid, 5-stage RAG pipeline, 4-step workflow, and security/compliance overview.
  - **Login / Sign-Up (`LoginView`):** Direct Google Sign-In button (`accounts.google.com/gsi/client`) and Email/Password Sign In & Create Account forms.
  - **Consistent Top Navbar & User Profile (`Layout`, `UserProfileModal`):** Sticky top navbar across all views with active workspace pill, **Platform Guide** trigger, and **User Profile** menu (Edit Profile, Change/Set Password, Sign Out).
  - **Interactive Spotlight Onboarding Guide (`OnboardingGuide`):** 8-step guided tour with spotlight ring, directional pointer, clickable workflow rail, and Skip Tour option, launched after the enlarged **DisclaimerModal**.
  - **Universal Delete Confirmation (`ConfirmModal`):** Protects workspace, document, chat session, and analyst note deletions.
  - **Workspace Switcher, Component-by-Component Claim Checker & Markdown Analyst Notes:** Sidebar workspace manager; 3-step Claim Checker wizard with redesigned Step 1 source/reference panels and citation pills; fixed-frame Analyst Notes with shared `MarkdownContent` Preview/Edit/Split views, inline rename, and confirmed delete.
  - **Balance Sheet Explorer (`BalanceSheetView`):** New sidebar tab using **Recharts** horizontal stacked bar charts (**"What it owns (Assets)"** and **"How it is funded (Equity & Liabilities)"**) comparing this year vs. last year, document/basis/fiscal-year selectors, `"Unexplained"` segment and exceeding-total warning banner, `"Not found"` for missing items, sortable/clickable line-item table with inline **Inspect** (`SourceInspector`) and **Ask** (`ChatbotView` handoff) actions, and `"Not investment advice"` notice.
  - Frontend unit tests (`frontend/src/test/App.test.jsx`): **12 passing Vitest tests**.
