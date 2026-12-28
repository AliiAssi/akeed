from __future__ import annotations

import sys
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field, ValidationError, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_ASYNCPG_SSL_MODES = {"prefer", "allow", "require", "verify-ca", "verify-full"}

ENV_FILE = Path(__file__).resolve().parents[3] / ".env"


class DatabaseSettings(BaseSettings):
    """Everything a migration needs and nothing else, so migrations never ask for app secrets."""

    model_config = SettingsConfigDict(env_file=ENV_FILE, env_file_encoding="utf-8", extra="ignore")

    DATABASE_URL: str = Field(min_length=1)

    @property
    def sqlalchemy_database_url(self) -> str:
        url, _ = _normalize_database_url(self.DATABASE_URL)
        return url

    @property
    def database_connect_args(self) -> dict[str, Any]:
        _, connect_args = _normalize_database_url(self.DATABASE_URL)
        return connect_args


class Settings(DatabaseSettings):
    ENVIRONMENT: Literal["development", "production"] = "development"

    JWT_SECRET: str = Field(min_length=32)
    JWT_EXPIRES_MIN: int = 1440
    BCRYPT_ROUNDS: int = 12
    # The Web client ID from Google Cloud. It is public. Empty: Google sign-in is off.
    GOOGLE_CLIENT_ID: str = ""

    AI_SERVICE_URL: str = "http://127.0.0.1:8001"
    INTERNAL_API_KEY: str = Field(min_length=16)
    # For all its models together. It shares this time between them.
    AI_TIMEOUT_SECONDS: float = Field(default=300.0, gt=0)
    # A shop can upload a whole month at once. The others wait their turn.
    AI_READS_AT_ONCE: int = Field(default=3, gt=0)

    # Guests try the tool without an account. The free Gemini key reads about 10 invoices a day for
    # everybody, so the last number keeps some for the shops. 0: guests only see saved samples.
    GUEST_READS_PER_BROWSER: int = Field(default=5, gt=0)
    GUEST_READS_PER_IP: int = Field(default=15, gt=0)
    GUEST_READS_PER_DAY: int = Field(default=8, ge=0)
    # A guest waits for the answer on the page, and most hosts cut a request after 100 seconds.
    GUEST_TIMEOUT_SECONDS: float = Field(default=90.0, gt=0)

    # Photos go to this private Cloudflare R2 bucket. All four empty: to UPLOAD_DIR on our disk.
    R2_ACCOUNT_ID: str = ""
    R2_BUCKET: str = ""
    R2_ACCESS_KEY_ID: str = ""
    R2_SECRET_ACCESS_KEY: str = ""
    UPLOAD_DIR: Path = ENV_FILE.parent / "uploads"
    MAX_UPLOAD_MB: int = Field(default=10, gt=0)

    # Problems from the logs are sent to a Discord channel. Empty: no alerts.
    ALERTS_DISCORD_WEBHOOK_URL: str = ""
    ALERTS_MIN_LEVEL: Literal["WARNING", "ERROR", "CRITICAL"] = "WARNING"
    ALERTS_COOLDOWN_SECONDS: float = Field(default=900.0, gt=0)

    # A forgotten line must not quietly send the photos to a disk that a host may wipe
    @model_validator(mode="after")
    def _r2_is_complete(self) -> Settings:
        names = ("R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")
        missing = [name for name in names if not getattr(self, name)]
        if missing and len(missing) < len(names):
            raise ValueError(f"R2 also needs {', '.join(missing)}")
        return self


def _normalize_database_url(raw: str) -> tuple[str, dict[str, Any]]:
    parts = urlsplit(raw)
    scheme = parts.scheme
    if scheme in ("postgres", "postgresql"):
        scheme = "postgresql+asyncpg"

    pairs = parse_qsl(parts.query, keep_blank_values=True)
    kept = [(k, v) for k, v in pairs if k not in ("sslmode", "channel_binding")]
    sslmode = next((v for k, v in pairs if k == "sslmode"), None)

    connect_args: dict[str, Any] = {}
    if sslmode and sslmode != "disable":
        connect_args["ssl"] = sslmode if sslmode in _ASYNCPG_SSL_MODES else "require"

    url = urlunsplit((scheme, parts.netloc, parts.path, urlencode(kept), parts.fragment))
    return url, connect_args


@lru_cache
def get_settings() -> Settings:
    return Settings()


def load_settings_or_exit() -> Settings:
    try:
        return get_settings()
    except ValidationError as exc:
        problems = [
            f"{err['loc'][0]}: {err['msg']}" if err["loc"] else err["msg"] for err in exc.errors()
        ]
        sys.exit(
            "FATAL: missing/invalid environment variables:\n  "
            + "\n  ".join(problems)
            + f"\nSet them in {ENV_FILE} (see .env.example at the repo root)."
        )


def get_migration_settings() -> DatabaseSettings:
    """Settings for Alembic. Fails on a missing DATABASE_URL and on nothing else."""
    try:
        return DatabaseSettings()
    except ValidationError:
        sys.exit(
            "FATAL: DATABASE_URL is required to run migrations.\n"
            f"Set it in the environment or in {ENV_FILE}."
        )
