from datetime import datetime, timezone

from sqlalchemy import CheckConstraint, DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class SyncOutbox(Base):
    """Durable local SQLite synchronization outbox queue (no duplicated patient PII)."""

    __tablename__ = "sync_outbox"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'syncing', 'synced', 'failed')",
            name="ck_sync_outbox_status",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    record_uuid: Mapped[str] = mapped_column(
        String(36), unique=True, nullable=False, index=True
    )
    entity_type: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    operation: Mapped[str] = mapped_column(String(20), nullable=False, default="upsert")
    facility_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    # Stores non-PII outbox metadata only; patient fields are hydrated from `patients` at upload time.
    payload_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")

    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending", index=True
    )
    retry_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_sync_attempt: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_sync_error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )


class LocalAuditLog(Base):
    """Local PII-free audit trail for sensitive staff and sync operations."""

    __tablename__ = "local_audit_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    staff_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    staff_role: Mapped[str | None] = mapped_column(String(32), nullable=True)
    facility_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(40), nullable=False)
    resource_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class RevokedToken(Base):
    """Server-side SHA-256 JWT revocation registry for immediate logout invalidation."""

    __tablename__ = "revoked_tokens"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    staff_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )
    revoked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class SyncMetadata(Base):
    """Key-value store for station synchronization metadata (e.g., last_successful_sync_at)."""

    __tablename__ = "sync_metadata"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
