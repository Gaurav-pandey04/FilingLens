# FilingLens

**FilingLens** is a full-stack financial document analysis and RAG chatbot application. Upload annual reports, quarterly results, press releases, investor presentations, and XBRL filings; ask questions with verifiable section and page citations; verify management claims against reported numbers; compute deterministic financial ratios; and draft exportable Markdown analyst notes.

> **Disclaimer:** FilingLens is an analytical tool for inspecting financial documents. Outputs are **not investment advice**.

---

## Key Features

- **Document Upload & Ingestion (`POST /documents`, `DELETE /uploads/{id}`):** Drag-and-drop PDF and XBRL uploads with live ingestion status (`queued` → `parsing` → `chunking` → `embedding` → `ready` / `failed`), Docling layout-aware extraction + OCR fallback, XBRL parsing, and complete erasure on deletion.
- **Verifiable Financial Chatbot (`POST /ask`):** Conversational Q&A scoped to selected documents/companies/years, returning sentence-level verified badges and clickable citation pills (e.g., `[Notes 2.20 · p.211]`) linked to a **Source Inspector** side panel.
- **LangGraph Claim Checker (`POST /claims/analyse`):** Stateful LangGraph workflow with a human-in-the-loop (HITL) checkpoint to review/edit extracted management claims before verifying them against reported filings (`matches filing`, `does not match`, `cannot determine`).
- **Deterministic Ratio Calculator (`POST /calculate`):** Pure Python calculations (never LLM math) for Operating Margin, YoY Growth, Return on Equity, Debt to Equity, Current Ratio, and Free Cash Flow with strict basis/currency checks and unit normalization (`crore`, `lakh`, `million`).
- **Analyst Notes (`POST /notes`):** Editable, Markdown-exportable analyst notes citing only retrieved chunks, automatically appending 3 mandatory follow-up checks whenever a mismatch is detected.

---

## Tech Stack

- **Frontend:** React + Vite (JavaScript `.jsx`, no TypeScript), Tailwind CSS (Light Mode 60-30-10 design system)
- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async) + Alembic
- **Database:** PostgreSQL 16 with `pgvector` + PostgreSQL Full-Text Search (hybrid RRF retrieval)
- **Document Parsing:** Docling (PDF layout, tables, OCR fallback) + `lxml` (XBRL)
- **LLM & Embeddings:** NVIDIA NIM (OpenAI-compatible) via `langchain-openai` and `langgraph`
- **Containerization:** Docker & Docker Compose

---

## Quickstart (Planned Setup)

1. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Set `LLM_API_KEY` (and optionally customize `LLM_BASE_URL`, `LLM_MODEL_NAME`, `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL_NAME`, `EMBEDDING_API_KEY`).

2. **Start services with Docker Compose:**
   ```bash
   docker compose up -d --build
   ```

3. **Access the application:**
   - Frontend UI: `http://localhost:5173`
   - Backend API & Docs: `http://localhost:8000/docs`
   - Healthcheck: `http://localhost:8000/health`

---

## Project Documentation

- [SETUP.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/SETUP.md) — Step-by-step local setup guide for PostgreSQL (`pgvector`), backend, and frontend
- [ARCHITECTURE.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/ARCHITECTURE.md) — System architecture, RAG pipeline, LangGraph workflow, and data model
- [SECURITY.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/SECURITY.md) — PII masking, prompt-injection defense, refusals, and data deletion
- [AGENT.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/AGENT.md) — Development conventions and guardrails for AI agents and contributors
- [CHANGELOG.md](file:///Users/gauravpandey/Documents/FilingLens/Codebase/CHANGELOG.md) — Version history
