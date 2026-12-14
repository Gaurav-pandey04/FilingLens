from pathlib import Path
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "FilingLens"
    APP_ENV: str = "development"
    PROMPT_VERSION: str = "v1.0.0"

    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/filinglens"

    # NVIDIA NIM OpenAI-compatible LLM & Embedding configuration
    LLM_BASE_URL: str = "https://integrate.api.nvidia.com/v1"
    LLM_MODEL_NAME: str = "meta/llama-3.3-70b-instruct"
    LLM_API_KEY: str = ""

    EMBEDDING_BASE_URL: str | None = None
    EMBEDDING_MODEL_NAME: str = "nvidia/nemotron-3.5-embed-1b"
    EMBEDDING_API_KEY: str | None = None
    EMBEDDING_DIM: int = 2048

    # Dedicated Intent Classifier, Query Rewriter & Reranker models (default to LLM_BASE_URL / LLM_API_KEY)
    INTENT_BASE_URL: str | None = None
    INTENT_MODEL_NAME: str = "nvidia/llama-3.1-nemotron-safety-guard-8b-v3"
    INTENT_API_KEY: str | None = None

    REWRITE_BASE_URL: str | None = None
    REWRITE_MODEL_NAME: str = "thinkingmachines/inkling-2-mini"
    REWRITE_API_KEY: str | None = None

    RERANK_BASE_URL: str | None = None
    RERANK_MODEL_NAME: str = "thinkingmachines/inkling-2-mini"
    RERANK_API_KEY: str | None = None

    UPLOAD_DIR: Path = Path("./uploads")
    MAX_UPLOAD_MB: int = 50
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Opik Observability & Tracing
    OPIK_ENABLED: bool = True
    OPIK_API_KEY: str | None = None
    OPIK_WORKSPACE: str | None = None
    OPIK_PROJECT_NAME: str = "FilingLens"
    OPIK_URL_OVERRIDE: str | None = None

    # Authentication (Google Identity Services + Email/Password JWT)
    GOOGLE_CLIENT_ID: str | None = None
    AUTH_JWT_SECRET: str = "filinglens-dev-jwt-secret-change-in-prod"
    AUTH_TOKEN_EXPIRE_HOURS: int = 72
    AUTH_REQUIRED: bool = False

    @model_validator(mode="after")
    def _resolve_embedding_defaults(self) -> "Settings":
        if not self.EMBEDDING_BASE_URL:
            self.EMBEDDING_BASE_URL = self.LLM_BASE_URL
        if not self.EMBEDDING_API_KEY:
            self.EMBEDDING_API_KEY = self.LLM_API_KEY
        if not self.INTENT_BASE_URL:
            self.INTENT_BASE_URL = self.LLM_BASE_URL
        if not self.INTENT_API_KEY:
            self.INTENT_API_KEY = self.LLM_API_KEY
        if not self.REWRITE_BASE_URL:
            self.REWRITE_BASE_URL = self.LLM_BASE_URL
        if not self.REWRITE_API_KEY:
            self.REWRITE_API_KEY = self.LLM_API_KEY
        if not self.RERANK_BASE_URL:
            self.RERANK_BASE_URL = self.LLM_BASE_URL
        if not self.RERANK_API_KEY:
            self.RERANK_API_KEY = self.LLM_API_KEY
        return self


settings = Settings()
