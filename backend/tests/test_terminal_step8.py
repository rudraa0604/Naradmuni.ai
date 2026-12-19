from __future__ import annotations

import json
import uuid

from fastapi.testclient import TestClient

from app.core.security import create_access_token, hash_password
from app.db import SessionLocal, init_db
from app.main import app
from app.models.terminal import AuditLog
from app.models.user import User
from app.terminal.data.router import data_router

client = TestClient(app)


def _create_user(role: str) -> int:
    init_db()
    email = f"adm8_{uuid.uuid4().hex[:10]}@example.com"
    db = SessionLocal()
    try:
        u = User(email=email, password_hash=hash_password("StrongPass123!"), role=role)
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _cleanup(uid: int) -> None:
    db = SessionLocal()
    try:
        db.query(AuditLog).filter(AuditLog.actor_user_id == uid).delete()
        db.query(User).filter(User.id == uid).delete()
        db.commit()
    finally:
        db.close()


def test_only_admin_reaches_step8_routes():
    pub_id = _create_user("public")
    try:
        tok = create_access_token(pub_id)
        assert client.get("/api/v1/terminal/admin/strategies").status_code == 401
        assert client.get("/api/v1/terminal/admin/strategies", cookies={"naradmuni_session": tok}).status_code == 403
        assert client.get("/api/v1/terminal/admin/export", cookies={"naradmuni_session": tok}).status_code == 403
    finally:
        _cleanup(pub_id)


def test_strategy_publish_force_failover_and_safe_export():
    adm_id = _create_user("admin")
    try:
        tok = create_access_token(adm_id)
        headers = {"Origin": "http://localhost:3000"}

        # Publish toggle changes public list immediately
        pub_before = client.get("/api/v1/terminal/backtest/strategies").json()["items"]
        assert not any(s["id"] == "vwap_reversion" for s in pub_before)

        upd = client.put(
            "/api/v1/terminal/admin/strategies/vwap_reversion/publish",
            json={"public_approved": True},
            headers=headers,
            cookies={"naradmuni_session": tok},
        )
        assert upd.status_code == 200
        pub_after = client.get("/api/v1/terminal/backtest/strategies").json()["items"]
        assert any(s["id"] == "vwap_reversion" for s in pub_after)

        # Restore private
        client.put(
            "/api/v1/terminal/admin/strategies/vwap_reversion/publish",
            json={"public_approved": False},
            headers=headers,
            cookies={"naradmuni_session": tok},
        )

        # Force failover test opens circuit breaker
        ff = client.post(
            "/api/v1/terminal/admin/providers/force-failover",
            json={"provider_name": "binance", "cooldown_seconds": 30},
            headers=headers,
            cookies={"naradmuni_session": tok},
        )
        assert ff.status_code == 200
        assert data_router.states["binance"].is_circuit_open() is True
        # Restore binance circuit immediately
        data_router.states["binance"].circuit_open_until = 0.0
        data_router.states["binance"].last_error = None

        # Safe export contains NO password hashes or secrets
        exp = client.get("/api/v1/terminal/admin/export", cookies={"naradmuni_session": tok})
        assert exp.status_code == 200
        raw = json.dumps(exp.json()).lower()
        assert "password_hash" not in raw
        assert "jwt_secret" not in raw
        assert "api_key" not in raw
    finally:
        _cleanup(adm_id)
