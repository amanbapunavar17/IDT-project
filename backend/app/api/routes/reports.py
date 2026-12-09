from typing import Literal, Optional
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.core.security import (
    get_current_staff,
    require_staff_roles,
    verify_facility_access,
    verify_kiosk_device_header,
)
from app.database.connection import get_db
from app.models.report import ScreeningReport
from app.schemas.auth import StaffProfileOut
from app.schemas.report import (
    PatientHealthRecordEnvelope,
    ReportGenerateRequest,
    ReportReviewRequest,
    ScreeningReportEnvelope,
    ScreeningReportListEnvelope,
)
from app.services.patient_service import PatientNotFoundError
from app.services.report_service import (
    DuplicateReportSubmissionError,
    IncompleteScreeningError,
    ReportNotFoundError,
    ReportService,
    _to_report_out,
    render_report_printable_html,
    verify_report_session_token,
)
from app.services.supabase_service import CloudGateway, get_cloud_gateway
from app.services.sync_service import record_local_audit_log

router = APIRouter(tags=["Screening Reports & Health Records"])


def _verify_doctor_patient_assignment(
    staff: StaffProfileOut,
    *,
    patient_id: str,
    cloud: CloudGateway,
) -> None:
    if staff.role != "doctor":
        return
    if not staff.facility_id or not cloud.doctor_has_assigned_consultation(
        doctor_profile_id=staff.profile_id,
        patient_id=patient_id,
        facility_id=staff.facility_id,
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Doctors may only access records for assigned patients.",
        )


def _authorize_report_access_before_or_with_row(
    *,
    authorization: Optional[str],
    x_kiosk_session_token: Optional[str],
    lookup_fn,
    db: Session,
    cloud: CloudGateway,
    audit_action: str,
    hide_existence_for_staff_denied: bool = False,
) -> tuple[ScreeningReport, bool]:
    """
    Fail-closed dual authorization helper for single-report read/download routes.

    Security invariants:
    - Accepts ONLY `Authorization: Bearer <staff JWT>` OR `X-Kiosk-Session-Token` HTTP header.
      URL query tokens (`?session_token=`) are strictly unsupported.
    - Rejects unauthenticated requests (401) or invalid staff JWTs (401) BEFORE report lookup
      so existence of arbitrary report codes/IDs cannot be enumerated.
    - Kiosk header callers receive identical 401 responses whether the report does not exist
      or the token is invalid/expired/mismatched.
    - Optionally hides existence (uniform 404) when an authorized staff caller lacks facility
      or consultation scope on code-based lookup.
    """
    if authorization:
        staff = get_current_staff(authorization=authorization, db=db, cloud=cloud)
        try:
            row = lookup_fn()
        except ReportNotFoundError as exc:
            detail = (
                "Screening report not found or access denied."
                if hide_existence_for_staff_denied
                else str(exc)
            )
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detail) from exc

        try:
            verify_facility_access(staff, row.facility_id)
            _verify_doctor_patient_assignment(staff, patient_id=row.patient_id, cloud=cloud)
        except HTTPException as exc:
            if hide_existence_for_staff_denied and exc.status_code == status.HTTP_403_FORBIDDEN:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Screening report not found or access denied.",
                ) from exc
            raise

        record_local_audit_log(
            db,
            action=audit_action,
            resource_type="screening_report",
            resource_id=row.id,
            staff=staff,
        )
        return row, False

    if x_kiosk_session_token and x_kiosk_session_token.strip():
        try:
            row = lookup_fn()
        except ReportNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication or valid kiosk session header token is required.",
            ) from exc

        if verify_report_session_token(row.id, row.patient_id, x_kiosk_session_token):
            return row, True

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication or valid kiosk session header token is required.",
    )


@router.post(
    "/api/reports/generate",
    response_model=ScreeningReportEnvelope,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_kiosk_device_header)],
)
def generate_screening_report(
    payload: ReportGenerateRequest,
    db: Session = Depends(get_db),
) -> ScreeningReportEnvelope:
    """Assemble and persist an idempotent screening report for a completed symptom assessment."""
    service = ReportService(db)
    try:
        report, _created = service.generate_report(payload)
        return ScreeningReportEnvelope(data=report)
    except PatientNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except IncompleteScreeningError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except DuplicateReportSubmissionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get("/api/reports/facility/list", response_model=ScreeningReportListEnvelope)
def list_facility_reports(
    limit: int = Query(default=25, ge=1, le=100),
    staff: StaffProfileOut = Depends(
        require_staff_roles("admin", "healthcare_worker", "doctor")
    ),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> ScreeningReportListEnvelope:
    """List screening reports scoped strictly to the signed-in staff facility."""
    is_global_admin = staff.role == "admin" and staff.facility_id is None
    if not is_global_admin and staff.facility_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Non-global staff account is missing an assigned facility.",
        )

    service = ReportService(db)
    reports = service.list_facility_reports(
        facility_id=staff.facility_id,
        unscoped_global=is_global_admin,
        limit=limit,
    )
    if staff.role == "doctor":
        reports = [
            item
            for item in reports
            if staff.facility_id
            and cloud.doctor_has_assigned_consultation(
                doctor_profile_id=staff.profile_id,
                patient_id=item.patient_id,
                facility_id=staff.facility_id,
            )
        ]
    return ScreeningReportListEnvelope(data=reports)


def _lookup_report_by_id(
    service: ReportService, report_id: str, *, is_staff: bool
) -> ScreeningReport:
    try:
        parsed_uuid = str(uuid.UUID(report_id.strip()))
    except ValueError as exc:
        if is_staff:
            raise HTTPException(status_code=422, detail="Invalid report UUID format.") from exc
        raise ReportNotFoundError("Screening report not found.") from exc
    return service.get_report_row(parsed_uuid)


@router.get("/api/reports/by-code/{report_code}", response_model=ScreeningReportEnvelope)
def get_report_by_code(
    report_code: str,
    authorization: Optional[str] = Header(default=None),
    x_kiosk_session_token: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> ScreeningReportEnvelope:
    service = ReportService(db)
    row, include_tok = _authorize_report_access_before_or_with_row(
        authorization=authorization,
        x_kiosk_session_token=x_kiosk_session_token,
        lookup_fn=lambda: service.get_report_by_code(report_code),
        db=db,
        cloud=cloud,
        audit_action="SCREENING_REPORT_VIEWED_BY_CODE",
        hide_existence_for_staff_denied=True,
    )
    return ScreeningReportEnvelope(
        data=_to_report_out(row, include_session_token=include_tok)
    )


@router.get("/api/reports/{report_id}", response_model=ScreeningReportEnvelope)
def get_report_by_id(
    report_id: str,
    authorization: Optional[str] = Header(default=None),
    x_kiosk_session_token: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> ScreeningReportEnvelope:
    service = ReportService(db)
    row, include_tok = _authorize_report_access_before_or_with_row(
        authorization=authorization,
        x_kiosk_session_token=x_kiosk_session_token,
        lookup_fn=lambda: _lookup_report_by_id(
            service, report_id, is_staff=bool(authorization)
        ),
        db=db,
        cloud=cloud,
        audit_action="SCREENING_REPORT_VIEWED",
    )
    return ScreeningReportEnvelope(
        data=_to_report_out(row, include_session_token=include_tok)
    )


@router.get("/api/reports/{report_id}/download")
def download_screening_report(
    report_id: str,
    format: Literal["json", "html"] = Query(default="json"),
    authorization: Optional[str] = Header(default=None),
    x_kiosk_session_token: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> Response:
    service = ReportService(db)
    row, _include_tok = _authorize_report_access_before_or_with_row(
        authorization=authorization,
        x_kiosk_session_token=x_kiosk_session_token,
        lookup_fn=lambda: _lookup_report_by_id(
            service, report_id, is_staff=bool(authorization)
        ),
        db=db,
        cloud=cloud,
        audit_action="SCREENING_REPORT_DOWNLOADED",
    )

    out = _to_report_out(row, include_session_token=False)
    filename_base = out.report_code.lower()

    if format == "html":
        html_body = render_report_printable_html(out)
        return Response(
            content=html_body,
            media_type="text/html; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{filename_base}.html"'
            },
        )

    json_body = out.model_dump_json(indent=2)
    return Response(
        content=json_body,
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename_base}.json"'},
    )


@router.post("/api/reports/{report_id}/review", response_model=ScreeningReportEnvelope)
def review_screening_report(
    report_id: str,
    payload: ReportReviewRequest,
    staff: StaffProfileOut = Depends(
        require_staff_roles("admin", "healthcare_worker", "doctor")
    ),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> ScreeningReportEnvelope:
    """Staff-only review endpoint recording review status, comments, and follow-up advice."""
    try:
        parsed_uuid = str(uuid.UUID(report_id.strip()))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid report UUID format.") from exc

    service = ReportService(db)
    try:
        row = service.get_report_row(parsed_uuid)
    except ReportNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    verify_facility_access(staff, row.facility_id)
    _verify_doctor_patient_assignment(staff, patient_id=row.patient_id, cloud=cloud)

    updated = service.review_report(parsed_uuid, payload, staff=staff)
    return ScreeningReportEnvelope(data=updated)


@router.get("/api/patients/{patient_id}/reports", response_model=ScreeningReportListEnvelope)
def list_patient_reports(
    patient_id: str,
    limit: int = Query(default=25, ge=1, le=100),
    staff: StaffProfileOut = Depends(
        require_staff_roles("admin", "healthcare_worker", "doctor")
    ),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> ScreeningReportListEnvelope:
    """List a patient's historical screening reports (authenticated staff & facility isolation enforced)."""
    try:
        parsed_uuid = str(uuid.UUID(patient_id.strip()))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid patient UUID format.") from exc

    service = ReportService(db)
    try:
        patient = service.verify_patient_exists(parsed_uuid)
    except PatientNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    verify_facility_access(staff, patient.facility_id)
    _verify_doctor_patient_assignment(staff, patient_id=patient.id, cloud=cloud)

    reports = service.list_patient_reports(parsed_uuid, limit=limit)
    return ScreeningReportListEnvelope(data=reports)


@router.get(
    "/api/patients/{patient_id}/health-record",
    response_model=PatientHealthRecordEnvelope,
)
def get_patient_health_record(
    patient_id: str,
    staff: StaffProfileOut = Depends(
        require_staff_roles("admin", "healthcare_worker", "doctor")
    ),
    db: Session = Depends(get_db),
    cloud: CloudGateway = Depends(get_cloud_gateway),
) -> PatientHealthRecordEnvelope:
    """Return chronological patient health record for authorized staff."""
    try:
        parsed_uuid = str(uuid.UUID(patient_id.strip()))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid patient UUID format.") from exc

    service = ReportService(db)
    try:
        patient = service.verify_patient_exists(parsed_uuid)
    except PatientNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    verify_facility_access(staff, patient.facility_id)
    _verify_doctor_patient_assignment(staff, patient_id=patient.id, cloud=cloud)

    record = service.build_patient_health_record(parsed_uuid, staff=staff)
    return PatientHealthRecordEnvelope(data=record)
