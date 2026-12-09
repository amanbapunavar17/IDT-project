from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class SymptomAssessment(Base):
    """Local SQLite ORM model for offline-capable preliminary symptom assessments."""

    __tablename__ = "symptom_assessments"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    patient_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("patients.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    assessment_id: Mapped[str] = mapped_column(
        String(36), unique=True, nullable=False, index=True
    )
    facility_id: Mapped[str | None] = mapped_column(
        String(36), nullable=True, index=True
    )
    submission_key: Mapped[str | None] = mapped_column(
        String(64), unique=True, nullable=True, index=True
    )
    preferred_language: Mapped[str] = mapped_column(String(5), nullable=False, default="en")

    symptoms_json: Mapped[str] = mapped_column(Text, nullable=False)
    duration_code: Mapped[str] = mapped_column(String(32), nullable=False)
    severity: Mapped[str] = mapped_column(String(32), nullable=False)
    progression: Mapped[str] = mapped_column(String(32), nullable=False)
    additional_answers_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    vital_snapshot_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    ai_assisted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    ai_status: Mapped[str] = mapped_column(String(32), nullable=False, default="not_requested")
    ai_extracted_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    risk_category: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    risk_rule_ids_json: Mapped[str] = mapped_column(Text, nullable=False)
    rule_set_version: Mapped[str] = mapped_column(String(32), nullable=False)
    rule_validation_status: Mapped[str] = mapped_column(
        String(40), nullable=False, default="NOT_CLINICALLY_VALIDATED"
    )
    recommended_next_step: Mapped[str] = mapped_column(Text, nullable=False)
    assessment_summary: Mapped[str] = mapped_column(Text, nullable=False)

    is_simulated_context: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    offline_completed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    # Healthcare worker / doctor review fields (never auto-set by AI)
    review_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending_review", index=True
    )
    reviewed_by_staff_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
