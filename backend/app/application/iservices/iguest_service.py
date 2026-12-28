from __future__ import annotations

from abc import ABC, abstractmethod

from app.application.dtos.guest_dto import GuestDTO, GuestReadingDTO, GuestStatusDTO


class IGuestService(ABC):
    @abstractmethod
    async def status(self, guest: GuestDTO) -> GuestStatusDTO: ...

    @abstractmethod
    def sample_photo(self, number: int) -> bytes: ...

    @abstractmethod
    async def read_photo(self, guest: GuestDTO, data: bytes) -> GuestReadingDTO: ...

    @abstractmethod
    async def read_sample(self, guest: GuestDTO, number: int) -> GuestReadingDTO: ...
