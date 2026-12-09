from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import verify_kiosk_device_header
from app.database.connection import get_db
from app.hardware.manager import SensorManager, get_sensor_manager
from app.schemas.vital import DeviceStatusEnvelope, SimulationStartRequest
from app.services.patient_service import PatientNotFoundError
from app.services.vitals_service import VitalsService

router = APIRouter(
    prefix="/api/device",
    tags=["Device & Simulation"],
    dependencies=[Depends(verify_kiosk_device_header)],
)


@router.get("/status", response_model=DeviceStatusEnvelope)
def get_device_status(
    manager: SensorManager = Depends(get_sensor_manager),
) -> DeviceStatusEnvelope:
    """Return provider type, connection status, sensor availability, and simulation state."""
    return DeviceStatusEnvelope(data=manager.get_status())


@router.post("/simulation/start", response_model=DeviceStatusEnvelope)
async def start_simulation(
    payload: SimulationStartRequest,
    db: Session = Depends(get_db),
    manager: SensorManager = Depends(get_sensor_manager),
) -> DeviceStatusEnvelope:
    """Validate patient exists and start the single background vital simulation loop."""
    service = VitalsService(db)
    try:
        service.verify_patient_exists(payload.patient_id)
    except PatientNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    try:
        updated_status = await manager.start_simulation(
            patient_id=payload.patient_id,
            interval_seconds=payload.interval_seconds,
            scenario=payload.scenario,
        )
        return DeviceStatusEnvelope(data=updated_status)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.post("/simulation/stop", response_model=DeviceStatusEnvelope)
async def stop_simulation(
    manager: SensorManager = Depends(get_sensor_manager),
) -> DeviceStatusEnvelope:
    """Pause/stop the active background vital simulation loop."""
    updated_status = await manager.stop_simulation()
    return DeviceStatusEnvelope(data=updated_status)
