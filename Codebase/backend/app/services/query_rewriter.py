import json
import re
from dataclasses import dataclass

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI

from app.core.config import settings
from app.core.observability import get_opik_callbacks, track_ai

_STOPWORDS = {
    "what", "is", "are", "was", "were", "the", "a", "an", "of", "in", "on", "for",
    "to", "from", "and", "or", "by", "with", "about", "how", "much", "many", "tell",
    "me", "show", "give", "company", "document", "report", "filing", "did", "does",
}


@dataclass
class RewrittenQuery:
    original: str
    semantic_query: str
    keywords: list[str]


def deterministic_keywords(query: str) -> list[str]:
    tokens = re.findall(r"[a-zA-Z0-9%.]+", query.lower())
    kws = [t for t in tokens if len(t) >= 2 and t not in _STOPWORDS]
    # Deduplicate preserving order
    seen: set[str] = set()
    out: list[str] = []
    for k in kws:
        if k not in seen:
            seen.add(k)
            out.append(k)
    return out[:10] or tokens[:5]


@track_ai(name="rag.rewrite_query", tags=["query_rewriter"])
async def rewrite_query(
    query: str,
    *,
    llm: ChatOpenAI | None = None,
) -> RewrittenQuery:
    """Rewrite a user question into an expanded semantic query and concise FTS keywords."""
    fallback_kws = deterministic_keywords(query)
    try:
        model = llm or ChatOpenAI(
            model=settings.REWRITE_MODEL_NAME,
            openai_api_key=settings.REWRITE_API_KEY or "missing-key",
            openai_api_base=settings.REWRITE_BASE_URL,
            temperature=0.0,
            max_tokens=200,
            timeout=12,
        )
        sys_msg = (
            "Rewrite the financial question for hybrid search (vector + keyword). "
            "Expand financial synonyms (e.g. revenue -> revenue from operations, total income, turnover; "
            "profit -> net profit, profit after tax, PAT). "
            'Return valid JSON: {"semantic_query": "...", "keywords": ["kw1", "kw2", ...]}. '
            "Keep keywords to 3-8 short terms."
        )
        msg = await model.ainvoke(
            [SystemMessage(content=sys_msg), HumanMessage(content=query)],
            config={"callbacks": get_opik_callbacks(tags=["query_rewriter"])},
        )
        raw = str(msg.content).strip()
        if raw.startswith("```"):
            raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.DOTALL).strip()
        data = json.loads(raw)
        sem = str(data.get("semantic_query") or query).strip()
        kws = [str(k).strip().lower() for k in data.get("keywords", []) if str(k).strip()]
        if not kws:
            kws = fallback_kws
        return RewrittenQuery(original=query, semantic_query=sem, keywords=kws[:10])
    except Exception:
        return RewrittenQuery(original=query, semantic_query=query, keywords=fallback_kws)
