import base64
import logging
from pathlib import Path
from typing import Generator
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.database.connection import build_sqlite_engine, get_db, init_db
from app.main import app
from app.schemas.voice import VoiceLocale, VoiceTranscribeOut
from app.services.gemini_symptom_service import get_gemini_symptom_gateway
from app.services.supabase_service import get_cloud_gateway
from app.services.voice_service import get_voice_transcription_gateway
from tests.test_milestone4_cloud_sync_auth import (
    FakeCloudGateway,
    TEST_KIOSK_KEY,
    _valid_patient_payload,
)
from tests.test_milestone6_symptoms import FakeGeminiGateway, _valid_assess_payload


class FakeVoiceGateway:
    def __init__(self, *, configured: bool = True) -> None:
        self.configured = configured
        self.calls: list[dict] = []

    def is_configured(self) -> bool:
        return self.configured

    def transcribe_audio(
        self, *, audio_base64: str, mime_type: str, locale: VoiceLocale
    ) -> VoiceTranscribeOut:
        self.calls.append({"mime_type": mime_type, "locale": locale})
        if not self.configured:
            return VoiceTranscribeOut(
                transcript="",
                locale=locale,
                provider="backend_gemini_stt",
                status="api_key_missing",
                message="Not configured",
            )
        samples: dict[VoiceLocale, str] = {
            "kn-IN": "ನನಗೆ ಎರಡು ದಿನಗಳಿಂದ ಜ್ವರ ಮತ್ತು ತಲೆನೋವು ಇದೆ",
            "hi-IN": "मुझे कल से बुखार और सिरदर्द है",
            "en-IN": "I have fever and headache for two days",
        }
        return VoiceTranscribeOut(
            transcript=samples[locale],
            locale=locale,
            provider="backend_gemini_stt",
            status="completed",
            message=None,
        )


@pytest.fixture()
def m9_env(
    tmp_path: Path, monkeypatch
) -> Generator[
    tuple[TestClient, Session, FakeCloudGateway, FakeVoiceGateway], None, None
]:
    db_file = tmp_path / "m9_kiosk_test.db"
    engine = build_sqlite_engine(f"sqlite:///{db_file.as_posix()}", is_file_backed=False)
    init_db(target_engine=engine)
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=engine, class_=Session
    )
    session = TestingSessionLocal()
    fake_cloud = FakeCloudGateway(reachable=True)
    fake_gemini = FakeGeminiGateway(configured=True, status="completed")
    fake_voice = FakeVoiceGateway(configured=True)

    monkeypatch.setattr(settings, "facility_id", "fac-mandya-001")
    monkeypatch.setattr(settings, "kiosk_device_key", TEST_KIOSK_KEY)

    def _override_get_db() -> Generator[Session, None, None]:
        yield session

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_cloud_gateway] = lambda: fake_cloud
    app.dependency_overrides[get_gemini_symptom_gateway] = lambda: fake_gemini
    app.dependency_overrides[get_voice_transcription_gateway] = lambda: fake_voice

    try:
        with TestClient(app) as test_client:
            yield test_client, session, fake_cloud, fake_voice
    finally:
        app.dependency_overrides.clear()
        session.close()
        engine.dispose()


def _sign_in_staff(client: TestClient, email: str, password: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["data"]["access_token"]


def test_voice_status_honesty_and_stateless_trilingual_transcription(m9_env, caplog):
    client, _, _, fake_voice = m9_env
    aarogyapod_logger = logging.getLogger("aarogyapod")
    aarogyapod_logger.addHandler(caplog.handler)
    caplog.set_level(logging.INFO, logger="aarogyapod")

    try:
        status_res = client.get("/api/voice/status")
        assert status_res.status_code == 200
        data = status_res.json()["data"]
        assert data["local_offline_stt_available"] is False
        assert data["local_offline_tts_available"] is False
        assert data["online_gemini_stt_available"] is True
        assert data["supported_locales"] == ["en-IN", "kn-IN", "hi-IN"]
        assert "gemini_api_key" not in status_res.text.lower()

        sample_b64 = base64.b64encode(b"RIFF....fakeaudio").decode("ascii")

        # Offline mode MUST honestly skip transcription without external call
        offline_res = client.post(
            "/api/voice/transcribe",
            json={
                "audio_base64": sample_b64,
                "mime_type": "audio/webm",
                "locale": "kn-IN",
                "offline_mode": True,
            },
        )
        assert offline_res.status_code == 200
        assert offline_res.json()["data"]["status"] == "offline_skipped"
        assert offline_res.json()["data"]["transcript"] == ""
        assert len(fake_voice.calls) == 0

        # Online fallback transcription works independently for Kannada, Hindi, and English
        for locale in ("kn-IN", "hi-IN", "en-IN"):
            res = client.post(
                "/api/voice/transcribe",
                json={
                    "audio_base64": sample_b64,
                    "mime_type": "audio/webm",
                    "locale": locale,
                    "offline_mode": False,
                },
            )
            assert res.status_code == 200, res.text
            assert res.json()["data"]["status"] == "completed"
            assert res.json()["data"]["locale"] == locale
            assert len(res.json()["data"]["transcript"]) > 5

        # Invalid MIME or locale rejected 422
        assert (
            client.post(
                "/api/voice/transcribe",
                json={"audio_base64": sample_b64, "mime_type": "video/mp4", "locale": "kn-IN"},
            ).status_code
            == 422
        )

        # Verify logs never contain spoken transcripts or base64 audio
        logs = "\n".join(r.getMessage() for r in caplog.records)
        assert sample_b64 not in logs
        assert "ತಲೆನೋವು" not in logs
        assert "सिरदर्द" not in logs
    finally:
        aarogyapod_logger.removeHandler(caplog.handler)


def test_doctor_care_guidance_rbac_safety_checks_and_read_only_kiosk_access(m9_env):
    client, _, fake_cloud, _ = m9_env

    # Create patient, assessment, and report via M1-M8 flow
    p_res = client.post("/api/patients", json=_valid_patient_payload(full_name="Devaki Amma"))
    assert p_res.status_code == 201
    patient = p_res.json()["data"]

    a_res = client.post("/api/symptoms/assess", json=_valid_assess_payload(patient["id"]))
    assert a_res.status_code == 201
    assess = a_res.json()["data"]

    r_res = client.post(
        "/api/reports/generate",
        json={
            "patient_id": patient["id"],
            "symptom_assessment_id": assess["assessment_id"],
            "submission_key": str(uuid.uuid4()),
            "voice_confirmed_used": True,
        },
    )
    assert r_res.status_code == 201
    report = r_res.json()["data"]
    report_id = report["report_id"]
    session_tok = report["session_access_token"]

    # Unauthenticated creation blocked 401
    assert (
        client.post(
            "/api/care-guidance",
            json={
                "patient_id": patient["id"],
                "report_id": report_id,
                "approved_recommendation": "Hydration and rest.",
            },
        ).status_code
        == 401
    )

    # Non-doctor healthcare worker blocked 403 from authoring care guidance / medications
    worker_tok = _sign_in_staff(client, "worker.f1@aarogyapod.test", "WorkerPass!2026")
    assert (
        client.post(
            "/api/care-guidance",
            headers={"Authorization": f"Bearer {worker_tok}"},
            json={
                "patient_id": patient["id"],
                "report_id": report_id,
                "approved_recommendation": "Oral hydration.",
            },
        ).status_code
        == 403
    )

    # Unassigned doctor blocked 403
    doctor_tok = _sign_in_staff(client, "doctor.f1@aarogyapod.test", "DoctorPass!2026")
    assert (
        client.post(
            "/api/care-guidance",
            headers={"Authorization": f"Bearer {doctor_tok}"},
            json={
                "patient_id": patient["id"],
                "report_id": report_id,
                "approved_recommendation": "Rest and fluids.",
            },
        ).status_code
        == 403
    )

    # Assign consultation to doctor
    fake_cloud.assigned_consultations.add(
        ("cccccccc-cccc-cccc-cccc-cccccccccccc", patient["id"], "fac-mandya-001")
    )

    # Medicine safety rule: cannot attach medicine without BOTH allergy & contraindication reviews
    unsafe_med = client.post(
        "/api/care-guidance",
        headers={"Authorization": f"Bearer {doctor_tok}"},
        json={
            "patient_id": patient["id"],
            "report_id": report_id,
            "approved_recommendation": "Follow up if fever worsens.",
            "medicine_name": "Paracetamol 500mg",
            "prescribed_dosage": "1 tablet SOS",
            "prescribed_duration": "2 days",
            "allergy_review_completed": True,
            "contraindication_review_completed": False,
        },
    )
    assert unsafe_med.status_code == 422

    # Valid doctor-approved guidance saved
    ok_med = client.post(
        "/api/care-guidance",
        headers={"Authorization": f"Bearer {doctor_tok}"},
        json={
            "patient_id": patient["id"],
            "report_id": report_id,
            "approved_recommendation": "Drink plenty of clean fluids and follow up at PHC in 48 hours.",
            "medicine_name": "Paracetamol 500mg",
            "prescribed_dosage": "1 tablet after food every 8 hours if temperature > 38C",
            "prescribed_duration": "3 days",
            "allergy_review_completed": True,
            "contraindication_review_completed": True,
            "review_status": "approved",
        },
    )
    assert ok_med.status_code == 201, ok_med.text

    # Unapproved draft guidance MUST NOT be returned on kiosk read endpoint
    draft_res = client.post(
        "/api/care-guidance",
        headers={"Authorization": f"Bearer {doctor_tok}"},
        json={
            "patient_id": patient["id"],
            "report_id": report_id,
            "approved_recommendation": "Draft note not yet finalized.",
            "clinician_approved": False,
            "review_status": "draft",
        },
    )
    assert draft_res.status_code == 201

    # M8 header-only session security enforced on care-guidance read
    assert client.get(f"/api/care-guidance/report/{report_id}").status_code == 401
    assert (
        client.get(
            f"/api/care-guidance/report/{report_id}?session_token={session_tok}"
        ).status_code
        == 401
    )

    kiosk_read = client.get(
        f"/api/care-guidance/report/{report_id}",
        headers={"X-Kiosk-Session-Token": session_tok},
    )
    assert kiosk_read.status_code == 200
    items = kiosk_read.json()["data"]
    assert len(items) == 1
    assert items[0]["medicine_name"] == "Paracetamol 500mg"
    assert items[0]["clinician_name"] == "Dr. Ravi Kumar"

    # Session token NEVER grants longitudinal patient care-guidance access
    assert (
        client.get(
            f"/api/care-guidance/patient/{patient['id']}",
            headers={"X-Kiosk-Session-Token": session_tok},
        ).status_code
        == 401
    )


def test_m91_multi_provider_speech_gateways_and_synthesize_route(m9_env, monkeypatch):
    from types import SimpleNamespace
    import httpx
    from app.services.voice_service import (
        CoordinatedVoiceGateway,
        HttpAzureSpeechGateway,
        HttpGoogleCloudSpeechGateway,
        SynthesizedAudioResult,
        VoiceSynthesisUnavailableError,
        get_voice_synthesis_gateway,
        get_voice_transcription_gateway,
    )

    client, _, _, _ = m9_env

    class FakeSynthGateway:
        def __init__(self, configured: bool = True) -> None:
            self.configured = configured

        def is_configured(self) -> bool:
            return self.configured

        def active_provider_name(self) -> str:
            return "azure_ai_speech" if self.configured else "browser_speech_synthesis_only"

        def synthesize_speech(self, *, text: str, locale: VoiceLocale) -> SynthesizedAudioResult:
            if not self.configured:
                raise VoiceSynthesisUnavailableError("Not configured.")
            return SynthesizedAudioResult(
                audio_bytes=b"ID3FAKE_MP3_AUDIO_BYTES",
                content_type="audio/mpeg",
                provider="azure_ai_speech",
                voice_name="kn-IN-SapnaNeural" if locale == "kn-IN" else "hi-IN-SwaraNeural",
            )

    # 1) Endpoint /api/voice/synthesize: 503 when offline or unconfigured; audio/mpeg when configured
    fake_synth = FakeSynthGateway(configured=False)
    app.dependency_overrides[get_voice_synthesis_gateway] = lambda: fake_synth

    unconf_res = client.post(
        "/api/voice/synthesize",
        json={"text": "ನಮಸ್ಕಾರ", "locale": "kn-IN", "offline_mode": False},
    )
    assert unconf_res.status_code == 503

    fake_synth.configured = True
    offline_res = client.post(
        "/api/voice/synthesize",
        json={"text": "ನಮಸ್ಕಾರ", "locale": "kn-IN", "offline_mode": True},
    )
    assert offline_res.status_code == 503

    ok_res = client.post(
        "/api/voice/synthesize",
        json={"text": "ನಮಸ್ಕಾರ", "locale": "kn-IN", "offline_mode": False},
    )
    assert ok_res.status_code == 200
    assert ok_res.headers["content-type"].startswith("audio/mpeg")
    assert ok_res.headers.get("X-Voice-Provider") == "azure_ai_speech"
    assert ok_res.headers.get("X-Voice-Name") == "kn-IN-SapnaNeural"
    assert ok_res.content == b"ID3FAKE_MP3_AUDIO_BYTES"

    # Invalid empty text or unsupported locale -> 422
    assert (
        client.post("/api/voice/synthesize", json={"text": "   ", "locale": "kn-IN"}).status_code
        == 422
    )
    assert (
        client.post("/api/voice/synthesize", json={"text": "hello", "locale": "ta-IN"}).status_code
        == 422
    )

    # 2) CoordinatedVoiceGateway status & priority selection + secret non-leakage
    monkeypatch.setattr(settings, "azure_speech_key", "secret-az-key")
    monkeypatch.setattr(settings, "azure_speech_region", "centralindia")
    monkeypatch.setattr(settings, "google_cloud_speech_api_key", "secret-gcp-key")
    monkeypatch.setattr(settings, "gemini_api_key", "secret-gemini-key")
    monkeypatch.setattr(settings, "preferred_speech_provider", "auto")

    coordinated = CoordinatedVoiceGateway()
    assert coordinated.active_provider_name() == "azure_ai_speech"
    assert coordinated.active_tts_provider_name() == "azure_ai_speech"

    app.dependency_overrides[get_voice_transcription_gateway] = lambda: coordinated
    status_res = client.get("/api/voice/status")
    assert status_res.status_code == 200
    sdata = status_res.json()["data"]
    assert sdata["online_stt_available"] is True
    assert sdata["online_tts_available"] is True
    assert sdata["azure_speech_configured"] is True
    assert sdata["google_cloud_speech_configured"] is True
    assert sdata["active_stt_provider"] == "azure_ai_speech"
    assert sdata["active_tts_provider"] == "azure_ai_speech"
    assert "secret-az-key" not in status_res.text
    assert "secret-gcp-key" not in status_res.text
    assert "secret-gemini-key" not in status_res.text

    monkeypatch.setattr(settings, "preferred_speech_provider", "google")
    assert coordinated.active_provider_name() == "google_cloud_speech"

    # 3) Mocked HTTP verification for Azure AI Speech & Google Cloud Speech REST gateways
    recorded_requests: list[tuple[str, dict | None, dict | None]] = []

    class FakeHttpClient:
        def __init__(self, *_args, **_kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def post(self, url: str, **kwargs):
            recorded_requests.append((url, kwargs.get("headers"), kwargs.get("json")))
            if "stt.speech.microsoft.com" in url:
                return SimpleNamespace(
                    status_code=200,
                    json=lambda: {"DisplayText": "ನನಗೆ ಜ್ವರ ಇದೆ"},
                )
            if "tts.speech.microsoft.com" in url:
                return SimpleNamespace(status_code=200, content=b"AZURE_MP3_OK")
            if "texttospeech.googleapis.com" in url:
                return SimpleNamespace(
                    status_code=200,
                    json=lambda: {"audioContent": base64.b64encode(b"GCP_MP3_OK").decode("ascii")},
                )
            if "speech.googleapis.com" in url:
                return SimpleNamespace(
                    status_code=200,
                    json=lambda: {"results": [{"alternatives": [{"transcript": "मुझे बुखार है"}]}]},
                )
            raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr(httpx, "Client", FakeHttpClient)

    az = HttpAzureSpeechGateway()
    az_stt = az.transcribe_audio(
        audio_base64=base64.b64encode(b"RIFF_PCM_WAV").decode("ascii"),
        mime_type="audio/wav",
        locale="kn-IN",
    )
    assert az_stt.status == "completed"
    assert az_stt.provider == "azure_ai_speech"
    assert az_stt.transcript == "ನನಗೆ ಜ್ವರ ಇದೆ"
    assert recorded_requests[-1][1]["Content-Type"] == "audio/wav; codecs=audio/pcm; samplerate=16000"
    assert recorded_requests[-1][1]["Ocp-Apim-Subscription-Key"] == "secret-az-key"

    az_tts = az.synthesize_speech(text="ನಮಸ್ಕಾರ", locale="kn-IN")
    assert az_tts.audio_bytes == b"AZURE_MP3_OK"
    assert az_tts.voice_name == "kn-IN-SapnaNeural"

    gcp = HttpGoogleCloudSpeechGateway()
    gcp_stt = gcp.transcribe_audio(
        audio_base64=base64.b64encode(b"audio").decode("ascii"),
        mime_type="audio/webm",
        locale="hi-IN",
    )
    assert gcp_stt.status == "completed"
    assert gcp_stt.provider == "google_cloud_speech"
    assert gcp_stt.transcript == "मुझे बुखार है"
    assert recorded_requests[-1][2]["config"]["encoding"] == "WEBM_OPUS"
    assert recorded_requests[-1][2]["config"]["sampleRateHertz"] == 48000

    gcp_tts = gcp.synthesize_speech(text="नमस्ते", locale="hi-IN")
    assert gcp_tts.audio_bytes == b"GCP_MP3_OK"
    assert gcp_tts.voice_name == "hi-IN-Neural2-A"

    # Failover test: audio/webm unsupported by Azure REST -> CoordinatedVoiceGateway fails over to Google STT cleanly
    monkeypatch.setattr(settings, "preferred_speech_provider", "auto")
    failover_stt = coordinated.transcribe_audio(
        audio_base64=base64.b64encode(b"audio").decode("ascii"),
        mime_type="audio/webm",
        locale="hi-IN",
    )
    assert failover_stt.status == "completed"
    assert failover_stt.provider == "google_cloud_speech"
