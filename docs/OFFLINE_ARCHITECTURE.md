# AarogyaPod — Offline-First & Synchronization Architecture

> **Status:** SQLite outbox, legacy backfill, idempotent sync, conflict resolution, and retry tracking implemented in Milestone 4.

## 1. Core Principle: Patient Walk-Up Never Fails Offline

- Patient registration, consent capture, and returning-patient lookup persist directly to local SQLite (`d:\IDT\backend\data\aarogyapod_local.db`) without requiring internet connectivity or Supabase availability.
- Inside the same database transaction as `POST /api/patients`, `PatientService` writes a `'pending'` entry to `sync_outbox`.
- On startup, `init_db()` safely upgrades pre-existing Milestone 3 SQLite databases (adding `facility_id` if absent and backfilling any unqueued patients into `sync_outbox`) without dropping or overwriting data.

## 2. Outbox Schema & Status Lifecycle

Each `sync_outbox` row tracks:
- `id` (UUID PK), `record_uuid` (unique entity UUID), `entity_type`, `operation`, `facility_id`, `payload_json`
- `status`: `'pending'` -> `'syncing'` -> `'synced'` (or `'failed'` with `retry_count` incremented up to `SYNC_MAX_RETRIES`)
- `last_sync_attempt` (UTC) and `last_sync_error_code` (sanitized error identifier, no PII)
- Station metadata (`sync_metadata.last_successful_sync_at`)

## 3. Synchronization & Conflict Resolution Rules

1. **Connectivity Check:** `run_sync_outbox()` probes Supabase health; if unconfigured or unreachable, it returns cleanly without touching `'pending'` rows.
2. **Idempotent Upsert:** Uses UUIDv4 `id` (`on_conflict="id"`) so repeated uploads never create duplicate cloud records.
3. **Conflict Resolution (Protect Newer Cloud Records):** Before upserting, the sync worker queries the remote patient's `updated_at` timestamp. If `remote.updated_at > local.updated_at`, the worker **preserves the newer cloud record**, marks the outbox item `'synced'` with `last_sync_error_code = 'REMOTE_NEWER_PRESERVED'`, and records a PII-free audit event.
4. **Local Record Preservation:** Successful sync marks `patients.sync_status = 'synced'` and **never** deletes local SQLite records.
5. **Offline Vital Monitoring (Milestone 5):** Live sensor simulation, `vital_readings` persistence, WebSocket streaming (`/ws/vitals`), REST polling fallback, and `emergency_events` recording operate 100% locally in FastAPI + SQLite without requiring internet connectivity.
6. **Offline Symptom Assessment (Milestone 6):** Guided trilingual symptom screening skips external Gemini calls when offline (`ai_status="offline_skipped"`), evaluates deterministic rules locally (`NOT_CLINICALLY_VALIDATED`), and persists assessments in SQLite (`symptom_assessments`) with duplicate-submission idempotency.
7. **Offline Screening Reports & Ordered Outbox Sync (Milestone 8):** Reports persist immediately in SQLite `screening_reports`, download offline as self-contained A4 HTML / JSON Blobs, and enqueue `entity_type="screening_report"` items in `sync_outbox`. `run_sync_outbox()` uploads `'patient'` items before `'screening_report'` items and never overwrites a cloud report whose remote `updated_at` is newer or whose remote `review_status` already transitioned off `'pending_review'`.
8. **Security Limitations (Milestones 4–8):** Local SQLite fields are not encrypted at rest with Fernet yet. Backup and recovery should copy `backend/data/aarogyapod_local.db` (and `-wal`/`-shm` when quiescent) to encrypted offline media.
