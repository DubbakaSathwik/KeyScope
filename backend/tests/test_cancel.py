import asyncio
import json

import httpx
from starlette.types import Message

from app.config import Settings
from app.main import create_app

from .conftest import body


def test_cancelling_stops_the_provider_call(settings: Settings) -> None:
    async def run() -> tuple[bool, int]:
        started, stopped = asyncio.Event(), False

        async def slow(_: httpx.Request) -> httpx.Response:
            nonlocal stopped
            started.set()
            try:
                await asyncio.sleep(30)
            except asyncio.CancelledError:
                stopped = True
                raise
            raise AssertionError("was not cancelled")

        app = create_app(settings, httpx.MockTransport(slow))
        sent = json.dumps(body(prompt="Hi")).encode()
        messages: list[Message] = [{"type": "http.request", "body": sent, "more_body": False}]

        async def receive() -> Message:
            if messages:
                return messages.pop()
            await started.wait()
            return {"type": "http.disconnect"}

        statuses: list[int] = []

        async def send(message: Message) -> None:
            if message["type"] == "http.response.start":
                statuses.append(message["status"])

        scope = {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/test/text",
            "raw_path": b"/api/v1/test/text",
            "query_string": b"",
            "headers": [(b"content-type", b"application/json")],
            "client": ("test", 1),
        }
        await asyncio.wait_for(app(scope, receive, send), 5)
        return stopped, statuses[0]

    assert asyncio.run(run()) == (True, 422)
