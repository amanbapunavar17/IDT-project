# AarogyaPod — ESP32 Hardware Integration Guide

> **Milestone 5 Note:** Software simulation (`SimulatedSensorProvider`) is active and verified without physical hardware. `ESP32SerialProvider` is currently a documented interface placeholder (`NotImplementedError`) prepared for the upcoming ESP32 firmware team integration. **Do not treat simulated readings as real patient measurements, and do not assume physical ESP32 hardware has been tested yet.**

## 1. Architecture Overview

The FastAPI backend separates sensor acquisition from routes and UI through `SensorProvider` (`backend/app/hardware/base.py`) and `SensorManager` (`backend/app/hardware/manager.py`):

- **`SimulatedSensorProvider`** (`backend/app/hardware/simulated_provider.py`): Active default (`SENSOR_PROVIDER=simulated`). Generates bounded, stepped physiological readings for Heart Rate (`MAX30102`), SpO2 (`MAX30102`), and Body Temperature (`DS18B20`), while keeping Blood Pressure strictly unavailable (`systolic: null`, `diastolic: null`, `status: "not_available"`).
- **`ESP32SerialProvider`** (`backend/app/hardware/esp32_provider.py`): Clean placeholder implementing the `SensorProvider` contract for future USB serial communication with ESP32 hardware (`SENSOR_PROVIDER=esp32`).

Because both providers emit the exact same `VitalReadingPacket` schema (`backend/app/hardware/models.py`), `VitalsService`, SQLite `vital_readings`, REST endpoints (`/api/vitals*`, `/api/device/status`, `/api/emergency`), `/ws/vitals`, and the React `VitalMonitoringScreen` require **no schema redesign** when switching from simulation to ESP32 hardware.

---

## 2. Planned Hardware Topology (ESP32 Team Interface)

| Module | Function | Expected ESP32 Interface |
| :--- | :--- | :--- |
| **ESP32 DevKit (WROOM-32)** | Sensor polling & USB telemetry bridge | USB-to-UART Serial (`115200` baud, newline-delimited JSON / NDJSON) |
| **MAX30102** | Heart Rate (`bpm`) & SpO2 (`%`) | I2C (`SDA=GPIO21`, `SCL=GPIO22`) |
| **DS18B20** | Body Temperature (`°C`) | 1-Wire (`GPIO4` + `4.7 kΩ` pull-up resistor) |
| **Emergency Push Button** | Immediate emergency trigger | Debounced digital GPIO (`GPIO27`, `INPUT_PULLUP`) |
| **Blood Pressure Monitor** | Systolic / Diastolic BP (`mmHg`) | **Not integrated** in current prototype (`status: "not_available"`) |

---

## 3. Proposed USB Serial NDJSON Telemetry Contract

Each reading emitted by the ESP32 over USB serial (`115200 8N1`) MUST be one JSON object per line (`\n`-terminated) matching:

```json
{
  "protocol_version": "1.0",
  "message_type": "vital_reading",
  "device_id": "AAROGYAPOD-ESP32-001",
  "source": "esp32",
  "is_simulated": false,
  "measured_at": "2026-12-05T10:30:00Z",
  "heart_rate": {
    "value": 76,
    "unit": "bpm",
    "status": "valid"
  },
  "spo2": {
    "value": 98,
    "unit": "%",
    "status": "valid"
  },
  "temperature": {
    "value": 36.8,
    "unit": "°C",
    "status": "valid"
  },
  "blood_pressure": {
    "systolic": null,
    "diastolic": null,
    "unit": "mmHg",
    "status": "not_available"
  },
  "signal_quality": "good"
}
```

### Separate Emergency Event Serial Message Format

When the physical emergency push button is pressed on the kiosk station, the ESP32 MUST emit an immediate event frame without waiting for the regular vital interval:

```json
{
  "protocol_version": "1.0",
  "message_type": "emergency_event",
  "device_id": "AAROGYAPOD-ESP32-001",
  "trigger_source": "hardware_button",
  "is_simulated": false,
  "triggered_at": "2026-12-05T10:31:15Z",
  "button_state": "pressed"
}
```

When parsed by the future `ESP32SerialProvider`, this routes directly into `VitalsService.record_emergency(...)` with the currently active `patient_id` (or `null` if no patient session is open).

---

## 4. Validation & Error Handling Rules

All incoming telemetry (whether from simulation, REST `POST /api/vitals`, or future ESP32 serial frames) is validated strictly by `VitalCreateRequest` (`backend/app/schemas/vital.py`) and enforced by SQLite `CHECK` constraints (`backend/app/models/vital.py`):

| Field | Accepted Bounds / Enum | Rejection Behavior |
| :--- | :--- | :--- |
| `heart_rate.value` | `25 <= value <= 250` (`null` allowed when status != `"valid"`) | Reject packet (`422` / log & drop serial frame); never coerce invalid values |
| `spo2.value` | `40 <= value <= 100` (`null` allowed when status != `"valid"`) | Reject packet |
| `temperature.value` | `30.0 <= value <= 44.0` °C (`null` allowed when status != `"valid"`) | Reject packet |
| `blood_pressure` | `systolic: null, diastolic: null, status: "not_available"` (unless validated `50..260` / `30..160`, `systolic > diastolic`) | Reject fabricated BP when `is_simulated=true` |
| `signal_quality` | `"good" | "fair" | "poor" | "unavailable"` | Reject unknown status |
| Malformed / Partial Frame | Missing fields, bad JSON, UART noise | Discard frame, log sanitized parser warning, preserve last valid device state or mark `"disconnected"` after timeout |
| `sensor_unavailable` / `poor_signal` | Explicit `status: "unavailable"` or `"poor_signal"` with `value: null` | Accepted & stored cleanly without fabricating numbers |

---

## 5. Switching From Simulation Mode to Real ESP32 Hardware

Once the `ESP32SerialProvider` serial reader loop (`pyserial`) and firmware are implemented and bench-tested:

1. **Install/Verify Serial Dependency:** Ensure `pyserial` is installed in `backend/.venv`.
2. **Configure `backend/.env`:**
   ```ini
   SENSOR_PROVIDER=esp32
   SENSOR_DEVICE_ID=AAROGYAPOD-ESP32-001
   ESP32_SERIAL_PORT=COM3            # Windows (or /dev/ttyUSB0 on Linux / Raspberry Pi)
   ESP32_BAUD_RATE=115200
   ```
3. **Zero Frontend / DB Migration Required:** Restart FastAPI (`uvicorn app.main:app`). `SensorManager` instantiates `ESP32SerialProvider`, REST/WebSocket payloads report `"provider_type": "esp32"` and `"is_simulated": false`, and `VitalMonitoringScreen` updates badges automatically.
4. **Bench Verification Checklist (Future):**
   - Confirm USB permissions and COM/TTY device stability.
   - Verify malformed NDJSON resilience and unplug/reconnect recovery.
   - Verify physical GPIO27 emergency button debounce and persistence in `emergency_events`.
