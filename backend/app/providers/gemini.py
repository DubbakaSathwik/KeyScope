"""Google Gemini, through the Generative Language API."""

import re
from typing import Any
from urllib.parse import quote

import httpx

from ..config import Settings
from ..errors import AppError
from ..schemas import ChatMessage
from .base import ModelInfo, Picture, TextResult, call, provider_picture, read_json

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
AUDIO_MODEL = re.compile(r"(^|-)tts(-|$)|native-audio|^lyria", re.I)
AUDIO_ONLY = "This model replies with audio, not text."


class Gemini:
    label = "Gemini"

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
        audio = can_generate and bool(AUDIO_MODEL.search(model))
        return ModelInfo(
            display_name=str(data.get("displayName") or model)[:128],
            can_chat=can_generate and not audio,
            makes_images=can_generate and bool(IMAGE_MODEL.search(model)),
            makes_audio=audio,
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

    async def probe(self, key: str, model: str, picture: Picture | None = None) -> None:
        data = await self._generate(
            key,
            model,
            _question("Reply with OK.", picture),
            {"maxOutputTokens": 16},
            self.settings.probe_timeout,
        )
        if _is_audio(data):
            raise AppError("unsupported", AUDIO_ONLY)

    async def text(
        self, key: str, model: str, prompt: str, picture: Picture | None = None
    ) -> TextResult:
        return await self._answer(key, model, _question(prompt, picture))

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

    async def image(self, key: str, model: str, prompt: str) -> Picture:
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


def _question(prompt: str, picture: Picture | None = None) -> list[dict[str, Any]]:
    parts: list[dict[str, Any]] = [{"text": prompt}]
    if picture:
        parts.insert(0, {"inlineData": {"mimeType": picture.mime_type, "data": picture.data}})
    return [{"role": "user", "parts": parts}]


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
