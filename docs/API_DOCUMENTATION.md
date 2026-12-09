# AarogyaPod — API Documentation

> **Status:** Milestones 3–9 endpoints implemented and served by FastAPI (`http://127.0.0.1:8000`).

## Patient Kiosk Endpoints (No Login Required)

| Endpoint | Method | Auth | Description |
| :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | Public | Backend, SQLite, and Supabase cloud connectivity status (no secrets) |
| `/api/patients` | `POST` | Public Kiosk | Validate demographics + explicit consent, save to SQLite, enqueue `sync_outbox` |
| `/api/patients/{patient_id}` | `GET` | Public Kiosk | Retrieve patient by UUID |
| `/api/patients/by-code/{patient_code}` | `GET` | Public Kiosk | Retrieve patient by `AP-XXXX-XXXX` code |
| `/api/patients/search?query=` | `GET` | Public Kiosk | Search by UUID, patient code, or 10-digit mobile number |
| `/api/sync/status` | `GET` | Public/Admin | Backend, local SQLite, cloud status, and outbox queue counts (no PII) |
| `/api/device/status` | `GET` | Public Kiosk | Active sensor provider (`simulated`/`esp32`), connection status, sensor availability, and simulation state |
| `/api/device/simulation/start` | `POST` | Public Kiosk | Validate patient exists and start single background simulation loop (`patient_id`, optional `interval_seconds`, `scenario`) |
| `/api/device/simulation/stop` | `POST` | Public Kiosk | Pause/stop background vital simulation loop |
| `/api/vitals/{patient_id}` | `GET` | Public Kiosk | List persisted vital readings for a patient (`?limit=1..100`) |
| `/api/vitals` | `POST` | Public Kiosk | Validate (`VitalCreateRequest`) & store a vital reading (`409` duplicate `measurement_id`, `422` invalid range or fabricated BP) |
| `/api/emergency` | `POST` | Public Kiosk | Record a simulated/hardware emergency event in local SQLite (`emergency_events`) with non-dispatch notice |
| `/ws/vitals?patient_id=` | `WebSocket` | Public Kiosk | Stream live `VitalReadingPacket` JSON strictly for subscribed valid `patient_id` (`1008` on invalid/missing patient) |
| `/api/symptoms/status` | `GET` | Public Kiosk | Local symptom rules status and non-secret Gemini configuration boolean/model |
| `/api/symptoms/assess` | `POST` | Public Kiosk | Submit structured symptom answers (`SymptomAssessRequest`), run optional Gemini extraction + deterministic rules, save to SQLite |
| `/api/reports/generate` | `POST` | Public Kiosk | Idempotently assemble & save a session screening report (requires completed M6 symptom assessment; returns `session_access_token`) |
| `/api/reports/{report_id}` | `GET` | Staff JWT or Session HMAC | Retrieve a single report (staff facility/doctor check OR `X-Kiosk-Session-Token` bound to that report; `401` otherwise) |
| `/api/reports/by-code/{report_code}` | `GET` | Staff JWT or Session HMAC | Retrieve a single report by `AP-RPT-...` code (same dual authorization) |
| `/api/reports/{report_id}/download` | `GET` | Staff JWT or Session HMAC | Export sanitized JSON or A4 printable HTML (`?format=json\|html`; requires `Authorization: Bearer` or `X-Kiosk-Session-Token` header; query tokens prohibited) |
| `/api/voice/status` | `GET` | Public Kiosk | Honest capability status reporting local offline STT/TTS (`false`), configured online STT/TTS providers (`azure_ai_speech`, `google_cloud_speech`, `backend_gemini_stt`), and active defaults (zero secrets exposed) |
| `/api/voice/transcribe` | `POST` | Public Kiosk | Stateless online audio-to-text transcription fallback (`kn-IN`/`hi-IN`/`en-IN`) via Azure Speech -> Google Cloud STT -> Gemini priority; skips cleanly offline (`offline_skipped`) |
| `/api/voice/synthesize` | `POST` | Public Kiosk | Stateless online neural TTS (`audio/mpeg` + `X-Voice-Provider` / `X-Voice-Name` via Azure Speech or Google Cloud TTS) for browsers missing Kannada/Hindi voices; returns `503` offline or unconfigured |
| `/api/care-guidance/report/{report_id}` | `GET` | Staff JWT or Session HMAC | Read-only endpoint returning doctor-approved Care Guidance attached to a report |

## Staff-Authenticated Endpoints (`Authorization: Bearer <Supabase JWT>`)

| Endpoint | Method | Allowed Roles | Description |
| :--- | :--- | :--- | :--- |
| `/api/auth/login` | `POST` | Staff Sign-In | Exchange email/password with Supabase Auth; verify `staff_profiles` role & facility |
| `/api/auth/me` | `GET` | `admin`, `healthcare_worker`, `doctor` | Return authenticated staff profile (`401` on invalid/expired token) |
| `/api/auth/logout` | `POST` | `admin`, `healthcare_worker`, `doctor` | Write PII-free logout audit entry |
| `/api/sync/upload` | `POST` | `admin`, `healthcare_worker` | Idempotently sync pending/failed SQLite outbox rows to Supabase (`403` for `doctor`) |
| `/api/admin/overview` | `GET` | `admin`, `healthcare_worker`, `doctor` | Facility-scoped patient count, sync snapshot, and recent PII-free audit logs |
| `/api/admin/patients/{patient_id}` | `GET` | `admin`, `healthcare_worker`, `doctor` | Facility-isolated patient lookup (`403` on cross-facility access) |
| `/api/emergency/{patient_id}` | `GET` | `admin`, `healthcare_worker`, `doctor` | List patient emergency events (facility-isolated; doctors restricted to assigned consultations) |
| `/api/emergency/{event_id}/acknowledge` | `POST` | `admin`, `healthcare_worker`, `doctor` | Acknowledge recorded emergency event (`403` on cross-facility access) |
| `/api/symptoms/facility/assessments` | `GET` | `admin`, `healthcare_worker`, `doctor` | List facility-scoped symptom assessments (assigned consultations only for doctors) |
| `/api/symptoms/{patient_id}` | `GET` | `admin`, `healthcare_worker`, `doctor` | Retrieve patient's historical symptom assessments (`401` unauthenticated, `403` cross-facility) |
| `/api/symptoms/assessment/{assessment_id}` | `GET` | `admin`, `healthcare_worker`, `doctor` | Retrieve a single symptom assessment (`401` unauthenticated, `403` cross-facility) |
| `/api/symptoms/assessment/{assessment_id}/review` | `POST` | `admin`, `healthcare_worker`, `doctor` | Record staff review status (`pending_review`/`reviewed`/`referred`/`follow_up_required`) and note |
| `/api/reports/facility/list` | `GET` | `admin`, `healthcare_worker`, `doctor` | List screening reports scoped strictly to signed-in staff facility (assigned patients only for doctors) |
| `/api/reports/{report_id}/review` | `POST` | `admin`, `healthcare_worker`, `doctor` | Record staff report review (`review_status`, `review_note`, `follow_up_recommendation`) and re-enqueue sync |
| `/api/patients/{patient_id}/reports` | `GET` | `admin`, `healthcare_worker`, `doctor` | List a patient's historical screening reports (never unlocked by session tokens) |
| `/api/patients/{patient_id}/health-record` | `GET` | `admin`, `healthcare_worker`, `doctor` | Chronological Patient Health Record combining demographics, reports, vitals, and symptom assessments |
| `/api/care-guidance` | `POST` | `doctor` (assigned only) | Create doctor-approved Care Guidance / prescription record (enforces allergy & contraindication review checks when attaching medicines) |
| `/api/care-guidance/patient/{patient_id}` | `GET` | `admin`, `healthcare_worker`, `doctor` | Staff-only longitudinal doctor care guidance history (never unlocked by session tokens) |

## Planned Endpoints (Milestone 10)

Remote video consultation room orchestration and admin telemetry analytics.
