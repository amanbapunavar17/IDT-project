import asyncio
from contextlib import suppress
import uuid

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_secret_value, verify_kiosk_device_header
from app.database.connection import get_db
from app.hardware.manager import SensorManager, get_sensor_manager
from app.hardware.models import BloodPressureReading, MetricReading, VitalReadingPacket
from app.schemas.vital import (
    VitalCreateRequest,
    VitalHistoryEnvelope,
    VitalReadingEnvelope,
)
from app.services.patient_service import PatientNotFoundError
from app.services.vitals_service import DuplicateMeasurementError, VitalsService

router = APIRouter(tags=["Vitals"])


@router.get(
    "/api/vitals/{patient_id}",
    response_model=VitalHistoryEnvelope,
    dependencies=[Depends(verify_kiosk_device_header)],
)
def get_patient_vitals(
    patient_id: str,
    limit: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
) -> VitalHistoryEnvelope:
    try:
        parsed_uuid = str(uuid.UUID(patient_id.strip()))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid patient UUID format.") from exc

    service = VitalsService(db)
    try:
        readings = service.list_patient_vitals(parsed_uuid, limit=limit)
        return VitalHistoryEnvelope(data=readings)
    except PatientNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/api/vitals",
    response_model=VitalReadingEnvelope,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_kiosk_device_header)],
)
def create_vital_reading(
    payload: VitalCreateRequest,
    db: Session = Depends(get_db),
) -> VitalReadingEnvelope:
    packet = VitalReadingPacket(
        measurement_id=payload.measurement_id,
        patient_id=payload.patient_id,
        device_id=payload.device_id,
        source=payload.source,
        measured_at=payload.measured_at,
        heart_rate=MetricReading(**payload.heart_rate.model_dump()),
        spo2=MetricReading(**payload.spo2.model_dump()),
        temperature=MetricReading(**payload.temperature.model_dump()),
        blood_pressure=BloodPressureReading(**payload.blood_pressure.model_dump()),
        signal_quality=payload.signal_quality,
        is_simulated=payload.is_simulated,
    )
    service = VitalsService(db)
    try:
        saved = service.save_packet(packet)
        return VitalReadingEnvelope(data=saved)
    except PatientNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DuplicateMeasurementError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.websocket("/ws/vitals")
async def vitals_websocket(
    websocket: WebSocket,
    patient_id: str = Query(...),
    db: Session = Depends(get_db),
    manager: SensorManager = Depends(get_sensor_manager),
):
    """
    Stream live vital readings strictly for the validated subscribed patient_id.
    Closes with policy violation (1008) for unknown/invalid patients or missing device auth.
    """
    if settings.kiosk_device_auth_required:
        presented_key = websocket.headers.get("x-kiosk-device-key", "").strip()
        expected_key = (settings.kiosk_device_key or "").strip()
        if not expected_key or not presented_key or (
            hash_secret_value(presented_key) != hash_secret_value(expected_key)
        ):
            await websocket.close(code=1008, reason="Unauthorized kiosk device.")
            return

    try:
        parsed_uuid = str(uuid.UUID(patient_id.strip()))
    except ValueError:
        await websocket.close(code=1008, reason="Invalid patient UUID.")
        return

    service = VitalsService(db)
    try:
        service.verify_patient_exists(parsed_uuid)
    except PatientNotFoundError:
        await websocket.close(code=1008, reason="Patient not found.")
        return

    await websocket.accept()

    async def _stream_readings() -> None:
        async for packet in manager.provider.subscribe_to_readings(parsed_uuid):
            if packet.patient_id != parsed_uuid:
                continue
            await websocket.send_json(packet.model_dump(mode="json"))

    async def _watch_disconnect() -> None:
        while True:
            await websocket.receive_text()

    stream_task = asyncio.create_task(_stream_readings())
    recv_task = asyncio.create_task(_watch_disconnect())
    try:
        done, pending = await asyncio.wait(
            {stream_task, recv_task},
            return_when=asyncio.FIRST_COMPLETED,
        )
        for task in pending:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
        for task in done:
            exc = task.exception()
            if exc and not isinstance(exc, (WebSocketDisconnect, asyncio.CancelledError)):
                raise exc
    except WebSocketDisconnect:
        pass
    finally:
        for task in (stream_task, recv_task):
            if not task.done():
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
