"""Request and response shapes."""

from typing import Annotated, Any, Literal, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    StringConstraints,
    model_validator,
)

ProviderName = Literal["gemini", "nvidia"]
CapabilityId = Literal[
    "text", "chat", "vision", "imagegen", "videogen", "videoan", "audio", "pdf", "tools"
]
Status = Literal["supported", "not_supported", "needs_paid_plan", "not_verified", "coming_later"]
ImageType = Literal["image/png", "image/jpeg", "image/webp"]
AudioType = Literal["audio/mpeg", "audio/wav", "audio/ogg", "audio/flac", "audio/mp4"]
Voice = Literal["Kore", "Puck", "Zephyr", "Charon", "Fenrir", "Leda", "Orus", "Aoede"]
Verdict = Literal["works", "refused", "no_quota", "unclear"]
KEY_MARK = "KEYSCOPE_KEY_HERE"
HeaderName = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
HeaderValue = Annotated[str, StringConstraints(max_length=1_000, pattern=r"^[ -~]*$")]
ModelKind = Literal["text", "image", "speech", "other"]


MAX_MESSAGES = 41
MAX_CONVERSATION = 60_000


def _clean_key(value: SecretStr) -> SecretStr:
    text = value.get_secret_value().strip()
    if not text or not text.isascii() or not text.isprintable() or " " in text:
        raise ValueError("not a usable key")
    return SecretStr(text)


def _no_dots(value: str) -> str:
    if ".." in value or "//" in value or value.endswith("/"):
        raise ValueError("not a usable model name")
    return value


ApiKey = Annotated[SecretStr, Field(max_length=512), AfterValidator(_clean_key)]
ModelName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=128,
        pattern=r"^[A-Za-z0-9][A-Za-z0-9._:/@-]*$",
    ),
    AfterValidator(_no_dots),
]
Prompt = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20_000)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class KeyRequest(Strict):
    provider: ProviderName
    api_key: ApiKey


class AnyRequest(Strict):
    """One request in the format of any provider. KEY_MARK stands where the key goes."""

    api_key: ApiKey
    method: Literal["GET", "POST"]
    url: Annotated[str, StringConstraints(min_length=1, max_length=2_000, pattern=r"^[!-~]+$")]
    headers: dict[HeaderName, HeaderValue] = Field(max_length=20)
    body: dict[str, Any] | None = None

    @model_validator(mode="after")
    def _has_a_place_for_the_key(self) -> Self:
        if not any(KEY_MARK in text for text in (self.url, str(self.headers), str(self.body))):
            raise ValueError("nothing shows where the key goes")
        return self


class ScanRequest(KeyRequest):
    model: ModelName


class PromptRequest(ScanRequest):
    prompt: Prompt


class VisionRequest(PromptRequest):
    image_base64: str = Field(min_length=1)
    mime_type: ImageType


class SpeechRequest(ScanRequest):
    """Short on purpose: a minute of speech is already about 4 MB."""

    prompt: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1_000)]
    voice: Voice = "Kore"


class ListenRequest(PromptRequest):
    audio_base64: str = Field(min_length=1)
    mime_type: AudioType


class ChatMessage(Strict):
    role: Literal["user", "model"]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40_000)]


class ChatRequest(ScanRequest):
    """The whole conversation so far. The server keeps none of it."""

    messages: list[ChatMessage] = Field(min_length=1, max_length=MAX_MESSAGES)

    @model_validator(mode="after")
    def _takes_turns(self) -> Self:
        for index, message in enumerate(self.messages):
            if message.role != ("user" if index % 2 == 0 else "model"):
                raise ValueError("messages must take turns, starting with the user")
        if len(self.messages) % 2 == 0:
            raise ValueError("the last message must come from the user")
        if sum(len(message.text) for message in self.messages) > MAX_CONVERSATION:
            raise ValueError("the conversation is too long")
        return self


class JudgeRequest(Strict):
    """Has no field for the model or provider on purpose: the judge must stay blind."""

    question: Prompt
    answer: Annotated[str, StringConstraints(min_length=1, max_length=40_000)]


class HelperRequest(Strict):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class ProviderCall(BaseModel):
    """One call to the visitor's provider, for the Error panel. Never contains the key."""

    method: str
    url: str
    sent: str
    status: int | None
    reply: str
    elapsed_ms: int


class Capability(BaseModel):
    id: CapabilityId
    status: Status
    reason: str
    # Audio only: the model speaks the visitor's text, or listens to their recording.
    mode: Literal["speak", "listen"] | None = None


class ScanResponse(BaseModel):
    provider: ProviderName
    model: str
    display_name: str
    capabilities: list[Capability]
    calls: list[ProviderCall]


class TextResponse(BaseModel):
    text: str
    truncated: bool
    elapsed_ms: int
    calls: list[ProviderCall]


class ImageResponse(BaseModel):
    image_base64: str
    mime_type: ImageType
    elapsed_ms: int
    calls: list[ProviderCall]


class AudioResponse(BaseModel):
    audio_base64: str
    mime_type: AudioType
    elapsed_ms: int
    calls: list[ProviderCall]


class AnyResponse(BaseModel):
    verdict: Verdict
    message: str
    status: int
    text: str
    media_base64: str | None
    mime_type: ImageType | AudioType | None
    links: list[str]
    elapsed_ms: int
    calls: list[ProviderCall]


class ModelItem(BaseModel):
    id: str
    name: str
    kind: ModelKind


class ModelsResponse(BaseModel):
    models: list[ModelItem]
    calls: list[ProviderCall]


class AccessResponse(BaseModel):
    ok: Literal[True] = True


class Score(BaseModel):
    name: Literal["Accuracy", "Clarity", "Follows instructions"]
    value: int = Field(ge=1, le=10)


class JudgeResponse(BaseModel):
    scores: list[Score]
    comment: str


class HelperResponse(BaseModel):
    answer: str


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"


class ErrorBody(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorBody
    calls: list[ProviderCall] = []
