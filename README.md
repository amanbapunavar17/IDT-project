# AAROGYAPOD — Smart Automated Rural Healthcare Station

**AarogyaPod** is an **offline-first, multilingual (English, Kannada, Hindi), voice-first rural healthcare screening kiosk** designed for walk-up accessibility by elderly visitors and users with limited digital or computer literacy.

> **Core Accessibility & Clinical Safety Rules**
> - **Zero Patient Login:** Patients **never** create accounts, enter passwords, verify OTPs, or supply emails. Screening starts immediately on walk-up.
> - **Not a Medical Diagnosis Tool:** AarogyaPod provides **preliminary screening risk indicators** only using deterministic safety rules (`NOT_CLINICALLY_VALIDATED` software demonstration scaffold pending clinician approval). It never diagnoses diseases or prescribes medications autonomously.
> - **Simulation & Hardware Honesty:** Software-simulated vitals are explicitly tagged (`is_simulated: true` / `SIMULATION MODE`) and excluded from real clinical risk evaluation. Blood pressure remains `not_available` until a validated BP module is integrated.
> - **Backend-Only Secrets:** Supabase service-role credentials, device keys, Gemini keys, and cloud speech API keys remain strictly server-side (`backend/.env`).

---

## 1. Complete Project Overview

AarogyaPod transforms multi-step clinic screening into a guided conversational kiosk workflow backed by an edge-first local stack and optional cloud synchronization:

```text
Visitor Approaches
   │  (Local Optical Presence Detection — zero facial recognition, recording, or cloud upload)
   ▼
Persistent Animated Assistant ("Aarogya Mitra")
   │  Voice-First + Large Touch Fallback (Kannada kn-IN | Hindi hi-IN | English en-IN)
   ├──► 1. Language Selection & Audio Activation
   ├──► 2. Walk-Up Registration / Returning Lookup + Explicit Informed Consent
   ├──► 3. Vital Measurements (SimulatedSensorProvider active / ESP32SerialProvider placeholder)
   ├──► 4. Conversational Symptom Intake + Mandatory Patient Confirmation Gate
   ├──► 5. Deterministic Safety Rules (+ Optional Backend-Only Gemini Free-Text Extraction)
   └──► 6. Preliminary Screening Report (A4 Print / JSON Download) + Read-Only Doctor Care Guidance
         │
         ├──► Local SQLite (Offline-First Persistence + Sync Outbox Queue)
         └──► Optional Supabase Cloud Sync (Staff JWT Auth + Facility-Isolated PostgreSQL RLS)
```

### Key Implemented Modules (Milestones 1–9.2)

| Area | Stack & Capabilities | Status |
| :--- | :--- | :--- |
| **Voice-First Kiosk UI & Robot Assistant** | React 19, TypeScript, Vite, Tailwind CSS, Framer Motion (`VoiceKioskScreen`, `AarogyaRobot`, `AssistantControls`, Accessibility toggles) | Implemented & tested |
| **Privacy-First Camera Presence** | Browser `getUserMedia` + local 2D canvas motion detection (`LocalPresenceDetector`), one-greeting latch; **zero** biometric/facial recognition or uploads | Verified with physical USB webcam |
| **Multilingual Speech (`kn-IN`, `hi-IN`, `en-IN`)** | Coordinated browser Web Speech API (`BrowserSpeechRecognitionProvider` / `BrowserSpeechSynthesisProvider`) + backend WAV PCM (`16 kHz`) cloud fallback (`HttpAzureSpeechGateway`, `HttpGoogleCloudSpeechGateway`, `HttpGeminiVoiceGateway`) | TTS telemetry verified on Edge; human live-mic STT & cloud API keys pending bench run |
| **Patient Flow & Consent (No Login)** | Walk-up intake, auto patient code (`AP-...`), returning patient lookup, mandatory informed consent gate | Implemented & verified (`pytest` + `vitest`) |
| **Sensor Abstraction & Vitals** | FastAPI `SensorProvider` (`SimulatedSensorProvider` active; `ESP32SerialProvider` integration contract ready), WebSocket `/ws/vitals` + REST fallback, Emergency Button event log | Software simulation verified; physical ESP32 hardware pending |
| **Symptom Screening & Clinical Safety** | 8-step guided + conversational intake, authoritative deterministic red-flag engine, optional PII-free Gemini extraction fallback | Implemented & verified (marked `NOT_CLINICALLY_VALIDATED`) |
| **Digital Screening Reports & Security** | Idempotent `AP-RPT-...` snapshots (omitting `mobile_number`), `REAL`/`SIMULATED`/`UNAVAILABLE`/`INVALID` badges, A4 print/HTML export, `X-Kiosk-Session-Token` header-only scoping, facility-isolated Staff/Doctor RBAC & RLS migrations | Implemented & verified |
| **Offline-First & Cloud Sync** | Local SQLite WAL DB (`sync_outbox` with atomic row claiming, crash recovery & conflict preservation), PostgreSQL + RLS migrations (`001`–`004`), Staff Sign-In via Supabase Auth | SQLite verified; live Supabase project execution pending cloud setup |

---

## 2. Quick Start (Local Development)

### Prerequisites
- **Python 3.11+**
- **Node.js 18+ / npm**
- **Browser:** **Microsoft Edge** (supports online Kannada `Microsoft ಸಪ್ನಾ Online`, Hindi `Microsoft स्वरा Online`, and English `Microsoft Neerja Online` neural voices natively) or **Google Chrome** (configure backend speech keys for Kannada TTS).

### Step 1 — Start the Backend (FastAPI + SQLite)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Optional: copy template for Supabase / Gemini / Azure Speech / Google Cloud Speech overrides
Copy-Item .env.example .env

uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- **Backend API Root:** `http://127.0.0.1:8000`
- **Interactive Swagger Docs:** `http://127.0.0.1:8000/docs`
- **Local SQLite Database:** Automatically initialized safely at `backend/data/aarogyapod_local.db` on startup. Works 100% offline with zero `.env` keys required.

### Step 2 — Start the Frontend (React + Vite)

Open a second terminal:

```powershell
cd frontend
npm install

# Optional: copy template if overriding API port
Copy-Item .env.example .env

npm run dev
```

- **AarogyaPod Kiosk UI:** `http://127.0.0.1:5173/`
- *(If port `8000` is busy on your machine and you run Uvicorn on e.g. `8001`, set `$env:VITE_API_BASE_URL='http://127.0.0.1:8001'` before `npm run dev`, or edit `frontend/.env`.)*

### Step 3 — Run Automated Verification Suites

```powershell
# Backend suite (47 automated tests using isolated temporary SQLite DBs)
cd backend
.\.venv\Scripts\pytest.exe -v

# Frontend TypeScript check, Vitest suite (27 tests), and production Vite build
cd frontend
npm run typecheck
npm test
npm run build
```

---

## 3. Hardware Connections & ESP32 Integration

> **Current Status:** Software simulation (`SENSOR_PROVIDER=simulated`) is active and verified. [`ESP32SerialProvider`](backend/app/hardware/esp32_provider.py) defines the backend serial integration boundary cleanly (`NotImplementedError` placeholder) for the hardware team—physical ESP32 serial firmware has **not** yet been wired or bench-tested.

### Kiosk Station Hardware Topology

```text
                    ┌──────────────────────────────────────────┐
                    │       Host Compute (Laptop / RPi)        │
                    │  FastAPI Backend + React Kiosk Browser   │
                    └───┬───────────────┬──────────────────┬───┘
                        │ USB / 3.5mm   │ USB Camera       │ USB-UART Serial
                        ▼               ▼                  │ (115200 baud, 8N1)
                 Array Mic &        Webcam                 ▼
                  Speakers      (Presence only)   ┌─────────────────┐
                                                  │  ESP32-WROOM-32 │
                                                  └───┬────┬────┬───┘
                                                      │    │    │
                       ┌──────────────────────────────┘    │    └────────────────────┐
                       ▼                                   ▼                         ▼
             ┌──────────────────┐                ┌──────────────────┐      ┌──────────────────┐
             │     MAX30102     │                │     DS18B20      │      │ Emergency Button │
             │ Heart Rate & SpO2│                │ Body Temperature │      │  Momentary Tact  │
             │  I2C Bus (3.3V)  │                │  1-Wire (3.3V)   │      │   GPIO27 -> GND  │
             └──────────────────┘                └──────────────────┘      └──────────────────┘
```

### ESP32-WROOM-32 Wiring & Pinout Table

| Peripheral Module | Measurement / Role | ESP32 Pin | Electrical / Interface Notes |
| :--- | :--- | :--- | :--- |
| **ESP32 DevKit (WROOM-32)** | Telemetry edge microcontroller & USB bridge | USB Port | USB-to-UART Serial (`115200` baud, `8N1`, newline-delimited JSON) |
| **MAX30102 Pulse Oximeter** | Heart Rate (`bpm`) & SpO₂ (`%`) | `SDA → GPIO21`, `SCL → GPIO22` | I2C bus; `VCC → 3.3V`, `GND → GND` (do **not** power with `5V` if board lacks regulator/level shift) |
| **DS18B20 Temperature Sensor** | Body / skin temperature (`°C`) | `DATA → GPIO4` | 1-Wire bus with **`4.7 kΩ` pull-up resistor** between `GPIO4` (`DATA`) and `3.3V`; `VCC → 3.3V`, `GND → GND` |
| **Emergency Push Button** | Immediate kiosk emergency trigger | `BTN → GPIO27` | Connected between `GPIO27` (`INPUT_PULLUP`) and `GND`; hardware/software debounce required |
| **Blood Pressure Module** | Systolic / Diastolic BP (`mmHg`) | *Not integrated* | Reported strictly as `status: "not_integrated"` / `null` (never fabricated) |
| **Webcam, Array Mic & Speakers** | Presence detection & multilingual voice I/O | Host USB / 3.5mm | Managed directly by the host OS & Chromium browser audio/video stack |

### Serial NDJSON Telemetry Contract (`115200 8N1`)

Each vital packet emitted by the ESP32 over USB serial must be one newline-terminated JSON object (`\n`):

```json
{
  "protocol_version": "1.0",
  "message_type": "vital_reading",
  "device_id": "AAROGYAPOD-ESP32-001",
  "source": "esp32",
  "is_simulated": false,
  "measured_at": "2026-12-05T10:30:00Z",
  "heart_rate": { "value": 76, "unit": "bpm", "status": "valid" },
  "spo2": { "value": 98, "unit": "%", "status": "valid" },
  "temperature": { "value": 36.8, "unit": "°C", "status": "valid" },
  "blood_pressure": { "systolic": null, "diastolic": null, "unit": "mmHg", "status": "not_available" },
  "signal_quality": "good"
}
```

Emergency button presses emit an immediate out-of-band frame:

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

To switch from software simulation once firmware and `ESP32SerialProvider` serial parsing are completed, set these environment variables in `backend/.env`:

```ini
SENSOR_PROVIDER=esp32
SENSOR_DEVICE_ID=AAROGYAPOD-ESP32-001
ESP32_SERIAL_PORT=COM3      # Windows (or /dev/ttyUSB0 on Linux / Raspberry Pi)
ESP32_BAUD_RATE=115200
```

See [docs/HARDWARE_INTEGRATION_GUIDE.md](docs/HARDWARE_INTEGRATION_GUIDE.md) and [docs/HARDWARE_INTEGRATION.md](docs/HARDWARE_INTEGRATION.md) for full validation bounds and error-handling specifications.

---

## 4. Optional Cloud Services Configuration (`backend/.env` Only)

AarogyaPod runs out-of-the-box offline with **zero** cloud keys. To enable Staff Sign-In, Cloud Sync, Gemini symptom extraction, or Neural Cloud Speech (recommended for Google Chrome Kannada TTS & cloud STT fallback):

- **Supabase Cloud & Staff Auth:** Populate `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `FACILITY_ID`, and `KIOSK_DEVICE_KEY` in `backend/.env`, and run SQL migrations in order (`supabase/migrations/001_initial_schema.sql` through `004_screening_reports.sql`).
- **Gemini AI Symptom Understanding:** Set `GEMINI_API_KEY` and `GEMINI_MODEL` in `backend/.env` (used only for unstructured symptom text extraction; never overrides deterministic emergency rules).
- **Cloud Speech (`kn-IN` / `hi-IN` / `en-IN`):** Set `AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION` (recommended primary, supports `audio/wav; codecs=audio/pcm; samplerate=16000` and neural TTS `kn-IN-SapnaNeural` / `hi-IN-SwaraNeural` / `en-IN-NeerjaNeural`) and/or `GOOGLE_CLOUD_SPEECH_API_KEY` (`PREFERRED_SPEECH_PROVIDER=auto`).

---

## 5. Repository Structure

```text
IDT/
├── frontend/                   # React 19 + TypeScript + Vite + Tailwind CSS kiosk UI
│   ├── src/components/         # Robot avatar (AarogyaRobot), voice controls, vitals, reports
│   ├── src/screens/            # VoiceKiosk, Registration, Vitals, Symptoms, Reports, Admin/Doctor
│   ├── src/services/           # API client, camera presence, multi-provider voice & conversation engine
│   └── src/i18n/               # Complete English, Kannada, and Hindi translations
├── backend/                    # Python 3.11+ FastAPI + SQLAlchemy + SQLite WAL backend
│   ├── app/api/routes/         # patients, vitals, devices, emergency, symptoms, reports, care_guidance, voice, admin, auth, sync
│   ├── app/hardware/           # SensorProvider abstraction (SimulatedSensorProvider & ESP32 placeholder)
│   ├── app/services/           # Deterministic safety rules, Gemini, Azure/Google voice, outbox sync, audit logs
│   └── tests/                  # Pytest suite covering M4 security remediation through M9.1
├── supabase/migrations/        # PostgreSQL schemas & Row Level Security policies (001–004)
├── hardware/                   # Placeholder directory reserved for ESP32 firmware sources
├── docs/                       # Detailed architecture, API, DB, hardware, voice, privacy & testing guides
├── .env.example                # Root environment template
├── PROJECT_ARCHITECTURE.md     # End-to-end architecture and milestone summary
└── README.md                   # This file
```

---

## 6. Documentation Index

- [PROJECT_ARCHITECTURE.md](PROJECT_ARCHITECTURE.md)
- [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md)
- [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)
- [docs/OFFLINE_ARCHITECTURE.md](docs/OFFLINE_ARCHITECTURE.md)
- [docs/HARDWARE_INTEGRATION_GUIDE.md](docs/HARDWARE_INTEGRATION_GUIDE.md)
- [docs/HARDWARE_INTEGRATION.md](docs/HARDWARE_INTEGRATION.md)
- [docs/SYMPTOM_ASSESSMENT_GUIDE.md](docs/SYMPTOM_ASSESSMENT_GUIDE.md)
- [docs/VOICE_ASSISTANT_GUIDE.md](docs/VOICE_ASSISTANT_GUIDE.md)
- [docs/VOICE_PROVIDER_COMPARISON_AND_OFFLINE_STRATEGY.md](docs/VOICE_PROVIDER_COMPARISON_AND_OFFLINE_STRATEGY.md)
- [docs/SCREENING_REPORT_GUIDE.md](docs/SCREENING_REPORT_GUIDE.md)
- [docs/KIOSK_UX_AND_VOICE_ARCHITECTURE.md](docs/KIOSK_UX_AND_VOICE_ARCHITECTURE.md)
- [docs/CAMERA_PRESENCE_PRIVACY.md](docs/CAMERA_PRESENCE_PRIVACY.md)
- [docs/HARDWARE_BROWSER_VERIFICATION_CHECKLIST.md](docs/HARDWARE_BROWSER_VERIFICATION_CHECKLIST.md)
- [docs/TESTING.md](docs/TESTING.md)
