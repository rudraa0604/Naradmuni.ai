## Narad Muni Terminal (APPEND this section to docs/memory.md; do not replace the file)

### Fixed decisions
- Terminal is a new tab inside Naradmuni.ai, separate module (`backend/app/terminal/`, `frontend/app/(app)/terminal/`).
- Hosting: frontend Vercel, backend Render FREE plan, database Supabase Postgres via SQLAlchemy.
- Auth stays: own JWT cookie + argon2. New `users.role` (admin/public). Owner promoted by one-time local script.
- OWNER OVERRIDE: crypto allowed inside Terminal only (PRD non-goal waived for Terminal).
- Zero budget, free/open-source only. No paper trading, no order execution.
- Hybrid access via `feature_flags`, enforced in backend, managed from admin panel.
- Public signal output = Bullish/Neutral/Bearish + support/resistance + invalidation. Trade levels admin-only unless flag ON.
- Owner has NO API keys yet. Providers needing keys skip safely. Key guide is given at the end of Step 9.
- Terminal docs are in docs/terminal/. Existing docs win on conflict.

### Terminal step status
| Step | Status | Notes |
|---|---|---|
| 0 Foundation | not started | |
| 1 Data engine | not started | |
| 2 Chart | not started | |
| 3 Indicators | not started | |
| 4 Patterns | not started | |
| 5 Intelligence | not started | |
| 6 Backtest | not started | |
| 7 Tools | not started | |
| 8 Admin | not started | |
| 9 Release | not started | |

### Terminal decision log (newest first)
- (date, decision, reason)

### Verified free-tier limits (fill from official docs, with date checked)
- Render free: ...
- Supabase free: ...
- Binance public API/WS: ...
- yfinance / nsepython: ...
- Finnhub / Twelve Data / Alpha Vantage / CoinGecko: ...

### Known issues / limits
- Render free sleeps; APScheduler jobs and any background scanning do not run while asleep.
- Indian free data is delayed and may break.
- Backtests can mislead; always show test period and buy-and-hold.
