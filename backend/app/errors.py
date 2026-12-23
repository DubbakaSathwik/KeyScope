"""One error type and one error format for the whole API."""

from typing import Any, Literal

from fastapi.responses import JSONResponse

ErrorCode = Literal[
    "invalid_request",
    "too_large",
    "invalid_key",
    "model_not_found",
    "unsupported",
    "needs_paid_plan",
    "quota_exceeded",
    "rate_limited",
    "content_blocked",
    "provider_timeout",
    "provider_error",
    "access_denied",
    "judge_unavailable",
    "judge_failed",
    "not_found",
    "internal",
]

ERRORS: dict[ErrorCode, tuple[int, str]] = {
    "invalid_request": (422, "Something in the request is not valid."),
    "too_large": (413, "That is too large. Images can be up to 4 MB."),
    "invalid_key": (400, "The provider did not accept this key. Check it and try again."),
    "model_not_found": (404, "The provider does not know this model. Check the exact name."),
    "unsupported": (400, "This model does not support that kind of request."),
    "needs_paid_plan": (402, "Your plan with the provider does not include this."),
    "quota_exceeded": (429, "Your quota with the provider is used up. Try again later."),
    "rate_limited": (429, "Too many requests. Wait a minute and try again."),
    "content_blocked": (422, "The provider blocked this request or its answer."),
    "provider_timeout": (504, "The provider took too long to reply. Try again."),
    "provider_error": (502, "The provider had a problem. Try again in a moment."),
    "access_denied": (403, "That access code is not right."),
    "judge_unavailable": (503, "The judge and helper are not set up on this server."),
    "judge_failed": (502, "The judge could not finish. Try again in a moment."),
    "not_found": (404, "Nothing was found at this address."),
    "internal": (500, "Something went wrong on our side."),
}


class AppError(Exception):
    """An expected failure with a message that is safe to show."""

    def __init__(self, code: ErrorCode, message: str | None = None) -> None:
        self.code: ErrorCode = code
        self.status, default = ERRORS[code]
        self.message = message or default
        super().__init__(code)

    def response(self, calls: list[Any] | None = None) -> JSONResponse:
        headers = {"Retry-After": "60"} if self.code == "rate_limited" else None
        return JSONResponse(
            {"error": {"code": self.code, "message": self.message}, "calls": calls or []},
            status_code=self.status,
            headers=headers,
        )
