# Changelog

All notable changes to **FilingLens** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Initial project documentation (`README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `AGENT.md`, `CHANGELOG.md`).
- Planned architecture for:
  - Docker Compose stack (`pgvector/pgvector:pg16`, FastAPI backend, React+Vite JavaScript frontend).
  - End-to-end RAG pipeline with Docling + XBRL parsing, PII masking, semantic chunking, NVIDIA NIM embeddings, and pgvector + FTS hybrid retrieval.
  - Verifiable financial chatbot (`POST /ask`) with inline citations and Source Inspector.
  - Stateful LangGraph claim checker (`POST /claims/analyse`) with human-in-the-loop checkpoint.
  - Deterministic Python ratio calculator (`POST /calculate`).
  - Exportable Markdown analyst notes (`POST /notes`) with mandatory mismatch follow-up checks.
