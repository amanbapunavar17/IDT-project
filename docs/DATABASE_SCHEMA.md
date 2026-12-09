# AarogyaPod — Database Schema & Row Level Security

> **Status:** Local SQLite (`patients`, `sync_outbox`, `local_audit_logs`, `sync_metadata`, `vital_readings`, `emergency_events`, `symptom_assessments`, `screening_reports`, `doctor_care_guidances`) implemented in Milestones 3–9. Supabase PostgreSQL migrations (`001_initial_schema.sql`, `002_row_level_security.sql`, `003_rls_verification_queries.sql`, `004_screening_reports.sql`) authored in `supabase/migrations/`.

## 1. Local SQLite Schema (`d:\IDT\backend\data\aarogyapod_local.db`)

- **`patients`**: `id` (UUID PK), `patient_code` (unique), `submission_key` (unique), `facility_id` (nullable), `full_name`, `age_years` (CHECK `0..125`), `date_of_birth`, `gender`, `mobile_number`, `village_location`, `preferred_language`, `consent_given` (CHECK `= 1`), `consent_timestamp` (UTC), `consent_version`, `consent_language`, `consent_text_snapshot`, `storage_source`, `sync_status` (`pending`/`synced`), `created_at` (UTC), `updated_at` (UTC).
- **`sync_outbox`**: `id` (PK), `record_uuid` (unique), `entity_type`, `operation`, `facility_id`, `payload_json`, `status` (`pending`/`syncing`/`synced`/`failed`), `retry_count`, `last_sync_attempt`, `last_sync_error_code`, `created_at`, `updated_at`.
- **`local_audit_logs`**: `id` (PK), `staff_user_id`, `staff_role`, `action`, `resource_type`, `resource_id`, `timestamp` (PII-free).
- **`sync_metadata`**: `key` (PK), `value`, `updated_at`.
- **`vital_readings`** (Milestone 5): `id` (UUID PK = `measurement_id`), `patient_id` (FK -> `patients.id` ON DELETE CASCADE), `device_id`, `source` (`simulated`/`esp32`), `heart_rate` (CHECK `25..250`), `heart_rate_status`, `spo2` (CHECK `40..100`), `spo2_status`, `temperature_celsius` (CHECK `30.0..44.0`), `temperature_status`, `systolic_bp`, `diastolic_bp`, `bp_status` (default `'not_available'`), `signal_quality`, `is_simulated`, `measured_at` (UTC), `created_at` (UTC).
- **`emergency_events`** (Milestone 5): `id` (UUID PK), `patient_id` (nullable FK -> `patients.id` ON DELETE SET NULL), `facility_id` (nullable), `device_id`, `trigger_source` (`simulated_button`/`hardware_button`), `is_simulated`, `notes`, `acknowledged`, `acknowledged_by_staff_id`, `acknowledged_at`, `triggered_at` (UTC), `created_at` (UTC).
- **`symptom_assessments`** (Milestone 6): `id` (UUID PK), `patient_id` (FK -> `patients.id` ON DELETE CASCADE, indexed), `assessment_id` (unique indexed), `facility_id` (indexed), `submission_key` (unique idempotency key), `preferred_language`, `symptoms_json`, `duration_code`, `severity`, `progression`, `additional_answers_json`, `vital_snapshot_json`, `ai_assisted`, `ai_status`, `ai_extracted_json`, `risk_category` (indexed), `risk_rule_ids_json`, `rule_set_version`, `rule_validation_status` (`NOT_CLINICALLY_VALIDATED`), `recommended_next_step`, `assessment_summary`, `is_simulated_context`, `offline_completed`, `review_status` (`pending_review`/`reviewed`/`referred`/`follow_up_required`), `reviewed_by_staff_id`, `reviewed_at`, `review_note`, `created_at` (UTC), `updated_at` (UTC).
- **`screening_reports`** (Milestone 8): `id` (UUID PK), `report_code` (unique `AP-RPT-...`), `patient_id` (FK -> `patients.id` ON DELETE CASCADE), `symptom_assessment_id` (unique FK -> `symptom_assessments.id` ON DELETE RESTRICT), `vital_reading_id` (nullable FK -> `vital_readings.id` ON DELETE SET NULL), `screening_session_id`, `submission_key` (unique nullable), `facility_id` (indexed), `preferred_language`, `preliminary_classification`, `report_status` (`completed`/`completed_partial_vitals`), `snapshot_version`, `report_snapshot_json` (mobile number omitted), `generated_at` (UTC), `review_status`, `reviewed_by_staff_id`, `reviewed_by_name`, `reviewed_at`, `review_note`, `follow_up_recommendation`, `sync_status` (`pending`/`synced`), `created_at` (UTC), `updated_at` (UTC).
- **`doctor_care_guidances`** (Milestone 9): `id` (UUID PK), `patient_id` (FK -> `patients.id` ON DELETE CASCADE), `report_id` (nullable FK -> `screening_reports.id` ON DELETE SET NULL), `facility_id` (indexed), `clinician_staff_id`, `clinician_name`, `clinician_role` (`doctor` only), `clinician_approved`, `approved_recommendation`, `medicine_name`, `prescribed_dosage`, `prescribed_duration`, `allergy_review_completed`, `contraindication_review_completed`, `review_status` (`draft`/`approved`/`revoked`), `prescribed_at` (UTC), `created_at` (UTC), `updated_at` (UTC).

## 2. Supabase PostgreSQL Schema (`supabase/migrations/001_initial_schema.sql`)

1. `healthcare_facilities` — `id`, `facility_name`, `location`, `facility_code` (unique), `created_at`
2. `kiosk_devices` — `id`, `device_id` (unique), `facility_id` (FK), `credential_hash`, `is_active`, `rotated_at`, `revoked_at`, `created_at`
3. `staff_profiles` — `id`, `auth_user_id` (unique FK -> `auth.users`), `full_name`, `role` (`admin`/`healthcare_worker`/`doctor`), `facility_id` (FK), `is_active`, `created_at`, `updated_at`
4. `patients` — Mirrors SQLite `patients` with `facility_id` FK and `updated_at` trigger
5. `health_records` — `id`, `patient_id` (FK), `facility_id` (FK), `record_type`, `record_data` (`JSONB`), `created_at`
6. `vital_readings` — `id`, `patient_id` (FK), `facility_id` (FK), `heart_rate`, `spo2`, `temperature`, `blood_pressure_systolic`, `blood_pressure_diastolic`, `measurement_timestamp`, `measurement_source` (`hardware`/`simulation`)
7. `screening_results` — `id`, `patient_id` (FK), `facility_id` (FK), `risk_category` (`low`/`moderate`/`urgent`), `screening_summary`, `recommendations` (`JSONB`), `assessment_timestamp`, `assessment_version`
8. `consultations` — `id`, `patient_id` (FK), `doctor_id` (FK -> `staff_profiles`), `facility_id` (FK), `consultation_status`, `consultation_notes`, `created_at`, `updated_at`
9. `audit_logs` — `id`, `staff_user_id` (FK -> `auth.users`), `action`, `resource_type`, `resource_id`, `timestamp`

## 3. Row Level Security (`supabase/migrations/002_row_level_security.sql` & `004_screening_reports.sql`)

- RLS is enabled on **all 10 tables** (including `public.screening_reports` added in `004_screening_reports.sql`).
- **`anon` role:** Zero policies granted; direct unauthenticated access is denied. Patients never have Supabase Auth rows or anonymous accounts.
- **Kiosk backend access:** Patient operations flow exclusively through FastAPI (`SUPABASE_SERVICE_ROLE_KEY` held strictly server-side, paired with `kiosk_devices` identity provisioning).
- **Admin:** Scoped via `public.is_admin_in_scope(facility_id)` (global if `staff_profiles.facility_id IS NULL`, or facility-scoped otherwise).
- **Healthcare Worker:** Read/write `patients`, `health_records`, `vital_readings`, `screening_results`, `consultations` strictly where `facility_id = public.current_staff_facility_id()`. Cannot manage staff or facilities.
- **Doctor:** Read/update `consultations` where `doctor_id = public.current_staff_profile_id()` and `facility_id = public.current_staff_facility_id()`; read `patients`, `health_records`, `vital_readings`, `screening_results` only for patients with an assigned consultation.
