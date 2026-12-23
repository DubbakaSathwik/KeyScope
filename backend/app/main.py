"""Builds the app: API, health check and the website's static files."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import cast

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException

from .config import Settings
from .errors import AppError
from .providers.gemini import Gemini
from .providers.nvidia import Nvidia
from .routes import router
from .schemas import HealthResponse
from .security import Limits, ProtectionMiddleware, site_policy
from .services.any_provider import direct_client

FIELDS = {
    "provider": "provider",
    "api_key": "API key",
    "model": "model name",
    "prompt": "prompt",
    "messages": "conversation",
    "image_base64": "image",
    "audio_base64": "recording",
    "voice": "voice",
    "mime_type": "file type",
    "url": "address in the example",
    "headers": "headers in the example",
    "question": "question",
    "answer": "answer",
}


async def on_app_error(request: Request, error: Exception) -> JSONResponse:
    calls = [item.model_dump() for item in getattr(request.state, "calls", [])]
    return cast(AppError, error).response(calls)


async def on_invalid(_: Request, error: Exception) -> JSONResponse:
    """Name the fields only. The default reply would repeat what was sent, including keys."""
    names = {
        FIELDS[part]
        for item in cast(RequestValidationError, error).errors()
        for part in item["loc"]
        if part in FIELDS
    }
    message = f"Check the {', '.join(sorted(names))}." if names else None
    return AppError("invalid_request", message).response()


async def on_http_error(_: Request, error: Exception) -> JSONResponse:
    status = cast(HTTPException, error).status_code
    if status in (404, 405):
        return AppError("not_found").response()
    return AppError("invalid_request" if status < 500 else "internal").response()


def create_app(
    settings: Settings | None = None, transport: httpx.AsyncBaseTransport | None = None
) -> FastAPI:
    settings = settings or Settings()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)

    http = httpx.AsyncClient(transport=transport, follow_redirects=False)
    direct = direct_client(transport)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        await http.aclose()
        await direct.aclose()

    production = settings.app_env == "production"
    app = FastAPI(
        title="Keyscope API",
        lifespan=lifespan,
        docs_url=None if production else "/docs",
        redoc_url=None,
        openapi_url=None if production else "/openapi.json",
    )
    nvidia = Nvidia(http, settings)
    app.state.settings = settings
    app.state.limits = Limits()
    app.state.nvidia = nvidia
    app.state.direct = direct
    app.state.providers = {"gemini": Gemini(http, settings), "nvidia": nvidia}

    app.add_exception_handler(AppError, on_app_error)
    app.add_exception_handler(RequestValidationError, on_invalid)
    app.add_exception_handler(HTTPException, on_http_error)

    @app.get("/health")
    async def health() -> HealthResponse:
        return HealthResponse()

    app.include_router(router)
    if settings.static_dir.is_dir():
        app.mount("/", StaticFiles(directory=settings.static_dir, html=True))

    app.add_middleware(
        ProtectionMiddleware,
        limits=app.state.limits,
        trusted_header=settings.trusted_ip_header,
        policy=site_policy(settings.static_dir),
        production=production,
        known_paths={getattr(route, "path", "") for route in router.routes},
    )
    return app
