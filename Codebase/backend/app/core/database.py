from collections.abc import AsyncGenerator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings


class Base(DeclarativeBase):
    pass


engine = create_async_engine(settings.DATABASE_URL, echo=False, pool_pre_ping=True)
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session


async def init_db() -> None:
    """Ensure pgvector extension, tables, and hash/progress columns exist."""
    async with engine.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.create_all)
        await conn.execute(text("ALTER TABLE documents ADD COLUMN IF NOT EXISTS file_hash VARCHAR(64)"))
        await conn.execute(text("ALTER TABLE documents ADD COLUMN IF NOT EXISTS parser_version VARCHAR(32)"))
        await conn.execute(text("ALTER TABLE documents ADD COLUMN IF NOT EXISTS progress_pct INTEGER NOT NULL DEFAULT 0"))
        await conn.execute(text("ALTER TABLE documents ADD COLUMN IF NOT EXISTS progress_message VARCHAR(255)"))
        await conn.execute(text("ALTER TABLE documents ADD COLUMN IF NOT EXISTS skipped_chunks JSONB NOT NULL DEFAULT '[]'::jsonb"))
        await conn.execute(text("ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE"))
        await conn.execute(text("ALTER TABLE claim_analyses ALTER COLUMN document_id DROP NOT NULL"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS ix_documents_file_hash ON documents (file_hash)"))
        await conn.execute(text("ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS content_hash VARCHAR(64)"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS ix_document_chunks_content_hash ON document_chunks (content_hash)"))

        # Workspace user-ownership & isolation columns & indexes
        await conn.execute(
            text("ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS owner_id VARCHAR(128) NOT NULL DEFAULT 'local-dev-user'")
        )
        await conn.execute(text("CREATE INDEX IF NOT EXISTS ix_workspaces_owner_id ON workspaces (owner_id)"))

        for tbl in ("documents", "answers", "claim_analyses", "analyst_notes", "chat_sessions"):
            await conn.execute(
                text(
                    f"ALTER TABLE {tbl} ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE"
                )
            )
            await conn.execute(
                text(f"CREATE INDEX IF NOT EXISTS ix_{tbl}_workspace_id ON {tbl} (workspace_id)")
            )

        # Ensure a default workspace exists and backfill any pre-existing rows
        res = await conn.execute(text("SELECT id FROM workspaces ORDER BY is_default DESC, created_at ASC LIMIT 1"))
        default_ws_id = res.scalar_one_or_none()
        if default_ws_id is None:
            res = await conn.execute(
                text(
                    "INSERT INTO workspaces (id, name, is_default, created_at, updated_at) "
                    "VALUES (gen_random_uuid(), 'Default Workspace', TRUE, NOW(), NOW()) RETURNING id"
                )
            )
            default_ws_id = res.scalar_one()

        for tbl in ("documents", "answers", "claim_analyses", "analyst_notes", "chat_sessions"):
            await conn.execute(
                text(f"UPDATE {tbl} SET workspace_id = :ws_id WHERE workspace_id IS NULL"),
                {"ws_id": default_ws_id},
            )
