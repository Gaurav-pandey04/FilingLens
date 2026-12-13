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
  - Layout-aware PDF extraction via Docling (with OCR fallback and low-confidence OCR flagging) and structured XBRL parsing (`app/services/parsers.py`), offloaded via `asyncio.to_thread` so API endpoints remain non-blocking during large PDF ingestion.
  - Pre-LLM/embedding PII scrubbing (`app/services/pii_masker.py`) for Aadhaar, PAN, phone numbers, emails, home addresses, and private-upload person names.
  - Semantic chunking (`app/services/chunker.py`) respecting Docling section boundaries, keeping financial tables atomic, and splitting long narrative sections at semantic topic shifts.
  - NVIDIA NIM OpenAI-compatible `OpenAIEmbeddings` with batching and exponential backoff (`app/services/embeddings.py`).
  - **SHA-256 Deduplication & Live Progress (`app/services/ingestion.py`):** Document-level `file_hash` cache cloning chunks, embeddings, and `FinancialFact` rows for identical uploads; chunk-level `content_hash` cache reusing existing embedding vectors; live `progress_pct` (`0–100`) and `progress_message` updates.
  - Hybrid retrieval combining `pgvector` cosine similarity and PostgreSQL Full-Text Search via Reciprocal Rank Fusion + parent/footnote expansion (`app/services/retriever.py`).
  - Verifiable Financial Chatbot (`app/services/qa_service.py`) with out-of-scope investment advice refusals, `<untrusted_document_data>` prompt-injection isolation, sentence-level faithfulness verification, and `Answer` audit logging.
  - Stateful LangGraph Claim Checker (`app/services/claim_checker.py`) with `interrupt()` human-in-the-loop checkpoint and `verify` / `cancel` branches.
  - Deterministic Pure Python Ratio Calculator (`app/services/calculator.py`) using `Decimal` with strict basis/currency enforcement and `crore`/`lakh`/`million` normalization.
  - Editable, Markdown-exportable Analyst Notes (`app/services/notes_service.py`) automatically appending the 3 mandatory follow-up checks on mismatches.
  - Backend unit test suite (`backend/tests/`): 14 passing tests across `test_calculator.py`, `test_pii_masker.py`, `test_chunker.py`, and `test_validation_and_notes.py`.
- **Frontend (`frontend/`):**
  - React + Vite JavaScript (`.jsx`) application structured into `components/`, `pages/`, `services/`, and `styles/` folders.
  - **CSS Modules (`*.module.css`) & Design Tokens (`src/styles/tokens.css`):** Pure CSS Modules implementing the Light Mode 60-30-10 color rule (Tailwind CSS removed).
  - **Axios Service Layer (`src/services/apiClient.js`, `src/services/filingLensService.js`):** Centralized API calls and error handling with zero direct `fetch`/`axios` calls in `.jsx` components.
  - **UI Views:** Document Library with drag-and-drop upload, live 4-stage progress stepper + `progress_pct%` bar, auto-retry on backend startup/reload, Financial Chatbot with clickable citation pills and Source Inspector drawer, Claim Checker with checkpoint review table, Ratio Calculator, and Analyst Notes editor/exporter.
  - Frontend unit tests (`frontend/src/test/App.test.jsx`): 3 passing Vitest tests.

### Changed
- Updated `backend/.env` and `SETUP.md` notes for macOS local PostgreSQL port conflicts (using Docker `pgvector/pgvector:pg16` on port `15432` when `5432`/`5433` are occupied).
