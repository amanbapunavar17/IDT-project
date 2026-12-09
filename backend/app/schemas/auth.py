from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

StaffRole = Literal["admin", "healthcare_worker", "doctor"]


class StaffLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=6, max_length=128)


class StaffProfileOut(BaseModel):
    auth_user_id: str
    profile_id: str
    full_name: str
    role: StaffRole
    facility_id: Optional[str] = None
    is_active: bool = True


class StaffSessionOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_at: Optional[int] = None
    staff: StaffProfileOut


class StaffLoginEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: StaffSessionOut


class StaffProfileEnvelope(BaseModel):
    status: Literal["success"] = "success"
    data: StaffProfileOut
