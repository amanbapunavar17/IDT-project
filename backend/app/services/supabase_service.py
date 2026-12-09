from datetime import datetime
import hmac
from typing import Any, Optional, Protocol

import jwt
from jwt import ExpiredSignatureError, InvalidTokenError
from supabase import Client, create_client

from app.core.config import settings
from app.core.logging import logger
from app.schemas.auth import StaffProfileOut, StaffRole, StaffSessionOut


class CloudAuthError(Exception):
    """Raised when staff credentials or tokens are invalid or expired."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class CloudDeviceError(Exception):
    """Raised when kiosk device identity is missing, inactive, invalid, or revoked."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class CloudUnavailableError(Exception):
    """Raised when Supabase cloud is not configured or unreachable."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class CloudSyncConfirmationError(Exception):
    """Raised when cloud upsert does not return a confirmed saved record."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class CloudGateway(Protocol):
    """Abstract cloud gateway so tests can swap an isolated test double."""

    def is_configured(self) -> bool: ...
    def check_health(self) -> dict[str, Any]: ...
    def verify_kiosk_device(
        self,
        device_id: str,
        credential_hash: str,
        expected_facility_id: Optional[str],
    ) -> None: ...
    def sign_in_staff(self, email: str, password: str) -> StaffSessionOut: ...
    def verify_staff_token(self, token: str) -> StaffProfileOut: ...
    def doctor_has_assigned_consultation(
        self,
        doctor_profile_id: str,
        patient_id: str,
        facility_id: str,
    ) -> bool: ...
    def get_remote_patient_updated_at(self, patient_id: str) -> Optional[datetime]: ...
    def upsert_patient(self, payload: dict[str, Any]) -> dict[str, Any]: ...
    def get_remote_report_meta(self, report_id: str) -> Optional[dict[str, Any]]: ...
    def upsert_screening_report(self, payload: dict[str, Any]) -> dict[str, Any]: ...
    def insert_audit_log(
        self,
        staff_user_id: Optional[str],
        action: str,
        resource_type: str,
        resource_id: Optional[str],
    ) -> None: ...


class SupabaseCloudGateway:
    """Official Supabase Python client integration (strictly server-side)."""

    def __init__(self) -> None:
        self._admin_client: Optional[Client] = None
        self._auth_client: Optional[Client] = None

    def is_configured(self) -> bool:
        return settings.supabase_configured

    def _get_admin_client(self) -> Client:
        if not self.is_configured():
            raise CloudUnavailableError(
                "CLOUD_NOT_CONFIGURED",
                "Supabase cloud credentials are not configured on this station.",
            )
        if self._admin_client is None:
            self._admin_client = create_client(
                settings.supabase_url.strip(),  # type: ignore[union-attr]
                settings.supabase_service_role_key.strip(),  # type: ignore[union-attr]
            )
        return self._admin_client

    def _get_auth_client(self) -> Client:
        if not (settings.supabase_url and settings.supabase_anon_key):
            raise CloudUnavailableError(
                "CLOUD_NOT_CONFIGURED",
                "Supabase URL and anon key are required for staff sign-in.",
            )
        if self._auth_client is None:
            self._auth_client = create_client(
                settings.supabase_url.strip(),
                settings.supabase_anon_key.strip(),
            )
        return self._auth_client

    def check_health(self) -> dict[str, Any]:
        if not self.is_configured():
            return {"configured": False, "status": "not_configured"}
        try:
            client = self._get_admin_client()
            client.table("healthcare_facilities").select("id").limit(1).execute()
            return {"configured": True, "status": "connected"}
        except Exception:
            logger.warning("Supabase cloud connectivity probe failed.")
            return {"configured": True, "status": "unavailable"}

    def verify_kiosk_device(
        self,
        device_id: str,
        credential_hash: str,
        expected_facility_id: Optional[str],
    ) -> None:
        """Fail-closed verification of provisioned kiosk identity, hash, and revocation state."""
        client = self._get_admin_client()
        try:
            resp = (
                client.table("kiosk_devices")
                .select("device_id, facility_id, credential_hash, is_active, revoked_at")
                .eq("device_id", device_id)
                .limit(1)
                .execute()
            )
        except Exception as exc:
            logger.warning("Cloud kiosk device verification unavailable.")
            raise CloudUnavailableError(
                "KIOSK_DEVICE_VERIFICATION_UNAVAILABLE",
                "Unable to verify kiosk device authorization with cloud.",
            ) from exc

        rows = resp.data or []
        if not rows:
            raise CloudDeviceError("KIOSK_DEVICE_UNKNOWN", "Kiosk device is not registered.")

        row = rows[0]
        if not row.get("is_active", False) or row.get("revoked_at") is not None:
            raise CloudDeviceError("KIOSK_DEVICE_REVOKED", "Kiosk device has been revoked or deactivated.")

        stored_hash = str(row.get("credential_hash") or "")
        if not stored_hash or not hmac.compare_digest(stored_hash, credential_hash):
            raise CloudDeviceError("KIOSK_DEVICE_INVALID", "Invalid kiosk device credential.")

        if expected_facility_id and str(row.get("facility_id") or "") != expected_facility_id:
            raise CloudDeviceError(
                "KIOSK_DEVICE_FACILITY_MISMATCH",
                "Kiosk device is not authorized for this facility.",
            )

    def _fetch_staff_profile(self, auth_user_id: str) -> StaffProfileOut:
        client = self._get_admin_client()
        resp = (
            client.table("staff_profiles")
            .select("id, auth_user_id, full_name, role, facility_id, is_active")
            .eq("auth_user_id", auth_user_id)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        if not rows:
            raise CloudAuthError(
                "STAFF_PROFILE_MISSING",
                "Authenticated user does not have an assigned AarogyaPod staff profile.",
            )
        row = rows[0]
        if not row.get("is_active", False):
            raise CloudAuthError(
                "STAFF_INACTIVE",
                "This staff account has been deactivated.",
            )
        role: StaffRole = row["role"]
        return StaffProfileOut(
            auth_user_id=str(row["auth_user_id"]),
            profile_id=str(row["id"]),
            full_name=str(row["full_name"]),
            role=role,
            facility_id=str(row["facility_id"]) if row.get("facility_id") else None,
            is_active=bool(row["is_active"]),
        )

    def sign_in_staff(self, email: str, password: str) -> StaffSessionOut:
        auth_client = self._get_auth_client()
        try:
            res = auth_client.auth.sign_in_with_password(
                {"email": email.strip(), "password": password}
            )
        except Exception as exc:
            logger.warning("Staff sign-in attempt rejected by Supabase Auth.")
            raise CloudAuthError("INVALID_CREDENTIALS", "Invalid email or password.") from exc

        if not res.session or not res.user:
            raise CloudAuthError("INVALID_CREDENTIALS", "Invalid email or password.")

        profile = self._fetch_staff_profile(str(res.user.id))
        return StaffSessionOut(
            access_token=res.session.access_token,
            token_type="bearer",
            expires_at=res.session.expires_at,
            staff=profile,
        )

    def verify_staff_token(self, token: str) -> StaffProfileOut:
        if not token or not token.strip():
            raise CloudAuthError("MISSING_TOKEN", "Authentication token is required.")

        clean_token = token.strip()
        auth_user_id: Optional[str] = None

        if settings.supabase_jwt_secret and settings.supabase_jwt_secret.strip():
            decode_kwargs: dict[str, Any] = {
                "algorithms": ["HS256"],
                "audience": "authenticated",
                "options": {"require": ["exp", "sub", "aud"]},
            }
            if settings.expected_jwt_issuer:
                decode_kwargs["issuer"] = settings.expected_jwt_issuer

            try:
                decoded = jwt.decode(
                    clean_token,
                    settings.supabase_jwt_secret.strip(),
                    **decode_kwargs,
                )
                auth_user_id = str(decoded.get("sub") or "").strip()
            except ExpiredSignatureError as exc:
                raise CloudAuthError("TOKEN_EXPIRED", "Staff session token has expired.") from exc
            except InvalidTokenError as exc:
                raise CloudAuthError("INVALID_TOKEN", "Invalid staff session token.") from exc
        else:
            client = self._get_admin_client()
            try:
                user_resp = client.auth.get_user(clean_token)
                auth_user_id = str(user_resp.user.id) if user_resp and user_resp.user else None
            except Exception as exc:
                raise CloudAuthError(
                    "INVALID_TOKEN", "Staff session token could not be verified."
                ) from exc

        if not auth_user_id:
            raise CloudAuthError("INVALID_TOKEN", "Token subject is missing.")

        return self._fetch_staff_profile(auth_user_id)

    def doctor_has_assigned_consultation(
        self,
        doctor_profile_id: str,
        patient_id: str,
        facility_id: str,
    ) -> bool:
        if not self.is_configured():
            return False
        try:
            client = self._get_admin_client()
            resp = (
                client.table("consultations")
                .select("id")
                .eq("doctor_id", doctor_profile_id)
                .eq("patient_id", patient_id)
                .eq("facility_id", facility_id)
                .limit(1)
                .execute()
            )
            return bool(resp.data)
        except Exception:
            logger.warning("Doctor consultation verification failed.")
            return False

    def get_remote_patient_updated_at(self, patient_id: str) -> Optional[datetime]:
        client = self._get_admin_client()
        resp = (
            client.table("patients")
            .select("updated_at")
            .eq("id", patient_id)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        if not rows:
            return None
        raw_ts = rows[0].get("updated_at")
        if not raw_ts:
            return None
        return datetime.fromisoformat(str(raw_ts).replace("Z", "+00:00"))

    def upsert_patient(self, payload: dict[str, Any]) -> dict[str, Any]:
        client = self._get_admin_client()
        resp = client.table("patients").upsert(payload, on_conflict="id").execute()
        rows = resp.data or []
        if not rows:
            raise CloudSyncConfirmationError(
                "Cloud upsert returned empty confirmation; record remains unsynced."
            )
        return rows[0]

    def get_remote_report_meta(self, report_id: str) -> Optional[dict[str, Any]]:
        client = self._get_admin_client()
        resp = (
            client.table("screening_reports")
            .select("updated_at,review_status")
            .eq("id", report_id)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        if not rows:
            return None
        return rows[0]

    def upsert_screening_report(self, payload: dict[str, Any]) -> dict[str, Any]:
        client = self._get_admin_client()
        resp = (
            client.table("screening_reports").upsert(payload, on_conflict="id").execute()
        )
        rows = resp.data or []
        if not rows:
            raise CloudSyncConfirmationError(
                "Cloud report upsert returned empty confirmation; record remains unsynced."
            )
        return rows[0]

    def insert_audit_log(
        self,
        staff_user_id: Optional[str],
        action: str,
        resource_type: str,
        resource_id: Optional[str],
    ) -> None:
        if not self.is_configured():
            return
        try:
            client = self._get_admin_client()
            client.table("audit_logs").insert(
                {
                    "staff_user_id": staff_user_id,
                    "action": action,
                    "resource_type": resource_type,
                    "resource_id": resource_id,
                }
            ).execute()
        except Exception:
            logger.warning("Could not write remote audit log (non-fatal).")


_default_gateway = SupabaseCloudGateway()


def get_cloud_gateway() -> CloudGateway:
    """FastAPI dependency returning the configured cloud gateway."""
    return _default_gateway
