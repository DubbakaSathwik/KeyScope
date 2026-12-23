"""Find out what a model can do, using as few and as cheap calls as possible."""

import asyncio
from typing import get_args

from ..errors import AppError
from ..providers.base import AUDIO_ONLY, PROBE_AUDIO, PROBE_IMAGE, Media, Provider
from ..schemas import Capability, CapabilityId, Status

OK = "Ready to test."
NOT_SUPPORTED = "Not supported by this model."
PAID = "Needs a paid plan with your provider."
SPEECH_UNTRIED = "Not tried yet, because making speech can cost money."
UNCHECKED = "Not checked, because text needs a paid plan."
LATER = "Coming later. Keyscope does not test this yet."
IMAGE_UNTRIED = "Not tried yet, because making an image can cost money."
IMAGE_UNTRIED_KEY = f"{IMAGE_UNTRIED} Your key is checked when you run it."
UNSURE = "The check did not finish. You can still try it."

LATER_IDS: tuple[CapabilityId, ...] = ("videogen", "videoan", "pdf", "tools")
ORDER: tuple[CapabilityId, ...] = get_args(CapabilityId)


async def scan(provider: Provider, key: str, model: str) -> tuple[str, list[Capability]]:
    info = await provider.describe(key, model)
    found: dict[CapabilityId, tuple[Status, str]] = {
        "text": ("not_supported", NOT_SUPPORTED),
        "chat": ("not_supported", NOT_SUPPORTED),
        "vision": ("not_supported", NOT_SUPPORTED),
        "imagegen": ("not_supported", NOT_SUPPORTED),
    }
    audio: tuple[Status, str] = ("not_supported", NOT_SUPPORTED)
    speaks = info.speaks
    if info.makes_images:
        # A text probe could make a billable image, so nothing is sent.
        untried = IMAGE_UNTRIED_KEY if provider.label == "NVIDIA" else IMAGE_UNTRIED
        found["imagegen"] = ("not_verified", untried)
    elif info.makes_audio:
        found["text"] = ("not_supported", AUDIO_ONLY)
        audio = ("coming_later", LATER)
    elif info.can_chat:
        found["text"] = await _check_text(provider, key, model)
        status, reason = found["text"]
        if status == "supported":
            found["vision"], audio = await asyncio.gather(
                _check_media(provider, key, model, Media(PROBE_IMAGE, "image/png")),
                _check_media(provider, key, model, Media(PROBE_AUDIO, "audio/wav")),
            )
        elif status == "needs_paid_plan":
            found["vision"] = audio = ("not_verified", UNCHECKED)
        speaks = reason == AUDIO_ONLY
    if speaks:
        audio = ("not_verified", SPEECH_UNTRIED)
    if not provider.takes_audio:
        audio = ("coming_later", LATER)
    found["chat"] = found["text"]  # A conversation is text that takes turns.
    found |= {item: ("coming_later", LATER) for item in LATER_IDS}
    found["audio"] = audio
    return info.display_name, [
        Capability(
            id=item,
            status=found[item][0],
            reason=found[item][1],
            mode=("speak" if speaks else "listen") if item == "audio" else None,
        )
        for item in ORDER
    ]


async def _check_text(provider: Provider, key: str, model: str) -> tuple[Status, str]:
    try:
        await provider.probe(key, model)
    except AppError as error:
        if error.code == "unsupported":
            return "not_supported", AUDIO_ONLY if error.message == AUDIO_ONLY else NOT_SUPPORTED
        if error.code == "needs_paid_plan":
            return "needs_paid_plan", PAID
        raise
    return "supported", OK


async def _check_media(
    provider: Provider, key: str, model: str, media: Media
) -> tuple[Status, str]:
    try:
        await provider.probe(key, model, media)
    except AppError as error:
        if error.code in ("unsupported", "model_not_found"):
            return "not_supported", NOT_SUPPORTED
        if error.code == "needs_paid_plan":
            return "needs_paid_plan", PAID
        return "not_verified", UNSURE
    return "supported", OK
