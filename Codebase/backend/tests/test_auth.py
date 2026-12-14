from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.api.routes import get_active_workspace_id
from app.core.auth import (
    AuthUser,
    create_access_token,
    get_current_user,
    hash_password,
    verify_access_token,
    verify_password,
)
from app.core.config import settings


def test_password_hash_and_verify():
    pw_hash = hash_password("StrongPass123!")
    assert verify_password("StrongPass123!", pw_hash) is True
    assert verify_password("WrongPassword", pw_hash) is False


def test_create_and_verify_access_token():
    token = create_access_token(
        sub="user-123",
        email="analyst@firm.com",
        name="Analyst",
        picture="https://example.com/p.png",
    )
    user = verify_access_token(token)
    assert user.sub == "user-123"
    assert user.email == "analyst@firm.com"
    assert user.name == "Analyst"
    assert user.auth_enabled is True


@pytest.mark.asyncio
async def test_get_current_user_dev_fallback_when_auth_not_enforced(monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", None)
    monkeypatch.setattr(settings, "AUTH_REQUIRED", False)
    user = await get_current_user(authorization=None)
    assert user.sub == "local-dev-user"
    assert user.auth_enabled is False


@pytest.mark.asyncio
async def test_get_current_user_requires_bearer_when_auth_enforced(monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "AUTH_REQUIRED", True)
    with pytest.raises(HTTPException) as exc:
        await get_current_user(authorization=None)
    assert exc.value.status_code == 401


@pytest.mark.asyncio
async def test_workspace_isolation_blocks_other_users_workspace():
    class _FakeResult:
        def scalar_one_or_none(self):
            return None

    class _FakeDB:
        async def execute(self, _stmt):
            return _FakeResult()

    other_user = AuthUser(sub="user-b", email="b@example.com", auth_enabled=True)
    with pytest.raises(HTTPException) as exc:
        await get_active_workspace_id(
            x_workspace_id=str(uuid4()),
            current_user=other_user,
            db=_FakeDB(),  # type: ignore[arg-type]
        )
    assert exc.value.status_code == 404
