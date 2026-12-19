from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import math
import re
import uuid
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
import pytest

from app.core.security import create_access_token, hash_password
from app.db import SessionLocal, init_db
from app.main import app
from app.models.terminal import AlertLog
from app.models.user import User
from app.terminal.data.models import TerminalCandle, TerminalCandlesResponse
from app.terminal.intelligence.engine import EXACT_DISCLAIMER
from app.terminal.strategies.catalog import STRATEGIES, list_strategies
from app.terminal.strategies.engine import PAST_PERF_WARNING, compute_strategy_overlay, run_backtest


def _make_wave_candles(n: int = 240) -> list[TerminalCandle]:
    start = datetime(2024, 1, 1, tzinfo=timezone.utc)
    out = []
    for i in range(n):
        close = 100.0 + 18.0 * math.sin(i / 9.0) + i * 0.12
        ts = (start + timedelta(days=i)).isoformat(timespec="seconds")
        out.append(
            TerminalCandle(
                symbol="BT_TEST.NS", exchange="NSE", asset_class="equity", timeframe="1d",
                timestamp=ts, open=round(close - 0.3, 4), high=round(close + 1.2, 4),
                low=round(close - 1.2, 4), close=round(close, 4), volume=5000.0,
                currency="INR", source="test", data_state="HISTORICAL", as_of=ts,
            )
        )
    return out


def test_strategy_catalog_has_10_and_hides_admin_only_from_public():
    assert len(STRATEGIES) == 10
    pub = list_strategies(is_admin=False)
    adm = list_strategies(is_admin=True)
    assert len(adm) == 10
    assert len(pub) < len(adm)


def test_5_year_cap_enforced():
    candles = _make_wave_candles(80)
    with pytest.raises(ValueError, match="5 years"):
        run_backtest(candles, "ma_crossover", symbol="BT_TEST.NS", years=6.0)


def test_cost_application_reduces_net_return_and_is_reproducible():
    candles = _make_wave_candles(240)
    zero_cost = run_backtest(candles, "rsi_mean_reversion", symbol="BT_TEST.NS", fee_pct=0.0, slippage_pct=0.0)
    with_cost = run_backtest(candles, "rsi_mean_reversion", symbol="BT_TEST.NS", fee_pct=0.002, slippage_pct=0.001)
    with_cost_2 = run_backtest(candles, "rsi_mean_reversion", symbol="BT_TEST.NS", fee_pct=0.002, slippage_pct=0.001)

    assert with_cost == with_cost_2
    assert PAST_PERF_WARNING in with_cost["warnings"]
    assert with_cost["disclaimer"] == EXACT_DISCLAIMER
    if with_cost["metrics"]["trades_count"] > 0:
        assert with_cost["metrics"]["net_return_pct"] <= zero_cost["metrics"]["net_return_pct"]


def test_no_look_ahead_mutating_future_bars_does_not_alter_past_trades():
    base = _make_wave_candles(200)
    mutated = list(base)
    # Wildly mutate the last 20 candles; trades closing before bar 150 must remain identical
    for i in range(180, 200):
        c = mutated[i]
        mutated[i] = c.model_copy(update={"open": 999.0, "high": 1020.0, "low": 950.0, "close": 1000.0})

    r1 = run_backtest(base, "donchian_breakout", symbol="BT_TEST.NS")
    r2 = run_backtest(mutated, "donchian_breakout", symbol="BT_TEST.NS")
    cutoff = base[150].timestamp
    t1 = [t for t in r1["trades"] if t["exit_timestamp"] < cutoff]
    t2 = [t for t in r2["trades"] if t["exit_timestamp"] < cutoff]
    assert t1 == t2


def test_strategy_overlay_anti_repaint_lines_and_no_banned_words():
    base = _make_wave_candles(200)
    mutated = list(base)
    last = mutated[-1]
    # Wildly mutate only the forming final candle; confirmed markers must NOT change!
    mutated[-1] = last.model_copy(update={"open": 500.0, "high": 999.0, "low": 490.0, "close": 950.0})

    ov1 = compute_strategy_overlay(base, "ma_crossover", symbol="BT_TEST.NS", market="IN", timeframe="1d")
    ov2 = compute_strategy_overlay(mutated, "ma_crossover", symbol="BT_TEST.NS", market="IN", timeframe="1d")

    c1 = [m for m in ov1["markers"] if m["status"] == "confirmed"]
    c2 = [m for m in ov2["markers"] if m["status"] == "confirmed"]
    assert c1 == c2
    assert ov1["disclaimer"] == EXACT_DISCLAIMER

    line_labels = {ln["label"] for ln in ov1["lines"]}
    assert {"SMA20", "SMA50"} <= line_labels

    # Ensure forming last candle is never marked confirmed
    for m in ov1["markers"]:
        if m["timestamp"] == base[-1].timestamp:
            assert m["status"] == "developing"

    # Strict SEBI-safe wording: zero banned terms across all overlay outputs
    banned = re.compile(
        r"\b(buy|sell|sure\s+shot|guaranteed|will\s+definitely|buy\s+call|buy\s+put|take\s+a\s+call|take\s+a\s+put)\b",
        re.IGNORECASE,
    )
    for sid in ("ma_crossover", "supertrend", "rsi_mean_reversion", "donchian_breakout", "bollinger_mean_reversion"):
        ov = compute_strategy_overlay(base, sid, symbol="BT_TEST.NS", market="IN", timeframe="1d")
        dump = json.dumps(ov)
        assert banned.search(dump) is None, f"Banned word found in overlay for {sid}: {dump[:200]}"


def test_strategy_overlay_api_admin_vs_public_and_alert_dedupe():
    init_db()
    client = TestClient(app)
    db = SessionLocal()
    pub_id = None
    adm_id = None
    test_sym = f"OVTEST{uuid.uuid4().hex[:5].upper()}.NS"
    try:
        pub = User(email=f"ovpub_{uuid.uuid4().hex[:8]}@example.com", password_hash=hash_password("StrongPass123!"), role="public")
        adm = User(email=f"ovadm_{uuid.uuid4().hex[:8]}@example.com", password_hash=hash_password("StrongPass123!"), role="admin")
        db.add_all([pub, adm])
        db.commit()
        db.refresh(pub)
        db.refresh(adm)
        pub_id, adm_id = pub.id, adm.id

        wave = _make_wave_candles(240)
        fake_resp = TerminalCandlesResponse(
            symbol=test_sym,
            market="IN",
            timeframe="1d",
            range="1y",
            currency="INR",
            source="mock",
            data_state="HISTORICAL",
            as_of=wave[-1].timestamp,
            candles=wave,
        )
        headers = {"Origin": "http://localhost:3000"}
        payload = {
            "symbol": test_sym,
            "market": "IN",
            "timeframe": "1d",
            "range": "1y",
            "strategy_ids": ["ma_crossover", "vwap_reversion"],
        }

        with patch("app.api.routes.terminal_backtest.data_router.get_candles", new=AsyncMock(return_value=fake_resp)):
            # Public user must NOT get admin-only vwap_reversion
            pub_res = client.post(
                "/api/v1/terminal/backtest/overlay",
                json=payload,
                headers=headers,
                cookies={"naradmuni_session": create_access_token(pub_id)},
            )
            assert pub_res.status_code == 200
            pub_ids = [it["strategy_id"] for it in pub_res.json()["items"]]
            assert pub_ids == ["ma_crossover"]

            # Admin user gets both ma_crossover and vwap_reversion
            adm_res = client.post(
                "/api/v1/terminal/backtest/overlay",
                json=payload,
                headers=headers,
                cookies={"naradmuni_session": create_access_token(adm_id)},
            )
            assert adm_res.status_code == 200
            adm_ids = [it["strategy_id"] for it in adm_res.json()["items"]]
            assert adm_ids == ["ma_crossover", "vwap_reversion"]

            # Calling again must NOT duplicate alerts_log rows for the same closed candle
            count_after_first = db.query(AlertLog).filter(AlertLog.symbol == test_sym).count()
            client.post(
                "/api/v1/terminal/backtest/overlay",
                json=payload,
                headers=headers,
                cookies={"naradmuni_session": create_access_token(adm_id)},
            )
            count_after_second = db.query(AlertLog).filter(AlertLog.symbol == test_sym).count()
            assert count_after_first >= 1
            assert count_after_second == count_after_first
    finally:
        db.query(AlertLog).filter(AlertLog.symbol == test_sym).delete()
        if pub_id:
            db.query(User).filter(User.id == pub_id).delete()
        if adm_id:
            db.query(User).filter(User.id == adm_id).delete()
        db.commit()
        db.close()
