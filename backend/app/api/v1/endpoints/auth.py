from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.schemas.user import (
    AuthConfigOut,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    GoogleAuthRequest,
    ResetPasswordRequest,
    ResetPasswordResponse,
    Token,
    UserCreate,
    UserLogin,
    UserOut,
    VerifyResetCodeRequest,
    VerifyResetCodeResponse,
)
from app.services.auth_service import (
    authenticate_or_create_google_user,
    authenticate_user,
    create_password_reset_token,
    issue_token,
    register_user,
    reset_password_with_token_or_code,
    verify_google_id_token,
    verify_reset_code,
)
from app.services.email_service import is_smtp_configured, send_password_reset_email

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/config", response_model=AuthConfigOut)
def get_auth_config():
    """Return non-secret auth capabilities for the login UI."""
    return AuthConfigOut(
        google_enabled=bool(settings.GOOGLE_CLIENT_ID),
        google_client_id=settings.GOOGLE_CLIENT_ID or None,
        smtp_enabled=is_smtp_configured(),
        reset_expire_minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES,
    )


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(data: UserCreate, db: Session = Depends(get_db)):
    try:
        user = register_user(db, data)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return user


@router.post("/login", response_model=Token)
def login(data: UserLogin, db: Session = Depends(get_db)):
    user = authenticate_user(db, data.email, data.password)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    return Token(access_token=issue_token(user), email=user.email, full_name=user.full_name)


@router.post("/google", response_model=Token)
async def google_login(data: GoogleAuthRequest, db: Session = Depends(get_db)):
    """Verify a real Google Identity Services ID token and issue a platform JWT."""
    try:
        payload = await verify_google_id_token(data.credential)
        user = authenticate_or_create_google_user(db, payload)
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to verify Google token: {exc}",
        )
    return Token(access_token=issue_token(user), email=user.email, full_name=user.full_name)


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(data: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Generate a single-use reset link and 6-digit OTP code; send via SMTP when configured."""
    expires_seconds = settings.PASSWORD_RESET_EXPIRE_MINUTES * 60
    created = create_password_reset_token(db, data.email)
    smtp_ready = is_smtp_configured()
    is_dev = settings.ENV.lower() == "development" and settings.DEBUG

    generic_message = (
        "If an account exists for that email, a 6-digit verification code and reset link have been sent."
    )

    if not created:
        return ForgotPasswordResponse(
            message=generic_message,
            email_sent=False,
            delivery_mode="smtp" if smtp_ready else "dev_preview",
            expires_in_seconds=expires_seconds,
        )

    user, raw_token, raw_code, expires_seconds = created
    reset_url = f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={raw_token}"

    sent = False
    delivery_mode = "dev_preview"
    if smtp_ready:
        try:
            sent, delivery_mode = send_password_reset_email(
                to_email=user.email,
                full_name=user.full_name,
                reset_code=raw_code,
                reset_url=reset_url,
                expires_minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES,
            )
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Failed to send password reset email: {exc}",
            )

    if is_dev and not sent:
        return ForgotPasswordResponse(
            message=(
                "Reset code generated. SMTP is not configured locally, so your code and link "
                "are shown below for instant testing."
            ),
            email_sent=False,
            delivery_mode="dev_preview",
            expires_in_seconds=expires_seconds,
            dev_reset_code=raw_code,
            dev_reset_url=reset_url,
        )

    return ForgotPasswordResponse(
        message=generic_message,
        email_sent=sent,
        delivery_mode=delivery_mode,
        expires_in_seconds=expires_seconds,
    )


@router.post("/verify-reset-code", response_model=VerifyResetCodeResponse)
def verify_password_reset_code(data: VerifyResetCodeRequest, db: Session = Depends(get_db)):
    if not verify_reset_code(db, data.email, data.code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code",
        )
    return VerifyResetCodeResponse(valid=True, message="Code verified")


@router.post("/reset-password", response_model=ResetPasswordResponse)
def reset_password(data: ResetPasswordRequest, db: Session = Depends(get_db)):
    try:
        user = reset_password_with_token_or_code(
            db,
            new_password=data.new_password,
            token=data.token,
            email=data.email,
            code=data.code,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return ResetPasswordResponse(message="Password updated successfully. You can now sign in.", email=user.email)
