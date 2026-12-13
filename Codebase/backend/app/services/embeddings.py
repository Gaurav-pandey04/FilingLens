import asyncio
import math
from typing import Iterable

from langchain_openai import OpenAIEmbeddings

from app.core.config import settings
from app.core.observability import track_ai


def get_embedding_client(input_type: str = "passage") -> OpenAIEmbeddings:
    extra = {"input_type": input_type} if "nvidia" in settings.EMBEDDING_MODEL_NAME.lower() else {}
    return OpenAIEmbeddings(
        model=settings.EMBEDDING_MODEL_NAME,
        openai_api_key=settings.EMBEDDING_API_KEY or "missing-key",
        openai_api_base=settings.EMBEDDING_BASE_URL,
        check_embedding_ctx_length=False,
        model_kwargs={"extra_body": extra} if extra else {},
    )


def _is_non_retryable_input_error(exc: Exception) -> bool:
    status_code = getattr(exc, "status_code", None)
    if status_code in {400, 413, 422}:
        return True
    msg = str(exc).lower()
    return any(code in msg for code in ("422", "400", "content safety", "rejected"))


@track_ai(name="embeddings.embed_texts_resilient", tags=["embeddings"])
async def embed_texts_resilient(
    texts: list[str],
    batch_size: int = 32,
    max_retries: int = 3,
    client: OpenAIEmbeddings | None = None,
) -> tuple[list[list[float] | None], int]:
    """Generate embeddings in batches with exponential backoff retry.

    If a batch is rejected by content safety / input validation (422/400),
    falls back to single-item embedding and skips only the rejected items.
    Returns (vectors_or_none, skipped_count).
    """
    if not texts:
        return [], 0

    embedder = client or get_embedding_client(input_type="passage")
    all_vectors: list[list[float] | None] = []
    skipped_count = 0

    for i in range(0, len(texts), batch_size):
        batch = texts[i : i + batch_size]
        delay = 1.0
        batch_done = False

        for attempt in range(max_retries):
            try:
                vectors = await embedder.aembed_documents(batch)
                all_vectors.extend(vectors)
                batch_done = True
                break
            except Exception as exc:
                if _is_non_retryable_input_error(exc):
                    # Isolate and skip only the offending item(s)
                    for item in batch:
                        try:
                            single_vec = await embedder.aembed_documents([item])
                            all_vectors.append(single_vec[0])
                        except Exception as item_exc:
                            if _is_non_retryable_input_error(item_exc):
                                all_vectors.append(None)
                                skipped_count += 1
                            else:
                                raise
                    batch_done = True
                    break
                if attempt == max_retries - 1:
                    raise
                await asyncio.sleep(delay)
                delay *= 2

        if not batch_done:
            all_vectors.extend([None] * len(batch))
            skipped_count += len(batch)

    return all_vectors, skipped_count


async def embed_texts_with_retry(
    texts: list[str],
    batch_size: int = 32,
    max_retries: int = 3,
    client: OpenAIEmbeddings | None = None,
) -> list[list[float]]:
    """Generate embeddings in batches; filters out None if any item was skipped."""
    vectors, _ = await embed_texts_resilient(
        texts, batch_size=batch_size, max_retries=max_retries, client=client
    )
    return [v if v is not None else [] for v in vectors]


@track_ai(name="embeddings.embed_query", tags=["embeddings"])
async def embed_query(query: str, client: OpenAIEmbeddings | None = None) -> list[float]:
    embedder = client or get_embedding_client(input_type="query")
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
