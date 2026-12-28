from __future__ import annotations

from app.application.iservices.llm.ivision_client import IVisionClient
from app.application.services.llm.openai_compatible_client import OpenAICompatibleClient
from app.core.config import Settings

# provider -> (address, name of its key in .env)
PROVIDERS: dict[str, tuple[str, str]] = {
    "gemini": (
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        "GEMINI_API_KEY",
    ),
    "openai": ("https://api.openai.com/v1/chat/completions", "OPENAI_API_KEY"),
    "groq": ("https://api.groq.com/openai/v1/chat/completions", "GROQ_API_KEY"),
    "openrouter": ("https://openrouter.ai/api/v1/chat/completions", "OPENROUTER_API_KEY"),
}


def build_vision_client(settings: Settings, provider: str, model: str) -> IVisionClient:
    if provider not in PROVIDERS:
        known = ", ".join(sorted(PROVIDERS))
        raise ValueError(f"Unknown model provider {provider!r}. Known: {known}.")
    if not model:
        raise ValueError(f"VISION_MODELS names no model for {provider!r}.")
    url, key_name = PROVIDERS[provider]
    key = getattr(settings, key_name)
    if not key:
        raise ValueError(f"The model provider is {provider!r}, so {key_name} must be set in .env.")
    return OpenAICompatibleClient(provider, url, key, model, settings.VISION_TIMEOUT_SECONDS)
