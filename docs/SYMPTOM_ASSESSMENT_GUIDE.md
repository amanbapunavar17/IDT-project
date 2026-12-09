# AarogyaPod — Symptom Assessment & Preliminary Screening Guide

> **Clinical Validation Notice:** The deterministic ruleset (`0.1.0-demo`) shipped in Milestone 6 is marked **`NOT_CLINICALLY_VALIDATED`**. It is a software demonstration scaffold and **requires formal review and approval by a qualified clinician prior to any real-world clinical deployment**. AarogyaPod is not an AI doctor and never diagnoses diseases or prescribes medicines.

---

## 1. Guided Patient Assessment Workflow (`SymptomAssessmentScreen.tsx`)

Patients never log in (`WALK UP → LANGUAGE → REGISTRATION → CONSENT → VITALS → SYMPTOM ASSESSMENT`).

1. **Step 1 — Introduction:** Plain-language intro (`"Let us understand how you are feeling."`), voice-readiness note for Milestone 7, and preliminary screening disclaimer.
2. **Step 2 — Main Symptoms (`SymptomCategorySelector`):** Multi-select categories (`fever`, `cough`, `difficulty_breathing`, `headache`, `chest_discomfort`, `stomach_pain`, `vomiting`, `dizziness`, `weakness`, `body_pain`, `other`), explicit non-exhaustive list warning, and optional free-text note.
3. **Step 3 — Duration (`DurationSelector`):** `today`, `1_2_days`, `3_7_days`, `more_than_week`, `more_than_month`, `not_sure`.
4. **Step 4 — Severity (`SeveritySelector`):** `mild`, `moderate`, `severe`, `very_severe`, `not_sure`, plus notice that severity alone never determines safety.
5. **Step 5 — Progression (`ProgressionSelector`):** `getting_better`, `staying_same`, `getting_worse`, `comes_and_goes`, `not_sure`.
6. **Step 6 — Relevant Follow-Up Questions:** Configurable subset (`has_difficulty_breathing`, `has_chest_discomfort`, `lost_consciousness`, `repeated_vomiting`, `severe_weakness`) avoiding redundant or generic 20+ question checklists, with explicit non-assumption guidance (`Yes` / `No` / `Not sure`).
7. **Step 7 — Review & Correction (`AssessmentReview`):** Read-only overview with per-section **Change** controls before submitting (`POST /api/symptoms/assess`).
8. **Step 8 — Preliminary Summary (`PreliminaryResult` + `AIProcessingStatus`):** Urgency classification, vital measurements context, AI/offline status, triggered safety rules + limitations, timestamp, and non-diagnostic disclaimer in English (`en`), Kannada (`kn`), and Hindi (`hi`).

---

## 2. Backend Architecture & API Contract

| Endpoint | Method | Access / Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/symptoms/status` | `GET` | Public Kiosk (`verify_kiosk_device_header`) | Local engine availability, non-secret Gemini configuration boolean/model, rule version & validation status (`NOT_CLINICALLY_VALIDATED`) |
| `/api/symptoms/assess` | `POST` | Public Walk-Up Kiosk (no patient login) | Validates patient & symptom payload, runs optional Gemini free-text extraction (when online), runs authoritative deterministic rules engine, persists to `symptom_assessments` with idempotency (`submission_key`) |
| `/api/symptoms/facility/assessments` | `GET` | Authenticated Staff (`admin`, `healthcare_worker`, `doctor`) | Lists assessments strictly scoped to staff facility (and assigned consultations for doctors) |
| `/api/symptoms/{patient_id}` | `GET` | Authenticated Staff (`401` unauthenticated, `403` cross-facility) | Retrieves a patient's historical assessments |
| `/api/symptoms/assessment/{assessment_id}` | `GET` | Authenticated Staff (`401` unauthenticated, `403` cross-facility) | Retrieves a single symptom assessment |
| `/api/symptoms/assessment/{assessment_id}/review` | `POST` | Authenticated Staff (`admin`, `healthcare_worker`, `doctor`) | Records staff `review_status` (`pending_review`, `reviewed`, `referred`, `follow_up_required`), optional `review_note`, staff ID, timestamp, and PII-free `local_audit_logs` |

---

## 3. SQLite Storage (`symptom_assessments`)

Defined in `backend/app/models/symptom.py` and initialized non-destructively in `backend/app/database/connection.py`:
- Keys & foreign keys: `id` (UUID PK), `assessment_id` (unique indexed), `patient_id` (FK -> `patients.id` ON DELETE CASCADE), `facility_id` (indexed), `submission_key` (unique idempotency key).
- Symptom & vital snapshots: `symptoms_json`, `duration_code`, `severity`, `progression`, `additional_answers_json`, `vital_snapshot_json`, `is_simulated_context`, `offline_completed`.
- AI & deterministic fields: `ai_assisted`, `ai_status`, `ai_extracted_json`, `risk_category`, `risk_rule_ids_json`, `rule_set_version`, `rule_validation_status`, `recommended_next_step`, `assessment_summary`.
- Staff review fields: `review_status`, `reviewed_by_staff_id`, `reviewed_at`, `review_note`, `created_at` (UTC), `updated_at` (UTC).

---

## 4. Deterministic Rules Engine & Clinical Governance (`symptom_rules_service.py`)

- **Urgency categories:** `emergency_attention`, `urgent_medical_review`, `routine_medical_review`, `insufficient_information`.
- **Governance fields on every rule:** `rule_id`, `source_reference`, `version` (`0.1.0-demo`), `review_status` (`pending_clinician_review`), `review_date` (`null`), `clinician_approved` (`false`), `validation_status` (`NOT_CLINICALLY_VALIDATED`).
- **Safety invariants:**
  1. Never invents unvalidated numerical vital thresholds.
  2. Simulated M5 vital readings (`is_simulated=true`) are displayed only as demonstration context (`"Demonstration data — not real patient measurements."`) and are **never** used for clinical risk evaluation.
  3. Unavailable M5 vitals explicitly display `"Vital measurements are not available."` without blocking symptom screening.
  4. Emergency warnings (`RULE_DEMO_EMERG_BREATHING`, `RULE_DEMO_EMERG_CHEST`, `RULE_DEMO_EMERG_UNCONSCIOUS`) cannot be downgraded by Gemini and clearly state that the kiosk has **not** automatically contacted emergency services.

---

## 5. Optional Backend Gemini Integration (`gemini_symptom_service.py`)

- **Configuration (`backend/.env` only):**
  ```ini
  GEMINI_API_KEY=
  GEMINI_MODEL=gemini-4-hydrogen
  GEMINI_TIMEOUT_SECONDS=8.0
  ```
- **API Endpoint:** `POST https://generativelanguage.googleapis.com/v1beta/interactions` via backend `httpx.Client` (`x-goog-api-key` header, `store: false`, `response_format` JSON Schema).
- **Strict Scope & Privacy:**
  - Never receives `patient_id`, `patient_code`, `full_name`, `mobile_number`, or `village_location`.
  - Never logs raw patient symptom descriptions or `GEMINI_API_KEY`.
  - Validated with strict Pydantic (`GeminiExtractionOutput`, `extra="forbid"`) plus disallowed clinical/prescriptive phrase checks.
  - Missing key, offline mode, HTTP timeout, network error, 401/403, 429, or invalid JSON all resolve safely via deterministic local processing (`api_key_missing`, `offline_skipped`, `timeout`, `unavailable`, `auth_failed`, `rate_limited`, `invalid_output`).

---

## 6. Offline Behavior & Staff Review

- **Offline Mode:** When internet/station connectivity is offline, `SymptomAssessmentScreen` displays the offline screening banner, skips Gemini (`ai_status="offline_skipped"`), evaluates deterministic safety rules locally, and persists `symptom_assessments` in SQLite.
- **Staff Review:** Healthcare workers and doctors sign in via [AdminDashboardScreen.tsx](../frontend/src/screens/AdminDashboardScreen.tsx) (`Staff Auth`) to inspect facility-scoped assessments, review triggered rule IDs and AI extraction status, set `review_status`, and save a professional `review_note`. AI never sets `review_status`.

---

## 7. Running Symptom Assessment Tests

```powershell
# Backend tests (mocked Gemini & HTTP failure scenarios, no real API key required)
cd d:\IDT\backend
.\.venv\Scripts\pytest.exe -v tests/test_milestone6_symptoms.py

# Frontend tests & build
cd d:\IDT\frontend
npm run typecheck
npm test
npm run build
```
