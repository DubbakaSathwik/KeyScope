"""API endpoints."""

import asyncio
import time
from collections.abc import Coroutine
from typing import Annotated, Any, cast

from fastapi import APIRouter, Depends, Request

from .errors import AppError
from .providers.base import Provider, visitor_picture, visitor_recording
from .schemas import (
    AccessResponse,
    AnyRequest,
    AnyResponse,
    AudioResponse,
    AudioType,
    ChatRequest,
    ErrorResponse,
    HelperRequest,
    HelperResponse,
    ImageResponse,
    ImageType,
    JudgeRequest,
    JudgeResponse,
    KeyRequest,
    ListenRequest,
    ModelsResponse,
    PromptRequest,
    ProviderCall,
    ProviderName,
    ScanRequest,
    ScanResponse,
    SpeechRequest,
    TextResponse,
    VisionRequest,
)
from .security import limit_owner_key, require_access, visitor_address
from .services import owner
from .services.any_provider import try_key
from .services.scan import scan as run_scan
from .trace import recording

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


async def _while_connected[T](request: Request, work: Coroutine[Any, Any, T]) -> T:
    """Stop the provider call if the visitor cancels, so their key is not used further."""

    async def gone() -> None:
        while (await request.receive())["type"] != "http.disconnect":
            pass

    task, watch = asyncio.create_task(work), asyncio.create_task(gone())
    try:
        await asyncio.wait({task, watch}, return_when=asyncio.FIRST_COMPLETED)
        if not task.done():
            raise AppError("invalid_request", "Cancelled.")
        return task.result()
    finally:
        task.cancel()
        watch.cancel()
        await asyncio.gather(task, watch, return_exceptions=True)


async def _for_visitor[T](
    request: Request, body: KeyRequest | AnyRequest, work: Coroutine[Any, Any, T]
) -> tuple[T, list[ProviderCall]]:
    """Run provider calls on the visitor's key and keep a record of them for the Error panel."""
    calls: list[ProviderCall] = []
    request.state.calls = calls  # Read by the error handler too.
    with recording(calls, body.api_key.get_secret_value()):
        return await _while_connected(request, work), calls


def _since(started: float) -> int:
    return round((time.monotonic() - started) * 1000)


@router.post("/scan", dependencies=[Depends(limit_scan)])
async def scan(body: ScanRequest, found: Providers, request: Request) -> ScanResponse:
    provider = found[body.provider]
    model = provider.clean_model(body.model)
    (name, capabilities), calls = await _for_visitor(
        request, body, run_scan(provider, body.api_key.get_secret_value(), model)
    )
    return ScanResponse(
        provider=body.provider,
        model=model,
        display_name=name,
        capabilities=capabilities,
        calls=calls,
    )


@router.post("/test/text", dependencies=[Depends(limit_test)])
async def test_text(body: PromptRequest, found: Providers, request: Request) -> TextResponse:
    provider = found[body.provider]
    model = provider.clean_model(body.model)
    started = time.monotonic()
    result, calls = await _for_visitor(
        request, body, provider.text(body.api_key.get_secret_value(), model, body.prompt)
    )
    return TextResponse(
        text=result.text, truncated=result.truncated, elapsed_ms=_since(started), calls=calls
    )


@router.post("/test/chat", dependencies=[Depends(limit_test)])
async def test_chat(body: ChatRequest, found: Providers, request: Request) -> TextResponse:
    provider = found[body.provider]
    model = provider.clean_model(body.model)
    started = time.monotonic()
    result, calls = await _for_visitor(
        request, body, provider.chat(body.api_key.get_secret_value(), model, body.messages)
    )
    return TextResponse(
        text=result.text, truncated=result.truncated, elapsed_ms=_since(started), calls=calls
    )


@router.post("/models", dependencies=[Depends(limit_test)])
async def list_models(body: KeyRequest, found: Providers, request: Request) -> ModelsResponse:
    provider = found[body.provider]
    models, calls = await _for_visitor(
        request, body, provider.models(body.api_key.get_secret_value())
    )
    return ModelsResponse(models=models, calls=calls)


@router.post("/test/speech", dependencies=[Depends(limit_test)])
async def test_speech(body: SpeechRequest, found: Providers, request: Request) -> AudioResponse:
    provider = found[body.provider]
    model = provider.clean_model(body.model)
    started = time.monotonic()
    sound, calls = await _for_visitor(
        request,
        body,
        provider.speech(body.api_key.get_secret_value(), model, body.prompt, body.voice),
    )
    return AudioResponse(
        audio_base64=sound.data,
        mime_type=cast(AudioType, sound.mime_type),
        elapsed_ms=_since(started),
        calls=calls,
    )


@router.post("/test/listen", dependencies=[Depends(limit_test)])
async def test_listen(body: ListenRequest, found: Providers, request: Request) -> TextResponse:
    provider = found[body.provider]
    if not provider.takes_audio:
        raise AppError("unsupported", "Keyscope tests recordings with Gemini models only.")
    model = provider.clean_model(body.model)
    recording_ = visitor_recording(body.audio_base64, body.mime_type)
    started = time.monotonic()
    result, calls = await _for_visitor(
        request,
        body,
        provider.text(body.api_key.get_secret_value(), model, body.prompt, recording_),
    )
    return TextResponse(
        text=result.text, truncated=result.truncated, elapsed_ms=_since(started), calls=calls
    )


@router.post("/test/any", dependencies=[Depends(limit_test)])
async def test_any(body: AnyRequest, request: Request) -> AnyResponse:
    state = request.app.state
    started = time.monotonic()
    found, calls = await _for_visitor(
        request, body, try_key(state.direct, body, state.settings.image_timeout)
    )
    return AnyResponse(
        verdict=found.verdict,
        message=found.message,
        status=found.status,
        text=found.text,
        media_base64=found.media.data if found.media else None,
        mime_type=found.media.mime_type if found.media else None,
        links=found.links,
        elapsed_ms=_since(started),
        calls=calls,
    )


@router.post("/test/vision", dependencies=[Depends(limit_test)])
async def test_vision(body: VisionRequest, found: Providers, request: Request) -> TextResponse:
    provider = found[body.provider]
    model = provider.clean_model(body.model)
    picture = visitor_picture(body.image_base64, body.mime_type)
    started = time.monotonic()
    result, calls = await _for_visitor(
        request, body, provider.text(body.api_key.get_secret_value(), model, body.prompt, picture)
    )
    return TextResponse(
        text=result.text, truncated=result.truncated, elapsed_ms=_since(started), calls=calls
    )


@router.post("/test/image", dependencies=[Depends(limit_test)])
async def test_image(body: PromptRequest, found: Providers, request: Request) -> ImageResponse:
    provider = found[body.provider]
    model = provider.clean_model(body.model)
    started = time.monotonic()
    picture, calls = await _for_visitor(
        request, body, provider.image(body.api_key.get_secret_value(), model, body.prompt)
    )
    return ImageResponse(
        image_base64=picture.data,
        mime_type=cast(ImageType, picture.mime_type),
        elapsed_ms=_since(started),
        calls=calls,
    )


@router.post("/access", dependencies=[Depends(require_access)])
async def access() -> AccessResponse:
    return AccessResponse()


@router.post("/judge", dependencies=OWNER_KEY)
async def judge(body: JudgeRequest, request: Request) -> JudgeResponse:
    state = request.app.state
    return await _while_connected(
        request, owner.judge(state.nvidia, state.settings, body.question, body.answer)
    )


@router.post("/helper", dependencies=OWNER_KEY)
async def helper(body: HelperRequest, request: Request) -> HelperResponse:
    state = request.app.state
    return HelperResponse(
        answer=await _while_connected(
            request, owner.helper(state.nvidia, state.settings, body.question)
        )
    )


@router.api_route(
    "/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False
)
async def unknown(path: str) -> None:
    raise AppError("not_found")
