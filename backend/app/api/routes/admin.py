import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import require_staff_roles, verify_facility_access
from app.database.connection import get_db
from app.models.patient import Patient
from app.models.sync import LocalAuditLog
from app.schemas.auth import StaffProfileOut
from app.schemas.patient import PatientEnvelope
from app.schemas.sync import AdminOverviewEnvelope, AdminOverviewOut
from app.services.patient_service import PatientNotFoundError, PatientService
from app.services.supabase_service import CloudGateway, get_cloud_gateway
from app.services.sync_service import get_sync_status, record_local_audit_log

router = APIRouter(prefix="/api/admin", tags=["Staff Admin"])


def _fetch_scoped_audit_logs(db: Session, staff: StaffProfileOut, limit: int = 10) -> list[dict]:
    """Audit logs are strictly administrator-only and facility-scoped when admin is scoped."""
    if staff.role != "admin":
        return []
    stmt = select(LocalAuditLog).order_by(LocalAuditLog.timestamp.desc()).limit(limit)
    if staff.facility_id is not None:
        stmt = stmt.where(LocalAuditLog.facility_id == staff.facility_id)

    rows = list(db.scalars(stmt).all())
    return [
        {
            "id": row.id,
            "staff_role": row.staff_role,
            "facility_id": row.facility_id,
            "action": row.action,
            "resource_type": row.resource_type,
            "resource_id": row.resource_id,
            "timestamp": row.timestamp.isoformat(),
        }
        for row in rows
    ]


@router.get("/overview", response_model=AdminOverviewEnvelope)
def admin_overview(
    staff: StaffProfileOut = Depends(
        require_staff_roles("admin", "healthcare_worker", "doctor")
    ),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> AdminOverviewEnvelope:
    """Strictly facility-scoped overview metrics; audit logs restricted to admins only."""
    is_global_admin = staff.role == "admin" and staff.facility_id is None
    if not is_global_admin and staff.facility_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Non-global staff account is missing an assigned facility.",
        )

    patient_stmt = select(func.count(Patient.id))
    if not is_global_admin:
        patient_stmt = patient_stmt.where(Patient.facility_id == staff.facility_id)

    total_patients = int(db.scalar(patient_stmt) or 0)
    sync_snapshot = get_sync_status(
        db,
        cloud,
        facility_scope=staff.facility_id,
        unscoped_global=is_global_admin,
    )
    serialized_logs = _fetch_scoped_audit_logs(db, staff)

    return AdminOverviewEnvelope(
        data=AdminOverviewOut(
            total_patients=total_patients,
            pending_sync_count=sync_snapshot.pending_count,
            failed_sync_count=sync_snapshot.failed_count,
            synced_count=sync_snapshot.synced_count,
            recent_audit_logs=serialized_logs,
            sync_status=sync_snapshot,
        )
    )


@router.get("/audit-logs")
def admin_audit_logs(
    staff: StaffProfileOut = Depends(require_staff_roles("admin")),
    db: Session = Depends(get_db),
):
    """Administrator-only endpoint returning PII-free station audit logs."""
    return {
        "status": "success",
        "data": _fetch_scoped_audit_logs(db, staff, limit=50),
    }


@router.get("/patients/{patient_id}", response_model=PatientEnvelope)
def admin_get_patient_scoped(
    patient_id: str,
    staff: StaffProfileOut = Depends(
        require_staff_roles("admin", "healthcare_worker", "doctor")
    ),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> PatientEnvelope:
    """Staff-only patient inspection enforcing facility isolation & doctor assignment."""
    try:
        parsed_uuid = str(uuid.UUID(patient_id.strip()))
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail="Invalid patient UUID format.",
        ) from exc

    service = PatientService(db)
    try:
        patient = service.get_by_uuid(parsed_uuid)
    except PatientNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    verify_facility_access(staff, patient.facility_id)

    if staff.role == "doctor":
        if not staff.facility_id or not cloud.doctor_has_assigned_consultation(
            doctor_profile_id=staff.profile_id,
            patient_id=patient.id,
            facility_id=staff.facility_id,
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Doctors may only access patients assigned to them via consultation.",
            )

    record_local_audit_log(
        db=db,
        action="STAFF_VIEW_PATIENT",
        resource_type="patient",
        resource_id=patient.patient_code,
        staff=staff,
    )
    return PatientEnvelope(data=patient)
