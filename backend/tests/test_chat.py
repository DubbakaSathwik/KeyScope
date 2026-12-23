from typing import Any

import pytest
from fastapi.testclient import TestClient

from .conftest import FakeProviders, body, chat_answer, code_of, gemini_answer, gemini_model

TALK = [
    {"role": "user", "text": "My name is Asha."},
    {"role": "model", "text": "Hello Asha."},
    {"role": "user", "text": "What is my name?"},
]


def test_gemini_gets_the_whole_conversation(client: TestClient, fake: FakeProviders) -> None:
    fake.on(":generateContent", gemini_answer("Asha."))
    reply = client.post("/api/v1/test/chat", json=body(messages=TALK)).json()
    assert reply["text"] == "Asha."
    assert fake.body()["contents"] == [
        {"role": item["role"], "parts": [{"text": item["text"]}]} for item in TALK
    ]


def test_nvidia_uses_its_own_role_names(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/chat/completions", chat_answer("Asha."))
    sent = body(provider="nvidia", api_key="nvapi-x", model="maker/model", messages=TALK)
    assert client.post("/api/v1/test/chat", json=sent).json()["text"] == "Asha."
    assert [item["role"] for item in fake.body()["messages"]] == ["user", "assistant", "user"]


@pytest.mark.parametrize(
    "messages",
    [
        [],
        TALK[:2],
        TALK[1:],
        [TALK[0], TALK[2], TALK[0]],
        [{"role": "system", "text": "x"}],
        [{"role": "user", "text": " "}],
        TALK * 21,
        [
            {"role": "user", "text": "x" * 40_000},
            *[{"role": "model", "text": "x" * 30_000}],
            TALK[2],
        ],
    ],
)
def test_broken_conversations_are_refused(
    client: TestClient, fake: FakeProviders, messages: Any
) -> None:
    reply = client.post("/api/v1/test/chat", json=body(messages=messages))
    assert code_of(reply) == "invalid_request"
    assert fake.requests == []


def test_the_conversation_page_opens_with_the_text_page(
    client: TestClient, fake: FakeProviders
) -> None:
    fake.on("/models/", gemini_model("generateContent"))
    fake.on(":generateContent", gemini_answer())
    found = client.post("/api/v1/scan", json=body()).json()["capabilities"]
    assert [(item["id"], item["status"]) for item in found[:2]] == [
        ("text", "supported"),
        ("chat", "supported"),
    ]
    assert len(fake.requests) == 3
