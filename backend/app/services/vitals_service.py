from datetime import datetime, timezone
from typing import Optional
import uuid

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import logger
from app.hardware.models import (
    BloodPressureReading,
    MetricReading,
    VitalReadingPacket,
)
from app.models.patient import Patient
from app.models.vital import EmergencyEvent, VitalReading
from app.schemas.auth import StaffProfileOut
from app.schemas.vital import EmergencyCreateRequest, EmergencyEventOut, ensure_utc_datetime
from app.services.patient_service import PatientNotFoundError
from app.services.sync_service import record_local_audit_log


class DuplicateMeasurementError(Exception):
    """Raised when a vital reading measurement_id already exists."""


class EmergencyNotFoundError(Exception):
    """Raised when an emergency event does not exist."""


def _to_vital_packet(row: VitalReading) -> VitalReadingPacket:
    return VitalReadingPacket(
        measurement_id=row.id,
        patient_id=row.patient_id,
        device_id=row.device_id,
        source=row.source,  # type: ignore[arg-type]
        measured_at=ensure_utc_datetime(row.measured_at),
        heart_rate=MetricReading(
            value=row.heart_rate,
            unit="bpm",
            status=row.heart_rate_status,  # type: ignore[arg-type]
        ),
        spo2=MetricReading(
            value=row.spo2,
            unit="%",
            status=row.spo2_status,  # type: ignore[arg-type]
        ),
        temperature=MetricReading(
            value=row.temperature_celsius,
            unit="C",
            status=row.temperature_status,  # type: ignore[arg-type]
        ),
        blood_pressure=BloodPressureReading(
            systolic=row.systolic_bp,
            diastolic=row.diastolic_bp,
            unit="mmHg",
            status=row.bp_status,  # type: ignore[arg-type]
        ),
        signal_quality=row.signal_quality,  # type: ignore[arg-type]
        is_simulated=row.is_simulated,
    )


def _to_emergency_out(row: EmergencyEvent) -> EmergencyEventOut:
    notice = (
        "Simulated emergency event recorded locally on station. External emergency services have NOT been contacted."
        if row.is_simulated
        else "Hardware emergency event recorded locally on station."
    )
    return EmergencyEventOut(
        event_id=row.id,
        patient_id=row.patient_id,
        facility_id=row.facility_id,
        device_id=row.device_id,
        trigger_source=row.trigger_source,
        is_simulated=row.is_simulated,
        notes=row.notes,
        acknowledged=row.acknowledged,
        acknowledged_by_staff_id=row.acknowledged_by_staff_id,
        acknowledged_at=ensure_utc_datetime(row.acknowledged_at)
        if row.acknowledged_at
        else None,
        triggered_at=ensure_utc_datetime(row.triggered_at),
        notice=notice,
    )


class VitalsService:
    """Service layer for storing and retrieving vital-sign readings and emergency events."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def verify_patient_exists(self, patient_id: str) -> Patient:
        patient = self.db.get(Patient, patient_id)
        if patient is None:
            raise PatientNotFoundError("Patient record not found.")
        return patient

    def save_packet(self, packet: VitalReadingPacket) -> VitalReadingPacket:
        self.verify_patient_exists(packet.patient_id)

        if self.db.get(VitalReading, packet.measurement_id) is not None:
            raise DuplicateMeasurementError("Measurement ID already exists.")

        hr_val = int(round(packet.heart_rate.value)) if packet.heart_rate.value is not None else None
        spo2_val = int(round(packet.spo2.value)) if packet.spo2.value is not None else None
        temp_val = (
            round(float(packet.temperature.value), 1)
            if packet.temperature.value is not None
            else None
        )

        row = VitalReading(
            id=packet.measurement_id,
            patient_id=packet.patient_id,
            device_id=packet.device_id,
            source=packet.source,
            heart_rate=hr_val,
            heart_rate_status=packet.heart_rate.status,
            spo2=spo2_val,
            spo2_status=packet.spo2.status,
            temperature_celsius=temp_val,
            temperature_status=packet.temperature.status,
            systolic_bp=packet.blood_pressure.systolic,
            diastolic_bp=packet.blood_pressure.diastolic,
            bp_status=packet.blood_pressure.status,
            signal_quality=packet.signal_quality,
            is_simulated=packet.is_simulated,
            measured_at=ensure_utc_datetime(packet.measured_at),
            created_at=datetime.now(timezone.utc),
        )
        try:
            self.db.add(row)
            self.db.commit()
            self.db.refresh(row)
        except IntegrityError as exc:
            self.db.rollback()
            raise DuplicateMeasurementError("Measurement ID already exists.") from exc

        logger.info(
            "Stored vital measurement source=%s simulated=%s quality=%s",
            row.source,
            row.is_simulated,
            row.signal_quality,
        )
        return _to_vital_packet(row)

    def list_patient_vitals(self, patient_id: str, limit: int = 25) -> list[VitalReadingPacket]:
        self.verify_patient_exists(patient_id)
        stmt = (
            select(VitalReading)
            .where(VitalReading.patient_id == patient_id)
            .order_by(VitalReading.measured_at.desc())
            .limit(max(1, min(100, limit)))
        )
        rows = list(self.db.scalars(stmt).all())
        return [_to_vital_packet(r) for r in rows]

    def record_emergency(
        self,
        payload: EmergencyCreateRequest,
        device_id: Optional[str] = None,
    ) -> EmergencyEventOut:
        facility_id = settings.facility_id
        if payload.patient_id:
            patient = self.verify_patient_exists(payload.patient_id)
            facility_id = patient.facility_id or settings.facility_id

        now_utc = datetime.now(timezone.utc)
        event = EmergencyEvent(
            id=str(uuid.uuid4()),
            patient_id=payload.patient_id,
            facility_id=facility_id,
            device_id=device_id or settings.sensor_device_id,
            trigger_source=payload.trigger_source,
            is_simulated=payload.is_simulated,
            notes=payload.notes.strip() if payload.notes else None,
            acknowledged=False,
            triggered_at=now_utc,
            created_at=now_utc,
        )
        self.db.add(event)
        self.db.commit()
        self.db.refresh(event)

        record_local_audit_log(
            db=self.db,
            action="EMERGENCY_EVENT_RECORDED",
            resource_type="emergency_event",
            resource_id=event.id,
        )
        logger.warning(
            "Recorded emergency event id=%s source=%s simulated=%s",
            event.id,
            event.trigger_source,
            event.is_simulated,
        )
        return _to_emergency_out(event)

    def list_patient_emergencies(self, patient_id: str) -> list[EmergencyEventOut]:
        self.verify_patient_exists(patient_id)
        stmt = (
            select(EmergencyEvent)
            .where(EmergencyEvent.patient_id == patient_id)
            .order_by(EmergencyEvent.triggered_at.desc())
            .limit(50)
        )
        rows = list(self.db.scalars(stmt).all())
        return [_to_emergency_out(r) for r in rows]

    def get_emergency_by_id(self, event_id: str) -> EmergencyEvent:
        row = self.db.get(EmergencyEvent, event_id)
        if row is None:
            raise EmergencyNotFoundError("Emergency event not found.")
        return row

    def acknowledge_emergency(self, event_id: str, staff: StaffProfileOut) -> EmergencyEventOut:
        row = self.get_emergency_by_id(event_id)
        row.acknowledged = True
        row.acknowledged_by_staff_id = staff.profile_id
        row.acknowledged_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(row)

        record_local_audit_log(
            db=self.db,
            action="EMERGENCY_EVENT_ACKNOWLEDGED",
            resource_type="emergency_event",
            resource_id=row.id,
            staff=staff,
        )
        return _to_emergency_out(row)
