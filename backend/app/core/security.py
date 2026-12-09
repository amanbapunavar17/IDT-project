from datetime import datetime, timezone
import hashlib
import hmac
from typing import Optional

from fastapi import Depends, Header, HTTPException, status
import jwt
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.connection import get_db
from app.models.sync import RevokedToken
from app.schemas.auth import StaffProfileOut, StaffRole
from app.services.supabase_service import (
    CloudAuthError,
    CloudDeviceError,
    CloudGateway,
    CloudUnavailableError,
    get_cloud_gateway,
)


def hash_secret_value(raw: str) -> str:
    """Compute a deterministic SHA-256 hex digest without storing raw tokens or keys."""
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def extract_bearer_token(authorization: Optional[str]) -> str:
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Staff authentication required.",
        )
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Authorization header format. Expected Bearer token.",
        )
    return parts[1].strip()


def extract_token_expiry(token: str) -> Optional[datetime]:
    """Read JWT exp claim for revocation table cleanup without bypassing verification."""
    try:
        unverified = jwt.decode(token, options={"verify_signature": False})
        exp = unverified.get("exp")
        if isinstance(exp, (int, float)):
            return datetime.fromtimestamp(exp, tz=timezone.utc)
    except Exception:
        pass
    return None


def cleanup_expired_revoked_tokens(db: Session) -> None:
    now_utc = datetime.now(timezone.utc)
    db.execute(
        delete(RevokedToken).where(
            RevokedToken.expires_at.is_not(None),
            RevokedToken.expires_at < now_utc,
        )
    )
    db.commit()


def is_token_revoked(db: Session, token: str) -> bool:
    token_hash = hash_secret_value(token)
    found = db.scalar(select(RevokedToken).where(RevokedToken.token_hash == token_hash))
    return found is not None


def revoke_staff_token(db: Session, token: str, staff: StaffProfileOut) -> None:
    token_hash = hash_secret_value(token)
    existing = db.get(RevokedToken, token_hash)
    if existing is not None:
        return
    db.add(
        RevokedToken(
            token_hash=token_hash,
            staff_user_id=staff.auth_user_id,
            expires_at=extract_token_expiry(token),
            revoked_at=datetime.now(timezone.utc),
        )
    )
    db.commit()


def get_current_staff(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> StaffProfileOut:
    """Authenticate staff via Bearer JWT and enforce server-side logout revocation."""
    token = extract_bearer_token(authorization)
    try:
        staff = cloud.verify_staff_token(token)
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

    if is_token_revoked(db, token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Staff session token has been revoked. Please sign in again.",
        )

    return staff


def require_staff_roles(*allowed_roles: StaffRole):
    """Dependency enforcing staff authentication and role membership."""

    def _dependency(staff: StaffProfileOut = Depends(get_current_staff)) -> StaffProfileOut:
        if staff.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your staff role is not authorized for this operation.",
            )
        return staff

    return _dependency


def verify_facility_access(staff: StaffProfileOut, target_facility_id: Optional[str]) -> None:
    """Strict facility isolation: only global admins may access unassigned records."""
    if staff.role == "admin" and staff.facility_id is None:
        return
    if staff.facility_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Non-global staff account is missing an assigned facility.",
        )
    if target_facility_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only global administrators may access unassigned facility records.",
        )
    if staff.facility_id != target_facility_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-facility access denied.",
        )


def verify_kiosk_device_header(
    x_kiosk_device_key: Optional[str] = Header(default=None),
    x_kiosk_device_id: Optional[str] = Header(default=None),
) -> None:
    """
    Validate edge-proxy kiosk device credentials when KIOSK_DEVICE_AUTH_REQUIRED is enabled.
    When disabled (local browser dev mode), patient walk-up screening remains accessible.
    """
    if not settings.kiosk_device_auth_required:
        return

    expected_key = (settings.kiosk_device_key or "").strip()
    if not expected_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Kiosk device credential is not provisioned on this station.",
        )

    if not x_kiosk_device_key or not x_kiosk_device_key.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing kiosk device credential.",
        )

    expected_hash = hash_secret_value(expected_key)
    presented_hash = hash_secret_value(x_kiosk_device_key.strip())
    if not hmac.compare_digest(expected_hash, presented_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid kiosk device credential.",
        )

    if x_kiosk_device_id is not None and x_kiosk_device_id.strip() != settings.device_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Kiosk device identity mismatch.",
        )


def verify_cloud_kiosk_device(cloud: CloudGateway) -> None:
    """Fail-closed verification of backend-owned kiosk credential against cloud kiosk_devices."""
    raw_key = (settings.kiosk_device_key or "").strip()
    if not raw_key:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Kiosk device credential is not provisioned for cloud upload.",
        )
    credential_hash = hash_secret_value(raw_key)
    try:
        cloud.verify_kiosk_device(
            device_id=settings.device_id,
            credential_hash=credential_hash,
            expected_facility_id=settings.facility_id,
        )
    except CloudDeviceError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=exc.message,
        ) from exc
    except CloudUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=exc.message,
        ) from exc
