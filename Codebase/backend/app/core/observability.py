import functools
import os
from typing import Any, Callable

from app.core.config import settings

_OPIK_READY = False


def is_opik_active() -> bool:
    return bool(settings.OPIK_ENABLED and _OPIK_READY)


def configure_opik() -> bool:
    """Initialize Opik SDK if credentials or local URL override are configured."""
    global _OPIK_READY
    if not settings.OPIK_ENABLED:
        _OPIK_READY = False
        return False

    api_key = settings.OPIK_API_KEY or os.environ.get("OPIK_API_KEY")
    url_override = settings.OPIK_URL_OVERRIDE or os.environ.get("OPIK_URL_OVERRIDE")
    if not api_key and not url_override:
        _OPIK_READY = False
        return False

    try:
        import opik

        kwargs: dict[str, Any] = {}
        if api_key:
            kwargs["api_key"] = api_key
        if settings.OPIK_WORKSPACE:
            kwargs["workspace"] = settings.OPIK_WORKSPACE
        if url_override:
            kwargs["url_override"] = url_override
        kwargs["automatic_approvals"] = True
        opik.configure(**kwargs)
        _OPIK_READY = True
        return True
    except Exception as exc:
        print(f"[Opik] Configuration skipped: {exc}")
        _OPIK_READY = False
        return False


def get_opik_callbacks(
    *,
    tags: list[str] | None = None,
    metadata: dict[str, Any] | None = None,
) -> list[Any]:
    """Return LangChain/LangGraph OpikTracer callbacks when Opik is active."""
    if not is_opik_active():
        return []
    try:
        from opik.integrations.langchain import OpikTracer

        tracer = OpikTracer(
            project_name=settings.OPIK_PROJECT_NAME,
            tags=tags or [],
            metadata=metadata or {},
        )
        return [tracer]
    except Exception:
        return []


def track_ai(name: str, tags: list[str] | None = None) -> Callable:
    """Decorator that tracks a function with Opik when active, or acts as a no-op."""

    def decorator(func: Callable) -> Callable:
        try:
            import opik

            tracked_fn = opik.track(
                name=name,
                project_name=settings.OPIK_PROJECT_NAME,
                tags=tags or [],
            )(func)
        except Exception:
            tracked_fn = func

        @functools.wraps(func)
        async def async_wrapper(*args: Any, **kwargs: Any) -> Any:
            if not is_opik_active():
                return await func(*args, **kwargs)
            return await tracked_fn(*args, **kwargs)

        return async_wrapper

    return decorator
