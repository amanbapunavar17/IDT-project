import asyncio
from collections.abc import AsyncIterator
from datetime import datetime, timezone
import math
from typing import Dict, List, Optional, Set, Tuple
import uuid

from app.hardware.base import SensorProvider
from app.hardware.models import (
    BloodPressureReading,
    ConnectionStatus,
    DeviceStatusInfo,
    MetricReading,
    SensorAvailability,
    SimulationScenario,
    VitalReadingPacket,
)


class SimulatedSensorProvider(SensorProvider):
    """
    Deterministic-testable software sensor simulation engine.
    Generates plausible HR, SpO2, and body temperature waveforms without fabricating BP.
    """

    def __init__(
        self,
        device_id: str = "AAROGYAPOD-SIM-001",
        reading_interval_seconds: float = 2.0,
        fixed_sequence: Optional[List[Tuple[int, int, float]]] = None,
    ) -> None:
        self.device_id = device_id
        self.reading_interval_seconds = max(0.2, float(reading_interval_seconds))
        self._fixed_sequence = fixed_sequence
        self._step_index = 0
        self._connected = True
        self._paused = False
        self._simulation_running = False
        self._scenario: SimulationScenario = "normal"
        self._active_patient_id: Optional[str] = None
        self._last_reading_at: Optional[datetime] = None
        # Scoped per-patient bounded subscriber queues: {patient_id: {Queue, ...}}
        self._subscribers: Dict[str, Set[asyncio.Queue[VitalReadingPacket]]] = {}

    async def connect(self) -> None:
        self._connected = True
        if self._scenario == "disconnected":
            self._scenario = "normal"

    async def disconnect(self) -> None:
        self._connected = False
        self._simulation_running = False
        self._scenario = "disconnected"

    def set_scenario(self, scenario: SimulationScenario) -> None:
        self._scenario = scenario
        self._connected = scenario != "disconnected"
        if scenario == "disconnected":
            self._simulation_running = False

    def set_interval(self, interval_seconds: float) -> None:
        self.reading_interval_seconds = max(0.2, min(60.0, float(interval_seconds)))

    def pause(self) -> None:
        self._paused = True
        self._simulation_running = False

    def resume(self) -> None:
        if self._connected:
            self._paused = False
            self._simulation_running = True

    def set_active_patient(self, patient_id: Optional[str]) -> None:
        self._active_patient_id = patient_id

    def set_running(self, running: bool) -> None:
        if running and not self._connected:
            self._connected = True
            self._scenario = "normal"
        self._paused = not running
        self._simulation_running = running

    def get_status(self) -> DeviceStatusInfo:
        if not self._connected or self._scenario == "disconnected":
            conn_status: ConnectionStatus = "disconnected"
            sensors = SensorAvailability(
                max30102="unavailable",
                ds18b20="unavailable",
                blood_pressure="not_integrated",
                emergency_button="available",
            )
        elif self._paused and not self._simulation_running:
            conn_status = "paused" if self._last_reading_at else "connected"
            sensors = SensorAvailability(
                max30102="available",
                ds18b20="available",
                blood_pressure="not_integrated",
                emergency_button="available",
            )
        else:
            conn_status = "connected"
            if self._scenario == "poor_signal":
                sensors = SensorAvailability(
                    max30102="poor_signal",
                    ds18b20="available",
                    blood_pressure="not_integrated",
                    emergency_button="available",
                )
            elif self._scenario == "sensor_unavailable":
                sensors = SensorAvailability(
                    max30102="unavailable",
                    ds18b20="unavailable",
                    blood_pressure="not_integrated",
                    emergency_button="available",
                )
            else:
                sensors = SensorAvailability(
                    max30102="available",
                    ds18b20="available",
                    blood_pressure="not_integrated",
                    emergency_button="available",
                )

        return DeviceStatusInfo(
            provider_type="simulated",
            connection_status=conn_status,
            device_id=self.device_id,
            sensors=sensors,
            simulation_running=self._simulation_running,
            is_simulated=True,
            reading_interval_seconds=self.reading_interval_seconds,
            last_reading_at=self._last_reading_at,
            scenario_mode=self._scenario,
            active_patient_id=self._active_patient_id,
        )

    def _next_physiological_values(self) -> Tuple[int, int, float]:
        if self._fixed_sequence:
            vals = self._fixed_sequence[self._step_index % len(self._fixed_sequence)]
            self._step_index += 1
            return vals

        # Smooth, deterministic stepped physiological variation (reproducible across runs)
        phase = self._step_index * 0.65
        hr = int(round(77 + 4.0 * math.sin(phase)))
        spo2 = 98 if (self._step_index % 4) != 2 else 97
        temp = round(36.8 + 0.15 * math.cos(phase * 0.7), 1)
        self._step_index += 1
        return hr, spo2, temp

    async def read_vitals(self, patient_id: str) -> VitalReadingPacket:
        if not self._connected or self._scenario == "disconnected":
            raise ConnectionError("Simulated sensor device is currently disconnected.")

        now_utc = datetime.now(timezone.utc)
        self._last_reading_at = now_utc

        if self._scenario == "sensor_unavailable":
            return VitalReadingPacket(
                measurement_id=str(uuid.uuid4()),
                patient_id=patient_id,
                device_id=self.device_id,
                source="simulated",
                measured_at=now_utc,
                heart_rate=MetricReading(value=None, unit="bpm", status="unavailable"),
                spo2=MetricReading(value=None, unit="%", status="unavailable"),
                temperature=MetricReading(value=None, unit="C", status="unavailable"),
                blood_pressure=BloodPressureReading(
                    systolic=None, diastolic=None, unit="mmHg", status="not_available"
                ),
                signal_quality="unavailable",
                is_simulated=True,
            )

        hr, spo2, temp = self._next_physiological_values()

        if self._scenario == "poor_signal":
            return VitalReadingPacket(
                measurement_id=str(uuid.uuid4()),
                patient_id=patient_id,
                device_id=self.device_id,
                source="simulated",
                measured_at=now_utc,
                heart_rate=MetricReading(value=hr, unit="bpm", status="poor_signal"),
                spo2=MetricReading(value=spo2, unit="%", status="poor_signal"),
                temperature=MetricReading(value=temp, unit="C", status="valid"),
                blood_pressure=BloodPressureReading(
                    systolic=None, diastolic=None, unit="mmHg", status="not_available"
                ),
                signal_quality="poor",
                is_simulated=True,
            )

        return VitalReadingPacket(
            measurement_id=str(uuid.uuid4()),
            patient_id=patient_id,
            device_id=self.device_id,
            source="simulated",
            measured_at=now_utc,
            heart_rate=MetricReading(value=hr, unit="bpm", status="valid"),
            spo2=MetricReading(value=spo2, unit="%", status="valid"),
            temperature=MetricReading(value=temp, unit="C", status="valid"),
            blood_pressure=BloodPressureReading(
                systolic=None, diastolic=None, unit="mmHg", status="not_available"
            ),
            signal_quality="good",
            is_simulated=True,
        )

    def publish_reading(self, packet: VitalReadingPacket) -> None:
        """Broadcast reading ONLY to subscribers registered for packet.patient_id."""
        queues = self._subscribers.get(packet.patient_id)
        if not queues:
            return
        for queue in list(queues):
            if queue.full():
                try:
                    queue.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                queue.put_nowait(packet)
            except asyncio.QueueFull:
                pass

    async def subscribe_to_readings(self, patient_id: str) -> AsyncIterator[VitalReadingPacket]:
        queue: asyncio.Queue[VitalReadingPacket] = asyncio.Queue(maxsize=16)
        bucket = self._subscribers.setdefault(patient_id, set())
        bucket.add(queue)
        try:
            while True:
                packet = await queue.get()
                yield packet
        finally:
            bucket.discard(queue)
            if not bucket:
                self._subscribers.pop(patient_id, None)
