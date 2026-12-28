from __future__ import annotations

from collections.abc import Collection
from datetime import date

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.irepositories.iguest_usage_repository import IGuestUsageRepository
from app.infrastructure.models.guest_usage import GuestUsage


class GuestUsageRepository(IGuestUsageRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, day: date, who: str) -> int:
        reads = await self._session.scalar(
            insert(GuestUsage)
            .values(day=day, who=who, reads=1)
            .on_conflict_do_update(
                index_elements=[GuestUsage.day, GuestUsage.who],
                set_={"reads": GuestUsage.reads + 1},
            )
            .returning(GuestUsage.reads)
        )
        assert reads is not None
        return reads

    async def give_back(self, day: date, who: str) -> None:
        await self._session.execute(
            update(GuestUsage)
            .where(GuestUsage.day == day, GuestUsage.who == who, GuestUsage.reads > 0)
            .values(reads=GuestUsage.reads - 1)
        )

    async def counts(self, day: date, whos: Collection[str]) -> dict[str, int]:
        rows = await self._session.execute(
            select(GuestUsage.who, GuestUsage.reads).where(
                GuestUsage.day == day, GuestUsage.who.in_(whos)
            )
        )
        found = {who: reads for who, reads in rows}
        return {who: found.get(who, 0) for who in whos}

    async def forget_before(self, day: date) -> None:
        await self._session.execute(delete(GuestUsage).where(GuestUsage.day < day))
