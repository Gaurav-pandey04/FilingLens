import re
from dataclasses import dataclass, field
from typing import Awaitable, Callable

from app.services.embeddings import cosine_similarity

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\[(])")


@dataclass
class ParsedBlock:
    text: str
    page_from: int | None = None
    page_to: int | None = None
    section: str | None = None
    note_no: str | None = None
    parent_path: str | None = None
    is_table: bool = False
    ocr_low_confidence: bool = False


@dataclass
class SemanticChunk:
    text: str
    section: str | None = None
    note_no: str | None = None
    parent_path: str | None = None
    page_from: int | None = None
    page_to: int | None = None
    is_table: bool = False
    ocr_low_confidence: bool = False
    metadata: dict = field(default_factory=dict)


def _split_large_table(block: ParsedBlock, max_chars: int) -> list[SemanticChunk]:
    """Keep financial tables atomic unless they exceed max_chars, in which case
    split by row groups while repeating the markdown header rows."""
    lines = [ln for ln in block.text.splitlines() if ln.strip()]
    if len(block.text) <= max_chars or len(lines) <= 4:
        return [
            SemanticChunk(
                text=block.text.strip(),
                section=block.section,
                note_no=block.note_no,
                parent_path=block.parent_path,
                page_from=block.page_from,
                page_to=block.page_to,
                is_table=True,
                ocr_low_confidence=block.ocr_low_confidence,
            )
        ]

    header = lines[:2] if len(lines) >= 2 and set(lines[1].replace("|", "").strip()) <= {"-", ":"} else lines[:1]
    body = lines[len(header) :]
    header_text = "\n".join(header)
    chunks: list[SemanticChunk] = []
    current_rows: list[str] = []
    current_len = len(header_text)

    for row in body:
        if current_rows and current_len + len(row) + 1 > max_chars:
            chunks.append(
                SemanticChunk(
                    text=header_text + "\n" + "\n".join(current_rows),
                    section=block.section,
                    note_no=block.note_no,
                    parent_path=block.parent_path,
                    page_from=block.page_from,
                    page_to=block.page_to,
                    is_table=True,
                    ocr_low_confidence=block.ocr_low_confidence,
                )
            )
            current_rows = [row]
            current_len = len(header_text) + len(row) + 1
        else:
            current_rows.append(row)
            current_len += len(row) + 1

    if current_rows:
        chunks.append(
            SemanticChunk(
                text=header_text + "\n" + "\n".join(current_rows),
                section=block.section,
                note_no=block.note_no,
                parent_path=block.parent_path,
                page_from=block.page_from,
                page_to=block.page_to,
                is_table=True,
                ocr_low_confidence=block.ocr_low_confidence,
            )
        )
    return chunks


def _lexical_similarity(a: str, b: str) -> float:
    wa = set(re.findall(r"[a-z0-9]+", a.lower()))
    wb = set(re.findall(r"[a-z0-9]+", b.lower()))
    if not wa or not wb:
        return 0.0
    return len(wa & wb) / len(wa | wb)


async def semantic_chunk_blocks(
    blocks: list[ParsedBlock],
    *,
    doc_metadata: dict,
    embed_fn: Callable[[list[str]], Awaitable[list[list[float]]]] | None = None,
    similarity_threshold: float = 0.55,
    max_narrative_chars: int = 1800,
    min_narrative_chars: int = 250,
) -> list[SemanticChunk]:
    """Chunk parsed blocks semantically:
    1. Respect Docling section/heading boundaries (never merge across sections).
    2. Keep financial tables intact as atomic chunks.
    3. Split long narrative sections at semantic topic shifts using consecutive
       sentence/paragraph embedding similarity.
    4. Attach full document metadata to every chunk.
    """
    result: list[SemanticChunk] = []

    for block in blocks:
        text = block.text.strip()
        if not text:
            continue

        if block.is_table:
            table_chunks = _split_large_table(block, max_chars=2400)
            for tc in table_chunks:
                tc.metadata = dict(doc_metadata)
                result.append(tc)
            continue

        # Short narrative block within a section stays atomic
        if len(text) <= max_narrative_chars:
            result.append(
                SemanticChunk(
                    text=text,
                    section=block.section,
                    note_no=block.note_no,
                    parent_path=block.parent_path,
                    page_from=block.page_from,
                    page_to=block.page_to,
                    is_table=False,
                    ocr_low_confidence=block.ocr_low_confidence,
                    metadata=dict(doc_metadata),
                )
            )
            continue

        # Long narrative section: split into sentences and detect topic shifts
        sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(text) if s.strip()]
        if len(sentences) <= 1:
            paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
            sentences = paragraphs if len(paragraphs) > 1 else [text]

        vectors: list[list[float]] | None = None
        if embed_fn is not None and len(sentences) > 1:
            try:
                vectors = await embed_fn(sentences)
            except Exception:
                vectors = None

        current_group: list[str] = [sentences[0]]
        current_len = len(sentences[0])

        for idx in range(1, len(sentences)):
            sent = sentences[idx]
            if vectors and idx < len(vectors):
                sim = cosine_similarity(vectors[idx - 1], vectors[idx])
            else:
                sim = _lexical_similarity(sentences[idx - 1], sent)

            topic_shift = sim < similarity_threshold and current_len >= min_narrative_chars
            exceeds_max = current_len + len(sent) + 1 > max_narrative_chars

            if topic_shift or exceeds_max:
                result.append(
                    SemanticChunk(
                        text=" ".join(current_group),
                        section=block.section,
                        note_no=block.note_no,
                        parent_path=block.parent_path,
                        page_from=block.page_from,
                        page_to=block.page_to,
                        is_table=False,
                        ocr_low_confidence=block.ocr_low_confidence,
                        metadata=dict(doc_metadata),
                    )
                )
                current_group = [sent]
                current_len = len(sent)
            else:
                current_group.append(sent)
                current_len += len(sent) + 1

        if current_group:
            result.append(
                SemanticChunk(
                    text=" ".join(current_group),
                    section=block.section,
                    note_no=block.note_no,
                    parent_path=block.parent_path,
                    page_from=block.page_from,
                    page_to=block.page_to,
                    is_table=False,
                    ocr_low_confidence=block.ocr_low_confidence,
                    metadata=dict(doc_metadata),
                )
            )

    return result
