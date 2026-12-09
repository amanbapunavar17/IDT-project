from datetime import datetime, timezone
from typing import Literal, Optional
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.hardware.models import (
    BloodPressureReading,
    DeviceStatusInfo,
    MetricReading,
    SensorSource,
    SignalQuality,
    SimulationScenario,
    VitalReadingPacket,
)


def ensure_utc_datetime(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class VitalCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    measurement_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    patient_id: str
    device_id: str = Field(min_length=2, max_length=64)
    source: SensorSource
    measured_at: datetime
    heart_rate: MetricReading
    spo2: MetricReading
    temperature: MetricReading
    blood_pressure: BloodPressureReading = Field(default_factory=BloodPressureReading)
    signal_quality: SignalQuality
    is_simulated: bool

    @field_validator("measurement_id", "patient_id")
    @classmethod
    def validate_uuid(cls, value: str) -> str:
        return str(uuid.UUID(value.strip()))

    @field_validator("measured_at")
    @classmethod
    def normalize_ts(cls, value: datetime) -> datetime:
        return ensure_utc_datetime(value)

    @model_validator(mode="after")
    def validate_clinical_bounds_and_simulation_safety(self) -> "VitalCreateRequest":
        if self.source == "simulated" and not self.is_simulated:
            raise ValueError("Simulated source must set is_simulated=true.")

        # Validate heart rate bounds
        if self.heart_rate.value is not None:
            if not (25 <= self.heart_rate.value <= 250):
                raise ValueError("Heart rate must be between 25 and 250 bpm.")
        elif self.heart_rate.status == "valid":
            raise ValueError("Valid heart rate reading requires a numeric value.")

        # Validate SpO2 bounds
        if self.spo2.value is not None:
            if not (40 <= self.spo2.value <= 100):
                raise ValueError("SpO2 must be between 40 and 100 %.")
        elif self.spo2.status == "valid":
            raise ValueError("Valid SpO2 reading requires a numeric value.")

        # Validate temperature bounds
        if self.temperature.value is not None:
            if not (30.0 <= self.temperature.value <= 44.0):
                raise ValueError("Temperature must be between 30.0 and 44.0 C.")
        elif self.temperature.status == "valid":
            raise ValueError("Valid temperature reading requires a numeric value.")

        # Never permit fabricated BP values in simulation mode
        if self.is_simulated and (
            self.blood_pressure.systolic is not None
            or self.blood_pressure.diastolic is not None
            or self.blood_pressure.status != "not_available"
        ):
            raise ValueError("Simulated mode must not fabricate blood pressure values.")

        if self.blood_pressure.systolic is not None or self.blood_pressure.diastolic is not None:
            if (
                self.blood_pressure.systolic is None
                or self.blood_pressure.diastolic is None
                or not (50 <= self.blood_pressure.systolic <= 260)
                or not (30 <= self.blood_pressure.diastolic <= 160)
                or self.blood_pressure.systolic <= self.blood_pressure.diastolic
            ):
                raise ValueError("Invalid blood pressure systolic/diastolic values.")

        return self


class VitalReadingEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: VitalReadingPacket


class VitalHistoryEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: list[VitalReadingPacket]


class SimulationStartRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    patient_id: str
    interval_seconds: Optional[float] = Field(default=None, ge=0.2, le=60.0)
    scenario: Optional[SimulationScenario] = None

    @field_validator("patient_id")
    @classmethod
    def validate_patient_uuid(cls, value: str) -> str:
        return str(uuid.UUID(value.strip()))


class DeviceStatusEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: DeviceStatusInfo


class EmergencyCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    patient_id: Optional[str] = None
    trigger_source: Literal["simulated_button", "kiosk_ui", "esp32_button"] = "simulated_button"
    is_simulated: bool = True
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("patient_id")
    @classmethod
    def validate_optional_uuid(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not value.strip():
            return None
        return str(uuid.UUID(value.strip()))


class EmergencyEventOut(BaseModel):
    event_id: str
    patient_id: Optional[str] = None
    facility_id: Optional[str] = None
    device_id: str
    trigger_source: str
    is_simulated: bool
    notes: Optional[str] = None
    acknowledged: bool
    acknowledged_by_staff_id: Optional[str] = None
    acknowledged_at: Optional[datetime] = None
    triggered_at: datetime
    notice: str


class EmergencyEventEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: EmergencyEventOut


class EmergencyListEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: list[EmergencyEventOut]
