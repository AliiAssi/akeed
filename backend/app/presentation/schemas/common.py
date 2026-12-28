from __future__ import annotations

from datetime import date, datetime
from typing import Annotated

from email_validator import EmailNotValidError, validate_email
from pydantic import AfterValidator, BaseModel, BeforeValidator


# Like EmailStr, but accepts reserved domains (.test etc.) so demo accounts can log in.
def _validate_email(value: str) -> str:
    try:
        result = validate_email(value, check_deliverability=False, test_environment=True)
    except EmailNotValidError as exc:
        raise ValueError(str(exc)) from exc
    return result.normalized


def _month(value: object) -> date:
    try:
        return datetime.strptime(str(value), "%Y-%m").date()
    except ValueError as exc:
        raise ValueError("a month looks like 2027-01") from exc


Email = Annotated[str, AfterValidator(_validate_email)]
Month = Annotated[date, BeforeValidator(_month)]


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int
