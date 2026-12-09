-- ==============================================================================
-- AAROGYAPOD — Migration 001: Core Cloud PostgreSQL Schema
-- Compatible with local SQLite schema from Milestone 3.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Automatic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- 1. healthcare_facilities
CREATE TABLE IF NOT EXISTS public.healthcare_facilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_name TEXT NOT NULL CHECK (char_length(trim(facility_name)) >= 2),
  location TEXT NOT NULL CHECK (char_length(trim(location)) >= 2),
  facility_code TEXT NOT NULL UNIQUE CHECK (facility_code ~ '^[A-Z0-9_-]{3,32}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS ix_healthcare_facilities_code
  ON public.healthcare_facilities (facility_code);

-- 2. kiosk_devices (provisioned kiosk identities with rotation/revocation support)
CREATE TABLE IF NOT EXISTS public.kiosk_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id TEXT NOT NULL UNIQUE CHECK (device_id ~ '^[A-Z0-9_-]{3,40}$'),
  facility_id UUID NOT NULL REFERENCES public.healthcare_facilities(id) ON DELETE RESTRICT,
  credential_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  rotated_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS ix_kiosk_devices_facility
  ON public.kiosk_devices (facility_id);

-- 3. staff_profiles (linked 1:1 with Supabase Auth users; patients NEVER have auth rows)
CREATE TABLE IF NOT EXISTS public.staff_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  role TEXT NOT NULL CHECK (role IN ('admin', 'healthcare_worker', 'doctor')),
  facility_id UUID REFERENCES public.healthcare_facilities(id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT ck_staff_worker_facility_required
    CHECK (role = 'admin' OR facility_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS ix_staff_profiles_auth_user
  ON public.staff_profiles (auth_user_id);
CREATE INDEX IF NOT EXISTS ix_staff_profiles_facility
  ON public.staff_profiles (facility_id);

DROP TRIGGER IF EXISTS trg_staff_profiles_updated_at ON public.staff_profiles;
CREATE TRIGGER trg_staff_profiles_updated_at
  BEFORE UPDATE ON public.staff_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. patients (mirrors SQLite patients table + optional facility scoping)
CREATE TABLE IF NOT EXISTS public.patients (
  id UUID PRIMARY KEY,
  patient_code VARCHAR(20) NOT NULL UNIQUE,
  submission_key VARCHAR(64) UNIQUE,
  facility_id UUID REFERENCES public.healthcare_facilities(id) ON DELETE RESTRICT,
  full_name VARCHAR(100) NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  age_years INTEGER CHECK (age_years IS NULL OR (age_years >= 0 AND age_years <= 125)),
  date_of_birth DATE,
  gender VARCHAR(32) NOT NULL CHECK (gender IN ('female', 'male', 'other', 'prefer_not_to_say')),
  mobile_number VARCHAR(15),
  village_location VARCHAR(120) NOT NULL CHECK (char_length(trim(village_location)) >= 2),
  preferred_language VARCHAR(5) NOT NULL CHECK (preferred_language IN ('en', 'kn', 'hi')),
  consent_given BOOLEAN NOT NULL CHECK (consent_given IS TRUE),
  consent_timestamp TIMESTAMPTZ NOT NULL,
  consent_version VARCHAR(40) NOT NULL,
  consent_language VARCHAR(5) NOT NULL CHECK (consent_language IN ('en', 'kn', 'hi')),
  consent_text_snapshot TEXT NOT NULL,
  storage_source VARCHAR(32) NOT NULL DEFAULT 'fastapi_sqlite_api',
  sync_status VARCHAR(32) NOT NULL DEFAULT 'synced',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT ck_patients_age_or_dob CHECK (age_years IS NOT NULL OR date_of_birth IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS ix_patients_code ON public.patients (patient_code);
CREATE INDEX IF NOT EXISTS ix_patients_mobile ON public.patients (mobile_number);
CREATE INDEX IF NOT EXISTS ix_patients_facility ON public.patients (facility_id);
CREATE INDEX IF NOT EXISTS ix_patients_updated_at ON public.patients (updated_at DESC);

DROP TRIGGER IF EXISTS trg_patients_updated_at ON public.patients;
CREATE TRIGGER trg_patients_updated_at
  BEFORE UPDATE ON public.patients
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. health_records
CREATE TABLE IF NOT EXISTS public.health_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  facility_id UUID NOT NULL REFERENCES public.healthcare_facilities(id) ON DELETE RESTRICT,
  record_type TEXT NOT NULL CHECK (char_length(trim(record_type)) >= 2),
  record_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS ix_health_records_patient ON public.health_records (patient_id);
CREATE INDEX IF NOT EXISTS ix_health_records_facility ON public.health_records (facility_id);

-- 6. vital_readings
CREATE TABLE IF NOT EXISTS public.vital_readings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  facility_id UUID REFERENCES public.healthcare_facilities(id) ON DELETE RESTRICT,
  heart_rate INTEGER CHECK (heart_rate IS NULL OR (heart_rate BETWEEN 30 AND 240)),
  spo2 INTEGER CHECK (spo2 IS NULL OR (spo2 BETWEEN 50 AND 100)),
  temperature NUMERIC(4,1) CHECK (temperature IS NULL OR (temperature BETWEEN 30.0 AND 43.0)),
  blood_pressure_systolic INTEGER CHECK (blood_pressure_systolic IS NULL OR (blood_pressure_systolic BETWEEN 50 AND 260)),
  blood_pressure_diastolic INTEGER CHECK (blood_pressure_diastolic IS NULL OR (blood_pressure_diastolic BETWEEN 30 AND 160)),
  measurement_timestamp TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  measurement_source TEXT NOT NULL CHECK (measurement_source IN ('hardware', 'simulation')),
  CONSTRAINT ck_bp_systolic_gt_diastolic CHECK (
    blood_pressure_systolic IS NULL
    OR blood_pressure_diastolic IS NULL
    OR blood_pressure_systolic > blood_pressure_diastolic
  )
);

CREATE INDEX IF NOT EXISTS ix_vital_readings_patient_ts
  ON public.vital_readings (patient_id, measurement_timestamp DESC);

-- 7. screening_results
CREATE TABLE IF NOT EXISTS public.screening_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  facility_id UUID REFERENCES public.healthcare_facilities(id) ON DELETE RESTRICT,
  risk_category TEXT NOT NULL CHECK (risk_category IN ('low', 'moderate', 'urgent')),
  screening_summary TEXT NOT NULL,
  recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  assessment_timestamp TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  assessment_version TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_screening_results_patient_ts
  ON public.screening_results (patient_id, assessment_timestamp DESC);

-- 8. consultations
CREATE TABLE IF NOT EXISTS public.consultations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  facility_id UUID NOT NULL REFERENCES public.healthcare_facilities(id) ON DELETE RESTRICT,
  consultation_status TEXT NOT NULL CHECK (
    consultation_status IN ('requested', 'scheduled', 'in_progress', 'completed', 'cancelled')
  ),
  consultation_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS ix_consultations_patient ON public.consultations (patient_id);
CREATE INDEX IF NOT EXISTS ix_consultations_doctor ON public.consultations (doctor_id);
CREATE INDEX IF NOT EXISTS ix_consultations_facility ON public.consultations (facility_id);

DROP TRIGGER IF EXISTS trg_consultations_updated_at ON public.consultations;
CREATE TRIGGER trg_consultations_updated_at
  BEFORE UPDATE ON public.consultations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 9. audit_logs (PII-free operational audit trail)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS ix_audit_logs_staff_ts
  ON public.audit_logs (staff_user_id, timestamp DESC);
