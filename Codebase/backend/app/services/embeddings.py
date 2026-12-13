import asyncio
import math
from typing import Iterable

from langchain_openai import OpenAIEmbeddings

from app.core.config import settings


def get_embedding_client() -> OpenAIEmbeddings:
    return OpenAIEmbeddings(
        model=settings.EMBEDDING_MODEL_NAME,
        openai_api_key=settings.EMBEDDING_API_KEY or "missing-key",
        openai_api_base=settings.EMBEDDING_BASE_URL,
        check_embedding_ctx_length=False,
    )


async def embed_texts_with_retry(
    texts: list[str],
    batch_size: int = 32,
    max_retries: int = 3,
    client: OpenAIEmbeddings | None = None,
) -> list[list[float]]:
    """Generate embeddings in batches with exponential backoff retry."""
    if not texts:
        return []

    embedder = client or get_embedding_client()
    all_vectors: list[list[float]] = []

    for i in range(0, len(texts), batch_size):
        batch = texts[i : i + batch_size]
        delay = 1.0
        for attempt in range(max_retries):
            try:
                vectors = await embedder.aembed_documents(batch)
                all_vectors.extend(vectors)
                break
            except Exception:
                if attempt == max_retries - 1:
                    raise
                await asyncio.sleep(delay)
                delay *= 2

    return all_vectors


async def embed_query(query: str, client: OpenAIEmbeddings | None = None) -> list[float]:
    embedder = client or get_embedding_client()
    return await embedder.aembed_query(query)


def cosine_similarity(a: Iterable[float], b: Iterable[float]) -> float:
    va = list(a)
    vb = list(b)
    if not va or len(va) != len(vb):
        return 0.0
    dot = sum(x * y for x, y in zip(va, vb))
    na = math.sqrt(sum(x * x for x in va))
    nb = math.sqrt(sum(y * y for y in vb))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)
