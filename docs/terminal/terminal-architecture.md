# Terminal Architecture (addition to docs/Architecture.md)

Read docs/Architecture.md first. Same stack: Next.js (Vercel), FastAPI (Render free), Supabase Postgres via SQLAlchemy.

## Where things go
Backend `backend/app/terminal/`: `data/` (router + adapters), `intelligence/`, `strategies/`, `risk/`, `scanner/`, `admin/`, `core/` (roles, flags, audit). Routes in `backend/app/api/routes/terminal_*.py`, prefix `/api/v1/terminal/`.
Frontend `frontend/app/(app)/terminal/...` and `frontend/components/terminal/`.
**Reuse and extend** existing: `services/market_data.py`, `services/indicators.py`, `services/patterns.py`, `services/backtest.py`, `core/security.py`, `core/rate_limit.py`, `core/errors.py`, existing Chart component. Do not duplicate them.

## Deployment (free tier; re-check limits from official docs)
- Render free: service sleeps when idle. Frontend shows "server is waking up" and retries. No background jobs; fetch on demand.
- Supabase free: project may pause when idle. Use the connection pooler string for DATABASE_URL.
- Crypto live: browser connects directly to Binance public WebSocket (no key). Needs CSP update. If blocked or fails, fall back to backend polling through other exchanges.

## Data engine
Adapter per source, same interface (get_candles, get_quote, health_check, supported_markets, rate_limit_info). Common candle: symbol, exchange, asset_class, timeframe, timestamp UTC, OHLCV, currency, source, data_state (LIVE / DELAYED / HISTORICAL / UNAVAILABLE), delay_seconds, as_of.
Adapters:
- `existing_market_data` = wrapper around services/market_data.py (yfinance + nsepython). First choice for India.
- India extra: Twelve Data / Alpha Vantage (only if free plan supports the symbol), unofficial NSE endpoint (off by default, fragile).
- Crypto: Binance public, Bybit/OKX via ccxt (REST), CoinGecko.
- Keys missing => adapter skipped, never a crash.
Router: priority list per market (editable in admin), timeouts, retry with backoff, circuit breaker with cool-down, auto switch, recovery probe, last-good cache with age, rate limiter and request budget per provider, switch log. Never merge two sources silently in one series.
Quality checks: duplicates, gaps, invalid OHLC, outliers, stale data, timezone, NSE sessions/holidays (reuse existing holiday JSON), crypto 24x7.

## Engines
Indicators: extend existing indicators.py (`ta` library + pandas). Patterns: extend existing patterns.py. Intelligence: rule-based, no Claude needed. Backtest: extend existing vectorbt backtest (fees 0.1%/side default, 70/30 split, add 5-year cap, walk-forward).
Chart engine only draws; calculations come from backend.

## Access control
Existing JWT cookie auth. New: `users.role` (admin/public), `feature_flags`, `audit_logs`. Dependencies: `require_admin`, `require_feature("key")` (admin always passes; public only if enabled; anonymous visitors only for flags marked `allow_anonymous`). Owner becomes admin only through a one-time local script, not by sign-up. State-changing admin routes check Origin header (cookie auth => CSRF care). Private strategies never returned to public.

## New tables
users.role (column), feature_flags, audit_logs, provider_status, provider_usage, drawings, watchlist_terminal (or reuse existing watchlist), strategy_definitions, strategy_versions, backtest_jobs, backtest_results, alerts_log, scanner_configs, app_settings. RLS enabled on all new tables (no public policies).

## Security
All existing items in Architecture section 7 apply. Add: CSP connect-src for Binance WS, per-endpoint rate limits for terminal routes, Origin check on admin writes, audit log for admin actions, provider keys only in backend env.
