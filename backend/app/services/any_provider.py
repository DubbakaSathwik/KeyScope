"""Tests a key with any provider, using an address and message format the visitor gives.

The address comes from a visitor, so it is treated as hostile: public https sites only, reached
at the exact network address that was checked, with no redirects and a limited reply size.
"""

import asyncio
import base64
import binascii
import ipaddress
import json
import re
import socket
import time
from http.cookiejar import CookieJar, DefaultCookiePolicy
from typing import Any, NamedTuple
from urllib.parse import quote, urlsplit

import httpx

from ..errors import AppError
from ..providers.base import Media, audio_type, image_type
from ..schemas import KEY_MARK, AnyRequest, Verdict
from ..trace import HIDDEN, record

MAX_REPLY = 8 * 1024 * 1024
HOST = re.compile(r"(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]")
# Set by the connection itself, or able to confuse it.
OWN_HEADERS = {
    "accept-encoding",
    "connection",
    "content-length",
    "cookie",
    "expect",
    "host",
    "keep-alive",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
}
BAD_KEY = re.compile(
    r"api[_ -]?key[^.]{0,40}\b(invalid|not valid|incorrect|expired|missing)"
    r"|\b(invalid|incorrect|expired|missing)\b[^.]{0,30}\b(api[_ -]?key|token|credentials?)\b"
    r"|unauthori[sz]ed|unauthenticated|authentication",
    re.I,
)
NO_CREDIT = re.compile(r"insufficient|billing|credits?\b|quota|payment|balance", re.I)
# How providers say that their safety filter stopped an answer.
ENDING = re.compile(r"^(finish|stop|block)_?reason$", re.I)
FILTERED = re.compile(r"filter|safety|prohibited|blocked|moderat|refusal", re.I)
MEDIA_START = ("iVBORw0KGgo", "/9j/", "UklGR", "SUQz", "T2dnUw", "ZkxhQ")
MEDIA_LINK = re.compile(r"\.(png|jpe?g|webp|gif|mp3|wav|ogg|flac|m4a|mp4|webm)$", re.I)
MEDIA_NAME = re.compile(r"url|image|video|audio|output", re.I)
# Where providers put their answer, in the order to look.
ANSWER = (
    "choices",
    "candidates",
    "message",
    "output_text",
    "output",
    "content",
    "parts",
    "text",
    "result",
    "response",
    "generated_text",
    "answer",
)


class Outcome(NamedTuple):
    verdict: Verdict
    message: str
    status: int
    text: str
    media: Media | None
    links: list[str]


def direct_client(transport: httpx.AsyncBaseTransport | None = None) -> httpx.AsyncClient:
    """Keeps no cookies or open connections, so nothing passes from one visitor to another."""
    return httpx.AsyncClient(
        transport=transport,
        follow_redirects=False,
        trust_env=False,
        limits=httpx.Limits(max_connections=20, max_keepalive_connections=0),
        cookies=CookieJar(DefaultCookiePolicy(allowed_domains=[])),
    )


async def find_address(host: str) -> str:
    """The site's network address. Refused if any of its addresses is not public."""
    try:
        found = await asyncio.get_running_loop().getaddrinfo(
            host, 443, family=socket.AF_INET, type=socket.SOCK_STREAM
        )
    except (OSError, UnicodeError) as error:
        reason = str(error) or type(error).__name__
        raise AppError(
            "provider_error",
            f"Keyscope could not look up {host}, so nothing was sent. Check the name, then this "
            f"computer's internet connection, DNS or VPN. ({reason})",
        ) from None
    addresses = [ipaddress.ip_address(item[4][0]) for item in found]
    if not addresses or any(not item.is_global or item.is_multicast for item in addresses):
        raise AppError("invalid_request", "Only public https addresses can be tested.")
    return str(addresses[0])


def _split(url: str) -> tuple[str, str]:
    """The host, and everything after it."""
    try:
        parts = urlsplit(url)
        host, port = (parts.hostname or "").rstrip("."), parts.port
    except ValueError:
        host, port, parts = "", None, urlsplit("")
    if (
        parts.scheme != "https"
        or parts.username is not None
        or port not in (None, 443)
        or not HOST.fullmatch(host)
    ):
        raise AppError("invalid_request", "Only public https addresses can be tested.")
    return host, (parts.path or "/") + (f"?{parts.query}" if parts.query else "")


async def try_key(http: httpx.AsyncClient, body: AnyRequest, limit: float) -> Outcome:
    key = body.api_key.get_secret_value()
    host, rest = _split(body.url)
    headers = {
        name: value.replace(KEY_MARK, key)
        for name, value in body.headers.items()
        if name.lower() not in OWN_HEADERS and not name.lower().startswith("proxy-")
    }
    headers = {"User-Agent": "Keyscope"} | headers
    headers |= {"Host": host, "Accept-Encoding": "identity"}
    content = None
    if body.body is not None:
        content = json.dumps(body.body).replace(KEY_MARK, json.dumps(key)[1:-1])
        if not any(name.lower() == "content-type" for name in headers):
            headers["Content-Type"] = "application/json"

    started, reply, problem = time.monotonic(), None, "Cancelled before the provider replied."
    try:
        async with asyncio.timeout(limit):
            address = await find_address(host)
            async with http.stream(
                body.method,
                f"https://{address}{rest.replace(KEY_MARK, quote(key, safe=''))}",
                headers=headers,
                content=content,
                timeout=limit,
                extensions={"sni_hostname": host},  # The certificate must match the name.
            ) as response:
                data = await _read(response)
                kind = response.headers.get("content-type", "")
                reply = httpx.Response(
                    response.status_code, headers={"content-type": kind}, content=data
                )
    except AppError as error:
        problem = error.message
        raise
    except (TimeoutError, httpx.TimeoutException):
        problem = f"No reply within {limit:g} seconds."
        raise AppError("provider_timeout") from None
    except httpx.InvalidURL:
        problem = "The address is not valid."
        raise AppError("invalid_request", problem) from None
    except httpx.HTTPError as error:
        problem = f"The connection failed ({type(error).__name__})."
        raise AppError("provider_error", f"{host} could not be reached.") from None
    finally:
        sent = {"headers": dict(body.headers), "body": body.body}
        sent = json.loads(json.dumps(sent).replace(KEY_MARK, HIDDEN))
        elapsed = round((time.monotonic() - started) * 1000)
        record(body.method, body.url.replace(KEY_MARK, HIDDEN), sent, reply, problem, elapsed)
    return _judge(reply, asked=body.body is not None)


async def _read(response: httpx.Response) -> bytes:
    if response.headers.get("content-encoding", "identity") != "identity":
        return b"(The reply was compressed, so it cannot be shown.)"
    data = bytearray()
    async for piece in response.aiter_bytes():
        data += piece
        if len(data) > MAX_REPLY:
            return b"(The reply is too large to show.)"
    return bytes(data)


def _judge(reply: httpx.Response, asked: bool) -> Outcome:
    status, raw = reply.status_code, reply.content
    try:
        data: Any = reply.json()
    except (ValueError, RecursionError):
        data = None
    said = raw[:4000].decode("utf-8", "replace")
    failed = isinstance(data, dict) and (data.get("success") is False or bool(data.get("error")))
    if 200 <= status < 300 and not failed:
        found = _file(raw) or next((m for _, s in _strings(data) if (m := _media(s))), None)
        text = _words(data) if data is not None else ("" if found else said)
        if any(ENDING.search(name) and FILTERED.search(s) for name, s in _strings(data)):
            # A filtered picture often comes back plain black, so it is not shown.
            message = "The key works, but the provider's safety filter blocked this answer."
            message += " Some filters block harmless messages too. Try another message or model."
            return Outcome("works", message, status, text.strip()[:40_000], None, [])
        return Outcome(
            "works" if asked else "unclear",
            "The provider accepted this key and answered."
            if asked
            else "The provider answered, but it may show this to anyone. Use a chat example.",
            status,
            text.strip()[:40_000],
            found,
            _links(data),
        )
    verdict, message = _refusal(status, said)
    return Outcome(verdict, message, status, "", None, [])


def _refusal(status: int, said: str) -> tuple[Verdict, str]:
    if status in (402, 429) or (status != 401 and status < 500 and NO_CREDIT.search(said)):
        return "no_quota", "The key looks right, but it has no quota or credit left for this."
    if status in (401, 403) or (status < 500 and BAD_KEY.search(said)):
        return "refused", "The provider did not accept this key, or it may not use this model."
    if 300 <= status < 400:
        return "unclear", "This address has moved. Copy a newer example from the provider."
    if status == 404:
        return "unclear", "The provider does not know this address or model. Check both."
    if status == 410:
        return "unclear", "The provider has retired this model or address. Choose a newer model."
    if status >= 500:
        return "unclear", "The provider had a problem. Try again in a moment."
    return "unclear", "The provider did not accept the request. Check the model and the example."


def _strings(data: Any) -> list[tuple[str, str]]:
    """Every text in the reply, with the name it was under."""
    found, waiting = [], [("", data)]
    while waiting:
        name, value = waiting.pop()
        if isinstance(value, str):
            found.append((name, value))
        elif isinstance(value, dict):
            waiting += reversed([(str(key), item) for key, item in value.items()])
        elif isinstance(value, list):
            waiting += reversed([(name, item) for item in value])
    return found


def _file(data: bytes) -> Media | None:
    kind = image_type(data) or audio_type(data)
    return Media(base64.b64encode(data).decode(), kind) if kind else None


def _media(text: str) -> Media | None:
    encoded = text.split(";base64,", 1)[-1] if text.startswith("data:") else text
    if not encoded.startswith(MEDIA_START):
        return None
    try:
        return _file(base64.b64decode(encoded))
    except (binascii.Error, ValueError):
        return None


def _links(data: Any) -> list[str]:
    found = [
        text
        for name, text in _strings(data)
        if text.startswith("https://")
        and len(text) < 3000
        and not re.search(r"\s", text)
        and (MEDIA_NAME.search(name) or MEDIA_LINK.search(text.split("?")[0]))
    ]
    return list(dict.fromkeys(found))[:4]


def _words(value: Any, depth: int = 0) -> str:
    if isinstance(value, str):
        return "" if value.startswith(("data:", *MEDIA_START)) else value
    if depth > 12:
        return ""
    if isinstance(value, list):
        return "".join(_words(item, depth + 1) for item in value)
    if isinstance(value, dict) and not value.get("thought"):
        for name in ANSWER:
            if name in value and (text := _words(value[name], depth + 1)):
                return text
    return ""
