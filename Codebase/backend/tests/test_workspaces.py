from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.api.routes import get_active_workspace_id
from app.core.auth import AuthUser
from app.schemas import WorkspaceCreateRequest, WorkspaceUpdateRequest


def test_workspace_schemas_validate_non_empty_name():
    req = WorkspaceCreateRequest(name="Reliance FY26")
    assert req.name == "Reliance FY26"

    upd = WorkspaceUpdateRequest(name="Updated Name")
    assert upd.name == "Updated Name"

    with pytest.raises(Exception):
        WorkspaceCreateRequest(name="")


@pytest.mark.asyncio
async def test_get_active_workspace_id_rejects_invalid_uuid():
    with pytest.raises(HTTPException) as exc:
        await get_active_workspace_id(x_workspace_id="not-a-uuid", db=None)  # type: ignore[arg-type]
    assert exc.value.status_code == 400


@pytest.mark.asyncio
async def test_get_active_workspace_id_returns_404_for_missing_workspace():
    class _FakeResult:
        def scalar_one_or_none(self):
            return None

    class _FakeDB:
        async def execute(self, _stmt):
            return _FakeResult()

    with pytest.raises(HTTPException) as exc:
        await get_active_workspace_id(
            x_workspace_id=str(uuid4()),
            current_user=AuthUser(sub="local-dev-user"),
            db=_FakeDB(),  # type: ignore[arg-type]
        )
    assert exc.value.status_code == 404
