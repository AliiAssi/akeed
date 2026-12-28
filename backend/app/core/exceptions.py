from __future__ import annotations

from datetime import datetime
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


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


class OpenQuestionsError(ConflictError):
    code = "open_questions"


class MissingValuesError(ConflictError):
    code = "missing_values"


class PossibleDuplicateError(ConflictError):
    code = "possible_duplicate"


class AuthError(AppError):
    status_code = 401
    code = "unauthorized"


class SignupNeededError(ConflictError):
    """Google knows this person and we do not yet: ask what they are, then send it again."""

    code = "signup_needed"


class GoogleUnavailableError(AppError):
    status_code = 503
    code = "google_unavailable"


class ForbiddenError(AppError):
    status_code = 403
    code = "forbidden"


class BadFileError(AppError):
    status_code = 422
    code = "bad_file"


class InvalidChangeError(AppError):
    status_code = 422
    code = "invalid_change"


class ReadingFailedError(AppError):
    """The AI service could not read the invoice. `reason` is kept on the invoice."""

    status_code = 502
    code = "reading_failed"

    def __init__(self, reason: str) -> None:
        super().__init__(f"The invoice could not be read ({reason})")
        self.reason = reason


class GuestLimitError(AppError):
    """No reads left today. `limit`: "browser", "ip" or "everybody" (all guests together)."""

    status_code = 429
    code = "guest_limit"

    def __init__(self, limit: str, *, resets_at: datetime) -> None:
        super().__init__(
            "No free reads are left today", details={"limit": limit, "resets_at": resets_at}
        )
        self.limit = limit


def error_response(status_code: int, code: str, message: str, details: Any = None, headers=None):
    body: dict[str, Any] = {"error": {"code": code, "message": message}}
    if details is not None:
        body["error"]["details"] = jsonable_encoder(details)
    return JSONResponse(body, status_code=status_code, headers=headers)
