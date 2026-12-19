# STEP 1 – Universal Market Data Engine with automatic fallback

Context: read docs/terminal/* and obey existing docs/*. Existing docs and code win on conflict. Reuse and extend existing services; do not rebuild or overwrite them.

Goal: reliable data for Indian stocks and crypto. If one source fails, switch automatically. Work never stops.

Before coding: check current official docs, free limits and terms for Binance public API/WebSocket, Bybit/OKX (via CCXT), CoinGecko, yfinance (unofficial), Twelve Data, Alpha Vantage, Finnhub. Check whether each supports Indian symbols on the free plan. Write findings in docs/memory.md. Say clearly what is unofficial or fragile.

Build (backend `backend/app/terminal/data/`):
0. **Reuse** `services/market_data.py` (yfinance + nsepython, TTL cache, as_of) by wrapping it as the adapter `existing_market_data`. Do not rewrite it.
1. Common candle model (fields in docs/architecture.md) including data_state and delay_seconds.
2. One adapter per provider with the same interface: get_candles, get_quote, health_check, supported_markets, rate_limit_info.
   - Crypto: Binance, Bybit/OKX via CCXT, CoinGecko.
   - India: yfinance (NSE ".NS", BSE ".BO"), then Twelve Data / Alpha Vantage if free plan supports, then unofficial NSE endpoint (OFF by default, flagged fragile).
   - Providers needing a key: skip safely if key missing.
3. **Router with priority list per market**, configurable from admin (enable/disable, reorder).
4. **Failover:** timeouts, retry with backoff, circuit breaker with cool-down, automatic switch, recovery probe, cache of last good data with age. Log every switch. Never merge two providers silently inside one series; record the switch point.
5. **Rate limiter and request budget** per provider. Respect free limits.
6. **Quality checks:** duplicate/missing candles, invalid OHLC, outliers, timezone and exchange session (NSE hours and holidays, crypto 24x7), stale data detection.
7. **Instrument master:** symbol search for NSE/BSE stocks and main indices (NIFTY 50, BANKNIFTY, SENSEX) and top crypto pairs. Source: free public lists; verify license.
8. API routes under `/api/v1/terminal/data/...` (all protected by `require_feature`, validated with Pydantic, symbol regex from rules.md rule 20): search symbols, get candles (symbol, timeframe, range), get quote, provider status.
9. Cache layer (reuse existing TTL cache first; DB only if needed). Do not run always-on background jobs (Render free). Fetch only when a user is active.
10. **Data Health page** `/terminal/data-health` (design.md tokens): each provider status (up/down/limited), last success, failures, request budget used, current primary per market, recent switches.
11. Honest labels: Indian data = DELAYED or HISTORICAL unless a source truly proves live. Crypto from Binance = LIVE.

Tests (must pass):
- Fake a failing primary provider: router switches to backup and the label shows the new source.
- All providers down: clear UNAVAILABLE state, cached data shown with age, no crash.
- Missing API key: provider skipped, app runs.
- Bad data (duplicates, gaps, high<low) is flagged.
- Rate limiter blocks over-limit calls.

Finish: run, report (format in master prompt), update docs/memory.md (Terminal section), STOP and wait for my approval.
