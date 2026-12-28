from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ImageDTO:
    data: bytes
    media_type: str


@dataclass(frozen=True)
class VisionReplyDTO:
    text: str
    model: str
    seconds: float
    finish: str | None = None
    prompt_tokens: int = 0
    total_tokens: int = 0  # includes the model's thinking
