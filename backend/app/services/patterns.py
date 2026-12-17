from __future__ import annotations

import pandas as pd

from app.schemas.technicals import CandlePattern


def detect_patterns(
    df: pd.DataFrame, lookback: int = 90, *, intraday: bool = False
) -> list[CandlePattern]:
    """Pure-pandas candlestick pattern detector over recent daily or intraday candles."""
    if df is None or df.empty or len(df) < 3:
        return []

    work = df.tail(lookback).copy()
    o = work["Open"].astype(float).reset_index(drop=True)
    h = work["High"].astype(float).reset_index(drop=True)
    l = work["Low"].astype(float).reset_index(drop=True)
    c = work["Close"].astype(float).reset_index(drop=True)
    fmt = "%Y-%m-%d %H:%M" if intraday else "%Y-%m-%d"
    dates = [
        idx.strftime(fmt) if hasattr(idx, "strftime") else str(idx)
        for idx in work.index
    ]

    body = (c - o).abs()
    candle_range = (h - l).replace(0, 1e-9)
    upper_wick = h - pd.concat([o, c], axis=1).max(axis=1)
    lower_wick = pd.concat([o, c], axis=1).min(axis=1) - l
    is_bull = c > o
    is_bear = c < o

    avg_body = body.rolling(10, min_periods=1).mean()
    patterns: list[CandlePattern] = []

    for i in range(len(work)):
        d = dates[i]
        rng = float(candle_range.iloc[i])
        b = float(body.iloc[i])
        uw = float(upper_wick.iloc[i])
        lw = float(lower_wick.iloc[i])
        ab = float(avg_body.iloc[i]) or 1e-9

        # 1. Doji: very small body compared to total range
        if rng > 0 and b <= 0.1 * rng:
            patterns.append(
                CandlePattern(
                    date=d,
                    pattern="Doji",
                    direction="neutral",
                    meaning="Buyers and sellers ended nearly equal; signals indecision or a possible pause.",
                )
            )
            continue

        # 2. Hammer (bullish reversal after down move)
        if lw >= 2.0 * max(b, rng * 0.05) and uw <= 0.35 * b and b > 0:
            if i >= 3 and c.iloc[i - 1] < c.iloc[i - 3]:
                patterns.append(
                    CandlePattern(
                        date=d,
                        pattern="Hammer",
                        direction="bullish",
                        meaning="Price dipped intraday but buyers pushed it back up; possible support bounce.",
                    )
                )
                continue

        # 3. Inverted Hammer (bullish) vs Shooting Star (bearish)
        if uw >= 2.0 * max(b, rng * 0.05) and lw <= 0.35 * b and b > 0:
            if i >= 3 and c.iloc[i - 1] > c.iloc[i - 3]:
                patterns.append(
                    CandlePattern(
                        date=d,
                        pattern="Shooting Star",
                        direction="bearish",
                        meaning="Buyers pushed higher but sellers rejected the rally; caution near resistance.",
                    )
                )
                continue
            elif i >= 3 and c.iloc[i - 1] < c.iloc[i - 3]:
                patterns.append(
                    CandlePattern(
                        date=d,
                        pattern="Inverted Hammer",
                        direction="bullish",
                        meaning="Early buying attempt after a decline; watch next candle for confirmation.",
                    )
                )
                continue

        # 4. Bullish / Bearish Engulfing
        if i >= 1:
            prev_o, prev_c = float(o.iloc[i - 1]), float(c.iloc[i - 1])
            cur_o, cur_c = float(o.iloc[i]), float(c.iloc[i])
            if is_bear.iloc[i - 1] and is_bull.iloc[i] and cur_o <= prev_c and cur_c >= prev_o and b > float(body.iloc[i - 1]):
                patterns.append(
                    CandlePattern(
                        date=d,
                        pattern="Bullish Engulfing",
                        direction="bullish",
                        meaning="A strong green candle fully swallowed the previous red candle; buyers took control.",
                    )
                )
                continue
            if is_bull.iloc[i - 1] and is_bear.iloc[i] and cur_o >= prev_c and cur_c <= prev_o and b > float(body.iloc[i - 1]):
                patterns.append(
                    CandlePattern(
                        date=d,
                        pattern="Bearish Engulfing",
                        direction="bearish",
                        meaning="A strong red candle fully swallowed the previous green candle; sellers took control.",
                    )
                )
                continue

        # 5. Three-candle patterns (Morning Star, Evening Star, Three White Soldiers, Three Black Crows)
        if i >= 2:
            b0, b1, b2 = float(body.iloc[i - 2]), float(body.iloc[i - 1]), float(body.iloc[i])
            mid0 = (float(o.iloc[i - 2]) + float(c.iloc[i - 2])) / 2.0

            # Morning Star
            if (
                is_bear.iloc[i - 2]
                and b0 >= 0.8 * ab
                and b1 <= 0.45 * b0
                and is_bull.iloc[i]
                and float(c.iloc[i]) > mid0
            ):
                patterns.append(
                    CandlePattern(
                        date=d,
                        pattern="Morning Star",
                        direction="bullish",
                        meaning="Three-day reversal pattern after a drop; selling slowed and buyers stepped in.",
                    )
                )
                continue

            # Evening Star
            if (
                is_bull.iloc[i - 2]
                and b0 >= 0.8 * ab
                and b1 <= 0.45 * b0
                and is_bear.iloc[i]
                and float(c.iloc[i]) < mid0
            ):
                patterns.append(
                    CandlePattern(
                        date=d,
                        pattern="Evening Star",
                        direction="bearish",
                        meaning="Three-day reversal pattern after a rally; buying slowed and sellers stepped in.",
                    )
                )
                continue

            # Three White Soldiers
            if (
                is_bull.iloc[i - 2]
                and is_bull.iloc[i - 1]
                and is_bull.iloc[i]
                and float(c.iloc[i - 1]) > float(c.iloc[i - 2])
                and float(c.iloc[i]) > float(c.iloc[i - 1])
                and b0 >= 0.6 * ab
                and b1 >= 0.6 * ab
                and b2 >= 0.6 * ab
            ):
                patterns.append(
                    CandlePattern(
                        date=d,
                        pattern="Three White Soldiers",
                        direction="bullish",
                        meaning="Three steady green candles closing higher each day; sustained buying strength.",
                    )
                )
                continue

            # Three Black Crows
            if (
                is_bear.iloc[i - 2]
                and is_bear.iloc[i - 1]
                and is_bear.iloc[i]
                and float(c.iloc[i - 1]) < float(c.iloc[i - 2])
                and float(c.iloc[i]) < float(c.iloc[i - 1])
                and b0 >= 0.6 * ab
                and b1 >= 0.6 * ab
                and b2 >= 0.6 * ab
            ):
                patterns.append(
                    CandlePattern(
                        date=d,
                        pattern="Three Black Crows",
                        direction="bearish",
                        meaning="Three steady red candles closing lower each day; sustained selling pressure.",
                    )
                )

    patterns.reverse()
    return patterns
