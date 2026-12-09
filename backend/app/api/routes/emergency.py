import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import (
    require_staff_roles,
    verify_facility_access,
    verify_kiosk_device_header,
)
from app.database.connection import get_db
from app.hardware.manager import SensorManager, get_sensor_manager
from app.schemas.auth import StaffProfileOut
from app.schemas.vital import (
    EmergencyCreateRequest,
    EmergencyEventEnvelope,
    EmergencyListEnvelope,
)
from app.services.patient_service import PatientNotFoundError
from app.services.supabase_service import CloudGateway, get_cloud_gateway
from app.services.vitals_service import EmergencyNotFoundError, VitalsService

router = APIRouter(prefix="/api/emergency", tags=["Emergency"])


@router.post(
    "",
    response_model=EmergencyEventEnvelope,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_kiosk_device_header)],
)
def record_emergency_event(
    payload: EmergencyCreateRequest,
    db: Session = Depends(get_db),
    manager: SensorManager = Depends(get_sensor_manager),
) -> EmergencyEventEnvelope:
    """Record a simulated or hardware emergency button event without requiring patient login."""
    service = VitalsService(db)
    device_id = manager.get_status().device_id
    try:
        recorded = service.record_emergency(payload, device_id=device_id)
        return EmergencyEventEnvelope(data=recorded)
    except PatientNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/{patient_id}", response_model=EmergencyListEnvelope)
def list_patient_emergencies(
    patient_id: str,
    staff: StaffProfileOut = Depends(
        require_staff_roles("admin", "healthcare_worker", "doctor")
    ),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> EmergencyListEnvelope:
    """Return recorded emergency events for a patient (staff & facility access enforced)."""
    try:
        parsed_uuid = str(uuid.UUID(patient_id.strip()))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid patient UUID format.") from exc

    service = VitalsService(db)
    try:
        patient = service.verify_patient_exists(parsed_uuid)
    except PatientNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    verify_facility_access(staff, patient.facility_id)
    if staff.role == "doctor":
        if not staff.facility_id or not cloud.doctor_has_assigned_consultation(
            doctor_profile_id=staff.profile_id,
            patient_id=patient.id,
            facility_id=staff.facility_id,
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Doctors may only inspect emergency events for assigned patients.",
            )

    events = service.list_patient_emergencies(parsed_uuid)
    return EmergencyListEnvelope(data=events)


@router.post("/{event_id}/acknowledge", response_model=EmergencyEventEnvelope)
def acknowledge_emergency_event(
    event_id: str,
    staff: StaffProfileOut = Depends(
        require_staff_roles("admin", "healthcare_worker", "doctor")
    ),
    db: Session = Depends(get_db),
) -> EmergencyEventEnvelope:
    """Acknowledge a recorded emergency event (staff-only)."""
    try:
        parsed_uuid = str(uuid.UUID(event_id.strip()))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid event UUID format.") from exc

    service = VitalsService(db)
    try:
        event = service.get_emergency_by_id(parsed_uuid)
    except EmergencyNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    verify_facility_access(staff, event.facility_id)
    updated = service.acknowledge_emergency(parsed_uuid, staff)
    return EmergencyEventEnvelope(data=updated)
