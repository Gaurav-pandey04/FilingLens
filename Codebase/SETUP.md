# FilingLens — Complete Setup Guide

This guide walks through setting up **FilingLens** locally from scratch: PostgreSQL with `pgvector`, the Python FastAPI backend, NVIDIA NIM credentials, and the React + Vite JavaScript frontend.

---

## 1. Prerequisites

Ensure the following are installed on your machine:

- **Python:** 3.11 or 3.12 (recommended for `docling` and `asyncpg` wheels)
- **Node.js & npm:** Node 20+ (tested with Node 22) and npm 10+
- **PostgreSQL:** PostgreSQL 16 with the `pgvector` extension (or Docker running `pgvector/pgvector:pg16`)
- **OCR System Dependency (for scanned PDF fallback via Docling):**
  - **macOS:** `brew install tesseract poppler`
  - **Ubuntu/Debian:** `sudo apt-get install -y tesseract-ocr poppler-utils libgl1 libglib2.0-0`
- **NVIDIA NIM API Key:** An API key for `https://integrate.api.nvidia.com/v1` (or your self-hosted NIM endpoint)

---

## 2. Database Setup (PostgreSQL 16 + `pgvector`)

### Option A: Using Docker for PostgreSQL only
```bash
docker run -d \
  --name filinglens-pg \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=filinglens \
  -p 5432:5432 \
  pgvector/pgvector:pg16
```

### Option B: Local PostgreSQL 16 Installation
1. Install PostgreSQL 16 and the `pgvector` extension (`brew install pgvector` on macOS).
2. Create the database and enable the `vector` extension:
   ```bash
   createdb filinglens
   psql -d filinglens -c "CREATE EXTENSION IF NOT EXISTS vector;"
   ```

> **Note:** On FastAPI startup, `init_db()` in [database.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/app/core/database.py) automatically executes `CREATE EXTENSION IF NOT EXISTS vector` and creates all SQLAlchemy tables (`documents`, `document_chunks`, `financial_facts`, `answers`, `claim_analyses`, `analyst_notes`).

---

## 3. Backend Setup (`backend/`)

### 3.1 Create & Activate a Virtual Environment
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
```

### 3.2 Install Python Dependencies
```bash
pip install --upgrade pip
pip install -r requirements.txt
```

### 3.3 Configure Environment Variables
Create `backend/.env` with your database and NVIDIA NIM settings (matching [config.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/app/core/config.py)):

```env
APP_NAME=FilingLens
APP_ENV=development
PROMPT_VERSION=v1.0.0

DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/filinglens

# NVIDIA NIM OpenAI-Compatible Chat LLM
LLM_BASE_URL=https://integrate.api.nvidia.com/v1
LLM_MODEL_NAME=meta/llama-3.3-70b-instruct
LLM_API_KEY=nvapi-your-key-here

# NVIDIA NIM OpenAI-Compatible Embeddings (defaults to LLM_BASE_URL / LLM_API_KEY if unset)
EMBEDDING_BASE_URL=https://integrate.api.nvidia.com/v1
EMBEDDING_MODEL_NAME=nvidia/nemotron-3.5-embed-1b
EMBEDDING_API_KEY=nvapi-your-key-here
EMBEDDING_DIM=2048

# Dedicated Intent Classifier, Query Rewriter & Reranker models
INTENT_MODEL_NAME=nvidia/llama-3.1-nemotron-safety-guard-8b-v3
REWRITE_MODEL_NAME=thinkingmachines/inkling-2-mini
RERANK_MODEL_NAME=thinkingmachines/inkling-2-mini

# Opik Observability & Tracing (optional)
OPIK_ENABLED=true
OPIK_PROJECT_NAME=FilingLens
OPIK_API_KEY=
OPIK_WORKSPACE=
OPIK_URL_OVERRIDE=

# Authentication (Google Identity Services + Email/Password JWT)
GOOGLE_CLIENT_ID=
AUTH_JWT_SECRET=change-this-to-a-long-random-secret
AUTH_TOKEN_EXPIRE_HOURS=72
AUTH_REQUIRED=false

UPLOAD_DIR=./uploads
MAX_UPLOAD_MB=50
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

> **Important:** If you switch to an embedding model with a different vector size (e.g., `1536` for OpenAI `text-embedding-3-small`), update `EMBEDDING_DIM` in `.env` **before** `init_db()` creates `document_chunks`.

### 3.4 Start the Backend Server
If conda `(base)` is active in your shell, deactivate it and clear zsh's command cache so `.venv` binaries are used:
```bash
conda deactivate 2>/dev/null || true
hash -r
.venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

> **macOS Port Note:** If a local PostgreSQL service is already listening on port `5432`, map the Docker container to an unused port (e.g., `-p 15432:5432`) and update `DATABASE_URL` in `backend/.env` accordingly (`localhost:15432`).

Verify the backend is healthy:
```bash
curl http://localhost:8000/health
```
Expected output:
```json
{"status":"ok","service":"FilingLens"}
```
Interactive API documentation is available at `http://localhost:8000/docs`.

### 3.5 Run Backend Unit Tests
```bash
.venv/bin/pytest -v
```
Tests (35 total) cover:
- [test_auth.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/tests/test_auth.py) — Password hashing, HS256 JWT verification, enforced 401 checks, and cross-user workspace isolation.
- [test_workspaces.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/tests/test_workspaces.py) — Workspace schema validation and header/existence checks.
- [test_calculator.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/tests/test_calculator.py) — Worked ratio examples, unit normalization, and basis/currency validation.
- [test_chat_memory.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/tests/test_chat_memory.py) — Mandatory document selection, 6-turn memory relevance, sliding window, and summarization.
- [test_chunker.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/tests/test_chunker.py) — Atomic table preservation and semantic topic-shift splitting.
- [test_embeddings_resilient.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/tests/test_embeddings_resilient.py) — Resilient per-chunk fallback skipping `422` safety-rejected chunks.
- [test_pii_masker.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/tests/test_pii_masker.py) — Aadhaar, PAN, phone, email, address, and private vs. public person-name masking.
- [test_rag_pipeline.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/tests/test_rag_pipeline.py) — Deterministic guardrails, intent classifier, query rewriter, neural reranker, and sufficiency checks.
- [test_validation_and_notes.py](file:///Users/gauravpandey/Documents/FilingLens/Codebase/backend/tests/test_validation_and_notes.py) — Corrupt/empty/encrypted PDF rejection, XBRL validation, investment-advice refusal, and mandatory 3 follow-up checks on mismatch.

---

## 4. Frontend Setup (`frontend/`)

### 4.1 Install Node Dependencies
Open a new terminal:
```bash
cd frontend
npm install
```

### 4.2 API Proxy & Google Sign-In Configuration
By default, [vite.config.js](file:///Users/gauravpandey/Documents/FilingLens/Codebase/frontend/vite.config.js) proxies `/api/*` requests to `http://localhost:8000`.
Create `frontend/.env` to set the backend URL and enable direct Google Sign-In:
```env
VITE_API_BASE=http://localhost:8000
VITE_GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
```
*(In Google Cloud Console → Credentials → OAuth 2.0 Client ID, add `http://localhost:5173` under **Authorized JavaScript origins**.)*

### 4.3 Start the Frontend Development Server
```bash
npm run dev
```
Open `http://localhost:5173` in your browser.

### 4.4 Run Frontend Unit Tests & Production Build
```bash
npm test
npm run build
```

---

## 5. End-to-End Smoke Test

1. Open `http://localhost:5173`, explore the **Landing Page**, click **Create Free Account** or **Sign In** (Email/Password or Google), accept the **DisclaimerModal**, and step through or skip the **Platform Guide**.
2. Create or select an isolated **Workspace** in the sidebar, then go to **Documents**.
3. Drag and drop a financial PDF or XBRL file (set `Company`, `Fiscal Year`, `Basis`, and `Public Filing` toggle as needed).
3. Wait for status to transition: `queued` → `parsing` → `chunking` → `embedding` → `ready`.
4. Switch to **Financial Chatbot**, select the uploaded document, ask a question, and click any citation pill (e.g., `[Note 2.20 · p.13]`) to inspect the source chunk in the **Source Inspector**.
5. Switch to **Claim Checker**, select a press release/presentation and reference filing, click **Extract Claims**, review/edit claims at the checkpoint, click **Approve & Verify Claims**, and then **Draft Analyst Note** to edit and export `.md`.
6. Switch to **Ratio Calculator** to compute deterministic financial ratios from extracted `FinancialFact` rows or manual overrides.
