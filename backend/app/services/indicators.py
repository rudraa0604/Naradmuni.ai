from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from ta.momentum import RSIIndicator
from ta.trend import EMAIndicator, MACD, SMAIndicator
from ta.volatility import AverageTrueRange, BollingerBands
from ta.volume import OnBalanceVolumeIndicator

from app.schemas.technicals import (
    IndicatorSeriesPoint,
    LatestIndicators,
    PlainTechnicalNotes,
    SupportResistanceLevels,
)


def _num(val: Any, digits: int = 2) -> float | None:
    if val is None:
        return None
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return round(f, digits)
    except (TypeError, ValueError):
        return None


def _cluster_levels(values: list[float], tolerance_pct: float = 0.015) -> list[float]:
    """Cluster nearby price levels and return their cluster averages."""
    if not values:
        return []
    sorted_vals = sorted(values)
    clusters: list[list[float]] = [[sorted_vals[0]]]
    for val in sorted_vals[1:]:
        anchor = sum(clusters[-1]) / len(clusters[-1])
        if anchor > 0 and abs(val - anchor) / anchor <= tolerance_pct:
            clusters[-1].append(val)
        else:
            clusters.append([val])
    # Rank by cluster size first, then recency/price proximity handled by caller
    averaged = [(round(sum(c) / len(c), 2), len(c)) for c in clusters]
    return [price for price, _ in averaged]


def compute_support_resistance(df: pd.DataFrame, window: int = 5) -> SupportResistanceLevels:
    """Detect swing highs/lows and cluster them into support & resistance levels."""
    if df.empty or len(df) < window * 2 + 1:
        return SupportResistanceLevels()

    recent = df.tail(252)
    highs = recent["High"].astype(float).reset_index(drop=True)
    lows = recent["Low"].astype(float).reset_index(drop=True)
    close_now = float(recent["Close"].iloc[-1])

    swing_highs: list[float] = []
    swing_lows: list[float] = []

    for i in range(window, len(recent) - window):
        h_slice = highs.iloc[i - window : i + window + 1]
        l_slice = lows.iloc[i - window : i + window + 1]
        if highs.iloc[i] >= h_slice.max():
            swing_highs.append(float(highs.iloc[i]))
        if lows.iloc[i] <= l_slice.min():
            swing_lows.append(float(lows.iloc[i]))

    clustered_sup = _cluster_levels([x for x in swing_lows if x < close_now])
    clustered_res = _cluster_levels([x for x in swing_highs if x > close_now])

    # Nearest 3 supports below price (descending) and 3 resistances above price (ascending)
    supports = sorted([s for s in clustered_sup if s < close_now], reverse=True)[:3]
    resistances = sorted([r for r in clustered_res if r > close_now])[:3]
    return SupportResistanceLevels(support=supports, resistance=resistances)


def _determine_trend(
    close: float | None,
    sma20: float | None,
    sma50: float | None,
    sma200: float | None,
) -> str:
    if close is None or sma50 is None:
        return "Insufficient data"
    if sma200 is not None:
        if close > sma50 and sma50 > sma200:
            return "Uptrend"
        if close < sma50 and sma50 < sma200:
            return "Downtrend"
        return "Sideways"
    if sma20 is not None:
        if close > sma20 and sma20 > sma50:
            return "Uptrend"
        if close < sma20 and sma20 < sma50:
            return "Downtrend"
    return "Sideways"


def _build_plain_notes(latest: LatestIndicators) -> PlainTechnicalNotes:
    rsi = latest.rsi14
    if rsi is None:
        rsi_note = "Not enough price history to calculate RSI yet."
    elif rsi > 75:
        rsi_note = f"RSI is {rsi}. The share ran up fast and may cool off."
    elif rsi >= 55:
        rsi_note = f"RSI is {rsi}. Momentum is healthy on the upside."
    elif rsi >= 40:
        rsi_note = f"RSI is {rsi}. Momentum is balanced with no extremes."
    elif rsi >= 30:
        rsi_note = f"RSI is {rsi}. Selling pressure is elevated; watch for a bounce."
    else:
        rsi_note = f"RSI is {rsi}. The share is oversold after sharp weakness."

    macd = latest.macd
    macd_sig = latest.macd_signal
    if macd is None or macd_sig is None:
        macd_note = "MACD needs more trading days to form."
    elif macd > macd_sig:
        macd_note = "MACD is above its signal line, showing positive short-term momentum."
    else:
        macd_note = "MACD is below its signal line, showing soft short-term momentum."

    if latest.trend_state == "Uptrend":
        trend_note = "Price is trading above key moving averages (uptrend)."
    elif latest.trend_state == "Downtrend":
        trend_note = "Price is trading below key moving averages (downtrend)."
    elif latest.trend_state == "Sideways":
        trend_note = "Moving averages are mixed, pointing to a sideways range."
    else:
        trend_note = "Not enough history to determine long-term trend."

    close = latest.close
    bb_u, bb_m, bb_l = latest.bb_upper, latest.bb_mid, latest.bb_lower
    if None in (close, bb_u, bb_m, bb_l):
        bb_note = "Bollinger Bands need at least 20 sessions."
    elif close > bb_u:  # type: ignore[operator]
        bb_note = "Price pushed above the upper Bollinger Band; volatility is stretched."
    elif close < bb_l:  # type: ignore[operator]
        bb_note = "Price slipped below the lower Bollinger Band; short-term stretch to downside."
    elif close >= bb_m:  # type: ignore[operator]
        bb_note = "Price sits in the upper half of Bollinger Bands (steady strength)."
    else:
        bb_note = "Price sits in the lower half of Bollinger Bands (mild weakness)."

    vol_ratio = latest.volume_ratio
    if vol_ratio is None:
        vol_note = "Volume comparison unavailable."
    elif vol_ratio >= 1.5:
        vol_note = f"Today's volume is {vol_ratio:.1f}x the 20-day average — strong participation."
    elif vol_ratio >= 0.8:
        vol_note = f"Volume is {vol_ratio:.1f}x normal 20-day activity."
    else:
        vol_note = f"Volume is quiet at {vol_ratio:.1f}x the 20-day average."

    return PlainTechnicalNotes(
        rsi=rsi_note,
        macd=macd_note,
        trend=trend_note,
        bollinger=bb_note,
        volume=vol_note,
    )


def compute_indicators(
    df: pd.DataFrame, series_tail: int = 252
) -> tuple[LatestIndicators, list[IndicatorSeriesPoint], SupportResistanceLevels, PlainTechnicalNotes]:
    """Compute technical indicators, support/resistance levels, and plain notes."""
    if df is None or df.empty or len(df) < 5:
        empty_latest = LatestIndicators()
        return empty_latest, [], SupportResistanceLevels(), _build_plain_notes(empty_latest)

    work = df.copy()
    close = work["Close"].astype(float)
    high = work["High"].astype(float)
    low = work["Low"].astype(float)
    volume = work["Volume"].astype(float).fillna(0.0)

    work["sma20"] = SMAIndicator(close=close, window=20, fillna=False).sma_indicator()
    work["sma50"] = SMAIndicator(close=close, window=50, fillna=False).sma_indicator()
    work["sma200"] = SMAIndicator(close=close, window=200, fillna=False).sma_indicator()

    work["ema20"] = EMAIndicator(close=close, window=20, fillna=False).ema_indicator()
    work["ema50"] = EMAIndicator(close=close, window=50, fillna=False).ema_indicator()
    work["ema200"] = EMAIndicator(close=close, window=200, fillna=False).ema_indicator()

    work["rsi14"] = RSIIndicator(close=close, window=14, fillna=False).rsi()

    macd_ind = MACD(close=close, window_slow=26, window_fast=12, window_sign=9, fillna=False)
    work["macd"] = macd_ind.macd()
    work["macd_signal"] = macd_ind.macd_signal()
    work["macd_hist"] = macd_ind.macd_diff()

    bb = BollingerBands(close=close, window=20, window_dev=2, fillna=False)
    work["bb_upper"] = bb.bollinger_hband()
    work["bb_mid"] = bb.bollinger_mavg()
    work["bb_lower"] = bb.bollinger_lband()

    if len(work) >= 15:
        atr = AverageTrueRange(high=high, low=low, close=close, window=14, fillna=False)
        work["atr14"] = atr.average_true_range()
    else:
        work["atr14"] = np.nan

    obv_ind = OnBalanceVolumeIndicator(close=close, volume=volume, fillna=False)
    work["obv"] = obv_ind.on_balance_volume()
    work["vol_avg_20"] = volume.rolling(window=20, min_periods=5).mean()

    last = work.iloc[-1]
    prev = work.iloc[-2] if len(work) >= 2 else last

    close_val = _num(last["Close"])
    vol_val = int(last["Volume"]) if not pd.isna(last["Volume"]) else None
    vol_avg_val = _num(last["vol_avg_20"], 0)
    vol_ratio = (
        round(vol_val / vol_avg_val, 2)
        if vol_val is not None and vol_avg_val and vol_avg_val > 0
        else None
    )

    obv_rising: bool | None = None
    if len(work) >= 21 and not pd.isna(work["obv"].iloc[-1]) and not pd.isna(work["obv"].iloc[-21]):
        obv_rising = bool(float(work["obv"].iloc[-1]) > float(work["obv"].iloc[-21]))

    window_52w = work.tail(252)
    w52_high = _num(window_52w["High"].max())
    w52_low = _num(window_52w["Low"].min())
    pct_high = (
        round(((close_val - w52_high) / w52_high) * 100.0, 2)
        if close_val is not None and w52_high and w52_high > 0
        else None
    )
    pct_low = (
        round(((close_val - w52_low) / w52_low) * 100.0, 2)
        if close_val is not None and w52_low and w52_low > 0
        else None
    )

    sma20 = _num(last["sma20"])
    sma50 = _num(last["sma50"])
    sma200 = _num(last["sma200"])

    latest = LatestIndicators(
        close=close_val,
        sma20=sma20,
        sma50=sma50,
        sma200=sma200,
        ema20=_num(last["ema20"]),
        ema50=_num(last["ema50"]),
        ema200=_num(last["ema200"]),
        rsi14=_num(last["rsi14"]),
        rsi14_prev=_num(prev["rsi14"]),
        macd=_num(last["macd"]),
        macd_signal=_num(last["macd_signal"]),
        macd_hist=_num(last["macd_hist"]),
        macd_hist_prev=_num(prev["macd_hist"]),
        bb_upper=_num(last["bb_upper"]),
        bb_mid=_num(last["bb_mid"]),
        bb_lower=_num(last["bb_lower"]),
        atr14=_num(last["atr14"]),
        obv=_num(last["obv"], 0),
        obv_rising_20d=obv_rising,
        volume=vol_val,
        volume_avg_20d=vol_avg_val,
        volume_ratio=vol_ratio,
        week52_high=w52_high,
        week52_low=w52_low,
        pct_from_52w_high=pct_high,
        pct_from_52w_low=pct_low,
        trend_state=_determine_trend(close_val, sma20, sma50, sma200),  # type: ignore[arg-type]
    )

    tail_df = work.tail(series_tail)
    series: list[IndicatorSeriesPoint] = []
    for idx, row in tail_df.iterrows():
        time_str = idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)
        series.append(
            IndicatorSeriesPoint(
                time=time_str,
                sma20=_num(row["sma20"]),
                sma50=_num(row["sma50"]),
                sma200=_num(row["sma200"]),
                ema20=_num(row["ema20"]),
                ema50=_num(row["ema50"]),
                ema200=_num(row["ema200"]),
                rsi14=_num(row["rsi14"]),
                macd=_num(row["macd"]),
                macd_signal=_num(row["macd_signal"]),
                macd_hist=_num(row["macd_hist"]),
                bb_upper=_num(row["bb_upper"]),
                bb_mid=_num(row["bb_mid"]),
                bb_lower=_num(row["bb_lower"]),
            )
        )

    levels = compute_support_resistance(work)
    notes = _build_plain_notes(latest)
    return latest, series, levels, notes
