from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional
import uuid

import jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_secret_value
from app.database.connection import build_sqlite_engine, init_db
from app.main import app
from app.models.patient import Patient
from app.models.sync import SyncOutbox
from app.schemas.auth import StaffProfileOut, StaffSessionOut
from app.services.supabase_service import (
    CloudAuthError,
    CloudDeviceError,
    CloudSyncConfirmationError,
    CloudUnavailableError,
    get_cloud_gateway,
)

TEST_JWT_SECRET = "test-only-hs256-secret-key-for-aarogyapod-m4"
TEST_KIOSK_KEY = "test-provisioned-kiosk-device-secret"


class FakeCloudGateway:
    """In-memory deterministic cloud double for testing sync, auth, device checks, and conflict rules."""

    def __init__(
        self,
        reachable: bool = True,
        fail_next_upsert: bool = False,
        empty_upsert_response: bool = False,
        device_active: bool = True,
        device_revoked: bool = False,
    ) -> None:
        self.reachable = reachable
        self.fail_next_upsert = fail_next_upsert
        self.empty_upsert_response = empty_upsert_response
        self.device_active = device_active
        self.device_revoked = device_revoked
        self.device_credential_hash = hash_secret_value(TEST_KIOSK_KEY)
        self.remote_patients: dict[str, dict[str, Any]] = {}
        self.remote_reports: dict[str, dict[str, Any]] = {}
        self.assigned_consultations: set[tuple[str, str, str]] = set()
        self.audit_logs: list[dict[str, Any]] = []
        self.staff_users: dict[str, dict[str, Any]] = {
            "admin@aarogyapod.test": {
                "password": "AdminPass!2026",
                "profile": StaffProfileOut(
                    auth_user_id="11111111-1111-1111-1111-111111111111",
                    profile_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                    full_name="Dr. Asha Admin",
                    role="admin",
                    facility_id=None,
                    is_active=True,
                ),
            },
            "worker.f1@aarogyapod.test": {
                "password": "WorkerPass!2026",
                "profile": StaffProfileOut(
                    auth_user_id="22222222-2222-2222-2222-222222222222",
                    profile_id="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
                    full_name="Kiran Health Worker",
                    role="healthcare_worker",
                    facility_id="fac-mandya-001",
                    is_active=True,
                ),
            },
            "worker.nofac@aarogyapod.test": {
                "password": "WorkerNoFac!2026",
                "profile": StaffProfileOut(
                    auth_user_id="44444444-4444-4444-4444-444444444444",
                    profile_id="dddddddd-dddd-dddd-dddd-dddddddddddd",
                    full_name="Unassigned Worker",
                    role="healthcare_worker",
                    facility_id=None,
                    is_active=True,
                ),
            },
            "doctor.f1@aarogyapod.test": {
                "password": "DoctorPass!2026",
                "profile": StaffProfileOut(
                    auth_user_id="33333333-3333-3333-3333-333333333333",
                    profile_id="cccccccc-cccc-cccc-cccc-cccccccccccc",
                    full_name="Dr. Ravi Kumar",
                    role="doctor",
                    facility_id="fac-mandya-001",
                    is_active=True,
                ),
            },
        }

    def is_configured(self) -> bool:
        return True

    def check_health(self) -> dict[str, Any]:
        return {
            "configured": True,
            "status": "connected" if self.reachable else "unavailable",
        }

    def verify_kiosk_device(
        self,
        device_id: str,
        credential_hash: str,
        expected_facility_id: Optional[str],
    ) -> None:
        if not self.reachable:
            raise CloudUnavailableError("KIOSK_DEVICE_VERIFICATION_UNAVAILABLE", "Cloud unavailable.")
        if device_id != settings.device_id:
            raise CloudDeviceError("KIOSK_DEVICE_UNKNOWN", "Unknown kiosk device.")
        if not self.device_active or self.device_revoked:
            raise CloudDeviceError("KIOSK_DEVICE_REVOKED", "Kiosk device revoked or inactive.")
        if credential_hash != self.device_credential_hash:
            raise CloudDeviceError("KIOSK_DEVICE_INVALID", "Invalid kiosk device credential.")

    def make_token(
        self,
        profile: StaffProfileOut,
        expired: bool = False,
        audience: str = "authenticated",
    ) -> str:
        exp = datetime.now(timezone.utc) + (
            timedelta(minutes=-10) if expired else timedelta(minutes=30)
        )
        return jwt.encode(
            {"sub": profile.auth_user_id, "exp": int(exp.timestamp()), "aud": audience},
            TEST_JWT_SECRET,
            algorithm="HS256",
        )

    def sign_in_staff(self, email: str, password: str) -> StaffSessionOut:
        if not self.reachable:
            raise CloudUnavailableError("CLOUD_UNAVAILABLE", "Supabase Auth unreachable.")
        entry = self.staff_users.get(email.strip().lower())
        if not entry or entry["password"] != password:
            raise CloudAuthError("INVALID_CREDENTIALS", "Invalid email or password.")
        profile: StaffProfileOut = entry["profile"]
        token = self.make_token(profile)
        return StaffSessionOut(access_token=token, staff=profile)

    def verify_staff_token(self, token: str) -> StaffProfileOut:
        try:
            decoded = jwt.decode(
                token,
                TEST_JWT_SECRET,
                algorithms=["HS256"],
                audience="authenticated",
                options={"require": ["exp", "sub", "aud"]},
            )
        except jwt.ExpiredSignatureError as exc:
            raise CloudAuthError("TOKEN_EXPIRED", "Staff session token has expired.") from exc
        except jwt.InvalidTokenError as exc:
            raise CloudAuthError("INVALID_TOKEN", "Invalid staff session token.") from exc

        sub = decoded.get("sub")
        for entry in self.staff_users.values():
            if entry["profile"].auth_user_id == sub:
                return entry["profile"]
        raise CloudAuthError("STAFF_PROFILE_MISSING", "Staff profile not found.")

    def doctor_has_assigned_consultation(
        self,
        doctor_profile_id: str,
        patient_id: str,
        facility_id: str,
    ) -> bool:
        return (doctor_profile_id, patient_id, facility_id) in self.assigned_consultations

    def get_remote_patient_updated_at(self, patient_id: str) -> Optional[datetime]:
        if not self.reachable:
            raise CloudUnavailableError("CLOUD_UNAVAILABLE", "Cloud unreachable.")
        row = self.remote_patients.get(patient_id)
        if not row:
            return None
        return datetime.fromisoformat(str(row["updated_at"]).replace("Z", "+00:00"))

    def upsert_patient(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.reachable:
            raise CloudUnavailableError("CLOUD_UNAVAILABLE", "Cloud unreachable.")
        if self.fail_next_upsert:
            self.fail_next_upsert = False
            raise RuntimeError("Simulated transient postgrest timeout")
        if self.empty_upsert_response:
            raise CloudSyncConfirmationError("Empty confirmation from cloud upsert.")
        self.remote_patients[payload["id"]] = payload
        return payload

    def get_remote_report_meta(self, report_id: str) -> Optional[dict[str, Any]]:
        if not self.reachable:
            raise CloudUnavailableError("CLOUD_UNAVAILABLE", "Cloud unreachable.")
        row = self.remote_reports.get(report_id)
        if not row:
            return None
        return {
            "updated_at": row.get("updated_at"),
            "review_status": row.get("review_status"),
        }

    def upsert_screening_report(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.reachable:
            raise CloudUnavailableError("CLOUD_UNAVAILABLE", "Cloud unreachable.")
        if self.fail_next_upsert:
            self.fail_next_upsert = False
            raise RuntimeError("Simulated transient postgrest timeout")
        if self.empty_upsert_response:
            raise CloudSyncConfirmationError("Empty confirmation from cloud report upsert.")
        self.remote_reports[payload["id"]] = payload
        return payload

    def insert_audit_log(
        self,
        staff_user_id: Optional[str],
        action: str,
        resource_type: str,
        resource_id: Optional[str],
    ) -> None:
        self.audit_logs.append(
            {
                "staff_user_id": staff_user_id,
                "action": action,
                "resource_type": resource_type,
                "resource_id": resource_id,
            }
        )


def _valid_patient_payload(**overrides):
    payload = {
        "full_name": "Kaveri Devi",
        "age_years": 62,
        "date_of_birth": None,
        "gender": "female",
        "mobile_number": "9845098450",
        "village_location": "Srirangapatna",
        "preferred_language": "kn",
        "consent": {
            "consent_given": True,
            "consent_timestamp": datetime.now(timezone.utc).isoformat(),
            "consent_version": "AAROGYAPOD-CONSENT-V1.0",
            "consent_language": "kn",
            "consent_text_snapshot": "Consent confirmed.",
        },
        "submission_key": str(uuid.uuid4()),
    }
    payload.update(overrides)
    return payload


def test_supabase_sql_migrations_and_rls_structure():
    migrations_dir = Path(__file__).resolve().parents[2] / "supabase" / "migrations"
    schema_sql = (migrations_dir / "001_initial_schema.sql").read_text(encoding="utf-8")
    rls_sql = (migrations_dir / "002_row_level_security.sql").read_text(encoding="utf-8")

    expected_tables = [
        "healthcare_facilities",
        "kiosk_devices",
        "staff_profiles",
        "patients",
        "health_records",
        "vital_readings",
        "screening_results",
        "consultations",
        "audit_logs",
    ]
    for tbl in expected_tables:
        assert f"CREATE TABLE IF NOT EXISTS public.{tbl}" in schema_sql
        assert f"ALTER TABLE public.{tbl} ENABLE ROW LEVEL SECURITY;" in rls_sql

    assert "TO anon" not in rls_sql
    assert "current_staff_role() = 'healthcare_worker'" in rls_sql
    assert "current_staff_role() = 'doctor'" in rls_sql
    assert "is_admin_in_scope" in rls_sql
    assert "c.facility_id = public.current_staff_facility_id()" in rls_sql
    assert "audit_logs_authenticated_insert" not in rls_sql or "CREATE POLICY audit_logs_authenticated_insert" not in rls_sql


def test_patient_journey_requires_zero_authentication_even_offline(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["cloud"]["status"] == "not_configured"

    created = client.post("/api/patients", json=_valid_patient_payload())
    assert created.status_code == 201
    patient = created.json()["data"]

    fetched = client.get(f"/api/patients/{patient['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["data"]["patient_code"] == patient["patient_code"]

    searched = client.get("/api/patients/search", params={"query": "9845098450"})
    assert searched.status_code == 200
    assert searched.json()["data"]["kind"] == "single"


def test_staff_authentication_roles_expired_token_and_facility_isolation(
    client, isolated_db_session: Session, monkeypatch
):
    fake_cloud = FakeCloudGateway(reachable=True)
    app.dependency_overrides[get_cloud_gateway] = lambda: fake_cloud

    try:
        bad_login = client.post(
            "/api/auth/login",
            json={"email": "worker.f1@aarogyapod.test", "password": "wrong-password"},
        )
        assert bad_login.status_code == 401

        assert client.post("/api/sync/upload").status_code == 401
        assert client.get("/api/admin/overview").status_code == 401

        worker_profile = fake_cloud.staff_users["worker.f1@aarogyapod.test"]["profile"]
        expired_tok = fake_cloud.make_token(worker_profile, expired=True)
        assert (
            client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_tok}"}).status_code
            == 401
        )

        # Doctor can view overview (with empty audit logs), CANNOT trigger sync or audit-logs endpoint
        doc_tok = client.post(
            "/api/auth/login",
            json={"email": "doctor.f1@aarogyapod.test", "password": "DoctorPass!2026"},
        ).json()["data"]["access_token"]
        doc_overview = client.get(
            "/api/admin/overview", headers={"Authorization": f"Bearer {doc_tok}"}
        )
        assert doc_overview.status_code == 200
        assert doc_overview.json()["data"]["recent_audit_logs"] == []
        assert (
            client.get("/api/admin/audit-logs", headers={"Authorization": f"Bearer {doc_tok}"}).status_code
            == 403
        )
        assert (
            client.post("/api/sync/upload", headers={"Authorization": f"Bearer {doc_tok}"}).status_code
            == 403
        )

        # Cross-facility isolation
        monkeypatch.setattr(settings, "facility_id", "fac-mysuru-999")
        created_other_fac = client.post("/api/patients", json=_valid_patient_payload()).json()["data"]
        monkeypatch.setattr(settings, "facility_id", None)

        worker_tok = client.post(
            "/api/auth/login",
            json={"email": "worker.f1@aarogyapod.test", "password": "WorkerPass!2026"},
        ).json()["data"]["access_token"]
        assert (
            client.get(
                f"/api/admin/patients/{created_other_fac['id']}",
                headers={"Authorization": f"Bearer {worker_tok}"},
            ).status_code
            == 403
        )

        # Global admin CAN inspect across facilities
        admin_tok = client.post(
            "/api/auth/login",
            json={"email": "admin@aarogyapod.test", "password": "AdminPass!2026"},
        ).json()["data"]["access_token"]
        assert (
            client.get(
                f"/api/admin/patients/{created_other_fac['id']}",
                headers={"Authorization": f"Bearer {admin_tok}"},
            ).status_code
            == 200
        )

        # Logout revokes token immediately server-side
        assert (
            client.post("/api/auth/logout", headers={"Authorization": f"Bearer {admin_tok}"}).status_code
            == 200
        )
        assert (
            client.get("/api/auth/me", headers={"Authorization": f"Bearer {admin_tok}"}).status_code
            == 401
        )
    finally:
        app.dependency_overrides.pop(get_cloud_gateway, None)


def test_sqlite_outbox_sync_retry_dedup_and_conflict_resolution(
    client, isolated_db_session: Session, monkeypatch
):
    fake_cloud = FakeCloudGateway(reachable=False)
    app.dependency_overrides[get_cloud_gateway] = lambda: fake_cloud
    monkeypatch.setattr(settings, "facility_id", "fac-mandya-001")
    monkeypatch.setattr(settings, "kiosk_device_key", TEST_KIOSK_KEY)

    try:
        created = client.post("/api/patients", json=_valid_patient_payload()).json()["data"]
        patient_id = created["id"]

        outbox_row = isolated_db_session.scalar(
            select(SyncOutbox).where(SyncOutbox.record_uuid == patient_id)
        )
        assert outbox_row is not None
        assert outbox_row.status == "pending"
        # Outbox must not duplicate full patient PII in payload_json
        assert "Kaveri Devi" not in outbox_row.payload_json

        fake_cloud.reachable = True
        worker_tok = client.post(
            "/api/auth/login",
            json={"email": "worker.f1@aarogyapod.test", "password": "WorkerPass!2026"},
        ).json()["data"]["access_token"]

        fake_cloud.reachable = False
        offline_sync = client.post(
            "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
        )
        assert offline_sync.status_code == 200
        assert offline_sync.json()["data"]["cloud_reachable"] is False
        assert offline_sync.json()["data"]["status_snapshot"]["pending_count"] == 1

        fake_cloud.reachable = True
        fake_cloud.fail_next_upsert = True
        failed_sync = client.post(
            "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
        )
        assert failed_sync.status_code == 200
        assert failed_sync.json()["data"]["failed_count"] == 1
        isolated_db_session.refresh(outbox_row)
        assert outbox_row.status == "failed"
        assert outbox_row.retry_count == 1
        assert outbox_row.last_sync_error_code == "RuntimeError"

        recovered_sync = client.post(
            "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
        )
        assert recovered_sync.status_code == 200
        assert recovered_sync.json()["data"]["synced_count"] == 1
        assert patient_id in fake_cloud.remote_patients

        local_patient = isolated_db_session.get(Patient, patient_id)
        assert local_patient is not None
        assert local_patient.sync_status == "synced"

        second_run = client.post(
            "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
        )
        assert second_run.json()["data"]["attempted_count"] == 0

        p2 = client.post("/api/patients", json=_valid_patient_payload()).json()["data"]
        p2_id = p2["id"]
        future_ts = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
        fake_cloud.remote_patients[p2_id] = {
            "id": p2_id,
            "full_name": "Remote Newer Name",
            "updated_at": future_ts,
        }

        conflict_sync = client.post(
            "/api/sync/upload", headers={"Authorization": f"Bearer {worker_tok}"}
        )
        assert conflict_sync.status_code == 200
        assert conflict_sync.json()["data"]["conflict_skipped_count"] == 1
        assert fake_cloud.remote_patients[p2_id]["full_name"] == "Remote Newer Name"
    finally:
        app.dependency_overrides.pop(get_cloud_gateway, None)


def test_legacy_sqlite_migration_backfills_sync_outbox_and_scrubs_pii(tmp_path: Path):
    db_file = tmp_path / "legacy_m3.db"
    engine = build_sqlite_engine(f"sqlite:///{db_file.as_posix()}", is_file_backed=False)
    init_db(target_engine=engine)

    legacy_id = str(uuid.uuid4())
    with Session(engine) as session:
        now = datetime.now(timezone.utc)
        session.add(
            Patient(
                id=legacy_id,
                patient_code="AP-LEGC-0001",
                submission_key="legacy-sub-1",
                full_name="Legacy Patient",
                age_years=70,
                date_of_birth=None,
                gender="male",
                mobile_number=None,
                village_location="Belagavi",
                preferred_language="kn",
                consent_given=True,
                consent_timestamp=now,
                consent_version="AAROGYAPOD-CONSENT-V1.0",
                consent_language="kn",
                consent_text_snapshot="Legacy consent",
                storage_source="fastapi_sqlite_api",
                sync_status="pending_backend",
                created_at=now,
                updated_at=now,
            )
        )
        session.commit()

    init_db(target_engine=engine)
    with Session(engine) as session:
        migrated_patient = session.get(Patient, legacy_id)
        outbox = session.scalar(
            select(SyncOutbox).where(SyncOutbox.record_uuid == legacy_id)
        )
        assert migrated_patient is not None
        assert migrated_patient.sync_status == "pending"
        assert outbox is not None
        assert outbox.status == "pending"
        assert "Legacy Patient" not in outbox.payload_json

    engine.dispose()
