# STEP 3 – Indicator engine (~30 core indicators)

Context: read docs/terminal/* and obey existing docs/*. Existing docs and code win on conflict. Reuse and extend existing services; do not rebuild or overwrite them.

Goal: correct, tested indicators. Quality over quantity.

Before coding: open the existing `services/indicators.py`. It already uses the `ta` library plus own pandas code. **Extend it with the same approach. Do not add a new indicator library** (TA-Lib needs a native build and may fail on Render). Document each formula you write in code comments.

Build (extend `backend/app/services/indicators.py`; terminal routes in `backend/app/api/routes/terminal_indicators.py`):
- **Trend:** SMA, EMA, WMA, VWMA, HMA, Supertrend, Parabolic SAR, Ichimoku, ADX/DMI, Aroon.
- **Momentum:** RSI, Stochastic, Stochastic RSI, MACD (+histogram), ROC, Williams %R, CCI.
- **Volatility:** ATR, Bollinger Bands (+width), Keltner, Donchian, Historical Volatility.
- **Volume:** OBV, VWAP (session-based and anchored), MFI, Chaikin Money Flow, Relative Volume.
- **Levels:** Pivot Points (classic, Fibonacci, Camarilla), swing highs/lows, support/resistance zones.
Rules:
1. Each indicator: clear inputs, configurable parameters, correct warm-up (NaN until enough data), no look-ahead.
2. Incremental update for the latest candle so we do not recompute all history on every tick.
3. Volume-based indicators only when real volume exists (some indices/forex have none: return "not available", never zeros).
4. API: request indicators by name and params for a symbol/timeframe; returns series aligned to candle timestamps plus data source/state.
5. Registry so new indicators plug in easily. Metadata per indicator (name, category, params, description) – used by Learn mode later.
6. Frontend: indicator picker (search by category), overlays vs separate panes, per-indicator settings, multiple at once. Public sees only indicators enabled by admin flag.
7. Cache results by (symbol, timeframe, params, last candle time).

Tests (must pass): compare each indicator against known reference values (use hand-checked sample data or a trusted library in tests only); warm-up behavior; same input gives same output; missing volume handled.

Finish: run, report (format in master prompt), update docs/memory.md (Terminal section), STOP and wait for my approval.
