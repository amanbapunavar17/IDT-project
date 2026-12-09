from datetime import date, datetime, timezone
import re
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

LanguageCode = Literal["en", "kn", "hi"]
GenderOption = Literal["female", "male", "other", "prefer_not_to_say"]


def normalize_mobile_number(raw: str) -> str:
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 12 and digits.startswith("91"):
        return digits[2:]
    if len(digits) == 11 and digits.startswith("0"):
        return digits[1:]
    return digits


def calculate_age_from_dob(dob_str: str) -> Optional[int]:
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", dob_str):
        return None
    try:
        birth = date.fromisoformat(dob_str)
    except ValueError:
        return None
    today = datetime.now(timezone.utc).date()
    if birth > today:
        return None
    age = today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))
    if age < 0 or age > 125:
        return None
    return age


def ensure_utc_datetime(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class PatientConsentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    consent_given: bool
    consent_timestamp: datetime
    consent_version: str = Field(min_length=3, max_length=40)
    consent_language: LanguageCode
    consent_text_snapshot: str = Field(min_length=4, max_length=4000)

    @field_validator("consent_given")
    @classmethod
    def must_be_accepted(cls, value: bool) -> bool:
        if value is not True:
            raise ValueError("Explicit patient consent must be accepted before registration.")
        return value

    @field_validator("consent_timestamp")
    @classmethod
    def normalize_ts(cls, value: datetime) -> datetime:
        return ensure_utc_datetime(value)


class PatientCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=100)
    age_years: Optional[int] = Field(default=None, ge=0, le=125)
    date_of_birth: Optional[str] = Field(default=None, max_length=10)
    gender: GenderOption
    mobile_number: Optional[str] = Field(default=None, max_length=20)
    village_location: str = Field(min_length=2, max_length=120)
    preferred_language: LanguageCode
    consent: PatientConsentIn
    submission_key: Optional[str] = Field(default=None, min_length=4, max_length=64)
    patient_code: Optional[str] = Field(default=None, min_length=4, max_length=20)

    @field_validator("full_name", "village_location")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Field must contain at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("date_of_birth")
    @classmethod
    def validate_dob(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value.strip() == "":
            return None
        cleaned = value.strip()
        if calculate_age_from_dob(cleaned) is None:
            raise ValueError("Invalid date of birth or age outside 0-125 years.")
        return cleaned

    @field_validator("mobile_number")
    @classmethod
    def validate_mobile(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value.strip() == "":
            return None
        normalized = normalize_mobile_number(value)
        if not re.fullmatch(r"[6-9]\d{9}", normalized):
            raise ValueError("Mobile number must be a valid 10-digit Indian mobile number.")
        return normalized

    @field_validator("patient_code")
    @classmethod
    def normalize_patient_code(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value.strip() == "":
            return None
        cleaned = value.strip().upper()
        if not re.fullmatch(r"[A-Z0-9-]{4,20}", cleaned):
            raise ValueError("Patient code must contain 4-20 alphanumeric or hyphen characters.")
        return cleaned

    @model_validator(mode="after")
    def ensure_age_or_dob(self) -> "PatientCreateRequest":
        if self.age_years is None and self.date_of_birth is None:
            raise ValueError("Either age_years or date_of_birth must be provided.")
        if self.age_years is None and self.date_of_birth is not None:
            self.age_years = calculate_age_from_dob(self.date_of_birth)
        return self


class PatientConsentOut(BaseModel):
    consent_given: bool
    consent_timestamp: datetime
    consent_version: str
    consent_language: LanguageCode
    consent_text_snapshot: str


class PatientOut(BaseModel):
    id: str
    patient_code: str
    facility_id: Optional[str] = None
    full_name: str
    age_years: Optional[int]
    date_of_birth: Optional[str]
    gender: GenderOption
    mobile_number: Optional[str]
    village_location: str
    preferred_language: LanguageCode
    consent: PatientConsentOut
    created_at: datetime
    updated_at: datetime
    storage_source: str
    sync_status: str


class PatientSearchData(BaseModel):
    kind: Literal["none", "single", "multiple"]
    matches: list[PatientOut]
    normalized_query: str


class PatientEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: PatientOut


class PatientSearchEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: PatientSearchData
