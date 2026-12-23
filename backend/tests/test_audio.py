import base64
import io
import wave
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.providers.base import audio_type, to_wav

from .conftest import (
    FakeProviders,
    body,
    code_of,
    gemini_answer,
    gemini_fail,
    gemini_model,
)

WAV = to_wav(bytes(400), 8_000)
SPEECH = "gemini-3.8-flash-tts"


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def spoken(data: str, kind: str) -> httpx.Response:
    parts = [{"inlineData": {"mimeType": kind, "data": data}}]
    return httpx.Response(200, json={"candidates": [{"content": {"parts": parts}}]})


def audio_of(client: TestClient, **extra: Any) -> Any:
    found = client.post("/api/v1/scan", json=body(**extra)).json()["capabilities"]
    return next(item for item in found if item["id"] == "audio")


def speak(client: TestClient, **extra: Any) -> httpx.Response:
    sent = {"model": SPEECH, "prompt": "Welcome.", **extra}
    reply: httpx.Response = client.post("/api/v1/test/speech", json=body(**sent))
    return reply


def test_scanning_a_speech_model_opens_the_audio_page_without_making_speech(
    client: TestClient, fake: FakeProviders
) -> None:
    fake.on("/models/", gemini_model("generateContent"))
    audio = audio_of(client, model=SPEECH)
    assert (audio["status"], audio["mode"]) == ("not_verified", "speak")
    assert [request.method for request in fake.requests] == ["GET"]


def test_scanning_a_text_model_checks_recordings(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/models/", gemini_model("generateContent"))

    def only_pictures(request: httpx.Request) -> httpx.Response:
        return gemini_fail(400) if b"audio/wav" in request.content else gemini_answer()

    fake.on(":generateContent", only_pictures)
    audio = audio_of(client)
    assert (audio["status"], audio["mode"]) == ("not_supported", "listen")
    fake.on(":generateContent", gemini_answer())
    assert audio_of(client)["status"] == "supported"


def test_music_models_are_left_for_later(client: TestClient, fake: FakeProviders) -> None:
    fake.on("/models/", gemini_model("generateContent"))
    assert audio_of(client, model="lyria-3")["status"] == "coming_later"


@pytest.mark.parametrize(
    ("kind", "rate", "channels"),
    [
        ("audio/L16;codec=pcm;rate=24000", 24_000, 1),
        ("audio/pcm; rate=16000; channels=2", 16_000, 2),
        ("audio/l16", 24_000, 1),
    ],
)
def test_raw_samples_become_a_playable_file(
    client: TestClient, fake: FakeProviders, kind: str, rate: int, channels: int
) -> None:
    fake.on(":generateContent", spoken(b64(b"\x01\x02" * 100), kind))
    reply = speak(client, voice="Puck").json()
    assert reply["mime_type"] == "audio/wav"
    with wave.open(io.BytesIO(base64.b64decode(reply["audio_base64"]))) as file:
        assert (file.getframerate(), file.getnchannels()) == (rate, channels)
        assert file.readframes(200) == b"\x01\x02" * 100
    config = fake.body()["generationConfig"]
    assert config["responseModalities"] == ["AUDIO"]
    assert "Puck" in str(config["speechConfig"])


def test_ready_made_files_pass_through(client: TestClient, fake: FakeProviders) -> None:
    fake.on(":generateContent", spoken(b64(WAV), "audio/wav"))
    assert speak(client).json()["audio_base64"] == b64(WAV)


@pytest.mark.parametrize(
    ("reply", "code"),
    [
        (spoken("not base64!", "audio/L16"), "provider_error"),
        (spoken(b64(b"<html>"), "text/html"), "provider_error"),
        (gemini_answer("Only text"), "provider_error"),
        (gemini_answer("", "SAFETY"), "content_blocked"),
        (gemini_fail(429, "limit: 0"), "needs_paid_plan"),
    ],
)
def test_failed_speech(
    client: TestClient, fake: FakeProviders, reply: httpx.Response, code: str
) -> None:
    fake.on(":generateContent", reply)
    assert code_of(speak(client)) == code


@pytest.mark.parametrize("extra", [{"voice": "Nobody"}, {"prompt": "x" * 1_001}, {"prompt": " "}])
def test_bad_speech_requests_send_nothing(
    client: TestClient, fake: FakeProviders, extra: dict[str, str]
) -> None:
    assert code_of(speak(client, **extra)) == "invalid_request"
    assert fake.requests == []


def test_a_recording_is_sent_with_the_question(client: TestClient, fake: FakeProviders) -> None:
    fake.on(":generateContent", gemini_answer("Hello there."))
    sent = body(prompt="Write it down.", audio_base64=b64(WAV), mime_type="audio/wav")
    assert client.post("/api/v1/test/listen", json=sent).json()["text"] == "Hello there."
    parts = fake.body()["contents"][0]["parts"]
    assert parts[0]["inlineData"] == {"mimeType": "audio/wav", "data": b64(WAV)}
    assert parts[1] == {"text": "Write it down."}


@pytest.mark.parametrize(
    ("data", "kind"),
    [(b64(b"<html>"), "audio/wav"), (b64(WAV), "audio/mpeg"), ("%%%", "audio/wav")],
)
def test_files_that_are_not_recordings_are_refused(
    client: TestClient, fake: FakeProviders, data: str, kind: str
) -> None:
    sent = body(prompt="Hi", audio_base64=data, mime_type=kind)
    assert code_of(client.post("/api/v1/test/listen", json=sent)) == "invalid_request"
    assert fake.requests == []


def test_nvidia_has_no_audio_page(client: TestClient, fake: FakeProviders) -> None:
    nvidia = {"provider": "nvidia", "model": "maker/model", "prompt": "Hi"}
    assert code_of(speak(client, **nvidia)) == "unsupported"
    sent = body(**nvidia, audio_base64=b64(WAV), mime_type="audio/wav")
    assert code_of(client.post("/api/v1/test/listen", json=sent)) == "unsupported"
    assert fake.requests == []


@pytest.mark.parametrize(
    ("start", "kind"),
    [
        (b"ID3\x04", "audio/mpeg"),
        (b"\xff\xfb\x90", "audio/mpeg"),
        (b"\xff\xf1\x50", None),
        (b"OggS", "audio/ogg"),
        (b"fLaC", "audio/flac"),
        (b"\0\0\0\x20ftypM4A ", "audio/mp4"),
        (b"", None),
    ],
)
def test_recordings_are_known_by_their_first_bytes(start: bytes, kind: str | None) -> None:
    assert audio_type(start) == kind


def test_gemini_models_are_listed_by_what_they_do(client: TestClient, fake: FakeProviders) -> None:
    names = {
        "gemini-3.8-flash": "text",
        SPEECH: "speech",
        "gemini-3.1-flash-image": "image",
        "lyria-3": "other",
    }
    listed = [
        {"name": f"models/{name}", "supportedGenerationMethods": ["generateContent"]}
        for name in names
    ]
    listed.append({"name": "models/embed", "supportedGenerationMethods": ["embedContent"]})
    fake.on("/models?", httpx.Response(200, json={"models": listed}))
    sent = {key: value for key, value in body().items() if key != "model"}
    found = client.post("/api/v1/models", json=sent).json()["models"]
    assert {item["id"]: item["kind"] for item in found} == names
    fake.on("/models?", gemini_fail(400, reason="API_KEY_INVALID"))
    assert code_of(client.post("/api/v1/models", json=sent)) == "invalid_key"


def test_nvidia_models_are_listed(client: TestClient, fake: FakeProviders) -> None:
    items = [{"id": "z/chat"}, {"id": "a/embed-1"}, {"id": "z/chat"}, {}]
    fake.on("/models", httpx.Response(200, json={"data": items}))
    sent = {"provider": "nvidia", "api_key": "nvapi-x"}
    found = client.post("/api/v1/models", json=sent).json()["models"]
    assert [(item["id"], item["kind"]) for item in found] == [
        ("a/embed-1", "other"),
        ("z/chat", "text"),
    ]
    fake.on("/models", httpx.Response(503))
    assert code_of(client.post("/api/v1/models", json=sent)) == "provider_error"
