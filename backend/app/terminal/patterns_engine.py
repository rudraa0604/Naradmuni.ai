"""Terminal Candlestick & Chart Pattern Engine (extends existing app/services/patterns.py).

Rules:
- Confirmed patterns are evaluated ONLY on closed candles (no repainting of past bars).
- The last forming candle (if live/latest) is labeled `developing`.
- Every detection uses exact measurable rules, explicit invalidation level, plain-language meaning,
  and trend-context tag (`with trend` / `against trend` / `neutral`) using close vs EMA20 & ADX.
- No smart-money concepts, no automatic Elliott Wave, no Buy/Sell wording.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Any

import numpy as np
import pandas as pd
from ta.trend import ADXIndicator, EMAIndicator

from app.services.indicators import compute_support_resistance
from app.terminal.data.models import TerminalCandle
from app.terminal.indicators_engine import candles_to_df


def _trend_context(direction: str, close_val: float, ema20: float | None, adx: float | None) -> str:
    if direction == "neutral" or ema20 is None:
        return "neutral"
    trend_dir = "bullish" if close_val > ema20 else ("bearish" if close_val < ema20 else "neutral")
    if trend_dir == "neutral":
        return "neutral"
    if adx is not None and adx < 18:
        return "ranging/neutral"
    return "with trend" if direction == trend_dir else "against trend"


MAJOR_REVERSAL_CANDLES = {
    "Hammer",
    "Shooting Star",
    "Bullish Engulfing",
    "Bearish Engulfing",
    "Morning Star",
    "Evening Star",
}


def _make_candle_detection(
    *,
    timestamp: str,
    index: int,
    last_index: int,
    pattern: str,
    candle_count: int,
    direction: str,
    rule: str,
    prior_trend: str,
    confirmation: str,
    invalidation: float,
    meaning: str,
    price: float,
    ema20: float | None,
    adx: float | None,
    next_close: float | None,
) -> dict[str, Any]:
    if index == last_index:
        status = "developing"
    elif direction == "bullish" and next_close is not None and next_close < invalidation:
        status = "invalidated"
    elif direction == "bearish" and next_close is not None and next_close > invalidation:
        status = "invalidated"
    else:
        status = "confirmed"

    is_major = pattern in MAJOR_REVERSAL_CANDLES and status != "invalidated"

    return {
        "type": "candlestick",
        "timestamp": timestamp,
        "index": index,
        "pattern": pattern,
        "candle_count": candle_count,
        "direction": direction,  # bullish | bearish | neutral
        "status": status,
        "is_major": is_major,
        "impact": "high" if is_major else "standard",
        "price": round(price, 4),
        "invalidation": round(invalidation, 4),
        "rule": rule,
        "prior_trend": prior_trend,
        "confirmation": confirmation,
        "meaning": meaning,
        "trend_context": _trend_context(direction, price, ema20, adx),
    }


def detect_candlestick_patterns(df: pd.DataFrame, max_lookback: int = 180) -> list[dict[str, Any]]:
    if df is None or len(df) < 3:
        return []

    work = df.tail(max_lookback).reset_index(drop=True)
    o = work["Open"].astype(float)
    h = work["High"].astype(float)
    l = work["Low"].astype(float)
    c = work["Close"].astype(float)
    ts_list = work["Timestamp"].astype(str).tolist()

    ema20_s = EMAIndicator(c, window=20).ema_indicator() if len(work) >= 20 else pd.Series([np.nan] * len(work))
    adx_s = ADXIndicator(h, l, c, window=14).adx() if len(work) >= 28 else pd.Series([np.nan] * len(work))

    body = (c - o).abs()
    rng = h - l
    upper = h - pd.concat([o, c], axis=1).max(axis=1)
    lower = pd.concat([o, c], axis=1).min(axis=1) - l
    is_bull = c > o
    is_bear = c < o

    last_idx = len(work) - 1
    out: list[dict[str, Any]] = []

    for i in range(len(work)):
        r = float(rng.iloc[i])
        b = float(body.iloc[i])
        uw = float(upper.iloc[i])
        lw = float(lower.iloc[i])
        oi, hi, li, ci = float(o.iloc[i]), float(h.iloc[i]), float(l.iloc[i]), float(c.iloc[i])
        ema_v = None if pd.isna(ema20_s.iloc[i]) else float(ema20_s.iloc[i])
        adx_v = None if pd.isna(adx_s.iloc[i]) else float(adx_s.iloc[i])
        nxt_c = float(c.iloc[i + 1]) if i + 1 < len(work) else None

        # Edge case: flat candle with zero range
        if r <= 0:
            continue

        def _add(**kwargs: Any) -> None:
            out.append(
                _make_candle_detection(
                    timestamp=ts_list[i],
                    index=i,
                    last_index=last_idx,
                    price=ci,
                    ema20=ema_v,
                    adx=adx_v,
                    next_close=nxt_c,
                    **kwargs,
                )
            )

        down_prior = i >= 3 and c.iloc[i - 1] < c.iloc[i - 3]
        up_prior = i >= 3 and c.iloc[i - 1] > c.iloc[i - 3]

        # 1. Three-candle patterns
        if i >= 2:
            o0, h0, l0, c0 = float(o.iloc[i - 2]), float(h.iloc[i - 2]), float(l.iloc[i - 2]), float(c.iloc[i - 2])
            o1, h1, l1, c1 = float(o.iloc[i - 1]), float(h.iloc[i - 1]), float(l.iloc[i - 1]), float(c.iloc[i - 1])
            b0, b1 = float(body.iloc[i - 2]), float(body.iloc[i - 1])
            mid0 = (o0 + c0) / 2.0

            if is_bull.iloc[i - 2] and is_bull.iloc[i - 1] and is_bull.iloc[i] and c1 > c0 and ci > c1 and b0 > 0 and b1 > 0 and b > 0:
                _add(
                    pattern="Three White Soldiers", candle_count=3, direction="bullish",
                    rule="3 consecutive bullish candles closing progressively higher.",
                    prior_trend="down or base", confirmation="Next close holds above third candle midpoint.",
                    invalidation=l0, meaning="Sustained upward pressure across three consecutive sessions.",
                )
                continue
            if is_bear.iloc[i - 2] and is_bear.iloc[i - 1] and is_bear.iloc[i] and c1 < c0 and ci < c1 and b0 > 0 and b1 > 0 and b > 0:
                _add(
                    pattern="Three Black Crows", candle_count=3, direction="bearish",
                    rule="3 consecutive bearish candles closing progressively lower.",
                    prior_trend="up or top", confirmation="Next close holds below third candle midpoint.",
                    invalidation=h0, meaning="Sustained downward pressure across three consecutive sessions.",
                )
                continue
            if is_bear.iloc[i - 2] and b1 <= 0.45 * max(b0, 1e-6) and is_bull.iloc[i] and ci > mid0:
                _add(
                    pattern="Morning Star", candle_count=3, direction="bullish",
                    rule="Large bearish bar, small indecisive middle bar, bullish bar closing above bar-1 midpoint.",
                    prior_trend="down", confirmation="Follow-through close above third candle high.",
                    invalidation=min(l0, l1, li), meaning="Momentum shifting from downward pressure to upward recovery.",
                )
                continue
            if is_bull.iloc[i - 2] and b1 <= 0.45 * max(b0, 1e-6) and is_bear.iloc[i] and ci < mid0:
                _add(
                    pattern="Evening Star", candle_count=3, direction="bearish",
                    rule="Large bullish bar, small indecisive middle bar, bearish bar closing below bar-1 midpoint.",
                    prior_trend="up", confirmation="Follow-through close below third candle low.",
                    invalidation=max(h0, h1, hi), meaning="Upward momentum stalling into downward rejection.",
                )
                continue
            # Three Inside Up / Down
            if is_bear.iloc[i - 2] and is_bull.iloc[i - 1] and o1 >= c0 and c1 <= o0 and is_bull.iloc[i] and ci > o0:
                _add(
                    pattern="Three Inside Up", candle_count=3, direction="bullish",
                    rule="Bullish Harami confirmed by third bullish candle closing above bar-1 open.",
                    prior_trend="down", confirmation="Close above bar-1 high.",
                    invalidation=min(l0, l1, li), meaning="Confirmed two-step reversal from downward pressure.",
                )
                continue
            if is_bull.iloc[i - 2] and is_bear.iloc[i - 1] and o1 <= c0 and c1 >= o0 and is_bear.iloc[i] and ci < o0:
                _add(
                    pattern="Three Inside Down", candle_count=3, direction="bearish",
                    rule="Bearish Harami confirmed by third bearish candle closing below bar-1 open.",
                    prior_trend="up", confirmation="Close below bar-1 low.",
                    invalidation=max(h0, h1, hi), meaning="Confirmed two-step pullback from upward move.",
                )
                continue

        # 2. Two-candle patterns
        if i >= 1:
            po, ph, pl, pc = float(o.iloc[i - 1]), float(h.iloc[i - 1]), float(l.iloc[i - 1]), float(c.iloc[i - 1])
            pb = float(body.iloc[i - 1])
            p_mid = (po + pc) / 2.0
            tol = max(0.002 * pc, 1e-6)

            if is_bear.iloc[i - 1] and is_bull.iloc[i] and oi <= pc and ci >= po and b > pb:
                _add(
                    pattern="Bullish Engulfing", candle_count=2, direction="bullish",
                    rule="Green body fully engulfs previous red body.",
                    prior_trend="down", confirmation="Next close above engulfing high.",
                    invalidation=min(pl, li), meaning="Stronger upward session overtaking the prior decline.",
                )
                continue
            if is_bull.iloc[i - 1] and is_bear.iloc[i] and oi >= pc and ci <= po and b > pb:
                _add(
                    pattern="Bearish Engulfing", candle_count=2, direction="bearish",
                    rule="Red body fully engulfs previous green body.",
                    prior_trend="up", confirmation="Next close below engulfing low.",
                    invalidation=max(ph, hi), meaning="Stronger downward session overtaking the prior rally.",
                )
                continue
            if is_bear.iloc[i - 1] and is_bull.iloc[i] and oi >= pc and ci <= po and b < pb:
                _add(
                    pattern="Bullish Harami", candle_count=2, direction="bullish",
                    rule="Small green candle inside prior larger red body.",
                    prior_trend="down", confirmation="Next close above prior bar open.",
                    invalidation=min(pl, li), meaning="Downward pace slowed; watch for follow-through.",
                )
                continue
            if is_bull.iloc[i - 1] and is_bear.iloc[i] and oi <= pc and ci >= po and b < pb:
                _add(
                    pattern="Bearish Harami", candle_count=2, direction="bearish",
                    rule="Small red candle inside prior larger green body.",
                    prior_trend="up", confirmation="Next close below prior bar open.",
                    invalidation=max(ph, hi), meaning="Upward pace slowed; watch for confirmation.",
                )
                continue
            if is_bear.iloc[i - 1] and is_bull.iloc[i] and oi < pc and ci > p_mid and ci < po:
                _add(
                    pattern="Piercing Line", candle_count=2, direction="bullish",
                    rule="Opens below prior close and closes above prior midpoint.",
                    prior_trend="down", confirmation="Next close above bar-2 high.",
                    invalidation=li, meaning="Strong intraday recovery back into prior bearish range.",
                )
                continue
            if is_bull.iloc[i - 1] and is_bear.iloc[i] and oi > pc and ci < p_mid and ci > po:
                _add(
                    pattern="Dark Cloud Cover", candle_count=2, direction="bearish",
                    rule="Opens above prior close and closes below prior midpoint.",
                    prior_trend="up", confirmation="Next close below bar-2 low.",
                    invalidation=hi, meaning="Strong intraday rejection cutting into prior bullish range.",
                )
                continue
            if abs(hi - ph) <= tol and is_bull.iloc[i - 1] and is_bear.iloc[i] and up_prior:
                _add(
                    pattern="Tweezer Top", candle_count=2, direction="bearish",
                    rule="Two consecutive matching highs within 0.2% after an up move.",
                    prior_trend="up", confirmation="Break below bar-2 low.",
                    invalidation=max(hi, ph), meaning="Repeated rejection at the same resistance zone.",
                )
                continue
            if abs(li - pl) <= tol and is_bear.iloc[i - 1] and is_bull.iloc[i] and down_prior:
                _add(
                    pattern="Tweezer Bottom", candle_count=2, direction="bullish",
                    rule="Two consecutive matching lows within 0.2% after a down move.",
                    prior_trend="down", confirmation="Break above bar-2 high.",
                    invalidation=min(li, pl), meaning="Repeated defense at the same support zone.",
                )
                continue

        # 3. Single-candle patterns
        if b <= 0.1 * r:
            if lw >= 0.6 * r and uw <= 0.15 * r:
                ptype = "Dragonfly Doji"
                pdir = "bullish" if down_prior else "neutral"
            elif uw >= 0.6 * r and lw <= 0.15 * r:
                ptype = "Gravestone Doji"
                pdir = "bearish" if up_prior else "neutral"
            elif uw >= 0.3 * r and lw >= 0.3 * r:
                ptype = "Long-Legged Doji"
                pdir = "neutral"
            else:
                ptype = "Doji"
                pdir = "neutral"
            _add(
                pattern=ptype, candle_count=1, direction=pdir,
                rule="Body <= 10% of total high-low range.",
                prior_trend="any", confirmation="Direction of next closed candle.",
                invalidation=li if pdir == "bullish" else hi,
                meaning="Indecision where open and close finished almost equal.",
            )
            continue

        if b >= 0.85 * r:
            mdir = "bullish" if ci > oi else "bearish"
            _add(
                pattern=f"{mdir.capitalize()} Marubozu", candle_count=1, direction=mdir,
                rule="Body >= 85% of total candle range (tiny wicks).",
                prior_trend="any", confirmation="Continuation in same direction on next close.",
                invalidation=li if mdir == "bullish" else hi,
                meaning="Strong one-sided directional session with minimal rejection.",
            )
            continue

        if lw >= 2.0 * max(b, 0.05 * r) and uw <= 0.35 * b:
            if down_prior:
                _add(
                    pattern="Hammer", candle_count=1, direction="bullish",
                    rule="Lower wick >= 2x body, tiny upper wick, after decline.",
                    prior_trend="down", confirmation="Next close above hammer high.",
                    invalidation=li, meaning="Lower prices rejected; potential support bounce.",
                )
            elif up_prior:
                _add(
                    pattern="Hanging Man", candle_count=1, direction="bearish",
                    rule="Lower wick >= 2x body, tiny upper wick, after rally.",
                    prior_trend="up", confirmation="Next close below hanging man low.",
                    invalidation=hi, meaning="Intra-session weakness appeared during an uptrend.",
                )
            continue

        if uw >= 2.0 * max(b, 0.05 * r) and lw <= 0.35 * b:
            if up_prior:
                _add(
                    pattern="Shooting Star", candle_count=1, direction="bearish",
                    rule="Upper wick >= 2x body, tiny lower wick, after rally.",
                    prior_trend="up", confirmation="Next close below shooting star low.",
                    invalidation=hi, meaning="Higher prices rejected near potential resistance.",
                )
            elif down_prior:
                _add(
                    pattern="Inverted Hammer", candle_count=1, direction="bullish",
                    rule="Upper wick >= 2x body, tiny lower wick, after decline.",
                    prior_trend="down", confirmation="Next close above inverted hammer high.",
                    invalidation=li, meaning="Early upward probe after a decline; await confirmation.",
                )
            continue

        if b <= 0.3 * r and uw >= 0.25 * r and lw >= 0.25 * r:
            _add(
                pattern="Spinning Top", candle_count=1, direction="neutral",
                rule="Small body (<=30% range) with balanced upper and lower wicks.",
                prior_trend="any", confirmation="Break of spinning top high or low.",
                invalidation=li, meaning="Two-sided activity indicating hesitation or pause.",
            )

    return out


def _swing_points(df: pd.DataFrame, window: int = 4) -> tuple[list[tuple[int, float, str]], list[tuple[int, float, str]]]:
    highs_out: list[tuple[int, float, str]] = []
    lows_out: list[tuple[int, float, str]] = []
    h = df["High"].astype(float).reset_index(drop=True)
    l = df["Low"].astype(float).reset_index(drop=True)
    ts = df["Timestamp"].astype(str).reset_index(drop=True)
    for i in range(window, len(df) - window):
        if h.iloc[i] >= h.iloc[i - window : i + window + 1].max():
            highs_out.append((i, float(h.iloc[i]), ts.iloc[i]))
        if l.iloc[i] <= l.iloc[i - window : i + window + 1].min():
            lows_out.append((i, float(l.iloc[i]), ts.iloc[i]))
    return highs_out, lows_out


def detect_chart_patterns_and_structure(df: pd.DataFrame, tolerance_pct: float = 0.025) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    if df is None or len(df) < 20:
        return [], {"structure": "Insufficient data", "bos": None, "support": [], "resistance": []}

    work = df.tail(180).reset_index(drop=True)
    swing_highs, swing_lows = _swing_points(work, window=4)
    patterns: list[dict[str, Any]] = []
    last_close = float(work["Close"].iloc[-1])

    # Double Top / Double Bottom
    if len(swing_highs) >= 2:
        (i1, p1, t1), (i2, p2, t2) = swing_highs[-2], swing_highs[-1]
        if i2 - i1 >= 5 and abs(p1 - p2) / max(p1, p2) <= tolerance_pct:
            neckline = float(work["Low"].iloc[i1 : i2 + 1].min())
            status = "confirmed" if last_close < neckline else "developing"
            patterns.append(
                {
                    "type": "chart",
                    "pattern": "Double Top",
                    "direction": "bearish",
                    "status": status,
                    "start_timestamp": t1,
                    "end_timestamp": t2,
                    "key_levels": {"peak_1": round(p1, 4), "peak_2": round(p2, 4), "neckline": round(neckline, 4)},
                    "invalidation": round(max(p1, p2) * 1.005, 4),
                    "confidence_method": f"Swing peaks within {tolerance_pct * 100:.1f}% tolerance",
                    "meaning": "Two failed attempts near the same resistance zone; watch neckline breakdown.",
                }
            )
    if len(swing_lows) >= 2:
        (i1, p1, t1), (i2, p2, t2) = swing_lows[-2], swing_lows[-1]
        if i2 - i1 >= 5 and abs(p1 - p2) / max(p1, p2) <= tolerance_pct:
            neckline = float(work["High"].iloc[i1 : i2 + 1].max())
            status = "confirmed" if last_close > neckline else "developing"
            patterns.append(
                {
                    "type": "chart",
                    "pattern": "Double Bottom",
                    "direction": "bullish",
                    "status": status,
                    "start_timestamp": t1,
                    "end_timestamp": t2,
                    "key_levels": {"trough_1": round(p1, 4), "trough_2": round(p2, 4), "neckline": round(neckline, 4)},
                    "invalidation": round(min(p1, p2) * 0.995, 4),
                    "confidence_method": f"Swing troughs within {tolerance_pct * 100:.1f}% tolerance",
                    "meaning": "Two held defenses near the same support zone; watch neckline breakout.",
                }
            )

    # Head & Shoulders / Inverse H&S
    if len(swing_highs) >= 3:
        (i1, p1, t1), (i2, p2, t2), (i3, p3, t3) = swing_highs[-3], swing_highs[-2], swing_highs[-1]
        if p2 > p1 and p2 > p3 and abs(p1 - p3) / max(p1, p3) <= tolerance_pct * 1.5:
            neck = float(work["Low"].iloc[i1 : i3 + 1].min())
            patterns.append(
                {
                    "type": "chart",
                    "pattern": "Head and Shoulders",
                    "direction": "bearish",
                    "status": "confirmed" if last_close < neck else "developing",
                    "start_timestamp": t1,
                    "end_timestamp": t3,
                    "key_levels": {"left_shoulder": round(p1, 4), "head": round(p2, 4), "right_shoulder": round(p3, 4), "neckline": round(neck, 4)},
                    "invalidation": round(p2 * 1.005, 4),
                    "confidence_method": "Head higher than shoulders, shoulders within tolerance",
                    "meaning": "Classic potential top reversal structure; watch neckline level.",
                }
            )

    if len(swing_lows) >= 3:
        (i1, p1, t1), (i2, p2, t2), (i3, p3, t3) = swing_lows[-3], swing_lows[-2], swing_lows[-1]
        if p2 < p1 and p2 < p3 and abs(p1 - p3) / max(p1, p3) <= tolerance_pct * 1.5:
            neck = float(work["High"].iloc[i1 : i3 + 1].max())
            patterns.append(
                {
                    "type": "chart",
                    "pattern": "Inverse Head and Shoulders",
                    "direction": "bullish",
                    "status": "confirmed" if last_close > neck else "developing",
                    "start_timestamp": t1,
                    "end_timestamp": t3,
                    "key_levels": {"left_shoulder": round(p1, 4), "head": round(p2, 4), "right_shoulder": round(p3, 4), "neckline": round(neck, 4)},
                    "invalidation": round(p2 * 0.995, 4),
                    "confidence_method": "Inverse head lower than shoulders, shoulders within tolerance",
                    "meaning": "Classic potential base reversal structure; watch neckline level.",
                }
            )

    # Triangle / Rectangle / Wedge classification from last 2 swing highs & lows
    if len(swing_highs) >= 2 and len(swing_lows) >= 2:
        sh1, sh2 = swing_highs[-2][1], swing_highs[-1][1]
        sl1, sl2 = swing_lows[-2][1], swing_lows[-1][1]
        flat_h = abs(sh2 - sh1) / max(sh1, sh2) <= 0.015
        flat_l = abs(sl2 - sl1) / max(sl1, sl2) <= 0.015
        t_start = min(swing_highs[-2][2], swing_lows[-2][2])
        t_end = max(swing_highs[-1][2], swing_lows[-1][2])
        if flat_h and flat_l:
            cname, cdir = "Rectangle Range", "neutral"
        elif flat_h and sl2 > sl1:
            cname, cdir = "Ascending Triangle", "bullish"
        elif flat_l and sh2 < sh1:
            cname, cdir = "Descending Triangle", "bearish"
        elif sh2 < sh1 and sl2 > sl1:
            cname, cdir = "Symmetrical Triangle", "neutral"
        elif sh2 > sh1 and sl2 > sl1 and (sh2 - sh1) < (sl2 - sl1):
            cname, cdir = "Rising Wedge", "bearish"
        elif sh2 < sh1 and sl2 < sl1 and (sh1 - sh2) > (sl1 - sl2):
            cname, cdir = "Falling Wedge", "bullish"
        else:
            cname, cdir = "", "neutral"
        if cname:
            patterns.append(
                {
                    "type": "chart",
                    "pattern": cname,
                    "direction": cdir,
                    "status": "developing",
                    "start_timestamp": t_start,
                    "end_timestamp": t_end,
                    "key_levels": {"upper": round(sh2, 4), "lower": round(sl2, 4)},
                    "invalidation": round(sl2 if cdir == "bullish" else sh2, 4),
                    "confidence_method": "Recent 2 swing-high/low slope comparison",
                    "meaning": f"Price compression forming {cname}; watch breakout above {sh2:.2f} or breakdown below {sl2:.2f}.",
                }
            )

    # Market structure (HH/HL vs LH/LL) + Break of Structure + S/R zones
    structure_label = "Sideways / Mixed"
    bos: str | None = None
    if len(swing_highs) >= 2 and len(swing_lows) >= 2:
        hh = swing_highs[-1][1] > swing_highs[-2][1]
        hl = swing_lows[-1][1] > swing_lows[-2][1]
        lh = swing_highs[-1][1] < swing_highs[-2][1]
        ll = swing_lows[-1][1] < swing_lows[-2][1]
        if hh and hl:
            structure_label = "Uptrend (HH/HL)"
        elif lh and ll:
            structure_label = "Downtrend (LH/LL)"
        if last_close > swing_highs[-1][1]:
            bos = f"Bullish BOS above {swing_highs[-1][1]:.2f}"
        elif last_close < swing_lows[-1][1]:
            bos = f"Bearish BOS below {swing_lows[-1][1]:.2f}"

    sr = compute_support_resistance(work, window=5)
    return patterns, {
        "structure": structure_label,
        "bos": bos,
        "support": sr.support,
        "resistance": sr.resistance,
    }


def compute_pattern_stats(
    df: pd.DataFrame,
    detections: list[dict[str, Any]],
    horizon: int = 5,
) -> list[dict[str, Any]]:
    closes = df["Close"].astype(float).reset_index(drop=True)
    grouped: dict[str, list[float]] = defaultdict(list)
    counts: dict[str, int] = defaultdict(int)

    for d in detections:
        if d.get("type") != "candlestick" or d.get("status") != "confirmed":
            continue
        idx = int(d.get("index", -1))
        name = str(d["pattern"])
        counts[name] += 1
        if 0 <= idx and idx + horizon < len(closes) and closes.iloc[idx] > 0:
            pct = ((float(closes.iloc[idx + horizon]) - float(closes.iloc[idx])) / float(closes.iloc[idx])) * 100.0
            grouped[name].append(pct)

    out = []
    for name, cnt in sorted(counts.items(), key=lambda x: -x[1]):
        vals = grouped.get(name, [])
        avg_move = round(sum(vals) / len(vals), 2) if vals else None
        out.append(
            {
                "pattern": name,
                "occurrences": cnt,
                "samples_with_outcome": len(vals),
                "avg_move_pct_5_bars": avg_move,
                "small_sample_warning": len(vals) < 10,
            }
        )
    return out


def analyze_patterns(candles: list[TerminalCandle]) -> dict[str, Any]:
    if not candles:
        return {
            "candlestick_patterns": [],
            "chart_patterns": [],
            "market_structure": {"structure": "Insufficient data", "bos": None, "support": [], "resistance": []},
            "stats": [],
        }
    df = candles_to_df(candles)
    cs_patterns = detect_candlestick_patterns(df)
    chart_patterns, structure = detect_chart_patterns_and_structure(df)
    stats = compute_pattern_stats(df.tail(180).reset_index(drop=True), cs_patterns, horizon=5)
    return {
        "candlestick_patterns": cs_patterns[-30:],
        "chart_patterns": chart_patterns,
        "market_structure": structure,
        "stats": stats,
    }
