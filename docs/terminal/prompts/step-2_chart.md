# STEP 2 – Own chart engine

Context: read docs/terminal/* and obey existing docs/*. Existing docs and code win on conflict. Reuse and extend existing services; do not rebuild or overwrite them.

Goal: our own chart UI. No paid TradingView product. Use the open-source Lightweight Charts library (check license and keep required attribution).

Build (frontend `frontend/components/terminal/chart/` and `frontend/app/(app)/terminal/`):
0. lightweight-charts is already in the project. **Extend the existing Chart component** (candles, indicator toggles, markers); do not create a second chart system. Colors from design.md section 7.
1. Chart types: candlestick, bar, line, area, Heikin Ashi, hollow candles, baseline. (Renko later if time.)
2. Timeframes: 1m, 5m, 15m, 30m, 1h, 4h, daily, weekly, monthly. Show only timeframes the data source really supports for that symbol. Never fake lower timeframes from coarser data.
3. Interaction: zoom, scroll, crosshair with OHLCV tooltip, auto-scale, log scale option, fullscreen, themes (dark/light).
4. **Live crypto:** browser connects directly to the Binance public WebSocket for the selected pair, updates the last candle, reconnects automatically, falls back to backend polling if WebSocket fails. Show LIVE badge only while truly receiving live ticks.
5. Indian stocks: load candles from backend, show DELAYED/HISTORICAL badge with source name and last update time.
6. **Top bar:** symbol search (India/Crypto), timeframe, chart type, data-state badge, source name.
7. **Drawing tools (basic set):** trendline, horizontal line, vertical line, ray, rectangle, Fibonacci retracement, text, arrow. Save/load drawings per logged-in user and symbol (table `drawings`, SQLAlchemy, RLS on).
8. Multi-symbol compare overlay (2 symbols, normalized).
9. Indicator overlay hook: a clean interface so Step 3 indicators can be added as overlays or separate panes. The chart only draws what backend sends.
10. Performance: large history loads in chunks, no re-render of full data on each tick.
11. "Server waking up" state, loading skeletons, generic error states, text summary toggle for screen readers (design.md section 7/10).

Tests: chart renders with sample data; badge logic (LIVE only when ticks arrive); WebSocket reconnect; timeframe availability rules; mobile layout check.

Finish: run, report (format in master prompt), update docs/memory.md (Terminal section), STOP and wait for my approval.
