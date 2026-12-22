import json
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.config import Settings
from app.main import create_app

VISITOR_KEY = "AIza-visitor-secret-key-123"
OWNER_KEY = "nvapi-owner-secret-key-456"
CODE = "friends-only-code"
Reply = httpx.Response | Exception | Callable[[httpx.Request], httpx.Response]


class FakeProviders:
    """Stands in for Gemini and NVIDIA. Replies are matched by part of the address."""

    def __init__(self) -> None:
        self.replies: list[tuple[str, list[Reply]]] = []
        self.requests: list[httpx.Request] = []

    def on(self, part: str, *replies: Reply) -> None:
        self.replies.insert(0, (part, list(replies)))

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        for part, replies in self.replies:
            if part in str(request.url):
                reply = replies.pop(0) if len(replies) > 1 else replies[0]
                if isinstance(reply, Exception):
                    raise reply
                return reply if isinstance(reply, httpx.Response) else reply(request)
        raise AssertionError(f"unexpected call to {request.url}")

    def body(self, index: int = -1) -> Any:
        return json.loads(self.requests[index].content)


@pytest.fixture
def fake() -> FakeProviders:
    return FakeProviders()


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        _env_file=None,
        nvidia_api_key=SecretStr(OWNER_KEY),
        access_code=SecretStr(CODE),
        static_dir=tmp_path / "none",
    )


@pytest.fixture
def client(fake: FakeProviders, settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(settings, httpx.MockTransport(fake))) as test_client:
        yield test_client


def gemini_model(*methods: str, name: str = "Test Model") -> httpx.Response:
    return httpx.Response(
        200, json={"displayName": name, "supportedGenerationMethods": list(methods)}
    )


def gemini_answer(text: str = "OK", finish: str = "STOP") -> httpx.Response:
    parts = [{"text": "hidden thought", "thought": True}, {"text": text}]
    return httpx.Response(
        200, json={"candidates": [{"content": {"parts": parts}, "finishReason": finish}]}
    )


def gemini_fail(status: int, message: str = "", reason: str = "") -> httpx.Response:
    details = [{"reason": reason}] if reason else []
    return httpx.Response(status, json={"error": {"message": message, "details": details}})


def chat_answer(text: str | None = "OK", finish: str = "stop") -> httpx.Response:
    return httpx.Response(
        200, json={"choices": [{"message": {"content": text}, "finish_reason": finish}]}
    )


def body(provider: str = "gemini", model: str = "gemini-test", **extra: Any) -> dict[str, Any]:
    return {"provider": provider, "api_key": VISITOR_KEY, "model": model, **extra}


def code_of(response: httpx.Response) -> str:
    return str(response.json()["error"]["code"])
