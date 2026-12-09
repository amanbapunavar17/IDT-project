from datetime import datetime, timezone

from sqlalchemy import Boolean, CheckConstraint, DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Patient(Base):
    """Local SQLite ORM model for AarogyaPod patients and explicit consent."""

    __tablename__ = "patients"
    __table_args__ = (
        CheckConstraint(
            "age_years IS NULL OR (age_years >= 0 AND age_years <= 125)",
            name="ck_patients_age_range",
        ),
        CheckConstraint("consent_given = 1", name="ck_patients_consent_required"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    patient_code: Mapped[str] = mapped_column(
        String(20), unique=True, nullable=False, index=True
    )
    submission_key: Mapped[str | None] = mapped_column(
        String(64), unique=True, nullable=True, index=True
    )
    facility_id: Mapped[str | None] = mapped_column(
        String(36), nullable=True, index=True
    )
    full_name: Mapped[str] = mapped_column(String(100), nullable=False)
    age_years: Mapped[int | None] = mapped_column(Integer, nullable=True)
    date_of_birth: Mapped[str | None] = mapped_column(String(10), nullable=True)
    gender: Mapped[str] = mapped_column(String(32), nullable=False)
    mobile_number: Mapped[str | None] = mapped_column(
        String(15), nullable=True, index=True
    )
    village_location: Mapped[str] = mapped_column(String(120), nullable=False)
    preferred_language: Mapped[str] = mapped_column(String(5), nullable=False)

    consent_given: Mapped[bool] = mapped_column(Boolean, nullable=False)
    consent_timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    consent_version: Mapped[str] = mapped_column(String(40), nullable=False)
    consent_language: Mapped[str] = mapped_column(String(5), nullable=False)
    consent_text_snapshot: Mapped[str] = mapped_column(Text, nullable=False)

    storage_source: Mapped[str] = mapped_column(
        String(32), nullable=False, default="fastapi_sqlite_api"
    )
    sync_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending"
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
