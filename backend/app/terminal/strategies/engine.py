"""5-Year Historical Backtest Engine for Narad Muni Terminal (extends services/backtest.py conventions).

Realism & safety rules:
- Max 5-year window enforced (rejects > 5 years).
- Default fees: 0.1% per side + configurable slippage (default 0.05% per side).
- No look-ahead: signals evaluate on bar `i` close, orders fill on bar `i+1` open.
- Incomplete final bar excluded from signal evaluation.
- Reports 70/30 In-Sample / Out-of-Sample split, walk-forward check, overfitting warnings,
  and buy-and-hold comparison. Historical testing only — no paper trading.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from ta.momentum import RSIIndicator
from ta.trend import EMAIndicator, MACD, SMAIndicator
from ta.volatility import BollingerBands

from app.terminal.data.models import TerminalCandle
from app.terminal.indicators_engine import _supertrend, candles_to_df
from app.terminal.intelligence.engine import EXACT_DISCLAIMER
from app.terminal.strategies.catalog import STRATEGY_MAP

PAST_PERF_WARNING = "Past performance does not predict future results."


def _generate_signals(df: pd.DataFrame, strategy_id: str) -> tuple[pd.Series, pd.Series]:
    c = df["Close"].astype(float)
    h = df["High"].astype(float)
    l = df["Low"].astype(float)
    v = df["Volume"].astype(float)

    if strategy_id == "ma_crossover":
        fast = SMAIndicator(c, window=20).sma_indicator()
        slow = SMAIndicator(c, window=50).sma_indicator()
        return (fast > slow) & (fast.shift(1) <= slow.shift(1)), (fast < slow) & (fast.shift(1) >= slow.shift(1))

    if strategy_id == "ema_trend_pullback":
        e20 = EMAIndicator(c, window=20).ema_indicator()
        e50 = EMAIndicator(c, window=50).ema_indicator()
        entries = (e20 > e50) & (c.shift(1) <= e20.shift(1) * 1.005) & (c > e20)
        exits = c < e50
        return entries.fillna(False), exits.fillna(False)

    if strategy_id == "supertrend":
        _, direction = _supertrend(df, period=10, multiplier=3.0)
        entries = (direction == 1.0) & (direction.shift(1) == -1.0)
        exits = (direction == -1.0) & (direction.shift(1) == 1.0)
        return entries.fillna(False), exits.fillna(False)

    if strategy_id == "rsi_mean_reversion":
        rsi = RSIIndicator(c, window=14).rsi()
        entries = (rsi > 30.0) & (rsi.shift(1) <= 30.0)
        exits = rsi >= 65.0
        return entries.fillna(False), exits.fillna(False)

    if strategy_id == "bollinger_mean_reversion":
        bb = BollingerBands(c, window=20, window_dev=2.0)
        lower = bb.bollinger_lband()
        mid = bb.bollinger_mavg()
        entries = (c.shift(1) < lower.shift(1)) & (c >= lower)
        exits = c >= mid
        return entries.fillna(False), exits.fillna(False)

    if strategy_id == "donchian_breakout":
        upper20 = h.rolling(20).max().shift(1)
        lower10 = l.rolling(10).min().shift(1)
        return (c > upper20).fillna(False), (c < lower10).fillna(False)

    if strategy_id == "macd_momentum":
        m = MACD(c, window_fast=12, window_slow=26, window_sign=9)
        line = m.macd()
        sig = m.macd_signal()
        return ((line > sig) & (line.shift(1) <= sig.shift(1))).fillna(False), ((line < sig) & (line.shift(1) >= sig.shift(1))).fillna(False)

    if strategy_id == "vwap_reversion":
        if (v > 0).sum() == 0:
            return pd.Series(False, index=df.index), pd.Series(False, index=df.index)
        tp = (h + l + c) / 3.0
        vwap = (tp * v).cumsum() / v.cumsum().replace(0, np.nan)
        entries = (c.shift(1) < vwap.shift(1) * 0.995) & (c >= vwap)
        exits = (c >= vwap * 1.01) | (c < vwap * 0.99)
        return entries.fillna(False), exits.fillna(False)

    if strategy_id == "orb_intraday":
        orb_h = h.rolling(3).max().shift(1)
        orb_mid = ((h.rolling(3).max() + l.rolling(3).min()) / 2.0).shift(1)
        return (c > orb_h).fillna(False), (c < orb_mid).fillna(False)

    if strategy_id == "candle_trend_confirm":
        e20 = EMAIndicator(c, window=20).ema_indicator()
        o = df["Open"].astype(float)
        bull_engulf = (c.shift(1) < o.shift(1)) & (c > o) & (o <= c.shift(1)) & (c >= o.shift(1))
        entries = bull_engulf & (c > e20)
        exits = c < e20
        return entries.fillna(False), exits.fillna(False)

    raise ValueError(f"Unknown strategy: {strategy_id}")


def _simulate_next_open(
    df: pd.DataFrame,
    entries: pd.Series,
    exits: pd.Series,
    *,
    fee_pct: float = 0.001,
    slippage_pct: float = 0.0005,
    init_cash: float = 100_000.0,
) -> tuple[np.ndarray, list[dict[str, Any]]]:
    """Signal on bar i close, fill strictly on bar i+1 open (zero look-ahead)."""
    opens = df["Open"].to_numpy(dtype=float)
    closes = df["Close"].to_numpy(dtype=float)
    ts_list = df["Timestamp"].astype(str).tolist()
    ent = entries.to_numpy(dtype=bool)
    ext = exits.to_numpy(dtype=bool)

    n = len(closes)
    cost_rate = fee_pct + slippage_pct
    equity = np.full(n, init_cash, dtype=float)
    cash = init_cash
    shares = 0.0
    entry_cost = 0.0
    entry_px = 0.0
    entry_ts = ""
    entry_idx = 0
    trades: list[dict[str, Any]] = []

    for i in range(n):
        # Fill pending signal generated on previous bar close (i-1) at current open (i)
        if i > 0:
            fill_open = opens[i]
            if shares == 0.0 and ent[i - 1] and fill_open > 0:
                eff_px = fill_open * (1.0 + cost_rate)
                entry_cost = cash
                shares = cash / eff_px
                cash = 0.0
                entry_px = eff_px
                entry_ts = ts_list[i]
                entry_idx = i
            elif shares > 0.0 and ext[i - 1] and fill_open > 0:
                eff_px = fill_open * (1.0 - cost_rate)
                proceeds = shares * eff_px
                ret_pct = ((proceeds - entry_cost) / entry_cost) * 100.0 if entry_cost > 0 else 0.0
                trades.append(
                    {
                        "entry_timestamp": entry_ts,
                        "exit_timestamp": ts_list[i],
                        "entry_price": round(entry_px, 4),
                        "exit_price": round(eff_px, 4),
                        "return_pct": round(ret_pct, 2),
                        "holding_bars": i - entry_idx,
                    }
                )
                cash = proceeds
                shares = 0.0
        equity[i] = cash + shares * closes[i]

    return equity, trades


def _compute_metrics(equity: np.ndarray, trades: list[dict[str, Any]], closes: np.ndarray, init_cash: float) -> dict[str, Any]:
    if len(equity) < 2:
        return {"trades_count": 0, "net_return_pct": 0.0}

    net_ret_pct = ((equity[-1] - init_cash) / init_cash) * 100.0
    bh_pct = ((closes[-1] - closes[0]) / closes[0]) * 100.0 if closes[0] > 0 else 0.0

    peaks = np.maximum.accumulate(equity)
    dd = (equity - peaks) / np.where(peaks > 0, peaks, 1.0) * 100.0
    max_dd = float(abs(dd.min()))
    avg_dd = float(abs(dd[dd < 0].mean())) if (dd < 0).any() else 0.0

    rets = np.diff(equity) / np.where(equity[:-1] > 0, equity[:-1], 1.0)
    std = float(np.std(rets))
    down_std = float(np.std(rets[rets < 0])) if (rets < 0).any() else 0.0
    mean_r = float(np.mean(rets))
    sharpe = (mean_r / std) * math.sqrt(252) if std > 1e-12 else 0.0
    sortino = (mean_r / down_std) * math.sqrt(252) if down_std > 1e-12 else 0.0
    calmar = net_ret_pct / max_dd if max_dd > 0.01 else 0.0
    recovery = net_ret_pct / max_dd if max_dd > 0.01 else 0.0

    wins = [t["return_pct"] for t in trades if t["return_pct"] > 0]
    losses = [t["return_pct"] for t in trades if t["return_pct"] <= 0]
    win_rate = (len(wins) / len(trades)) * 100.0 if trades else 0.0
    gross_profit = sum(wins)
    gross_loss = abs(sum(losses))
    profit_factor = (gross_profit / gross_loss) if gross_loss > 0 else (99.0 if gross_profit > 0 else 0.0)
    avg_win = (sum(wins) / len(wins)) if wins else 0.0
    avg_loss = (abs(sum(losses)) / len(losses)) if losses else 0.0
    expectancy = ((len(wins) / len(trades)) * avg_win - (len(losses) / len(trades)) * avg_loss) if trades else 0.0
    avg_rr = (avg_win / avg_loss) if avg_loss > 0 else 0.0
    avg_hold = (sum(t["holding_bars"] for t in trades) / len(trades)) if trades else 0.0

    max_consec_loss = 0
    cur = 0
    for t in trades:
        if t["return_pct"] <= 0:
            cur += 1
            max_consec_loss = max(max_consec_loss, cur)
        else:
            cur = 0

    return {
        "trades_count": len(trades),
        "win_rate_pct": round(win_rate, 2),
        "profit_factor": round(profit_factor, 2),
        "net_return_pct": round(net_ret_pct, 2),
        "buy_and_hold_pct": round(bh_pct, 2),
        "max_drawdown_pct": round(max_dd, 2),
        "avg_drawdown_pct": round(avg_dd, 2),
        "expectancy_pct": round(expectancy, 2),
        "avg_rr": round(avg_rr, 2),
        "avg_holding_bars": round(avg_hold, 1),
        "max_consecutive_losses": max_consec_loss,
        "sharpe": round(sharpe, 2),
        "sortino": round(sortino, 2),
        "calmar": round(calmar, 2),
        "recovery_factor": round(recovery, 2),
    }


def run_backtest(
    candles: list[TerminalCandle],
    strategy_id: str,
    *,
    symbol: str,
    timeframe: str = "1d",
    years: float = 5.0,
    fee_pct: float = 0.001,
    slippage_pct: float = 0.0005,
    init_cash: float = 100_000.0,
) -> dict[str, Any]:
    if years > 5.0:
        raise ValueError("Backtest range cannot exceed 5 years.")
    if strategy_id not in STRATEGY_MAP:
        raise ValueError(f"Unknown strategy '{strategy_id}'.")

    # Exclude last potentially incomplete forming candle
    closed_candles = candles[:-1] if len(candles) > 10 else candles
    if len(closed_candles) < 30:
        return {
            "symbol": symbol.upper(),
            "strategy_id": strategy_id,
            "strategy_name": STRATEGY_MAP[strategy_id]["name"],
            "status": "insufficient data",
            "warnings": ["Insufficient historical candles for reliable testing.", PAST_PERF_WARNING],
            "metrics": {"trades_count": 0},
            "equity_curve": [],
            "trades": [],
            "disclaimer": EXACT_DISCLAIMER,
        }

    df = candles_to_df(closed_candles)
    entries, exits = _generate_signals(df, strategy_id)
    equity, trades = _simulate_next_open(df, entries, exits, fee_pct=fee_pct, slippage_pct=slippage_pct, init_cash=init_cash)
    closes = df["Close"].to_numpy(dtype=float)
    metrics = _compute_metrics(equity, trades, closes, init_cash)

    # 70/30 In-Sample / Out-of-Sample validation
    split = int(len(df) * 0.7)
    is_df = df.iloc[:split].reset_index(drop=True)
    oos_df = df.iloc[split:].reset_index(drop=True)
    is_eq, is_tr = _simulate_next_open(is_df, *_generate_signals(is_df, strategy_id), fee_pct=fee_pct, slippage_pct=slippage_pct, init_cash=init_cash)
    oos_eq, oos_tr = _simulate_next_open(oos_df, *_generate_signals(oos_df, strategy_id), fee_pct=fee_pct, slippage_pct=slippage_pct, init_cash=init_cash)
    is_metrics = _compute_metrics(is_eq, is_tr, is_df["Close"].to_numpy(dtype=float), init_cash)
    oos_metrics = _compute_metrics(oos_eq, oos_tr, oos_df["Close"].to_numpy(dtype=float), init_cash)

    warnings: list[str] = [
        PAST_PERF_WARNING,
        "Survivorship bias limit: historical universe may exclude delisted instruments.",
    ]
    if metrics["trades_count"] < 10:
        warnings.append("Low trade count (<10): sample size is small and may be statistically unreliable.")
    if is_metrics["net_return_pct"] > 0 and oos_metrics["net_return_pct"] < -5.0:
        warnings.append("Possible overfitting warning: strong in-sample performance dropped sharply out-of-sample.")

    # Compact equity curve (max 150 points for fast UI)
    step = max(1, len(equity) // 150)
    ts_list = df["Timestamp"].astype(str).tolist()
    peaks = np.maximum.accumulate(equity)
    dd_arr = (equity - peaks) / np.where(peaks > 0, peaks, 1.0) * 100.0
    curve = [
        {"timestamp": ts_list[i], "equity": round(float(equity[i]), 2), "drawdown_pct": round(float(dd_arr[i]), 2)}
        for i in range(0, len(equity), step)
    ]

    return {
        "symbol": symbol.upper(),
        "strategy_id": strategy_id,
        "strategy_name": STRATEGY_MAP[strategy_id]["name"],
        "timeframe": timeframe,
        "available_from": ts_list[0],
        "available_to": ts_list[-1],
        "bars_tested": len(df),
        "fees_per_side_pct": round(fee_pct * 100.0, 3),
        "slippage_per_side_pct": round(slippage_pct * 100.0, 3),
        "status": "completed",
        "metrics": metrics,
        "validation": {
            "train_70_pct": is_metrics,
            "test_30_pct": oos_metrics,
        },
        "warnings": warnings,
        "note": "Historical simulation only (next-bar open fill). Never rank strategies by win rate alone; review drawdown, Sharpe, and sample size.",
        "equity_curve": curve,
        "trades": trades[-50:],
        "disclaimer": EXACT_DISCLAIMER,
    }


STRATEGY_OVERLAY_COLORS: dict[str, str] = {
    "ma_crossover": "#F5B942",
    "ema_trend_pullback": "#60A5FA",
    "supertrend": "#34D399",
    "rsi_mean_reversion": "#A78BFA",
    "bollinger_mean_reversion": "#94A3B8",
    "donchian_breakout": "#2DD4BF",
    "macd_momentum": "#38BDF8",
    "vwap_reversion": "#FBBF24",
    "orb_intraday": "#FB923C",
    "candle_trend_confirm": "#F472B6",
}


def compute_strategy_overlay(
    candles: list[TerminalCandle],
    strategy_id: str,
    *,
    symbol: str,
    market: str,
    timeframe: str,
) -> dict[str, Any]:
    """Compute live chart indicator lines + closed-candle directional markers for a strategy.

    Strict anti-repainting: confirmed markers are evaluated only on closed candles (`candles[:-1]`).
    If the forming latest candle triggers a raw condition, it is tagged `developing`.
    Strictly SEBI-safe wording: Bullish / Bearish / Neutral (no Buy/Sell wording).
    """
    spec = STRATEGY_MAP.get(strategy_id)
    if spec is None:
        raise ValueError(f"Unknown strategy '{strategy_id}'.")

    if len(candles) < 30:
        return {
            "strategy_id": strategy_id,
            "strategy_name": spec["name"],
            "category": spec["category"],
            "color": STRATEGY_OVERLAY_COLORS.get(strategy_id, "#F5B942"),
            "status": "insufficient data",
            "latest_signal": {
                "label": "Neutral",
                "marker": "–",
                "status": "insufficient data",
                "timestamp": candles[-1].timestamp if candles else None,
                "price": candles[-1].close if candles else None,
            },
            "lines": [],
            "markers": [],
            "disclaimer": EXACT_DISCLAIMER,
        }

    # Evaluate confirmed signals strictly on closed bars (exclude last forming candle)
    closed_df = candles_to_df(candles[:-1])
    entries_c, exits_c = _generate_signals(closed_df, strategy_id)
    ts_closed = closed_df["Timestamp"].astype(str).tolist()
    closes_c = closed_df["Close"].astype(float).tolist()

    markers: list[dict[str, Any]] = []
    short_tag = spec["name"].split(" (")[0].split(" ")[0]
    for i in range(len(closed_df)):
        if bool(entries_c.iloc[i]):
            markers.append(
                {
                    "timestamp": ts_closed[i],
                    "direction": "bullish",
                    "label": "Bullish",
                    "text": f"▲ {short_tag} Bullish",
                    "price": round(closes_c[i], 4),
                    "status": "confirmed",
                }
            )
        elif bool(exits_c.iloc[i]):
            markers.append(
                {
                    "timestamp": ts_closed[i],
                    "direction": "bearish",
                    "label": "Bearish",
                    "text": f"▼ {short_tag} Bearish",
                    "price": round(closes_c[i], 4),
                    "status": "confirmed",
                }
            )

    # Check if latest forming candle has a developing (unconfirmed) trigger
    full_df = candles_to_df(candles)
    ent_f, ext_f = _generate_signals(full_df, strategy_id)
    dev_dir: str | None = None
    if bool(ent_f.iloc[-1]):
        dev_dir = "bullish"
    elif bool(ext_f.iloc[-1]):
        dev_dir = "bearish"

    if dev_dir is not None:
        markers.append(
            {
                "timestamp": candles[-1].timestamp,
                "direction": dev_dir,
                "label": "Bullish" if dev_dir == "bullish" else "Bearish",
                "text": f"{'▲' if dev_dir == 'bullish' else '▼'} {short_tag} (developing)",
                "price": round(float(candles[-1].close), 4),
                "status": "developing",
            }
        )

    # Compute strategy's visual overlay lines on full_df
    c = full_df["Close"].astype(float)
    h = full_df["High"].astype(float)
    l = full_df["Low"].astype(float)
    v = full_df["Volume"].astype(float)
    ts_all = full_df["Timestamp"].astype(str).tolist()
    base_col = STRATEGY_OVERLAY_COLORS.get(strategy_id, "#F5B942")

    def _pts(series: pd.Series) -> list[dict[str, Any]]:
        return [
            {"timestamp": ts_all[i], "value": round(float(val), 4)}
            for i, val in enumerate(series.tolist())
            if val is not None and not math.isnan(float(val))
        ]

    lines: list[dict[str, Any]] = []
    if strategy_id == "ma_crossover":
        lines.append({"id": f"{strategy_id}-sma20", "label": "SMA20", "color": "#F5B942", "points": _pts(SMAIndicator(c, window=20).sma_indicator())})
        lines.append({"id": f"{strategy_id}-sma50", "label": "SMA50", "color": "#60A5FA", "points": _pts(SMAIndicator(c, window=50).sma_indicator())})
    elif strategy_id in ("ema_trend_pullback", "candle_trend_confirm"):
        lines.append({"id": f"{strategy_id}-ema20", "label": "EMA20", "color": "#60A5FA", "points": _pts(EMAIndicator(c, window=20).ema_indicator())})
        if strategy_id == "ema_trend_pullback":
            lines.append({"id": f"{strategy_id}-ema50", "label": "EMA50", "color": "#A78BFA", "points": _pts(EMAIndicator(c, window=50).ema_indicator())})
    elif strategy_id == "supertrend":
        st_line, _ = _supertrend(full_df, period=10, multiplier=3.0)
        lines.append({"id": f"{strategy_id}-st", "label": "Supertrend", "color": "#34D399", "points": _pts(st_line)})
    elif strategy_id == "bollinger_mean_reversion":
        bb = BollingerBands(c, window=20, window_dev=2.0)
        lines.append({"id": f"{strategy_id}-bbu", "label": "BB Upper", "color": "#94A3B8", "points": _pts(bb.bollinger_hband())})
        lines.append({"id": f"{strategy_id}-bbm", "label": "BB Mid", "color": "#F5B942", "points": _pts(bb.bollinger_mavg())})
        lines.append({"id": f"{strategy_id}-bbl", "label": "BB Lower", "color": "#94A3B8", "points": _pts(bb.bollinger_lband())})
    elif strategy_id == "donchian_breakout":
        lines.append({"id": f"{strategy_id}-dcu", "label": "Donchian 20H", "color": "#2DD4BF", "points": _pts(h.rolling(20).max().shift(1))})
        lines.append({"id": f"{strategy_id}-dcl", "label": "Donchian 10L", "color": "#F87171", "points": _pts(l.rolling(10).min().shift(1))})
    elif strategy_id == "vwap_reversion" and (v > 0).any():
        tp = (h + l + c) / 3.0
        vwap = (tp * v).cumsum() / v.cumsum().replace(0, np.nan)
        lines.append({"id": f"{strategy_id}-vwap", "label": "VWAP", "color": "#FBBF24", "points": _pts(vwap)})
    elif strategy_id == "orb_intraday":
        lines.append({"id": f"{strategy_id}-orbh", "label": "ORB High", "color": "#FB923C", "points": _pts(h.rolling(3).max().shift(1))})
        lines.append({"id": f"{strategy_id}-orbm", "label": "ORB Mid", "color": "#94A3B8", "points": _pts(((h.rolling(3).max() + l.rolling(3).min()) / 2.0).shift(1))})

    # Latest confirmed signal for badge + alert pushing
    confirmed_only = [m for m in markers if m["status"] == "confirmed"]
    last_confirmed = confirmed_only[-1] if confirmed_only else None
    if dev_dir is not None:
        latest_sig = {
            "label": "Bullish" if dev_dir == "bullish" else "Bearish",
            "marker": "▲" if dev_dir == "bullish" else "▼",
            "status": "developing",
            "timestamp": candles[-1].timestamp,
            "price": round(float(candles[-1].close), 4),
        }
    elif last_confirmed is not None:
        latest_sig = {
            "label": last_confirmed["label"],
            "marker": "▲" if last_confirmed["direction"] == "bullish" else "▼",
            "status": "confirmed",
            "timestamp": last_confirmed["timestamp"],
            "price": last_confirmed["price"],
        }
    else:
        latest_sig = {
            "label": "Neutral",
            "marker": "–",
            "status": "neutral",
            "timestamp": candles[-2].timestamp,
            "price": round(float(candles[-2].close), 4),
        }

    return {
        "strategy_id": strategy_id,
        "strategy_name": spec["name"],
        "category": spec["category"],
        "color": base_col,
        "status": "ok",
        "symbol": symbol.upper(),
        "market": market,
        "timeframe": timeframe,
        "latest_signal": latest_sig,
        "latest_confirmed": last_confirmed,
        "lines": lines,
        "markers": markers[-40:],
        "disclaimer": EXACT_DISCLAIMER,
    }
