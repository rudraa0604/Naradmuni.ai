from __future__ import annotations

from datetime import datetime, timedelta, timezone
import math

import pytest

from app.terminal.data.models import TerminalCandle
from app.terminal.intelligence.engine import EXACT_DISCLAIMER
from app.terminal.strategies.catalog import STRATEGIES, list_strategies
from app.terminal.strategies.engine import PAST_PERF_WARNING, run_backtest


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
