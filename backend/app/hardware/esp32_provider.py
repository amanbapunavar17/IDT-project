from collections.abc import AsyncIterator
from typing import Optional

from app.hardware.base import SensorProvider
from app.hardware.models import (
    DeviceStatusInfo,
    SensorAvailability,
    VitalReadingPacket,
)


class ESP32SerialProvider(SensorProvider):
    """
    USB Serial hardware provider placeholder for ESP32-WROOM-32.
    Physical serial communication is implemented in a later hardware milestone;
    this class defines the exact integration boundary without pretending serial
    communication has been tested.
    """

    def __init__(
        self,
        serial_port: Optional[str] = None,
        baud_rate: int = 115200,
        device_id: str = "AAROGYAPOD-ESP32-001",
    ) -> None:
        self.serial_port = serial_port
        self.baud_rate = baud_rate
        self.device_id = device_id
        self._connected = False

    async def connect(self) -> None:
        raise NotImplementedError(
            "ESP32SerialProvider requires physical ESP32 hardware over USB serial "
            "(not connected in Milestone 5 software-only milestone)."
        )

    async def disconnect(self) -> None:
        self._connected = False

    def get_status(self) -> DeviceStatusInfo:
        return DeviceStatusInfo(
            provider_type="esp32",
            connection_status="disconnected",
            device_id=self.device_id,
            sensors=SensorAvailability(
                max30102="unavailable",
                ds18b20="unavailable",
                blood_pressure="not_integrated",
                emergency_button="unavailable",
            ),
            simulation_running=False,
            is_simulated=False,
            reading_interval_seconds=2.0,
            last_reading_at=None,
            scenario_mode="disconnected",
            active_patient_id=None,
        )

    async def read_vitals(self, patient_id: str) -> VitalReadingPacket:
        raise NotImplementedError(
            "Physical ESP32 serial reading is not active in Milestone 5. "
            "Set SENSOR_PROVIDER=simulated for software simulation."
        )

    async def subscribe_to_readings(self, patient_id: str) -> AsyncIterator[VitalReadingPacket]:
        raise NotImplementedError(
            "Physical ESP32 serial streaming is not active in Milestone 5."
        )
        # Keep async generator signature valid for static type checkers
        if False:  # pragma: no cover
            yield  # type: ignore[misc]
