from datetime import datetime, timezone

from sqlalchemy import Boolean, CheckConstraint, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class VitalReading(Base):
    """Local SQLite ORM model for standardized vital-sign measurements."""

    __tablename__ = "vital_readings"
    __table_args__ = (
        CheckConstraint(
            "heart_rate IS NULL OR (heart_rate >= 25 AND heart_rate <= 250)",
            name="ck_vital_hr_range",
        ),
        CheckConstraint(
            "spo2 IS NULL OR (spo2 >= 40 AND spo2 <= 100)",
            name="ck_vital_spo2_range",
        ),
        CheckConstraint(
            "temperature_celsius IS NULL OR (temperature_celsius >= 30.0 AND temperature_celsius <= 44.0)",
            name="ck_vital_temp_range",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    patient_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("patients.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    device_id: Mapped[str] = mapped_column(String(64), nullable=False)
    source: Mapped[str] = mapped_column(String(20), nullable=False)

    heart_rate: Mapped[int | None] = mapped_column(Integer, nullable=True)
    heart_rate_status: Mapped[str] = mapped_column(String(20), nullable=False, default="valid")

    spo2: Mapped[int | None] = mapped_column(Integer, nullable=True)
    spo2_status: Mapped[str] = mapped_column(String(20), nullable=False, default="valid")

    temperature_celsius: Mapped[float | None] = mapped_column(Float, nullable=True)
    temperature_status: Mapped[str] = mapped_column(String(20), nullable=False, default="valid")

    systolic_bp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    diastolic_bp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    bp_status: Mapped[str] = mapped_column(String(20), nullable=False, default="not_available")

    signal_quality: Mapped[str] = mapped_column(String(20), nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    measured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class EmergencyEvent(Base):
    """Local SQLite ORM model for simulated or hardware emergency button events."""

    __tablename__ = "emergency_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    patient_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("patients.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    facility_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    device_id: Mapped[str] = mapped_column(String(64), nullable=False)
    trigger_source: Mapped[str] = mapped_column(String(32), nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    acknowledged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    acknowledged_by_staff_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    triggered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
