from __future__ import annotations

import base64
import re
import time

import httpx

from app.application.dtos.vision_dto import ImageDTO, VisionReplyDTO
from app.application.iservices.llm.ivision_client import IVisionClient
from app.core.exceptions import DailyLimitError, VisionUnavailableError

_PER_DAY = re.compile(r"per.?day|daily|RPD|TPD", re.IGNORECASE)
_RETRY_IN = re.compile(r"(?:retry|try again) in ([\d.]+)s", re.IGNORECASE)
_RETRYABLE = {408, 429, 500, 502, 503, 504}


# Gemini, OpenAI, Groq and OpenRouter all accept this same request, so one client serves them all.
class OpenAICompatibleClient(IVisionClient):
    def __init__(
        self,
        provider: str,
        url: str,
        api_key: str,
        model: str,
        timeout_seconds: float,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.name = f"{provider}:{model}"
        self._url = url
        self._key = api_key
        self._model = model
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(timeout_seconds))

    async def ask(self, prompt: str, image: ImageDTO) -> VisionReplyDTO:
        picture = f"data:{image.media_type};base64,{base64.b64encode(image.data).decode()}"
        content = [
            {"type": "text", "text": prompt},
            {"type": "image_url", "image_url": {"url": picture}},
        ]
        started = time.perf_counter()
        try:
            response = await self._client.post(
                self._url,
                headers={"Authorization": f"Bearer {self._key}"},
                json={
                    "model": self._model,
                    "response_format": {"type": "json_object"},
                    "messages": [{"role": "user", "content": content}],
                },
            )
        except httpx.RequestError as exc:
            raise VisionUnavailableError(
                f"model unreachable ({type(exc).__name__})", retryable=True
            ) from exc
        if response.is_error:
            raise self._error(response)

        try:
            data = response.json()
            choice = (data.get("choices") or [{}])[0]
            text = (choice.get("message") or {}).get("content") or ""
        except (ValueError, AttributeError) as exc:
            raise VisionUnavailableError("malformed reply from the model", retryable=True) from exc
        if not text.strip():
            raise VisionUnavailableError("empty reply from the model", retryable=True)

        usage = data.get("usage") or {}
        return VisionReplyDTO(
            text=text,
            model=data.get("model") or self._model,
            seconds=round(time.perf_counter() - started, 2),
            finish=choice.get("finish_reason"),
            prompt_tokens=usage.get("prompt_tokens") or 0,
            total_tokens=usage.get("total_tokens") or 0,
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    def _error(self, response: httpx.Response) -> VisionUnavailableError:
        status = response.status_code
        body = " ".join(response.text.replace(self._key, "***").split())
        message = f"model error {status}: {body[:700]}"
        if status == 429 and _PER_DAY.search(body):
            return DailyLimitError(message)
        hint = _RETRY_IN.search(body)
        wait = max(float(hint.group(1)) if hint else 0.0, _retry_after(response))
        return VisionUnavailableError(message, retryable=status in _RETRYABLE, retry_after=wait)


def _retry_after(response: httpx.Response) -> float:
    try:
        return float(response.headers.get("Retry-After") or 0)
    except ValueError:  # a date instead of a number of seconds
        return 0.0
