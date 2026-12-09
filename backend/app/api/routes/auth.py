from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import (
    cleanup_expired_revoked_tokens,
    extract_bearer_token,
    get_current_staff,
    revoke_staff_token,
)
from app.database.connection import get_db
from app.schemas.auth import (
    StaffLoginEnvelope,
    StaffLoginRequest,
    StaffProfileEnvelope,
    StaffProfileOut,
)
from app.services.supabase_service import (
    CloudAuthError,
    CloudGateway,
    CloudUnavailableError,
    get_cloud_gateway,
)
from app.services.sync_service import record_local_audit_log

router = APIRouter(prefix="/api/auth", tags=["Staff Authentication"])


@router.post("/login", response_model=StaffLoginEnvelope)
def staff_login(
    payload: StaffLoginRequest,
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> StaffLoginEnvelope:
    """Authenticate a staff member (admin, healthcare_worker, doctor) via Supabase Auth."""
    try:
        session = cloud.sign_in_staff(payload.email, payload.password)
    except CloudUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=exc.message,
        ) from exc
    except CloudAuthError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=exc.message,
        ) from exc

    record_local_audit_log(
        db=db,
        action="STAFF_LOGIN",
        resource_type="staff_session",
        resource_id=session.staff.profile_id,
        staff=session.staff,
    )
    cloud.insert_audit_log(
        staff_user_id=session.staff.auth_user_id,
        action="STAFF_LOGIN",
        resource_type="staff_session",
        resource_id=session.staff.profile_id,
    )
    return StaffLoginEnvelope(data=session)


@router.get("/me", response_model=StaffProfileEnvelope)
def get_me(staff: StaffProfileOut = Depends(get_current_staff)) -> StaffProfileEnvelope:
    """Return the authenticated staff member's verified role and facility profile."""
    return StaffProfileEnvelope(data=staff)


@router.post("/logout")
def staff_logout(
    authorization: Optional[str] = Header(default=None),
    staff: StaffProfileOut = Depends(get_current_staff),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
):
    """Revoke the staff JWT server-side (SHA-256 hash) and record logout audit log."""
    raw_token = extract_bearer_token(authorization)
    revoke_staff_token(db, raw_token, staff)
    cleanup_expired_revoked_tokens(db)

    record_local_audit_log(
        db=db,
        action="STAFF_LOGOUT",
        resource_type="staff_session",
        resource_id=staff.profile_id,
        staff=staff,
    )
    cloud.insert_audit_log(
        staff_user_id=staff.auth_user_id,
        action="STAFF_LOGOUT",
        resource_type="staff_session",
        resource_id=staff.profile_id,
    )
    return {"status": "success", "data": {"logged_out": True}}
