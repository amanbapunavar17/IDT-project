from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class DoctorCareGuidance(Base):
    """
    Doctor-approved clinical recommendation and optional prescription metadata.

    Safety invariants:
    - Never generated or approved autonomously by AI or Gemini.
    - Created exclusively by authenticated doctors for assigned consultations.
    - Read-only explanation on patient-facing kiosk sessions.
    """

    __tablename__ = "doctor_care_guidances"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    patient_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("patients.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    report_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("screening_reports.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    facility_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)

    clinician_staff_id: Mapped[str] = mapped_column(String(36), nullable=False)
    clinician_name: Mapped[str] = mapped_column(String(120), nullable=False)
    clinician_role: Mapped[str] = mapped_column(String(30), nullable=False, default="doctor")
    clinician_approved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    approved_recommendation: Mapped[str] = mapped_column(Text, nullable=False)
    medicine_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    prescribed_dosage: Mapped[str | None] = mapped_column(String(200), nullable=True)
    prescribed_duration: Mapped[str | None] = mapped_column(String(200), nullable=True)

    allergy_review_completed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    contraindication_review_completed: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    review_status: Mapped[str] = mapped_column(String(30), nullable=False, default="approved")
    prescribed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
