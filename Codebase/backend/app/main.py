import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.api.routes import router
from app.core.config import settings
from app.core.database import AsyncSessionLocal, init_db
from app.core.observability import configure_opik
from app.models.entities import Document
from app.services.ingestion import run_document_ingestion


@asynccontextmanager
async def lifespan(_: FastAPI):
    configure_opik()
    await init_db()
    # Resume any documents whose background ingestion was interrupted by a server restart
    async with AsyncSessionLocal() as db:
        stuck_docs = (
            await db.execute(
                select(Document).where(
                    Document.status.in_(["queued", "parsing", "chunking", "embedding"])
                )
            )
        ).scalars().all()
        for doc in stuck_docs:
            if Path(doc.file_path).exists():
                asyncio.create_task(run_document_ingestion(doc.id))
            else:
                doc.status = "failed"
                doc.error_message = "Uploaded file missing after server restart."
        await db.commit()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    lifespan=lifespan,
)

origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
