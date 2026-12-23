"""Find out what a model can do, using as few and as cheap calls as possible."""

from ..errors import AppError
from ..providers.base import PROBE_IMAGE, Picture, Provider
from ..schemas import Capability, CapabilityId, Status

OK = "Ready to test."
NOT_SUPPORTED = "Not supported by this model."
PAID = "Needs a paid plan with your provider."
AUDIO = "This model makes audio. Keyscope does not test audio yet."
LATER = "Coming later. Keyscope does not test this yet."
IMAGE_UNTRIED = "Not tried yet, because making an image can cost money."
IMAGE_UNTRIED_KEY = f"{IMAGE_UNTRIED} Your key is checked when you run it."
UNSURE = "The check did not finish. You can still try it."

LATER_IDS: tuple[CapabilityId, ...] = ("videogen", "videoan", "audio", "pdf", "tools")


async def scan(provider: Provider, key: str, model: str) -> tuple[str, list[Capability]]:
    info = await provider.describe(key, model)
    found: dict[CapabilityId, tuple[Status, str]] = {
        "text": ("not_supported", NOT_SUPPORTED),
        "chat": ("not_supported", NOT_SUPPORTED),
        "vision": ("not_supported", NOT_SUPPORTED),
        "imagegen": ("not_supported", NOT_SUPPORTED),
    }
    if info.makes_images:
        # A text probe could make a billable image, so nothing is sent.
        untried = IMAGE_UNTRIED_KEY if provider.label == "NVIDIA" else IMAGE_UNTRIED
        found["imagegen"] = ("not_verified", untried)
    elif info.makes_audio:
        found["text"] = ("not_supported", AUDIO)
    elif info.can_chat:
        found["text"] = await _check_text(provider, key, model)
        if found["text"][0] == "supported":
            found["vision"] = await _check_picture(provider, key, model)
        elif found["text"][0] == "needs_paid_plan":
            found["vision"] = ("not_verified", "Not checked, because text needs a paid plan.")
    found["chat"] = found["text"]  # A conversation is text that takes turns.
    found |= {item: ("coming_later", LATER) for item in LATER_IDS}
    return info.display_name, [
        Capability(id=item, status=status, reason=reason)
        for item, (status, reason) in found.items()
    ]


async def _check_text(provider: Provider, key: str, model: str) -> tuple[Status, str]:
    try:
        await provider.probe(key, model)
    except AppError as error:
        if error.code == "unsupported":
            return "not_supported", NOT_SUPPORTED
        if error.code == "needs_paid_plan":
            return "needs_paid_plan", PAID
        raise
    return "supported", OK


async def _check_picture(provider: Provider, key: str, model: str) -> tuple[Status, str]:
    try:
        await provider.probe(key, model, Picture(PROBE_IMAGE, "image/png"))
    except AppError as error:
        if error.code in ("unsupported", "model_not_found"):
            return "not_supported", NOT_SUPPORTED
        if error.code == "needs_paid_plan":
            return "needs_paid_plan", PAID
        return "not_verified", UNSURE
    return "supported", OK
