# Admin Dashboard — Architecture (`docs/admin/ARCHITECTURE.md`)

```
Frontend (/admin/dashboard)  ──►  /api/v1/admin/*  ──►  require_adm_admin() (404 if unauthorized/disabled)
  ├─ 12 lazy-loaded tabs                                ├─ adm_* SQLAlchemy models (RLS enabled on Postgres)
  ├─ No public Navbar/Footer/Analytics                  ├─ Reuses existing: MarketDataRouter, scanner,
  └─ noindex / robots disallow / no CDN cache           │   patterns_engine, scoring, fundamentals,
                                                        │   strategies, backtest, paper engine, LLM router
                                                        └─ Protected /api/v1/admin/cron/{job} (X-ADM-CRON-KEY)
```

## Key Namespaces
- **Backend routes**: `backend/app/api/routes/admin/` (`/api/v1/admin/*`)
- **Backend services**: `backend/app/services/admin/`
- **Backend models**: `backend/app/models/admin_dashboard.py` (all tables prefixed `adm_`)
- **Frontend routes**: `frontend/app/(admin)/admin/dashboard/*` → URL `/admin/dashboard`
- **Frontend components**: `frontend/components/admin/*`
- **Environment variables**: `ADM_*`
- **Scheduler jobs**: `adm_*`

## New Tables (`adm_`, Supabase RLS enabled)
1. `adm_pick_lists` — Daily briefing list metadata, `lock_status`, `list_hash` (SHA-256), `locked_at`, `gap_info`, `post_lock_notes`
2. `adm_picks` — Locked/draft candidates (symbol, signal, score, probability_up_pct, reasons, entry/SL/target, R:R, suggested_qty, option_setup JSON, coverage_pct)
3. `adm_pick_results` — Immutable post-close 1D / 3D / 5D evaluation outcomes (entry_fill, high, low, close, return_pct, hit_status, vs_nifty_pct)
4. `adm_news_items` — Deduplicated NSE/BSE/RSS headlines + snippets (180-day retention default)
5. `adm_news_tags` — Symbol/sector/catalyst-type/direction/strength classifications
6. `adm_pattern_events` — Detected candlestick & chart patterns (EOD & intraday) with Entry/SL/Target
7. `adm_pattern_stats` — Historical Indian-stock pattern forward return stats (1/3/5 day)
8. `adm_eod_snapshots` — Daily OHLCV, ATR, SMA/EMA, 52W levels, volume ratio, liquidity turnover
9. `adm_journal` — Admin trade journal linked to terminal paper trade IDs / pick IDs
10. `adm_journal_reviews` — Post-exit review, followed_plan bool, mistake tags, discipline score
11. `adm_alerts` — In-app/browser notifications (pattern alerts, price levels, news, candidate locked, intraday triggers)
12. `adm_alert_rules` — User-defined alert rules + quiet hours
13. `adm_job_runs` — Idempotent run history, duration, status, summary JSON
14. `adm_settings` — Admin dashboard runtime config (risk %, capital, thresholds, retention, MFA banner flag)
15. `adm_audit_log` — Immutable audit log (time, action, target, IP, result, details)

## Scheduling & Free Hosting Wake-Up Strategy
- **Option A (Render Free — Recommended):** External free cron (GitHub Actions workflow or cron-job.org) sends `POST /api/v1/admin/cron/{job}` with header `X-ADM-CRON-KEY` (constant-time `hmac.compare_digest` check + rate limit).
- **Option B (Local / Always-on):** APScheduler registers `adm_*` jobs when `ENABLE_SCHEDULER=true` & `ADM_DASHBOARD_ENABLED=true`.
- Every job is **idempotent** (`(job_name, trading_date)` / hash deduplication) and supports **"Run job now"** from the System Health tab.
