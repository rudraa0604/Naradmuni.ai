from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.core.security import create_access_token, hash_password
from app.db import SessionLocal, init_db
from app.main import app
from app.models.terminal import TerminalDrawing
from app.models.user import User

client = TestClient(app)


def _create_user() -> int:
    init_db()
    email = f"draw_{uuid.uuid4().hex[:10]}@example.com"
    db = SessionLocal()
    try:
        u = User(email=email, password_hash=hash_password("StrongPass123!"), role="public")
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _cleanup_user(uid: int) -> None:
    db = SessionLocal()
    try:
        db.query(TerminalDrawing).filter(TerminalDrawing.user_id == uid).delete()
        db.query(User).filter(User.id == uid).delete()
        db.commit()
    finally:
        db.close()


def test_drawings_require_auth():
    assert client.get("/api/v1/terminal/data/drawings?symbol=RELIANCE.NS").status_code == 401
    assert client.post(
        "/api/v1/terminal/data/drawings",
        json={"symbol": "RELIANCE.NS", "tool": "hline", "payload": {"y1": 0.5}},
    ).status_code == 401


def test_drawings_crud_per_user_and_symbol():
    u1 = _create_user()
    u2 = _create_user()
    try:
        tok1 = create_access_token(u1)
        tok2 = create_access_token(u2)

        # Create drawing for u1
        created = client.post(
            "/api/v1/terminal/data/drawings",
            json={
                "symbol": "RELIANCE.NS",
                "market": "IN",
                "timeframe": "1d",
                "tool": "trendline",
                "payload": {"x1": 0.1, "y1": 0.2, "x2": 0.8, "y2": 0.6},
            },
            cookies={"naradmuni_session": tok1},
        )
        assert created.status_code == 201
        drawing_id = created.json()["id"]

        # u1 sees it; u2 does NOT see it
        list1 = client.get("/api/v1/terminal/data/drawings?symbol=RELIANCE.NS", cookies={"naradmuni_session": tok1})
        assert list1.status_code == 200
        assert len(list1.json()["items"]) == 1

        list2 = client.get("/api/v1/terminal/data/drawings?symbol=RELIANCE.NS", cookies={"naradmuni_session": tok2})
        assert list2.status_code == 200
        assert len(list2.json()["items"]) == 0

        # u1 updates drawing color/style/position via PUT
        upd = client.put(
            f"/api/v1/terminal/data/drawings/{drawing_id}",
            json={"payload": {"x1": 0.15, "y1": 0.25, "x2": 0.85, "y2": 0.65, "color": "#34D399", "lineWidth": 3, "lineStyle": "dashed"}},
            cookies={"naradmuni_session": tok1},
        )
        assert upd.status_code == 200
        assert upd.json()["payload"]["color"] == "#34D399"

        # u2 cannot update or delete u1's drawing
        upd_wrong = client.put(
            f"/api/v1/terminal/data/drawings/{drawing_id}",
            json={"payload": {"color": "#F87171"}},
            cookies={"naradmuni_session": tok2},
        )
        assert upd_wrong.status_code == 404

        del_wrong = client.delete(f"/api/v1/terminal/data/drawings/{drawing_id}", cookies={"naradmuni_session": tok2})
        assert del_wrong.status_code == 404

        # u1 deletes successfully
        del_ok = client.delete(f"/api/v1/terminal/data/drawings/{drawing_id}", cookies={"naradmuni_session": tok1})
        assert del_ok.status_code == 200
    finally:
        _cleanup_user(u1)
        _cleanup_user(u2)
