-- ==============================================================================
-- AAROGYAPOD — RLS Verification Script (Run in Supabase SQL Editor after 001 & 002)
-- Tests role isolation without touching production patient records.
-- ==============================================================================

-- 1. Confirm RLS is enabled on every required table
SELECT
  schemaname,
  tablename,
  rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'healthcare_facilities',
    'kiosk_devices',
    'staff_profiles',
    'patients',
    'health_records',
    'vital_readings',
    'screening_results',
    'consultations',
    'audit_logs'
  )
ORDER BY tablename;

-- 2. Confirm all expected policies exist
SELECT
  tablename,
  policyname,
  cmd,
  roles
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3. Example anonymous access check (must return 0 rows / permission denied)
-- BEGIN;
-- SET LOCAL ROLE anon;
-- SELECT count(*) FROM public.patients;
-- ROLLBACK;
