from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.main import app
from app.terminal.data.models import TerminalCandle
from app.terminal.indicators_engine import REGISTRY, compute_indicators, list_catalog

client = TestClient(app)


def _sample_candles(n: int = 80, *, volume: float = 1000.0) -> list[TerminalCandle]:
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    out: list[TerminalCandle] = []
    price = 100.0
    for i in range(n):
        ts = (start + timedelta(days=i)).isoformat(timespec="seconds")
        close = price + (1.5 if i % 3 != 0 else -0.8)
        high = max(price, close) + 1.0
        low = min(price, close) - 1.0
        out.append(
            TerminalCandle(
                symbol="TEST.NS",
                exchange="NSE",
                asset_class="equity",
                timeframe="1d",
                timestamp=ts,
                open=round(price, 2),
                high=round(high, 2),
                low=round(low, 2),
                close=round(close, 2),
                volume=volume,
                currency="INR",
                source="test",
                data_state="HISTORICAL",
                as_of=ts,
            )
        )
        price = close
    return out


def test_catalog_has_32_indicators_across_5_categories():
    cat = list_catalog()
    assert len(cat) == 32
    categories = {c["category"] for c in cat}
    assert categories == {"Trend", "Momentum", "Volatility", "Volume", "Levels"}


def test_sma_reference_value_and_warmup():
    candles = _sample_candles(10)
    res, cache_hit = compute_indicators(
        candles,
        [{"id": "sma", "params": {"length": 5}}],
        symbol="SMA_REF",
        timeframe="1d",
    )
    assert cache_hit is False
    pts = res["sma"]["lines"]["sma"]
    # Warm-up: first 4 bars are None/dropped -> 10 - 4 = 6 points
    assert len(pts) == 6
    expected_first = round(sum(c.close for c in candles[:5]) / 5.0, 4)
    assert pts[0]["value"] == expected_first

    # Identical call hits cache
    res2, cache_hit2 = compute_indicators(
        candles,
        [{"id": "sma", "params": {"length": 5}}],
        symbol="SMA_REF",
        timeframe="1d",
    )
    assert cache_hit2 is True
    assert res2["sma"]["lines"]["sma"] == pts


def test_all_registered_indicators_run_deterministically():
    candles = _sample_candles(90, volume=2500.0)
    reqs = [{"id": ind_id, "params": {}} for ind_id in REGISTRY.keys()]
    r1, _ = compute_indicators(candles, reqs, symbol="ALL_TEST", timeframe="1d")
    r2, _ = compute_indicators(candles, reqs, symbol="ALL_TEST", timeframe="1d")
    assert r1 == r2
    for ind_id, payload in r1.items():
        assert payload["available"] is True, f"{ind_id} failed: {payload}"


def test_missing_volume_handled_honestly():
    candles = _sample_candles(60, volume=0.0)
    res, _ = compute_indicators(
        candles,
        [{"id": "obv"}, {"id": "vwap"}, {"id": "mfi"}, {"id": "cmf"}, {"id": "rvol"}, {"id": "vwma"}],
        symbol="NO_VOL_FX",
        timeframe="1d",
    )
    for key in ("obv", "vwap", "mfi", "cmf", "rvol", "vwma"):
        assert res[key]["available"] is False
        assert "not available" in res[key]["reason"].lower()


def test_classic_pivots_exact_formula():
    candles = _sample_candles(5)
    prev = candles[-2]
    expected_pp = round((prev.high + prev.low + prev.close) / 3.0, 4)
    res, _ = compute_indicators(candles, [{"id": "pivots_classic"}], symbol="PIV_TEST", timeframe="1d")
    assert res["pivots_classic"]["levels"]["P"] == expected_pp


def test_indicator_catalog_endpoint():
    resp = client.get("/api/v1/terminal/indicators/catalog")
    assert resp.status_code == 200
    assert len(resp.json()["items"]) == 32
