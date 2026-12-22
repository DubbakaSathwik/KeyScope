import asyncio

import pytest
from starlette.types import Message, Receive, Scope, Send

from app import security
from app.errors import AppError
from app.security import ImageSlots, Limits, ProtectionMiddleware


def test_only_a_few_images_run_at_once_and_the_rest_follow() -> None:
    async def run() -> int:
        slots, running, most = ImageSlots(total=2), 0, 0

        async def one(visitor: int) -> None:
            nonlocal running, most
            async with slots.hold(str(visitor)):
                running += 1
                most = max(most, running)
                await asyncio.sleep(0.01)
                running -= 1

        await asyncio.gather(*(one(visitor) for visitor in range(10)))
        assert not slots.visitors
        return most

    assert asyncio.run(run()) == 2


def test_waiting_ends_and_one_visitor_cannot_take_every_place() -> None:
    async def run() -> None:
        slots = ImageSlots(total=1, per_visitor=1, wait=0.01)
        async with slots.hold("a"):
            for visitor, words in (("a", "still running"), ("b", "Many images")):
                with pytest.raises(AppError, match="rate_limited") as caught:
                    async with slots.hold(visitor):
                        pass
                assert words in caught.value.message
        async with slots.hold("b"):
            pass
        assert not slots.visitors

    asyncio.run(run())


def test_stalled_upload_is_dropped_and_missing_header_is_logged(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setattr(security, "BODY_TIMEOUT", 0.01)

    async def run() -> list[int]:
        async def never(_: Scope, __: Receive, ___: Send) -> None:
            raise AssertionError("must not be reached")

        async def stalled() -> Message:
            await asyncio.sleep(5)
            raise AssertionError("must not be reached")

        statuses: list[int] = []

        async def send(message: Message) -> None:
            if message["type"] == "http.response.start":
                statuses.append(message["status"])

        app = ProtectionMiddleware(never, Limits(), "cf-connecting-ip", "", False, set())
        scope: Scope = {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/test/vision",
            "headers": [],
            "client": ("proxy", 1),
        }
        await app(scope, stalled, send)
        await app(scope, stalled, send)
        return statuses

    assert asyncio.run(run()) == [422, 422]
    assert caplog.text.count("TRUSTED_IP_HEADER is set") == 1
