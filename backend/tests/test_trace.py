"""The Error panel's record: complete, short, and never containing a key."""

import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.trace import HIDDEN, _clean

from .conftest import (
    CODE,
    VISITOR_KEY,
    FakeProviders,
    body,
    chat_answer,
    code_of,
    gemini_answer,
    gemini_model,
)


def audio() -> httpx.Response:
    part = {"inlineData": {"mimeType": "audio/L16;rate=24000", "data": "AAAA"}}
    return httpx.Response(
        200, json={"candidates": [{"content": {"parts": [part]}, "finishReason": "STOP"}]}
    )


def test_every_call_of_a_scan_is_listed(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/models/", gemini_model("generateContent"))
    fake.on(":generateContent", gemini_answer())
    calls = client.post("/api/v1/scan", json=body()).json()["calls"]
    assert [(call["method"], call["status"]) for call in calls] == [
        ("GET", 200),
        ("POST", 200),
        ("POST", 200),
        ("POST", 200),
    ]
    assert calls[0]["url"].startswith("https://generativelanguage.googleapis.com/")
    assert '"maxOutputTokens": 16' in calls[1]["sent"]
    assert calls[1]["elapsed_ms"] >= 0


def test_a_failure_shows_the_provider_words_without_the_key(
    client: TestClient, fake: FakeProviders
) -> None:
    refusal = {"error": {"message": f"Key {VISITOR_KEY} is over quota", VISITOR_KEY: "x" * 5000}}
    fake.on(":generateContent", httpx.Response(429, json=refusal))
    reply = client.post("/api/v1/test/text", json=body(prompt=f"Hi {VISITOR_KEY}"))
    assert code_of(reply) == "quota_exceeded"
    assert VISITOR_KEY not in reply.text
    call = reply.json()["calls"][0]
    assert call["status"] == 429
    assert f"Key {HIDDEN} is over quota" in call["reply"]
    assert "(5,000 characters)" in call["reply"]
    assert len(call["reply"]) < 1000


@pytest.mark.parametrize(
    ("problem", "words"),
    [
        (httpx.ReadTimeout("x"), "No reply within 60 seconds."),
        (httpx.ConnectError(f"secret {VISITOR_KEY}"), "The connection failed (ConnectError)."),
    ],
)
def test_no_reply_is_explained(
    client: TestClient, fake: FakeProviders, problem: Exception, words: str
) -> None:
    fake.on(":generateContent", problem)
    call = client.post("/api/v1/test/text", json=body(prompt="Hi")).json()["calls"][0]
    assert (call["status"], call["reply"]) == (None, words)


def test_plain_text_and_huge_replies(client: TestClient, fake: FakeProviders) -> None:
    fake.on(
        ":generateContent",
        httpx.Response(404, text="404 page not found"),
        httpx.Response(500, content=b"x" * 300_000),
    )
    replies = [
        client.post("/api/v1/test/text", json=body(prompt="Hi")).json()["calls"][0]["reply"]
        for _ in range(2)
    ]
    assert replies == ["404 page not found", "(300,000 bytes, too large to show)"]


def test_no_part_of_a_key_survives_shortening() -> None:
    for start in range(250, 330):
        shown = _clean("a" * start + VISITOR_KEY + "b" * 100, VISITOR_KEY)
        assert VISITOR_KEY[:6] not in shown


def test_the_owner_key_calls_are_never_shown(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/chat/completions", chat_answer("not json"))
    headers = {"X-Access-Code": CODE}
    sent = {"question": "2+2", "answer": "4"}
    reply = client.post("/api/v1/judge", json=sent, headers=headers)
    assert code_of(reply) == "judge_failed"
    assert reply.json()["calls"] == []


def test_a_speech_model_does_not_open_the_text_page(
    client: TestClient, fake: FakeProviders
) -> None:
    fake.on("/models/", gemini_model("generateContent"))
    found = client.post("/api/v1/scan", json=body(model="gemini-3.8-flash-tts")).json()
    text = found["capabilities"][0]
    assert text["status"] == "not_supported"
    assert "makes audio" in text["reason"]
    assert len(fake.requests) == 1

    fake.on(":generateContent", audio())  # Not recognisable by name, so the reply decides.
    found = client.post("/api/v1/scan", json=body(model="gemini-voice")).json()
    assert found["capabilities"][0]["status"] == "not_supported"
    reply = client.post("/api/v1/test/text", json=body(model="gemini-voice", prompt="Hi"))
    assert code_of(reply) == "unsupported"
    assert "audio" in json.dumps(reply.json()["error"])
