from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.application.iservices.llm.ivision_client import IVisionClient
from app.core.alerts import install_alerts
from app.core.config import load_settings_or_exit
from app.core.container import container
from app.core.logging import RequestContextMiddleware, setup_logging
from app.core.registry import configure
from app.presentation.controllers import health_controller, reading_controller
from app.presentation.error_handlers import register_exception_handlers


# Never faces the browser: only backend/ calls it, with the internal key.
def create_app() -> FastAPI:
    settings = load_settings_or_exit()
    setup_logging(settings.ENVIRONMENT)
    alerts = install_alerts(settings, "akeed ai")
    configure(container, settings)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        yield
        for model in container.resolve(list[IVisionClient]):
            await model.aclose()
        if alerts is not None:
            alerts.close()

    app = FastAPI(title="Akeed AI", version="0.1.0", lifespan=lifespan)
    app.add_middleware(RequestContextMiddleware)
    register_exception_handlers(app)
    app.include_router(health_controller.router)
    app.include_router(reading_controller.router)
    return app


app = create_app()
