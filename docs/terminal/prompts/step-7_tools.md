# STEP 7 – Risk calculator, scanner, watchlists, replay, calendar, breadth, heatmap

Context: read docs/terminal/* and obey existing docs/*. Existing docs and code win on conflict. Reuse and extend existing services; do not rebuild or overwrite them.

Build (all deterministic, all use real data with source and state labels, design.md tokens, mobile cards instead of tables):
1. **Risk calculator** (`app/terminal/risk/`): position size from capital, risk per trade, entry, stop-loss distance, lot size, costs, slippage. Stop models: fixed %, fixed points, ATR, swing high/low, support/resistance, trailing, chandelier. Target models: fixed R/R, ATR, Fibonacci, previous high/low. Output: potential loss, potential reward, R/R, position size, a risk level, and plain reasons when a setup looks unsuitable. Analysis tool only; it places no orders and keeps no virtual account. Show the exact disclaimer.
2. **Scanner:** conditions such as RSI above/below level, EMA/MACD crossover, price vs VWAP, volume spike, breakout, Supertrend change, Bollinger squeeze, bullish/bearish candle pattern. AND/OR logic, saved scanners, watchlists, market and timeframe filters. Respect provider rate limits: scan a bounded list (for example NIFTY 50 and top crypto), cache results, show data source and update time on every row. On Render free, run on demand, not in background.
3. **Watchlists** per user (Supabase with RLS).
4. **Chart replay:** step through past candles for practice. Hide future candles. Learning only, no orders, no balance.
5. **Calendar:** economic and earnings calendar from a free source; verify terms first. Show source and last update.
6. **Market breadth and sector heatmap** for India (and crypto top coins): advancing/declining, sector performance. Data state labels required.
7. **FII/DII data (India):** from a free public source; verify terms and reliability; mark as delayed/daily; if unavailable, say so.
8. Public access via admin flags only (scanner_basic, risk_calculator, replay, calendar, heatmap). Limited scanner size for public.

Tests: risk formulas hand-checked; scanner logic on fixed data; replay never leaks future candles; flags enforced in backend; provider failure handled.

Finish: run, report (format in master prompt), update docs/memory.md (Terminal section), STOP and wait for my approval.
