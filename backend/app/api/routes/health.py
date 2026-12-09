from datetime import datetime, timezone

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import logger
from app.database.connection import check_db_connection, get_db
from app.services.supabase_service import CloudGateway, get_cloud_gateway

router = APIRouter(prefix="/api", tags=["Health"])


@router.get("/health")
def get_health(
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
):
    """Return backend, local SQLite, and Supabase cloud health without exposing secrets."""
    timestamp = datetime.now(timezone.utc).isoformat()
    cloud_health = cloud.check_health()

    try:
        check_db_connection(db)
        return {
            "status": "ok",
            "app": settings.app_name,
            "environment": settings.app_env,
            "device_id": settings.device_id,
            "database": {
                "status": "connected",
                "engine": "sqlite",
            },
            "cloud": cloud_health,
            "timestamp": timestamp,
        }
    except Exception:
        logger.error("Health check failed: SQLite connection check threw an exception.")
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "degraded",
                "app": settings.app_name,
                "environment": settings.app_env,
                "device_id": settings.device_id,
                "database": {
                    "status": "unavailable",
                    "engine": "sqlite",
                },
                "cloud": cloud_health,
                "timestamp": timestamp,
            },
        )
