from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

VoiceLocale = Literal["en-IN", "kn-IN", "hi-IN"]
AllowedAudioMime = Literal["audio/webm", "audio/ogg", "audio/wav", "audio/mp4", "audio/mpeg"]


class VoiceCapabilityStatusOut(BaseModel):
    local_offline_stt_available: bool = False
    local_offline_tts_available: bool = False
    online_stt_available: bool = False
    online_tts_available: bool = False
    online_gemini_stt_available: bool = False
    azure_speech_configured: bool = False
    google_cloud_speech_configured: bool = False
    active_stt_provider: str = "browser_web_speech_only"
    active_tts_provider: str = "browser_speech_synthesis_only"
    supported_locales: List[VoiceLocale] = ["en-IN", "kn-IN", "hi-IN"]
    privacy_notice: str


class VoiceCapabilityStatusEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: VoiceCapabilityStatusOut


class VoiceTranscribeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    audio_base64: str = Field(min_length=16, max_length=3_000_000)
    mime_type: AllowedAudioMime = "audio/webm"
    locale: VoiceLocale = "en-IN"
    offline_mode: bool = False

    @field_validator("audio_base64")
    @classmethod
    def clean_base64(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("audio_base64 cannot be blank.")
        if "," in stripped and stripped.startswith("data:"):
            stripped = stripped.split(",", 1)[1].strip()
        return stripped


class VoiceTranscribeOut(BaseModel):
    transcript: str
    locale: VoiceLocale
    provider: str
    status: Literal["completed", "offline_skipped", "api_key_missing", "unavailable", "empty"]
    message: Optional[str] = None


class VoiceTranscribeEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: VoiceTranscribeOut


class VoiceSynthesizeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=1200)
    locale: VoiceLocale = "en-IN"
    offline_mode: bool = False

    @field_validator("text")
    @classmethod
    def clean_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Text to synthesize cannot be empty.")
        return stripped
