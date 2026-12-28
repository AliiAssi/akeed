from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from sqlalchemy import text

from app.application.iservices.iai_gateway import IAIGateway
from app.application.iservices.iinvoice_reader import IInvoiceReader
from app.core.alerts import install_alerts
from app.core.config import load_settings_or_exit
from app.core.container import container
from app.core.logging import RequestContextMiddleware, setup_logging
from app.core.registry import configure
from app.presentation.controllers.api import (
    auth_controller,
    guest_controller,
    invoice_controller,
    shop_controller,
)
from app.presentation.error_handlers import register_exception_handlers

logger = logging.getLogger(__name__)


# A pure JSON API. The browser will only talk to the frontend, which calls this service from its
# own server, so there is no CORS here.
def create_app() -> FastAPI:
    settings = load_settings_or_exit()
    setup_logging(settings.ENVIRONMENT)
    alerts = install_alerts(settings, "akeed backend")
    configure(container, settings)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        interrupted = await container.resolve(IInvoiceReader).fail_interrupted()
        if interrupted:
            logger.warning("%d invoices were being read when the service stopped", interrupted)
        yield
        gateway = container.peek(IAIGateway)
        if gateway is not None:
            await gateway.aclose()
        if container.engine is not None:
            await container.engine.dispose()
        if alerts is not None:
            alerts.close()

    app = FastAPI(title="Akeed", version="0.1.0", lifespan=lifespan)
    app.add_middleware(RequestContextMiddleware)
    register_exception_handlers(app)

    api = APIRouter(prefix="/api/v1")
    api.include_router(auth_controller.router)
    api.include_router(guest_controller.router)
    api.include_router(shop_controller.router)
    api.include_router(invoice_controller.router)
    app.include_router(api)

    @app.get("/healthz")
    async def healthz() -> dict[str, str]:
        database = "ok"
        try:
            assert container.session_factory is not None
            async with asyncio.timeout(10), container.session_factory() as session:
                await session.execute(text("SELECT 1"))
        except Exception:
            logger.warning("healthz database probe failed", exc_info=True)
            database = "unavailable"
        return {"status": "ok", "database": database}

    return app


app = create_app()
