-- ==============================================================================
-- AAROGYAPOD — Migration 004: Screening Reports Cloud Schema & Strict RLS
-- Matches local SQLite screening_reports table added in Milestone 8.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.screening_reports (
  id UUID PRIMARY KEY,
  report_code VARCHAR(24) NOT NULL UNIQUE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  symptom_assessment_id UUID NOT NULL UNIQUE,
  vital_reading_id UUID,
  screening_session_id UUID NOT NULL UNIQUE,
  facility_id UUID REFERENCES public.healthcare_facilities(id) ON DELETE RESTRICT,
  submission_key VARCHAR(64) UNIQUE,
  report_status VARCHAR(32) NOT NULL CHECK (
    report_status IN ('completed', 'completed_partial_vitals')
  ),
  snapshot_version VARCHAR(32) NOT NULL DEFAULT 'v1.0',
  report_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  preliminary_classification VARCHAR(40) NOT NULL CHECK (
    preliminary_classification IN (
      'emergency_attention',
      'urgent_medical_review',
      'routine_medical_review',
      'insufficient_information'
    )
  ),
  rule_validation_status VARCHAR(40) NOT NULL DEFAULT 'NOT_CLINICALLY_VALIDATED',
  review_status VARCHAR(32) NOT NULL DEFAULT 'pending_review' CHECK (
    review_status IN ('pending_review', 'reviewed', 'referred', 'follow_up_required')
  ),
  reviewed_by_staff_id UUID,
  reviewed_by_name VARCHAR(120),
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  follow_up_recommendation TEXT,
  sync_status VARCHAR(32) NOT NULL DEFAULT 'synced',
  generated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS ix_screening_reports_patient
  ON public.screening_reports (patient_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS ix_screening_reports_facility
  ON public.screening_reports (facility_id);
CREATE INDEX IF NOT EXISTS ix_screening_reports_code
  ON public.screening_reports (report_code);

DROP TRIGGER IF EXISTS trg_screening_reports_updated_at ON public.screening_reports;
CREATE TRIGGER trg_screening_reports_updated_at
  BEFORE UPDATE ON public.screening_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.screening_reports ENABLE ROW LEVEL SECURITY;

-- Zero anon policies: unauthenticated direct access is strictly denied.
DROP POLICY IF EXISTS screening_reports_admin_scope ON public.screening_reports;
CREATE POLICY screening_reports_admin_scope
  ON public.screening_reports
  FOR ALL
  TO authenticated
  USING (public.is_admin_in_scope(facility_id))
  WITH CHECK (public.is_admin_in_scope(facility_id));

DROP POLICY IF EXISTS screening_reports_worker_facility ON public.screening_reports;
CREATE POLICY screening_reports_worker_facility
  ON public.screening_reports
  FOR ALL
  TO authenticated
  USING (
    public.current_staff_role() = 'healthcare_worker'
    AND facility_id = public.current_staff_facility_id()
  )
  WITH CHECK (
    public.current_staff_role() = 'healthcare_worker'
    AND facility_id = public.current_staff_facility_id()
  );

DROP POLICY IF EXISTS screening_reports_doctor_assigned_read ON public.screening_reports;
CREATE POLICY screening_reports_doctor_assigned_read
  ON public.screening_reports
  FOR SELECT
  TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND facility_id = public.current_staff_facility_id()
    AND EXISTS (
      SELECT 1
      FROM public.consultations c
      WHERE c.patient_id = public.screening_reports.patient_id
        AND c.doctor_id = public.current_staff_profile_id()
        AND c.facility_id = public.current_staff_facility_id()
    )
  );
