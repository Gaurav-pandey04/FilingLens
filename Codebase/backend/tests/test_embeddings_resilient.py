import pytest

from app.services.embeddings import embed_texts_resilient


class _SafetyRejectError(Exception):
    status_code = 422


class _FakeEmbedder:
    async def aembed_documents(self, texts: list[str]) -> list[list[float]]:
        if any("REJECT_ME" in t for t in texts):
            raise _SafetyRejectError("Error code: 422 - input rejected by content safety screening")
        return [[float(len(t)), 1.0] for t in texts]


@pytest.mark.asyncio
async def test_resilient_embedding_skips_only_rejected_chunk():
    texts = ["valid chunk one", "REJECT_ME bad content", "valid chunk two"]
    vectors, skipped = await embed_texts_resilient(
        texts,
        batch_size=32,
        client=_FakeEmbedder(),
    )
    assert skipped == 1
    assert len(vectors) == 3
    assert vectors[0] is not None
    assert vectors[1] is None
    assert vectors[2] is not None
