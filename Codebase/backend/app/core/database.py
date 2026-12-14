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
        await conn.execute(text("ALTER TABLE documents ADD COLUMN IF NOT EXISTS progress_pct INTEGER NOT NULL DEFAULT 0"))
        await conn.execute(text("ALTER TABLE documents ADD COLUMN IF NOT EXISTS progress_message VARCHAR(255)"))
        await conn.execute(text("ALTER TABLE documents ADD COLUMN IF NOT EXISTS skipped_chunks JSONB NOT NULL DEFAULT '[]'::jsonb"))
        await conn.execute(text("ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE"))
        await conn.execute(text("ALTER TABLE claim_analyses ALTER COLUMN document_id DROP NOT NULL"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS ix_documents_file_hash ON documents (file_hash)"))
        await conn.execute(text("ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS content_hash VARCHAR(64)"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS ix_document_chunks_content_hash ON document_chunks (content_hash)"))
