"""
Real SMTP email delivery service for password reset codes and links.

If SMTP_HOST, SMTP_USERNAME, and SMTP_PASSWORD are set in backend/.env,
emails are sent in real time via SMTP. Otherwise, the caller can treat
delivery as unavailable (and in local development log/preview the token).
"""
import logging
import smtplib
import ssl
from email.message import EmailMessage
from typing import Tuple

from app.core.config import settings

logger = logging.getLogger(__name__)


def is_smtp_configured() -> bool:
    return bool(settings.SMTP_HOST and settings.SMTP_USERNAME and settings.SMTP_PASSWORD)


def send_password_reset_email(
    *,
    to_email: str,
    full_name: str | None,
    reset_code: str,
    reset_url: str,
    expires_minutes: int,
) -> Tuple[bool, str]:
    """Send a password reset email with both a 6-digit OTP code and a clickable link.

    Returns (sent, delivery_mode) where delivery_mode is 'smtp' or 'not_configured'.
    """
    if not is_smtp_configured():
        logger.warning(
            "[DEV EMAIL] SMTP not configured. Password reset for %s -> code=%s | link=%s",
            to_email,
            reset_code,
            reset_url,
        )
        return False, "not_configured"

    sender = settings.SMTP_FROM_EMAIL or settings.SMTP_USERNAME
    greeting = f"Hi {full_name}," if full_name else "Hi,"

    msg = EmailMessage()
    msg["Subject"] = f"Your HPC/HTC AI Command Center reset code: {reset_code}"
    msg["From"] = sender
    msg["To"] = to_email

    plain_body = (
        f"{greeting}\n\n"
        f"We received a request to reset your password for HPC/HTC AI Command Center.\n\n"
        f"Verification code: {reset_code}\n"
        f"Or reset directly using this link:\n{reset_url}\n\n"
        f"This code and link expire in {expires_minutes} minutes.\n"
        f"If you did not request this, you can safely ignore this email.\n"
    )
    html_body = f"""<!DOCTYPE html>
<html>
  <body style="margin:0;padding:24px;background:#020617;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e2e8f0;">
    <div style="max-width:520px;margin:0 auto;background:#0f172a;border:1px solid rgba(56,189,248,0.28);border-radius:16px;padding:32px;">
      <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#38bdf8;font-weight:700;margin-bottom:8px;">
        HPC/HTC AI Command Center
      </div>
      <h1 style="margin:0 0 12px;font-size:22px;color:#f8fafc;">Reset your password</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#cbd5e1;">
        {greeting} use the 6-digit verification code below or click the button to set a new password.
        This code expires in <strong>{expires_minutes} minutes</strong>.
      </p>
      <div style="text-align:center;background:#020617;border:1px solid rgba(56,189,248,0.35);border-radius:12px;padding:18px;margin-bottom:22px;">
        <span style="font-family:monospace;font-size:32px;font-weight:700;letter-spacing:0.3em;color:#67e8f9;">
          {reset_code}
        </span>
      </div>
      <div style="text-align:center;margin-bottom:22px;">
        <a href="{reset_url}" style="display:inline-block;background:linear-gradient(90deg,#06b6d4,#4f46e5);color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 26px;border-radius:10px;">
          Reset Password
        </a>
      </div>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
        If you didn't request a password reset, you can safely ignore this email.
      </p>
    </div>
  </body>
</html>
"""
    msg.set_content(plain_body)
    msg.add_alternative(html_body, subtype="html")

    context = ssl.create_default_context()
    if settings.SMTP_PORT == 465:
        with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, context=context, timeout=15) as server:
            server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            server.send_message(msg)
    else:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            if settings.SMTP_USE_TLS:
                server.starttls(context=context)
            server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            server.send_message(msg)

    return True, "smtp"
