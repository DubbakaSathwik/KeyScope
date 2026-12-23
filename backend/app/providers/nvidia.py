"""NVIDIA's hosted models: OpenAI-style chat, and a separate image address."""

import re
from typing import Any
from urllib.parse import quote

import httpx

from ..config import Settings
from ..errors import AppError
from ..schemas import ChatMessage, ModelItem, ModelKind, Voice
from .base import Media, ModelInfo, TextResult, call, provider_picture, read_json

# The model list has no output types, so image models are recognised by name.
IMAGE_MODEL = re.compile(r"flux|stable-diffusion|sdxl|qwen-image|/sana|bria|consistory", re.I)


NOT_CHAT = re.compile(
    r"embed|clip|rerank|retriev|guard|safety|detector|gliner|parse|reward|translate|deci", re.I
)


class Nvidia:
    label = "NVIDIA"
    takes_audio = False

    def __init__(self, http: httpx.AsyncClient, settings: Settings) -> None:
        self.http = http
        self.settings = settings

    def clean_model(self, model: str) -> str:
        if model.count("/") != 1:
            raise AppError("invalid_request", "NVIDIA model names look like maker/model-name.")
        return model

    async def describe(self, key: str, model: str) -> ModelInfo:
        """No call here: NVIDIA lists models without checking the key."""
        images = bool(IMAGE_MODEL.search(model))
        return ModelInfo(display_name=model, can_chat=not images, makes_images=images)

    async def _list(self, key: str) -> list[str]:
        response = await call(
            self.http,
            "GET",
            f"{self.settings.nvidia_chat_base_url}/models",
            headers={"Authorization": f"Bearer {key}"},
            timeout=self.settings.probe_timeout,
        )
        if response.status_code != 200:
            raise nvidia_error(response)
        items = read_json(response).get("data") or []
        return [str(item.get("id") or "") for item in items if isinstance(item, dict)]

    async def _is_listed(self, key: str, model: str) -> bool:
        try:
            return model in await self._list(key)
        except AppError:
            return False

    async def models(self, key: str) -> list[ModelItem]:
        """The list covers chat models. NVIDIA shows it to anyone, so it does not test the key."""
        found = []
        for name in sorted({name for name in await self._list(key) if name}):
            kind: ModelKind = "other" if NOT_CHAT.search(name) else "text"
            found.append(
                ModelItem(id=name, name=name, kind="image" if IMAGE_MODEL.search(name) else kind)
            )
        return found

    async def speech(self, key: str, model: str, prompt: str, voice: Voice) -> Media:
        raise AppError("unsupported", "Keyscope makes speech with Gemini models only.")

    async def complete(
        self,
        key: str,
        model: str,
        messages: list[dict[str, Any]],
        max_tokens: int,
        limit: float,
        temperature: float | None = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"model": model, "messages": messages, "max_tokens": max_tokens}
        if temperature is not None:
            body["temperature"] = temperature
        response = await call(
            self.http,
            "POST",
            f"{self.settings.nvidia_chat_base_url}/chat/completions",
            headers={"Authorization": f"Bearer {key}"},
            json=body,
            timeout=limit,
        )
        if response.status_code != 200:
            raise nvidia_error(response)
        return read_json(response)

    async def probe(self, key: str, model: str, media: Media | None = None) -> None:
        try:
            await self.complete(
                key, model, _messages("Reply with OK.", media), 16, self.settings.probe_timeout
            )
        except AppError as error:
            # Listed but not reachable by chat, such as an embedding model.
            if (
                error.code == "model_not_found"
                and error.message != RETIRED
                and await self._is_listed(key, model)
            ):
                raise AppError("unsupported") from None
            raise

    async def text(
        self, key: str, model: str, prompt: str, media: Media | None = None
    ) -> TextResult:
        data = await self.complete(
            key, model, _messages(prompt, media), 4096, self.settings.text_timeout
        )
        return read_answer(data)

    async def chat(self, key: str, model: str, messages: list[ChatMessage]) -> TextResult:
        roles = {"user": "user", "model": "assistant"}
        sent = [{"role": roles[item.role], "content": item.text} for item in messages]
        return read_answer(await self.complete(key, model, sent, 4096, self.settings.text_timeout))

    async def image(self, key: str, model: str, prompt: str) -> Media:
        response = await call(
            self.http,
            "POST",
            f"{self.settings.nvidia_image_base_url}/{quote(model, safe='/')}",
            headers={"Authorization": f"Bearer {key}", "Accept": "application/json"},
            json={"prompt": prompt},
            timeout=self.settings.image_timeout,
        )
        if response.status_code != 200:
            raise nvidia_error(response)
        data = read_json(response)
        first = (data.get("artifacts") or [{}])[0]
        finish = str(first.get("finishReason") or data.get("finish_reason") or "")
        if finish.upper() == "CONTENT_FILTERED":
            raise AppError("content_blocked")
        return provider_picture(first.get("base64") or data.get("image"))


def _messages(prompt: str, media: Media | None) -> list[dict[str, Any]]:
    if not media:
        return [{"role": "user", "content": prompt}]
    url = f"data:{media.mime_type};base64,{media.data}"
    parts = [{"type": "text", "text": prompt}, {"type": "image_url", "image_url": {"url": url}}]
    return [{"role": "user", "content": parts}]


def read_answer(data: dict[str, Any]) -> TextResult:
    choice = (data.get("choices") or [{}])[0]
    finish = choice.get("finish_reason")
    text = str((choice.get("message") or {}).get("content") or "").strip()
    if finish == "content_filter":
        raise AppError("content_blocked")
    if not text:
        reason = "ran out of room before it answered" if finish == "length" else "sent no text"
        raise AppError("provider_error", f"The model {reason}.")
    return TextResult(text, finish == "length")


RETIRED = "The provider has retired this model. Choose a newer one."


def nvidia_error(response: httpx.Response) -> AppError:
    status = response.status_code
    if status in (401, 403):
        return AppError("invalid_key")
    if status == 410:
        return AppError("model_not_found", RETIRED)
    if status == 404:
        return AppError("model_not_found")
    if status == 402:
        return AppError("needs_paid_plan")
    if status == 429:
        return AppError("quota_exceeded")
    if status in (400, 415, 422):
        return AppError("unsupported")
    return AppError("provider_timeout" if status == 504 else "provider_error")
