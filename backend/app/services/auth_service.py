import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, hash_password, verify_password
from app.models.password_reset import PasswordResetToken
from app.models.user import User
from app.schemas.user import UserCreate

GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
ALLOWED_GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def register_user(db: Session, data: UserCreate) -> User:
    normalized_email = data.email.strip().lower()
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise ValueError("A user with this email already exists")

    is_first_user = db.query(User).count() == 0
    user = User(
        email=normalized_email,
        hashed_password=hash_password(data.password),
        full_name=data.full_name,
        is_admin=is_first_user,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def authenticate_user(db: Session, email: str, password: str) -> Optional[User]:
    normalized_email = email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user:
        user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(password, user.hashed_password):
        return None
    return user


def issue_token(user: User) -> str:
    return create_access_token(subject=user.email)


async def verify_google_id_token(credential: str) -> Dict[str, str]:
    """Verify a real Google Identity Services ID token via Google's tokeninfo endpoint.

    Enforces configured GOOGLE_CLIENT_ID audience, issuer, and verified email.
    """
    if not settings.GOOGLE_CLIENT_ID:
        raise RuntimeError(
            "Google Sign-In is not configured on the server. "
            "Set GOOGLE_CLIENT_ID in backend/.env and NEXT_PUBLIC_GOOGLE_CLIENT_ID in frontend/.env.local."
        )

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(GOOGLE_TOKENINFO_URL, params={"id_token": credential})

    if resp.status_code != 200:
        raise ValueError("Invalid or expired Google credential")

    payload = resp.json()
    if payload.get("aud") != settings.GOOGLE_CLIENT_ID:
        raise ValueError("Google token audience mismatch")
    if payload.get("iss") not in ALLOWED_GOOGLE_ISSUERS:
        raise ValueError("Invalid Google token issuer")
    if str(payload.get("email_verified", "")).lower() != "true":
        raise ValueError("Google account email is not verified")
    if not payload.get("email"):
        raise ValueError("Google token did not include an email address")

    return payload


def authenticate_or_create_google_user(db: Session, google_payload: Dict[str, str]) -> User:
    email = google_payload["email"].strip().lower()
    full_name = google_payload.get("name") or google_payload.get("given_name") or email.split("@")[0]

    user = db.query(User).filter(User.email == email).first()
    if user:
        if not user.is_active:
            raise ValueError("This account is disabled")
        if not user.full_name and full_name:
            user.full_name = full_name
            db.commit()
            db.refresh(user)
        return user

    is_first_user = db.query(User).count() == 0
    # Unusable CSPRNG password for Google-only accounts (users can still set one via Forgot Password)
    random_secret = secrets.token_urlsafe(32)
    user = User(
        email=email,
        hashed_password=hash_password(random_secret),
        full_name=full_name,
        is_admin=is_first_user,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def create_password_reset_token(db: Session, email: str) -> Optional[Tuple[User, str, str, int]]:
    """Create a cryptographically secure, single-use reset token and 6-digit OTP.

    Returns (user, raw_token, raw_code, expires_in_seconds), or None if no user matches.
    """
    normalized_email = email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user:
        user = db.query(User).filter(User.email == email).first()
    if not user or not user.is_active:
        return None

    now = _utcnow()
    # Invalidate any previously issued unused tokens for this user
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
    ).update({"used_at": now})

    raw_token = secrets.token_urlsafe(32)
    raw_code = f"{secrets.randbelow(1_000_000):06d}"
    expires_minutes = settings.PASSWORD_RESET_EXPIRE_MINUTES
    expires_at = now + timedelta(minutes=expires_minutes)

    record = PasswordResetToken(
        user_id=user.id,
        token_hash=_sha256(raw_token),
        code_hash=_sha256(f"{user.id}:{raw_code}"),
        expires_at=expires_at,
    )
    db.add(record)
    db.commit()
    return user, raw_token, raw_code, expires_minutes * 60


def _get_valid_token_by_code(db: Session, email: str, code: str) -> Optional[Tuple[User, PasswordResetToken]]:
    normalized_email = email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user:
        user = db.query(User).filter(User.email == email).first()
    if not user or not user.is_active:
        return None

    now = _utcnow()
    candidates = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > now,
        )
        .order_by(PasswordResetToken.created_at.desc())
        .all()
    )
    expected_hash = _sha256(f"{user.id}:{code.strip()}")
    for rec in candidates:
        if hmac.compare_digest(rec.code_hash, expected_hash):
            return user, rec
    return None


def verify_reset_code(db: Session, email: str, code: str) -> bool:
    return _get_valid_token_by_code(db, email, code) is not None


def reset_password_with_token_or_code(
    db: Session,
    *,
    new_password: str,
    token: Optional[str] = None,
    email: Optional[str] = None,
    code: Optional[str] = None,
) -> User:
    now = _utcnow()
    user: Optional[User] = None
    record: Optional[PasswordResetToken] = None

    if token:
        token_hash = _sha256(token.strip())
        record = (
            db.query(PasswordResetToken)
            .filter(
                PasswordResetToken.token_hash == token_hash,
                PasswordResetToken.used_at.is_(None),
                PasswordResetToken.expires_at > now,
            )
            .first()
        )
        if record:
            user = db.query(User).filter(User.id == record.user_id, User.is_active.is_(True)).first()
    elif email and code:
        match = _get_valid_token_by_code(db, email, code)
        if match:
            user, record = match
    else:
        raise ValueError("Provide either a reset token or both email and verification code")

    if not user or not record:
        raise ValueError("Invalid or expired reset code or link")

    user.hashed_password = hash_password(new_password)
    record.used_at = now
    # Invalidate any remaining unused tokens for this user
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
    ).update({"used_at": now})

    db.commit()
    db.refresh(user)
    return user
