import asyncio
from pathlib import Path
import time
from typing import Generator
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.database.connection import build_sqlite_engine, get_db, init_db
from app.hardware.esp32_provider import ESP32SerialProvider
from app.hardware.manager import SensorManager, get_sensor_manager
from app.hardware.simulated_provider import SimulatedSensorProvider
from app.main import app
from app.models.vital import EmergencyEvent, VitalReading
from app.services.supabase_service import get_cloud_gateway
from tests.test_milestone4_cloud_sync_auth import (
    FakeCloudGateway,
    _valid_patient_payload,
)


@pytest.fixture()
def vitals_env(tmp_path: Path) -> Generator[tuple[TestClient, Session, SensorManager], None, None]:
    db_file = tmp_path / "m5_vitals_test.db"
    engine = build_sqlite_engine(f"sqlite:///{db_file.as_posix()}", is_file_backed=False)
    init_db(target_engine=engine)
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=engine, class_=Session
    )
    session = TestingSessionLocal()
    provider = SimulatedSensorProvider(
        device_id="AAROGYAPOD-SIM-TEST",
        reading_interval_seconds=0.1,
    )
    manager = SensorManager(provider=provider, session_factory=TestingSessionLocal)
    fake_cloud = FakeCloudGateway(reachable=True)

    def _override_get_db() -> Generator[Session, None, None]:
        yield session

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_sensor_manager] = lambda: manager
    app.dependency_overrides[get_cloud_gateway] = lambda: fake_cloud

    try:
        with TestClient(app) as test_client:
            yield test_client, session, manager
    finally:
        asyncio.run(manager.shutdown())
        app.dependency_overrides.clear()
        session.close()
        engine.dispose()


def _create_patient(client: TestClient, *, full_name: str = "Lakshmi Devi") -> dict:
    payload = _valid_patient_payload(full_name=full_name)
    res = client.post("/api/patients", json=payload)
    assert res.status_code == 201, res.text
    return res.json()["data"]


def _valid_vital_payload(patient_id: str, measurement_id: str | None = None) -> dict:
    return {
        "measurement_id": measurement_id or str(uuid.uuid4()),
        "patient_id": patient_id,
        "device_id": "AAROGYAPOD-SIM-TEST",
        "source": "simulated",
        "measured_at": "2026-12-05T10:30:00Z",
        "heart_rate": {"value": 74, "unit": "bpm", "status": "valid"},
        "spo2": {"value": 98, "unit": "%", "status": "valid"},
        "temperature": {"value": 36.8, "unit": "°C", "status": "valid"},
        "blood_pressure": {"systolic": None, "diastolic": None, "unit": "mmHg", "status": "not_available"},
        "signal_quality": "good",
        "is_simulated": True,
    }


def test_simulated_sensor_provider_initialization_and_scenarios():
    async def _run():
        provider = SimulatedSensorProvider(
            device_id="AAROGYAPOD-SIM-999",
            reading_interval_seconds=0.5,
        )
        initial = provider.get_status()
        assert initial.provider_type == "simulated"
        assert initial.is_simulated is True
        assert initial.connection_status == "connected"
        assert initial.simulation_running is False
        assert initial.sensors.blood_pressure == "not_integrated"

        await provider.connect()
        pid = str(uuid.uuid4())

        # Normal scenario: valid physiological ranges & BP strictly null/not_available
        provider.set_scenario("normal")
        p1 = await provider.read_vitals(pid)
        assert p1.is_simulated is True
        assert p1.source == "simulated"
        assert 64 <= p1.heart_rate.value <= 96
        assert 95 <= p1.spo2.value <= 99
        assert 36.2 <= p1.temperature.value <= 37.6
        assert p1.blood_pressure.systolic is None
        assert p1.blood_pressure.diastolic is None
        assert p1.blood_pressure.status == "not_available"
        assert p1.signal_quality == "good"

        # Poor signal scenario
        provider.set_scenario("poor_signal")
        p2 = await provider.read_vitals(pid)
        assert p2.heart_rate.status == "poor_signal"
        assert p2.spo2.status == "poor_signal"
        assert p2.signal_quality == "poor"
        assert p2.blood_pressure.status == "not_available"

        # Sensor unavailable scenario
        provider.set_scenario("sensor_unavailable")
        p3 = await provider.read_vitals(pid)
        assert p3.heart_rate.value is None
        assert p3.heart_rate.status == "unavailable"
        assert p3.spo2.value is None
        assert p3.temperature.value is None
        assert p3.signal_quality == "unavailable"

        # Disconnected scenario raises ConnectionError
        provider.set_scenario("disconnected")
        with pytest.raises(ConnectionError):
            await provider.read_vitals(pid)

    asyncio.run(_run())


def test_esp32_serial_provider_is_clean_unimplemented_placeholder():
    provider = ESP32SerialProvider(serial_port="COM3", baud_rate=115200)
    status = provider.get_status()
    assert status.provider_type == "esp32"
    assert status.connection_status == "disconnected"
    assert status.is_simulated is False
    with pytest.raises(NotImplementedError):
        asyncio.run(provider.connect())
    with pytest.raises(NotImplementedError):
        asyncio.run(provider.read_vitals(str(uuid.uuid4())))


def test_vitals_validation_and_persistence_without_patient_login(vitals_env):
    client, session, _ = vitals_env
    patient = _create_patient(client)
    pid = patient["id"]

    # Valid reading succeeds without Authorization header
    body = _valid_vital_payload(pid)
    created = client.post("/api/vitals", json=body)
    assert created.status_code == 201, created.text
    data = created.json()["data"]
    assert data["patient_id"] == pid
    assert data["is_simulated"] is True
    assert data["blood_pressure"]["systolic"] is None
    assert data["blood_pressure"]["diastolic"] is None
    assert data["blood_pressure"]["status"] == "not_available"

    # Duplicate measurement_id returns 409 Conflict
    dup = client.post("/api/vitals", json=body)
    assert dup.status_code == 409

    # Reject invalid ranges (e.g., SpO2 > 100 or HR < 25)
    bad_hr = _valid_vital_payload(pid)
    bad_hr["heart_rate"]["value"] = 5
    assert client.post("/api/vitals", json=bad_hr).status_code == 422

    bad_spo2 = _valid_vital_payload(pid)
    bad_spo2["spo2"]["value"] = 105
    assert client.post("/api/vitals", json=bad_spo2).status_code == 422

    # Reject fabricated simulated blood pressure
    fake_bp = _valid_vital_payload(pid)
    fake_bp["blood_pressure"] = {"systolic": 120, "diastolic": 80, "unit": "mmHg", "status": "valid"}
    assert client.post("/api/vitals", json=fake_bp).status_code == 422

    # Unknown patient returns 404 on GET and POST
    missing_pid = str(uuid.uuid4())
    assert client.post("/api/vitals", json=_valid_vital_payload(missing_pid)).status_code == 404
    assert client.get(f"/api/vitals/{missing_pid}").status_code == 404

    # History retrieval returns persisted reading from SQLite
    history = client.get(f"/api/vitals/{pid}")
    assert history.status_code == 200
    assert len(history.json()["data"]) == 1
    assert session.scalar(select(VitalReading).where(VitalReading.patient_id == pid)) is not None


def test_simulation_start_stop_single_loop_and_device_status(vitals_env):
    client, _, manager = vitals_env
    patient = _create_patient(client)
    pid = patient["id"]

    status_before = client.get("/api/device/status")
    assert status_before.status_code == 200
    assert status_before.json()["data"]["provider_type"] == "simulated"
    assert status_before.json()["data"]["simulation_running"] is False

    # Unknown patient cannot start simulation
    assert (
        client.post(
            "/api/device/simulation/start",
            json={"patient_id": str(uuid.uuid4()), "interval_seconds": 0.2, "scenario": "normal"},
        ).status_code
        == 404
    )

    # Start simulation twice and confirm single background loop
    start_1 = client.post(
        "/api/device/simulation/start",
        json={"patient_id": pid, "interval_seconds": 0.2, "scenario": "normal"},
    )
    assert start_1.status_code == 200
    assert start_1.json()["data"]["simulation_running"] is True
    assert start_1.json()["data"]["is_simulated"] is True
    loop_1 = manager._loop_task

    start_2 = client.post(
        "/api/device/simulation/start",
        json={"patient_id": pid, "interval_seconds": 0.2, "scenario": "normal"},
    )
    assert start_2.status_code == 200
    assert manager._loop_task is loop_1

    # Wait briefly for loop to persist at least one reading
    deadline = time.time() + 2.0
    readings = []
    while time.time() < deadline:
        res = client.get(f"/api/vitals/{pid}")
        readings = res.json()["data"]
        if len(readings) >= 1:
            break
        time.sleep(0.08)
    assert len(readings) >= 1
    assert all(r["is_simulated"] is True for r in readings)

    stop_res = client.post("/api/device/simulation/stop")
    assert stop_res.status_code == 200
    assert stop_res.json()["data"]["simulation_running"] is False
    assert stop_res.json()["data"]["connection_status"] == "paused"


def test_websocket_vitals_streaming_patient_isolation_and_invalid_patient_close(vitals_env):
    client, _, manager = vitals_env
    patient_a = _create_patient(client, full_name="Patient Alpha")
    patient_b = _create_patient(client, full_name="Patient Beta")

    # Unknown patient closes WebSocket cleanly with 1008
    with pytest.raises(Exception):
        with client.websocket_connect(f"/ws/vitals?patient_id={uuid.uuid4()}") as ws:
            ws.receive_json()

    # Connect to Patient A, inject one packet for B and one for A -> must receive only A
    with client.websocket_connect(f"/ws/vitals?patient_id={patient_a['id']}") as ws_a:
        async def _emit():
            packet_b = await manager.provider.read_vitals(patient_b["id"])
            await manager._persist_and_publish(packet_b)
            packet_a = await manager.provider.read_vitals(patient_a["id"])
            await manager._persist_and_publish(packet_a)
            return packet_a.measurement_id

        # Ensure provider is connected before publishing directly
        asyncio.run(manager.provider.connect())
        expected_id = asyncio.run(_emit())
        received = ws_a.receive_json()
        assert received["patient_id"] == patient_a["id"]
        assert received["measurement_id"] == expected_id
        assert received["is_simulated"] is True
        assert received["blood_pressure"]["status"] == "not_available"


def test_emergency_event_recording_and_facility_isolated_staff_review(vitals_env, monkeypatch):
    client, session, _ = vitals_env

    # Facility A ("fac-mandya-001") patient records simulated emergency without patient login
    monkeypatch.setattr(settings, "facility_id", "fac-mandya-001")
    patient_a = _create_patient(client, full_name="Emergency Patient A")

    em_a_res = client.post(
        "/api/emergency",
        json={
            "patient_id": patient_a["id"],
            "trigger_source": "simulated_button",
            "is_simulated": True,
            "notes": "Pressed simulated kiosk emergency button",
        },
    )
    assert em_a_res.status_code == 201, em_a_res.text
    em_data = em_a_res.json()["data"]
    assert em_data["patient_id"] == patient_a["id"]
    assert em_data["is_simulated"] is True
    assert "external emergency services have not been contacted" in em_data["notice"].lower()
    assert session.scalar(select(EmergencyEvent).where(EmergencyEvent.id == em_data["event_id"])) is not None

    # Facility B ("fac-mysuru-002") patient emergency
    monkeypatch.setattr(settings, "facility_id", "fac-mysuru-002")
    patient_b = _create_patient(client, full_name="Emergency Patient B")
    em_b_res = client.post(
        "/api/emergency",
        json={
            "patient_id": patient_b["id"],
            "trigger_source": "simulated_button",
            "is_simulated": True,
        },
    )
    assert em_b_res.status_code == 201
    em_b_id = em_b_res.json()["data"]["event_id"]

    # Unauthenticated GET /api/emergency/{patient_id} must be denied
    assert client.get(f"/api/emergency/{patient_a['id']}").status_code == 401

    # Facility A worker ("fac-mandya-001") can view & acknowledge Facility A emergency
    worker_a_tok = client.post(
        "/api/auth/login",
        json={"email": "worker.f1@aarogyapod.test", "password": "WorkerPass!2026"},
    ).json()["data"]["access_token"]
    list_a = client.get(
        f"/api/emergency/{patient_a['id']}",
        headers={"Authorization": f"Bearer {worker_a_tok}"},
    )
    assert list_a.status_code == 200
    assert len(list_a.json()["data"]) == 1

    ack_a = client.post(
        f"/api/emergency/{em_data['event_id']}/acknowledge",
        headers={"Authorization": f"Bearer {worker_a_tok}"},
    )
    assert ack_a.status_code == 200
    assert ack_a.json()["data"]["acknowledged"] is True

    # Facility A worker cannot view or acknowledge Facility B emergency (403)
    assert (
        client.get(
            f"/api/emergency/{patient_b['id']}",
            headers={"Authorization": f"Bearer {worker_a_tok}"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/emergency/{em_b_id}/acknowledge",
            headers={"Authorization": f"Bearer {worker_a_tok}"},
        ).status_code
        == 403
    )
