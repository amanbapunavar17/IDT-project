from abc import ABC, abstractmethod
from collections.abc import AsyncIterator

from app.hardware.models import DeviceStatusInfo, VitalReadingPacket


class SensorProvider(ABC):
    """Abstract sensor provider interface for simulated and physical ESP32 hardware."""

    @abstractmethod
    async def connect(self) -> None:
        """Initialize connection to the sensor source."""

    @abstractmethod
    async def disconnect(self) -> None:
        """Close connection and release resources safely."""

    @abstractmethod
    def get_status(self) -> DeviceStatusInfo:
        """Return current provider connection, availability, and simulation state."""

    @abstractmethod
    async def read_vitals(self, patient_id: str) -> VitalReadingPacket:
        """Capture one standardized vital measurement for the given patient UUID."""

    @abstractmethod
    def subscribe_to_readings(self, patient_id: str) -> AsyncIterator[VitalReadingPacket]:
        """Yield continuous standardized readings scoped to the subscribed patient UUID."""
