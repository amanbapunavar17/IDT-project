import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.security import verify_kiosk_device_header
from app.database.connection import get_db
from app.schemas.patient import (
    PatientCreateRequest,
    PatientEnvelope,
    PatientSearchEnvelope,
)
from app.services.patient_service import (
    DuplicatePatientCodeError,
    PatientNotFoundError,
    PatientService,
)

router = APIRouter(
    prefix="/api/patients",
    tags=["Patients"],
    dependencies=[Depends(verify_kiosk_device_header)],
)


@router.post(
    "",
    response_model=PatientEnvelope,
    status_code=status.HTTP_201_CREATED,
)
def create_patient(
    payload: PatientCreateRequest,
    db: Session = Depends(get_db),
) -> PatientEnvelope:
    service = PatientService(db)
    try:
        created = service.register_patient(payload)
        return PatientEnvelope(data=created)
    except DuplicatePatientCodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.get(
    "/search",
    response_model=PatientSearchEnvelope,
)
def search_patients(
    query: str = Query(..., min_length=3, max_length=64),
    db: Session = Depends(get_db),
) -> PatientSearchEnvelope:
    cleaned = query.strip()
    if len(cleaned) < 3:
        raise HTTPException(
            status_code=422,
            detail="Search query must contain at least 3 characters.",
        )
    service = PatientService(db)
    outcome = service.search_patients(cleaned)
    return PatientSearchEnvelope(data=outcome)


@router.get(
    "/by-code/{patient_code}",
    response_model=PatientEnvelope,
)
def get_patient_by_code(
    patient_code: str,
    db: Session = Depends(get_db),
) -> PatientEnvelope:
    cleaned = patient_code.strip().upper()
    if not re.fullmatch(r"[A-Z0-9-]{4,20}", cleaned):
        raise HTTPException(
            status_code=422,
            detail="Invalid patient code format.",
        )
    service = PatientService(db)
    try:
        patient = service.get_by_code(cleaned)
        return PatientEnvelope(data=patient)
    except PatientNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.get(
    "/{patient_id}",
    response_model=PatientEnvelope,
)
def get_patient_by_id(
    patient_id: str,
    db: Session = Depends(get_db),
) -> PatientEnvelope:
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
        return PatientEnvelope(data=patient)
    except PatientNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
