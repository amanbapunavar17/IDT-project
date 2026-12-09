# AarogyaPod — Hardware Integration Strategy

> **Status:** Strategy & serial protocol defined in Milestone 1; firmware & Python HAL implementation begins in Milestone 5.

## 1. Hardware Components

| Module | Function | Interface |
| :--- | :--- | :--- |
| **ESP32-WROOM-32** | Edge microcontroller & telemetry aggregator | USB-to-UART Serial (`115200` baud, JSON lines) |
| **MAX30102** | Heart rate (BPM) & blood oxygen saturation (SpO2 %) | I2C (`SDA=GPIO21`, `SCL=GPIO22`) |
| **DS18B20** | Body temperature (°C) | 1-Wire (`GPIO4`, 4.7 kΩ pull-up) |
| **BP Monitor Interface** | Systolic / Diastolic blood pressure (mmHg) | UART/I2C/analog bridge or manual/validated kiosk entry fallback |
| **Emergency Push Button** | Physical immediate emergency trigger | Digital GPIO (`GPIO27`, internal pull-up, debounced interrupt) |
| **Microphone & Speaker** | Patient voice symptom capture & TTS playback | Laptop / Raspberry Pi USB or 3.5mm audio subsystem |

## 2. Hardware Abstraction Layer (HAL)

The FastAPI backend defines an abstract `SensorProvider` interface with two concrete implementations:
1. `ESP32SerialProvider`: Discovers configured/connected COM/TTY port (`pyserial`), reads newline-delimited JSON frames, validates ranges, detects sensor disconnect flags, and emits hardware emergency events immediately.
2. `SimulatedSensorProvider`: Deterministic/physiological waveform generator for laptop development and classroom/stakeholder demos. Every packet explicitly includes `"source": "simulation"` and the UI displays an unmistakable **"SIMULATION MODE"** badge so simulated data is never mistaken for clinical readings.

## 3. Serial Telemetry Payload Contract

```json
{
  "device_id": "AAROGYAPOD_001",
  "heart_rate": 78,
  "spo2": 97,
  "temperature": 36.8,
  "blood_pressure": {
    "systolic": 120,
    "diastolic": 80
  },
  "sensors": {
    "max30102": "connected",
    "ds18b20": "connected",
    "bp_monitor": "connected"
  },
  "emergency_pressed": false,
  "timestamp": "2026-12-05T06:45:00Z",
  "source": "hardware"
}
```

## 4. Validation & Safety Rejections

Incoming frames are validated by Pydantic before acceptance:
- `heart_rate`: `30 <= hr <= 240` BPM (else marked invalid / sensor error)
- `spo2`: `50 <= spo2 <= 100` %
- `temperature`: `30.0 <= temp <= 43.0` °C
- `blood_pressure.systolic`: `50 <= sys <= 260` mmHg; `diastolic`: `30 <= dia <= 160` mmHg; `systolic > diastolic`
- Incomplete or out-of-range packets are rejected, logged safely without fabrication, and surfaced as sensor status warnings.
