"""What every provider offers, and shared helpers."""

import base64
import binascii
import time
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from ..errors import AppError
from ..schemas import ChatMessage, ImageType
from ..trace import record

MAX_IMAGE = 4 * 1024 * 1024

# A 64x64 plain grey PNG used to ask "do you accept pictures?".
PROBE_IMAGE = (
    "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAAAAACPAi4CAAAAKUlEQVR42u3MQREAAAwCIKMb3RD77SAA"
    "6VEEAoFAIBAIBAKBQCAQfA8G320AeXC6efoAAAAASUVORK5CYII="
)


@dataclass(frozen=True)
class Picture:
    data: str
    mime_type: ImageType


@dataclass(frozen=True)
class ModelInfo:
    display_name: str
    can_chat: bool
    makes_images: bool
    makes_audio: bool = False


@dataclass(frozen=True)
class TextResult:
    text: str
    truncated: bool


class Provider(Protocol):
    label: str

    def clean_model(self, model: str) -> str: ...

    async def describe(self, key: str, model: str) -> ModelInfo: ...

    async def probe(self, key: str, model: str, picture: Picture | None = None) -> None: ...

    async def text(
        self, key: str, model: str, prompt: str, picture: Picture | None = None
    ) -> TextResult: ...

    async def chat(self, key: str, model: str, messages: list[ChatMessage]) -> TextResult: ...

    async def image(self, key: str, model: str, prompt: str) -> Picture: ...


async def call(
    http: httpx.AsyncClient,
    method: str,
    url: str,
    *,
    headers: dict[str, str],
    timeout: float,  # noqa: ASYNC109
    json: Any = None,
) -> httpx.Response:
    started = time.monotonic()
    reply, problem = None, "Cancelled before the provider replied."
    try:
        reply = await http.request(method, url, headers=headers, json=json, timeout=timeout)
        return reply
    except httpx.TimeoutException:
        problem = f"No reply within {timeout:g} seconds."
        raise AppError("provider_timeout") from None
    except httpx.HTTPError as error:
        problem = f"The connection failed ({type(error).__name__})."
        raise AppError("provider_error") from None
    finally:
        record(method, url, json, reply, problem, round((time.monotonic() - started) * 1000))


def read_json(response: httpx.Response) -> dict[str, Any]:
    try:
        data = response.json()
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def image_type(data: bytes) -> ImageType | None:
    """Work out the real type from the first bytes, not from what the sender claims."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def visitor_picture(encoded: str, claimed: ImageType) -> Picture:
    if len(encoded) > MAX_IMAGE * 4 // 3 + 4:
        raise AppError("too_large")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise AppError("invalid_request", "That image could not be read.") from None
    if len(data) > MAX_IMAGE:
        raise AppError("too_large")
    if image_type(data) != claimed:
        raise AppError("invalid_request", "Use a PNG, JPG or WEBP image.")
    return Picture(encoded, claimed)


def provider_picture(encoded: object) -> Picture:
    """Check a picture that came back from a provider."""
    try:
        data = base64.b64decode(encoded, validate=True) if isinstance(encoded, str) else b""
    except (binascii.Error, ValueError):
        data = b""
    kind = image_type(data)
    if not isinstance(encoded, str) or kind is None:
        raise AppError("provider_error", "The model replied without a usable image.")
    return Picture(encoded, kind)
