import base64
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.providers.base import MAX_IMAGE, PROBE_IMAGE

from .conftest import FakeProviders, body, chat_answer, code_of, gemini_answer, gemini_fail

JPEG = base64.b64encode(b"\xff\xd8\xff\xe0 fake").decode()
WEBP = base64.b64encode(b"RIFF1234WEBPdata").decode()


def gemini_image(data: str = PROBE_IMAGE) -> httpx.Response:
    parts = [
        {"inlineData": {"mimeType": "image/png", "data": "draft"}, "thought": True},
        {"text": "Here you go"},
        {"inlineData": {"mimeType": "image/png", "data": data}},
    ]
    return httpx.Response(200, json={"candidates": [{"content": {"parts": parts}}]})


def test_gemini_text(client: TestClient, fake: FakeProviders) -> None:
    fake.on(":generateContent", gemini_answer("Hello"))
    response = client.post("/api/v1/test/text", json=body(prompt=" Hi "))
    data = response.json()
    assert (data["text"], data["truncated"]) == ("Hello", False)
    assert data["elapsed_ms"] >= 0
    assert fake.body()["contents"][0]["parts"] == [{"text": "Hi"}]


def test_nvidia_text(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/chat/completions", chat_answer("Part", "length"))
    response = client.post(
        "/api/v1/test/text", json=body(provider="nvidia", model="a/b", prompt="Hi")
    )
    assert response.json()["text"] == "Part"
    assert response.json()["truncated"] is True


@pytest.mark.parametrize(
    ("reply", "code"),
    [
        (
            httpx.Response(200, json={"promptFeedback": {"blockReason": "SAFETY"}}),
            "content_blocked",
        ),
        (gemini_answer("", "SAFETY"), "content_blocked"),
        (gemini_answer("", "MAX_TOKENS"), "provider_error"),
        (httpx.Response(200, json={}), "provider_error"),
        (httpx.Response(200, text="not json"), "provider_error"),
        (httpx.Response(200, json=[1]), "provider_error"),
        (gemini_fail(400, "Please enable billing"), "needs_paid_plan"),
        (httpx.ReadTimeout("slow"), "provider_timeout"),
    ],
)
def test_text_failures(client: TestClient, fake: FakeProviders, reply: Any, code: str) -> None:
    fake.on(":generateContent", reply)
    assert code_of(client.post("/api/v1/test/text", json=body(prompt="Hi"))) == code


@pytest.mark.parametrize(
    ("reply", "code"),
    [
        (chat_answer(None, "length"), "provider_error"),
        (chat_answer("", "stop"), "provider_error"),
        (chat_answer("x", "content_filter"), "content_blocked"),
    ],
)
def test_nvidia_empty_replies(
    client: TestClient, fake: FakeProviders, reply: Any, code: str
) -> None:
    fake.on("/chat/completions", reply)
    sent = body(provider="nvidia", model="a/b", prompt="Hi")
    assert code_of(client.post("/api/v1/test/text", json=sent)) == code


@pytest.mark.parametrize(
    ("data", "kind"), [(PROBE_IMAGE, "image/png"), (JPEG, "image/jpeg"), (WEBP, "image/webp")]
)
def test_gemini_vision(client: TestClient, fake: FakeProviders, data: str, kind: str) -> None:
    fake.on(":generateContent", gemini_answer("A square"))
    sent = body(prompt="What?", image_base64=data, mime_type=kind)
    assert client.post("/api/v1/test/vision", json=sent).json()["text"] == "A square"
    assert fake.body()["contents"][0]["parts"][0] == {
        "inlineData": {"mimeType": kind, "data": data}
    }


def test_nvidia_vision(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/chat/completions", chat_answer("A square"))
    sent = body(
        provider="nvidia", model="a/b", prompt="?", image_base64=JPEG, mime_type="image/jpeg"
    )
    assert client.post("/api/v1/test/vision", json=sent).json()["text"] == "A square"
    part = fake.body()["messages"][0]["content"][1]
    assert part["image_url"]["url"] == f"data:image/jpeg;base64,{JPEG}"


@pytest.mark.parametrize(
    ("data", "kind", "code"),
    [
        (JPEG, "image/png", "invalid_request"),
        (base64.b64encode(b"<svg>").decode(), "image/png", "invalid_request"),
        ("not base64!", "image/png", "invalid_request"),
        (JPEG, "image/gif", "invalid_request"),
        (base64.b64encode(b"\xff\xd8\xff" + bytes(MAX_IMAGE)).decode(), "image/jpeg", "too_large"),
        ("A" * 5_700_000, "image/jpeg", "too_large"),
    ],
    ids=["mismatch", "svg", "junk", "gif", "just-over", "far-over"],
)
def test_bad_pictures_never_reach_the_provider(
    client: TestClient, fake: FakeProviders, data: str, kind: str, code: str
) -> None:
    sent = body(prompt="?", image_base64=data, mime_type=kind)
    assert code_of(client.post("/api/v1/test/vision", json=sent)) == code
    assert fake.requests == []


def test_gemini_image(client: TestClient, fake: FakeProviders) -> None:
    fake.on(":generateContent", gemini_image())
    data = client.post("/api/v1/test/image", json=body(prompt="A boat")).json()
    assert (data["image_base64"], data["mime_type"]) == (PROBE_IMAGE, "image/png")
    assert fake.body()["generationConfig"] == {"responseModalities": ["TEXT", "IMAGE"]}


@pytest.mark.parametrize(
    ("reply", "code"),
    [
        (gemini_answer("", "IMAGE_SAFETY"), "content_blocked"),
        (gemini_answer("I cannot", "NO_IMAGE"), "provider_error"),
        (gemini_image("PHNjcmlwdD4="), "provider_error"),
        (gemini_image("%%%"), "provider_error"),
        (gemini_fail(429, "limit: 0"), "needs_paid_plan"),
    ],
)
def test_gemini_image_failures(
    client: TestClient, fake: FakeProviders, reply: Any, code: str
) -> None:
    fake.on(":generateContent", reply)
    assert code_of(client.post("/api/v1/test/image", json=body(prompt="A boat"))) == code


@pytest.mark.parametrize(
    ("reply", "expected"),
    [
        ({"artifacts": [{"base64": JPEG, "finishReason": "SUCCESS"}]}, "image/jpeg"),
        ({"image": JPEG, "finish_reason": "SUCCESS"}, "image/jpeg"),
        ({"artifacts": [{"base64": "", "finishReason": "CONTENT_FILTERED"}]}, "content_blocked"),
        ({}, "provider_error"),
    ],
)
def test_nvidia_image(
    client: TestClient, fake: FakeProviders, reply: dict[str, Any], expected: str
) -> None:
    fake.on("ai.api.nvidia.com/v1/genai/a/flux", httpx.Response(200, json=reply))
    sent = body(provider="nvidia", model="a/flux", prompt="A boat")
    response = client.post("/api/v1/test/image", json=sent)
    if response.status_code == 200:
        assert response.json()["mime_type"] == expected
    else:
        assert code_of(response) == expected


def test_nvidia_image_bad_key(client: TestClient, fake: FakeProviders) -> None:
    fake.on("ai.api.nvidia.com", httpx.Response(403))
    sent = body(provider="nvidia", model="a/flux", prompt="A boat")
    assert code_of(client.post("/api/v1/test/image", json=sent)) == "invalid_key"
