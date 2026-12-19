"""Terminal Indicator Registry Engine (extends existing app/services/indicators.py using `ta` + pandas).

Every indicator:
- Uses `ta` or documented pandas/numpy formulas (no TA-Lib native dependency).
- Preserves warm-up None values until enough bars exist (no look-ahead).
- Checks real volume availability before computing volume-based indicators (never returns fake zeros).
- Supports caching keyed by (symbol, timeframe, params_json, last_candle_timestamp).
"""

from __future__ import annotations

from dataclasses import dataclass, field
import hashlib
import json
import math
import threading
from typing import Any, Callable

import numpy as np
import pandas as pd
from ta.momentum import ROCIndicator, RSIIndicator, StochRSIIndicator, StochasticOscillator, WilliamsRIndicator
from ta.trend import ADXIndicator, AroonIndicator, CCIIndicator, EMAIndicator, MACD, PSARIndicator, SMAIndicator, WMAIndicator
from ta.volatility import AverageTrueRange, BollingerBands, DonchianChannel, KeltnerChannel
from ta.volume import ChaikinMoneyFlowIndicator, MFIIndicator, OnBalanceVolumeIndicator

from app.services.indicators import _num, compute_support_resistance
from app.terminal.data.models import TerminalCandle


def _clean_series(s: pd.Series, digits: int = 4) -> list[float | None]:
    out: list[float | None] = []
    for v in s.tolist():
        out.append(_num(v, digits))
    return out


def _has_real_volume(df: pd.DataFrame) -> bool:
    if "Volume" not in df.columns:
        return False
    vol = df["Volume"].astype(float).fillna(0.0)
    return bool((vol > 0).any())


def _wma(series: pd.Series, length: int) -> pd.Series:
    """Weighted Moving Average: linear weights 1..length."""
    weights = np.arange(1, length + 1, dtype=float)
    return series.rolling(length).apply(lambda x: float(np.dot(x, weights) / weights.sum()), raw=True)


def _hma(series: pd.Series, length: int) -> pd.Series:
    """Hull Moving Average: WMA(2*WMA(n/2) - WMA(n), sqrt(n))."""
    half = max(1, int(length / 2))
    sqrt_n = max(1, int(math.sqrt(length)))
    diff = 2.0 * _wma(series, half) - _wma(series, length)
    return _wma(diff, sqrt_n)


def _supertrend(df: pd.DataFrame, period: int = 10, multiplier: float = 3.0) -> tuple[pd.Series, pd.Series]:
    """Supertrend using ATR bands with directional flip persistence (no look-ahead)."""
    atr = AverageTrueRange(df["High"], df["Low"], df["Close"], window=period).average_true_range()
    hl2 = (df["High"] + df["Low"]) / 2.0
    upper = hl2 + multiplier * atr
    lower = hl2 - multiplier * atr

    final_upper = upper.copy()
    final_lower = lower.copy()
    st = pd.Series(np.nan, index=df.index, dtype=float)
    direction = pd.Series(np.nan, index=df.index, dtype=float)

    for i in range(len(df)):
        if i == 0 or pd.isna(atr.iloc[i]):
            continue
        if pd.notna(final_upper.iloc[i - 1]):
            if upper.iloc[i] < final_upper.iloc[i - 1] or df["Close"].iloc[i - 1] > final_upper.iloc[i - 1]:
                final_upper.iloc[i] = upper.iloc[i]
            else:
                final_upper.iloc[i] = final_upper.iloc[i - 1]
        if pd.notna(final_lower.iloc[i - 1]):
            if lower.iloc[i] > final_lower.iloc[i - 1] or df["Close"].iloc[i - 1] < final_lower.iloc[i - 1]:
                final_lower.iloc[i] = lower.iloc[i]
            else:
                final_lower.iloc[i] = final_lower.iloc[i - 1]

        prev_st = st.iloc[i - 1]
        if pd.isna(prev_st):
            if df["Close"].iloc[i] >= final_upper.iloc[i]:
                st.iloc[i] = final_lower.iloc[i]
                direction.iloc[i] = 1.0
            else:
                st.iloc[i] = final_upper.iloc[i]
                direction.iloc[i] = -1.0
        elif prev_st == final_upper.iloc[i - 1]:
            if df["Close"].iloc[i] <= final_upper.iloc[i]:
                st.iloc[i] = final_upper.iloc[i]
                direction.iloc[i] = -1.0
            else:
                st.iloc[i] = final_lower.iloc[i]
                direction.iloc[i] = 1.0
        else:
            if df["Close"].iloc[i] >= final_lower.iloc[i]:
                st.iloc[i] = final_lower.iloc[i]
                direction.iloc[i] = 1.0
            else:
                st.iloc[i] = final_upper.iloc[i]
                direction.iloc[i] = -1.0
    return st, direction


def _compute_pivots(prev_h: float, prev_l: float, prev_c: float, mode: str) -> dict[str, float]:
    pp = (prev_h + prev_l + prev_c) / 3.0
    rng = prev_h - prev_l
    if mode == "fib":
        return {
            "P": round(pp, 4),
            "R1": round(pp + 0.382 * rng, 4),
            "R2": round(pp + 0.618 * rng, 4),
            "R3": round(pp + 1.0 * rng, 4),
            "S1": round(pp - 0.382 * rng, 4),
            "S2": round(pp - 0.618 * rng, 4),
            "S3": round(pp - 1.0 * rng, 4),
        }
    if mode == "camarilla":
        return {
            "P": round(pp, 4),
            "R1": round(prev_c + rng * 1.1 / 12.0, 4),
            "R2": round(prev_c + rng * 1.1 / 6.0, 4),
            "R3": round(prev_c + rng * 1.1 / 4.0, 4),
            "S1": round(prev_c - rng * 1.1 / 12.0, 4),
            "S2": round(prev_c - rng * 1.1 / 6.0, 4),
            "S3": round(prev_c - rng * 1.1 / 4.0, 4),
        }
    # Classic floor pivots
    return {
        "P": round(pp, 4),
        "R1": round(2.0 * pp - prev_l, 4),
        "R2": round(pp + rng, 4),
        "R3": round(prev_h + 2.0 * (pp - prev_l), 4),
        "S1": round(2.0 * pp - prev_h, 4),
        "S2": round(pp - rng, 4),
        "S3": round(prev_l - 2.0 * (prev_h - pp), 4),
    }


@dataclass(frozen=True)
class IndicatorSpec:
    id: str
    name: str
    category: str  # Trend | Momentum | Volatility | Volume | Levels
    pane: str  # main | separate | levels
    description: str
    default_params: dict[str, Any] = field(default_factory=dict)
    requires_volume: bool = False
    color: str = "#F5B942"
    fn: Callable[[pd.DataFrame, dict[str, Any]], dict[str, Any]] = lambda df, p: {}


def _build_registry() -> dict[str, IndicatorSpec]:
    specs: list[IndicatorSpec] = [
        # --- TREND (10) ---
        IndicatorSpec(
            id="sma", name="Simple Moving Average (SMA)", category="Trend", pane="main",
            description="Average closing price over the last N candles.",
            default_params={"length": 20}, color="#F5B942",
            fn=lambda df, p: {"lines": {"sma": _clean_series(SMAIndicator(df["Close"], window=int(p.get("length", 20))).sma_indicator())}},
        ),
        IndicatorSpec(
            id="ema", name="Exponential Moving Average (EMA)", category="Trend", pane="main",
            description="Moving average giving higher weight to recent closes.",
            default_params={"length": 20}, color="#60A5FA",
            fn=lambda df, p: {"lines": {"ema": _clean_series(EMAIndicator(df["Close"], window=int(p.get("length", 20))).ema_indicator())}},
        ),
        IndicatorSpec(
            id="wma", name="Weighted Moving Average (WMA)", category="Trend", pane="main",
            description="Linearly weighted moving average (recent bars weighted highest).",
            default_params={"length": 20}, color="#A78BFA",
            fn=lambda df, p: {"lines": {"wma": _clean_series(WMAIndicator(df["Close"], window=int(p.get("length", 20))).wma())}},
        ),
        IndicatorSpec(
            id="vwma", name="Volume-Weighted MA (VWMA)", category="Trend", pane="main",
            description="Moving average weighted by trading volume.",
            default_params={"length": 20}, requires_volume=True, color="#2DD4BF",
            fn=lambda df, p: {
                "lines": {
                    "vwma": _clean_series(
                        (df["Close"] * df["Volume"]).rolling(int(p.get("length", 20))).sum()
                        / df["Volume"].rolling(int(p.get("length", 20))).sum().replace(0, np.nan)
                    )
                }
            },
        ),
        IndicatorSpec(
            id="hma", name="Hull Moving Average (HMA)", category="Trend", pane="main",
            description="Low-lag trend average using nested WMAs.",
            default_params={"length": 16}, color="#F472B6",
            fn=lambda df, p: {"lines": {"hma": _clean_series(_hma(df["Close"], int(p.get("length", 16))))}},
        ),
        IndicatorSpec(
            id="supertrend", name="Supertrend", category="Trend", pane="main",
            description="ATR-based dynamic trend trailing line.",
            default_params={"period": 10, "multiplier": 3.0}, color="#34D399",
            fn=lambda df, p: (lambda st, d: {"lines": {"supertrend": _clean_series(st), "direction": _clean_series(d, 0)}})(
                *_supertrend(df, int(p.get("period", 10)), float(p.get("multiplier", 3.0)))
            ),
        ),
        IndicatorSpec(
            id="psar", name="Parabolic SAR", category="Trend", pane="main",
            description="Stop-and-reverse dots tracking trend acceleration.",
            default_params={"step": 0.02, "max_step": 0.2}, color="#FBBF24",
            fn=lambda df, p: {
                "lines": {
                    "psar": _clean_series(
                        PSARIndicator(df["High"], df["Low"], df["Close"], step=float(p.get("step", 0.02)), max_step=float(p.get("max_step", 0.2))).psar()
                    )
                }
            },
        ),
        IndicatorSpec(
            id="ichimoku", name="Ichimoku Cloud", category="Trend", pane="main",
            description="Tenkan, Kijun, Senkou A/B lines (no forward shift leak on close series).",
            default_params={"conv": 9, "base": 26, "span_b": 52}, color="#38BDF8",
            fn=lambda df, p: (
                lambda c, b, sb: {
                    "lines": {
                        "tenkan": _clean_series((df["High"].rolling(c).max() + df["Low"].rolling(c).min()) / 2.0),
                        "kijun": _clean_series((df["High"].rolling(b).max() + df["Low"].rolling(b).min()) / 2.0),
                        "senkou_a": _clean_series(
                            (((df["High"].rolling(c).max() + df["Low"].rolling(c).min()) / 2.0)
                             + ((df["High"].rolling(b).max() + df["Low"].rolling(b).min()) / 2.0)) / 2.0
                        ),
                        "senkou_b": _clean_series((df["High"].rolling(sb).max() + df["Low"].rolling(sb).min()) / 2.0),
                    }
                }
            )(int(p.get("conv", 9)), int(p.get("base", 26)), int(p.get("span_b", 52))),
        ),
        IndicatorSpec(
            id="adx", name="ADX / DMI", category="Trend", pane="separate",
            description="Measures trend strength (0–100) alongside +DI and -DI.",
            default_params={"length": 14}, color="#F5B942",
            fn=lambda df, p: (
                lambda ind: {
                    "lines": {
                        "adx": _clean_series(ind.adx(), 2),
                        "plus_di": _clean_series(ind.adx_pos(), 2),
                        "minus_di": _clean_series(ind.adx_neg(), 2),
                    }
                }
            )(ADXIndicator(df["High"], df["Low"], df["Close"], window=int(p.get("length", 14)))),
        ),
        IndicatorSpec(
            id="aroon", name="Aroon Up / Down", category="Trend", pane="separate",
            description="Time since highest high and lowest low within window.",
            default_params={"length": 25}, color="#60A5FA",
            fn=lambda df, p: (
                lambda ind: {
                    "lines": {
                        "aroon_up": _clean_series(ind.aroon_up(), 2),
                        "aroon_down": _clean_series(ind.aroon_down(), 2),
                    }
                }
            )(AroonIndicator(df["High"], df["Low"], window=int(p.get("length", 25)))),
        ),

        # --- MOMENTUM (7) ---
        IndicatorSpec(
            id="rsi", name="Relative Strength Index (RSI)", category="Momentum", pane="separate",
            description="Momentum oscillator (0–100). >70 stretched up, <30 stretched down.",
            default_params={"length": 14}, color="#A78BFA",
            fn=lambda df, p: {"lines": {"rsi": _clean_series(RSIIndicator(df["Close"], window=int(p.get("length", 14))).rsi(), 2)}},
        ),
        IndicatorSpec(
            id="stoch", name="Stochastic Oscillator", category="Momentum", pane="separate",
            description="Close position relative to high-low range (%K and %D).",
            default_params={"window": 14, "smooth_window": 3}, color="#34D399",
            fn=lambda df, p: (
                lambda ind: {
                    "lines": {
                        "stoch_k": _clean_series(ind.stoch(), 2),
                        "stoch_d": _clean_series(ind.stoch_signal(), 2),
                    }
                }
            )(StochasticOscillator(df["High"], df["Low"], df["Close"], window=int(p.get("window", 14)), smooth_window=int(p.get("smooth_window", 3)))),
        ),
        IndicatorSpec(
            id="stoch_rsi", name="Stochastic RSI", category="Momentum", pane="separate",
            description="Stochastic applied to RSI values (0–1).",
            default_params={"length": 14, "smooth1": 3, "smooth2": 3}, color="#F472B6",
            fn=lambda df, p: (
                lambda ind: {
                    "lines": {
                        "stoch_rsi_k": _clean_series(ind.stochrsi_k(), 4),
                        "stoch_rsi_d": _clean_series(ind.stochrsi_d(), 4),
                    }
                }
            )(StochRSIIndicator(df["Close"], window=int(p.get("length", 14)), smooth1=int(p.get("smooth1", 3)), smooth2=int(p.get("smooth2", 3)))),
        ),
        IndicatorSpec(
            id="macd", name="MACD", category="Momentum", pane="separate",
            description="Trend-momentum difference between fast and slow EMAs plus signal/histogram.",
            default_params={"fast": 12, "slow": 26, "signal": 9}, color="#38BDF8",
            fn=lambda df, p: (
                lambda ind: {
                    "lines": {
                        "macd": _clean_series(ind.macd(), 4),
                        "signal": _clean_series(ind.macd_signal(), 4),
                        "hist": _clean_series(ind.macd_diff(), 4),
                    }
                }
            )(MACD(df["Close"], window_fast=int(p.get("fast", 12)), window_slow=int(p.get("slow", 26)), window_sign=int(p.get("signal", 9)))),
        ),
        IndicatorSpec(
            id="roc", name="Rate of Change (ROC)", category="Momentum", pane="separate",
            description="Percentage change between current close and N bars ago.",
            default_params={"length": 12}, color="#FBBF24",
            fn=lambda df, p: {"lines": {"roc": _clean_series(ROCIndicator(df["Close"], window=int(p.get("length", 12))).roc(), 2)}},
        ),
        IndicatorSpec(
            id="williams_r", name="Williams %R", category="Momentum", pane="separate",
            description="Momentum oscillator (-100 to 0) comparing close to recent range.",
            default_params={"length": 14}, color="#F87171",
            fn=lambda df, p: {"lines": {"williams_r": _clean_series(WilliamsRIndicator(df["High"], df["Low"], df["Close"], lbp=int(p.get("length", 14))).williams_r(), 2)}},
        ),
        IndicatorSpec(
            id="cci", name="Commodity Channel Index (CCI)", category="Momentum", pane="separate",
            description="Deviation of typical price from its statistical mean.",
            default_params={"length": 20}, color="#2DD4BF",
            fn=lambda df, p: {"lines": {"cci": _clean_series(CCIIndicator(df["High"], df["Low"], df["Close"], window=int(p.get("length", 20))).cci(), 2)}},
        ),

        # --- VOLATILITY (5) ---
        IndicatorSpec(
            id="atr", name="Average True Range (ATR)", category="Volatility", pane="separate",
            description="Average candle range capturing gaps and volatility.",
            default_params={"length": 14}, color="#F5B942",
            fn=lambda df, p: {"lines": {"atr": _clean_series(AverageTrueRange(df["High"], df["Low"], df["Close"], window=int(p.get("length", 14))).average_true_range(), 4)}},
        ),
        IndicatorSpec(
            id="bollinger", name="Bollinger Bands", category="Volatility", pane="main",
            description="SMA +/- k standard deviations plus bandwidth %.",
            default_params={"length": 20, "std": 2.0}, color="#94A3B8",
            fn=lambda df, p: (
                lambda bb: {
                    "lines": {
                        "bb_upper": _clean_series(bb.bollinger_hband(), 4),
                        "bb_mid": _clean_series(bb.bollinger_mavg(), 4),
                        "bb_lower": _clean_series(bb.bollinger_lband(), 4),
                        "bb_width": _clean_series(bb.bollinger_wband(), 2),
                    }
                }
            )(BollingerBands(df["Close"], window=int(p.get("length", 20)), window_dev=float(p.get("std", 2.0)))),
        ),
        IndicatorSpec(
            id="keltner", name="Keltner Channels", category="Volatility", pane="main",
            description="EMA +/- ATR-based volatility envelope.",
            default_params={"length": 20, "atr_length": 10}, color="#60A5FA",
            fn=lambda df, p: (
                lambda kc: {
                    "lines": {
                        "kc_upper": _clean_series(kc.keltner_channel_hband(), 4),
                        "kc_mid": _clean_series(kc.keltner_channel_mband(), 4),
                        "kc_lower": _clean_series(kc.keltner_channel_lband(), 4),
                    }
                }
            )(KeltnerChannel(df["High"], df["Low"], df["Close"], window=int(p.get("length", 20)), window_atr=int(p.get("atr_length", 10)))),
        ),
        IndicatorSpec(
            id="donchian", name="Donchian Channels", category="Volatility", pane="main",
            description="Rolling highest high and lowest low channel.",
            default_params={"length": 20}, color="#2DD4BF",
            fn=lambda df, p: (
                lambda dc: {
                    "lines": {
                        "dc_upper": _clean_series(dc.donchian_channel_hband(), 4),
                        "dc_mid": _clean_series(dc.donchian_channel_mband(), 4),
                        "dc_lower": _clean_series(dc.donchian_channel_lband(), 4),
                    }
                }
            )(DonchianChannel(df["High"], df["Low"], df["Close"], window=int(p.get("length", 20)))),
        ),
        IndicatorSpec(
            id="hv", name="Historical Volatility (HV)", category="Volatility", pane="separate",
            description="Annualized standard deviation of log returns (%).",
            default_params={"length": 20}, color="#F472B6",
            fn=lambda df, p: {
                "lines": {
                    "hv": _clean_series(
                        np.log(df["Close"] / df["Close"].shift(1)).rolling(int(p.get("length", 20))).std() * math.sqrt(252) * 100.0,
                        2,
                    )
                }
            },
        ),

        # --- VOLUME (5) ---
        IndicatorSpec(
            id="obv", name="On-Balance Volume (OBV)", category="Volume", pane="separate",
            description="Cumulative volume flow adding on up closes, subtracting on down closes.",
            requires_volume=True, color="#34D399",
            fn=lambda df, p: {"lines": {"obv": _clean_series(OnBalanceVolumeIndicator(df["Close"], df["Volume"]).on_balance_volume(), 2)}},
        ),
        IndicatorSpec(
            id="vwap", name="VWAP (Session / Anchored)", category="Volume", pane="main",
            description="Volume-weighted average typical price accumulated per UTC date (or from anchor_index).",
            default_params={"anchor_index": 0}, requires_volume=True, color="#FBBF24",
            fn=lambda df, p: (
                lambda tp, idx: {
                    "lines": {
                        "vwap": _clean_series(
                            (tp.iloc[idx:] * df["Volume"].iloc[idx:]).cumsum()
                            / df["Volume"].iloc[idx:].cumsum().replace(0, np.nan)
                        )
                    }
                }
            )((df["High"] + df["Low"] + df["Close"]) / 3.0, max(0, int(p.get("anchor_index", 0)))),
        ),
        IndicatorSpec(
            id="mfi", name="Money Flow Index (MFI)", category="Volume", pane="separate",
            description="Volume-weighted RSI oscillator (0–100).",
            default_params={"length": 14}, requires_volume=True, color="#38BDF8",
            fn=lambda df, p: {"lines": {"mfi": _clean_series(MFIIndicator(df["High"], df["Low"], df["Close"], df["Volume"], window=int(p.get("length", 14))).money_flow_index(), 2)}},
        ),
        IndicatorSpec(
            id="cmf", name="Chaikin Money Flow (CMF)", category="Volume", pane="separate",
            description="Buying/selling pressure over N periods (-1 to +1).",
            default_params={"length": 20}, requires_volume=True, color="#A78BFA",
            fn=lambda df, p: {"lines": {"cmf": _clean_series(ChaikinMoneyFlowIndicator(df["High"], df["Low"], df["Close"], df["Volume"], window=int(p.get("length", 20))).chaikin_money_flow(), 4)}},
        ),
        IndicatorSpec(
            id="rvol", name="Relative Volume (RVOL)", category="Volume", pane="separate",
            description="Current volume divided by N-bar average volume.",
            default_params={"length": 20}, requires_volume=True, color="#F5B942",
            fn=lambda df, p: {
                "lines": {
                    "rvol": _clean_series(
                        df["Volume"] / df["Volume"].rolling(int(p.get("length", 20))).mean().replace(0, np.nan),
                        2,
                    )
                }
            },
        ),

        # --- LEVELS (5) ---
        IndicatorSpec(
            id="pivots_classic", name="Classic Pivot Points", category="Levels", pane="levels",
            description="Floor trader P, R1–R3, S1–S3 from previous completed candle.",
            color="#F5B942",
            fn=lambda df, p: {
                "levels": _compute_pivots(float(df["High"].iloc[-2]), float(df["Low"].iloc[-2]), float(df["Close"].iloc[-2]), "classic")
                if len(df) >= 2 else {}
            },
        ),
        IndicatorSpec(
            id="pivots_fib", name="Fibonacci Pivot Points", category="Levels", pane="levels",
            description="Pivot levels spaced at 0.382 / 0.618 / 1.0 of prior candle range.",
            color="#60A5FA",
            fn=lambda df, p: {
                "levels": _compute_pivots(float(df["High"].iloc[-2]), float(df["Low"].iloc[-2]), float(df["Close"].iloc[-2]), "fib")
                if len(df) >= 2 else {}
            },
        ),
        IndicatorSpec(
            id="pivots_camarilla", name="Camarilla Pivot Points", category="Levels", pane="levels",
            description="Tighter intraday R1–R3 / S1–S3 levels derived from prior close & range.",
            color="#A78BFA",
            fn=lambda df, p: {
                "levels": _compute_pivots(float(df["High"].iloc[-2]), float(df["Low"].iloc[-2]), float(df["Close"].iloc[-2]), "camarilla")
                if len(df) >= 2 else {}
            },
        ),
        IndicatorSpec(
            id="swings", name="Swing Highs / Lows", category="Levels", pane="levels",
            description="Confirmed local swing extremes (lookback window on each side).",
            default_params={"window": 3}, color="#34D399",
            fn=lambda df, p: _detect_swings(df, int(p.get("window", 3))),
        ),
        IndicatorSpec(
            id="support_resistance", name="Support & Resistance Zones", category="Levels", pane="levels",
            description="Clustered support & resistance levels (reuses existing indicators.py).",
            default_params={"window": 5}, color="#F5B942",
            fn=lambda df, p: (lambda sr: {"levels": {"support": sr.support, "resistance": sr.resistance}})(
                compute_support_resistance(df, window=int(p.get("window", 5)))
            ),
        ),
    ]
    return {s.id: s for s in specs}


def _detect_swings(df: pd.DataFrame, window: int = 3) -> dict[str, Any]:
    highs: list[dict[str, Any]] = []
    lows: list[dict[str, Any]] = []
    if len(df) >= window * 2 + 1:
        h = df["High"].reset_index(drop=True)
        l = df["Low"].reset_index(drop=True)
        ts = df["Timestamp"].reset_index(drop=True)
        for i in range(window, len(df) - window):
            if h.iloc[i] >= h.iloc[i - window : i + window + 1].max():
                highs.append({"timestamp": str(ts.iloc[i]), "price": round(float(h.iloc[i]), 4)})
            if l.iloc[i] <= l.iloc[i - window : i + window + 1].min():
                lows.append({"timestamp": str(ts.iloc[i]), "price": round(float(l.iloc[i]), 4)})
    return {"levels": {"swing_highs": highs[-8:], "swing_lows": lows[-8:]}}


REGISTRY: dict[str, IndicatorSpec] = _build_registry()

_cache_lock = threading.RLock()
_indicator_cache: dict[str, dict[str, Any]] = {}


def list_catalog() -> list[dict[str, Any]]:
    return [
        {
            "id": spec.id,
            "name": spec.name,
            "category": spec.category,
            "pane": spec.pane,
            "description": spec.description,
            "default_params": spec.default_params,
            "requires_volume": spec.requires_volume,
            "color": spec.color,
        }
        for spec in REGISTRY.values()
    ]


def candles_to_df(candles: list[TerminalCandle]) -> pd.DataFrame:
    return pd.DataFrame(
        [
            {
                "Timestamp": c.timestamp,
                "Open": float(c.open),
                "High": float(c.high),
                "Low": float(c.low),
                "Close": float(c.close),
                "Volume": float(c.volume),
            }
            for c in candles
        ]
    )


def compute_indicators(
    candles: list[TerminalCandle],
    requests: list[dict[str, Any]],
    *,
    symbol: str,
    timeframe: str,
) -> tuple[dict[str, Any], bool]:
    """Compute requested indicators with caching keyed by (symbol, timeframe, params, last_candle_time)."""
    if not candles:
        return {}, False

    last_ts = candles[-1].timestamp
    raw_key = json.dumps(
        {"s": symbol.upper(), "tf": timeframe.lower(), "last": last_ts, "req": requests, "n": len(candles)},
        sort_keys=True,
    )
    cache_key = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()

    with _cache_lock:
        if cache_key in _indicator_cache:
            return _indicator_cache[cache_key], True

    df = candles_to_df(candles)
    has_vol = _has_real_volume(df)
    timestamps = [c.timestamp for c in candles]
    results: dict[str, Any] = {}

    for item in requests:
        ind_id = str(item.get("id", "")).strip().lower()
        params = item.get("params") or {}
        spec = REGISTRY.get(ind_id)
        if spec is None:
            results[ind_id] = {"available": False, "reason": "Unknown indicator id."}
            continue
        if spec.requires_volume and not has_vol:
            results[ind_id] = {
                "available": False,
                "name": spec.name,
                "category": spec.category,
                "pane": spec.pane,
                "reason": "Volume data not available for this instrument.",
            }
            continue
        merged_params = {**spec.default_params, **params}
        try:
            computed = spec.fn(df, merged_params)
            # Align line outputs cleanly to candle timestamps
            payload: dict[str, Any] = {
                "available": True,
                "name": spec.name,
                "category": spec.category,
                "pane": spec.pane,
                "color": spec.color,
                "params": merged_params,
            }
            if "lines" in computed:
                lines_out: dict[str, list[dict[str, Any]]] = {}
                for line_key, vals in computed["lines"].items():
                    # Align length safely if VWAP anchored starts after index 0
                    if len(vals) < len(timestamps):
                        ts_slice = timestamps[len(timestamps) - len(vals) :]
                    else:
                        ts_slice = timestamps
                    lines_out[line_key] = [
                        {"timestamp": ts, "value": v}
                        for ts, v in zip(ts_slice, vals)
                        if v is not None
                    ]
                payload["lines"] = lines_out
            if "levels" in computed:
                payload["levels"] = computed["levels"]
            results[ind_id] = payload
        except Exception as exc:
            results[ind_id] = {
                "available": False,
                "name": spec.name,
                "reason": f"Calculation error: {str(exc)[:120]}",
            }

    with _cache_lock:
        if len(_indicator_cache) >= 256:
            _indicator_cache.pop(next(iter(_indicator_cache)))
        _indicator_cache[cache_key] = results
    return results, False
