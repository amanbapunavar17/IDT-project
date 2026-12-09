from datetime import datetime
from typing import List, Literal, Optional
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

GuidanceReviewStatus = Literal["draft", "approved", "revoked"]


class CareGuidanceCreateRequest(BaseModel):
    """Clinician-authored care guidance / prescription approval payload (doctors only)."""

    model_config = ConfigDict(extra="forbid")

    patient_id: str
    report_id: Optional[str] = None
    clinician_approved: bool = True
    approved_recommendation: str = Field(min_length=4, max_length=1500)
    medicine_name: Optional[str] = Field(default=None, max_length=200)
    prescribed_dosage: Optional[str] = Field(default=None, max_length=200)
    prescribed_duration: Optional[str] = Field(default=None, max_length=200)
    allergy_review_completed: bool = False
    contraindication_review_completed: bool = False
    review_status: GuidanceReviewStatus = "approved"

    @field_validator("patient_id")
    @classmethod
    def validate_patient_uuid(cls, value: str) -> str:
        return str(uuid.UUID(value.strip()))

    @field_validator("report_id")
    @classmethod
    def validate_report_uuid(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not value.strip():
            return None
        return str(uuid.UUID(value.strip()))

    @field_validator(
        "approved_recommendation",
        "medicine_name",
        "prescribed_dosage",
        "prescribed_duration",
    )
    @classmethod
    def clean_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def validate_medicine_safety(self) -> "CareGuidanceCreateRequest":
        has_med_fields = any(
            [self.medicine_name, self.prescribed_dosage, self.prescribed_duration]
        )
        if has_med_fields:
            if not self.medicine_name:
                raise ValueError(
                    "medicine_name is required when dosage or duration is specified."
                )
            if not (self.allergy_review_completed and self.contraindication_review_completed):
                raise ValueError(
                    "Both allergy_review_completed and contraindication_review_completed must be "
                    "confirmed true before attaching any clinician-prescribed medicine."
                )
        return self


class CareGuidanceOut(BaseModel):
    guidance_id: str
    patient_id: str
    report_id: Optional[str] = None
    facility_id: Optional[str] = None
    clinician_staff_id: str
    clinician_name: str
    clinician_role: Literal["doctor"]
    clinician_approved: bool
    approved_recommendation: str
    medicine_name: Optional[str] = None
    prescribed_dosage: Optional[str] = None
    prescribed_duration: Optional[str] = None
    allergy_review_completed: bool
    contraindication_review_completed: bool
    prescribed_at: datetime
    review_status: GuidanceReviewStatus
    created_at: datetime
    updated_at: datetime


class CareGuidanceEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: CareGuidanceOut


class CareGuidanceListEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: List[CareGuidanceOut]
