export type StaffRole = 'admin' | 'healthcare_worker' | 'doctor';

export interface StaffProfile {
  auth_user_id: string;
  profile_id: string;
  full_name: string;
  role: StaffRole;
  facility_id: string | null;
  is_active: boolean;
}

export interface StaffSession {
  access_token: string;
  token_type: 'bearer';
  expires_at: number | null;
  staff: StaffProfile;
}

export type CloudStatus = 'connected' | 'not_configured' | 'unavailable';

export interface SyncStatusSnapshot {
  backend_status: 'ok';
  local_db_status: 'connected' | 'unavailable';
  cloud_configured: boolean;
  cloud_status: CloudStatus;
  pending_count: number;
  syncing_count: number;
  synced_count: number;
  failed_count: number;
  last_successful_sync_at: string | null;
}

export interface SyncRunResult {
  attempted_count: number;
  synced_count: number;
  conflict_skipped_count: number;
  failed_count: number;
  cloud_reachable: boolean;
  message: string;
  status_snapshot: SyncStatusSnapshot;
}

export interface AuditLogEntry {
  id: string;
  staff_role: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  timestamp: string;
}

export interface AdminOverviewData {
  total_patients: number;
  pending_sync_count: number;
  failed_sync_count: number;
  synced_count: number;
  recent_audit_logs: AuditLogEntry[];
  sync_status: SyncStatusSnapshot;
}
