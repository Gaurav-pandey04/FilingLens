import re
from dataclasses import dataclass

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.observability import get_opik_callbacks, track_ai
from app.models.entities import ChatMessage, ChatSession
from app.services.query_rewriter import deterministic_keywords

RECENT_MESSAGE_WINDOW = 6
DEFAULT_MAX_MEMORY_CHARS = 3600

_FOLLOWUP_RE = re.compile(
    r"\b(it|its|that|this|those|these|they|their|them|previous|earlier|above|compare|comparison|what about|how about|same|also)\b",
    re.I,
)


@dataclass
class ConversationMemoryContext:
    summary: str | None
    recent_turns: list[tuple[str, str]]
    formatted_memory: str


def is_turn_relevant(query: str, recent_turns: list[tuple[str, str]]) -> bool:
    """Determine if recent conversation turns are relevant to the current query."""
    if not recent_turns:
        return False
    if _FOLLOWUP_RE.search(query):
        return True
    q_kws = set(deterministic_keywords(query))
    if not q_kws:
        return True
    for _, content in recent_turns:
        t_kws = set(deterministic_keywords(content))
        if q_kws & t_kws:
            return True
    return False


def apply_sliding_window(
    summary: str | None,
    recent_turns: list[tuple[str, str]],
    *,
    max_chars: int = DEFAULT_MAX_MEMORY_CHARS,
) -> tuple[str | None, list[tuple[str, str]]]:
    """Ensure summary + recent_turns fit within max_chars using a sliding window."""
    kept_summary = summary.strip() if summary else None
    kept_turns = list(recent_turns)

    def _total_len(s: str | None, turns: list[tuple[str, str]]) -> int:
        s_len = len(s) if s else 0
        t_len = sum(len(role) + len(text) + 4 for role, text in turns)
        return s_len + t_len

    # Drop oldest direct turns first if over budget
    while kept_turns and _total_len(kept_summary, kept_turns) > max_chars:
        kept_turns.pop(0)

    # If summary alone still exceeds budget, keep the tail of the summary
    if kept_summary and _total_len(kept_summary, kept_turns) > max_chars:
        allowed = max(200, max_chars - _total_len(None, kept_turns))
        kept_summary = "..." + kept_summary[-allowed:]

    return kept_summary, kept_turns


def format_memory_block(
    summary: str | None,
    recent_turns: list[tuple[str, str]],
) -> str:
    if not summary and not recent_turns:
        return ""
    lines = ["<conversation_memory>"]
    if summary:
        lines.append(f"Earlier conversation summary: {summary}")
    if recent_turns:
        lines.append("Recent turns:")
        for role, text in recent_turns:
            lines.append(f"- {role.upper()}: {text[:600]}")
    lines.append("</conversation_memory>")
    return "\n".join(lines)


@track_ai(name="chat.summarize_history", tags=["memory", "summary"])
async def summarize_older_turns(
    existing_summary: str | None,
    older_turns: list[tuple[str, str]],
    *,
    llm: ChatOpenAI | None = None,
) -> str:
    """Summarize older conversation turns into a concise rolling memory."""
    if not older_turns:
        return existing_summary or ""

    transcript = "\n".join(f"{r.upper()}: {t[:500]}" for r, t in older_turns)
    try:
        model = llm or ChatOpenAI(
            model=settings.REWRITE_MODEL_NAME,
            openai_api_key=settings.REWRITE_API_KEY or "missing-key",
            openai_api_base=settings.REWRITE_BASE_URL,
            temperature=0.0,
            max_tokens=250,
            timeout=15,
        )
        prompt = (
            f"Existing summary:\n{existing_summary or 'None'}\n\n"
            f"New older turns to fold into summary:\n{transcript}"
        )
        msg = await model.ainvoke(
            [
                SystemMessage(
                    content=(
                        "Summarize this financial Q&A conversation into 3-5 concise bullet points "
                        "preserving companies, fiscal years, metrics, and figures discussed."
                    )
                ),
                HumanMessage(content=prompt),
            ],
            config={"callbacks": get_opik_callbacks(tags=["memory", "summary"])},
        )
        text = str(msg.content).strip()
        if text:
            return text
    except Exception:
        pass

    # Deterministic fallback summary if LLM call fails
    fallback = " | ".join(f"{r}: {t[:120]}" for r, t in older_turns[-4:])
    if existing_summary:
        return f"{existing_summary} | {fallback}"[-1500:]
    return fallback


async def build_chat_memory(
    db: AsyncSession,
    *,
    session: ChatSession,
    current_query: str,
    max_memory_chars: int = DEFAULT_MAX_MEMORY_CHARS,
) -> ConversationMemoryContext:
    """Load chat history, summarize turns older than the last 6 messages,
    check relevance, and apply sliding window to stay within context limits.
    """
    messages = list(
        (
            await db.execute(
                select(ChatMessage)
                .where(ChatMessage.chat_id == session.id)
                .order_by(ChatMessage.message_index.asc())
            )
        )
        .scalars()
        .all()
    )

    if not messages:
        return ConversationMemoryContext(summary=session.summary, recent_turns=[], formatted_memory="")

    # Summarize any turns older than the most recent 6 messages
    if len(messages) > RECENT_MESSAGE_WINDOW:
        cutoff = len(messages) - RECENT_MESSAGE_WINDOW
        if cutoff > session.summary_through_index:
            to_summarize = [
                (m.role, m.content)
                for m in messages[session.summary_through_index : cutoff]
            ]
            session.summary = await summarize_older_turns(session.summary, to_summarize)
            session.summary_through_index = cutoff
            await db.commit()

    recent_slice = messages[-RECENT_MESSAGE_WINDOW:]
    recent_turns = [(m.role, m.content) for m in recent_slice]

    # Include recent turns directly if relevant to the current query
    direct_turns = recent_turns if is_turn_relevant(current_query, recent_turns) else []
    bounded_summary, bounded_turns = apply_sliding_window(
        session.summary,
        direct_turns,
        max_chars=max_memory_chars,
    )
    formatted = format_memory_block(bounded_summary, bounded_turns)
    return ConversationMemoryContext(
        summary=bounded_summary,
        recent_turns=bounded_turns,
        formatted_memory=formatted,
    )
