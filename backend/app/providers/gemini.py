"""Google Gemini, through the Generative Language API."""

import base64
import binascii
import re
from typing import Any
from urllib.parse import quote

import httpx

from ..config import Settings
from ..errors import AppError
from ..schemas import ChatMessage, ModelItem, ModelKind, Voice
from .base import (
    AUDIO_ONLY,
    Media,
    ModelInfo,
    TextResult,
    audio_type,
    call,
    provider_picture,
    read_json,
    to_wav,
)

BLOCKED = {
    "SAFETY",
    "RECITATION",
    "BLOCKLIST",
    "PROHIBITED_CONTENT",
    "SPII",
    "IMAGE_SAFETY",
    "IMAGE_PROHIBITED_CONTENT",
    "IMAGE_RECITATION",
}
NO_FREE_QUOTA = re.compile(r"limit: 0(?![\d.])")
BILLING = re.compile(r"billed users|enable billing|paid plan|billing account", re.I)
IMAGE_MODEL = re.compile(r"image|banana", re.I)
SPEECH_MODEL = re.compile(r"(^|-)tts(-|$)", re.I)
OTHER_AUDIO = re.compile(r"native-audio|^lyria", re.I)
NOT_CHAT = re.compile(r"embed|aqa|veo|-live|computer-use|deep-research", re.I)
RATE = re.compile(r"rate=(\d{4,6})")
CHANNELS = re.compile(r"channels=([12])")


class Gemini:
    label = "Gemini"
    takes_audio = True

    def __init__(self, http: httpx.AsyncClient, settings: Settings) -> None:
        self.http = http
        self.settings = settings

    def clean_model(self, model: str) -> str:
        name = model.removeprefix("models/")
        if not name or "/" in name:
            raise AppError("invalid_request", "Gemini model names look like gemini-name-version.")
        return name

    def _url(self, model: str) -> str:
        return f"{self.settings.gemini_base_url}/models/{quote(model, safe='')}"

    async def describe(self, key: str, model: str) -> ModelInfo:
        response = await call(
            self.http,
            "GET",
            self._url(model),
            headers={"x-goog-api-key": key},
            timeout=self.settings.probe_timeout,
        )
        if response.status_code != 200:
            raise gemini_error(response)
        data = read_json(response)
        methods = data.get("supportedGenerationMethods") or []
        can_generate = "generateContent" in methods
        speaks = can_generate and bool(SPEECH_MODEL.search(model))
        audio = speaks or (can_generate and bool(OTHER_AUDIO.search(model)))
        return ModelInfo(
            display_name=str(data.get("displayName") or model)[:128],
            can_chat=can_generate and not audio,
            makes_images=can_generate and bool(IMAGE_MODEL.search(model)),
            makes_audio=audio,
            speaks=speaks,
        )

    async def _generate(
        self,
        key: str,
        model: str,
        contents: list[dict[str, Any]],
        config: dict[str, Any],
        limit: float,
    ) -> dict[str, Any]:
        response = await call(
            self.http,
            "POST",
            f"{self._url(model)}:generateContent",
            headers={"x-goog-api-key": key},
            json={"contents": contents, "generationConfig": config},
            timeout=limit,
        )
        if response.status_code != 200:
            raise gemini_error(response)
        return read_json(response)

    async def probe(self, key: str, model: str, media: Media | None = None) -> None:
        data = await self._generate(
            key,
            model,
            _question("Reply with OK.", media),
            {"maxOutputTokens": 16},
            self.settings.probe_timeout,
        )
        if _is_audio(data):
            raise AppError("unsupported", AUDIO_ONLY)

    async def text(
        self, key: str, model: str, prompt: str, media: Media | None = None
    ) -> TextResult:
        return await self._answer(key, model, _question(prompt, media))

    async def chat(self, key: str, model: str, messages: list[ChatMessage]) -> TextResult:
        contents = [{"role": item.role, "parts": [{"text": item.text}]} for item in messages]
        return await self._answer(key, model, contents)

    async def _answer(self, key: str, model: str, contents: list[dict[str, Any]]) -> TextResult:
        data = await self._generate(
            key, model, contents, {"maxOutputTokens": 8192}, self.settings.text_timeout
        )
        parts, finish = _first_answer(data)
        text = "".join(str(part.get("text") or "") for part in parts).strip()
        if not text and _is_audio(data):
            raise AppError("unsupported", AUDIO_ONLY)
        if not text:
            raise _empty(finish)
        return TextResult(text, finish == "MAX_TOKENS")

    async def image(self, key: str, model: str, prompt: str) -> Media:
        data = await self._generate(
            key,
            model,
            _question(prompt),
            {"responseModalities": ["TEXT", "IMAGE"]},
            self.settings.image_timeout,
        )
        parts, finish = _first_answer(data)
        for part in parts:
            if isinstance(inline := part.get("inlineData"), dict):
                return provider_picture(inline.get("data"))
        if finish in BLOCKED:
            raise AppError("content_blocked")
        raise AppError("provider_error", "The model replied without an image.")

    async def speech(self, key: str, model: str, prompt: str, voice: Voice) -> Media:
        config = {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
        }
        data = await self._generate(
            key, model, _question(prompt), config, self.settings.image_timeout
        )
        parts, finish = _first_answer(data)
        for part in parts:
            if isinstance(inline := part.get("inlineData"), dict):
                return _playable(inline.get("data"), str(inline.get("mimeType") or ""))
        if finish in BLOCKED:
            raise AppError("content_blocked")
        raise AppError("provider_error", "The model replied without any audio.")

    async def models(self, key: str) -> list[ModelItem]:
        response = await call(
            self.http,
            "GET",
            f"{self.settings.gemini_base_url}/models?pageSize=1000",
            headers={"x-goog-api-key": key},
            timeout=self.settings.probe_timeout,
        )
        if response.status_code != 200:
            raise gemini_error(response)
        found = []
        for item in read_json(response).get("models") or []:
            if "generateContent" in (item.get("supportedGenerationMethods") or []):
                name = str(item.get("name") or "").removeprefix("models/")
                label = str(item.get("displayName") or name)[:128]
                found.append(ModelItem(id=name, name=label, kind=_kind(name)))
        return found


def _question(prompt: str, media: Media | None = None) -> list[dict[str, Any]]:
    parts: list[dict[str, Any]] = [{"text": prompt}]
    if media:
        parts.insert(0, {"inlineData": {"mimeType": media.mime_type, "data": media.data}})
    return [{"role": "user", "parts": parts}]


def _kind(model: str) -> ModelKind:
    if SPEECH_MODEL.search(model):
        return "speech"
    if IMAGE_MODEL.search(model):
        return "image"
    return "other" if OTHER_AUDIO.search(model) or NOT_CHAT.search(model) else "text"


def _playable(data: object, kind: str) -> Media:
    """Gemini usually sends raw samples, which browsers cannot play without a header."""
    try:
        sound = base64.b64decode(data, validate=True) if isinstance(data, str) else b""
    except (binascii.Error, ValueError):
        sound = b""
    if isinstance(data, str) and (known := audio_type(sound)):
        return Media(data, known)
    if len(sound) < 2 or not re.match(r"audio/(l16|pcm)", kind, re.I):
        raise AppError("provider_error", "The model replied without usable audio.")
    rate, channels = RATE.search(kind), CHANNELS.search(kind)
    wav = to_wav(sound, int(rate[1]) if rate else 24_000, int(channels[1]) if channels else 1)
    return Media(base64.b64encode(wav).decode(), "audio/wav")


def _first_answer(data: dict[str, Any]) -> tuple[list[dict[str, Any]], str]:
    if (data.get("promptFeedback") or {}).get("blockReason"):
        raise AppError("content_blocked")
    candidate = (data.get("candidates") or [{}])[0]
    parts = (candidate.get("content") or {}).get("parts") or []
    return [part for part in parts if not part.get("thought")], candidate.get("finishReason", "")


def _is_audio(data: dict[str, Any]) -> bool:
    candidate = (data.get("candidates") or [{}])[0]
    parts = (candidate.get("content") or {}).get("parts") or []
    kinds = [str((part.get("inlineData") or {}).get("mimeType") or "") for part in parts]
    return any(kind.startswith("audio/") for kind in kinds)


def _empty(finish: str) -> AppError:
    if finish in BLOCKED:
        return AppError("content_blocked")
    if finish == "MAX_TOKENS":
        return AppError("provider_error", "The model ran out of room before it answered.")
    return AppError("provider_error", "The model replied without any text.")


def gemini_error(response: httpx.Response) -> AppError:
    error = read_json(response).get("error")
    error = error if isinstance(error, dict) else {}
    message = str(error.get("message") or "")
    details = error.get("details") or []
    reasons = {detail.get("reason") for detail in details if isinstance(detail, dict)}
    status = response.status_code
    if status in (401, 403) or "API_KEY_INVALID" in reasons:
        return AppError("invalid_key")
    if status == 404:
        return AppError("model_not_found")
    if status == 429:
        return AppError("needs_paid_plan" if NO_FREE_QUOTA.search(message) else "quota_exceeded")
    if status == 402 or (status == 400 and BILLING.search(message)):
        return AppError("needs_paid_plan")
    if status == 400:
        return AppError("unsupported")
    return AppError("provider_timeout" if status == 504 else "provider_error")
