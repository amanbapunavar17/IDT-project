from datetime import datetime, timedelta, timezone
import logging
from pathlib import Path
from typing import Generator
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.database.connection import build_sqlite_engine, get_db, init_db
from app.main import app
from app.models.report import ScreeningReport
from app.models.sync import SyncOutbox
from app.models.vital import VitalReading
from app.schemas.report import REPORT_MEDICAL_DISCLAIMER, UNREVIEWED_STAFF_NOTICE
from app.services.gemini_symptom_service import get_gemini_symptom_gateway
from app.services.report_service import issue_report_session_token
from app.services.supabase_service import get_cloud_gateway
from tests.test_milestone4_cloud_sync_auth import (
    FakeCloudGateway,
    TEST_KIOSK_KEY,
    _valid_patient_payload,
)
from tests.test_milestone6_symptoms import FakeGeminiGateway, _valid_assess_payload


@pytest.fixture()
def reports_env(
    tmp_path: Path, monkeypatch
) -> Generator[tuple[TestClient, Session, FakeCloudGateway, FakeGeminiGateway], None, None]:
    db_file = tmp_path / "m8_reports_test.db"
    engine = build_sqlite_engine(f"sqlite:///{db_file.as_posix()}", is_file_backed=False)
    init_db(target_engine=engine)
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=engine, class_=Session
    )
    session = TestingSessionLocal()
    fake_cloud = FakeCloudGateway(reachable=True)
    fake_gemini = FakeGeminiGateway(configured=True, status="completed")

    monkeypatch.setattr(settings, "facility_id", "fac-mandya-001")
    monkeypatch.setattr(settings, "kiosk_device_key", TEST_KIOSK_KEY)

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


def _create_patient(client: TestClient, full_name: str = "Lakshmi Narayana") -> dict:
    res = client.post("/api/patients", json=_valid_patient_payload(full_name=full_name))
    assert res.status_code == 201, res.text
    return res.json()["data"]


def _insert_vital_reading(
    session: Session,
    *,
    patient_id: str,
    measured_at: datetime,
    source: str = "simulated",
    is_simulated: bool = True,
    heart_rate: int | None = 82,
    heart_rate_status: str = "valid",
    spo2: int | None = 98,
    spo2_status: str = "valid",
    temperature_celsius: float | None = 37.1,
    temperature_status: str = "valid",
    systolic_bp: int | None = None,
    diastolic_bp: int | None = None,
    bp_status: str = "not_available",
    signal_quality: str = "good",
) -> VitalReading:
    row = VitalReading(
        id=str(uuid.uuid4()),
        patient_id=patient_id,
        device_id="SIM-KIOSK-01" if is_simulated else "ESP32-MANDYA-01",
        source=source,
        heart_rate=heart_rate,
        heart_rate_status=heart_rate_status,
        spo2=spo2,
        spo2_status=spo2_status,
        temperature_celsius=temperature_celsius,
        temperature_status=temperature_status,
        systolic_bp=systolic_bp,
        diastolic_bp=diastolic_bp,
        bp_status=bp_status,
        signal_quality=signal_quality,
        is_simulated=is_simulated,
        measured_at=measured_at,
        created_at=measured_at,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def _create_assessment(client: TestClient, patient_id: str, **overrides) -> dict:
    res = client.post(
        "/api/symptoms/assess", json=_valid_assess_payload(patient_id, **overrides)
    )
    assert res.status_code == 201, res.text
    return res.json()["data"]


def _sign_in_staff(client: TestClient, email: str, password: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["data"]["access_token"]


def test_incomplete_screening_rejected_422_and_unknown_patient_404(reports_env):
    client, _, _, _ = reports_env
    patient = _create_patient(client)

    missing_assess = client.post(
        "/api/reports/generate",
        json={"patient_id": patient["id"], "submission_key": str(uuid.uuid4())},
    )
    assert missing_assess.status_code == 422

    unknown_patient = client.post(
        "/api/reports/generate",
        json={"patient_id": str(uuid.uuid4()), "submission_key": str(uuid.uuid4())},
    )
    assert unknown_patient.status_code == 404


def test_generate_report_complete_and_idempotent_without_mobile_leak(reports_env):
    client, session, _, _ = reports_env
    patient = _create_patient(client, full_name="Suresh Gowda")
    vital = _insert_vital_reading(
        session,
        patient_id=patient["id"],
        measured_at=datetime.now(timezone.utc) - timedelta(seconds=30),
        source="simulated",
        is_simulated=True,
    )
    assessment = _create_assessment(
        client,
        patient["id"],
        selected_categories=["fever", "cough"],
        duration_code="3_7_days",
        severity="moderate",
    )

    sub_key = str(uuid.uuid4())
    gen_res = client.post(
        "/api/reports/generate",
        json={
            "patient_id": patient["id"],
            "symptom_assessment_id": assessment["assessment_id"],
            "vital_reading_id": vital.id,
            "submission_key": sub_key,
            "voice_confirmed_used": True,
        },
    )
    assert gen_res.status_code == 201, gen_res.text
    rpt = gen_res.json()["data"]

    assert rpt["report_code"].startswith("AP-RPT-")
    assert rpt["patient_id"] == patient["id"]
    assert rpt["report_status"] == "completed"
    assert rpt["session_access_token"]
    assert "9845098450" not in gen_res.text
    assert "mobile_number" not in rpt["patient_info"]
    assert rpt["patient_info"]["full_name"] == "Suresh Gowda"

    assert rpt["vital_measurements"]["overall_classification"] == "SIMULATED"
    assert rpt["vital_measurements"]["heart_rate"]["classification"] == "SIMULATED"
    assert rpt["vital_measurements"]["blood_pressure"]["classification"] == "UNAVAILABLE"
    assert rpt["vital_measurements"]["blood_pressure"]["systolic"] is None

    assert rpt["symptom_summary"]["selected_categories"] == ["fever", "cough"]
    assert rpt["symptom_summary"]["voice_confirmed_used"] is True
    assert rpt["symptom_summary"]["ai_status"] == "completed"

    assert rpt["preliminary_result"]["preliminary_classification"] == assessment["risk_category"]
    assert rpt["preliminary_result"]["rule_validation_status"] == "NOT_CLINICALLY_VALIDATED"
    assert REPORT_MEDICAL_DISCLAIMER in rpt["preliminary_result"]["disclaimer"]

    assert rpt["healthcare_review"]["review_status"] == "pending_review"
    assert rpt["healthcare_review"]["unreviewed_notice"] == UNREVIEWED_STAFF_NOTICE

    # Idempotent replay by same submission_key & symptom_assessment_id
    replay = client.post(
        "/api/reports/generate",
        json={
            "patient_id": patient["id"],
            "symptom_assessment_id": assessment["assessment_id"],
            "submission_key": sub_key,
        },
    )
    assert replay.status_code == 201
    assert replay.json()["data"]["report_id"] == rpt["report_id"]
    assert len(session.scalars(select(ScreeningReport)).all()) == 1

    # Conflicting submission_key for another patient returns 409
    p2 = _create_patient(client, full_name="Other Patient")
    _create_assessment(client, p2["id"])
    conflict = client.post(
        "/api/reports/generate",
        json={"patient_id": p2["id"], "submission_key": sub_key},
    )
    assert conflict.status_code == 409


def test_vitals_classifications_unavailable_real_simulated_and_invalid(reports_env):
    client, session, _, _ = reports_env

    # 1) Missing vitals -> UNAVAILABLE + completed_partial_vitals (never fabricates values)
    p_missing = _create_patient(client, full_name="No Vitals Patient")
    a_missing = _create_assessment(client, p_missing["id"])
    r_missing = client.post(
        "/api/reports/generate",
        json={"patient_id": p_missing["id"], "symptom_assessment_id": a_missing["assessment_id"]},
    ).json()["data"]
    assert r_missing["report_status"] == "completed_partial_vitals"
    assert r_missing["vital_measurements"]["has_any_measurements"] is False
    assert r_missing["vital_measurements"]["overall_classification"] == "UNAVAILABLE"
    assert r_missing["vital_measurements"]["heart_rate"]["value"] is None
    assert r_missing["vital_measurements"]["heart_rate"]["classification"] == "UNAVAILABLE"
    assert r_missing["vital_measurements"]["spo2"]["classification"] == "UNAVAILABLE"
    assert r_missing["vital_measurements"]["temperature"]["classification"] == "UNAVAILABLE"
    assert r_missing["vital_measurements"]["blood_pressure"]["classification"] == "UNAVAILABLE"

    # 2) REAL hardware reading with UNAVAILABLE BP
    p_real = _create_patient(client, full_name="Real Sensor Patient")
    _insert_vital_reading(
        session,
        patient_id=p_real["id"],
        measured_at=datetime.now(timezone.utc),
        source="esp32",
        is_simulated=False,
        heart_rate=76,
        spo2=99,
        temperature_celsius=36.8,
        bp_status="not_available",
    )
    a_real = _create_assessment(client, p_real["id"])
    r_real = client.post(
        "/api/reports/generate",
        json={"patient_id": p_real["id"], "symptom_assessment_id": a_real["assessment_id"]},
    ).json()["data"]
    assert r_real["report_status"] == "completed"
    assert r_real["vital_measurements"]["overall_classification"] == "REAL"
    assert r_real["vital_measurements"]["heart_rate"]["classification"] == "REAL"
    assert r_real["vital_measurements"]["heart_rate"]["value"] == 76.0
    assert r_real["vital_measurements"]["blood_pressure"]["classification"] == "UNAVAILABLE"

    # 3) INVALID sensor reading (disconnected HR + invalid SpO2)
    p_inv = _create_patient(client, full_name="Invalid Sensor Patient")
    _insert_vital_reading(
        session,
        patient_id=p_inv["id"],
        measured_at=datetime.now(timezone.utc),
        source="esp32",
        is_simulated=False,
        heart_rate=None,
        heart_rate_status="sensor_disconnected",
        spo2=None,
        spo2_status="invalid_reading",
        temperature_celsius=37.4,
        temperature_status="valid",
    )
    a_inv = _create_assessment(client, p_inv["id"])
    r_inv = client.post(
        "/api/reports/generate",
        json={"patient_id": p_inv["id"], "symptom_assessment_id": a_inv["assessment_id"]},
    ).json()["data"]
    assert r_inv["report_status"] == "completed_partial_vitals"
    assert r_inv["vital_measurements"]["heart_rate"]["classification"] == "INVALID"
    assert r_inv["vital_measurements"]["heart_rate"]["value"] is None
    assert r_inv["vital_measurements"]["spo2"]["classification"] == "INVALID"
    assert r_inv["vital_measurements"]["temperature"]["classification"] == "REAL"


def test_preserves_urgent_m6_classification_without_override(reports_env):
    client, _, _, _ = reports_env
    patient = _create_patient(client, full_name="Urgent Case Patient")
    urgent_assess = _create_assessment(
        client,
        patient["id"],
        selected_categories=["difficulty_breathing", "chest_discomfort"],
        severity="severe",
        progression="getting_worse",
        additional_answers={
            "has_difficulty_breathing": "yes",
            "has_chest_discomfort": "yes",
            "lost_consciousness": "no",
        },
    )
    assert urgent_assess["risk_category"] == "emergency_attention"

    rpt = client.post(
        "/api/reports/generate",
        json={
            "patient_id": patient["id"],
            "symptom_assessment_id": urgent_assess["assessment_id"],
        },
    ).json()["data"]
    assert rpt["preliminary_result"]["preliminary_classification"] == "emergency_attention"
    assert rpt["preliminary_result"]["triggered_rules"]


def test_session_scope_excludes_previous_screening_vitals(reports_env):
    client, session, _, _ = reports_env
    patient = _create_patient(client)

    old_time = datetime.now(timezone.utc) - timedelta(minutes=10)
    _insert_vital_reading(
        session,
        patient_id=patient["id"],
        measured_at=old_time,
        heart_rate=110,
    )
    first_assess = _create_assessment(client, patient["id"])
    first_report = client.post(
        "/api/reports/generate",
        json={"patient_id": patient["id"], "symptom_assessment_id": first_assess["assessment_id"]},
    ).json()["data"]
    assert first_report["vital_measurements"]["heart_rate"]["value"] == 110.0

    # Second screening later WITHOUT new vitals must NOT leak session-1 vitals
    second_assess = _create_assessment(client, patient["id"])
    second_report = client.post(
        "/api/reports/generate",
        json={"patient_id": patient["id"], "symptom_assessment_id": second_assess["assessment_id"]},
    ).json()["data"]
    assert second_report["report_id"] != first_report["report_id"]
    assert second_report["vital_measurements"]["overall_classification"] == "UNAVAILABLE"


def test_auth_rbac_facility_isolation_and_session_token_boundaries(reports_env):
    client, session, fake_cloud, _ = reports_env
    patient = _create_patient(client, full_name="Mandya Patient")
    assessment = _create_assessment(client, patient["id"])
    gen = client.post(
        "/api/reports/generate",
        json={"patient_id": patient["id"], "symptom_assessment_id": assessment["assessment_id"]},
    ).json()["data"]
    report_id = gen["report_id"]
    report_code = gen["report_code"]
    session_token = gen["session_access_token"]

    # Unauthenticated calls fail 401
    assert client.get(f"/api/reports/{report_id}").status_code == 401
    assert client.get(f"/api/reports/by-code/{report_code}").status_code == 401
    assert client.get(f"/api/reports/{report_id}/download").status_code == 401
    assert client.get("/api/reports/facility/list").status_code == 401
    assert client.get(f"/api/patients/{patient['id']}/reports").status_code == 401
    assert client.get(f"/api/patients/{patient['id']}/health-record").status_code == 401
    assert (
        client.post(
            f"/api/reports/{report_id}/review",
            json={"review_status": "reviewed"},
        ).status_code
        == 401
    )

    # Active session HMAC token allows read/download for THIS report only
    by_id = client.get(
        f"/api/reports/{report_id}",
        headers={"X-Kiosk-Session-Token": session_token},
    )
    assert by_id.status_code == 200
    assert by_id.json()["data"]["report_code"] == report_code

    by_code = client.get(
        f"/api/reports/by-code/{report_code}",
        headers={"X-Kiosk-Session-Token": session_token},
    )
    assert by_code.status_code == 200

    dl_json = client.get(
        f"/api/reports/{report_id}/download?format=json",
        headers={"X-Kiosk-Session-Token": session_token},
    )
    assert dl_json.status_code == 200
    assert "application/json" in dl_json.headers["content-type"]
    assert "9845098450" not in dl_json.text
    assert dl_json.json()["session_access_token"] is None

    # URL-based session_token query parameter MUST be rejected (401)
    rejected_url_dl = client.get(
        f"/api/reports/{report_id}/download?format=html&session_token={session_token}"
    )
    assert rejected_url_dl.status_code == 401

    # Valid header-based download succeeds
    dl_html = client.get(
        f"/api/reports/{report_id}/download?format=html",
        headers={"X-Kiosk-Session-Token": session_token},
    )
    assert dl_html.status_code == 200
    assert "<!DOCTYPE html>" in dl_html.text
    assert REPORT_MEDICAL_DISCLAIMER in dl_html.text
    assert "9845098450" not in dl_html.text
    assert session_token not in dl_html.text

    # Invalid/tampered session token rejected
    assert (
        client.get(
            f"/api/reports/{report_id}",
            headers={"X-Kiosk-Session-Token": "forged.token"},
        ).status_code
        == 401
    )
    # Session token must NEVER grant longitudinal health record access
    assert (
        client.get(
            f"/api/patients/{patient['id']}/health-record",
            headers={"X-Kiosk-Session-Token": session_token},
        ).status_code
        == 401
    )

    # Cross-facility staff isolation (worker from fac-other-999 vs fac-mandya-001)
    row = session.get(ScreeningReport, report_id)
    assert row is not None
    row.facility_id = "fac-other-999"
    session.commit()

    worker_tok = _sign_in_staff(client, "worker.f1@aarogyapod.test", "WorkerPass!2026")
    assert (
        client.get(
            f"/api/reports/{report_id}",
            headers={"Authorization": f"Bearer {worker_tok}"},
        ).status_code
        == 403
    )

    # Restore facility to fac-mandya-001 for doctor assignment & review tests
    row.facility_id = "fac-mandya-001"
    session.commit()

    doctor_tok = _sign_in_staff(client, "doctor.f1@aarogyapod.test", "DoctorPass!2026")
    # Unassigned doctor blocked 403
    assert (
        client.get(
            f"/api/patients/{patient['id']}/health-record",
            headers={"Authorization": f"Bearer {doctor_tok}"},
        ).status_code
        == 403
    )

    # Assign doctor consultation -> full read & review granted
    fake_cloud.assigned_consultations.add(
        ("cccccccc-cccc-cccc-cccc-cccccccccccc", patient["id"], "fac-mandya-001")
    )
    hr_res = client.get(
        f"/api/patients/{patient['id']}/health-record",
        headers={"Authorization": f"Bearer {doctor_tok}"},
    )
    assert hr_res.status_code == 200
    hr = hr_res.json()["data"]
    assert hr["patient"]["patient_id"] == patient["id"]
    assert len(hr["reports"]) == 1
    assert len(hr["symptom_assessments"]) == 1

    hist_res = client.get(
        f"/api/patients/{patient['id']}/reports",
        headers={"Authorization": f"Bearer {doctor_tok}"},
    )
    assert hist_res.status_code == 200
    assert len(hist_res.json()["data"]) == 1

    review_res = client.post(
        f"/api/reports/{report_id}/review",
        headers={"Authorization": f"Bearer {doctor_tok}"},
        json={
            "review_status": "referred",
            "review_note": "Advised PHC doctor checkup within 24 hours.",
            "follow_up_recommendation": "Repeat temperature check tomorrow morning.",
        },
    )
    assert review_res.status_code == 200
    reviewed = review_res.json()["data"]
    assert reviewed["healthcare_review"]["review_status"] == "referred"
    assert reviewed["healthcare_review"]["reviewed_by_name"] == "Dr. Ravi Kumar"
    assert reviewed["healthcare_review"]["unreviewed_notice"] is None


def test_offline_persistence_and_cloud_sync_order_retry_and_conflict(reports_env):
    client, session, fake_cloud, _ = reports_env

    # Create patient, assessment, and report completely OFFLINE
    fake_cloud.reachable = False
    patient = _create_patient(client, full_name="Offline Village Patient")
    _insert_vital_reading(
        session,
        patient_id=patient["id"],
        measured_at=datetime.now(timezone.utc),
    )
    assess = _create_assessment(client, patient["id"])
    rpt = client.post(
        "/api/reports/generate",
        json={"patient_id": patient["id"], "symptom_assessment_id": assess["assessment_id"]},
    ).json()["data"]
    report_id = rpt["report_id"]

    outbox_row = session.scalar(
        select(SyncOutbox).where(
            SyncOutbox.entity_type == "screening_report",
            SyncOutbox.record_uuid == report_id,
        )
    )
    assert outbox_row is not None
    assert outbox_row.status == "pending"

    # Bring cloud back up and test transient failure -> retry -> sync confirmation
    fake_cloud.reachable = True
    worker_tok = _sign_in_staff(client, "worker.f1@aarogyapod.test", "WorkerPass!2026")

    fake_cloud.fail_next_upsert = True
    first_try = client.post(
        "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
    )
    assert first_try.status_code == 200
    assert first_try.json()["data"]["failed_count"] == 1
    assert first_try.json()["data"]["synced_count"] == 1  # patient succeeded, report hit transient error

    second_try = client.post(
        "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
    )
    assert second_try.status_code == 200
    assert second_try.json()["data"]["synced_count"] == 1
    assert patient["id"] in fake_cloud.remote_patients
    assert report_id in fake_cloud.remote_reports

    local_rpt = session.get(ScreeningReport, report_id)
    assert local_rpt is not None
    assert local_rpt.sync_status == "synced"

    # Duplicate sync prevention
    third_try = client.post(
        "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
    )
    assert third_try.json()["data"]["attempted_count"] == 0

    # Conflict protection: remote reviewed report must NOT be overwritten by pending local edits
    p2 = _create_patient(client, full_name="Conflict Patient")
    a2 = _create_assessment(client, p2["id"])
    r2 = client.post(
        "/api/reports/generate",
        json={"patient_id": p2["id"], "symptom_assessment_id": a2["assessment_id"]},
    ).json()["data"]
    future_ts = (datetime.now(timezone.utc) + timedelta(hours=3)).isoformat()
    fake_cloud.remote_reports[r2["report_id"]] = {
        "id": r2["report_id"],
        "updated_at": future_ts,
        "review_status": "reviewed",
        "review_note": "Reviewed from cloud clinician portal",
    }

    sync_conflict = client.post(
        "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
    )
    assert sync_conflict.status_code == 200
    assert sync_conflict.json()["data"]["conflict_skipped_count"] == 1
    assert (
        fake_cloud.remote_reports[r2["report_id"]]["review_note"]
        == "Reviewed from cloud clinician portal"
    )


def test_security_hardening_no_url_tokens_expiry_enumeration_and_log_privacy(
    reports_env, caplog
):
    client, session, _, _ = reports_env
    aarogyapod_logger = logging.getLogger("aarogyapod")
    aarogyapod_logger.addHandler(caplog.handler)
    caplog.set_level(logging.INFO, logger="aarogyapod")

    try:
        p1 = _create_patient(client, full_name="Secret Name One", )
        a1 = _create_assessment(client, p1["id"])
        r1 = client.post(
            "/api/reports/generate",
            json={"patient_id": p1["id"], "symptom_assessment_id": a1["assessment_id"]},
        ).json()["data"]

        p2 = _create_patient(client, full_name="Secret Name Two")
        a2 = _create_assessment(client, p2["id"])
        r2 = client.post(
            "/api/reports/generate",
            json={"patient_id": p2["id"], "symptom_assessment_id": a2["assessment_id"]},
        ).json()["data"]

        r1_id, r1_code, r1_tok = r1["report_id"], r1["report_code"], r1["session_access_token"]
        r2_id, r2_code, r2_tok = r2["report_id"], r2["report_code"], r2["session_access_token"]

        # 1. URL query ?session_token= is strictly rejected everywhere
        assert (
            client.get(
                f"/api/reports/{r1_id}/download?format=json&session_token={r1_tok}"
            ).status_code
            == 401
        )
        assert (
            client.get(
                f"/api/reports/{r1_id}?session_token={r1_tok}"
            ).status_code
            == 401
        )
        assert (
            client.get(
                f"/api/reports/by-code/{r1_code}?session_token={r1_tok}"
            ).status_code
            == 401
        )

        # 2. Cross-patient token isolation (Patient 1 token CANNOT access Patient 2 report)
        assert (
            client.get(
                f"/api/reports/{r2_id}", headers={"X-Kiosk-Session-Token": r1_tok}
            ).status_code
            == 401
        )
        assert (
            client.get(
                f"/api/reports/by-code/{r2_code}",
                headers={"X-Kiosk-Session-Token": r1_tok},
            ).status_code
            == 401
        )
        assert (
            client.get(
                f"/api/reports/{r2_id}/download?format=html",
                headers={"X-Kiosk-Session-Token": r1_tok},
            ).status_code
            == 401
        )

        # 3. Expired kiosk HMAC token is rejected 401 across all report endpoints
        expired_tok = issue_report_session_token(
            r1_id, p1["id"], ttl_seconds=1, now_ts=1_600_000_000
        )
        assert (
            client.get(
                f"/api/reports/{r1_id}", headers={"X-Kiosk-Session-Token": expired_tok}
            ).status_code
            == 401
        )
        assert (
            client.get(
                f"/api/reports/by-code/{r1_code}",
                headers={"X-Kiosk-Session-Token": expired_tok},
            ).status_code
            == 401
        )
        assert (
            client.get(
                f"/api/reports/{r1_id}/download?format=json",
                headers={"X-Kiosk-Session-Token": expired_tok},
            ).status_code
            == 401
        )

        # 4. Error responses NEVER leak whether an unauthorized report code exists
        fake_code = "AP-RPT-0000FFFF"
        unauth_real = client.get(f"/api/reports/by-code/{r1_code}")
        unauth_fake = client.get(f"/api/reports/by-code/{fake_code}")
        assert unauth_real.status_code == 401
        assert unauth_fake.status_code == 401
        assert unauth_real.json() == unauth_fake.json()

        bad_tok_real = client.get(
            f"/api/reports/by-code/{r1_code}",
            headers={"X-Kiosk-Session-Token": r2_tok},
        )
        bad_tok_fake = client.get(
            f"/api/reports/by-code/{fake_code}",
            headers={"X-Kiosk-Session-Token": r2_tok},
        )
        assert bad_tok_real.status_code == 401
        assert bad_tok_fake.status_code == 401
        assert bad_tok_real.json() == bad_tok_fake.json()

        # Cross-facility staff probing by-code gets identical 404 without confirming existence
        row = session.get(ScreeningReport, r2_id)
        assert row is not None
        row.facility_id = "fac-other-999"
        session.commit()

        worker_tok = _sign_in_staff(client, "worker.f1@aarogyapod.test", "WorkerPass!2026")
        cross_fac_real = client.get(
            f"/api/reports/by-code/{r2_code}",
            headers={"Authorization": f"Bearer {worker_tok}"},
        )
        cross_fac_fake = client.get(
            f"/api/reports/by-code/{fake_code}",
            headers={"Authorization": f"Bearer {worker_tok}"},
        )
        assert cross_fac_real.status_code == 404
        assert cross_fac_fake.status_code == 404
        assert cross_fac_real.json() == cross_fac_fake.json()

        # Unassigned doctor probing same-facility report by-code also receives uniform 404
        doctor_tok = _sign_in_staff(client, "doctor.f1@aarogyapod.test", "DoctorPass!2026")
        unassigned_real = client.get(
            f"/api/reports/by-code/{r1_code}",
            headers={"Authorization": f"Bearer {doctor_tok}"},
        )
        unassigned_fake = client.get(
            f"/api/reports/by-code/{fake_code}",
            headers={"Authorization": f"Bearer {doctor_tok}"},
        )
        assert unassigned_real.status_code == 404
        assert unassigned_fake.status_code == 404
        assert unassigned_real.json() == unassigned_fake.json()

        # Valid header token & authorized staff JWT work properly
        assert (
            client.get(
                f"/api/reports/by-code/{r1_code}",
                headers={"Authorization": f"Bearer {worker_tok}"},
            ).status_code
            == 200
        )

        # 5. Logs must NEVER contain tokens, patient names, or mobile numbers
        combined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
        assert r1_tok not in combined_logs
        assert r2_tok not in combined_logs
        assert expired_tok not in combined_logs
        assert worker_tok not in combined_logs
        assert "Secret Name One" not in combined_logs
        assert "Secret Name Two" not in combined_logs
        assert "9845098450" not in combined_logs
    finally:
        aarogyapod_logger.removeHandler(caplog.handler)
