from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pandas as pd

from app.terminal.data.models import TerminalCandle
from app.terminal.patterns_engine import (
    analyze_patterns,
    detect_candlestick_patterns,
    detect_chart_patterns_and_structure,
)


def _df_from_rows(rows: list[tuple[float, float, float, float]]) -> pd.DataFrame:
    start = datetime(2026, 2, 1, tzinfo=timezone.utc)
    data = []
    for i, (o, h, l, c) in enumerate(rows):
        data.append(
            {
                "Timestamp": (start + timedelta(days=i)).isoformat(timespec="seconds"),
                "Open": o,
                "High": h,
                "Low": l,
                "Close": c,
                "Volume": 0.0,  # edge case: zero volume
            }
        )
    return pd.DataFrame(data)


def test_bullish_engulfing_and_no_repainting_status():
    rows = [
        (100, 102, 99, 100),
        (100, 101, 95, 96),   # red candle
        (95, 103, 94, 102),   # bullish engulfing (index 2)
        (102, 104, 101, 103), # confirming bar so index 2 is closed -> confirmed
    ]
    df = _df_from_rows(rows)
    found = detect_candlestick_patterns(df)
    eng = [p for p in found if p["pattern"] == "Bullish Engulfing"]
    assert len(eng) == 1
    assert eng[0]["direction"] == "bullish"
    assert eng[0]["status"] == "confirmed"
    assert eng[0]["invalidation"] == 94.0

    # When bullish engulfing is the LAST candle, status must be `developing`
    found_dev = detect_candlestick_patterns(_df_from_rows(rows[:-1]))
    eng_dev = [p for p in found_dev if p["pattern"] == "Bullish Engulfing"]
    assert len(eng_dev) == 1
    assert eng_dev[0]["status"] == "developing"


def test_zero_range_doji_skipped_safely():
    rows = [
        (100, 100, 100, 100),
        (100, 100, 100, 100),
        (100, 100, 100, 100),
        (100, 100, 100, 100),
    ]
    assert detect_candlestick_patterns(_df_from_rows(rows)) == []


def test_dragonfly_doji_detected():
    rows = [
        (110, 111, 108, 109),
        (109, 110, 106, 107),
        (107, 108, 104, 105),
        (105, 105.2, 99, 105),  # dragonfly doji after down move
        (105, 108, 104.5, 107),
    ]
    found = detect_candlestick_patterns(_df_from_rows(rows))
    assert any(p["pattern"] == "Dragonfly Doji" and p["direction"] == "bullish" for p in found)


def test_chart_patterns_and_structure_double_top():
    # Build two peaks near ~120 with a trough at ~100 and breakdown to 95
    closes = [95, 98, 102, 108, 114, 120, 115, 108, 102, 100, 103, 109, 115, 119.5, 114, 107, 101, 98, 96, 95, 94, 93]
    rows = [(c - 0.5, c + 1.0, c - 1.0, c) for c in closes]
    df = _df_from_rows(rows)
    chart_pats, structure = detect_chart_patterns_and_structure(df, tolerance_pct=0.03)
    assert any(p["pattern"] == "Double Top" for p in chart_pats)
    assert "structure" in structure


def test_analyze_patterns_wrapper_returns_stats():
    start = datetime(2026, 3, 1, tzinfo=timezone.utc)
    candles = []
    for i in range(40):
        c = 100.0 + (i % 5) * 2.0 - (i % 3) * 1.5
        ts = (start + timedelta(days=i)).isoformat(timespec="seconds")
        candles.append(
            TerminalCandle(
                symbol="TEST.NS", exchange="NSE", asset_class="equity", timeframe="1d",
                timestamp=ts, open=c - 0.5, high=c + 1.5, low=c - 1.5, close=c, volume=100.0,
                currency="INR", source="test", data_state="HISTORICAL", as_of=ts,
            )
        )
    out = analyze_patterns(candles)
    assert "candlestick_patterns" in out
    assert "chart_patterns" in out
    assert "market_structure" in out
    assert "stats" in out
