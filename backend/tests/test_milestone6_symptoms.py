from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Generator
import uuid

from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.database.connection import build_sqlite_engine, get_db, init_db
from app.main import app
from app.models.symptom import SymptomAssessment
from app.models.vital import VitalReading
from app.schemas.symptom import GeminiExtractionOutput, GeminiProcessingResult
from app.services.gemini_symptom_service import (
    HttpGeminiSymptomGateway,
    get_gemini_symptom_gateway,
)
from app.services.supabase_service import get_cloud_gateway
from tests.test_milestone4_cloud_sync_auth import (
    FakeCloudGateway,
    _valid_patient_payload,
)


class FakeGeminiGateway:
    def __init__(self, *, configured: bool = True, status: str = "completed") -> None:
        self.configured = configured
        self.status = status
        self.calls: list[dict] = []

    def is_configured(self) -> bool:
        return self.configured

    def extract_symptom_info(self, **kwargs) -> GeminiProcessingResult:
        self.calls.append(kwargs)
        if not self.configured:
            return GeminiProcessingResult(
                ai_assisted=False,
                ai_status="api_key_missing",
                model_used=None,
                extracted=None,
                status_detail="Missing key",
            )
        if self.status != "completed":
            return GeminiProcessingResult(
                ai_assisted=False,
                ai_status=self.status,  # type: ignore[arg-type]
                model_used=settings.gemini_model,
                extracted=None,
                status_detail=f"Fallback triggered: {self.status}",
            )
        return GeminiProcessingResult(
            ai_assisted=True,
            ai_status="completed",
            model_used=settings.gemini_model,
            extracted=GeminiExtractionOutput(
                mapped_categories=list(kwargs["selected_categories"]),
                missing_information=["Exact body temperature if measured"],
                plain_language_summary="Patient described fever and mild cough starting yesterday.",
            ),
            status_detail="Extracted cleanly",
        )


@pytest.fixture()
def symptoms_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, Session, FakeCloudGateway, FakeGeminiGateway], None, None]:
    db_file = tmp_path / "m6_symptoms_test.db"
    engine = build_sqlite_engine(f"sqlite:///{db_file.as_posix()}", is_file_backed=False)
    init_db(target_engine=engine)
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=engine, class_=Session
    )
    session = TestingSessionLocal()
    fake_cloud = FakeCloudGateway(reachable=True)
    fake_gemini = FakeGeminiGateway(configured=True, status="completed")

    def _override_get_db() -> Generator[Session, None, None]:
        yield session

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_cloud_gateway] = lambda: fake_cloud
    app.dependency_overrides[get_gemini_symptom_gateway] = lambda: fake_gemini

    try:
        with TestClient(app) as test_client:
            yield test_client, session, fake_cloud, fake_gemini
    finally:
        app.dependency_overrides.clear()
        session.close()
        engine.dispose()


def _create_patient(client: TestClient, full_name: str = "Ananya Rao") -> dict:
    res = client.post("/api/patients", json=_valid_patient_payload(full_name=full_name))
    assert res.status_code == 201, res.text
    return res.json()["data"]


def _valid_assess_payload(patient_id: str, **overrides) -> dict:
    payload = {
        "patient_id": patient_id,
        "preferred_language": "en",
        "selected_categories": ["fever", "cough"],
        "free_text_description": "Feeling warm and coughing since yesterday evening.",
        "duration_code": "1_2_days",
        "severity": "moderate",
        "progression": "staying_same",
        "additional_answers": {
            "has_difficulty_breathing": "no",
            "has_chest_discomfort": "no",
            "lost_consciousness": "no",
        },
        "offline_mode": False,
        "request_ai_extraction": True,
        "submission_key": str(uuid.uuid4()),
    }
    payload.update(overrides)
    return payload


def test_symptom_status_and_validation_rules(symptoms_env):
    client, _, _, _ = symptoms_env
    status_res = client.get("/api/symptoms/status")
    assert status_res.status_code == 200
    status_data = status_res.json()["data"]
    assert status_data["local_engine_available"] is True
    assert status_data["rule_validation_status"] == "NOT_CLINICALLY_VALIDATED"
    assert status_data["clinician_approved"] is False
    assert "gemini_api_key" not in status_res.text.lower()

    patient = _create_patient(client)
    pid = patient["id"]

    # Missing required categories
    bad_empty = _valid_assess_payload(pid, selected_categories=[])
    assert client.post("/api/symptoms/assess", json=bad_empty).status_code == 422

    # Invalid category
    bad_cat = _valid_assess_payload(pid, selected_categories=["unknown_disease"])
    assert client.post("/api/symptoms/assess", json=bad_cat).status_code == 422

    # Invalid severity & progression
    assert client.post("/api/symptoms/assess", json=_valid_assess_payload(pid, severity="critical")).status_code == 422
    assert client.post("/api/symptoms/assess", json=_valid_assess_payload(pid, progression="vanished")).status_code == 422

    # Unknown patient -> 404
    assert client.post("/api/symptoms/assess", json=_valid_assess_payload(str(uuid.uuid4()))).status_code == 404


def test_assessment_persistence_idempotency_and_offline_mode(symptoms_env):
    client, session, _, fake_gemini = symptoms_env
    patient = _create_patient(client)
    pid = patient["id"]

    # Offline assessment skips Gemini completely and stores offline_completed=True
    sub_key = str(uuid.uuid4())
    payload = _valid_assess_payload(pid, offline_mode=True, submission_key=sub_key)
    res = client.post("/api/symptoms/assess", json=payload)
    assert res.status_code == 201, res.text
    data = res.json()["data"]
    assert data["offline_completed"] is True
    assert data["ai_assisted"] is False
    assert data["ai_status"] == "offline_skipped"
    assert data["rule_validation_status"] == "NOT_CLINICALLY_VALIDATED"
    assert "preliminary screening assessment, not a medical diagnosis" in data["disclaimer"].lower()
    assert len(fake_gemini.calls) == 0

    # Replaying same submission_key returns the same record cleanly (no duplicate row)
    replay = client.post("/api/symptoms/assess", json=payload)
    assert replay.status_code == 201
    assert replay.json()["data"]["assessment_id"] == data["assessment_id"]
    rows = list(session.scalars(select(SymptomAssessment).where(SymptomAssessment.patient_id == pid)).all())
    assert len(rows) == 1

    # Different patient cannot reuse same submission_key (409 Conflict)
    patient_b = _create_patient(client, full_name="Other Patient")
    conflict = client.post("/api/symptoms/assess", json=_valid_assess_payload(patient_b["id"], submission_key=sub_key))
    assert conflict.status_code == 409


def test_emergency_rules_never_downgraded_and_simulated_vitals_excluded_from_risk(symptoms_env):
    client, session, _, _ = symptoms_env
    patient = _create_patient(client)
    pid = patient["id"]

    # Attach a simulated M5 vital reading with elevated HR/temp to prove:
    # 1) Assessment marks is_simulated_context=True and shows demonstration warning
    # 2) Clinical risk is NOT computed from simulated vitals
    sim_vital = VitalReading(
        id=str(uuid.uuid4()),
        patient_id=pid,
        device_id="AAROGYAPOD-SIM-001",
        source="simulated",
        heart_rate=135,
        heart_rate_status="valid",
        spo2=88,
        spo2_status="valid",
        temperature_celsius=39.2,
        temperature_status="valid",
        systolic_bp=None,
        diastolic_bp=None,
        bp_status="not_available",
        signal_quality="good",
        is_simulated=True,
        measured_at=datetime.now(timezone.utc),
    )
    session.add(sim_vital)
    session.commit()

    # Non-emergency symptoms + extreme simulated vitals -> MUST remain routine_medical_review (never computed from simulated vitals)
    res_sim = client.post(
        "/api/symptoms/assess",
        json=_valid_assess_payload(
            pid,
            selected_categories=["headache"],
            severity="mild",
            progression="staying_same",
            free_text_description=None,
        ),
    )
    assert res_sim.status_code == 201
    sim_data = res_sim.json()["data"]
    assert sim_data["risk_category"] == "routine_medical_review"
    assert sim_data["is_simulated_context"] is True
    assert sim_data["vital_context"]["used_for_clinical_risk"] is False
    assert "demonstration data" in sim_data["vital_context"]["notice"].lower()

    # Emergency symptom (difficulty_breathing) with Gemini active -> emergency_attention cannot be downgraded
    res_emerg = client.post(
        "/api/symptoms/assess",
        json=_valid_assess_payload(
            pid,
            selected_categories=["difficulty_breathing"],
            severity="mild",
        ),
    )
    assert res_emerg.status_code == 201
    em_data = res_emerg.json()["data"]
    assert em_data["risk_category"] == "emergency_attention"
    assert "RULE_DEMO_EMERG_BREATHING" in em_data["risk_rule_ids"]
    assert em_data["ai_assisted"] is True
    assert "immediate" in em_data["recommended_next_step"].lower()


def test_missing_vitals_displays_honest_unavailable_notice(symptoms_env):
    client, _, _, _ = symptoms_env
    patient = _create_patient(client)
    res = client.post(
        "/api/symptoms/assess",
        json=_valid_assess_payload(patient["id"], free_text_description=None),
    )
    assert res.status_code == 201
    data = res.json()["data"]
    assert data["vital_context"]["has_measurements"] is False
    assert data["vital_context"]["notice"] == "Vital measurements are not available."


def test_gemini_http_client_fallbacks_and_pii_minimization(monkeypatch):
    gateway = HttpGeminiSymptomGateway()

    # 1. Missing API key
    monkeypatch.setattr(settings, "gemini_api_key", None)
    missing = gateway.extract_symptom_info(
        selected_categories=["fever"],
        duration_code="today",
        severity="mild",
        progression="staying_same",
        free_text_description="Mild fever since morning.",
        preferred_language="en",
    )
    assert missing.ai_assisted is False
    assert missing.ai_status == "api_key_missing"

    monkeypatch.setattr(settings, "gemini_api_key", "test-secret-gemini-key-should-never-leak")

    # 2. Timeout fallback
    class TimeoutClient:
        def __init__(self, **_kwargs): ...
        def __enter__(self): return self
        def __exit__(self, *args): ...
        def post(self, *args, **kwargs):
            raise httpx.ReadTimeout("Timed out")

    monkeypatch.setattr(httpx, "Client", TimeoutClient)
    timed_out = gateway.extract_symptom_info(
        selected_categories=["cough"],
        duration_code="1_2_days",
        severity="moderate",
        progression="staying_same",
        free_text_description="Dry cough",
        preferred_language="en",
    )
    assert timed_out.ai_assisted is False
    assert timed_out.ai_status == "timeout"

    # 3. Network unavailable fallback
    class UnavailableClient:
        def __init__(self, **_kwargs): ...
        def __enter__(self): return self
        def __exit__(self, *args): ...
        def post(self, *args, **kwargs):
            raise httpx.ConnectError("Network unreachable")

    monkeypatch.setattr(httpx, "Client", UnavailableClient)
    unavailable = gateway.extract_symptom_info(
        selected_categories=["cough"],
        duration_code="1_2_days",
        severity="moderate",
        progression="staying_same",
        free_text_description="Dry cough",
        preferred_language="en",
    )
    assert unavailable.ai_assisted is False
    assert unavailable.ai_status == "unavailable"

    # 4. Invalid JSON / disallowed clinical claim rejected + PII check on outbound payload
    captured_requests: list[dict] = []

    class InvalidJsonClient:
        def __init__(self, **_kwargs): ...
        def __enter__(self): return self
        def __exit__(self, *args): ...
        def post(self, url, headers=None, json=None):
            captured_requests.append({"url": url, "headers": headers, "json": json})
            return httpx.Response(
                200,
                json={
                    "steps": [
                        {
                            "type": "model_output",
                            "content": [{"type": "text", "text": "{not-valid-json"}],
                        }
                    ]
                },
            )

    monkeypatch.setattr(httpx, "Client", InvalidJsonClient)
    invalid_res = gateway.extract_symptom_info(
        selected_categories=["fever"],
        duration_code="today",
        severity="moderate",
        progression="staying_same",
        free_text_description="Fever since noon",
        preferred_language="kn",
    )
    assert invalid_res.ai_assisted is False
    assert invalid_res.ai_status == "invalid_output"
    assert len(captured_requests) == 1
    sent_input = captured_requests[0]["json"]["input"]
    assert "patient_id" not in sent_input
    assert "mobile_number" not in sent_input
    assert "full_name" not in sent_input
    assert captured_requests[0]["json"]["store"] is False

    # 5. Reject banned prescriptive output even if valid JSON syntax
    class PrescriptiveClient:
        def __init__(self, **_kwargs): ...
        def __enter__(self): return self
        def __exit__(self, *args): ...
        def post(self, *args, **kwargs):
            return httpx.Response(
                200,
                json={
                    "steps": [
                        {
                            "type": "model_output",
                            "content": [
                                {
                                    "type": "text",
                                    "text": json.dumps(
                                        {
                                            "mapped_categories": ["fever"],
                                            "missing_information": [],
                                            "plain_language_summary": "Confirmed diagnosis: take 500 mg tablet antibiotic.",
                                        }
                                    ),
                                }
                            ],
                        }
                    ]
                },
            )

    monkeypatch.setattr(httpx, "Client", PrescriptiveClient)
    rejected = gateway.extract_symptom_info(
        selected_categories=["fever"],
        duration_code="today",
        severity="moderate",
        progression="staying_same",
        free_text_description="High fever",
        preferred_language="en",
    )
    assert rejected.ai_assisted is False
    assert rejected.ai_status == "invalid_output"


def test_staff_only_retrieval_facility_isolation_and_review_workflow(symptoms_env, monkeypatch):
    client, _, fake_cloud, _ = symptoms_env

    # Facility A patient creates assessment
    monkeypatch.setattr(settings, "facility_id", "fac-mandya-001")
    patient_a = _create_patient(client, full_name="Facility A Patient")
    res_a = client.post("/api/symptoms/assess", json=_valid_assess_payload(patient_a["id"]))
    assert res_a.status_code == 201
    assessment_a_id = res_a.json()["data"]["assessment_id"]

    # Facility B patient creates assessment
    monkeypatch.setattr(settings, "facility_id", "fac-mysuru-002")
    patient_b = _create_patient(client, full_name="Facility B Patient")
    res_b = client.post("/api/symptoms/assess", json=_valid_assess_payload(patient_b["id"]))
    assert res_b.status_code == 201
    assessment_b_id = res_b.json()["data"]["assessment_id"]

    # Unauthenticated callers CANNOT browse patient history or review assessments
    assert client.get(f"/api/symptoms/{patient_a['id']}").status_code == 401
    assert client.get(f"/api/symptoms/assessment/{assessment_a_id}").status_code == 401
    assert client.get("/api/symptoms/facility/assessments").status_code == 401
    assert (
        client.post(
            f"/api/symptoms/assessment/{assessment_a_id}/review",
            json={"review_status": "reviewed", "review_note": "Unauthorized attempt"},
        ).status_code
        == 401
    )

    # Facility A healthcare worker signs in
    worker_a_tok = client.post(
        "/api/auth/login",
        json={"email": "worker.f1@aarogyapod.test", "password": "WorkerPass!2026"},
    ).json()["data"]["access_token"]

    # Can retrieve & review Facility A patient
    hist_a = client.get(
        f"/api/symptoms/{patient_a['id']}",
        headers={"Authorization": f"Bearer {worker_a_tok}"},
    )
    assert hist_a.status_code == 200
    assert len(hist_a.json()["data"]) == 1

    single_a = client.get(
        f"/api/symptoms/assessment/{assessment_a_id}",
        headers={"Authorization": f"Bearer {worker_a_tok}"},
    )
    assert single_a.status_code == 200

    fac_list = client.get(
        "/api/symptoms/facility/assessments",
        headers={"Authorization": f"Bearer {worker_a_tok}"},
    )
    assert fac_list.status_code == 200
    assert [item["assessment_id"] for item in fac_list.json()["data"]] == [assessment_a_id]

    review_res = client.post(
        f"/api/symptoms/assessment/{assessment_a_id}/review",
        headers={"Authorization": f"Bearer {worker_a_tok}"},
        json={"review_status": "referred", "review_note": "Referred to PHC physician."},
    )
    assert review_res.status_code == 200
    reviewed = review_res.json()["data"]
    assert reviewed["review_status"] == "referred"
    assert reviewed["reviewed_by_staff_id"] == "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
    assert reviewed["review_note"] == "Referred to PHC physician."

    # Facility A worker CANNOT read or review Facility B patient (403 Forbidden)
    assert (
        client.get(
            f"/api/symptoms/{patient_b['id']}",
            headers={"Authorization": f"Bearer {worker_a_tok}"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/symptoms/assessment/{assessment_b_id}/review",
            headers={"Authorization": f"Bearer {worker_a_tok}"},
            json={"review_status": "reviewed"},
        ).status_code
        == 403
    )

    # Doctor without assigned consultation denied (403); granted once assigned
    doc_tok = client.post(
        "/api/auth/login",
        json={"email": "doctor.f1@aarogyapod.test", "password": "DoctorPass!2026"},
    ).json()["data"]["access_token"]
    assert (
        client.get(
            f"/api/symptoms/assessment/{assessment_a_id}",
            headers={"Authorization": f"Bearer {doc_tok}"},
        ).status_code
        == 403
    )
    fake_cloud.assigned_consultations.add(
        ("cccccccc-cccc-cccc-cccc-cccccccccccc", patient_a["id"], "fac-mandya-001")
    )
    assert (
        client.get(
            f"/api/symptoms/assessment/{assessment_a_id}",
            headers={"Authorization": f"Bearer {doc_tok}"},
        ).status_code
        == 200
    )
