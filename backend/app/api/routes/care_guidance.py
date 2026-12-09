from typing import Optional
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.api.routes.reports import (
    _authorize_report_access_before_or_with_row,
    _lookup_report_by_id,
    _verify_doctor_patient_assignment,
)
from app.core.security import require_staff_roles, verify_facility_access
from app.database.connection import get_db
from app.schemas.auth import StaffProfileOut
from app.schemas.care_guidance import (
    CareGuidanceCreateRequest,
    CareGuidanceEnvelope,
    CareGuidanceListEnvelope,
)
from app.services.care_guidance_service import CareGuidanceService
from app.services.patient_service import PatientNotFoundError
from app.services.report_service import ReportNotFoundError, ReportService
from app.services.supabase_service import CloudGateway, get_cloud_gateway

router = APIRouter(tags=["Doctor Care Guidance"])


@router.post(
    "/api/care-guidance",
    response_model=CareGuidanceEnvelope,
    status_code=status.HTTP_201_CREATED,
)
def create_doctor_care_guidance(
    payload: CareGuidanceCreateRequest,
    staff: StaffProfileOut = Depends(require_staff_roles("doctor")),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> CareGuidanceEnvelope:
    """
    Create a clinician-approved care guidance / medication record.

    Restricted strictly to authenticated doctors for assigned facility consultations.
    Autonomous AI / kiosk generation of prescriptions is permanently disabled.
    """
    service = CareGuidanceService(db)
    try:
        patient = service.verify_patient_exists(payload.patient_id)
    except PatientNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    verify_facility_access(staff, patient.facility_id)
    _verify_doctor_patient_assignment(staff, patient_id=patient.id, cloud=cloud)

    try:
        created = service.create_guidance(payload, doctor=staff)
        return CareGuidanceEnvelope(data=created)
    except ReportNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/api/care-guidance/report/{report_id}", response_model=CareGuidanceListEnvelope)
def list_approved_care_guidance_for_report(
    report_id: str,
    authorization: Optional[str] = Header(default=None),
    x_kiosk_session_token: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> CareGuidanceListEnvelope:
    """
    Read-only endpoint returning ONLY clinician-approved guidance attached to a report.
    Enforces M8 header-only session token OR staff JWT authorization.
    """
    report_service = ReportService(db)
    row, _ = _authorize_report_access_before_or_with_row(
        authorization=authorization,
        x_kiosk_session_token=x_kiosk_session_token,
        lookup_fn=lambda: _lookup_report_by_id(
            report_service, report_id, is_staff=bool(authorization)
        ),
        db=db,
        cloud=cloud,
        audit_action="CARE_GUIDANCE_READ",
    )
    items = CareGuidanceService(db).list_approved_for_report(row.id)
    return CareGuidanceListEnvelope(data=items)


@router.get("/api/care-guidance/patient/{patient_id}", response_model=CareGuidanceListEnvelope)
def list_patient_care_guidance(
    patient_id: str,
    staff: StaffProfileOut = Depends(
        require_staff_roles("admin", "healthcare_worker", "doctor")
    ),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> CareGuidanceListEnvelope:
    """Staff-only care guidance history for a patient (facility & doctor assignment enforced)."""
    try:
        parsed_uuid = str(uuid.UUID(patient_id.strip()))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid patient UUID format.") from exc

    service = CareGuidanceService(db)
    try:
        patient = service.verify_patient_exists(parsed_uuid)
    except PatientNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    verify_facility_access(staff, patient.facility_id)
    _verify_doctor_patient_assignment(staff, patient_id=patient.id, cloud=cloud)

    return CareGuidanceListEnvelope(data=service.list_for_patient(parsed_uuid))
