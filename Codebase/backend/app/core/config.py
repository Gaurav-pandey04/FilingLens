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
    EMBEDDING_MODEL_NAME: str = "nvidia/nv-embedqa-e5-v5"
    EMBEDDING_API_KEY: str | None = None
    EMBEDDING_DIM: int = 1024

    UPLOAD_DIR: Path = Path("./uploads")
    MAX_UPLOAD_MB: int = 50
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    @model_validator(mode="after")
    def _resolve_embedding_defaults(self) -> "Settings":
        if not self.EMBEDDING_BASE_URL:
            self.EMBEDDING_BASE_URL = self.LLM_BASE_URL
        if not self.EMBEDDING_API_KEY:
            self.EMBEDDING_API_KEY = self.LLM_API_KEY
        return self


settings = Settings()
