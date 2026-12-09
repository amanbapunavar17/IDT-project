from datetime import datetime, timedelta, timezone
import json
from typing import Any, Optional
import uuid

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import logger
from app.core.security import verify_cloud_kiosk_device
from app.database.connection import check_db_connection
from app.models.patient import Patient
from app.models.report import ScreeningReport
from app.models.sync import LocalAuditLog, SyncMetadata, SyncOutbox
from app.schemas.auth import StaffProfileOut
from app.schemas.sync import SyncRunResultOut, SyncStatusOut
from app.services.supabase_service import (
    CloudGateway,
    CloudSyncConfirmationError,
    CloudUnavailableError,
)

LAST_SYNC_META_KEY = "last_successful_sync_at"


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def build_patient_sync_payload(patient: Patient) -> dict[str, Any]:
    return {
        "id": patient.id,
        "patient_code": patient.patient_code,
        "submission_key": patient.submission_key,
        "facility_id": patient.facility_id,
        "full_name": patient.full_name,
        "age_years": patient.age_years,
        "date_of_birth": patient.date_of_birth,
        "gender": patient.gender,
        "mobile_number": patient.mobile_number,
        "village_location": patient.village_location,
        "preferred_language": patient.preferred_language,
        "consent_given": patient.consent_given,
        "consent_timestamp": _ensure_utc(patient.consent_timestamp).isoformat(),
        "consent_version": patient.consent_version,
        "consent_language": patient.consent_language,
        "consent_text_snapshot": patient.consent_text_snapshot,
        "storage_source": patient.storage_source,
        "sync_status": "synced",
        "created_at": _ensure_utc(patient.created_at).isoformat(),
        "updated_at": _ensure_utc(patient.updated_at).isoformat(),
    }


def enqueue_patient_outbox(db: Session, patient: Patient) -> SyncOutbox:
    """Create or refresh a non-PII pending outbox entry for a patient record."""
    now_utc = datetime.now(timezone.utc)
    existing = db.scalar(select(SyncOutbox).where(SyncOutbox.record_uuid == patient.id))
    metadata_json = json.dumps({"entity_type": "patient", "record_uuid": patient.id})

    if existing is not None:
        existing.payload_json = metadata_json
        existing.facility_id = patient.facility_id
        existing.status = "pending"
        existing.last_sync_error_code = None
        existing.updated_at = now_utc
        return existing

    outbox = SyncOutbox(
        id=str(uuid.uuid4()),
        record_uuid=patient.id,
        entity_type="patient",
        operation="upsert",
        facility_id=patient.facility_id,
        payload_json=metadata_json,
        status="pending",
        retry_count=0,
        created_at=now_utc,
        updated_at=now_utc,
    )
    db.add(outbox)
    return outbox


def enqueue_report_outbox(db: Session, report: ScreeningReport) -> SyncOutbox:
    """Create or refresh a non-PII pending outbox entry for a screening report."""
    now_utc = datetime.now(timezone.utc)
    existing = db.scalar(select(SyncOutbox).where(SyncOutbox.record_uuid == report.id))
    metadata_json = json.dumps(
        {
            "entity_type": "screening_report",
            "record_uuid": report.id,
            "report_code": report.report_code,
        }
    )

    if existing is not None:
        existing.payload_json = metadata_json
        existing.facility_id = report.facility_id
        existing.status = "pending"
        existing.last_sync_error_code = None
        existing.updated_at = now_utc
        return existing

    outbox = SyncOutbox(
        id=str(uuid.uuid4()),
        record_uuid=report.id,
        entity_type="screening_report",
        operation="upsert",
        facility_id=report.facility_id,
        payload_json=metadata_json,
        status="pending",
        retry_count=0,
        created_at=now_utc,
        updated_at=now_utc,
    )
    db.add(outbox)
    return outbox


def build_report_sync_payload(report: ScreeningReport) -> dict[str, Any]:
    return {
        "id": report.id,
        "report_code": report.report_code,
        "patient_id": report.patient_id,
        "symptom_assessment_id": report.symptom_assessment_id,
        "vital_reading_id": report.vital_reading_id,
        "screening_session_id": report.screening_session_id,
        "facility_id": report.facility_id,
        "submission_key": report.submission_key,
        "report_status": report.report_status,
        "snapshot_version": report.snapshot_version,
        "report_snapshot_json": json.loads(report.report_snapshot_json),
        "preliminary_classification": report.preliminary_classification,
        "rule_validation_status": report.rule_validation_status,
        "review_status": report.review_status,
        "reviewed_by_staff_id": report.reviewed_by_staff_id,
        "reviewed_by_name": report.reviewed_by_name,
        "reviewed_at": _ensure_utc(report.reviewed_at).isoformat()
        if report.reviewed_at
        else None,
        "review_note": report.review_note,
        "follow_up_recommendation": report.follow_up_recommendation,
        "sync_status": "synced",
        "generated_at": _ensure_utc(report.generated_at).isoformat(),
        "created_at": _ensure_utc(report.created_at).isoformat(),
        "updated_at": _ensure_utc(report.updated_at).isoformat(),
    }


def record_local_audit_log(
    db: Session,
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    staff: Optional[StaffProfileOut] = None,
) -> None:
    entry = LocalAuditLog(
        id=str(uuid.uuid4()),
        staff_user_id=staff.auth_user_id if staff else None,
        staff_role=staff.role if staff else None,
        facility_id=staff.facility_id if staff else settings.facility_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        timestamp=datetime.now(timezone.utc),
    )
    db.add(entry)
    db.commit()


def _get_last_sync_at(db: Session) -> Optional[datetime]:
    row = db.get(SyncMetadata, LAST_SYNC_META_KEY)
    if row is None:
        return None
    try:
        return _ensure_utc(datetime.fromisoformat(row.value))
    except ValueError:
        return None


def _set_last_sync_at(db: Session, timestamp: datetime) -> None:
    iso_val = _ensure_utc(timestamp).isoformat()
    row = db.get(SyncMetadata, LAST_SYNC_META_KEY)
    if row is None:
        db.add(SyncMetadata(key=LAST_SYNC_META_KEY, value=iso_val, updated_at=timestamp))
    else:
        row.value = iso_val
        row.updated_at = timestamp


def get_sync_status(
    db: Session,
    cloud: CloudGateway,
    facility_scope: Optional[str] = None,
    unscoped_global: bool = True,
) -> SyncStatusOut:
    try:
        check_db_connection(db)
        local_status = "connected"
    except Exception:
        local_status = "unavailable"

    counts = {"pending": 0, "syncing": 0, "synced": 0, "failed": 0}
    stmt = select(SyncOutbox.status, func.count(SyncOutbox.id)).group_by(SyncOutbox.status)
    if not unscoped_global:
        if facility_scope is None:
            stmt = stmt.where(SyncOutbox.id == "__never__")
        else:
            stmt = stmt.where(SyncOutbox.facility_id == facility_scope)

    rows = db.execute(stmt).all()
    for row_status, count in rows:
        if row_status in counts:
            counts[row_status] = int(count)

    cloud_health = cloud.check_health()
    return SyncStatusOut(
        backend_status="ok",
        local_db_status=local_status,  # type: ignore[arg-type]
        cloud_configured=bool(cloud_health.get("configured", False)),
        cloud_status=cloud_health.get("status", "not_configured"),
        pending_count=counts["pending"],
        syncing_count=counts["syncing"],
        synced_count=counts["synced"],
        failed_count=counts["failed"],
        last_successful_sync_at=_get_last_sync_at(db),
    )


def run_sync_outbox(
    db: Session,
    cloud: CloudGateway,
    staff: Optional[StaffProfileOut] = None,
) -> SyncRunResultOut:
    """
    Idempotently upload pending/retryable SQLite records to Supabase PostgreSQL
    using atomic conditional row claiming and fail-closed kiosk device verification.
    """
    if staff is not None and not (staff.role == "admin" and staff.facility_id is None):
        if not staff.facility_id:
            raise PermissionError("Non-global staff must have an assigned facility.")

    cloud_health = cloud.check_health()
    if cloud_health.get("status") != "connected":
        snapshot = get_sync_status(db, cloud)
        msg = (
            "Supabase cloud is not configured on this station."
            if not cloud_health.get("configured")
            else "Supabase cloud is currently unreachable. Local SQLite records remain safe."
        )
        return SyncRunResultOut(
            attempted_count=0,
            synced_count=0,
            conflict_skipped_count=0,
            failed_count=0,
            cloud_reachable=False,
            message=msg,
            status_snapshot=snapshot,
        )

    # Fail-closed check: verify provisioned kiosk device is active and unrevoked in cloud
    verify_cloud_kiosk_device(cloud)

    now_utc = datetime.now(timezone.utc)
    stale_cutoff = now_utc - timedelta(seconds=settings.sync_stale_lock_seconds)

    candidate_rows = list(
        db.execute(
            select(SyncOutbox.id, SyncOutbox.entity_type).where(
                or_(
                    SyncOutbox.status.in_(["pending", "failed"]),
                    and_(
                        SyncOutbox.status == "syncing",
                        or_(
                            SyncOutbox.last_sync_attempt.is_(None),
                            SyncOutbox.last_sync_attempt <= stale_cutoff,
                        ),
                    ),
                ),
                SyncOutbox.retry_count < settings.sync_max_retries,
                *(
                    [SyncOutbox.facility_id == staff.facility_id]
                    if staff is not None
                    and not (staff.role == "admin" and staff.facility_id is None)
                    else []
                ),
            ).order_by(SyncOutbox.created_at.asc())
        ).all()
    )
    # Sync patient records before screening reports so cloud FKs remain ordered
    candidate_ids = [r[0] for r in candidate_rows if r[1] == "patient"] + [
        r[0] for r in candidate_rows if r[1] != "patient"
    ]
    attempted = 0
    synced = 0
    conflict_skipped = 0
    failed = 0

    for item_id in candidate_ids:
        claim_now = datetime.now(timezone.utc)
        claim_stale = claim_now - timedelta(seconds=settings.sync_stale_lock_seconds)
        claim_stmt = (
            update(SyncOutbox)
            .where(
                SyncOutbox.id == item_id,
                or_(
                    SyncOutbox.status.in_(["pending", "failed"]),
                    and_(
                        SyncOutbox.status == "syncing",
                        or_(
                            SyncOutbox.last_sync_attempt.is_(None),
                            SyncOutbox.last_sync_attempt <= claim_stale,
                        ),
                    ),
                ),
            )
            .values(
                status="syncing",
                last_sync_attempt=claim_now,
                updated_at=claim_now,
            )
        )
        claim_result = db.execute(claim_stmt)
        db.commit()
        if claim_result.rowcount != 1:
            # Another concurrent sync worker already claimed this row
            continue

        item = db.get(SyncOutbox, item_id)
        if item is None:
            continue

        attempted += 1
        try:
            if item.entity_type == "screening_report":
                report_row = db.get(ScreeningReport, item.record_uuid)
                if report_row is None:
                    raise ValueError("Missing local screening report for outbox item.")

                payload = build_report_sync_payload(report_row)
                local_updated = _ensure_utc(report_row.updated_at)

                # Conflict resolution: never overwrite a newer cloud review with stale local data
                remote_meta = cloud.get_remote_report_meta(item.record_uuid)
                if remote_meta is not None:
                    remote_raw_ts = remote_meta.get("updated_at")
                    remote_updated = (
                        _ensure_utc(
                            datetime.fromisoformat(str(remote_raw_ts).replace("Z", "+00:00"))
                        )
                        if remote_raw_ts
                        else None
                    )
                    remote_reviewed = (
                        remote_meta.get("review_status") not in (None, "pending_review")
                        and report_row.review_status == "pending_review"
                    )
                    if (remote_updated is not None and remote_updated > local_updated) or remote_reviewed:
                        item.status = "synced"
                        item.last_sync_error_code = "REMOTE_NEWER_PRESERVED"
                        item.updated_at = datetime.now(timezone.utc)
                        report_row.sync_status = "synced"
                        db.commit()
                        conflict_skipped += 1
                        logger.info(
                            "Report sync conflict resolved preserving newer cloud review id=%s",
                            item.record_uuid,
                        )
                        continue

                confirmed = cloud.upsert_screening_report(payload)
                if not confirmed:
                    raise CloudSyncConfirmationError(
                        "Cloud report upsert did not return confirmation data."
                    )

                item.status = "synced"
                item.last_sync_error_code = None
                item.updated_at = datetime.now(timezone.utc)
                report_row.sync_status = "synced"
                _set_last_sync_at(db, datetime.now(timezone.utc))
                db.commit()
                synced += 1
            else:
                patient_row = db.get(Patient, item.record_uuid)
                if patient_row is None:
                    raise ValueError("Missing local patient record for outbox item.")

                payload = build_patient_sync_payload(patient_row)
                local_updated = _ensure_utc(patient_row.updated_at)

                # Conflict resolution: never overwrite a newer cloud record
                remote_updated = cloud.get_remote_patient_updated_at(item.record_uuid)
                if remote_updated is not None and _ensure_utc(remote_updated) > local_updated:
                    item.status = "synced"
                    item.last_sync_error_code = "REMOTE_NEWER_PRESERVED"
                    item.updated_at = datetime.now(timezone.utc)
                    patient_row.sync_status = "synced"
                    db.commit()
                    conflict_skipped += 1
                    logger.info(
                        "Sync conflict resolved by preserving newer cloud record id=%s",
                        item.record_uuid,
                    )
                    continue

                confirmed = cloud.upsert_patient(payload)
                if not confirmed:
                    raise CloudSyncConfirmationError(
                        "Cloud upsert did not return confirmation data."
                    )

                item.status = "synced"
                item.last_sync_error_code = None
                item.updated_at = datetime.now(timezone.utc)
                patient_row.sync_status = "synced"
                _set_last_sync_at(db, datetime.now(timezone.utc))
                db.commit()
                synced += 1

        except CloudUnavailableError:
            db.rollback()
            refreshed = db.get(SyncOutbox, item_id)
            if refreshed is not None:
                refreshed.status = "failed"
                refreshed.retry_count += 1
                refreshed.last_sync_error_code = "CLOUD_UNAVAILABLE"
                refreshed.updated_at = datetime.now(timezone.utc)
                db.commit()
            failed += 1
        except Exception as exc:
            db.rollback()
            refreshed = db.get(SyncOutbox, item_id)
            if refreshed is not None:
                refreshed.status = "failed"
                refreshed.retry_count += 1
                refreshed.last_sync_error_code = type(exc).__name__[:64]
                refreshed.updated_at = datetime.now(timezone.utc)
                db.commit()
            failed += 1
            logger.warning(
                "Outbox sync failed for record=%s error=%s",
                item.record_uuid,
                type(exc).__name__,
            )

    record_local_audit_log(
        db=db,
        action="SYNC_OUTBOX_RUN",
        resource_type="sync_outbox",
        resource_id=f"synced:{synced},failed:{failed}",
        staff=staff,
    )
    if staff:
        cloud.insert_audit_log(
            staff_user_id=staff.auth_user_id,
            action="SYNC_OUTBOX_RUN",
            resource_type="sync_outbox",
            resource_id=f"synced:{synced},failed:{failed}",
        )

    snapshot = get_sync_status(db, cloud)
    return SyncRunResultOut(
        attempted_count=attempted,
        synced_count=synced,
        conflict_skipped_count=conflict_skipped,
        failed_count=failed,
        cloud_reachable=True,
        message=f"Synchronization complete: {synced} uploaded, {conflict_skipped} remote-newer preserved, {failed} failed.",
        status_snapshot=snapshot,
    )
