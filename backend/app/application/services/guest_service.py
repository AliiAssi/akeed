from __future__ import annotations

import asyncio
import hashlib
import hmac
import logging
from datetime import UTC, date, datetime, time, timedelta

from app.application.dtos.guest_dto import GuestDTO, GuestReadingDTO, GuestStatusDTO
from app.application.dtos.invoice_dto import ReadingDTO
from app.application.iservices.iai_gateway import IAIGateway
from app.application.iservices.iguest_service import IGuestService
from app.application.services.guest.samples import NUMBERS, sample_photo, saved_reading
from app.application.services.invoices.files import file_type
from app.core.config import Settings
from app.core.container import ScopeFactory
from app.core.exceptions import BadFileError, GuestLimitError, ReadingFailedError
from app.infrastructure.irepositories.iguest_usage_repository import IGuestUsageRepository

logger = logging.getLogger(__name__)

# Google gives a free key its new reads at midnight in California: 07:00 or 08:00 UTC. A guest day
# starts at the later of the two, so that it never starts before the key can read again.
DAY_STARTS = timedelta(hours=8)


class GuestService(IGuestService):
    """Trying the tool without an account. The photo and the values are never stored.

    Three limits a day: per browser, per IP address (a browser can forget its token), and one for
    all guests together, because everybody shares the same key.
    """

    def __init__(self, gateway: IAIGateway, scopes: ScopeFactory, settings: Settings) -> None:
        self._gateway = gateway
        self._scopes = scopes
        self._secret = settings.JWT_SECRET.encode()
        self._seconds = settings.GUEST_TIMEOUT_SECONDS
        # Always counted in this order, so two guests can never wait for each other.
        self._limits = {
            "browser": settings.GUEST_READS_PER_BROWSER,
            "ip": settings.GUEST_READS_PER_IP,
            "everybody": settings.GUEST_READS_PER_DAY,
        }

    async def status(self, guest: GuestDTO) -> GuestStatusDTO:
        day = _today()
        who = self._who(guest, day)
        async with self._scopes.open() as scope:
            counts = await scope.resolve(IGuestUsageRepository).counts(day, who.values())
        left = {limit: max(0, self._limits[limit] - counts[key]) for limit, key in who.items()}
        return GuestStatusDTO(
            samples=list(NUMBERS),
            reads_left=min(left["browser"], left["ip"]),
            reads_per_day=self._limits["browser"],
            samples_only=left["everybody"] == 0,
            resets_at=_starts(day + timedelta(days=1)),
        )

    def sample_photo(self, number: int) -> bytes:
        return sample_photo(number)

    async def read_photo(self, guest: GuestDTO, data: bytes) -> GuestReadingDTO:
        file_type(data)  # refuses what is no photo before it costs a read
        try:
            return await self._answer(guest, await self._read(guest, data), saved=False)
        except ReadingFailedError as exc:
            if exc.reason == "bad_file":
                raise BadFileError(
                    "This file could not be opened. Please send one photo, or a PDF with one page"
                ) from exc
            if exc.reason == "daily_limit":
                raise _limit_reached("everybody") from exc
            raise

    async def read_sample(self, guest: GuestDTO, number: int) -> GuestReadingDTO:
        photo = sample_photo(number)
        try:
            reading, saved = await self._read(guest, photo), False
        except GuestLimitError as exc:
            if exc.limit != "everybody":
                raise
            reading, saved = saved_reading(number), True
        except ReadingFailedError:
            reading, saved = saved_reading(number), True
        return await self._answer(guest, reading, saved=saved)

    async def _answer(
        self, guest: GuestDTO, reading: ReadingDTO, *, saved: bool
    ) -> GuestReadingDTO:
        left = (await self.status(guest)).reads_left
        return GuestReadingDTO(
            values=reading.values, flags=reading.flags, saved=saved, reads_left=left
        )

    # Counted before reading, so that many clicks at the same moment cannot pass the limit.
    async def _read(self, guest: GuestDTO, data: bytes) -> ReadingDTO:
        day = _today()
        who = self._who(guest, day)
        await self._take(day, who)
        try:
            async with asyncio.timeout(self._seconds):
                return await self._gateway.read_invoice(data, self._seconds)
        except TimeoutError as exc:
            await self._failed(day, who, "timeout")
            raise ReadingFailedError("timeout") from exc
        except ReadingFailedError as exc:
            await self._failed(day, who, exc.reason)
            raise

    async def _take(self, day: date, who: dict[str, str]) -> None:
        async with self._scopes.open() as scope:
            usage = scope.resolve(IGuestUsageRepository)
            for limit, key in who.items():
                reads = await usage.add(day, key)
                if reads > self._limits[limit]:
                    raise _limit_reached(limit)  # and nothing is counted: the scope rolls back
            if reads == 1:
                await usage.forget_before(day)
        if reads == self._limits["everybody"]:
            logger.warning("guests used all their %d reads of today", reads)

    # A failed read is not the guest's fault, so their browser gets it back. The IP address does
    # not, or a broken file could be sent forever. The total only does if no model was asked.
    async def _failed(self, day: date, who: dict[str, str], reason: str) -> None:
        level = logging.INFO if reason == "bad_file" else logging.WARNING
        logger.log(level, "a guest's invoice could not be read: %s", reason)
        async with self._scopes.open() as scope:
            usage = scope.resolve(IGuestUsageRepository)
            await usage.give_back(day, who["browser"])
            if reason == "bad_file":
                await usage.give_back(day, who["everybody"])

    # The day is part of the hash, so nobody can be followed from one day to the next.
    def _who(self, guest: GuestDTO, day: date) -> dict[str, str]:
        def hashed(limit: str, value: str) -> str:
            text = f"guest:{day}:{limit}:{value}".encode()
            return hmac.new(self._secret, text, hashlib.sha256).hexdigest()

        return {
            "browser": hashed("browser", guest.browser),
            "ip": hashed("ip", guest.ip),
            "everybody": "everybody",
        }


def _now() -> datetime:
    return datetime.now(UTC)


def _today() -> date:
    return (_now() - DAY_STARTS).date()


def _starts(day: date) -> datetime:
    return datetime.combine(day, time(), UTC) + DAY_STARTS


def _limit_reached(limit: str) -> GuestLimitError:
    return GuestLimitError(limit, resets_at=_starts(_today() + timedelta(days=1)))
