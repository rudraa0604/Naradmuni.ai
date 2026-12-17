from unittest.mock import patch
from fastapi.testclient import TestClient
import numpy as np
import pandas as pd

from app.main import app
from app.services import indicators, market_data, patterns

client = TestClient(app)


def _make_uptrend_df(days: int = 260) -> pd.DataFrame:
    idx = pd.date_range("2025-11-01", periods=days, freq="B")
    close = np.linspace(100.0, 200.0, days)
    # Add gentle wave so swing highs/lows exist
    wave = np.sin(np.linspace(0, 12 * np.pi, days)) * 4.0
    c = close + wave
    o = c - 0.8
    h = c + 1.5
    l = c - 1.5
    v = np.full(days, 1_000_000, dtype=int)
    v[-1] = 2_000_000
    return pd.DataFrame({"Open": o, "High": h, "Low": l, "Close": c, "Volume": v}, index=idx)


def test_sma20_and_rsi_hand_checked() -> None:
    idx = pd.date_range("2026-01-01", periods=30, freq="B")
    # Constant +2 daily gain -> SMA20 of last 20 closes is exact arithmetic mean
    closes = [100.0 + 2.0 * i for i in range(30)]
    df = pd.DataFrame(
        {
            "Open": [c - 1.0 for c in closes],
            "High": [c + 1.0 for c in closes],
            "Low": [c - 1.5 for c in closes],
            "Close": closes,
            "Volume": [500_000] * 30,
        },
        index=idx,
    )
    latest, series, levels, notes = indicators.compute_indicators(df)
    expected_sma20 = sum(closes[-20:]) / 20.0
    assert latest.sma20 == round(expected_sma20, 2)
    assert latest.rsi14 is not None and latest.rsi14 > 90.0
    assert latest.bb_upper is not None and latest.bb_mid == round(expected_sma20, 2)
    assert len(series) == 30


def test_uptrend_and_support_resistance() -> None:
    df = _make_uptrend_df(260)
    latest, series, levels, notes = indicators.compute_indicators(df)
    assert latest.trend_state == "Uptrend"
    assert latest.sma200 is not None
    assert latest.sma50 is not None and latest.sma50 > latest.sma200
    assert latest.volume_ratio is not None and latest.volume_ratio > 1.5
    assert len(series) == 252
    assert isinstance(levels.support, list)
    assert isinstance(levels.resistance, list)


def test_candlestick_patterns_detected() -> None:
    idx = pd.date_range("2026-01-01", periods=6, freq="B")
    df = pd.DataFrame(
        {
            # 0: downtrend base, 1: red candle, 2: bullish engulfing, 3: doji, 4-5: normal
            "Open": [110.0, 106.0, 100.0, 108.0, 108.5, 109.0],
            "High": [111.0, 107.0, 109.0, 110.0, 110.0, 111.0],
            "Low": [105.0, 100.5, 99.5, 106.0, 107.5, 108.5],
            "Close": [106.0, 101.0, 108.0, 108.1, 109.0, 110.0],
            "Volume": [1000] * 6,
        },
        index=idx,
    )
    found = patterns.detect_patterns(df)
    names = {p.pattern for p in found}
    assert "Bullish Engulfing" in names
    assert "Doji" in names


def test_technicals_endpoint_for_five_stocks() -> None:
    df = _make_uptrend_df(260)
    for sym in ["TCS.NS", "RELIANCE.NS", "HDFCBANK.NS", "INFY.NS", "TMPV.NS"]:
        with patch.object(market_data, "_download_daily_window_sync", return_value=(df, "2026-12-17T12:00:00+05:30")):
            resp = client.get(f"/api/v1/stocks/{sym}/technicals")
            assert resp.status_code == 200
            body = resp.json()
            assert body["data_available"] is True
            assert body["latest"]["trend_state"] == "Uptrend"
            assert body["notes"]["rsi"]
            assert body["as_of"]
