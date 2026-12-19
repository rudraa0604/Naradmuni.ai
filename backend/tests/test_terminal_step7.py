from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.main import app
from app.terminal.data.models import TerminalCandle
from app.terminal.intelligence.engine import EXACT_DISCLAIMER
from app.terminal.risk.calculator import calculate_risk
from app.terminal.scanner.engine import compute_breadth_and_heatmap, evaluate_conditions

client = TestClient(app)


def test_risk_calculator_hand_checked_formula():
    res = calculate_risk(
        capital=100_000,
        risk_per_trade_pct=1.0,
        entry_price=100.0,
        stop_loss_price=95.0,
        target_price=110.0,
        lot_size=1,
        cost_pct_per_side=0.0,
        slippage_pct_per_side=0.0,
    )
    # Risk budget = 1000, stop distance = 5 -> exact units = 200
    assert res["risk_budget"] == 1000.0
    assert res["position_size_units"] == 200
    assert res["potential_loss"] == 1000.0
    assert res["potential_reward"] == 2000.0
    assert res["risk_reward_ratio"] == 2.0
    assert res["risk_level"] == "Low"
    assert res["disclaimer"] == EXACT_DISCLAIMER


def test_risk_calculator_warnings_for_high_risk_and_capital_cap():
    res = calculate_risk(
        capital=10_000,
        risk_per_trade_pct=5.0,
        entry_price=1000.0,
        stop_loss_price=990.0,
        target_price=1005.0,
        lot_size=1,
        cost_pct_per_side=0.0,
        slippage_pct_per_side=0.0,
    )
    assert res["capital_required"] <= 10_000
    assert res["risk_level"] == "High"
    assert len(res["warnings"]) >= 2


def test_scanner_and_or_logic_on_fixed_data():
    start = datetime(2026, 4, 1, tzinfo=timezone.utc)
    candles = []
    price = 100.0
    for i in range(40):
        price += 2.0
        ts = (start + timedelta(days=i)).isoformat(timespec="seconds")
        candles.append(
            TerminalCandle(
                symbol="SCAN_TEST.NS", exchange="NSE", asset_class="equity", timeframe="1d",
                timestamp=ts, open=price - 1.0, high=price + 0.5, low=price - 1.5, close=price,
                volume=1000.0 if i < 39 else 5000.0, currency="INR", source="test",
                data_state="DELAYED", as_of=ts,
            )
        )
    ok_and, reasons = evaluate_conditions(
        candles,
        [{"type": "rsi_above", "value": 60}, {"type": "volume_spike", "value": 2.0}],
        logic="AND",
        symbol="SCAN_TEST.NS",
    )
    assert ok_and is True
    assert len(reasons) == 2

    fail_and, _ = evaluate_conditions(
        candles,
        [{"type": "rsi_below", "value": 30}, {"type": "volume_spike", "value": 2.0}],
        logic="AND",
        symbol="SCAN_TEST.NS",
    )
    assert fail_and is False

    pass_or, _ = evaluate_conditions(
        candles,
        [{"type": "rsi_below", "value": 30}, {"type": "volume_spike", "value": 2.0}],
        logic="OR",
        symbol="SCAN_TEST.NS",
    )
    assert pass_or is True


def test_breadth_calendar_and_fii_dii_honest_states():
    bh = compute_breadth_and_heatmap()
    assert "breadth" in bh and "sectors" in bh
    assert bh["data_state"] in ("DELAYED", "UNAVAILABLE")

    cal = client.get("/api/v1/terminal/tools/calendar")
    assert cal.status_code == 200
    assert cal.json()["data_state"] == "UNAVAILABLE"

    fii = client.get("/api/v1/terminal/tools/fii-dii")
    assert fii.status_code == 200
    assert fii.json()["data_state"] == "UNAVAILABLE"
