# Naradmuni Admin Dashboard — Daily Guide (`docs/admin/README.md`)

Owner-only, educational, paper-trading command center for the **Indian market (NSE/BSE)** at `/admin/dashboard`.

## How Access Works
- Enforced on the **backend** (`require_adm_admin()` in `backend/app/services/admin/guards.py`).
- Non-admin, logged-out, or disabled (`ADM_DASHBOARD_ENABLED=false`) requests get a generic HTTP `404`.
- Public site & public APIs stay strictly Bullish / Neutral / Bearish — verified by automated test.

## Daily Routine (IST)
1. **07:30**: `adm_candidates_build` scores Indian stocks with overnight news + EOD patterns + directional probability estimate.
2. **08:00**: Open **Today** & **Briefing** tabs. Review setups, news catalysts, and ATM CE/PE option study notes.
3. **08:30**: `adm_candidates_lock` auto-locks today's list with a SHA-256 hash (immutable afterwards).
4. **09:05**: `adm_preopen_check` flags candidates that gapped >2% outside their entry zone.
5. **09:15–15:30**: `adm_intraday_check` (or click **Run Intraday & Option Check** in Briefing) checks locked picks and scans 15m index candles (`NIFTY`, `BANKNIFTY`, `FINNIFTY`, `SENSEX`) for instant pattern + CE/PE study alerts.
6. **15:45**: `adm_eod_scan` pulls daily data, refreshes the 52-Week Board, scans patterns, updates Pattern Lab stats.
7. **16:30**: `adm_evaluate_picks` grades locked picks across 1D / 3D / 5D horizons vs Nifty 50 (no look-ahead).

## Free Scheduling Options (Render Free Sleeps)
- **Option A (Recommended on Render Free):** Use **GitHub Actions** or **cron-job.org** to send:
  `POST https://<your-backend>/api/v1/admin/cron/<job_id>`
  with header `X-ADM-CRON-KEY: <ADM_CRON_SECRET>`
- **Option B (Local):** Set `ENABLE_SCHEDULER=true` in `backend/.env` — APScheduler registers all `adm_*` jobs in IST automatically.
- **Option C (Manual):** Open **System Health** tab and click **Run job now**.

## Environment Variables (`ADM_*`)
| Variable | Default | Purpose |
|---|---|---|
| `ADM_DASHBOARD_ENABLED` | `true` | Kill switch (if `false`, all admin routes return 404) |
| `ADM_CRON_SECRET` | `""` | Secret header for `POST /api/v1/admin/cron/{job}` |
| `ADM_LOCK_TIME_IST` | `08:30` | Auto-lock time |
| `ADM_MIN_LIQUIDITY_CR` | `5.0` | Minimum daily turnover (₹ Cr) |
| `ADM_DEFAULT_SCORE_THRESHOLD` | `70` | Minimum score for BUY/SELL (paper trading) |
| `ADM_MAX_CANDIDATES_PER_SIDE` | `10` | Max picks per side |
| `ADM_RISK_PCT` | `1.0` | Default risk % per paper trade |
| `ADM_MAX_OPEN_POSITIONS` | `5` | Max concurrent paper positions |
| `ADM_NEWS_RETENTION_DAYS` | `180` | News snippet retention window |
