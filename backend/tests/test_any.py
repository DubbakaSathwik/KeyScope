import asyncio
import base64
import json
import socket
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.errors import AppError
from app.schemas import KEY_MARK
from app.services import any_provider
from app.services.any_provider import find_address

from .conftest import VISITOR_KEY, FakeProviders, code_of

PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n" + bytes(20)).decode()
URL = "https://api.example.com/v1/chat/completions"
ASK = {"model": "m", "messages": [{"role": "user", "content": "Hi"}]}


@pytest.fixture(autouse=True)
def public_address(monkeypatch: pytest.MonkeyPatch) -> None:
    async def found(_: str) -> str:
        return "93.184.215.14"

    monkeypatch.setattr(any_provider, "find_address", found)


def send(client: TestClient, **extra: Any) -> httpx.Response:
    body = {
        "api_key": VISITOR_KEY,
        "method": "POST",
        "url": URL,
        "headers": {"Authorization": f"Bearer {KEY_MARK}"},
        "body": ASK,
        **extra,
    }
    reply: httpx.Response = client.post("/api/v1/test/any", json=body)
    return reply


def test_the_key_goes_where_the_example_shows(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/v1/chat", httpx.Response(200, json={"choices": [{"message": {"content": "Hello"}}]}))
    reply = send(client)
    assert (reply.json()["verdict"], reply.json()["text"]) == ("works", "Hello")
    request = fake.requests[0]
    assert str(request.url) == "https://93.184.215.14/v1/chat/completions"
    assert request.headers["host"] == "api.example.com"
    assert request.extensions["sni_hostname"] == "api.example.com"
    assert request.headers["authorization"] == f"Bearer {VISITOR_KEY}"
    assert json.loads(request.content) == ASK
    assert VISITOR_KEY not in reply.text
    call = reply.json()["calls"][0]
    assert call["url"] == URL
    assert "Bearer [key hidden]" in call["sent"]


def test_a_key_in_the_address_or_body(client: TestClient, fake: FakeProviders) -> None:
    fake.on("example.com", httpx.Response(200, json={}))
    fake.on("93.184", httpx.Response(200, json={}))
    url = f"https://api.example.com/x?key={KEY_MARK}"
    reply = send(client, api_key='a&b="c', url=url, headers={}, body={"k": KEY_MARK})
    assert reply.json()["verdict"] == "works"
    assert dict(fake.requests[0].url.params) == {"key": 'a&b="c'}
    assert json.loads(fake.requests[0].content) == {"k": 'a&b="c'}


@pytest.mark.parametrize(
    ("status", "said", "verdict"),
    [
        (401, "nope", "refused"),
        (403, "forbidden", "refused"),
        (400, "API key not valid. Please pass a valid API key.", "refused"),
        (200, '{"success": false, "errors": ["Authentication error"]}', "refused"),
        (429, "slow down", "no_quota"),
        (402, "", "no_quota"),
        (403, "Your credit balance is too low", "no_quota"),
        (400, "max_tokens is too large", "unclear"),
        (404, "no such model", "unclear"),
        (410, "Gone", "unclear"),
        (302, "", "unclear"),
        (503, "unauthorized upstream", "unclear"),
    ],
)
def test_verdicts(
    client: TestClient, fake: FakeProviders, status: int, said: str, verdict: str
) -> None:
    fake.on("/v1/chat", httpx.Response(status, text=said, headers={"location": "http://10.0.0.1"}))
    reply = send(client).json()
    assert (reply["verdict"], reply["status"]) == (verdict, status)
    assert len(fake.requests) == 1


@pytest.mark.parametrize(
    ("data", "text"),
    [
        ({"content": [{"type": "thinking", "thinking": "x"}, {"type": "text", "text": "A"}]}, "A"),
        (
            {
                "candidates": [
                    {"content": {"parts": [{"text": "x", "thought": True}, {"text": "A"}]}}
                ]
            },
            "A",
        ),
        ({"output": [{"type": "reasoning"}, {"content": [{"text": "A"}]}]}, "A"),
        ({"success": True, "result": {"response": "A"}}, "A"),
        ([{"generated_text": "A"}], "A"),
        ({"object": "list", "data": []}, ""),
    ],
)
def test_answers_are_found(client: TestClient, fake: FakeProviders, data: Any, text: str) -> None:
    fake.on("/v1/chat", httpx.Response(200, json=data))
    assert send(client).json()["text"] == text


@pytest.mark.parametrize(
    "reply",
    [
        httpx.Response(200, json={"result": {"image": PNG}}),
        httpx.Response(200, json={"data": [{"b64_json": f"data:image/png;base64,{PNG}"}]}),
        httpx.Response(200, content=base64.b64decode(PNG)),
    ],
)
def test_pictures_are_found(client: TestClient, fake: FakeProviders, reply: httpx.Response) -> None:
    fake.on("/v1/chat", reply)
    found = send(client).json()
    assert (found["mime_type"], found["media_base64"], found["text"]) == ("image/png", PNG, "")


def test_only_file_links_are_offered(client: TestClient, fake: FakeProviders) -> None:
    data = {"id": "https://a.example/x", "output": ["https://a.example/1.png", "javascript:x"]}
    fake.on("/v1/chat", httpx.Response(200, json=data))
    assert send(client).json()["links"] == ["https://a.example/1.png"]


@pytest.mark.parametrize(
    "url",
    [
        "http://api.example.com/",
        "https://localhost/",
        "https://127.0.0.1/",
        "https://2130706433/",
        "https://[::1]/",
        "https://[bad/",
        "https://api.example.com:8443/",
        "https://api.example.com:x/",
        "https://user@api.example.com/",
        "https://api.example.com\\@10.0.0.1/",
        "file:///etc/passwd",
        f"https://{KEY_MARK}.example.com/",
    ],
)
def test_other_addresses_are_refused(client: TestClient, fake: FakeProviders, url: str) -> None:
    assert code_of(send(client, url=url)) == "invalid_request"
    assert fake.requests == []


@pytest.mark.parametrize(
    ("address", "allowed"),
    [
        ("93.184.215.14", True),
        ("10.0.0.1", False),
        ("127.0.0.1", False),
        ("169.254.169.254", False),
        ("100.64.0.1", False),
        ("224.0.0.1", False),
        ("192.168.1.1", False),
    ],
)
def test_sites_on_private_networks_are_refused(
    monkeypatch: pytest.MonkeyPatch, address: str, allowed: bool
) -> None:
    def lookup(*_: Any, **__: Any) -> list[Any]:
        return [(None, None, None, "", (item, 443)) for item in ("93.184.215.14", address)]

    monkeypatch.setattr(socket, "getaddrinfo", lookup)
    if allowed:
        assert asyncio.run(find_address("api.example.com")) == address
    else:
        with pytest.raises(AppError):
            asyncio.run(find_address("api.example.com"))


def test_a_site_that_does_not_exist(monkeypatch: pytest.MonkeyPatch) -> None:
    def lookup(*_: Any, **__: Any) -> list[Any]:
        raise socket.gaierror

    monkeypatch.setattr(socket, "getaddrinfo", lookup)
    with pytest.raises(AppError) as caught:
        asyncio.run(find_address("nope.example.com"))
    assert "could not look up" in caught.value.message


@pytest.mark.parametrize(
    "extra",
    [
        {"headers": {}},
        {"headers": {"Authorization": f"{KEY_MARK}\r\nX: 1"}},
        {"headers": {"Bad name": KEY_MARK}},
        {"method": "DELETE"},
    ],
)
def test_broken_requests_are_refused(
    client: TestClient, fake: FakeProviders, extra: dict[str, Any]
) -> None:
    assert code_of(send(client, **extra)) == "invalid_request"
    assert fake.requests == []


def test_some_headers_cannot_be_chosen_and_cookies_are_not_kept(
    client: TestClient, fake: FakeProviders
) -> None:
    fake.on("/v1/chat", httpx.Response(200, json={}, headers={"set-cookie": "a=1; Path=/"}))
    headers = {"X-Api-Key": KEY_MARK, "Host": "evil.example", "Cookie": "a=1", "Proxy-X": "1"}
    for _ in range(2):
        send(client, headers=headers)
    sent = fake.requests[1].headers
    assert sent["host"] == "api.example.com"
    assert "cookie" not in sent
    assert "proxy-x" not in sent


def test_large_and_compressed_replies_still_get_a_verdict(
    client: TestClient, fake: FakeProviders, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(any_provider, "MAX_REPLY", 100)
    squeezed = httpx.Response(
        200, headers={"content-encoding": "gzip"}, stream=httpx.ByteStream(b"x")
    )
    fake.on("/v1/chat", httpx.Response(200, text="x" * 500), squeezed)
    assert "too large" in send(client).json()["text"]
    assert "compressed" in send(client).json()["text"]


@pytest.mark.parametrize(
    ("problem", "code"),
    [
        (httpx.ConnectError("x"), "provider_error"),
        (httpx.ReadTimeout("x"), "provider_timeout"),
    ],
)
def test_connection_problems(
    client: TestClient, fake: FakeProviders, problem: Exception, code: str
) -> None:
    fake.on("/v1/chat", problem)
    reply = send(client)
    assert code_of(reply) == code
    assert VISITOR_KEY not in reply.text


def test_a_plain_page_does_not_prove_the_key(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/v1/models", httpx.Response(200, json={"data": []}))
    url = "https://api.example.com/v1/models"
    assert send(client, method="GET", url=url, body=None).json()["verdict"] == "unclear"


@pytest.mark.parametrize(
    ("data", "blocked"),
    [
        ({"artifacts": [{"base64": PNG, "finishReason": "CONTENT_FILTERED"}]}, True),
        ({"choices": [{"message": {"content": ""}, "finish_reason": "content_filter"}]}, True),
        ({"promptFeedback": {"blockReason": "SAFETY"}}, True),
        ({"artifacts": [{"base64": PNG, "finishReason": "SUCCESS"}]}, False),
    ],
)
def test_a_filtered_answer_is_explained(
    client: TestClient, fake: FakeProviders, data: Any, blocked: bool
) -> None:
    fake.on("/v1/chat", httpx.Response(200, json=data))
    reply = send(client).json()
    assert reply["verdict"] == "works"
    assert ("safety filter" in reply["message"]) is blocked
    assert (reply["media_base64"] is None) is blocked


def test_a_retired_model_says_so(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/v1/chat", httpx.Response(410, text="Gone"))
    assert "retired" in send(client).json()["message"]
