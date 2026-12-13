# FilingLens Architecture

## System Overview

FilingLens separates document ingestion, multi-stage hybrid retrieval & reranking, persistent chat memory, stateful LangGraph orchestration, and deterministic financial calculations into modular backend services backed by PostgreSQL (`pgvector/pgvector:pg16`) and traced end-to-end with **Opik**.

```mermaid
flowchart LR
    UI["React + Vite (JSX + CSS Modules + Axios)"] -->|REST / JSON| API["FastAPI Backend"]
    API --> Ingestion["Docling/XBRL + PII Masker + Semantic Chunker + SHA-256 Cache"]
    API --> RAG["Guardrails + Rewriter + Hybrid RRF + Neural Reranker + Verifier"]
    API --> Memory["Chat Memory (6-Turn + Rolling Summary + Sliding Window)"]
    API --> Graph["LangGraph Claim Checker (HITL Checkpoint)"]
    API --> Calc["Pure Python Ratio Calculator"]
    API --> Notes["Analyst Note Generator"]
    Ingestion --> DB[("PostgreSQL 16 + pgvector")]
    RAG --> DB
    Memory --> DB
    Graph --> DB
    Calc --> DB
    Notes --> DB
    Ingestion -->|OpenAIEmbeddings| NIM["NVIDIA NIM API"]
    RAG -->|ChatOpenAI| NIM
    Memory -->|ChatOpenAI| NIM
    Graph -->|ChatOpenAI| NIM
    API -->|OpikTracer / opik.track| Opik["Opik Observability"]
```

---

## 1. End-to-End Ingestion & Deduplication Pipeline

1. **Upload & Validation (`POST /documents`):**
   - Validates file extension, magic bytes, file size, non-emptiness, and PDF readability/encryption before queuing, and computes SHA-256 `file_hash`.
2. **Document-Level SHA-256 Cache:**
   - If a `ready` document with the same `file_hash` and `is_public_filing` flag exists, its chunks, embeddings, and `FinancialFact` rows are cloned directly in PostgreSQL without re-parsing or re-embedding.
3. **Layout-Aware Extraction (`asyncio.to_thread`):**
   - **Docling** parses PDFs into structured blocks with `page_from`, `page_to`, `section`, `note_no`, `parent_path`, and `is_table`, emitting live per-page progress (`progress_callback`) to PostgreSQL.
   - Scanned pages trigger OCR fallback and set `ocr_low_confidence` flags when confidence is low.
   - **XBRL Parser** extracts contexts (`consolidated` / `standalone`, period), units, and numeric facts into `FinancialFact` rows.
4. **PII Masking (Pre-LLM / Pre-Embedding):**
   - Runs deterministically before any external LLM or embedding call.
5. **Semantic Chunking & Persistence:**
   - Respects Docling section boundaries, keeps financial tables intact as atomic chunks, splits long narrative sections at semantic topic shifts, and persists `DocumentChunk` rows (with `content_hash`) immediately so retries can resume from embedding.
6. **Chunk-Level Hash Cache & Resilient Embedding:**
   - Reuses existing PostgreSQL vectors for matching `content_hash` values, embeds new chunks in batches of 32 via NVIDIA NIM `OpenAIEmbeddings`, and falls back to single-item calls to skip only `422`/`400` safety-rejected chunks (recording them in `skipped_chunks` while keeping them searchable via FTS).

---

## 2. Multi-Stage Chatbot RAG & Memory (`POST /chats`, `POST /ask`)

1. **Greeting & Deterministic Guardrails (`guardrails.py`):** Handles greetings immediately (`0ms`) and blocks prompt-injection / malicious / out-of-scope queries deterministically.
2. **Parallel Intent Classifier & Query Rewriter (`guardrails.py`, `query_rewriter.py`):**
   - `INTENT_MODEL_NAME` (`nvidia/llama-3.1-nemotron-safety-guard-8b-v3`) classifies query safety.
   - `REWRITE_MODEL_NAME` (`thinkingmachines/inkling-2-mini`) expands financial synonyms into `semantic_query` and concise `keywords`.
3. **Chat Memory (`chat_memory.py`):**
   - Keeps the most recent 6 messages (`RECENT_MESSAGE_WINDOW = 6`) in direct memory when relevant to the current query, summarizes older messages into `ChatSession.summary`, and enforces a `DEFAULT_MAX_MEMORY_CHARS` sliding window.
4. **Hybrid Retrieval + RRF + Neural Reranker (`retriever.py`):**
   - Combines `pgvector` cosine similarity, OR-based PostgreSQL FTS (`to_tsquery`), `ILIKE` keyword match, and `FinancialFact` lookup (ordered by metric generality) + linked page chunks.
   - Merges ranks via Reciprocal Rank Fusion (RRF), reranks top candidates using `RERANK_MODEL_NAME`, and expands parent sections and referenced footnotes.
5. **Sufficiency Check, Grounded Generation & Verification (`qa_service.py`):**
   - Returns `status: "unsupported"` if no evidence is found; otherwise generates sentence-level answers citing `document_name` + chunk/fact IDs from `<filing_context>` and runs a fast faithfulness verifier (`REWRITE_MODEL_NAME`).

---

## 3. LangGraph Claim Checker, Deterministic Calculator & Analyst Notes

- **LangGraph Claim Checker (`POST /claims/analyse` + `/resume`):** Stateful workflow with 1 HITL `interrupt()` checkpoint and 2 decision branches (`verify` / `cancel`).
- **Deterministic Ratio Calculator (`POST /calculate`):** Pure Python (`Decimal`) calculations reading `FinancialFact` rows with strict `basis`/`currency` checks and `crore`/`lakh`/`million` normalization.
- **Analyst Notes (`POST /notes`):** Editable Markdown notes automatically appending the 3 mandatory follow-up checks whenever any claim has verdict `does not match`.

---

## 4. Core Data Entities

- `Document`: Upload metadata, `file_hash`, ingestion status, `progress_pct`, `progress_message`, `skipped_chunks`, OCR flags, company/fiscal metadata.
- `DocumentChunk`: Chunk text, `content_hash`, structural metadata, `pgvector` embedding (`Vector(2048)`), `tsvector` FTS index.
- `FinancialFact`: Normalized numeric line items extracted from tables and XBRL.
- `ChatSession` & `ChatMessage`: Persistent chat sessions (`id`, `title`, `document_ids`, `is_pinned`, `summary`, `summary_through_index`) and ordered messages (`role`, `content`, `response_json`).
- `Answer`: Chatbot audit log (`model`, `prompt_version`, `tokens`, `cost`, `latency_ms`, `retrieved_chunks`, `response_json`).
- `ClaimAnalysis` & `AnalystNote`: LangGraph claim verification state and Markdown analyst notes.
