# AarogyaPod — Testing Strategy & Verification Log

> **Status:** Milestone 9.1 verified (`pytest` 47/47, `tsc` 0 errors, `vitest` 27/27 across 8 files, `vite build` passing; plus real Edge `158.0` & Chrome `158.0` hardware/device probes).

## How to Run Tests

### Backend (`pytest` with isolated temporary SQLite DB)
```powershell
cd d:\IDT\backend
.\.venv\Scripts\pytest.exe -v
```

### Frontend (`tsc`, `vitest`, `vite build`)
```powershell
cd d:\IDT\frontend
npm run typecheck
npm test
npm run build
```

## Milestone 4 Security Remediation Verification Log

- **Backend `pytest -v`:** **24/24 passed** (`2.96s`) across `test_patients_api.py` (12), `test_milestone4_cloud_sync_auth.py` (5), and `test_security_remediation.py` (7):
  - **H-2 Facility isolation:** Facility A denied (`403`) on Facility B and unassigned (`facility_id=None`) records; non-admin without facility denied (`403`); global admin permitted.
  - **H-1 Kiosk device auth:** Missing/invalid/revoked kiosk device credentials rejected fail-closed (`401`/`403`) on `KIOSK_DEVICE_AUTH_REQUIRED=true` routes and cloud sync.
  - **H-3 Server-side token revocation:** Logout stores `SHA-256(token)` in `revoked_tokens`; subsequent `/api/auth/me` and `/api/admin/overview` return `401`.
  - **H-4 & M-1 Role & RLS alignment:** Doctors restricted to assigned consultations in their facility (`403` otherwise); non-admins receive `[]` audit logs in overview and `403` on `/api/admin/audit-logs`; `002_row_level_security.sql` requires consultation `facility_id` match and removes `audit_logs_authenticated_insert`.
  - **M-2 Sync reliability:** Concurrent `ThreadPoolExecutor` sync uploads each row once via atomic conditional SQL `UPDATE`; stale `syncing` rows recover; empty cloud upsert confirmations fail closed without marking `synced`; `sync_outbox.payload_json` stores non-PII metadata only.
  - **M-3 JWT validation:** Wrong `aud` or wrong `iss` rejected (`401`).
- **Frontend `npm run typecheck`, `npm test`, `npm run build`:** Passed (`tsc` 0 errors, `vitest` **10/10** passed, `vite build` clean).
- **Live PostgreSQL / Supabase RLS Execution:** Remains **unverified** against a live PostgreSQL server because no Supabase project credentials (`backend/.env`) are configured and Docker Desktop daemon is not running on this host. Run `psql "$env:DATABASE_URL" -f ...` on `001`–`003` once a PostgreSQL/Supabase instance is supplied.

## Milestone 5 Sensor Simulation & Vitals Verification Log

- **Backend `pytest -v`:** **30/30 passed** (`6.20s`), including 6 new tests in `backend/tests/test_milestone5_vitals_and_simulation.py`:
  - `SimulatedSensorProvider` scenarios (`normal`, `poor_signal`, `sensor_unavailable`, `disconnected`), ensuring BP remains `null` / `not_available`.
  - `ESP32SerialProvider` clean `NotImplementedError` placeholder behavior (no hardware claimed tested).
  - Vital reading Pydantic validation (`422` on out-of-range metrics or fabricated simulated BP), duplicate `measurement_id` rejection (`409`), unknown patient `404`, and SQLite persistence without patient login.
  - `POST /api/device/simulation/start`, duplicate-start single background loop verification, `GET /api/device/status`, and `POST /api/device/simulation/stop`.
  - `/ws/vitals` streaming isolation per subscribed `patient_id` and `1008` policy close on invalid/missing patient.
  - `POST /api/emergency` recording with explicit non-dispatch notice + staff-authenticated `GET /api/emergency/{patient_id}` and `POST /api/emergency/{event_id}/acknowledge` enforcing facility isolation (`403` cross-facility).
- **Frontend `tsc`, `vitest`, `vite build`:** Passed (`tsc` 0 errors, `vitest` **12/12** passed across 4 test files including `milestone5.test.tsx`, `vite build` passing).
- **Physical ESP32 Hardware Testing:** Intentionally **not** performed or claimed in Milestone 5 (hardware integration deferred to ESP32 hardware bench-testing using `docs/HARDWARE_INTEGRATION_GUIDE.md`).

## Milestone 6 Symptom Assessment & Preliminary Screening Verification Log

- **Backend `pytest -v`:** **36/36 passed** (`8.88s`), including 6 new tests in `backend/tests/test_milestone6_symptoms.py`:
  - `GET /api/symptoms/status` returns local engine readiness & rule governance (`NOT_CLINICALLY_VALIDATED`, `clinician_approved=false`) without exposing API keys.
  - Validation rejects missing categories, invalid categories, invalid severity/progression (`422`), and unknown patients (`404`).
  - SQLite `symptom_assessments` persistence, idempotency on duplicate `submission_key`, `409` cross-patient key collision, and offline mode (`offline_completed=true`, `ai_status="offline_skipped"`).
  - Deterministic emergency rule (`difficulty_breathing`) never downgraded by Gemini; missing vitals report `"Vital measurements are not available."`; simulated vitals (`is_simulated=true`) marked demonstration-only and excluded from risk (`used_for_clinical_risk=false`).
  - Gemini HTTP fallbacks verified via mocked `httpx.Client` (missing API key, timeout, network unavailable, invalid JSON, banned clinical/prescriptive output, PII-free request payload).
  - Unauthenticated calls denied (`401`) on `GET /api/symptoms/{patient_id}`, `GET /api/symptoms/assessment/{assessment_id}`, `GET /api/symptoms/facility/assessments`, and `POST /api/symptoms/assessment/{assessment_id}/review`; cross-facility access denied (`403`) and unassigned doctors denied (`403`).
- **Frontend `tsc`, `vitest`, `vite build`:** Passed (`tsc` 0 errors, `vitest` **14/14** passed across 5 test files including `milestone6.test.tsx`, `vite build` passing).
- **Clinical Validation Status:** Rules (`0.1.0-demo`) remain marked **`NOT_CLINICALLY_VALIDATED`** pending formal clinician approval prior to deployment.

## Milestone 7 Multilingual Voice Assistant Verification Log

- **Frontend `tsc`, `vitest`, `vite build`:** Passed (`tsc` 0 errors, `vitest` **17/17** passed across 6 test files including 3 tests in `src/test/milestone7.test.tsx`, `vite build` clean).
- **Mocked Web Speech API Coverage:** Capability detection (`en-IN`, `kn-IN`, `hi-IN` exact voice matching without cross-language substitution), explicit privacy consent gate & refusal handling, instruction TTS & spoken read-back, unconfirmed answer protection, inline transcript editing + confirmation into M6, ambiguous speech blocking, permission denial (`not-allowed`), missing microphone / empty results, offline STT fallback notice (`OFFLINE_STT_UNAVAILABLE`), and M1–M6 regressions.
- **Physical Audio Limitation:** Real physical microphone capture and hardware acoustic playback were **not** tested in automated jsdom suites and require manual bench testing on a laptop/kiosk with OS voices installed.

## Milestone 8 Screening Report & Patient Health Record Verification Log

- **Backend `pytest -v`:** **44/44 passed** (`9.53s`), including 8 tests in `backend/tests/test_milestone8_reports.py`:
  - `POST /api/reports/generate`: rejects incomplete screenings before symptom assessment (`422`), rejects unknown patients (`404`), creates idempotent `AP-RPT-...` snapshots without exposing `mobile_number`, and rejects cross-patient `submission_key` reuse (`409`).
  - Measurement classification honesty: verifies `UNAVAILABLE` (missing vitals/BP), `SIMULATED`, `REAL`, and `INVALID` (`sensor_disconnected`, `invalid_reading`) without fabrication, and isolates session vitals between subsequent screenings.
  - Clinical governance & review: preserves M6 `preliminary_classification` (including `emergency_attention`) + `NOT_CLINICALLY_VALIDATED` disclaimer, displays `"Not yet reviewed by a healthcare professional."` until staff review, and saves staff review/follow-up advice via `POST /api/reports/{report_id}/review`.
  - Auth, RBAC, URL-token removal, expiry, & enumeration protection: verifies `?session_token=` URL query tokens are rejected (`401`) everywhere, kiosk access requires `X-Kiosk-Session-Token` header (`200` on valid matching session, `401` on missing/forged/expired/cross-patient tokens, `401` on `/health-record`), unauthenticated and unauthorized `/by-code/{report_code}` requests return uniform `401`/`404` responses preventing code enumeration, cross-facility/unassigned doctor access is denied (`403` ID / `404` code), and application logs omit session tokens, names, and mobile numbers.
  - Offline SQLite & sync: verifies offline persistence, ordered patient-before-report outbox upload with transient retry, duplicate prevention, and cloud review conflict preservation (`REMOTE_NEWER_PRESERVED`).
- **Frontend `tsc`, `vitest`, `vite build`:** Passed (`tsc` 0 errors, `vitest` **21/21** passed across 7 files including 4 tests in `src/test/milestone8.test.tsx`, `vite build` clean).
- **Live FastAPI & SQLite Verification:** Verified live against hardened Uvicorn on `127.0.0.1:8000` (`AP-RPT-191091C4`: `?session_token=` rejected `401`, unauthenticated `/by-code` real vs nonexistent returned identical `401`, `X-Kiosk-Session-Token` header returned `200`, zero `mobile_number` or token leakage in HTML downloads). Live PostgreSQL execution of `004_screening_reports.sql` remains pending a configured Supabase instance.

## Milestone 9 Voice-First Kiosk, Robot Assistant & Camera Presence Verification Log

- **Backend `pytest -v`:** **46/46 passed** (`17.08s`), including 2 new suites in `backend/tests/test_milestone9_kiosk.py`:
  - `GET /api/voice/status` & `POST /api/voice/transcribe`: confirms honest offline capability reporting (`local_offline_stt_available=false`, `local_offline_tts_available=false`), skips offline transcription cleanly (`offline_skipped`), transcribes `kn-IN` / `hi-IN` / `en-IN` via mocked `VoiceTranscriptionGateway` when online without persisting audio or logging transcripts/PII, and rejects invalid MIME types (`422`).
  - `DoctorCareGuidance` RBAC & safety (`POST /api/care-guidance`, `GET /api/care-guidance/report/{id}`, `GET /api/care-guidance/patient/{id}`): denies unauthenticated callers (`401`), healthcare workers (`403`), and unassigned doctors (`403`); enforces allergy & contraindication reviews before medication attachment (`422`); enforces M8 header-only session token scoping (`401` on missing/`?session_token=`/longitudinal URLs).
- **Frontend `tsc`, `vitest`, `vite build`:** Passed (`tsc` 0 errors, `vitest` **26/26** passed across 8 files including 5 tests in `src/test/milestone9.test.tsx`, `vite build` built cleanly in `7.15s`).
- **Live FastAPI M9 Verification:** Verified against Uvicorn (`http://127.0.0.1:8000`): `GET /api/voice/status` offline honesty, offline `POST /api/voice/transcribe` skip, report `AP-RPT-14ADE776` generation, and `/api/care-guidance/report/{id}` `401`/`200` scoping.
- **Host OS Voice & Chrome DevTools Check:** Windows host `AllVoices` confirmed only `en-US` local OS voices (`David`, `Zira`, `Mark`) with zero local `kn-IN`/`hi-IN` voices preinstalled.

## Milestone 9.1 Voice Provider Integration & Real Device Verification Log

- **Backend `pytest -v`:** **47/47 passed** (`16.98s`), adding `test_m91_multi_provider_speech_gateways_and_synthesize_route` covering `HttpAzureSpeechGateway`, `HttpGoogleCloudSpeechGateway`, `CoordinatedVoiceGateway` provider priority, secret non-leakage on `GET /api/voice/status`, and `POST /api/voice/synthesize` (`audio/mpeg` + `503` offline/unconfigured + `422` validation).
- **Frontend `tsc`, `vitest`, `vite build`:** Passed (`tsc` 0 errors, `vitest` **27/27** across 8 files including 6 tests in `src/test/milestone9.test.tsx` with `CoordinatedSpeechSynthesisProvider` backend `/api/voice/synthesize` fallback + `AUTOPLAY_BLOCKED` detection, `vite build` clean in `6.50s`).
- **Real Isolated Browser & Peripheral Hardware Probes (Windows Host, 2026-12-07):**
  - **Microsoft Edge (`158.0.4370.61`):** Real `USB2.0 HD UVC WebCam` (`640x480` & `320x240`, `readyState=4`, `meanLuma=144.95`, `frameDelta=3.06`), `Microphone Array (Realtek(R) Audio)` (`micMaxRms=0.01262`), `kn-IN` TTS (`Microsoft ಸಪ್ನಾ Online`, `SPOKE_OK`, `startMs=2649ms`, `totalMs=4599ms`), `hi-IN` TTS (`Microsoft स्वरा Online`, `SPOKE_OK`, `startMs=180ms`, `totalMs=2088ms`), `en-IN` TTS (`Microsoft Neerja Online`, `SPOKE_OK`, `startMs=214ms`, `totalMs=2147ms`), interruption recovery (`INTERRUPTED_AND_RECOVERED_OK`), Web Speech STT open (`LISTENING_OPEN` for `kn-IN`/`hi-IN`/`en-IN`). Watchdog scaled to `4500ms` for cloud voices after observing `2649ms` Sapna startup latency.
  - **Google Chrome (`158.0.8127.108`):** `kn-IN` TTS `NO_VOICE` (`0` Kannada voices; solved architecturally via backend `/api/voice/synthesize` once Azure/Google Cloud credentials are configured), `hi-IN` TTS (`Google हिन्दी`, `SPOKE_OK`, `startMs=371ms`, `totalMs=1398ms`), `en-IN` fallback (`Microsoft David`, `42ms`), pre-gesture autoplay block detection (`BLOCKED:not-allowed`) + trusted click recovery, interruption recovery (`INTERRUPTED_AND_RECOVERED_OK`), STT `LISTENING_OPEN`.
  - **Remaining Unverified / Blocked Boundaries:** Live cloud STT/TTS calls to Azure/Google endpoints (no API keys present in `backend/.env`), live human spoken Kannada/Hindi word-accuracy STT check into the physical mic, and uninstalled offline Vosk/Whisper/Piper models (`local_offline_stt_available=false`, `local_offline_tts_available=false`). Details in [HARDWARE_BROWSER_VERIFICATION_CHECKLIST.md](./HARDWARE_BROWSER_VERIFICATION_CHECKLIST.md) and [VOICE_PROVIDER_COMPARISON_AND_OFFLINE_STRATEGY.md](./VOICE_PROVIDER_COMPARISON_AND_OFFLINE_STRATEGY.md).

## Milestone 9.2 Real Multilingual Conversation Acceptance Log (In Progress — Blocked on Cloud Keys & Live Human Mic Run)

- **Code & Protocol Hardening Verified (`pytest` 47/47 `18.79s`; `tsc` 0 errors; `vitest` 27/27 `31.94s`; `vite build` `6.89s`):**
  - Audited `HttpAzureSpeechGateway` & `HttpGoogleCloudSpeechGateway` in `backend/app/services/voice_service.py`: added 16 kHz mono PCM WAV capture (`encodeWav16kMono` in `speechRecognitionService.ts`) matching Azure Short Audio REST `Content-Type: audio/wav; codecs=audio/pcm; samplerate=16000`, added `sampleRateHertz` (`16000` PCM WAV / `48000` Opus) to Google Cloud STT requests, and added multi-provider failover across configured providers inside `CoordinatedVoiceGateway` (`test_m91_multi_provider_speech_gateways_and_synthesize_route` passing).
- **Live Cloud Credential Check (Task 1):** **BLOCKED** — No `.env` or environment variables exist for `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`, `GOOGLE_CLOUD_SPEECH_API_KEY`, or `GEMINI_API_KEY` (`GET /api/voice/status` returns `online_stt_available=false`, `online_tts_available=false`; `POST /api/voice/synthesize` returns `503`).
- **Live Edge `158.0.4370.61` Full-Sentence Robot TTS Telemetry (Task 3):**
  - `kn-IN` (`Microsoft ಸಪ್ನಾ Online`): `SPOKE_OK`, `startLatencyMs=3022ms`, `totalDurationMs=10068ms`, `fallbackOccurred=false` (Chrome `158.0` returned `NO_VOICE` cleanly).
  - `hi-IN` (`Microsoft स्वरा Online`): `SPOKE_OK`, `startLatencyMs=323ms`, `totalDurationMs=7760ms`, `fallbackOccurred=false`.
  - `en-IN` (`Microsoft Neerja Online`): `SPOKE_OK`, `startLatencyMs=238ms`, `totalDurationMs=7259ms`, `fallbackOccurred=false`.
- **Live Offline Test (`Network.emulateNetworkConditions`, Task 5):** **PASS** — Offline UI (`navigator.onLine=false`) showed offline notice, disabled `Tap to Speak` cleanly without claiming fake offline STT, and completed manual touch symptom intake (`Fever` -> `1–2 days` -> `Moderate` -> `ASKING_QUESTION`) locally.
- **Live Spoken Microphone STT (Task 2) & Full 3-Language Human Conversations (Task 4):** **BLOCKED** — Requires a live human speaker into `Microphone Array (Realtek(R) Audio)` plus human room confirmation of speaker audibility (and `.env` cloud keys if Chrome Kannada TTS or backend STT fallback is used). M9.2 remains **NOT ACCEPTED** until those live human sessions pass.
