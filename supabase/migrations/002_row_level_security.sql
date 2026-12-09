-- ==============================================================================
-- AAROGYAPOD — Migration 002: Row Level Security (RLS) & Role-Based Policies
-- Enforces strict access control across admin, healthcare_worker, and doctor.
-- Unauthenticated anon role receives ZERO access; patients never have Auth rows.
-- ==============================================================================

-- Enable RLS on every patient, clinical, staff, facility, and audit table
ALTER TABLE public.healthcare_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kiosk_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vital_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screening_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consultations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper functions reading authenticated staff profile safely
CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.staff_profiles
  WHERE auth_user_id = auth.uid()
    AND is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_staff_facility_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT facility_id
  FROM public.staff_profiles
  WHERE auth_user_id = auth.uid()
    AND is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_staff_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM public.staff_profiles
  WHERE auth_user_id = auth.uid()
    AND is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin_in_scope(target_facility UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_profiles sp
    WHERE sp.auth_user_id = auth.uid()
      AND sp.is_active = TRUE
      AND sp.role = 'admin'
      AND (sp.facility_id IS NULL OR sp.facility_id = target_facility)
  );
$$;

-- ------------------------------------------------------------------------------
-- 1. healthcare_facilities policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS facilities_admin_all ON public.healthcare_facilities;
CREATE POLICY facilities_admin_all
  ON public.healthcare_facilities
  FOR ALL
  TO authenticated
  USING (public.is_admin_in_scope(id))
  WITH CHECK (public.is_admin_in_scope(id));

DROP POLICY IF EXISTS facilities_staff_read_own ON public.healthcare_facilities;
CREATE POLICY facilities_staff_read_own
  ON public.healthcare_facilities
  FOR SELECT
  TO authenticated
  USING (id = public.current_staff_facility_id());

-- ------------------------------------------------------------------------------
-- 2. kiosk_devices policies (admin only)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS kiosk_devices_admin_all ON public.kiosk_devices;
CREATE POLICY kiosk_devices_admin_all
  ON public.kiosk_devices
  FOR ALL
  TO authenticated
  USING (public.is_admin_in_scope(facility_id))
  WITH CHECK (public.is_admin_in_scope(facility_id));

-- ------------------------------------------------------------------------------
-- 3. staff_profiles policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS staff_profiles_self_read ON public.staff_profiles;
CREATE POLICY staff_profiles_self_read
  ON public.staff_profiles
  FOR SELECT
  TO authenticated
  USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS staff_profiles_admin_manage ON public.staff_profiles;
CREATE POLICY staff_profiles_admin_manage
  ON public.staff_profiles
  FOR ALL
  TO authenticated
  USING (public.is_admin_in_scope(facility_id))
  WITH CHECK (public.is_admin_in_scope(facility_id));

-- ------------------------------------------------------------------------------
-- 4. patients policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS patients_admin_scope ON public.patients;
CREATE POLICY patients_admin_scope
  ON public.patients
  FOR ALL
  TO authenticated
  USING (public.is_admin_in_scope(facility_id))
  WITH CHECK (public.is_admin_in_scope(facility_id));

DROP POLICY IF EXISTS patients_worker_facility_read ON public.patients;
CREATE POLICY patients_worker_facility_read
  ON public.patients
  FOR SELECT
  TO authenticated
  USING (
    public.current_staff_role() = 'healthcare_worker'
    AND facility_id = public.current_staff_facility_id()
  );

DROP POLICY IF EXISTS patients_worker_facility_insert ON public.patients;
CREATE POLICY patients_worker_facility_insert
  ON public.patients
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_staff_role() = 'healthcare_worker'
    AND facility_id = public.current_staff_facility_id()
  );

DROP POLICY IF EXISTS patients_worker_facility_update ON public.patients;
CREATE POLICY patients_worker_facility_update
  ON public.patients
  FOR UPDATE
  TO authenticated
  USING (
    public.current_staff_role() = 'healthcare_worker'
    AND facility_id = public.current_staff_facility_id()
  )
  WITH CHECK (
    public.current_staff_role() = 'healthcare_worker'
    AND facility_id = public.current_staff_facility_id()
  );

DROP POLICY IF EXISTS patients_doctor_assigned_read ON public.patients;
CREATE POLICY patients_doctor_assigned_read
  ON public.patients
  FOR SELECT
  TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND facility_id = public.current_staff_facility_id()
    AND EXISTS (
      SELECT 1
      FROM public.consultations c
      WHERE c.patient_id = public.patients.id
        AND c.doctor_id = public.current_staff_profile_id()
        AND c.facility_id = public.current_staff_facility_id()
    )
  );

-- ------------------------------------------------------------------------------
-- 5. health_records policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS health_records_admin_scope ON public.health_records;
CREATE POLICY health_records_admin_scope
  ON public.health_records
  FOR ALL
  TO authenticated
  USING (public.is_admin_in_scope(facility_id))
  WITH CHECK (public.is_admin_in_scope(facility_id));

DROP POLICY IF EXISTS health_records_worker_facility ON public.health_records;
CREATE POLICY health_records_worker_facility
  ON public.health_records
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

DROP POLICY IF EXISTS health_records_doctor_assigned_read ON public.health_records;
CREATE POLICY health_records_doctor_assigned_read
  ON public.health_records
  FOR SELECT
  TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND facility_id = public.current_staff_facility_id()
    AND EXISTS (
      SELECT 1
      FROM public.consultations c
      WHERE c.patient_id = public.health_records.patient_id
        AND c.doctor_id = public.current_staff_profile_id()
        AND c.facility_id = public.current_staff_facility_id()
    )
  );

-- ------------------------------------------------------------------------------
-- 6. vital_readings policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS vital_readings_admin_scope ON public.vital_readings;
CREATE POLICY vital_readings_admin_scope
  ON public.vital_readings
  FOR ALL
  TO authenticated
  USING (public.is_admin_in_scope(facility_id))
  WITH CHECK (public.is_admin_in_scope(facility_id));

DROP POLICY IF EXISTS vital_readings_worker_facility ON public.vital_readings;
CREATE POLICY vital_readings_worker_facility
  ON public.vital_readings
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

DROP POLICY IF EXISTS vital_readings_doctor_assigned_read ON public.vital_readings;
CREATE POLICY vital_readings_doctor_assigned_read
  ON public.vital_readings
  FOR SELECT
  TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND facility_id = public.current_staff_facility_id()
    AND EXISTS (
      SELECT 1
      FROM public.consultations c
      WHERE c.patient_id = public.vital_readings.patient_id
        AND c.doctor_id = public.current_staff_profile_id()
        AND c.facility_id = public.current_staff_facility_id()
    )
  );

-- ------------------------------------------------------------------------------
-- 7. screening_results policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS screening_results_admin_scope ON public.screening_results;
CREATE POLICY screening_results_admin_scope
  ON public.screening_results
  FOR ALL
  TO authenticated
  USING (public.is_admin_in_scope(facility_id))
  WITH CHECK (public.is_admin_in_scope(facility_id));

DROP POLICY IF EXISTS screening_results_worker_facility ON public.screening_results;
CREATE POLICY screening_results_worker_facility
  ON public.screening_results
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

DROP POLICY IF EXISTS screening_results_doctor_assigned_read ON public.screening_results;
CREATE POLICY screening_results_doctor_assigned_read
  ON public.screening_results
  FOR SELECT
  TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND facility_id = public.current_staff_facility_id()
    AND EXISTS (
      SELECT 1
      FROM public.consultations c
      WHERE c.patient_id = public.screening_results.patient_id
        AND c.doctor_id = public.current_staff_profile_id()
        AND c.facility_id = public.current_staff_facility_id()
    )
  );

-- ------------------------------------------------------------------------------
-- 8. consultations policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS consultations_admin_scope ON public.consultations;
CREATE POLICY consultations_admin_scope
  ON public.consultations
  FOR ALL
  TO authenticated
  USING (public.is_admin_in_scope(facility_id))
  WITH CHECK (public.is_admin_in_scope(facility_id));

DROP POLICY IF EXISTS consultations_worker_facility ON public.consultations;
CREATE POLICY consultations_worker_facility
  ON public.consultations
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

DROP POLICY IF EXISTS consultations_doctor_assigned_rw ON public.consultations;
CREATE POLICY consultations_doctor_assigned_rw
  ON public.consultations
  FOR SELECT
  TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_staff_profile_id()
    AND facility_id = public.current_staff_facility_id()
  );

DROP POLICY IF EXISTS consultations_doctor_assigned_update ON public.consultations;
CREATE POLICY consultations_doctor_assigned_update
  ON public.consultations
  FOR UPDATE
  TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_staff_profile_id()
    AND facility_id = public.current_staff_facility_id()
  )
  WITH CHECK (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_staff_profile_id()
    AND facility_id = public.current_staff_facility_id()
  );

-- ------------------------------------------------------------------------------
-- 9. audit_logs policies (admin read ONLY; inserts are backend service_role only)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_logs_admin_read ON public.audit_logs;
CREATE POLICY audit_logs_admin_read
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS audit_logs_authenticated_insert ON public.audit_logs;
