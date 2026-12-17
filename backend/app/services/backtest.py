from __future__ import annotations

import asyncio
from dataclasses import dataclass
from functools import partial
import math
import threading
from typing import Any

from cachetools import TTLCache
import numpy as np
import pandas as pd
from ta.momentum import RSIIndicator
from ta.trend import MACD, SMAIndicator
from ta.volatility import BollingerBands

from app.schemas.backtest import (
    BacktestResponse,
    DrawdownPeriod,
    EquityCurvePoint,
    GrowthHistory,
    PeriodStats,
    StrategyEnum,
    TradeRecord,
    YearlyReturn,
)
from app.services import market_data

STRATEGY_LABELS: dict[StrategyEnum, str] = {
    StrategyEnum.SMA_CROSSOVER: "SMA Crossover (20 / 50)",
    StrategyEnum.RSI_MEAN_REVERSION: "RSI Mean Reversion (30 / 70)",
    StrategyEnum.MACD_CROSS: "MACD Signal Crossover",
    StrategyEnum.BOLLINGER_BREAKOUT: "Bollinger Band Breakout (20, 2)",
}

_bt_lock = threading.RLock()
_bt_cache: TTLCache[str, BacktestResponse] = TTLCache(maxsize=100, ttl=900)


@dataclass
class _SimResult:
    equity: np.ndarray
    trades: list[TradeRecord]


def _simulate_long_only(
    close: pd.Series,
    entries: pd.Series,
    exits: pd.Series,
    *,
    fees: float = 0.001,
    init_cash: float = 100_000.0,
) -> _SimResult:
    """Fast pure-NumPy long-only all-in/all-out simulator (avoids heavy numba/llvmlite RAM)."""
    prices = close.to_numpy(dtype=np.float64)
    buy_sig = entries.to_numpy(dtype=bool)
    sell_sig = exits.to_numpy(dtype=bool)
    dates = [_date_str(idx) for idx in close.index]

    n = len(prices)
    equity = np.empty(n, dtype=np.float64)
    cash = init_cash
    shares = 0.0
    entry_cost = 0.0
    entry_date = ""
    entry_px = 0.0
    trades: list[TradeRecord] = []

    for i in range(n):
        px = prices[i]
        if shares == 0.0 and buy_sig[i] and px > 0.0:
            entry_cost = cash
            shares = cash / (px * (1.0 + fees))
            cash = 0.0
            entry_date = dates[i]
            entry_px = round(float(px), 2)
        elif shares > 0.0 and sell_sig[i] and px > 0.0:
            proceeds = shares * px * (1.0 - fees)
            ret_pct = ((proceeds - entry_cost) / entry_cost) * 100.0 if entry_cost > 0 else 0.0
            trades.append(
                TradeRecord(
                    entry_date=entry_date,
                    exit_date=dates[i],
                    entry_price=entry_px,
                    exit_price=round(float(px), 2),
                    return_pct=round(float(ret_pct), 2),
                    status="Closed",
                )
            )
            cash = proceeds
            shares = 0.0
            entry_cost = 0.0

        equity[i] = cash + shares * px

    if shares > 0.0 and n > 0:
        last_px = prices[-1]
        mark_val = shares * last_px * (1.0 - fees)
        open_ret = ((mark_val - entry_cost) / entry_cost) * 100.0 if entry_cost > 0 else 0.0
        trades.append(
            TradeRecord(
                entry_date=entry_date,
                exit_date=None,
                entry_price=entry_px,
                exit_price=None,
                return_pct=round(float(open_ret), 2),
                status="Open",
            )
        )

    return _SimResult(equity=equity, trades=trades)


def _clean(val: Any, digits: int = 2) -> float | None:
    if val is None:
        return None
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return round(f, digits)
    except (TypeError, ValueError):
        return None


def _generate_signals(
    df: pd.DataFrame, strategy: StrategyEnum
) -> tuple[pd.Series, pd.Series]:
    close = df["Close"].astype(float)

    if strategy == StrategyEnum.SMA_CROSSOVER:
        fast = SMAIndicator(close=close, window=20, fillna=False).sma_indicator()
        slow = SMAIndicator(close=close, window=50, fillna=False).sma_indicator()
        entries = (fast > slow) & (fast.shift(1) <= slow.shift(1))
        exits = (fast < slow) & (fast.shift(1) >= slow.shift(1))
        return entries.fillna(False), exits.fillna(False)

    if strategy == StrategyEnum.RSI_MEAN_REVERSION:
        rsi = RSIIndicator(close=close, window=14, fillna=False).rsi()
        entries = (rsi < 30.0) & (rsi.shift(1) >= 30.0)
        exits = (rsi > 70.0) & (rsi.shift(1) <= 70.0)
        return entries.fillna(False), exits.fillna(False)

    if strategy == StrategyEnum.MACD_CROSS:
        macd_ind = MACD(close=close, window_slow=26, window_fast=12, window_sign=9, fillna=False)
        macd_line = macd_ind.macd()
        sig_line = macd_ind.macd_signal()
        entries = (macd_line > sig_line) & (macd_line.shift(1) <= sig_line.shift(1))
        exits = (macd_line < sig_line) & (macd_line.shift(1) >= sig_line.shift(1))
        return entries.fillna(False), exits.fillna(False)

    # Bollinger Breakout: close crosses above upper band, exit below middle band
    bb = BollingerBands(close=close, window=20, window_dev=2, fillna=False)
    upper = bb.bollinger_hband()
    mid = bb.bollinger_mavg()
    entries = (close > upper) & (close.shift(1) <= upper.shift(1))
    exits = (close < mid) & (close.shift(1) >= mid.shift(1))
    return entries.fillna(False), exits.fillna(False)


def _date_str(idx: Any) -> str:
    return idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10]


def _run_portfolio_slice(
    label: str,
    close: pd.Series,
    entries: pd.Series,
    exits: pd.Series,
) -> tuple[PeriodStats, _SimResult]:
    init_cash = 100_000.0
    sim = _simulate_long_only(close, entries, exits, fees=0.001, init_cash=init_cash)
    eq = sim.equity

    total_ret = _clean(((eq[-1] / init_cash) - 1.0) * 100.0) or 0.0 if len(eq) > 0 else 0.0
    start_px = float(close.iloc[0])
    end_px = float(close.iloc[-1])
    bh_ret = round(((end_px - start_px) / start_px) * 100.0, 2) if start_px > 0 else 0.0

    days = max(1, (close.index[-1] - close.index[0]).days)
    years = days / 365.25
    cagr = None
    if years >= 0.25 and (1.0 + total_ret / 100.0) > 0:
        cagr = _clean(((1.0 + total_ret / 100.0) ** (1.0 / years) - 1.0) * 100.0)

    num_trades = len(sim.trades)
    closed_trades = [t for t in sim.trades if t.status == "Closed"]
    win_rate = (
        _clean((sum(1 for t in closed_trades if t.return_pct > 0) / len(closed_trades)) * 100.0)
        if closed_trades
        else None
    )

    if len(eq) > 0:
        peaks = np.maximum.accumulate(eq)
        dds = np.where(peaks > 0, ((eq - peaks) / peaks) * 100.0, 0.0)
        max_dd = abs(_clean(float(np.min(dds))) or 0.0)
    else:
        max_dd = 0.0

    sharpe = None
    if num_trades > 0 and len(eq) > 2:
        prev = eq[:-1]
        daily_rets = np.where(prev > 0, (eq[1:] - prev) / prev, 0.0)
        std = float(np.std(daily_rets, ddof=1))
        if std > 1e-12:
            sharpe = _clean(math.sqrt(252.0) * float(np.mean(daily_rets)) / std)

    stats = PeriodStats(
        label=label,
        start_date=_date_str(close.index[0]),
        end_date=_date_str(close.index[-1]),
        total_return_pct=total_ret,
        cagr_pct=cagr,
        buy_hold_return_pct=bh_ret,
        win_rate_pct=win_rate,
        num_trades=num_trades,
        max_drawdown_pct=round(max_dd, 2),
        sharpe_ratio=sharpe,
        beats_buy_hold=total_ret > bh_ret,
    )
    return stats, sim


def _compute_growth_history(close: pd.Series) -> GrowthHistory:
    if close.empty or len(close) < 10:
        return GrowthHistory()

    yearly_returns: list[YearlyReturn] = []
    years_idx = close.index.year
    for yr in sorted(set(years_idx)):
        yr_slice = close[years_idx == yr]
        if len(yr_slice) < 5:
            continue
        start_p = float(yr_slice.iloc[0])
        end_p = float(yr_slice.iloc[-1])
        if start_p > 0:
            ret = round(((end_p - start_p) / start_p) * 100.0, 2)
            yearly_returns.append(YearlyReturn(year=int(yr), return_pct=ret))

    best_year = max(yearly_returns, key=lambda y: y.return_pct) if yearly_returns else None
    worst_year = min(yearly_returns, key=lambda y: y.return_pct) if yearly_returns else None

    running_max = close.cummax()
    dd_series = ((close - running_max) / running_max) * 100.0
    min_dd_val = float(dd_series.min()) if not dd_series.empty else 0.0
    worst_dd_period: DrawdownPeriod | None = None
    if min_dd_val < 0:
        trough_idx = dd_series.idxmin()
        before_trough = close.loc[:trough_idx]
        peak_idx = before_trough.idxmax()
        worst_dd_period = DrawdownPeriod(
            peak_date=_date_str(peak_idx),
            trough_date=_date_str(trough_idx),
            drawdown_pct=round(abs(min_dd_val), 2),
        )

    return GrowthHistory(
        yearly_returns=yearly_returns,
        best_year=best_year,
        worst_year=worst_year,
        max_drawdown_pct=round(abs(min_dd_val), 2),
        worst_drawdown_period=worst_dd_period,
    )


def _run_backtest_sync(
    symbol: str, df: pd.DataFrame, strategy: StrategyEnum, as_of: str
) -> BacktestResponse:
    close = df["Close"].astype(float).dropna()
    if len(close) < 60:
        empty_stats = PeriodStats(
            label="Full",
            start_date="",
            end_date="",
            total_return_pct=0.0,
            buy_hold_return_pct=0.0,
            num_trades=0,
            max_drawdown_pct=0.0,
            beats_buy_hold=False,
        )
        return BacktestResponse(
            symbol=symbol,
            strategy=strategy,
            strategy_label=STRATEGY_LABELS[strategy],
            full_period=empty_stats,
            train_period=empty_stats.model_copy(update={"label": "Train (70%)"}),
            test_period=empty_stats.model_copy(update={"label": "Test (30%)"}),
            growth_history=GrowthHistory(),
            as_of=as_of,
            data_available=False,
        )

    entries, exits = _generate_signals(df.loc[close.index], strategy)
    split_idx = int(len(close) * 0.70)

    full_stats, full_sim = _run_portfolio_slice("Full (5Y)", close, entries, exits)
    train_stats, _ = _run_portfolio_slice(
        "Train (70%)", close.iloc[:split_idx], entries.iloc[:split_idx], exits.iloc[:split_idx]
    )
    test_stats, _ = _run_portfolio_slice(
        "Test (30%)", close.iloc[split_idx:], entries.iloc[split_idx:], exits.iloc[split_idx:]
    )

    strat_val = pd.Series(full_sim.equity, index=close.index)
    bh_norm = (close / float(close.iloc[0])) * 100.0
    strat_norm = (strat_val / float(strat_val.iloc[0])) * 100.0

    # Downsample equity curve to max ~180 points for fast frontend rendering
    step = max(1, len(close) // 180)
    curve_indices = list(range(0, len(close), step))
    if curve_indices[-1] != len(close) - 1:
        curve_indices.append(len(close) - 1)

    equity_curve = [
        EquityCurvePoint(
            date=_date_str(close.index[i]),
            strategy=round(float(strat_norm.iloc[i]), 2),
            buy_hold=round(float(bh_norm.iloc[i]), 2),
        )
        for i in curve_indices
    ]

    recent_trades = list(reversed(full_sim.trades[-10:]))
    growth_history = _compute_growth_history(close)

    return BacktestResponse(
        symbol=symbol,
        strategy=strategy,
        strategy_label=STRATEGY_LABELS[strategy],
        fees_pct=0.1,
        full_period=full_stats,
        train_period=train_stats,
        test_period=test_stats,
        equity_curve=equity_curve,
        recent_trades=recent_trades,
        growth_history=growth_history,
        as_of=as_of,
        data_available=True,
    )


async def run_backtest(
    symbol: str, strategy: StrategyEnum = StrategyEnum.SMA_CROSSOVER
) -> BacktestResponse:
    fetch_sym = market_data.resolve_fetch_symbol(symbol)
    cache_key = f"{fetch_sym}:{strategy.value}"
    with _bt_lock:
        cached = _bt_cache.get(cache_key)
        if cached is not None:
            return cached

    # Use split/bonus adjusted prices for accurate multi-year backtesting
    df, as_of = await market_data.fetch_daily_df(fetch_sym, yf_period="5y", auto_adjust=True)
    result = await asyncio.to_thread(partial(_run_backtest_sync, fetch_sym, df, strategy, as_of))
    if result.data_available:
        with _bt_lock:
            _bt_cache[cache_key] = result
    return result


async def evaluate_all_strategies(symbol: str) -> list[BacktestResponse]:
    """Run all 4 backtest strategies sharing a single 5Y OHLCV fetch."""
    fetch_sym = market_data.resolve_fetch_symbol(symbol)
    df, as_of = await market_data.fetch_daily_df(fetch_sym, yf_period="5y", auto_adjust=True)

    async def _run_one(strat: StrategyEnum) -> BacktestResponse:
        cache_key = f"{fetch_sym}:{strat.value}"
        with _bt_lock:
            cached = _bt_cache.get(cache_key)
            if cached is not None:
                return cached
        res = await asyncio.to_thread(partial(_run_backtest_sync, fetch_sym, df, strat, as_of))
        if res.data_available:
            with _bt_lock:
                _bt_cache[cache_key] = res
        return res

    return await asyncio.gather(*[_run_one(strat) for strat in StrategyEnum])


def warmup_numba() -> None:
    """Retained as no-op after switching to zero-JIT NumPy simulation."""
    return None
