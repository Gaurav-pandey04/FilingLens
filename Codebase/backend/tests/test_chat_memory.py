from types import SimpleNamespace
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas import ChatSessionCreateRequest
from app.services.chat_memory import (
    RECENT_MESSAGE_WINDOW,
    apply_sliding_window,
    format_memory_block,
    is_turn_relevant,
    summarize_older_turns,
)


def test_chat_session_requires_at_least_one_document():
    with pytest.raises(ValidationError):
        ChatSessionCreateRequest(document_ids=[])

    valid = ChatSessionCreateRequest(document_ids=[uuid4()])
    assert len(valid.document_ids) == 1


def test_recent_window_and_relevance_detection():
    assert RECENT_MESSAGE_WINDOW == 6
    turns = [
        ("user", "What is Reliance revenue for FY26?"),
        ("assistant", "Revenue from operations was INR 5,24,105 crore."),
    ]
    assert is_turn_relevant("What about 2025?", turns) is True
    assert is_turn_relevant("Compare revenue with last year", turns) is True
    assert is_turn_relevant("List board of directors", turns) is False


def test_sliding_window_drops_oldest_turns_within_budget():
    turns = [(f"user" if i % 2 == 0 else "assistant", f"Turn {i}: " + ("x" * 100)) for i in range(6)]
    summary = "Earlier summary of revenue and EBITDA."
    kept_summary, kept_turns = apply_sliding_window(summary, turns, max_chars=300)
    assert kept_summary == summary
    assert len(kept_turns) < 6
    assert kept_turns[-1][1].startswith("Turn 5:")
    block = format_memory_block(kept_summary, kept_turns)
    assert "<conversation_memory>" in block


@pytest.mark.asyncio
async def test_summarize_older_turns_with_llm():
    class _FakeSumLLM:
        async def ainvoke(self, _messages, **_kwargs):
            return SimpleNamespace(content="- Discussed Reliance FY26 revenue of 5,24,105 crore.")

    out = await summarize_older_turns(
        None,
        [("user", "What is revenue?"), ("assistant", "5,24,105 crore.")],
        llm=_FakeSumLLM(),
    )
    assert "5,24,105" in out
