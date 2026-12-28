from __future__ import annotations

from datetime import date

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database.base import Base


class GuestUsage(Base):
    """How many reads guests took in one day. `who` is a keyed hash, never an IP address."""

    __tablename__ = "guest_usage"

    day: Mapped[date] = mapped_column(primary_key=True)
    who: Mapped[str] = mapped_column(String(64), primary_key=True)
    reads: Mapped[int]
