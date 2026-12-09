from typing import Optional

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.patient import Patient


class PatientRepository:
    """SQLAlchemy repository for local SQLite patient persistence."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, patient_id: str) -> Optional[Patient]:
        stmt = select(Patient).where(func.lower(Patient.id) == patient_id.strip().lower())
        return self.db.scalar(stmt)

    def get_by_code(self, patient_code: str) -> Optional[Patient]:
        stmt = select(Patient).where(
            func.upper(Patient.patient_code) == patient_code.strip().upper()
        )
        return self.db.scalar(stmt)

    def get_by_submission_key(self, submission_key: str) -> Optional[Patient]:
        stmt = select(Patient).where(Patient.submission_key == submission_key)
        return self.db.scalar(stmt)

    def search(self, normalized_query: str, normalized_digits: str) -> list[Patient]:
        conditions = [
            func.lower(Patient.id) == normalized_query.lower(),
            func.upper(Patient.patient_code) == normalized_query.upper(),
        ]
        if len(normalized_digits) == 10:
            conditions.append(Patient.mobile_number == normalized_digits)

        stmt = select(Patient).where(or_(*conditions)).order_by(Patient.created_at.desc())
        return list(self.db.scalars(stmt).all())

    def create(self, patient: Patient) -> Patient:
        self.db.add(patient)
        self.db.commit()
        self.db.refresh(patient)
        return patient
