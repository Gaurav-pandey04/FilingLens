# FilingLens Architecture

## System Overview

FilingLens separates document ingestion, hybrid vector + full-text retrieval, stateful LangGraph orchestration, and deterministic financial calculations into modular backend services backed by PostgreSQL (`pgvector/pgvector:pg16`).

```mermaid
flowchart LR
    UI["React + Vite (JSX + CSS Modules + Axios)"] -->|REST / JSON| API["FastAPI Backend"]
    API --> Ingestion["Docling + XBRL + PII Masker + Semantic Chunker"]
    API --> RAG["Hybrid Retriever (pgvector + FTS RRF) + Grounded Verifier"]
    API --> Graph["LangGraph Claim Checker (HITL Checkpoint)"]
    API --> Calc["Pure Python Ratio Calculator"]
    API --> Notes["Analyst Note Generator"]
    Ingestion --> DB[("PostgreSQL 16 + pgvector")]
    RAG --> DB
    Graph --> DB
    Calc --> DB
    Notes --> DB
    Ingestion -->|OpenAIEmbeddings| NIM["NVIDIA NIM API"]
    RAG -->|ChatOpenAI| NIM
    Graph -->|ChatOpenAI| NIM
    Notes -->|ChatOpenAI| NIM
```

---

## 1. End-to-End RAG Pipeline

1. **Upload & Validation (`POST /documents`):**
   - Accepts PDF and XBRL files.
   - Validates file extension, magic bytes, file size, non-emptiness, and PDF readability/encryption before queuing.
2. **Layout-Aware Extraction:**
   - **Docling** parses PDFs into structured blocks with `page_from`, `page_to`, `section`, `note_no`, `parent_path`, and `is_table` inside `asyncio.to_thread(...)` so API endpoints stay responsive during large filings.
   - Scanned pages trigger OCR fallback and set `ocr_low_confidence` flags when confidence is low.
   - **XBRL Parser** extracts contexts (`consolidated` / `standalone`, period), units, and numeric facts.
   - Numerical line items are extracted into `FinancialFact` rows.
   - **SHA-256 Deduplication:** Document `file_hash` reuses cached chunks/embeddings/facts for identical uploads; chunk `content_hash` reuses existing embedding vectors before calling NVIDIA NIM.
3. **PII Masking (Pre-LLM / Pre-Embedding):**
   - Runs deterministically before any external LLM or embedding API call.
   - Masks Aadhaar, PAN, phone numbers, email addresses, and home addresses across all documents.
   - Masks person names in private uploads while preserving directors' and KMP names in public filings.
4. **Semantic Chunking:**
   - Never uses naive fixed-character splitting.
   - Respects Docling section/heading boundaries.
   - Keeps financial tables intact as atomic chunks (repeating headers if a large table must be split by row groups).
   - Splits long narrative sections at semantic topic shifts using consecutive sentence/paragraph embedding cosine similarity.
   - Attaches `company`, `fiscal_year`, `period`, `basis`, `currency`, `unit`, `section`, `note_no`, `parent_path`, `page_from`, and `page_to` metadata to every chunk.
5. **Embedding & Storage:**
   - Batched calls to NVIDIA NIM `OpenAIEmbeddings` with exponential backoff retry.
   - Stored in PostgreSQL (`pgvector` column + `tsvector` GIN index).
6. **Hybrid Retrieval & Context Expansion:**
   - Combines `pgvector` cosine similarity and PostgreSQL Full-Text Search (`ts_rank_cd`) via Reciprocal Rank Fusion (RRF), scoped to selected `document_ids`, `company`, or `fiscal_year`.
   - Expands context with parent section chunks (`parent_path`) and referenced footnotes (e.g., `Note 2.20`).
7. **Grounded Generation & Faithfulness Verification:**
   - Generates structured sentence-level answers citing exact `chunk_ids`.
   - Runs a faithfulness verification check per sentence against its cited chunks (`verified: true/false`).

---

## 2. LangGraph Claim Checker (`POST /claims/analyse`)

Stateful LangGraph workflow with PostgreSQL checkpointing, **1 human-in-the-loop (HITL) checkpoint**, and **2 decision branches**:

```mermaid
flowchart TD
    Start([Start: Press Release / Presentation]) --> Extract["Extract Claims (metric, period, basis, stated_value)"]
    Extract --> Checkpoint["HITL Checkpoint: interrupt() for User Review/Edit"]
    Checkpoint --> Route{"route_after_review"}
    Route -->|Approve / Edit| Verify["Retrieve Filing Facts & Chunks -> Assign Verdicts"]
    Route -->|Cancel / Empty| Cancel["End: Cancelled"]
    Verify --> Done([Completed: matches / does not match / cannot determine])
```

---

## 3. Deterministic Ratio Calculator (`POST /calculate`)

- Implemented in **pure Python** (`Decimal`), never LLM arithmetic.
- Reads from stored `FinancialFact` rows.
- Enforces identical `basis` (`consolidated` vs `standalone`) and `currency` across operands.
- Normalizes `crore`, `lakh`, `million`, `billion`, `thousand`, and `unit` before computing:
  - Operating Margin
  - YoY Growth (`"not meaningful"` if `previous <= 0`)
  - Return on Equity (using average of opening and closing equity)
  - Debt to Equity (explicitly stating whether lease liabilities are included)
  - Current Ratio
  - Free Cash Flow

---

## 4. Core Data Entities

- `Document`: Upload metadata, `file_hash`, ingestion status, `progress_pct`, `progress_message`, OCR flags, company/fiscal metadata.
- `DocumentChunk`: Chunk text, `content_hash`, structural metadata, `pgvector` embedding, `tsvector` FTS index.
- `FinancialFact`: Normalized numeric line items extracted from tables and XBRL.
- `Answer`: Chatbot audit log (`model`, `prompt_version`, `tokens`, `cost`, `latency_ms`, `retrieved_chunks`, `response_json`).
- `ClaimAnalysis`: LangGraph thread state, extracted claims, and verified verdicts.
- `AnalystNote`: Editable Markdown note, cited chunk IDs, and mandatory mismatch follow-up checks.
