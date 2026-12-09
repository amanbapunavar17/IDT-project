import asyncio
from contextlib import suppress
from typing import Callable, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import logger
from app.database.connection import SessionLocal
from app.hardware.base import SensorProvider
from app.hardware.esp32_provider import ESP32SerialProvider
from app.hardware.models import DeviceStatusInfo, SimulationScenario, VitalReadingPacket
from app.hardware.simulated_provider import SimulatedSensorProvider


def create_configured_provider() -> SensorProvider:
    if settings.sensor_provider.strip().lower() == "esp32":
        return ESP32SerialProvider(
            serial_port=settings.esp32_serial_port,
            baud_rate=settings.esp32_baud_rate,
            device_id=settings.sensor_device_id,
        )
    return SimulatedSensorProvider(
        device_id=settings.sensor_device_id,
        reading_interval_seconds=settings.simulation_interval_seconds,
    )


class SensorManager:
    """
    Coordinates the active SensorProvider and ensures at most one background
    simulation loop runs at a time, persisting readings for the active patient.
    """

    def __init__(
        self,
        provider: Optional[SensorProvider] = None,
        session_factory: Callable[[], Session] = SessionLocal,
    ) -> None:
        self.provider: SensorProvider = provider or create_configured_provider()
        self._session_factory = session_factory
        self._loop_task: Optional[asyncio.Task[None]] = None
        self._lock = asyncio.Lock()
        self._active_patient_id: Optional[str] = None

    def get_status(self) -> DeviceStatusInfo:
        status = self.provider.get_status()
        status.active_patient_id = self._active_patient_id
        return status

    async def start_simulation(
        self,
        patient_id: str,
        interval_seconds: Optional[float] = None,
        scenario: Optional[SimulationScenario] = None,
    ) -> DeviceStatusInfo:
        if not isinstance(self.provider, SimulatedSensorProvider):
            raise RuntimeError("Simulation controls are only available for SimulatedSensorProvider.")

        async with self._lock:
            self._active_patient_id = patient_id
            self.provider.set_active_patient(patient_id)
            if interval_seconds is not None:
                self.provider.set_interval(interval_seconds)
            if scenario is not None:
                self.provider.set_scenario(scenario)
            else:
                await self.provider.connect()
            self.provider.set_running(True)

            # Guarantee only ONE background loop exists
            if self._loop_task is None or self._loop_task.done():
                self._loop_task = asyncio.create_task(self._simulation_loop())

        return self.get_status()

    async def stop_simulation(self) -> DeviceStatusInfo:
        async with self._lock:
            if isinstance(self.provider, SimulatedSensorProvider):
                self.provider.pause()
            if self._loop_task is not None and not self._loop_task.done():
                self._loop_task.cancel()
                with suppress(asyncio.CancelledError):
                    await self._loop_task
            self._loop_task = None
        return self.get_status()

    async def shutdown(self) -> None:
        await self.stop_simulation()
        await self.provider.disconnect()

    async def _persist_and_publish(self, packet: VitalReadingPacket) -> None:
        from app.services.vitals_service import VitalsService

        with self._session_factory() as db:
            service = VitalsService(db)
            service.save_packet(packet)

        if isinstance(self.provider, SimulatedSensorProvider):
            self.provider.publish_reading(packet)

    async def _simulation_loop(self) -> None:
        logger.info("Started simulated vital-sign background loop.")
        try:
            while isinstance(self.provider, SimulatedSensorProvider) and self.provider.get_status().simulation_running:
                patient_id = self._active_patient_id
                if not patient_id:
                    break

                try:
                    packet = await self.provider.read_vitals(patient_id)
                    await self._persist_and_publish(packet)
                except ConnectionError:
                    logger.info("Simulation loop paused because sensor is disconnected.")
                    break
                except Exception as exc:
                    logger.warning("Simulation loop tick failed: %s", type(exc).__name__)

                await asyncio.sleep(self.provider.reading_interval_seconds)
        except asyncio.CancelledError:
            logger.info("Simulated vital-sign background loop stopped.")
            raise


_sensor_manager = SensorManager()


def get_sensor_manager() -> SensorManager:
    """FastAPI dependency returning the station SensorManager singleton."""
    return _sensor_manager
