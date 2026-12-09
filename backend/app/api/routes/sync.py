from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import require_staff_roles, verify_kiosk_device_header
from app.database.connection import get_db
from app.schemas.auth import StaffProfileOut
from app.schemas.sync import SyncRunEnvelope, SyncStatusEnvelope
from app.services.supabase_service import CloudGateway, get_cloud_gateway
from app.services.sync_service import get_sync_status, run_sync_outbox

router = APIRouter(prefix="/api/sync", tags=["Synchronization"])


@router.get("/status", response_model=SyncStatusEnvelope)
def sync_status(
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> SyncStatusEnvelope:
    """Return local SQLite, cloud Supabase, and outbox queue counts (no PII)."""
    snapshot = get_sync_status(db, cloud)
    return SyncStatusEnvelope(data=snapshot)


@router.post(
    "/upload",
    response_model=SyncRunEnvelope,
    dependencies=[Depends(verify_kiosk_device_header)],
)
def trigger_sync_upload(
    staff: StaffProfileOut = Depends(require_staff_roles("admin", "healthcare_worker")),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> SyncRunEnvelope:
    """Upload pending SQLite records to Supabase idempotently (staff & device verified)."""
    try:
        result = run_sync_outbox(db, cloud, staff=staff)
        return SyncRunEnvelope(data=result)
    except PermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
