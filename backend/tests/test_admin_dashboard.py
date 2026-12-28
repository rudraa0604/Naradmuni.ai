"""Comprehensive tests for Owner-only Admin Dashboard (Phase A1–A9)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.security import COOKIE_NAME, create_access_token, hash_password
from app.db import RLS_TABLES, SessionLocal
from app.main import app
from app.models.admin_dashboard import AdmEodSnapshot, AdmNewsTag, AdmPatternEvent, AdmPick, AdmPickList
from app.models.user import User
from app.services.admin.candidate_engine import (
    ListLockedError,
    add_post_lock_note,
    compute_list_hash,
    lock_daily_list,
    score_candidate,
)
from app.services.admin.evaluator import evaluate_pick_bars
from app.services.admin.news_pipeline import classify_headline_rules, normalize_dedupe_hash
from app.services.admin.options_setup import build_option_setup
from app.services.admin.settings_service import default_adm_settings

client = TestClient(app)


def _ensure_user(email: str, role: str) -> User:
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.email == email).first()
        if u is None:
            u = User(email=email, password_hash=hash_password("StrongTestPass123!"), role=role)
            db.add(u)
            db.commit()
            db.refresh(u)
        else:
            u.role = role
            db.commit()
            db.refresh(u)
        return u
    finally:
        db.close()


def _cleanup_admin_test_rows() -> None:
    db = SessionLocal()
    try:
        db.query(AdmPick).filter(AdmPick.trade_date == "2099-01-01").delete()
        db.query(AdmPickList).filter(AdmPickList.trade_date == "2099-01-01").delete()
        db.commit()
    finally:
        db.close()


def test_adm_tables_in_postgres_rls_list() -> None:
    expected = {
        "adm_picks", "adm_pick_results", "adm_pick_lists", "adm_news_items", "adm_news_tags",
        "adm_pattern_events", "adm_pattern_stats", "adm_eod_snapshots", "adm_journal",
        "adm_journal_reviews", "adm_alerts", "adm_alert_rules", "adm_job_runs", "adm_settings", "adm_audit_log",
    }
    assert expected.issubset(set(RLS_TABLES))


def test_admin_routes_return_generic_404_for_anon_and_public_user() -> None:
    pub = _ensure_user("adm_test_pub@example.com", "public")
    pub_token = create_access_token(pub.id)

    for path in ("/api/v1/admin/today", "/api/v1/admin/briefing", "/api/v1/admin/health", "/api/v1/admin/controls"):
        r_anon = client.get(path)
        assert r_anon.status_code == 404, path
        assert r_anon.json().get("detail") == "Not found."

        client.cookies.set(COOKIE_NAME, pub_token)
        r_pub = client.get(path)
        client.cookies.clear()
        assert r_pub.status_code == 404, path


def test_admin_can_access_all_12_tab_endpoints() -> None:
    adm = _ensure_user("adm_test_owner@example.com", "admin")
    tok = create_access_token(adm.id)
    client.cookies.set(COOKIE_NAME, tok)
    try:
        for path in (
            "/api/v1/admin/today",
            "/api/v1/admin/briefing",
            "/api/v1/admin/board-52w",
            "/api/v1/admin/track-record",
            "/api/v1/admin/news",
            "/api/v1/admin/patterns",
            "/api/v1/admin/strategies",
            "/api/v1/admin/learn",
            "/api/v1/admin/paper",
            "/api/v1/admin/watchlists-alerts",
            "/api/v1/admin/health",
            "/api/v1/admin/controls",
        ):
            r = client.get(path)
            assert r.status_code == 200, f"{path} -> {r.status_code} {r.text}"
            assert "no-store" in (r.headers.get("cache-control") or "")
    finally:
        client.cookies.clear()


def test_cron_secret_protection() -> None:
    r_missing = client.post("/api/v1/admin/cron/adm_news_collect")
    assert r_missing.status_code == 404

    r_wrong = client.post("/api/v1/admin/cron/adm_news_collect", headers={"X-ADM-CRON-KEY": "wrong-secret"})
    assert r_wrong.status_code == 404


def test_news_dedupe_and_regulatory_exclusion_from_buy() -> None:
    h1 = normalize_dedupe_hash("RELIANCE wins Rs 5000 crore order - ET")
    h2 = normalize_dedupe_hash("Reliance wins rs 5000 crore order, ET!")
    assert h1 == h2

    cls = classify_headline_rules("SEBI action against ABC Corp for alleged fraud")
    assert cls["is_regulatory_negative"] is True
    assert cls["category"] == "Regulatory/Negative"

    snap = AdmEodSnapshot(
        trade_date="2099-01-01", symbol="TESTCO.NS", company_name="Test Co", sector="IT",
        close_price=1000.0, volume_ratio=2.2, turnover_cr=50.0, atr14=20.0, rsi14=58.0,
        ema20=980.0, ema50=940.0, return_1y_pct=25.0,
    )
    pat = AdmPatternEvent(
        event_date="2099-01-01", symbol="TESTCO.NS", timeframe="1d",
        pattern_name="Bullish Engulfing", direction="bullish", trend_context="with trend",
    )
    neg_tag = AdmNewsTag(
        news_id=1, symbol="TESTCO.NS", category="Regulatory/Negative",
        direction="down", strength="high", is_regulatory_negative=True,
    )
    res = score_candidate(
        snap=snap, patterns=[pat], news_tags=[neg_tag], pattern_stat_map={}, settings_map=default_adm_settings()
    )
    assert res["signal"] != "BUY (paper trading)"
    assert any("excluded from BUY" in w for w in res["warnings"])
    assert 15.0 <= res["probability_pct"] <= 82.0


def test_options_setup_uses_official_lot_size_and_never_fakes_premium() -> None:
    opt = build_option_setup(symbol="^NSEI", spot=24512.0, bias="bullish", stop_loss=24380.0, target=24776.0)
    assert opt is not None
    assert opt["option_type"] == "CE"
    assert opt["strike"] == 24500
    assert opt["lot_size"] == 65
    if opt["premium_status"] == "UNAVAILABLE":
        assert "unavailable" in opt["premium_note"].lower()


def test_evaluator_no_lookahead_and_conservative_sl_first() -> None:
    # Both SL (95) and Target (110) touched on same daily bar -> conservative SL_HIT
    res = evaluate_pick_bars(
        bias="bullish",
        entry_low=99.0, entry_high=101.0, stop_loss=95.0, target=110.0,
        future_bars=[{"open": 100.0, "high": 112.0, "low": 94.0, "close": 108.0}],
        horizon_days=1,
    )
    assert res["hit_status"] == "SL_HIT"
    assert res["return_pct"] == -5.0

    # Gap far away from entry zone -> SKIPPED_NO_FILL
    gap = evaluate_pick_bars(
        bias="bullish",
        entry_low=99.0, entry_high=101.0, stop_loss=95.0, target=110.0,
        future_bars=[{"open": 115.0, "high": 118.0, "low": 112.0, "close": 116.0}],
        horizon_days=1,
    )
    assert gap["hit_status"] == "SKIPPED_NO_FILL"


def test_lock_immutability_and_post_lock_note() -> None:
    _cleanup_admin_test_rows()
    db = SessionLocal()
    try:
        db.add(AdmPick(
            trade_date="2099-01-01", symbol="TCS.NS", signal="BUY (paper trading)",
            bias="bullish", score=78.0, entry_low=3980.0, entry_high=4010.0, stop_loss=3900.0, target=4160.0,
        ))
        db.commit()
        locked = lock_daily_list(db, trade_date="2099-01-01", locked_by="owner")
        assert locked["list_hash"] and len(locked["list_hash"]) == 64

        re_lock = lock_daily_list(db, trade_date="2099-01-01", locked_by="other")
        assert re_lock["already_locked"] is True
        assert re_lock["list_hash"] == locked["list_hash"]

        updated = add_post_lock_note(db, trade_date="2099-01-01", note="Fresh order announced", author="owner")
        assert len(updated["post_lock_notes"]) == 1
    finally:
        db.close()
        _cleanup_admin_test_rows()


def test_empty_candidate_list_cannot_be_locked() -> None:
    _cleanup_admin_test_rows()
    db = SessionLocal()
    try:
        res = lock_daily_list(db, trade_date="2099-01-01", locked_by="cron")
        assert res.get("skipped") is True
        assert res.get("count") == 0
        plist = db.query(AdmPickList).filter(AdmPickList.trade_date == "2099-01-01").first()
        assert plist is None
    finally:
        db.close()
        _cleanup_admin_test_rows()


def test_public_endpoints_never_emit_admin_buy_sell_signal_labels() -> None:
    for path in ("/api/v1/market/status", "/api/v1/options/universe", "/api/v1/terminal/health"):
        r = client.get(path)
        assert r.status_code == 200
        body = r.text.lower()
        assert "buy (paper trading)" not in body
        assert "sell (paper trading)" not in body


def test_job_runner_rolls_back_cleanly_on_error() -> None:
    import asyncio
    from app.services.admin.jobs import execute_adm_job

    db = SessionLocal()
    try:
        res = asyncio.run(execute_adm_job(db, "nonexistent_test_job", trigger="test"))
        assert res["status"] == "failed"
        assert "Unknown admin job" in res["summary"]["error"]
    finally:
        db.close()
