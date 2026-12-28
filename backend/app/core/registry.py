from __future__ import annotations

from app.application.iservices.iai_gateway import IAIGateway
from app.application.iservices.iauth_service import IAuthService
from app.application.iservices.iexport_service import IExportService
from app.application.iservices.igoogle_verifier import IGoogleVerifier
from app.application.iservices.iguest_service import IGuestService
from app.application.iservices.iinvoice_reader import IInvoiceReader
from app.application.iservices.iinvoice_service import IInvoiceService
from app.application.iservices.ishop_service import IShopService
from app.application.services.ai_gateway import AIGateway
from app.application.services.auth_service import AuthService
from app.application.services.export_service import ExportService
from app.application.services.google_verifier import GoogleVerifier
from app.application.services.guest_service import GuestService
from app.application.services.invoice_reader import InvoiceReader
from app.application.services.invoice_service import InvoiceService
from app.application.services.shop_service import ShopService
from app.core.config import Settings
from app.core.container import Container, ScopeFactory
from app.infrastructure.database.session import create_engine_and_sessionmaker
from app.infrastructure.irepositories.iguest_usage_repository import IGuestUsageRepository
from app.infrastructure.irepositories.iinvoice_repository import IInvoiceRepository
from app.infrastructure.irepositories.ishop_repository import IShopRepository
from app.infrastructure.irepositories.iuser_repository import IUserRepository
from app.infrastructure.repositories.guest_usage_repository import GuestUsageRepository
from app.infrastructure.repositories.invoice_repository import InvoiceRepository
from app.infrastructure.repositories.shop_repository import ShopRepository
from app.infrastructure.repositories.user_repository import UserRepository
from app.infrastructure.storage.ifile_storage import IFileStorage
from app.infrastructure.storage.local_file_storage import LocalFileStorage
from app.infrastructure.storage.r2_file_storage import R2FileStorage


def configure(container: Container, settings: Settings) -> None:
    engine, session_factory = create_engine_and_sessionmaker(settings)
    container.engine = engine
    container.session_factory = session_factory

    container.bind_instance(Settings, settings)
    container.bind_instance(ScopeFactory, ScopeFactory(container))

    container.bind(IUserRepository, UserRepository)
    container.bind(IShopRepository, ShopRepository)
    container.bind(IInvoiceRepository, InvoiceRepository)
    container.bind(IGuestUsageRepository, GuestUsageRepository)
    storage = R2FileStorage if settings.R2_BUCKET else LocalFileStorage
    container.bind(IFileStorage, storage, singleton=True)

    container.bind(IGoogleVerifier, GoogleVerifier, singleton=True)
    container.bind(IAuthService, AuthService)
    container.bind(IShopService, ShopService)
    container.bind(IInvoiceService, InvoiceService)
    container.bind(IExportService, ExportService)
    container.bind(IAIGateway, AIGateway, singleton=True)
    # Not singletons, so tests can swap the gateway. They hold no database session.
    container.bind(IInvoiceReader, InvoiceReader)
    container.bind(IGuestService, GuestService)
