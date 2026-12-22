"""API endpoints."""

import time
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request

from .errors import AppError
from .providers.base import Provider, visitor_picture
from .schemas import (
    AccessResponse,
    ErrorResponse,
    HelperRequest,
    HelperResponse,
    ImageResponse,
    JudgeRequest,
    JudgeResponse,
    PromptRequest,
    ProviderName,
    ScanRequest,
    ScanResponse,
    TextResponse,
    VisionRequest,
)
from .security import limit_owner_key, require_access, visitor_address
from .services import owner
from .services.scan import scan as run_scan

router = APIRouter(prefix="/api/v1", responses={"4XX": {"model": ErrorResponse}})


def limit_scan(request: Request) -> None:
    state = request.app.state
    state.limits.scan.check(visitor_address(request.scope, state.settings.trusted_ip_header))


def limit_test(request: Request) -> None:
    state = request.app.state
    state.limits.test.check(visitor_address(request.scope, state.settings.trusted_ip_header))


def providers(request: Request) -> dict[ProviderName, Provider]:
    found: dict[ProviderName, Provider] = request.app.state.providers
    return found


Providers = Annotated[dict[ProviderName, Provider], Depends(providers)]
OWNER_KEY: list[Any] = [Depends(require_access), Depends(limit_owner_key)]


def _since(started: float) -> int:
    return round((time.monotonic() - started) * 1000)


@router.post("/scan", dependencies=[Depends(limit_scan)])
async def scan(body: ScanRequest, found: Providers) -> ScanResponse:
    provider = found[body.provider]
    model = provider.clean_model(body.model)
    name, capabilities = await run_scan(provider, body.api_key.get_secret_value(), model)
    return ScanResponse(
        provider=body.provider, model=model, display_name=name, capabilities=capabilities
    )


@router.post("/test/text", dependencies=[Depends(limit_test)])
async def test_text(body: PromptRequest, found: Providers) -> TextResponse:
    provider = found[body.provider]
    model = provider.clean_model(body.model)
    started = time.monotonic()
    result = await provider.text(body.api_key.get_secret_value(), model, body.prompt)
    return TextResponse(text=result.text, truncated=result.truncated, elapsed_ms=_since(started))


@router.post("/test/vision", dependencies=[Depends(limit_test)])
async def test_vision(body: VisionRequest, found: Providers) -> TextResponse:
    provider = found[body.provider]
    model = provider.clean_model(body.model)
    picture = visitor_picture(body.image_base64, body.mime_type)
    started = time.monotonic()
    result = await provider.text(body.api_key.get_secret_value(), model, body.prompt, picture)
    return TextResponse(text=result.text, truncated=result.truncated, elapsed_ms=_since(started))


@router.post("/test/image", dependencies=[Depends(limit_test)])
async def test_image(body: PromptRequest, found: Providers) -> ImageResponse:
    provider = found[body.provider]
    model = provider.clean_model(body.model)
    started = time.monotonic()
    picture = await provider.image(body.api_key.get_secret_value(), model, body.prompt)
    return ImageResponse(
        image_base64=picture.data, mime_type=picture.mime_type, elapsed_ms=_since(started)
    )


@router.post("/access", dependencies=[Depends(require_access)])
async def access() -> AccessResponse:
    return AccessResponse()


@router.post("/judge", dependencies=OWNER_KEY)
async def judge(body: JudgeRequest, request: Request) -> JudgeResponse:
    state = request.app.state
    return await owner.judge(state.nvidia, state.settings, body.question, body.answer)


@router.post("/helper", dependencies=OWNER_KEY)
async def helper(body: HelperRequest, request: Request) -> HelperResponse:
    state = request.app.state
    return HelperResponse(answer=await owner.helper(state.nvidia, state.settings, body.question))


@router.api_route(
    "/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False
)
async def unknown(path: str) -> None:
    raise AppError("not_found")
