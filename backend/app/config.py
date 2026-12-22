"""Server settings, read from environment variables."""

from pathlib import Path
from typing import Literal

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

MIN_ACCESS_CODE = 12


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    app_env: Literal["development", "production"] = "development"
    nvidia_api_key: SecretStr | None = None
    access_code: SecretStr | None = None
    judge_model: str = "nvidia/nemotron-3-ultra-550b-a55b"
    helper_model: str = "nvidia/nemotron-3-ultra-550b-a55b"
    trusted_ip_header: str = ""
    static_dir: Path = Path("static")

    # Fixed provider addresses. Changed only by tests that use a stand-in provider.
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    nvidia_chat_base_url: str = "https://integrate.api.nvidia.com/v1"
    nvidia_image_base_url: str = "https://ai.api.nvidia.com/v1/genai"

    probe_timeout: float = 20
    text_timeout: float = 60
    judge_timeout: float = 90
    image_timeout: float = 120

    @field_validator("nvidia_api_key", "access_code")
    @classmethod
    def _clean_secret(cls, value: SecretStr | None) -> SecretStr | None:
        text = value.get_secret_value().strip() if value else ""
        if not text:
            return None
        if not (text.isascii() and text.isprintable()):
            raise ValueError("must use plain printable characters only")
        return SecretStr(text)

    @field_validator("access_code")
    @classmethod
    def _long_enough(cls, value: SecretStr | None) -> SecretStr | None:
        if value and len(value.get_secret_value()) < MIN_ACCESS_CODE:
            raise ValueError(f"must be at least {MIN_ACCESS_CODE} characters")
        return value
