"""What every provider offers, and shared helpers."""

import base64
import binascii
import io
import time
import wave
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from ..errors import AppError
from ..schemas import AudioType, ChatMessage, ImageType, ModelItem, Voice
from ..trace import record

MAX_FILE = 4 * 1024 * 1024
AUDIO_ONLY = "This model makes audio, not text."

# A 64x64 plain grey PNG used to ask "do you accept pictures?".
PROBE_IMAGE = (
    "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAAAAACPAi4CAAAAKUlEQVR42u3MQREAAAwCIKMb3RD77SAA"
    "6VEEAoFAIBAIBAKBQCAQfA8G320AeXC6efoAAAAASUVORK5CYII="
)


def to_wav(samples: bytes, rate: int = 24_000, channels: int = 1) -> bytes:
    """Give raw 16-bit samples a header, so a browser can play them."""
    whole = len(samples) - len(samples) % (2 * channels)
    with io.BytesIO() as file:
        with wave.open(file, "wb") as wav:
            wav.setnchannels(channels)
            wav.setsampwidth(2)
            wav.setframerate(rate)
            wav.writeframes(memoryview(samples)[:whole])
        return file.getvalue()


# One second of silence used to ask "do you accept recordings?".
PROBE_AUDIO = base64.b64encode(to_wav(bytes(16_000), 8_000)).decode()


@dataclass(frozen=True)
class Media:
    data: str
    mime_type: ImageType | AudioType


@dataclass(frozen=True)
class ModelInfo:
    display_name: str
    can_chat: bool
    makes_images: bool
    makes_audio: bool = False
    speaks: bool = False


@dataclass(frozen=True)
class TextResult:
    text: str
    truncated: bool


class Provider(Protocol):
    label: str
    takes_audio: bool

    def clean_model(self, model: str) -> str: ...

    async def describe(self, key: str, model: str) -> ModelInfo: ...

    async def probe(self, key: str, model: str, media: Media | None = None) -> None: ...

    async def text(
        self, key: str, model: str, prompt: str, media: Media | None = None
    ) -> TextResult: ...

    async def chat(self, key: str, model: str, messages: list[ChatMessage]) -> TextResult: ...

    async def image(self, key: str, model: str, prompt: str) -> Media: ...

    async def speech(self, key: str, model: str, prompt: str, voice: Voice) -> Media: ...

    async def models(self, key: str) -> list[ModelItem]: ...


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


def audio_type(data: bytes) -> AudioType | None:
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "audio/wav"
    if data.startswith(b"OggS"):
        return "audio/ogg"
    if data.startswith(b"fLaC"):
        return "audio/flac"
    if data[4:8] == b"ftyp":
        return "audio/mp4"
    # MP3: a tag, or a frame header with a real layer (AAC streams have layer 0).
    frame = len(data) > 1 and data[0] == 0xFF and data[1] & 0xE0 == 0xE0 and data[1] & 0x06
    return "audio/mpeg" if data.startswith(b"ID3") or frame else None


def _visitor_file(encoded: str, what: str) -> bytes:
    if len(encoded) > MAX_FILE * 4 // 3 + 4:
        raise AppError("too_large")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise AppError("invalid_request", f"That {what} could not be read.") from None
    if len(data) > MAX_FILE:
        raise AppError("too_large")
    return data


def visitor_picture(encoded: str, claimed: ImageType) -> Media:
    if image_type(_visitor_file(encoded, "image")) != claimed:
        raise AppError("invalid_request", "Use a PNG, JPG or WEBP image.")
    return Media(encoded, claimed)


def visitor_recording(encoded: str, claimed: AudioType) -> Media:
    if audio_type(_visitor_file(encoded, "recording")) != claimed:
        raise AppError("invalid_request", "Use an MP3, WAV, M4A, OGG or FLAC recording.")
    return Media(encoded, claimed)


def provider_picture(encoded: object) -> Media:
    """Check a picture that came back from a provider."""
    try:
        data = base64.b64decode(encoded, validate=True) if isinstance(encoded, str) else b""
    except (binascii.Error, ValueError):
        data = b""
    kind = image_type(data)
    if not isinstance(encoded, str) or kind is None:
        raise AppError("provider_error", "The model replied without a usable image.")
    return Media(encoded, kind)
