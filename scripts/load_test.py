"""Simulate many visitors at once. Only for a local server that uses the stand-in provider.

From backend/:  uv run python ../scripts/load_test.py http://127.0.0.1:10000 60 x-visitor
"""

import asyncio
import base64
import collections
import sys
import time
from typing import Any

import httpx

URL, VISITORS, HEADER = sys.argv[1], int(sys.argv[2]), sys.argv[3]
if "127.0.0.1" not in URL and "localhost" not in URL:
    sys.exit("Local servers only.")

KEY = {"provider": "gemini", "api_key": "AIza-load", "model": "gemini-demo"}
PHOTO = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\0" * (4 * 1024 * 1024 - 8)).decode()


async def main() -> None:
    limits = httpx.Limits(max_connections=VISITORS)
    async with httpx.AsyncClient(base_url=URL, timeout=120, limits=limits) as http:

        async def stage(name: str, method: str, path: str, body: Any = None) -> None:
            times: list[float] = []
            seen: collections.Counter[str] = collections.Counter()

            async def one(visitor: int) -> None:
                started = time.monotonic()
                try:
                    reply = await http.request(
                        method, path, json=body, headers={HEADER: f"visitor-{visitor}"}
                    )
                    seen[str(reply.status_code)] += 1
                except httpx.HTTPError as error:
                    seen[type(error).__name__] += 1
                times.append(time.monotonic() - started)

            await asyncio.gather(*(one(visitor) for visitor in range(VISITORS)))
            times.sort()
            middle, slowest = times[len(times) // 2], times[-1]
            print(f"{name:8} middle {middle:5.1f}s  slowest {slowest:5.1f}s  {dict(seen)}")

        await stage("page", "GET", "/")
        await stage("scan", "POST", "/api/v1/scan", KEY)
        await stage("text", "POST", "/api/v1/test/text", {**KEY, "prompt": "Hello"})
        photo = {**KEY, "prompt": "What is this?", "image_base64": PHOTO, "mime_type": "image/png"}
        await stage("photo", "POST", "/api/v1/test/vision", photo)
        await stage("health", "GET", "/health")


asyncio.run(main())
