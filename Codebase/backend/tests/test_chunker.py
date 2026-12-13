import pytest

from app.services.chunker import ParsedBlock, semantic_chunk_blocks


@pytest.mark.asyncio
async def test_tables_stay_atomic_and_respect_sections():
    table_md = (
        "| Metric | FY24 | FY25 |\n"
        "| --- | --- | --- |\n"
        "| Revenue | 9,000 | 10,000 |\n"
        "| Operating Profit | 2,070 | 2,100 |"
    )
    blocks = [
        ParsedBlock(
            text="Consolidated revenue grew steadily across all segments.",
            page_from=12,
            page_to=12,
            section="MD&A",
            parent_path="MD&A",
            is_table=False,
        ),
        ParsedBlock(
            text=table_md,
            page_from=13,
            page_to=13,
            section="Financial Statements",
            note_no="Note 2.20",
            parent_path="Financial Statements > Note 2.20",
            is_table=True,
        ),
    ]

    chunks = await semantic_chunk_blocks(
        blocks,
        doc_metadata={"company": "Acme Ltd", "fiscal_year": "FY25", "basis": "consolidated"},
    )
    assert len(chunks) == 2
    assert chunks[0].is_table is False
    assert chunks[1].is_table is True
    assert "Operating Profit" in chunks[1].text
    assert chunks[1].note_no == "Note 2.20"
    assert chunks[1].metadata["company"] == "Acme Ltd"


@pytest.mark.asyncio
async def test_semantic_splitting_on_topic_shift():
    long_text = (
        "Revenue from cloud services increased by 18 percent year over year due to enterprise adoption. " * 6
        + "Separately, lease liabilities under Ind AS 116 were remeasured using an incremental borrowing rate of 8.5 percent. " * 6
    )
    blocks = [
        ParsedBlock(
            text=long_text,
            page_from=45,
            page_to=46,
            section="Notes",
            is_table=False,
        )
    ]

    async def fake_embed(sentences: list[str]) -> list[list[float]]:
        vecs = []
        for s in sentences:
            if "cloud" in s.lower():
                vecs.append([1.0, 0.0])
            else:
                vecs.append([0.0, 1.0])
        return vecs

    chunks = await semantic_chunk_blocks(
        blocks,
        doc_metadata={"basis": "consolidated"},
        embed_fn=fake_embed,
        similarity_threshold=0.5,
        max_narrative_chars=900,
        min_narrative_chars=100,
    )
    assert len(chunks) >= 2
    assert "cloud" in chunks[0].text.lower()
    assert "lease liabilities" in chunks[-1].text.lower()
