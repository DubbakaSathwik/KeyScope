from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from .conftest import (
    FakeProviders,
    body,
    chat_answer,
    code_of,
    gemini_answer,
    gemini_fail,
    gemini_model,
)

PAID = "Quota exceeded for free_tier_requests, limit: 0, model: x"


def statuses(response: httpx.Response) -> dict[str, str]:
    assert response.status_code == 200, response.text
    return {item["id"]: item["status"] for item in response.json()["capabilities"]}


def scan(client: TestClient, **extra: Any) -> httpx.Response:
    response: httpx.Response = client.post("/api/v1/scan", json=body(**extra))
    return response


def test_gemini_chat_model(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/models/gemini-test", gemini_model("generateContent"))
    fake.on(":generateContent", gemini_answer())
    response = scan(client, model="models/gemini-test")
    found = statuses(response)
    assert found["text"] == found["vision"] == found["audio"] == "supported"
    assert found["imagegen"] == "not_supported"
    assert {found[i] for i in ("videogen", "videoan", "pdf", "tools")} == {"coming_later"}
    assert response.json()["model"] == "gemini-test"
    assert response.json()["display_name"] == "Test Model"
    assert len(fake.requests) == 4
    assert fake.body(1)["generationConfig"] == {"maxOutputTokens": 16}


@pytest.mark.parametrize("model", ["gemini-3.1-flash-image", "nano-banana-2"])
def test_gemini_image_model_sends_no_generation(
    client: TestClient, fake: FakeProviders, model: str
) -> None:
    fake.on("/models/", gemini_model("generateContent"))
    found = statuses(scan(client, model=model))
    assert (found["text"], found["vision"], found["imagegen"]) == (
        "not_supported",
        "not_supported",
        "not_verified",
    )
    assert [r.method for r in fake.requests] == ["GET"]


def test_model_that_only_embeds(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/models/", gemini_model("embedContent"))
    assert statuses(scan(client))["text"] == "not_supported"
    assert len(fake.requests) == 1


@pytest.mark.parametrize(
    ("reply", "expected"),
    [
        (gemini_fail(400, "no images"), "not_supported"),
        (gemini_fail(429, PAID), "needs_paid_plan"),
        (gemini_fail(429, "limit: 20"), "not_verified"),
        (gemini_fail(503), "not_verified"),
        (httpx.ReadTimeout("slow"), "not_verified"),
    ],
)
def test_picture_check_outcomes(
    client: TestClient, fake: FakeProviders, reply: Any, expected: str
) -> None:
    fake.on("/models/", gemini_model("generateContent"))
    fake.on(":generateContent", gemini_answer(), reply)
    found = statuses(scan(client))
    assert (found["text"], found["vision"]) == ("supported", expected)


def test_text_needs_paid_plan(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/models/", gemini_model("generateContent"))
    fake.on(":generateContent", gemini_fail(429, PAID))
    found = statuses(scan(client))
    assert (found["text"], found["vision"]) == ("needs_paid_plan", "not_verified")


def test_text_refused_by_model(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/models/", gemini_model("generateContent"))
    fake.on(":generateContent", gemini_fail(400, "audio only"))
    assert statuses(scan(client))["text"] == "not_supported"


@pytest.mark.parametrize(
    ("reply", "code"),
    [
        (gemini_fail(400, "API key not valid", "API_KEY_INVALID"), "invalid_key"),
        (gemini_fail(401, "", "ACCESS_TOKEN_TYPE_UNSUPPORTED"), "invalid_key"),
        (gemini_fail(403), "invalid_key"),
        (gemini_fail(404), "model_not_found"),
        (gemini_fail(500), "provider_error"),
        (gemini_fail(504), "provider_timeout"),
        (httpx.ConnectError("down"), "provider_error"),
        (httpx.Response(502, text="<html>"), "provider_error"),
    ],
)
def test_scan_failures(client: TestClient, fake: FakeProviders, reply: Any, code: str) -> None:
    fake.on("/models/", reply)
    assert code_of(scan(client)) == code


def test_quota_used_up_fails_the_scan(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/models/", gemini_model("generateContent"))
    fake.on(":generateContent", gemini_fail(429, "limit: 20, retry in 5s"))
    assert code_of(scan(client)) == "quota_exceeded"


def test_nvidia_chat_model(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/chat/completions", chat_answer(), httpx.Response(400))
    found = statuses(scan(client, provider="nvidia", model="nvidia/some-model"))
    assert (found["text"], found["vision"]) == ("supported", "not_supported")


def test_nvidia_image_model_makes_no_call(client: TestClient, fake: FakeProviders) -> None:
    response = scan(client, provider="nvidia", model="black-forest-labs/flux.1-dev")
    assert statuses(response)["imagegen"] == "not_verified"
    reasons = {c["id"]: c["reason"] for c in response.json()["capabilities"]}
    assert "key is checked when you run it" in reasons["imagegen"]
    assert fake.requests == []


def test_nvidia_listed_but_not_chat(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/chat/completions", httpx.Response(404, text="404 page not found"))
    fake.on("/v1/models", httpx.Response(200, json={"data": [{"id": "nvidia/embed"}]}))
    assert statuses(scan(client, provider="nvidia", model="nvidia/embed"))["text"] == (
        "not_supported"
    )
    assert code_of(scan(client, provider="nvidia", model="nvidia/typo")) == "model_not_found"


def test_nvidia_retired_model_says_so(
    client: TestClient, fake: FakeProviders, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level("INFO")
    fake.on("/chat/completions", httpx.Response(410))
    response = scan(client, provider="nvidia", model="meta/llama-3.3-70b-instruct")
    assert code_of(response) == "model_not_found"
    assert "retired" in response.json()["error"]["message"]
    assert "POST /api/v1/scan 404" in caplog.text


@pytest.mark.parametrize(
    ("status", "code"),
    [(401, "invalid_key"), (403, "invalid_key"), (429, "quota_exceeded"), (500, "provider_error")],
)
def test_nvidia_failures(client: TestClient, fake: FakeProviders, status: int, code: str) -> None:
    fake.on("/chat/completions", httpx.Response(status))
    assert code_of(scan(client, provider="nvidia", model="nvidia/x")) == code


def test_nvidia_paid(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/chat/completions", httpx.Response(402))
    found = statuses(scan(client, provider="nvidia", model="nvidia/x"))
    assert found["text"] == "needs_paid_plan"
