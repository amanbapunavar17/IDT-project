from datetime import datetime, timezone
import uuid

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import logger
from app.models.patient import Patient
from app.repositories.patient_repository import PatientRepository
from app.schemas.patient import (
    PatientConsentOut,
    PatientCreateRequest,
    PatientOut,
    PatientSearchData,
    ensure_utc_datetime,
    normalize_mobile_number,
)
from app.services.sync_service import enqueue_patient_outbox


class DuplicatePatientCodeError(Exception):
    """Raised when an explicitly supplied patient_code already exists."""


class PatientNotFoundError(Exception):
    """Raised when a requested patient record does not exist."""


def _build_patient_code(patient_uuid: str) -> str:
    compact = patient_uuid.replace("-", "").upper()
    return f"AP-{compact[:4]}-{compact[4:8]}"


def _to_patient_out(model: Patient) -> PatientOut:
    return PatientOut(
        id=model.id,
        patient_code=model.patient_code,
        facility_id=model.facility_id,
        full_name=model.full_name,
        age_years=model.age_years,
        date_of_birth=model.date_of_birth,
        gender=model.gender,  # type: ignore[arg-type]
        mobile_number=model.mobile_number,
        village_location=model.village_location,
        preferred_language=model.preferred_language,  # type: ignore[arg-type]
        consent=PatientConsentOut(
            consent_given=model.consent_given,
            consent_timestamp=ensure_utc_datetime(model.consent_timestamp),
            consent_version=model.consent_version,
            consent_language=model.consent_language,  # type: ignore[arg-type]
            consent_text_snapshot=model.consent_text_snapshot,
        ),
        created_at=ensure_utc_datetime(model.created_at),
        updated_at=ensure_utc_datetime(model.updated_at),
        storage_source=model.storage_source,
        sync_status=model.sync_status,
    )


class PatientService:
    """Service layer coordinating validation, deduplication, and PII-safe logging."""

    def __init__(self, db: Session) -> None:
        self.repo = PatientRepository(db)

    def register_patient(self, payload: PatientCreateRequest) -> PatientOut:
        if payload.submission_key:
            existing_submission = self.repo.get_by_submission_key(payload.submission_key)
            if existing_submission is not None:
                logger.info(
                    "Idempotent patient registration replay handled for code=%s",
                    existing_submission.patient_code,
                )
                return _to_patient_out(existing_submission)

        if payload.patient_code and self.repo.get_by_code(payload.patient_code) is not None:
            logger.warning(
                "Duplicate patient_code rejected during registration: code=%s",
                payload.patient_code,
            )
            raise DuplicatePatientCodeError("Patient code already exists.")

        patient_uuid = str(uuid.uuid4())
        patient_code = payload.patient_code or _build_patient_code(patient_uuid)

        while self.repo.get_by_id(patient_uuid) is not None or (
            payload.patient_code is None and self.repo.get_by_code(patient_code) is not None
        ):
            patient_uuid = str(uuid.uuid4())
            patient_code = _build_patient_code(patient_uuid)

        now_utc = datetime.now(timezone.utc)
        model = Patient(
            id=patient_uuid,
            patient_code=patient_code,
            submission_key=payload.submission_key,
            facility_id=settings.facility_id,
            full_name=payload.full_name,
            age_years=payload.age_years,
            date_of_birth=payload.date_of_birth,
            gender=payload.gender,
            mobile_number=payload.mobile_number,
            village_location=payload.village_location,
            preferred_language=payload.preferred_language,
            consent_given=payload.consent.consent_given,
            consent_timestamp=payload.consent.consent_timestamp,
            consent_version=payload.consent.consent_version,
            consent_language=payload.consent.consent_language,
            consent_text_snapshot=payload.consent.consent_text_snapshot,
            storage_source="fastapi_sqlite_api",
            sync_status="pending",
            created_at=now_utc,
            updated_at=now_utc,
        )

        try:
            self.repo.db.add(model)
            self.repo.db.flush()
            enqueue_patient_outbox(self.repo.db, model)
            self.repo.db.commit()
            self.repo.db.refresh(model)
            saved = model
        except IntegrityError as exc:
            self.repo.db.rollback()
            if payload.submission_key:
                replayed = self.repo.get_by_submission_key(payload.submission_key)
                if replayed is not None:
                    return _to_patient_out(replayed)
            logger.warning("SQLite integrity constraint violation during patient creation.")
            raise DuplicatePatientCodeError("Patient ID or patient code already exists.") from exc

        logger.info(
            "Registered patient code=%s language=%s sync_status=%s",
            saved.patient_code,
            saved.preferred_language,
            saved.sync_status,
        )
        return _to_patient_out(saved)

    def get_by_uuid(self, patient_id: str) -> PatientOut:
        found = self.repo.get_by_id(patient_id)
        if found is None:
            raise PatientNotFoundError("Patient record not found.")
        return _to_patient_out(found)

    def get_by_code(self, patient_code: str) -> PatientOut:
        found = self.repo.get_by_code(patient_code)
        if found is None:
            raise PatientNotFoundError("Patient record not found.")
        return _to_patient_out(found)

    def search_patients(self, raw_query: str) -> PatientSearchData:
        cleaned = raw_query.strip()
        digits = normalize_mobile_number(cleaned)
        matches = self.repo.search(cleaned, digits)
        kind = "none" if len(matches) == 0 else "single" if len(matches) == 1 else "multiple"
        logger.info("Patient lookup executed result_kind=%s count=%d", kind, len(matches))
        return PatientSearchData(
            kind=kind,
            matches=[_to_patient_out(m) for m in matches],
            normalized_query=cleaned,
        )
