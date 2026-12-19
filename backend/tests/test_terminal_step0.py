from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.security import create_access_token, hash_password
from app.db import SessionLocal, init_db
from app.main import app
from app.models.terminal import AuditLog, FeatureFlag
from app.models.user import User

client = TestClient(app)


def _create_user(role: str = "public") -> tuple[int, str]:
    init_db()
    email = f"term_{uuid.uuid4().hex[:10]}@example.com"
    db = SessionLocal()
    try:
        u = User(email=email, password_hash=hash_password("StrongPass123!"), role=role)
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id, email
    finally:
        db.close()


def _cleanup_user(user_id: int) -> None:
    db = SessionLocal()
    try:
        db.query(AuditLog).filter(AuditLog.actor_user_id == user_id).delete()
        db.query(User).filter(User.id == user_id).delete()
        db.commit()
    finally:
        db.close()


def test_enable_scheduler_defaults_false_for_render_free():
    settings = get_settings()
    assert settings.enable_scheduler is False


def test_csp_allows_binance_websocket():
    resp = client.get("/api/v1/terminal/health")
    assert resp.status_code == 200
    csp = resp.headers.get("content-security-policy", "")
    assert "wss://stream.binance.com:9443" in csp


def test_no_token_returns_401_on_protected_and_admin_routes():
    init_db()
    assert client.get("/api/v1/terminal/admin/flags").status_code == 401
    assert client.get("/api/v1/terminal/admin/users").status_code == 401
    assert client.get("/api/v1/terminal/protected/patterns-check").status_code == 401


def test_public_user_blocked_from_admin_routes():
    uid, _ = _create_user(role="public")
    try:
        token = create_access_token(uid)
        resp = client.get(
            "/api/v1/terminal/admin/flags",
            cookies={"naradmuni_session": token},
        )
        assert resp.status_code == 403
    finally:
        _cleanup_user(uid)


def test_flag_toggle_changes_public_behavior_and_writes_audit_log():
    admin_id, _ = _create_user(role="admin")
    pub_id, _ = _create_user(role="public")
    db = SessionLocal()
    try:
        admin_tok = create_access_token(admin_id)
        pub_tok = create_access_token(pub_id)

        # Ensure patterns_basic starts enabled
        flag = db.query(FeatureFlag).filter(FeatureFlag.feature_key == "patterns_basic").first()
        assert flag is not None
        orig_enabled = flag.enabled_for_public
        orig_anon = flag.allow_anonymous

        # Forged cross-site Origin must be blocked (403)
        forged = client.put(
            "/api/v1/terminal/admin/flags/patterns_basic",
            json={"enabled_for_public": False},
            headers={"Origin": "https://evil.example"},
            cookies={"naradmuni_session": admin_tok},
        )
        assert forged.status_code == 403

        # Allowed Origin succeeds
        disable_resp = client.put(
            "/api/v1/terminal/admin/flags/patterns_basic",
            json={"enabled_for_public": False},
            headers={"Origin": "http://localhost:3000"},
            cookies={"naradmuni_session": admin_tok},
        )
        assert disable_resp.status_code == 200
        assert disable_resp.json()["enabled_for_public"] is False

        # Public gets 403, admin gets 200 immediately
        pub_resp = client.get(
            "/api/v1/terminal/protected/patterns-check",
            cookies={"naradmuni_session": pub_tok},
        )
        assert pub_resp.status_code == 403

        adm_resp = client.get(
            "/api/v1/terminal/protected/patterns-check",
            cookies={"naradmuni_session": admin_tok},
        )
        assert adm_resp.status_code == 200

        # Audit log recorded
        log_row = (
            db.query(AuditLog)
            .filter(
                AuditLog.actor_user_id == admin_id,
                AuditLog.action == "feature_flag.updated",
                AuditLog.target_id == "patterns_basic",
            )
            .first()
        )
        assert log_row is not None

        # Restore original flag state
        client.put(
            "/api/v1/terminal/admin/flags/patterns_basic",
            json={"enabled_for_public": orig_enabled, "allow_anonymous": orig_anon},
            headers={"Origin": "http://localhost:3000"},
            cookies={"naradmuni_session": admin_tok},
        )
    finally:
        db.close()
        _cleanup_user(admin_id)
        _cleanup_user(pub_id)
