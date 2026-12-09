"""Hardware Abstraction Layer for AarogyaPod sensors."""

from app.hardware.base import SensorProvider
from app.hardware.esp32_provider import ESP32SerialProvider
from app.hardware.manager import SensorManager, get_sensor_manager
from app.hardware.models import (
    BloodPressureReading,
    DeviceStatusInfo,
    MetricReading,
    SensorAvailability,
    SimulationScenario,
    VitalReadingPacket,
)
from app.hardware.simulated_provider import SimulatedSensorProvider

__all__ = [
    "BloodPressureReading",
    "DeviceStatusInfo",
    "ESP32SerialProvider",
    "MetricReading",
    "SensorAvailability",
    "SensorManager",
    "SensorProvider",
    "SimulatedSensorProvider",
    "SimulationScenario",
    "VitalReadingPacket",
    "get_sensor_manager",
]
