# STEP 5 – Narad Muni Intelligence (side panel, alerts, learn mode)

Context: read docs/terminal/* and obey existing docs/*. Existing docs and code win on conflict. Reuse and extend existing services; do not rebuild or overwrite them.

Goal: a helpful guide beside the chart that explains what is happening. Notification only. No trading.

Build:
1. **Backend intelligence engine** (`backend/app/terminal/intelligence/`), deterministic and rule-based, following docs/terminal/terminal-brain.md. No Claude key needed. Inputs: real candles, indicators, patterns, levels. Output per instrument/timeframe:
   - trend (up/down/sideways) with the rule used,
   - momentum and volatility state,
   - latest candle/pattern name and plain meaning,
   - label: ▲ Bullish / ▼ Bearish / – Neutral (text + symbol, design.md colors, no emojis),
   - status: confirmed, developing, unconfirmed, invalidated, conflicting, insufficient data,
   - supporting indicators with real values and timestamps,
   - conflicting signals shown, not hidden,
   - support/resistance levels, pivots and an invalidation level (same style as the existing verdict card),
   - invalidation condition,
   - data source and state.
2. **Admin-only fields:** entry zone, stop-loss reference, target reference, risk/reward. Public sees them only if flag `show_trade_levels_public` is ON. Enforce in the backend serializer, not just in UI.
3. **Live alerts (notification only):** when a new candle closes and forms a pattern or a rule triggers, push an alert to the panel (and browser notification if user allows). Only on closed candles for confirmed status; "developing" alerts clearly marked. Alert log table, de-duplicate, throttle.
4. Every alert and signal shows the EXACT disclaimer from docs/rules.md B5. Wording rules: Bullish/Neutral/Bearish only; never Buy/Sell/sure/guaranteed; no "take a call/put" phrasing.
5. **"Why this signal?"** button: shows the exact rule and the real numbers that triggered it.
6. **Learn mode:** for every indicator and pattern, a short guide (what it is, formula idea, how it is read, common mistakes, example on chart). Content kept in files/DB so admin can edit.
7. **Data status block** in the panel: source, state, last update, failover notice if a backup is in use.
8. If data is missing or old, the panel says the analysis is incomplete. No guessing.
9. Optional LLM wording layer: design the interface only; keep it OFF. Deterministic text must work alone.

Tests: banned-words test on all generated text (buy, sell, sure shot, guaranteed, will definitely, buy call, buy put, take a call, take a put); public vs admin response shape; flag toggling; no trade levels leak in public API; alert only on closed candles; conflicting signals displayed; missing data handled.

Finish: run, report (format in master prompt), update docs/memory.md (Terminal section), STOP and wait for my approval.
