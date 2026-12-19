# STEP 4 – Candlestick and chart patterns

Context: read docs/terminal/* and obey existing docs/*. Existing docs and code win on conflict. Reuse and extend existing services; do not rebuild or overwrite them.

Goal: detect patterns with exact, measurable rules. Not every pattern is a trade signal.

Build (extend existing `backend/app/services/patterns.py`, which already has 9 candle patterns; keep its output format and add to it):
1. **Candlestick patterns:** Doji (types), Hammer, Inverted Hammer, Hanging Man, Shooting Star, Marubozu, Spinning Top, Bullish/Bearish Engulfing, Harami, Piercing Line, Dark Cloud Cover, Tweezer Top/Bottom, Morning/Evening Star, Three White Soldiers, Three Black Crows, Three Inside Up/Down.
   For each: written detection rule, candle count, bullish/bearish/neutral, needed prior trend, confirmation rule, invalidation level, plain-language meaning (for Learn mode).
2. **Chart patterns (core set):** Double Top/Bottom, Head and Shoulders (and inverse), Ascending/Descending/Symmetrical Triangle, Rectangle, Flags, Rising/Falling Wedge, Breakout/Breakdown, False Breakout. Use swing-point detection with clear tolerance parameters. Show boundaries, key levels, confidence method and invalidation.
3. Market structure basics: higher highs/lows, break of structure, support/resistance zones.
4. Trend context filter: a candle pattern gets "with trend / against trend" status using a stated rule (for example price vs EMA and ADX).
5. Historical occurrence stats per pattern on the selected symbol (how often it appeared and what happened next over N candles, with small-sample warning).
6. API returns detections with timestamps, price levels, status (confirmed/developing/unconfirmed/invalidated) and source/state.
7. Chart overlay: mark patterns, draw boundaries, tooltip with meaning.

Do NOT build smart-money concepts or automatic Elliott Wave now.

Tests: each pattern with hand-made candle examples (positive and negative cases); no repainting of confirmed patterns; edge cases (gaps, doji with no range, zero volume).

Finish: run, report (format in master prompt), update docs/memory.md (Terminal section), STOP and wait for my approval.
