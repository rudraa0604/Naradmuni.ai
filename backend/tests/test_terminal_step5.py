from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import re

from app.db import SessionLocal, init_db
from app.models.terminal import AlertLog
from app.terminal.data.models import TerminalCandle
from app.terminal.intelligence.engine import (
    EXACT_DISCLAIMER,
    build_intelligence_report,
    record_closed_candle_alert,
)
from app.terminal.intelligence.learn_content import LEARN_GUIDE

BANNED_PATTERNS = [
    r"\bbuy\b",
    r"\bsell\b",
    r"\bsure shot\b",
    r"\bguaranteed\b",
    r"\bwill definitely\b",
    r"\bbuy call\b",
    r"\bbuy put\b",
    r"\btake a call\b",
    r"\btake a put\b",
]


def _make_trend_candles(n: int = 70, step: float = 1.2) -> list[TerminalCandle]:
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    out = []
    price = 100.0
    for i in range(n):
        ts = (start + timedelta(days=i)).isoformat(timespec="seconds")
        close = price + step
        out.append(
            TerminalCandle(
                symbol="INT_TEST.NS", exchange="NSE", asset_class="equity", timeframe="1d",
                timestamp=ts, open=price, high=max(price, close) + 1.0, low=min(price, close) - 1.0,
                close=close, volume=1000.0 + i * 20, currency="INR", source="test",
                data_state="DELAYED", as_of=ts,
            )
        )
        price = close
    return out


def _assert_no_banned_words(obj: object) -> None:
    text = json.dumps(obj).lower()
    for pat in BANNED_PATTERNS:
        assert re.search(pat, text) is None, f"Banned wording matched {pat!r} in generated output"


def test_banned_words_check_on_intelligence_and_learn_guide():
    candles = _make_trend_candles(70, step=1.0)
    report = build_intelligence_report(
        candles, symbol="INT_TEST.NS", market="IN", timeframe="1d",
        source="test", data_state="DELAYED", as_of="2026-12-19T12:00:00Z", include_trade_levels=True,
    )
    _assert_no_banned_words(report)
    _assert_no_banned_words(LEARN_GUIDE)
    assert report["disclaimer"] == EXACT_DISCLAIMER


def test_public_vs_admin_serializer_no_trade_levels_leak():
    candles = _make_trend_candles(70, step=1.0)
    pub = build_intelligence_report(
        candles, symbol="INT_TEST.NS", market="IN", timeframe="1d",
        source="test", data_state="DELAYED", as_of="2026-12-19T12:00:00Z", include_trade_levels=False,
    )
    adm = build_intelligence_report(
        candles, symbol="INT_TEST.NS", market="IN", timeframe="1d",
        source="test", data_state="DELAYED", as_of="2026-12-19T12:00:00Z", include_trade_levels=True,
    )
    assert "trade_levels" not in pub
    assert "trade_levels" in adm
    assert {"entry_zone", "stop_loss_ref", "target_ref", "risk_reward"}.issubset(adm["trade_levels"].keys())


def test_insufficient_data_handled_honestly():
    candles = _make_trend_candles(10, step=1.0)
    report = build_intelligence_report(
        candles, symbol="SHORT.NS", market="IN", timeframe="1d",
        source="test", data_state="DELAYED", as_of="2026-12-19T12:00:00Z",
    )
    assert report["status"] == "insufficient data"
    assert report["data_status"]["incomplete"] is True
    assert report["label"] == "Neutral"
    assert report["marker"] == "–"


def test_closed_candle_alert_deduplication():
    init_db()
    candles = _make_trend_candles(70, step=1.5)
    report = build_intelligence_report(
        candles, symbol="ALERT_DEDUPE.NS", market="IN", timeframe="1d",
        source="test", data_state="DELAYED", as_of="2026-12-19T12:00:00Z",
    )
    assert report["status"] == "confirmed"
    db = SessionLocal()
    try:
        db.query(AlertLog).filter(AlertLog.symbol == "ALERT_DEDUPE.NS").delete()
        db.commit()

        a1 = record_closed_candle_alert(db, report)
        a2 = record_closed_candle_alert(db, report)
        assert a1 is not None and a2 is not None
        assert a1.id == a2.id  # deduplicated
        count = db.query(AlertLog).filter(AlertLog.symbol == "ALERT_DEDUPE.NS").count()
        assert count == 1
    finally:
        db.query(AlertLog).filter(AlertLog.symbol == "ALERT_DEDUPE.NS").delete()
        db.commit()
        db.close()
