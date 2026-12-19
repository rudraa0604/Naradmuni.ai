"""Editable Learn Mode reference cards for indicators and patterns.

All copy strictly follows docs/rules.md B1/B5 (no Buy/Sell, no sure-shot wording).
"""

from __future__ import annotations

LEARN_GUIDE: list[dict[str, str]] = [
    {
        "key": "ema",
        "title": "Exponential Moving Average (EMA)",
        "category": "Trend",
        "what_it_is": "A moving average that reacts faster to recent closing prices than a simple average.",
        "formula_idea": "Weights recent closes exponentially higher using multiplier 2 / (N + 1).",
        "how_to_read": "Price consistently above rising EMA20/EMA50 leans upward; below falling EMAs leans downward.",
        "common_mistakes": "Using EMA crossovers alone inside choppy sideways ranges causes whipsaws.",
        "example": "In a steady uptrend, price often pauses near EMA20 before resuming higher.",
    },
    {
        "key": "rsi",
        "title": "Relative Strength Index (RSI)",
        "category": "Momentum",
        "what_it_is": "A bounded 0 to 100 oscillator comparing average up moves against average down moves.",
        "formula_idea": "RSI = 100 - (100 / (1 + AvgGain / AvgLoss)) over 14 periods.",
        "how_to_read": "Above 55 indicates firmer upward momentum; above 70 is stretched; below 30 is deeply weak.",
        "common_mistakes": "Assuming RSI > 70 automatically means price must drop immediately during strong trends.",
        "example": "RSI cooling from 74 toward 52 while price holds above EMA20 often shows healthy consolidation.",
    },
    {
        "key": "macd",
        "title": "MACD",
        "category": "Momentum",
        "what_it_is": "Tracks the gap between fast (12) and slow (26) EMAs with a 9-period signal line.",
        "formula_idea": "MACD = EMA12 - EMA26; Histogram = MACD - EMA9(MACD).",
        "how_to_read": "Positive rising histogram supports upward momentum; shrinking bars warn of slowing pace.",
        "common_mistakes": "Treating lagging crossovers as instant turning points without price structure.",
        "example": "MACD crossing above its signal line near support adds confluence to a bullish candle pattern.",
    },
    {
        "key": "adx",
        "title": "ADX (Average Directional Index)",
        "category": "Trend",
        "what_it_is": "Measures trend strength (not direction) on a 0 to 100 scale.",
        "formula_idea": "Smoothed difference between +DI and -DI divided by their sum.",
        "how_to_read": "Below 18-20 suggests a range; above 25 confirms a clearer directional trend.",
        "common_mistakes": "Thinking rising ADX always means prices are moving up — it also rises in strong downtrends.",
        "example": "Candle reversal signals tend to behave differently when ADX is 12 (range) versus 32 (trend).",
    },
    {
        "key": "bollinger",
        "title": "Bollinger Bands",
        "category": "Volatility",
        "what_it_is": "Upper and lower bands placed 2 standard deviations around a 20-period SMA.",
        "formula_idea": "Mid = SMA20; Upper/Lower = SMA20 +/- 2 * StdDev20.",
        "how_to_read": "Narrow squeeze bands highlight quiet compression; wide bands reflect expansion.",
        "common_mistakes": "Expecting every touch of the outer band to reverse — strong moves can walk along a band.",
        "example": "A multi-day squeeze followed by a high-volume candle closing outside the band marks volatility expansion.",
    },
    {
        "key": "hammer",
        "title": "Hammer Candlestick",
        "category": "Pattern",
        "what_it_is": "Single candle with a small upper body and a lower wick at least twice the body size after a decline.",
        "formula_idea": "Lower wick >= 2x body, tiny upper wick, preceded by falling closes.",
        "how_to_read": "Shows intraday downward rejection where price closed back near the high.",
        "common_mistakes": "Ignoring the need for a prior decline or skipping confirmation on the next closed candle.",
        "example": "A Hammer forming right at a multi-week support zone carries stronger context than mid-range.",
    },
    {
        "key": "engulfing",
        "title": "Engulfing Pattern",
        "category": "Pattern",
        "what_it_is": "Two-candle pattern where the second candle's body fully covers the first candle's opposite body.",
        "formula_idea": "Current body encloses prior body with opposite direction.",
        "how_to_read": "Indicates a sharp shift in control during that session.",
        "common_mistakes": "Acting on an unfinished candle before it closes (status is still developing).",
        "example": "A confirmed Bullish Engulfing closing above EMA20 after a pullback shows renewed demand.",
    },
]
