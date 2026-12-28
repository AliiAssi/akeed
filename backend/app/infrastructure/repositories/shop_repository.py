from __future__ import annotations

from datetime import date

from sqlalchemy import and_, delete, exists, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.dtos.invoice_dto import InvoiceStatus
from app.application.dtos.shop_dto import ShopDTO, ShopMonthDTO
from app.application.dtos.user_dto import UserDTO
from app.infrastructure.irepositories.ishop_repository import IShopRepository
from app.infrastructure.models.invoice import Invoice
from app.infrastructure.models.shop import Shop, ShopAccountant
from app.infrastructure.models.user import User
from app.infrastructure.repositories.invoice_repository import in_month
from app.infrastructure.repositories.user_repository import user_to_dto


def _open_to(user_id: int):
    is_accountant = exists().where(
        ShopAccountant.shop_id == Shop.id, ShopAccountant.user_id == user_id
    )
    return or_(Shop.owner_id == user_id, is_accountant)


class ShopRepository(IShopRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, owner_id: int, name: str) -> ShopDTO:
        shop = Shop(owner_id=owner_id, name=name)
        self._session.add(shop)
        await self._session.flush()
        return ShopDTO(id=shop.id, name=shop.name, owner_id=shop.owner_id)

    async def get_for_user(self, shop_id: int, user_id: int) -> ShopDTO | None:
        shop = await self._session.scalar(select(Shop).where(Shop.id == shop_id, _open_to(user_id)))
        return ShopDTO(id=shop.id, name=shop.name, owner_id=shop.owner_id) if shop else None

    async def lock(self, shop_id: int) -> None:
        # key_share: uploads to the shop do not have to wait
        await self._session.execute(
            select(Shop.id).where(Shop.id == shop_id).with_for_update(key_share=True)
        )

    async def list_for_user(self, user_id: int, month: date) -> list[ShopMonthDTO]:
        approved = func.count(Invoice.id).filter(Invoice.status == InvoiceStatus.APPROVED)
        rows = await self._session.execute(
            select(Shop.id, Shop.name, func.count(Invoice.id), approved)
            .outerjoin(Invoice, and_(Invoice.shop_id == Shop.id, in_month(month)))
            .where(_open_to(user_id))
            .group_by(Shop.id)
            .order_by(Shop.name, Shop.id)
        )
        return [ShopMonthDTO(id=i, name=n, received=r, approved=a) for i, n, r, a in rows]

    async def list_accountants(self, shop_id: int) -> list[UserDTO]:
        users = await self._session.scalars(
            select(User)
            .join(ShopAccountant, ShopAccountant.user_id == User.id)
            .where(ShopAccountant.shop_id == shop_id)
            .order_by(User.name)
        )
        return [user_to_dto(user) for user in users]

    async def add_accountant(self, shop_id: int, user_id: int) -> None:
        await self._session.execute(
            insert(ShopAccountant).values(shop_id=shop_id, user_id=user_id).on_conflict_do_nothing()
        )

    async def remove_accountant(self, shop_id: int, user_id: int) -> bool:
        result = await self._session.execute(
            delete(ShopAccountant).where(
                ShopAccountant.shop_id == shop_id, ShopAccountant.user_id == user_id
            )
        )
        return result.rowcount > 0

    async def remove_all_accountants(self, owner_id: int) -> None:
        owned = select(Shop.id).where(Shop.owner_id == owner_id)
        await self._session.execute(delete(ShopAccountant).where(ShopAccountant.shop_id.in_(owned)))
