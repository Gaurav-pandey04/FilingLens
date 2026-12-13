# FilingLens specification

Dec 13, 2026 · @Gaurav

## Problem, users and scope

FilingLens answers questions about a company's annual report and quarterly results, with section and page citations. It also checks management's claims against the reported numbers and drafts an analyst note.

Reading a filing by hand is slow: the answer is often split across statements, notes and management commentary. A general chatbot can quote wrong figures with no way to check them.

| User | Job to be done | Main features |
| --- | --- | --- |
| Retail investor | Understand what changed this year and why | Q&A, calculator |
| Equity analyst or advisor | Compare companies and test management's claims | Claim checker, comparison, analyst note |
| Finance student or company finance team | Find figures and ratios with their sources | Q&A, calculator |

- **First corpus:** TCS, Infosys, HCLTech, Wipro and Tech Mahindra, FY24 to FY26.
- **In scope for v1:** English questions, claim checking, deterministic ratios, analyst note draft, follow-up checks.
- **Stretch:** Hindi and Hinglish queries, side-by-side company comparison.
- **Out of scope (proposed):** buy, sell or hold advice, price targets, forecasts, live market data, trading.

## Functional requirements

Six requirements are must-have for v1 and two are stretch. The acceptance criteria are proposed targets, to be agreed before build.

| ID | Requirement | Behaviour | Proposed acceptance criteria | Priority |
| --- | --- | --- | --- | --- |
| FR1 | Document ingestion | Annual reports, quarterly results, press releases, investor presentations (PDF) and XBRL filings. Scanned pages go through OCR. | Every chunk has company, fiscal period, basis (standalone or consolidated), currency, unit, section and page. Tables keep rows and headers. Low-confidence OCR is flagged. | Must |
| FR2 | Filing Q&A | User selects companies and years, then asks in plain language. | Every claim carries source text, section and page. Every figure shows period, basis and unit. | Must |
| FR3 | Claim checker | Takes a press release or presentation; extracts claims; retrieves the reported figures and notes. | Verdict is one of: matches filing, does not match, cannot determine. User can correct extracted claims before analysis. | Must |
| FR4 | Ratio calculator | Code, not the LLM, computes margins, growth, returns and leverage. | Same inputs give the same output. Formula, inputs and pages are shown. All unit tests pass. | Must |
| FR5 | Analyst note and follow-up | Drafts a note citing figures and lists next checks. | Draft is editable and exportable. Cites only retrieved chunks. Nothing is sent automatically. | Must |
| FR6 | Refusal and notice | Hedges or refuses when the filings do not support an answer. | Out-of-scope set is refused. "Not investment advice" shows on every answer and draft. | Must |
| FR7 | Hindi and Hinglish queries | Query in Hindi or Hinglish; cited text stays in English. | Retrieval recall within 5 points of English on a translated test set. | Stretch |
| FR8 | Company comparison | Side-by-side metrics and commentary across companies or years. | Every cell is cited or marked "not found". Basis and currency match across a row. | Stretch |

### Follow-up checks shown with every mismatch (FR5)

1. Confirm the basis: consolidated or standalone, reporting currency, constant currency or an adjusted measure.
2. Look for restatements or reclassifications in later filings.
3. If the gap remains, put the question to the company's investor relations team.

## Architecture

Filings are indexed once; each request is masked, retrieved, generated and then verified against its cited chunks.

&#91;embedded content: system architecture: ingestion and answering\]

### Claim checker

The checker runs as a LangGraph flow with one user checkpoint and two decisions.

&#91;embedded content: management claim checker flow\]

## Data model and API

The section chunk is the unit of retrieval and citation, and each extracted figure is also stored as a typed fact. Names below are a proposed starting schema.

| Entity | Key fields |
| --- | --- |
| Document | doc\_id, type, company, symbol, fiscal\_year, period, filed\_on, file\_hash, owner (null if public) |
| Chunk | chunk\_id, doc\_id, section, note\_no, parent\_path, page\_from, page\_to, basis, currency, unit, text, is\_table, embedding |
| FinancialFact | fact\_id, company, line\_item, period, basis, value, currency, unit, chunk\_id, source (PDF or XBRL) |
| Claim | claim\_id, doc\_id, metric, period, basis, stated\_value, computed\_value, verdict |
| Answer | answer\_id, request\_id, sentences with chunk\_ids, verifier\_status, retrieved chunks, model, tokens, cost, latency |

| Endpoint | Purpose | Returns |
| --- | --- | --- |
| POST /documents | Upload and ingest a PDF or XBRL file | doc\_id, ingestion status |
| POST /ask | Question about selected companies and years | cited sentences, or a refusal with reason |
| POST /claims/analyse | Press release or presentation | extracted claims, then verdicts and citations |
| POST /calculate | Metric, company, period, basis | value, formula, inputs, pages |
| POST /notes | Draft from checked claims | editable note, follow-up checks |
| DELETE /uploads/{id} | Erase a user's upload and derived data | deletion receipt |

The `/ask` response is structured, so the verifier and the interface can check every sentence:

```json
{
  "status": "answered",
  "sentences": [
    {"text": "...", "chunk_ids": ["c_0412"], "verified": true}
  ],
  "citations": {"c_0412": {"section": "Notes 2.20", "page": 211, "basis": "consolidated", "unit": "INR crore", "text": "..."}},
  "notice": "Not investment advice"
}
```

## Ratio calculator rules

The calculator is plain code that takes its inputs from stored financial facts, never from the LLM.

1. Operating margin = operating profit ÷ revenue from operations.
2. Year-on-year growth = (current − previous) ÷ previous. Report "not meaningful" if previous is zero or negative.
3. Return on equity = profit attributable to owners ÷ average of opening and closing equity attributable to owners.
4. Debt to equity = total borrowings ÷ total equity. State whether lease liabilities are included.
5. Current ratio = current assets ÷ current liabilities.
6. Free cash flow = operating cash flow − capital expenditure.
7. Never mix bases, currencies or units. Convert crore, lakh and million before calculating.

Companies define some measures differently, so each result shows the formula used beside the company's own definition where one is given.

Worked example with invented figures, to be kept as a unit test (₹ crore):

| Measure | Previous year | Current year | Change |
| --- | --- | --- | --- |
| Revenue from operations | 9,000 | 10,000 | +11.1% |
| Operating profit | 2,070 | 2,100 | +1.4% |
| **Operating margin** | **23.0%** | **21.0%** | **−2.0 points** |

For return on equity, profit of 1,600 on opening equity of 7,500 and closing equity of 8,500 gives 20.0%.

## Non-functional requirements, privacy and safety

Personal data is masked before any LLM call, and every answer is auditable.

| Area | Requirement |
| --- | --- |
| Masking | Aadhaar, PAN, phone, email and home address in any document. Names too in private uploads. Directors' names in public filings stay. |
| Deletion | A delete request removes the file, extracted text, embeddings, drafts and personal data in traces and audit records. |
| Latency | p95 under 6 s per answer. Proposed budget: retrieval and rerank 1.5 s, generation 3 s, verification 1 s, other 0.5 s. |
| Cost | Tokens and cost per answer recorded in traces. |
| Audit | Each answer stores retrieved chunks, citations, model and prompt version. |
| Security (proposed) | TLS, encryption at rest, per-user access to uploads, hosting in an India region. |
| Untrusted input (proposed) | Text inside uploaded files is treated as data, never as instructions. |
| Safety | "Not investment advice" notice. No recommendations. Refuse when no source supports an answer. |

User accounts and private uploads bring the DPDP Act 2023 into play. Its [core obligations take effect in May 2027](https://www.mondaq.com/india/data-protection/1708434/operationalising-indias-data-protection-regime-analysing-the-newly-notified-dpdp-rules-2025), so consent, notice, deletion and breach reporting should be built into v1.

## Data and evaluation

Release is gated on a golden set run with Ragas or DeepEval on every change to chunking, retrieval, prompts or model. No model training is needed for v1.

| Dataset | Size | Source and notes |
| --- | --- | --- |
| Annual reports | 15 (5 companies × 3 years) | [NSE annual reports](https://www.nseindia.com/companies-listing/corporate-filings-annual-reports) and company investor pages |
| Results and XBRL filings | Same companies and years | [NSE financial results](https://www.nseindia.com/companies-listing/corporate-filings-financial-results), [BSE XBRL](https://bseindia.com/corporates/xbrldetails.aspx) |
| Claim-check cases | 50 | Written from real press releases, with some figures deliberately altered |
| Golden questions | 150 | Written by hand, each with expected page |
| Out-of-scope questions | 30 | Must be refused |
| External check | 150 | [FinanceBench open sample](https://patronus.ai/announcements/patronus-ai-launches-financebench-the-industrys-first-benchmark-for-llm-performance-on-financial-questions): US companies, noncommercial use |

| Metric | Proposed release target |
| --- | --- |
| Retrieval recall@5 on expected section | at least 90% |
| Citation correct (section and page) | at least 95% |
| Figure correct (value, unit, period, basis) | at least 95% |
| Faithfulness of sentences to cited chunks | at least 95% |
| Out-of-scope questions refused | at least 29 of 30 |
| In-scope questions wrongly refused | at most 5% |
| Claim verdict correct on test cases | at least 85% |
| Calculator unit tests | 100% |
| p95 latency | under 6 s |

## Tech stack and milestones

The plan assumes a small team and about 10 weeks; both are assumptions to confirm.

| Layer | Choice |
| --- | --- |
| Backend | Python, FastAPI |
| Parsing | Docling or PyMuPDF, an OCR engine, an XBRL parser |
| Retrieval | Qdrant (pgvector as fallback), BM25, bge-m3, bge reranker |
| LLM | Claude, GPT or Llama behind one swappable interface |
| Orchestration | LangGraph for the claim checker |
| Tracing and evaluation | Langfuse; Ragas or DeepEval |
| Front end | Streamlit for v1, Next.js later |
| Deployment | Docker on AWS or GCP |

1. **Weeks 1–2, ingestion.** Exit: 15 annual reports parsed, table figures and units spot-checked against XBRL, first 50 golden questions written.
2. **Weeks 3–4, filing Q&A.** Exit: hybrid retrieval, citations and refusal working; recall target met.
3. **Weeks 5–6, calculator and claim checker.** Exit: unit tests pass; checker runs on 50 cases.
4. **Weeks 7–8, analyst note, privacy and audit.** Exit: masking and deletion tested end to end.
5. **Weeks 9–10, hardening.** Exit: all release targets met and deployed. Stretch features only after this.

## Risks and open questions

The biggest risks are misread financial tables and figures compared on different bases.

| Risk | Mitigation |
| --- | --- |
| Tables misread | Cross-check extracted figures against XBRL; flag differences |
| Standalone and consolidated mixed up | Store basis on every chunk and fact; default to consolidated and show it |
| Crore, million or currency confused | Store unit and currency; convert in code only |
| Answer sits in a footnote | Retrieve parent sections and referenced notes |
| Restated prior-year figures | Prefer the latest filing and say when a figure was restated |
| Verifier pushes latency past 6 s | Batch the sentence checks, use a small model, stream progress |
| Output read as investment advice | Refuse recommendations; show the notice |

Open questions:

- [ ] Are the five IT companies and FY24 to FY26 the right first corpus?
- [ ] May masked text from private uploads go to an LLM hosted outside India?
- [ ] Do audit records need a retention period that survives a user's delete request, and in what de-identified form?
- [ ] Who reviews golden answers for financial accuracy?
- [ ] If real users will rely on it, do SEBI research analyst rules apply?
- [ ] Is this a portfolio or capstone build, or a product for real users?
