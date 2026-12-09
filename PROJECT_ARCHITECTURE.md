# AarogyaPod — System Architecture & Milestone Plan

## 1. Architectural Overview

AarogyaPod follows an **edge-first, offline-capable, modular service architecture** designed to run locally on a Windows development laptop and port cleanly to a Raspberry Pi / Linux edge kiosk.

```text
PATIENT / HEALTH WORKER
        │
        ▼
REACT + TYPESCRIPT + TAILWIND KIOSK FRONTEND (Vite)
  ├── Welcome & Language Selection (Kannada / English / Hindi)
  ├── Patient Registration & Consent
  ├── Patient Dashboard & Local/Cloud History
  ├── Voice & Text Symptom Collection
  ├── Live Vital Monitoring (WebSocket + REST)
  ├── AI-Assisted Preliminary Assessment & Risk Indicators
  ├── Digital Health Report Viewer & Download
  ├── Remote Doctor Consultation (Online-Only)
  └── Admin & Device Diagnostics Dashboard
        │  REST (HTTPS/HTTP) + WebSocket (/ws/vitals)
        ▼
PYTHON 3.11+ FASTAPI BACKEND
  ├── API Routers (patients, symptoms, vitals, screening, reports, emergency, voice, device, sync, health)
  ├── Connectivity Monitor (automatic online/offline state machine)
  ├── Hardware Abstraction Layer (ESP32 USB Serial <-> Simulation Provider)
  ├── Multilingual Voice Engine (Vosk STT / Piper TTS + Browser/Fallback controls)
  ├── Symptom Engine (Gemini API Online <-> Deterministic Local Engine Offline)
  ├── Safety & Risk Engine (Clinically reviewed deterministic red-flag rules; never LLM-decided emergencies)
  ├── Security & Encryption (JWT auth, role checks, Fernet field encryption, audit logs)
  └── Offline Sync Worker (SQLite outbox queue -> Supabase PostgreSQL idempotent upsert)
        │                                   │
        ▼                                   ▼
LOCAL EDGE SERVICES                 ONLINE CLOUD SERVICES
  ├── SQLite (encrypted PII)          ├── Google Gemini API (Symptom extraction & summary)
  ├── Local symptom dictionary        ├── Supabase PostgreSQL + RLS
  ├── Local Vosk / Piper models       └── Remote Doctor Consultation workflow
  └── ESP32 USB Serial Bridge
```

## 2. Development Milestones

| Milestone | Scope | Status |
| :--- | :--- | :--- |
| **Milestone 1** | Project foundation, architecture docs, design system, trilingual UI shell, Welcome & Language screens | Completed |
| **Milestone 2** | Patient registration, consent capture, new/returning lookup, patient dashboard & kiosk navigation state | Completed |
| **Milestone 3** | FastAPI backend core, Pydantic schemas, SQLite/SQLAlchemy setup, health & patient API integration | Completed |
| **Milestone 4** | Supabase PostgreSQL schema migration, Row Level Security (RLS), auth & backend cloud service | Completed |
| **Milestone 5** | Software sensor simulation, SensorProvider abstraction (`SimulatedSensorProvider` + `ESP32SerialProvider` placeholder), live WebSocket/REST vitals & emergency recording | Completed |
| **Milestone 6** | Guided trilingual symptom assessment, deterministic safety rules (`NOT_CLINICALLY_VALIDATED` demo scaffold), optional backend Gemini extraction, staff review | Completed |
| **Milestone 7** | Optional trilingual voice assistant (`en-IN`, `kn-IN`, `hi-IN`) with Web Speech provider abstraction, privacy consent gate, spoken read-back, confirmation & manual fallback | Completed |
| **Milestone 8** | Structured digital screening reports (`screening_reports` + `004_screening_reports.sql` RLS), measurement honesty badges, Staff Patient Health Record & review flow, A4 print/export, conflict-safe sync | Completed |
| **Milestone 9** | Intelligent voice-first kiosk UX, persistent animated robot (`AarogyaRobot`), local privacy-first camera presence detection, fixed Kannada/Hindi/English voice/TTS/autoplay pipeline, conversational intake, read-only Doctor Care Guidance (`doctor_care_guidances`), & protected Staff Kiosk Setup | Completed |
| **Milestone 10** | Admin dashboard metrics, end-to-end integration, unit/integration tests, full documentation audit | Pending |

## 3. Clinical & Privacy Guardrails

1. **No Autonomous Diagnosis or Prescriptions:** Output is strictly preliminary screening observations and suggested care pathways.
2. **Deterministic Emergency Rules:** Urgent red flags (e.g., severe SpO2 drop, hypertensive crisis thresholds, chest pain + diaphoresis keywords, physical emergency button press) are evaluated by explicit deterministic rules—never delegated solely to an LLM.
3. **Simulation Transparency:** Simulated sensor readings are always tagged `"source": "simulation"` in payloads and visibly badged in the UI; they are never represented as clinical measurements.
4. **Audio & PII Privacy:** Microphone capture is explicit and user-triggered. Patient audio or PII is never silently transmitted to external cloud APIs.
5. **Credential Isolation:** `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY` reside strictly in backend environment variables and are never bundled into the Vite frontend.
