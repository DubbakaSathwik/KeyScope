import base64
import hashlib
import logging
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.errors import ERRORS
from app.main import create_app
from app.security import RateLimiter

from .conftest import (
    CODE,
    OWNER_KEY,
    VISITOR_KEY,
    FakeProviders,
    body,
    chat_answer,
    code_of,
    gemini_answer,
    gemini_fail,
    gemini_model,
)


def test_health(client: TestClient, fake: FakeProviders) -> None:
    assert client.get("/health").json() == {"status": "ok"}
    assert fake.requests == []


@pytest.mark.parametrize(
    "change",
    [
        {"api_key": ""},
        {"api_key": "has space"},
        {"api_key": "line\nbreak"},
        {"api_key": "kéy"},
        {"api_key": "k" * 513},
        {"model": "../secrets"},
        {"model": "a..b"},
        {"model": "a//b"},
        {"model": "a?key=1"},
        {"model": "https://evil.example/x"},
        {"model": "a/b"},
        {"model": "m" * 129},
        {"provider": "other"},
        {"base_url": "https://evil.example"},
    ],
)
def test_bad_input_is_refused_and_never_echoed(
    client: TestClient, fake: FakeProviders, change: dict[str, Any]
) -> None:
    response = client.post("/api/v1/scan", json=body() | change)
    assert (response.status_code, code_of(response)) == (422, "invalid_request")
    assert VISITOR_KEY not in response.text
    assert "evil" not in response.text
    assert fake.requests == []


def test_nvidia_name_needs_a_maker(client: TestClient) -> None:
    assert code_of(client.post("/api/v1/scan", json=body(provider="nvidia"))) == "invalid_request"


def test_prompt_limits(client: TestClient, fake: FakeProviders) -> None:
    for prompt in ("", "   ", "x" * 20_001):
        response = client.post("/api/v1/test/text", json=body(prompt=prompt))
        assert response.json()["error"]["message"] == "Check the prompt."
    assert fake.requests == []


def test_broken_json_and_plain_text(client: TestClient, fake: FakeProviders) -> None:
    url = "/api/v1/scan"
    json_type = {"content-type": "application/json"}
    assert code_of(client.post(url, content="{", headers=json_type)) == "invalid_request"
    # A plain-text post is how another website could try to skip the browser's checks.
    plain = client.post(
        url,
        content=httpx.Request("POST", "http://x", json=body()).content,
        headers={"content-type": "text/plain"},
    )
    assert code_of(plain) == "invalid_request"
    assert fake.requests == []


def test_body_limit(client: TestClient) -> None:
    big = b"x" * (6 * 1024 * 1024 + 1)
    for path in ("scan", "test/vision"):
        assert code_of(client.post(f"/api/v1/{path}", content=big)) == "too_large"

    def pieces() -> Iterator[bytes]:
        for _ in range(7):
            yield b"x" * 1024 * 1024

    assert code_of(client.post("/api/v1/scan", content=pieces())) == "too_large"


def test_scan_limit(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/models/", gemini_model("embedContent"))
    results = [client.post("/api/v1/scan", json=body()) for _ in range(7)]
    assert [r.status_code for r in results] == [200] * 6 + [429]
    assert code_of(results[-1]) == "rate_limited"
    assert results[-1].headers["retry-after"] == "60"


def test_page_limit(client: TestClient, fake: FakeProviders) -> None:
    fake.on(":generateContent", gemini_answer())
    sent = body(prompt="Hi")
    results = [client.post("/api/v1/test/text", json=sent).status_code for _ in range(21)]
    assert results == [200] * 20 + [429]


def test_overall_limit_leaves_health_open(client: TestClient) -> None:
    results = [client.get("/api/v1/nope").status_code for _ in range(61)]
    assert results == [404] * 60 + [429]
    assert client.get("/health").status_code == 200


def test_limiter_window_and_memory() -> None:
    now = [0.0]
    limiter = RateLimiter(2, clock=lambda: now[0])
    limiter.add("a")
    limiter.add("a")
    assert limiter.is_full("a")
    assert not limiter.is_full("b")
    now[0] = 60.0
    assert not limiter.is_full("a")
    limiter.MAX_KEYS = 3
    for name in "bcdef":
        limiter.add(name)
    assert len(limiter.hits) == 3


def test_no_secret_in_logs_or_replies(
    client: TestClient, fake: FakeProviders, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)

    def crash(request: httpx.Request) -> httpx.Response:
        raise RuntimeError(f"boom {VISITOR_KEY}")

    fake.on(
        ":generateContent",
        gemini_answer(),
        gemini_fail(400, f"bad {VISITOR_KEY}"),
        httpx.ConnectError(VISITOR_KEY),
        crash,
    )
    fake.on("/chat/completions", httpx.Response(401, text=OWNER_KEY))
    replies = [
        client.post("/api/v1/test/text", json=body(prompt="private words")) for _ in range(4)
    ]
    assert code_of(replies[3]) == "internal"
    head = {"X-Access-Code": CODE}
    replies.append(client.post("/api/v1/helper", json={"question": "Hi"}, headers=head))
    replies.append(client.get(f"/api/v1/{VISITOR_KEY}"))
    seen = caplog.text + "".join(r.text + str(r.headers) for r in replies)
    for secret in (VISITOR_KEY, OWNER_KEY, CODE):
        assert secret not in seen
    assert "private words" not in caplog.text
    assert "unexpected RuntimeError" in caplog.text


def test_keys_go_only_to_their_provider(client: TestClient, fake: FakeProviders) -> None:
    fake.on(":generateContent", gemini_answer())
    client.post("/api/v1/test/text", json=body(prompt="Hi"))
    request = fake.requests[0]
    assert request.url.host == "generativelanguage.googleapis.com"
    assert request.headers["x-goog-api-key"] == VISITOR_KEY
    assert VISITOR_KEY not in str(request.url)
    fake.on("/chat/completions", chat_answer())
    client.post("/api/v1/test/text", json=body(provider="nvidia", model="a/b", prompt="Hi"))
    assert fake.requests[1].url.host == "integrate.api.nvidia.com"


def test_redirects_are_not_followed(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/models/", httpx.Response(302, headers={"location": "https://evil.example"}))
    assert code_of(client.post("/api/v1/scan", json=body())) == "provider_error"
    assert len(fake.requests) == 1


def test_api_headers_and_no_cors(client: TestClient) -> None:
    response = client.get("/health", headers={"origin": "https://evil.example"})
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "access-control-allow-origin" not in response.headers


@pytest.fixture
def site(tmp_path: Path) -> Path:
    folder = tmp_path / "static"
    (folder / "_next/static").mkdir(parents=True)
    (folder / "index.html").write_text(
        '<script src="/a.js"></script><script>boot("é")</script>', "utf-8"
    )
    (folder / "404.html").write_text("Lost page")
    (folder / "_next/static/a.js").write_text("1")
    (tmp_path / "private.txt").write_text("private")
    return folder


def test_website(settings: Settings, site: Path) -> None:
    changed = settings.model_copy(update={"static_dir": site, "app_env": "production"})
    with TestClient(create_app(changed)) as client:
        home = client.get("/")
        digest = base64.b64encode(hashlib.sha256('boot("é")'.encode()).digest()).decode()
        policy = home.headers["content-security-policy"]
        assert f"script-src 'self' 'sha256-{digest}';" in policy
        assert policy.count("sha256") == 1
        assert "strict-transport-security" in home.headers
        assert "immutable" in client.get("/_next/static/a.js").headers["cache-control"]
        missing = client.get("/nope")
        assert (missing.status_code, missing.text) == (404, "Lost page")
        assert "private" not in client.get("/%2e%2e/private.txt").text
        assert code_of(client.get("/api/v1/nope")) == "not_found"
        assert client.get("/docs").status_code == 404
        assert client.get("/openapi.json").status_code == 404


def test_unknown_address_and_method(client: TestClient) -> None:
    assert code_of(client.get("/nope")) == "not_found"
    assert code_of(client.post("/health")) == "not_found"


def test_docs_in_development(client: TestClient) -> None:
    assert client.get("/openapi.json").status_code == 200


def test_settings_rules(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ACCESS_CODE", "short")
    with pytest.raises(ValidationError) as caught:
        Settings(_env_file=None)
    assert "short" not in str(caught.value).replace("too short", "")
    monkeypatch.setenv("ACCESS_CODE", "")
    monkeypatch.setenv("NVIDIA_API_KEY", " key-with-space-around ")
    settings = Settings(_env_file=None)
    assert settings.access_code is None
    assert settings.nvidia_api_key is not None
    assert settings.nvidia_api_key.get_secret_value() == "key-with-space-around"
    monkeypatch.setenv("NVIDIA_API_KEY", "bad\nkey")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_every_error_code_is_documented() -> None:
    text = (Path(__file__).parents[2] / "docs/ARCHITECTURE.md").read_text("utf-8")
    for code, (status, _) in ERRORS.items():
        assert f"| {code} | {status} |" in text
