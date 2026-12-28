# Admin Dashboard — Discovery & Conflicts (`docs/admin/CONFLICTS.md`)

Generated during **Phase A0** (read-only discovery) before writing any code.

## 1. Baseline Verification (Before Changes)
- **Backend pytest**: `101 passed` (49.33s, 0 failures)
- **Frontend `eslint` + `tsc --noEmit`**: `0 errors` (exit code 0)

## 2. What Exists & Will Be REUSED (Never Copied)

| Capability | Existing Module / API | Reuse Strategy |
|---|---|---|
| Auth & Roles | `app/core/security.py` (`get_current_user_optional`, `require_admin`, `naradmuni_session` HttpOnly cookie, Argon2id, JWT) | Wrap in `require_adm_admin()` returning **generic 404** for non-admin/logged-out or disabled `ADM_DASHBOARD_ENABLED` |
| CSRF / Origin Guard | `app/terminal/core/origin.py` (`verify_admin_origin`) | Reuse on all state-changing `/api/v1/admin/*` routes |
| Feature Flags | `app/models/terminal.py` (`FeatureFlag`), `app/terminal/core/flags.py` | Read & toggle via existing flag service in Controls tab (no second flag table) |
| Audit Logging | `app/models/terminal.py` (`AuditLog`) | Admin-specific actions additionally recorded in `adm_audit_log` (with IP, result, target, timestamp) |
| Multi-source Data Fallback | `app/terminal/data/router.py` (`MarketDataRouter` singleton), `app/services/market_data.py` | Call through router & existing helpers for EOD snapshots, intraday checks, 52W, and patterns |
| Market Status & Holidays | `app/services/scanner.py` (`get_market_status`, `load_nse_holidays`, `IST`, cached snapshots) | Reuse for Today countdown (09:00 pre-open, 09:15 open, 15:30 close IST), holiday-aware checks, and 52W baseline |
| Symbols & Aliases | `app/services/symbols.py` (`load_symbols`, `UNIVERSAL_ALIASES`, `get_symbol_entry`) | Reuse to tag news headlines to NSE/BSE symbols |
| Indicators & Patterns | `app/terminal/patterns_engine.py`, `app/services/patterns.py`, `app/services/indicators.py` | Reuse for EOD pattern scan, Pattern Lab scorecard, and instant intraday setup alerts |
| Scoring & Fundamentals | `app/services/scoring.py`, `app/services/fundamentals.py`, `app/services/analysis.py` | Reuse for Candidate Engine fundamental + technical pillar |
| Options Chain & Cues | `app/services/options_data.py` (`INDEX_INSTRUMENTS`, `get_options_universe`, global cues) | Reuse for admin-only educational Options Setup Study (CE/PE, lot sizes from `app/terminal/paper/lots.py`) |
| Strategies & Backtesting | `app/terminal/strategies/catalog.py` (`STRATEGIES`), `app/terminal/strategies/engine.py`, `app/services/backtest.py` | Read-only catalog + run backtest via existing engine (max 5Y, fees included) |
| Paper Trading Engine | `app/terminal/paper/engine.py`, `app/terminal/paper/lots.py`, `app/terminal/paper/charges.py`, `/paper`, `/terminal` | Read wallets/positions/orders/trades/analytics directly. **"Send to paper terminal"** opens `/terminal?symbol=...&market=IN&paperSide=...&paperQty=...` prefilled — **zero duplicate order engine** |
| News & RSS | `app/services/news.py` (Google News RSS + yfinance backup), `app/services/sentiment.py` | Extend inside `app/services/admin/news_pipeline.py` with NSE/BSE official + ET/Moneycontrol/BS/Mint RSS first, Google News fallback |
| LLM Router | `app/services/llm/__init__.py` (`generate_json_with_meta`, `get_llm_health`) | Reuse for unclear news classification (batched/cached), Learn "Explain this", and weekly journal summaries |
| Learn Content | `app/terminal/intelligence/learn_content.py` (`LEARN_GUIDE`) | Extend with glossary/news-type cards in `app/services/admin/learn.py` |
| Watchlist | `app/models/watchlist.py`, `app/api/routes/watchlist.py` | Reuse existing user watchlist for Watchlists tab |
| Rate Limiting | `app/core/rate_limit.py` (`limiter`) | Apply `slowapi` limits to all `/api/v1/admin/*` and cron endpoints |
| Design Tokens | `docs/design.md` (`#0B1220`, `#0F172A`, `#131C2E`, `#F5B942`, `#34D399`, `#F87171`, `Inter` + `Noto Sans Devanagari`) | Exact existing dark palette; light theme optional |

## 3. What Will Be ADDED (Strictly Namespaced)

- **Backend models**: `backend/app/models/admin_dashboard.py` — 15 new `adm_` tables (plus `adm_option_setups` / `adm_intraday_alerts` stored cleanly in `adm_alerts` & `adm_picks` metadata to avoid bloat; exact 15 core tables: `adm_picks`, `adm_pick_results`, `adm_pick_lists`, `adm_news_items`, `adm_news_tags`, `adm_pattern_events`, `adm_pattern_stats`, `adm_eod_snapshots`, `adm_journal`, `adm_journal_reviews`, `adm_alerts`, `adm_alert_rules`, `adm_job_runs`, `adm_settings`, `adm_audit_log`).
- **Backend services**: `backend/app/services/admin/` (`guards.py`, `settings_service.py`, `audit_service.py`, `eod_service.py`, `news_pipeline.py`, `candidate_engine.py`, `prediction_engine.py`, `intraday_monitor.py`, `options_setup.py`, `evaluator.py`, `paper_window.py`, `jobs.py`, `learn_service.py`, `exports.py`).
- **Backend routes**: `backend/app/api/routes/admin/` (`__init__.py`, `dashboard.py`, `briefing.py`, `research.py`, `trading.py`, `system.py`, `cron.py`), all mounted under `/api/v1/admin/*`.
- **Frontend**: `frontend/app/admin/dashboard/layout.tsx`, `frontend/app/admin/dashboard/page.tsx`, and modular tab/card components in `frontend/components/admin/*`.
- **Docs**: `docs/admin/CONFLICTS.md`, `PRD.md`, `ARCHITECTURE.md`, `RULES.md`, `CANDIDATE_RULES.md`, `EVALUATION_RULES.md`, `README.md`.
- **Tests**: `backend/tests/test_admin_dashboard.py`.

## 4. Exact Touchpoints to Existing Files (Minimal, Surgical)

| File | Change | Why |
|---|---|---|
| `backend/app/core/config.py` | Add `ADM_*` env fields (`adm_dashboard_enabled`, `adm_cron_secret`, `adm_lock_time_ist`, `adm_min_liquidity_cr`, `adm_default_score_threshold`, `adm_max_candidates_per_side`, `adm_risk_pct`, `adm_max_open_positions`, `adm_news_retention_days`) | Backend-only config via env vars |
| `backend/app/db.py` | Import `admin_dashboard` models in `init_db()` and append the 15 `adm_*` tables to `RLS_TABLES` | Auto-create tables + enforce Supabase Postgres RLS |
| `backend/app/main.py` | 1 router import + `app.include_router(admin_router, prefix="/api/v1")` + optional `adm_` APScheduler jobs (when `ENABLE_SCHEDULER=true` and `ADM_DASHBOARD_ENABLED=true`) | Mount `/api/v1/admin/*` |
| `backend/app/core/security.py` | No change needed (wrapper lives in `app/services/admin/guards.py`) | Zero risk to existing auth |
| `frontend/app/robots.ts` | Already disallows `/admin` (no change needed) | Verified |
| `frontend/app/sitemap.ts` | Already excludes `/admin` (no change needed) | Verified |
| `frontend/components/AppShell.tsx` | Treat `/admin/dashboard` as fullscreen dark workspace (no public navbar/footer/analytics) | Rule: no analytics/public chrome on admin dashboard |
| `frontend/app/admin/terminal/page.tsx` | 1 link button to `/admin/dashboard` | Navigation from existing admin console |
| `frontend/app/(app)/terminal/page.tsx` | Read optional query params `paperSide`, `paperQty`, `paperOpen` on mount | Support prefilled **"Send to paper terminal"** cleanly without a second order engine |
| `backend/app/main.py` CORS | Allow `X-ADM-CRON-KEY` header only if called by browsers (not needed for server-to-server cron, left minimal) | Server-to-server cron safety |

## 5. Rule Compatibility & Resolved Conflicts

| Conflict | Existing Rule | Resolution |
|---|---|---|
| BUY/SELL wording | `docs/rules.md` B1 forbids Buy/Sell on public site | Approved exception ONLY inside `/api/v1/admin/*` & `/admin/dashboard` labeled `"BUY (paper trading)"` / `"SELL (paper trading)"` / `"WATCH"` + disclaimer. Public endpoints unchanged & regression-tested to fail if BUY/SELL signal labels leak. |
| "Prediction" request (user Hindi prompt) | `docs/rules.md` B1 forbids "sure shot" / "guaranteed" | Implemented as **data-backed probabilistic prediction score** (historical pattern win-rate, momentum, catalyst bias, volatility regime) labeled as *"Probability estimate — educational, never guaranteed"*. |
| "Options Call/Put" request (user Hindi prompt) | Never invent fake premiums / options data | Implemented inside admin-only `Pre-Market / Intraday / Options` panel using real spot, ATR, S/R, and official Jan 2026 lot sizes (`lots.py`). Displays real strike/bias/entry/SL/target rules for paper study; if live broker option premiums are not configured, clearly labels premium `"Unavailable (no live broker feed)"` and NEVER invents fake premiums. |
| Auth status code for non-admin | Existing `/terminal/admin/*` uses 401/403 | New `/api/v1/admin/*` routes strictly return **generic 404** (`"Not found."`) for logged-out, non-admin, or when `ADM_DASHBOARD_ENABLED=false`, so existence is never revealed. |
| Supabase MFA / 2FA | App uses custom Argon2id+JWT cookie auth (not Supabase Auth sessions) | Banner on admin dashboard clearly recommends enabling MFA/2FA at account/hosting level (Supabase/Render/Vercel/GitHub) until enabled, tracked via `adm_settings` flag `mfa_confirmed`. |
| Route path `frontend/app/(admin)/admin/dashboard/*` | Next.js allows route groups; `/admin/llm` and `/admin/terminal` already live at `frontend/app/admin/*` | Placing at `frontend/app/(admin)/admin/dashboard/page.tsx` resolves identically to URL `/admin/dashboard` without touching existing `/admin/llm` or `/admin/terminal`. |
| No global markets | User prompt specifies Indian market only (NSE/BSE) for Admin Dashboard | All admin scans, EOD snapshots, news tagging, candidates, intraday alerts, and options setups filter strictly to NSE/BSE Indian instruments. |
| Free hosting sleeps (Render free) | APScheduler misses runs while sleeping | Both options supported: (a) protected `/api/v1/admin/cron/{job}` with constant-time `X-ADM-CRON-KEY` check for GitHub Actions / cron-job.org, (b) local APScheduler (`adm_` jobs) + idempotent wake-up catch-up. |
| Dependencies | Avoid unneeded upgrades | Zero new Python/npm packages required (`httpx`, `feedparser`, `pandas`, `ta`, `apscheduler`, `lucide-react`, `recharts`/SVG already installed). |
