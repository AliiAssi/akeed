from __future__ import annotations

from typing import Any

from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse


class AppError(Exception):
    status_code: int = 400
    code: str = "app_error"

    def __init__(self, message: str, *, details: Any = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details


class AuthError(AppError):
    status_code = 401
    code = "unauthorized"


class BadFileError(AppError):
    status_code = 422
    code = "bad_file"


class UnusableReplyError(AppError):
    status_code = 502
    code = "unusable_reply"


class VisionUnavailableError(AppError):
    status_code = 503
    code = "vision_unavailable"

    def __init__(self, message: str, *, retryable: bool = False, retry_after: float = 0.0) -> None:
        super().__init__(message)
        self.retryable = retryable
        self.retry_after = retry_after


class DailyLimitError(VisionUnavailableError):
    code = "daily_limit"


def error_response(status_code: int, code: str, message: str, details: Any = None, headers=None):
    body: dict[str, Any] = {"error": {"code": code, "message": message}}
    if details is not None:
        body["error"]["details"] = jsonable_encoder(details)
    return JSONResponse(body, status_code=status_code, headers=headers)
