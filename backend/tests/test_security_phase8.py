from fastapi.testclient import TestClient

from app.core.security import hash_password, verify_password
from app.db import init_db
from app.main import app

init_db()
client = TestClient(app)


def test_argon2id_hashing() -> None:
    hashed = hash_password("StrongPass123!")
    assert hashed.startswith("$argon2id$")
    assert verify_password("StrongPass123!", hashed) is True
    assert verify_password("WrongPass123!", hashed) is False


def test_weak_password_and_missing_terms_rejected() -> None:
    r1 = client.post(
        "/api/v1/auth/register",
        json={"email": "weak@example.com", "password": "short", "accepted_terms": True},
    )
    assert r1.status_code == 422
    assert "traceback" not in r1.text.lower()

    r2 = client.post(
        "/api/v1/auth/register",
        json={
            "email": "noterms@example.com",
            "password": "ValidPassword123",
            "accepted_terms": False,
        },
    )
    assert r2.status_code == 422


def test_register_login_watchlist_lockout_and_delete() -> None:
    email = "phase8user@example.com"
    pw = "ValidPassword123"

    # Clean up if left over from an earlier run
    login_pre = client.post("/api/v1/auth/login", json={"email": email, "password": pw})
    if login_pre.status_code == 200:
        client.delete("/api/v1/auth/me")

    # Unauthenticated watchlist rejected
    assert client.get("/api/v1/watchlist").status_code == 401

    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": pw, "accepted_terms": True},
    )
    assert reg.status_code == 201
    assert reg.json()["email"] == email

    # Watchlist CRUD
    add_r = client.post("/api/v1/watchlist", json={"symbol": "TCS.NS"})
    assert add_r.status_code == 201
    assert add_r.json()["symbol"] == "TCS.NS"
    list_r = client.get("/api/v1/watchlist")
    assert list_r.status_code == 200
    assert len(list_r.json()) == 1
    del_w = client.delete("/api/v1/watchlist/TCS.NS")
    assert del_w.status_code == 200

    # Logout then test generic error + 5 failed logins -> lockout
    client.post("/api/v1/auth/logout")
    for _ in range(5):
        bad = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "WrongPassword999"},
        )
        assert bad.status_code in (401, 429)
        if bad.status_code == 401:
            assert bad.json()["detail"] == "Invalid email or password."

    # 6th attempt triggers account lockout (429) or rate limit (429)
    locked = client.post("/api/v1/auth/login", json={"email": email, "password": pw})
    assert locked.status_code == 429
    assert "traceback" not in locked.text.lower()


def test_unhandled_generic_error_no_stack_trace() -> None:
    resp = client.get("/api/v1/stocks/BAD$SYM/overview")
    assert resp.status_code == 422
    assert "detail" in resp.json()
    assert "sqlalchemy" not in resp.text.lower()
    assert "traceback" not in resp.text.lower()


def test_seeded_owner_login_and_change_password() -> None:
    import uuid
    app.state.limiter._storage.reset()
    email = f"pwtest_{uuid.uuid4().hex[:8]}@example.com"
    pw = "ValidStartPass123!"
    new_pw = "ValidChangedPass456!"

    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": pw, "accepted_terms": True},
    )
    assert reg.status_code == 201
    assert reg.json()["email"] == email

    ch1 = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": pw, "new_password": new_pw},
    )
    assert ch1.status_code == 200
    client.post("/api/v1/auth/logout")

    # Old password rejected, new password accepted
    assert client.post("/api/v1/auth/login", json={"email": email, "password": pw}).status_code == 401
    login_r = client.post("/api/v1/auth/login", json={"email": email, "password": new_pw})
    assert login_r.status_code == 200
    assert client.delete("/api/v1/auth/me").status_code == 200
