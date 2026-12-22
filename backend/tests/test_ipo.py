from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import uuid
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.core.security import create_access_token, hash_password
from app.db import SessionLocal, init_db
from app.main import app
from app.models.ipo import IpoRecord
from app.models.terminal import AuditLog
from app.models.user import User
from app.services import ipo_service

client = TestClient(app)


def test_registrar_link_mapping_and_no_pan():
    assert ipo_service.resolve_registrar_link("KFin Technologies Ltd")[1] == "https://ipostatus.kfintech.com"
    assert "mufg" in ipo_service.resolve_registrar_link("MUFG Intime India")[1]
    assert "bigshare" in ipo_service.resolve_registrar_link("Bigshare Services")[1]
    assert "maashitla" in ipo_service.resolve_registrar_link("Maashitla Securities")[1]
    assert ipo_service.resolve_registrar_link("Unknown Reg", "BSE")[1] == "https://www.bseindia.com"


def test_ipo_status_by_ist_date():
    today = date(2026, 12, 22)
    upcoming = IpoRecord(slug="u", company_name="U", open_date=today + timedelta(days=3), close_date=today + timedelta(days=5))
    opened = IpoRecord(slug="o", company_name="O", open_date=today - timedelta(days=1), close_date=today + timedelta(days=1))
    closed = IpoRecord(slug="c", company_name="C", open_date=today - timedelta(days=5), close_date=today - timedelta(days=2), listing_date=today + timedelta(days=2))
    listed = IpoRecord(slug="l", company_name="L", open_date=today - timedelta(days=10), close_date=today - timedelta(days=8), listing_date=today)

    assert ipo_service.compute_ipo_status(upcoming, today_ist=today) == "Upcoming"
    assert ipo_service.compute_ipo_status(opened, today_ist=today) == "Open"
    assert ipo_service.compute_ipo_status(closed, today_ist=today) == "Closed"
    assert ipo_service.compute_ipo_status(listed, today_ist=today) == "Listed"


def test_ipo_dedupe_new_flag_manual_override_and_source_failure():
    init_db()
    db = SessionLocal()
    slug = f"test-ipo-{uuid.uuid4().hex[:6]}"
    adm_id = None
    try:
        added, updated = ipo_service.upsert_ipo_items(
            db,
            [
                {
                    "company_name": f"Test Co {slug}",
                    "slug": slug,
                    "category": "MAINBOARD",
                    "open_date": date.today(),
                    "close_date": date.today() + timedelta(days=2),
                    "price_band_min": 100.0,
                    "price_band_max": 110.0,
                    "lot_size": 100,
                    "registrar_name": "KFintech",
                }
            ],
            source="nse",
        )
        assert added == 1 and updated == 0
        # Re-inserting same slug must NOT create duplicate
        added2, updated2 = ipo_service.upsert_ipo_items(
            db,
            [{"company_name": f"Test Co {slug}", "slug": slug, "issue_size_cr": 500.0}],
            source="bse",
        )
        assert added2 == 0 and updated2 == 1
        rec = db.query(IpoRecord).filter(IpoRecord.slug == slug).first()
        assert rec is not None
        ser = ipo_service.serialize_ipo(rec)
        assert ser["is_new"] is True
        assert ser["min_amount"] == 11000.0

        # Admin edit locks manual override & resists source overwrite
        adm = User(email=f"ipoadm_{uuid.uuid4().hex[:6]}@example.com", password_hash=hash_password("StrongPass123!"), role="admin")
        db.add(adm)
        db.commit()
        db.refresh(adm)
        adm_id = adm.id

        upd_res = client.put(
            f"/api/v1/ipo/admin/{rec.id}",
            json={
                "company_name": f"Test Co {slug} Edited",
                "category": "SME",
                "registrar_name": "Bigshare",
                "notes": "Verified from RHP",
            },
            headers={"Origin": "http://localhost:3000"},
            cookies={"naradmuni_session": create_access_token(adm_id)},
        )
        assert upd_res.status_code == 200
        assert upd_res.json()["is_manual_override"] is True

        # Source refresh failure preserves last-good record
        with (
            patch.object(ipo_service, "_fetch_nse_ipos", new=AsyncMock(side_effect=RuntimeError("blocked"))),
            patch.object(ipo_service, "_fetch_bse_ipos", new=AsyncMock(side_effect=RuntimeError("blocked"))),
        ):
            r = client.post(
                "/api/v1/ipo/admin/refresh",
                headers={"Origin": "http://localhost:3000"},
                cookies={"naradmuni_session": create_access_token(adm_id)},
            )
            assert r.status_code == 200
            assert "fallback_last_good" in r.json()["status"]

        list_res = client.get("/api/v1/ipo")
        assert list_res.status_code == 200
        body = list_res.json()
        assert any(it["slug"] == slug for it in body["items"])
        assert "no buy/avoid" in body["disclaimer"].lower()
    finally:
        db.query(IpoRecord).filter(IpoRecord.slug == slug).delete()
        if adm_id:
            db.query(AuditLog).filter(AuditLog.actor_user_id == adm_id).delete()
            db.query(User).filter(User.id == adm_id).delete()
        db.commit()
        db.close()
