from datetime import datetime, timezone
from typing import List
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.care_guidance import DoctorCareGuidance
from app.models.patient import Patient
from app.models.report import ScreeningReport
from app.schemas.auth import StaffProfileOut
from app.schemas.care_guidance import CareGuidanceCreateRequest, CareGuidanceOut
from app.schemas.vital import ensure_utc_datetime
from app.services.patient_service import PatientNotFoundError
from app.services.report_service import ReportNotFoundError
from app.services.sync_service import record_local_audit_log


def _to_guidance_out(row: DoctorCareGuidance) -> CareGuidanceOut:
    return CareGuidanceOut(
        guidance_id=row.id,
        patient_id=row.patient_id,
        report_id=row.report_id,
        facility_id=row.facility_id,
        clinician_staff_id=row.clinician_staff_id,
        clinician_name=row.clinician_name,
        clinician_role="doctor",
        clinician_approved=row.clinician_approved,
        approved_recommendation=row.approved_recommendation,
        medicine_name=row.medicine_name,
        prescribed_dosage=row.prescribed_dosage,
        prescribed_duration=row.prescribed_duration,
        allergy_review_completed=row.allergy_review_completed,
        contraindication_review_completed=row.contraindication_review_completed,
        prescribed_at=ensure_utc_datetime(row.prescribed_at),
        review_status=row.review_status,  # type: ignore[arg-type]
        created_at=ensure_utc_datetime(row.created_at),
        updated_at=ensure_utc_datetime(row.updated_at),
    )


class CareGuidanceService:
    """Service managing read-only clinician-approved care guidance records."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def verify_patient_exists(self, patient_id: str) -> Patient:
        patient = self.db.get(Patient, patient_id)
        if patient is None:
            raise PatientNotFoundError("Patient record not found.")
        return patient

    def create_guidance(
        self, payload: CareGuidanceCreateRequest, *, doctor: StaffProfileOut
    ) -> CareGuidanceOut:
        patient = self.verify_patient_exists(payload.patient_id)
        if payload.report_id:
            rpt = self.db.get(ScreeningReport, payload.report_id)
            if rpt is None or rpt.patient_id != patient.id:
                raise ReportNotFoundError("Screening report not found for this patient.")

        now_utc = datetime.now(timezone.utc)
        row = DoctorCareGuidance(
            id=str(uuid.uuid4()),
            patient_id=patient.id,
            report_id=payload.report_id,
            facility_id=patient.facility_id,
            clinician_staff_id=doctor.profile_id,
            clinician_name=doctor.full_name,
            clinician_role="doctor",
            clinician_approved=payload.clinician_approved,
            approved_recommendation=payload.approved_recommendation,
            medicine_name=payload.medicine_name,
            prescribed_dosage=payload.prescribed_dosage,
            prescribed_duration=payload.prescribed_duration,
            allergy_review_completed=payload.allergy_review_completed,
            contraindication_review_completed=payload.contraindication_review_completed,
            review_status=payload.review_status,
            prescribed_at=now_utc,
            created_at=now_utc,
            updated_at=now_utc,
        )
        self.db.add(row)
        record_local_audit_log(
            self.db,
            action="DOCTOR_CARE_GUIDANCE_CREATED",
            resource_type="doctor_care_guidance",
            resource_id=row.id,
            staff=doctor,
        )
        self.db.commit()
        self.db.refresh(row)
        return _to_guidance_out(row)

    def list_approved_for_report(self, report_id: str) -> List[CareGuidanceOut]:
        rows = list(
            self.db.scalars(
                select(DoctorCareGuidance)
                .where(
                    DoctorCareGuidance.report_id == report_id,
                    DoctorCareGuidance.clinician_approved.is_(True),
                    DoctorCareGuidance.review_status == "approved",
                )
                .order_by(DoctorCareGuidance.prescribed_at.desc())
            ).all()
        )
        return [_to_guidance_out(r) for r in rows]

    def list_for_patient(self, patient_id: str) -> List[CareGuidanceOut]:
        self.verify_patient_exists(patient_id)
        rows = list(
            self.db.scalars(
                select(DoctorCareGuidance)
                .where(DoctorCareGuidance.patient_id == patient_id)
                .order_by(DoctorCareGuidance.prescribed_at.desc())
            ).all()
        )
        return [_to_guidance_out(r) for r in rows]
