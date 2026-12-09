from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.core.security import verify_kiosk_device_header
from app.schemas.voice import (
    VoiceCapabilityStatusEnvelope,
    VoiceCapabilityStatusOut,
    VoiceSynthesizeRequest,
    VoiceTranscribeEnvelope,
    VoiceTranscribeOut,
    VoiceTranscribeRequest,
)
from app.services.voice_service import (
    CoordinatedVoiceGateway,
    VoiceSynthesisGateway,
    VoiceSynthesisUnavailableError,
    VoiceTranscriptionGateway,
    get_voice_synthesis_gateway,
    get_voice_transcription_gateway,
)

router = APIRouter(prefix="/api/voice", tags=["Voice Assistant"])


@router.get(
    "/status",
    response_model=VoiceCapabilityStatusEnvelope,
    dependencies=[Depends(verify_kiosk_device_header)],
)
def get_voice_capability_status(
    gateway: VoiceTranscriptionGateway = Depends(get_voice_transcription_gateway),
) -> VoiceCapabilityStatusEnvelope:
    """
    Report honest local vs online voice capabilities without exposing API keys.
    No local offline Vosk/Whisper/Piper models are claimed unless integrated and verified.
    """
    if isinstance(gateway, CoordinatedVoiceGateway):
        azure_ok = gateway.azure.is_configured()
        google_ok = gateway.google.is_configured()
        gemini_ok = gateway.gemini.is_configured()
        online_stt_ok = gateway.is_configured()
        online_tts_ok = gateway.is_tts_configured()
        active_stt = gateway.active_provider_name()
        active_tts = gateway.active_tts_provider_name()
    else:
        gemini_ok = gateway.is_configured()
        azure_ok = False
        google_ok = False
        online_stt_ok = gemini_ok
        online_tts_ok = False
        active_stt = "backend_gemini_stt" if gemini_ok else "browser_web_speech_only"
        active_tts = "browser_speech_synthesis_only"

    return VoiceCapabilityStatusEnvelope(
        data=VoiceCapabilityStatusOut(
            local_offline_stt_available=False,
            local_offline_tts_available=False,
            online_stt_available=online_stt_ok,
            online_tts_available=online_tts_ok,
            online_gemini_stt_available=gemini_ok,
            azure_speech_configured=azure_ok,
            google_cloud_speech_configured=google_ok,
            active_stt_provider=active_stt,
            active_tts_provider=active_tts,
            supported_locales=["en-IN", "kn-IN", "hi-IN"],
            privacy_notice=(
                "Audio clips and text prompts are processed statelessly without persisting recordings "
                "or transmitting patient identity. Offline speech recognition/synthesis is disabled locally; "
                "touch and keyboard remain available offline."
            ),
        )
    )


@router.post(
    "/transcribe",
    response_model=VoiceTranscribeEnvelope,
    dependencies=[Depends(verify_kiosk_device_header)],
)
def transcribe_kiosk_audio(
    payload: VoiceTranscribeRequest,
    gateway: VoiceTranscriptionGateway = Depends(get_voice_transcription_gateway),
) -> VoiceTranscribeEnvelope:
    """Stateless online audio-to-text transcription when browser Web Speech API fails or is unsupported."""
    if payload.offline_mode:
        return VoiceTranscribeEnvelope(
            data=VoiceTranscribeOut(
                transcript="",
                locale=payload.locale,
                provider=gateway.active_provider_name()
                if hasattr(gateway, "active_provider_name")
                else "backend_stt",
                status="offline_skipped",
                message="Kiosk is offline; local offline STT is unavailable.",
            )
        )

    result = gateway.transcribe_audio(
        audio_base64=payload.audio_base64,
        mime_type=payload.mime_type,
        locale=payload.locale,
    )
    return VoiceTranscribeEnvelope(data=result)


@router.post(
    "/synthesize",
    dependencies=[Depends(verify_kiosk_device_header)],
)
def synthesize_kiosk_speech(
    payload: VoiceSynthesizeRequest,
    gateway: VoiceSynthesisGateway = Depends(get_voice_synthesis_gateway),
) -> Response:
    """
    Synthesize natural Kannada, Hindi, or English speech via backend Azure AI Speech or
    Google Cloud TTS for browsers missing local language voices.
    Returns 503 honestly when offline or unconfigured instead of faking audio.
    """
    if payload.offline_mode:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Kiosk is offline; no local offline TTS model is installed.",
        )

    try:
        synthesized = gateway.synthesize_speech(text=payload.text, locale=payload.locale)
        return Response(
            content=synthesized.audio_bytes,
            media_type=synthesized.content_type,
            headers={
                "X-Voice-Provider": synthesized.provider,
                "X-Voice-Name": synthesized.voice_name,
                "Cache-Control": "no-store",
            },
        )
    except VoiceSynthesisUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
