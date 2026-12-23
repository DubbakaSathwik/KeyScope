"""Rate limits, request size limits, security headers and safe request logging."""

import asyncio
import base64
import hashlib
import hmac
import logging
import re
import time
from collections import Counter, deque
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Request
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .errors import AppError

log = logging.getLogger("keyscope")

MAX_BODY = 384 * 1024
MAX_FILE_BODY = 6 * 1024 * 1024
BODY_TIMEOUT = 60.0
FILE_PATHS = {f"/api/v1/test/{name}" for name in ("vision", "image", "speech", "listen", "any")}
WINDOW = 60.0


class RateLimiter:
    """Sliding one-minute window, held in memory. Correct for one worker."""

    MAX_KEYS = 10_000

    def __init__(self, limit: int, clock: Callable[[], float] = time.monotonic) -> None:
        self.limit = limit
        self.clock = clock
        self.hits: dict[str, deque[float]] = {}

    def _recent(self, key: str) -> deque[float]:
        cutoff = self.clock() - WINDOW
        hits = self.hits.get(key, deque())
        while hits and hits[0] <= cutoff:
            hits.popleft()
        return hits

    def is_full(self, key: str) -> bool:
        return len(self._recent(key)) >= self.limit

    def add(self, key: str) -> None:
        hits = self._recent(key)
        hits.append(self.clock())
        self.hits[key] = hits
        if len(self.hits) > self.MAX_KEYS:
            self._shrink()

    def _shrink(self) -> None:
        for key in list(self.hits):
            if not self._recent(key):
                del self.hits[key]
        while len(self.hits) > self.MAX_KEYS:
            del self.hits[next(iter(self.hits))]

    def check(self, key: str) -> None:
        if self.is_full(key):
            raise AppError("rate_limited")
        self.add(key)


class Limits:
    def __init__(self) -> None:
        self.api = RateLimiter(60)
        self.scan = RateLimiter(6)
        self.test = RateLimiter(20)
        self.owner_key = RateLimiter(10)
        self.owner_key_total = RateLimiter(30)
        self.wrong_code = RateLimiter(5)


class FileSlots:
    """Images and audio are held in memory while a provider works, so only a few may run at once.

    The rest wait before their upload is read. Without this, many large photos at the
    same moment exhaust a small server's memory and stop it for everyone.
    """

    def __init__(self, total: int = 4, per_visitor: int = 2, wait: float = 30) -> None:
        self.free = asyncio.Semaphore(total)
        self.per_visitor = per_visitor
        self.wait = wait
        self.visitors: Counter[str] = Counter()

    @asynccontextmanager
    async def hold(self, visitor: str) -> AsyncIterator[None]:
        if self.visitors[visitor] >= self.per_visitor:
            raise AppError("rate_limited", "Your last requests are still running. Wait for them.")
        self.visitors[visitor] += 1
        try:
            try:
                await asyncio.wait_for(self.free.acquire(), self.wait)
            except TimeoutError:
                raise AppError(
                    "rate_limited", "Many large requests are running. Try again in a minute."
                ) from None
            try:
                yield
            finally:
                self.free.release()
        finally:
            self.visitors[visitor] -= 1
            if not self.visitors[visitor]:
                del self.visitors[visitor]


def visitor_address(scope: Scope, trusted_header: str) -> str:
    if trusted_header and (value := Headers(scope=scope).get(trusted_header)):
        return value.strip()[:64]
    client = scope.get("client")
    return str(client[0]) if client else "unknown"


def require_access(request: Request) -> None:
    """Check the access code, then the limits that protect the owner's key."""
    state = request.app.state
    if not state.settings.nvidia_api_key or not state.settings.access_code:
        raise AppError("judge_unavailable")
    address = visitor_address(request.scope, state.settings.trusted_ip_header)
    limits: Limits = state.limits
    if limits.wrong_code.is_full(address):
        raise AppError("rate_limited", "Too many wrong codes. Wait a minute and try again.")
    given = request.headers.get("x-access-code", "")
    if not given:
        raise AppError("access_denied", "Enter the access code to use this.")
    expected = state.settings.access_code.get_secret_value()
    if not hmac.compare_digest(given.encode(), expected.encode()):
        limits.wrong_code.add(address)
        log.warning("wrong access code")
        raise AppError("access_denied")


def limit_owner_key(request: Request) -> None:
    state = request.app.state
    limits: Limits = state.limits
    limits.owner_key.check(visitor_address(request.scope, state.settings.trusted_ip_header))
    if limits.owner_key_total.is_full("all"):
        raise AppError("rate_limited", "The judge is busy. Wait a minute and try again.")
    limits.owner_key_total.add("all")


INLINE_SCRIPT = re.compile(r"<script(?![^>]*\ssrc=)[^>]*>(.*?)</script>", re.S | re.I)


def site_policy(static_dir: Path) -> str:
    """Content policy that allows only the site's own scripts.

    A static Next.js export contains inline scripts, so each one is allowed by its hash.
    """
    hashes: set[str] = set()
    for page in static_dir.rglob("*.html"):
        for script in INLINE_SCRIPT.findall(page.read_text("utf-8")):
            digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
            hashes.add(f"'sha256-{digest}'")
    scripts = " ".join(["'self'", *sorted(hashes)])
    return (
        f"default-src 'none'; script-src {scripts}; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob:; media-src data:; font-src 'self'; connect-src 'self'; "
        "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    )


class ProtectionMiddleware:
    """Wraps the whole app: limits, body size, headers, logging and a last-resort error."""

    def __init__(
        self,
        app: ASGIApp,
        limits: Limits,
        trusted_header: str,
        policy: str,
        production: bool,
        known_paths: set[str],
    ) -> None:
        self.app = app
        self.limits = limits
        self.trusted_header = trusted_header
        self.policy = policy
        self.production = production
        self.known_paths = known_paths
        self.files = FileSlots()
        self.warned = False

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path: str = scope["path"]
        is_api = path.startswith("/api/")
        started = time.monotonic()
        status = 0

        async def send_with_headers(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                self._add_headers(MutableHeaders(scope=message), path, is_api)
            await send(message)

        try:
            if is_api:
                visitor = visitor_address(scope, self.trusted_header)
                self._warn_if_untrusted(scope)
                self.limits.api.check(visitor)
                if path in FILE_PATHS:
                    async with self.files.hold(visitor):
                        receive = await self._read_body(scope, receive, MAX_FILE_BODY)
                        await self.app(scope, receive, send_with_headers)
                    return
                receive = await self._read_body(scope, receive, MAX_BODY)
            await self.app(scope, receive, send_with_headers)
        except AppError as error:
            await error.response()(scope, receive, send_with_headers)
        except Exception as error:
            # Only the type and place are logged: messages could contain visitor data.
            log.error("unexpected %s at %s", type(error).__name__, _place(error))
            if status:
                raise RuntimeError("response already started") from None
            await AppError("internal").response()(scope, receive, send_with_headers)
        finally:
            if is_api:
                elapsed = int((time.monotonic() - started) * 1000)
                shown = path if path in self.known_paths else "(unknown path)"
                log.info("%s %s %s %sms", scope["method"], shown, status, elapsed)

    def _warn_if_untrusted(self, scope: Scope) -> None:
        """Without the header every visitor shares one address, and so one set of limits."""
        if (
            self.trusted_header
            and not self.warned
            and self.trusted_header not in Headers(scope=scope)
        ):
            self.warned = True
            log.warning("TRUSTED_IP_HEADER is set but a request came without it")

    async def _read_body(self, scope: Scope, receive: Receive, limit: int) -> Receive:
        length = Headers(scope=scope).get("content-length", "")
        if length.isdigit() and int(length) > limit:
            raise AppError("too_large")
        body = bytearray()
        more = True
        try:
            async with asyncio.timeout(BODY_TIMEOUT):
                while more:
                    message = await receive()
                    if message["type"] == "http.disconnect":
                        break
                    body += message.get("body", b"")
                    if len(body) > limit:
                        raise AppError("too_large")
                    more = message.get("more_body", False)
        except TimeoutError:
            raise AppError("invalid_request", "The upload took too long. Try again.") from None
        whole: list[bytes] = [bytes(body)]
        del body

        async def replay() -> Message:
            if not whole:
                return await receive()
            return {"type": "http.request", "body": whole.pop(), "more_body": False}

        return replay

    def _add_headers(self, headers: MutableHeaders, path: str, is_api: bool) -> None:
        headers["X-Content-Type-Options"] = "nosniff"
        headers["Referrer-Policy"] = "no-referrer"
        headers["X-Frame-Options"] = "DENY"
        headers["Cross-Origin-Opener-Policy"] = "same-origin"
        headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if self.production:
            headers["Strict-Transport-Security"] = "max-age=31536000"
        if is_api or path == "/health":
            headers["Cache-Control"] = "no-store"
            headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        elif path.startswith("/_next/static/"):
            headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            headers["Cache-Control"] = "no-cache"
        if not is_api and path not in ("/health", "/docs"):
            headers["Content-Security-Policy"] = self.policy


def _place(error: Exception) -> str:
    trace = error.__traceback__
    while trace and trace.tb_next:
        trace = trace.tb_next
    return f"{Path(trace.tb_frame.f_code.co_filename).name}:{trace.tb_lineno}" if trace else "?"
