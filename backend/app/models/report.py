from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class ScreeningReport(Base):
    """Local SQLite ORM model for persisted digital screening reports."""

    __tablename__ = "screening_reports"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    report_code: Mapped[str] = mapped_column(
        String(24), unique=True, nullable=False, index=True
    )
    patient_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("patients.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    symptom_assessment_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("symptom_assessments.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    vital_reading_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("vital_readings.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    screening_session_id: Mapped[str] = mapped_column(
        String(36), unique=True, nullable=False, index=True
    )
    facility_id: Mapped[str | None] = mapped_column(
        String(36), nullable=True, index=True
    )
    submission_key: Mapped[str | None] = mapped_column(
        String(64), unique=True, nullable=True, index=True
    )

    report_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="completed"
    )
    snapshot_version: Mapped[str] = mapped_column(
        String(32), nullable=False, default="v1.0"
    )
    report_snapshot_json: Mapped[str] = mapped_column(Text, nullable=False)

    preliminary_classification: Mapped[str] = mapped_column(
        String(40), nullable=False, index=True
    )
    rule_validation_status: Mapped[str] = mapped_column(
        String(40), nullable=False, default="NOT_CLINICALLY_VALIDATED"
    )

    review_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending_review", index=True
    )
    reviewed_by_staff_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    reviewed_by_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    follow_up_recommendation: Mapped[str | None] = mapped_column(Text, nullable=True)

    sync_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending", index=True
    )
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
