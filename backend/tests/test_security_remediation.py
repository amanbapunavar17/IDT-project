from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
import uuid

import jwt
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.database.connection import build_sqlite_engine, init_db
from app.main import app
from app.models.patient import Patient
from app.models.sync import RevokedToken, SyncOutbox
from app.services.supabase_service import CloudAuthError, SupabaseCloudGateway, get_cloud_gateway
from app.services.sync_service import run_sync_outbox
from tests.test_milestone4_cloud_sync_auth import (
    FakeCloudGateway,
    TEST_JWT_SECRET,
    TEST_KIOSK_KEY,
    _valid_patient_payload,
)


def test_facility_isolation_denies_null_facility_and_unassigned_workers(
    client, monkeypatch
):
    fake_cloud = FakeCloudGateway(reachable=True)
    app.dependency_overrides[get_cloud_gateway] = lambda: fake_cloud

    try:
        # Unassigned patient (facility_id = None)
        monkeypatch.setattr(settings, "facility_id", None)
        unassigned_p = client.post("/api/patients", json=_valid_patient_payload()).json()["data"]

        # Facility B patient
        monkeypatch.setattr(settings, "facility_id", "fac-mysuru-002")
        fac_b_p = client.post("/api/patients", json=_valid_patient_payload()).json()["data"]

        # Facility A worker CANNOT read unassigned OR Facility B records
        worker_a_tok = client.post(
            "/api/auth/login",
            json={"email": "worker.f1@aarogyapod.test", "password": "WorkerPass!2026"},
        ).json()["data"]["access_token"]

        assert (
            client.get(
                f"/api/admin/patients/{unassigned_p['id']}",
                headers={"Authorization": f"Bearer {worker_a_tok}"},
            ).status_code
            == 403
        )
        assert (
            client.get(
                f"/api/admin/patients/{fac_b_p['id']}",
                headers={"Authorization": f"Bearer {worker_a_tok}"},
            ).status_code
            == 403
        )
        overview_a = client.get(
            "/api/admin/overview", headers={"Authorization": f"Bearer {worker_a_tok}"}
        )
        assert overview_a.status_code == 200
        assert overview_a.json()["data"]["total_patients"] == 0

        # Non-admin without facility assignment is denied (403)
        nofac_tok = client.post(
            "/api/auth/login",
            json={"email": "worker.nofac@aarogyapod.test", "password": "WorkerNoFac!2026"},
        ).json()["data"]["access_token"]
        assert (
            client.get(
                "/api/admin/overview", headers={"Authorization": f"Bearer {nofac_tok}"}
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/sync/upload", headers={"Authorization": f"Bearer {nofac_tok}"}
            ).status_code
            == 403
        )

        # Global admin CAN access unassigned records
        admin_tok = client.post(
            "/api/auth/login",
            json={"email": "admin@aarogyapod.test", "password": "AdminPass!2026"},
        ).json()["data"]["access_token"]
        assert (
            client.get(
                f"/api/admin/patients/{unassigned_p['id']}",
                headers={"Authorization": f"Bearer {admin_tok}"},
            ).status_code
            == 200
        )
    finally:
        app.dependency_overrides.pop(get_cloud_gateway, None)


def test_doctor_restricted_to_assigned_consultations_and_denied_audit_logs(
    client, monkeypatch
):
    fake_cloud = FakeCloudGateway(reachable=True)
    app.dependency_overrides[get_cloud_gateway] = lambda: fake_cloud
    monkeypatch.setattr(settings, "facility_id", "fac-mandya-001")

    try:
        p_assigned = client.post("/api/patients", json=_valid_patient_payload()).json()["data"]
        p_unassigned = client.post("/api/patients", json=_valid_patient_payload()).json()["data"]

        doc_login = client.post(
            "/api/auth/login",
            json={"email": "doctor.f1@aarogyapod.test", "password": "DoctorPass!2026"},
        ).json()["data"]
        doc_tok = doc_login["access_token"]
        doc_profile_id = doc_login["staff"]["profile_id"]

        fake_cloud.assigned_consultations.add(
            (doc_profile_id, p_assigned["id"], "fac-mandya-001")
        )

        assert (
            client.get(
                f"/api/admin/patients/{p_assigned['id']}",
                headers={"Authorization": f"Bearer {doc_tok}"},
            ).status_code
            == 200
        )
        assert (
            client.get(
                f"/api/admin/patients/{p_unassigned['id']}",
                headers={"Authorization": f"Bearer {doc_tok}"},
            ).status_code
            == 403
        )
        assert (
            client.get(
                "/api/admin/audit-logs", headers={"Authorization": f"Bearer {doc_tok}"}
            ).status_code
            == 403
        )
    finally:
        app.dependency_overrides.pop(get_cloud_gateway, None)


def test_unauthorized_and_revoked_kiosk_device_rejected(client, monkeypatch):
    fake_cloud = FakeCloudGateway(reachable=True)
    app.dependency_overrides[get_cloud_gateway] = lambda: fake_cloud

    try:
        # 1. Edge proxy device key enforcement when KIOSK_DEVICE_AUTH_REQUIRED=true
        monkeypatch.setattr(settings, "kiosk_device_auth_required", True)
        monkeypatch.setattr(settings, "kiosk_device_key", TEST_KIOSK_KEY)
        assert client.post("/api/patients", json=_valid_patient_payload()).status_code == 401
        assert (
            client.post(
                "/api/patients",
                json=_valid_patient_payload(),
                headers={"X-Kiosk-Device-Key": "wrong-key"},
            ).status_code
            == 401
        )
        ok_resp = client.post(
            "/api/patients",
            json=_valid_patient_payload(),
            headers={"X-Kiosk-Device-Key": TEST_KIOSK_KEY, "X-Kiosk-Device-Id": settings.device_id},
        )
        assert ok_resp.status_code == 201

        monkeypatch.setattr(settings, "kiosk_device_auth_required", False)
        monkeypatch.setattr(settings, "facility_id", "fac-mandya-001")

        worker_tok = client.post(
            "/api/auth/login",
            json={"email": "worker.f1@aarogyapod.test", "password": "WorkerPass!2026"},
        ).json()["data"]["access_token"]

        # 2. Missing backend kiosk key fails closed on sync upload
        monkeypatch.setattr(settings, "kiosk_device_key", None)
        assert (
            client.post(
                "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
            ).status_code
            == 403
        )

        # 3. Revoked kiosk device in cloud fails closed on sync upload
        monkeypatch.setattr(settings, "kiosk_device_key", TEST_KIOSK_KEY)
        fake_cloud.device_revoked = True
        assert (
            client.post(
                "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
            ).status_code
            == 403
        )
    finally:
        app.dependency_overrides.pop(get_cloud_gateway, None)


def test_revoked_staff_token_rejected_immediately_and_stores_hash_only(
    client, isolated_db_session: Session
):
    fake_cloud = FakeCloudGateway(reachable=True)
    app.dependency_overrides[get_cloud_gateway] = lambda: fake_cloud

    try:
        worker_tok = client.post(
            "/api/auth/login",
            json={"email": "worker.f1@aarogyapod.test", "password": "WorkerPass!2026"},
        ).json()["data"]["access_token"]

        assert (
            client.get("/api/auth/me", headers={"Authorization": f"Bearer {worker_tok}"}).status_code
            == 200
        )
        assert (
            client.post(
                "/api/auth/logout", headers={"Authorization": f"Bearer {worker_tok}"}
            ).status_code
            == 200
        )

        # Token must be rejected immediately across all protected routes
        assert (
            client.get("/api/auth/me", headers={"Authorization": f"Bearer {worker_tok}"}).status_code
            == 401
        )
        assert (
            client.get(
                "/api/admin/overview", headers={"Authorization": f"Bearer {worker_tok}"}
            ).status_code
            == 401
        )

        # Verify raw JWT is NOT stored in SQLite (only SHA-256 hex digest)
        revoked_rows = list(isolated_db_session.scalars(select(RevokedToken)).all())
        assert len(revoked_rows) == 1
        assert revoked_rows[0].token_hash != worker_tok
        assert len(revoked_rows[0].token_hash) == 64
    finally:
        app.dependency_overrides.pop(get_cloud_gateway, None)


def test_empty_cloud_upsert_does_not_mark_synced(
    client, isolated_db_session: Session, monkeypatch
):
    fake_cloud = FakeCloudGateway(reachable=True, empty_upsert_response=True)
    app.dependency_overrides[get_cloud_gateway] = lambda: fake_cloud
    monkeypatch.setattr(settings, "facility_id", "fac-mandya-001")
    monkeypatch.setattr(settings, "kiosk_device_key", TEST_KIOSK_KEY)

    try:
        created = client.post("/api/patients", json=_valid_patient_payload()).json()["data"]
        worker_tok = client.post(
            "/api/auth/login",
            json={"email": "worker.f1@aarogyapod.test", "password": "WorkerPass!2026"},
        ).json()["data"]["access_token"]

        sync_res = client.post(
            "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
        )
        assert sync_res.status_code == 200
        assert sync_res.json()["data"]["synced_count"] == 0
        assert sync_res.json()["data"]["failed_count"] == 1

        patient_row = isolated_db_session.get(Patient, created["id"])
        outbox_row = isolated_db_session.scalar(
            select(SyncOutbox).where(SyncOutbox.record_uuid == created["id"])
        )
        assert patient_row is not None and patient_row.sync_status == "pending"
        assert outbox_row is not None and outbox_row.status == "failed"
        assert outbox_row.last_sync_error_code == "CloudSyncConfirmationError"
    finally:
        app.dependency_overrides.pop(get_cloud_gateway, None)


def test_concurrent_sync_and_stale_syncing_recovery(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "concurrent_sync.db"
    engine = build_sqlite_engine(f"sqlite:///{db_file.as_posix()}", is_file_backed=True)
    init_db(target_engine=engine)
    SessionFactory = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)

    monkeypatch.setattr(settings, "facility_id", "fac-mandya-001")
    monkeypatch.setattr(settings, "kiosk_device_key", TEST_KIOSK_KEY)

    class CountingCloudGateway(FakeCloudGateway):
        def __init__(self) -> None:
            super().__init__(reachable=True)
            self.upsert_calls = 0

        def upsert_patient(self, payload):
            self.upsert_calls += 1
            return super().upsert_patient(payload)

    cloud = CountingCloudGateway()
    p_id = str(uuid.uuid4())
    stale_id = str(uuid.uuid4())

    with SessionFactory() as session:
        now = datetime.now(timezone.utc)
        for pid, code in [(p_id, "AP-CONC-0001"), (stale_id, "AP-STAL-0002")]:
            session.add(
                Patient(
                    id=pid,
                    patient_code=code,
                    submission_key=pid,
                    facility_id="fac-mandya-001",
                    full_name="Concurrent Patient",
                    age_years=45,
                    date_of_birth=None,
                    gender="male",
                    mobile_number=None,
                    village_location="Mandya",
                    preferred_language="en",
                    consent_given=True,
                    consent_timestamp=now,
                    consent_version="AAROGYAPOD-CONSENT-V1.0",
                    consent_language="en",
                    consent_text_snapshot="Consent",
                    storage_source="fastapi_sqlite_api",
                    sync_status="pending",
                    created_at=now,
                    updated_at=now,
                )
            )
        session.add(
            SyncOutbox(
                id=str(uuid.uuid4()),
                record_uuid=p_id,
                entity_type="patient",
                operation="upsert",
                facility_id="fac-mandya-001",
                payload_json="{}",
                status="pending",
                retry_count=0,
                created_at=now,
                updated_at=now,
            )
        )
        # Stale syncing row (last_sync_attempt > 10 minutes ago)
        session.add(
            SyncOutbox(
                id=str(uuid.uuid4()),
                record_uuid=stale_id,
                entity_type="patient",
                operation="upsert",
                facility_id="fac-mandya-001",
                payload_json="{}",
                status="syncing",
                retry_count=0,
                last_sync_attempt=now - timedelta(minutes=10),
                created_at=now,
                updated_at=now,
            )
        )
        session.commit()

    def _worker_sync():
        with SessionFactory() as s:
            return run_sync_outbox(s, cloud, staff=cloud.staff_users["worker.f1@aarogyapod.test"]["profile"])

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_worker_sync)
        f2 = pool.submit(_worker_sync)
        r1 = f1.result()
        r2 = f2.result()

    # Both rows uploaded exactly once across the two concurrent sync workers
    assert r1.synced_count + r2.synced_count == 2
    assert cloud.upsert_calls == 2
    engine.dispose()


def test_jwt_audience_and_issuer_validation(monkeypatch):
    gateway = SupabaseCloudGateway()
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_service_role_key", "dummy-service-role")
    monkeypatch.setattr(settings, "supabase_jwt_secret", TEST_JWT_SECRET)

    now = datetime.now(timezone.utc)
    # Wrong audience rejected
    wrong_aud = jwt.encode(
        {
            "sub": "11111111-1111-1111-1111-111111111111",
            "exp": int((now + timedelta(minutes=10)).timestamp()),
            "aud": "wrong-audience",
            "iss": "https://example.supabase.co/auth/v1",
        },
        TEST_JWT_SECRET,
        algorithm="HS256",
    )
    with pytest.raises(CloudAuthError):
        gateway.verify_staff_token(wrong_aud)

    # Wrong issuer rejected
    wrong_iss = jwt.encode(
        {
            "sub": "11111111-1111-1111-1111-111111111111",
            "exp": int((now + timedelta(minutes=10)).timestamp()),
            "aud": "authenticated",
            "iss": "https://attacker.example/auth/v1",
        },
        TEST_JWT_SECRET,
        algorithm="HS256",
    )
    with pytest.raises(CloudAuthError):
        gateway.verify_staff_token(wrong_iss)
