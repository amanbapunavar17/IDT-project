from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel

CloudConnectionStatus = Literal["connected", "not_configured", "unavailable"]


class SyncStatusOut(BaseModel):
    backend_status: Literal["ok"] = "ok"
    local_db_status: Literal["connected", "unavailable"]
    cloud_configured: bool
    cloud_status: CloudConnectionStatus
    pending_count: int
    syncing_count: int
    synced_count: int
    failed_count: int
    last_successful_sync_at: Optional[datetime] = None


class SyncStatusEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: SyncStatusOut


class SyncRunResultOut(BaseModel):
    attempted_count: int
    synced_count: int
    conflict_skipped_count: int
    failed_count: int
    cloud_reachable: bool
    message: str
    status_snapshot: SyncStatusOut


class SyncRunEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: SyncRunResultOut


class AdminOverviewOut(BaseModel):
    total_patients: int
    pending_sync_count: int
    failed_sync_count: int
    synced_count: int
    recent_audit_logs: list[dict]
    sync_status: SyncStatusOut


class AdminOverviewEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: AdminOverviewOut
