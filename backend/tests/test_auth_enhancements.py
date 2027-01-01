from urllib.parse import parse_qs, urlparse

from app.core.config import settings
from app.services import auth_service


def test_auth_config_endpoint(client):
    resp = client.get("/api/v1/auth/config")
    assert resp.status_code == 200
    body = resp.json()
    assert "google_enabled" in body
    assert "smtp_enabled" in body
    assert body["reset_expire_minutes"] == settings.PASSWORD_RESET_EXPIRE_MINUTES


def test_forgot_password_otp_and_reset_flow(client, monkeypatch):
    monkeypatch.setattr(settings, "ENV", "development")
    monkeypatch.setattr(settings, "DEBUG", True)
    monkeypatch.setattr(settings, "SMTP_HOST", "")

    client.post(
        "/api/v1/auth/register",
        json={"email": "resetuser@example.com", "password": "oldpassword123", "full_name": "Reset User"},
    )

    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "resetuser@example.com"})
    assert forgot.status_code == 200
    data = forgot.json()
    assert data["dev_reset_code"] is not None
    assert len(data["dev_reset_code"]) == 6
    code = data["dev_reset_code"]

    # Wrong code fails
    bad = client.post("/api/v1/auth/verify-reset-code", json={"email": "resetuser@example.com", "code": "000000"})
    assert bad.status_code == 400 or code == "000000"

    # Right code passes
    ok = client.post("/api/v1/auth/verify-reset-code", json={"email": "resetuser@example.com", "code": code})
    assert ok.status_code == 200
    assert ok.json()["valid"] is True

    # Reset password with OTP
    reset = client.post(
        "/api/v1/auth/reset-password",
        json={"email": "resetuser@example.com", "code": code, "new_password": "newpassword456"},
    )
    assert reset.status_code == 200

    # Old password rejected, new password succeeds
    old_login = client.post(
        "/api/v1/auth/login",
        json={"email": "resetuser@example.com", "password": "oldpassword123"},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "resetuser@example.com", "password": "newpassword456"},
    )
    assert new_login.status_code == 200
    assert "access_token" in new_login.json()

    # OTP cannot be reused
    reuse = client.post(
        "/api/v1/auth/reset-password",
        json={"email": "resetuser@example.com", "code": code, "new_password": "anotherpassword789"},
    )
    assert reuse.status_code == 400


def test_forgot_password_token_link_flow(client, monkeypatch):
    monkeypatch.setattr(settings, "ENV", "development")
    monkeypatch.setattr(settings, "DEBUG", True)
    monkeypatch.setattr(settings, "SMTP_HOST", "")

    client.post(
        "/api/v1/auth/register",
        json={"email": "linkuser@example.com", "password": "oldpassword123"},
    )

    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "linkuser@example.com"})
    assert forgot.status_code == 200
    reset_url = forgot.json()["dev_reset_url"]
    token = parse_qs(urlparse(reset_url).query)["token"][0]

    reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "brandnewpassword123"},
    )
    assert reset.status_code == 200

    # Token is single-use
    reuse = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "shouldfailpassword123"},
    )
    assert reuse.status_code == 400

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "linkuser@example.com", "password": "brandnewpassword123"},
    )
    assert login.status_code == 200


def test_google_login_unconfigured_returns_503(client, monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")
    resp = client.post("/api/v1/auth/google", json={"credential": "x" * 30})
    assert resp.status_code == 503


def test_google_login_verified_token_creates_user_and_issues_jwt(client, monkeypatch):
    async def fake_verify(credential: str):
        assert credential == "valid-google-id-token-placeholder"
        return {
            "email": "googleuser@example.com",
            "name": "Google User",
            "email_verified": "true",
        }

    monkeypatch.setattr(auth_service, "verify_google_id_token", fake_verify)
    # Patch the symbol imported in the endpoint module as well
    from app.api.v1.endpoints import auth as auth_endpoint

    monkeypatch.setattr(auth_endpoint, "verify_google_id_token", fake_verify)

    resp = client.post("/api/v1/auth/google", json={"credential": "valid-google-id-token-placeholder"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["email"] == "googleuser@example.com"
    assert body["full_name"] == "Google User"
    assert body["access_token"]

    # Subsequent login returns a token for the same account
    resp2 = client.post("/api/v1/auth/google", json={"credential": "valid-google-id-token-placeholder"})
    assert resp2.status_code == 200
    assert resp2.json()["email"] == "googleuser@example.com"
