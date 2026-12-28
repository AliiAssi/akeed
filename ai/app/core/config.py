from __future__ import annotations

import sys
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, env_file_encoding="utf-8", extra="ignore")

    ENVIRONMENT: Literal["development", "production"] = "development"
    INTERNAL_API_KEY: str = Field(min_length=16)

    # Who reads the invoices, as provider:model. When one cannot, the next one does. All but the
    # first are skipped while their key is empty. The providers are in services/llm/providers.py.
    VISION_MODELS: str = (
        "gemini:gemini-3.8-flash, gemini:gemini-3.5-flash-lite, groq:qwen/qwen3.8-27b"
    )
    VISION_TIMEOUT_SECONDS: float = Field(default=120.0, gt=0)
    # The longest for one model, with its retries. Less if the caller cannot wait for all of them.
    VISION_SECONDS_PER_MODEL: float = Field(default=140.0, gt=0)

    GEMINI_API_KEY: str = ""
    OPENAI_API_KEY: str = ""
    GROQ_API_KEY: str = ""
    OPENROUTER_API_KEY: str = ""

    MAX_UPLOAD_MB: int = Field(default=10, gt=0)

    # Problems from the logs are sent to a Discord channel. Empty: no alerts.
    ALERTS_DISCORD_WEBHOOK_URL: str = ""
    ALERTS_MIN_LEVEL: Literal["WARNING", "ERROR", "CRITICAL"] = "WARNING"
    ALERTS_COOLDOWN_SECONDS: float = Field(default=900.0, gt=0)


@lru_cache
def get_settings() -> Settings:
    return Settings()


def load_settings_or_exit() -> Settings:
    try:
        return get_settings()
    except ValidationError as exc:
        problems = [f"{err['loc'][0]}: {err['msg']}" for err in exc.errors()]
        sys.exit(
            "FATAL: missing/invalid environment variables:\n  "
            + "\n  ".join(problems)
            + f"\nSet them in {ENV_FILE} (see .env.example at the repo root)."
        )
