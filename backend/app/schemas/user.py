from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class UserCreate(BaseModel):
    email: EmailStr
    password: str
    full_name: Optional[str] = None


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: int
    email: EmailStr
    full_name: Optional[str] = None
    is_admin: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    email: Optional[EmailStr] = None
    full_name: Optional[str] = None


class AuthConfigOut(BaseModel):
    google_enabled: bool
    google_client_id: Optional[str] = None
    smtp_enabled: bool
    reset_expire_minutes: int


class GoogleAuthRequest(BaseModel):
    credential: str = Field(..., min_length=20)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ForgotPasswordResponse(BaseModel):
    message: str
    email_sent: bool
    delivery_mode: str
    expires_in_seconds: int
    dev_reset_code: Optional[str] = None
    dev_reset_url: Optional[str] = None


class VerifyResetCodeRequest(BaseModel):
    email: EmailStr
    code: str = Field(..., min_length=6, max_length=6)


class VerifyResetCodeResponse(BaseModel):
    valid: bool
    message: str


class ResetPasswordRequest(BaseModel):
    new_password: str = Field(..., min_length=8, max_length=128)
    token: Optional[str] = None
    email: Optional[EmailStr] = None
    code: Optional[str] = Field(default=None, min_length=6, max_length=6)


class ResetPasswordResponse(BaseModel):
    message: str
    email: Optional[EmailStr] = None
