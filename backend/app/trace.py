"""A record of the provider calls made for one visitor request, shown in the Error panel.

Only calls made with the visitor's own key are recorded, never the judge's or helper's.
The key is removed from everything before it is kept, and nothing is stored or logged.
"""

import json
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any

import httpx

from .schemas import ProviderCall

HIDDEN = "[key hidden]"
MAX_TEXT = 300
MAX_REPLY = 256 * 1024

_calls: ContextVar[tuple[list[ProviderCall], str] | None] = ContextVar("calls", default=None)


@contextmanager
def recording(calls: list[ProviderCall], key: str) -> Iterator[None]:
    token = _calls.set((calls, key))
    try:
        yield
    finally:
        _calls.reset(token)


def record(
    method: str, url: str, sent: Any, reply: httpx.Response | None, problem: str, elapsed_ms: int
) -> None:
    if not (current := _calls.get()):
        return
    calls, key = current
    calls.append(
        ProviderCall(
            method=method,
            url=_clean(url, key),
            sent=_show(sent, key) if sent is not None else "",
            status=reply.status_code if reply is not None else None,
            reply=_reply(reply, key) if reply is not None else problem,
            elapsed_ms=elapsed_ms,
        )
    )


def _reply(reply: httpx.Response, key: str) -> str:
    size = len(reply.content)
    if size > MAX_REPLY:
        return f"({size:,} bytes, too large to show)"
    try:
        return _show(reply.json(), key)
    except ValueError:
        return _clean(reply.text, key)


def _show(value: Any, key: str) -> str:
    return json.dumps(_shorten(value, key), ensure_ascii=False, indent=2)


def _shorten(value: Any, key: str) -> Any:
    if isinstance(value, dict):
        return {_clean(str(name), key): _shorten(item, key) for name, item in value.items()}
    if isinstance(value, list):
        kept = [_shorten(item, key) for item in value[:20]]
        return [*kept, f"({len(value) - 20} more)"] if len(value) > 20 else kept
    return _clean(value, key) if isinstance(value, str) else value


def _clean(text: str, key: str) -> str:
    """Hide the key first, then shorten, so that part of a key can never be left behind."""
    shown = text[: MAX_TEXT + len(key)].replace(key, HIDDEN)
    if len(text) <= MAX_TEXT:
        return shown
    return f"{shown[:MAX_TEXT]}... ({len(text):,} characters)"
