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
  - Backend unit test suite (`backend/tests/`): **24 passing tests**.
- **Frontend (`frontend/`):**
  - React + Vite JavaScript (`.jsx`) application with pure **CSS Modules (`*.module.css`)**, Light Mode 60-30-10 design tokens (`src/styles/tokens.css`), and centralized Axios service layer (`src/services/`).
  - Blocking first-load **DisclaimerModal** requiring scroll-to-bottom + checkbox confirmation before accessing the platform.
  - Collapsible, responsive main navigation sidebar (`Layout`) and Chat Sessions sidebar (`ChatbotView`) with bottom collapse toggles.
  - Document Library with live 4-stage progress bar (`progress_pct%`), **Retry** button on failed docs, **Skipped Chunks** viewer, and **FactsInspector** slide-over drawer with category pills, formatted numbers, and 1-click copy.
  - Chatbot with fixed header/input + scrollable thread, animated `"Working on your query"` shimmer, searchable document picker for new chats, auto-naming, pin/rename/delete sessions, document-name citation pills, and full-screen **SourceInspector** drawer rendering Markdown tables, headings, lists, and code.
  - Frontend unit tests (`frontend/src/test/App.test.jsx`): **5 passing Vitest tests**.
