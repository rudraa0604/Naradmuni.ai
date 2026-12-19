# Conflicts between Terminal plan and existing Naradmuni.ai docs (and how they are solved)

Rule: **existing docs win**, unless the owner decided otherwise (marked OWNER OVERRIDE). Terminal reuses existing services; it does not rebuild them.

| # | Topic | Existing project says | Terminal plan (first draft) said | Final decision |
|---|---|---|---|---|
| 1 | Auth | Own JWT in httpOnly cookie + argon2id, users table, slowapi lockout | Supabase Auth | **Keep existing auth.** Add `role` column (admin/public) to users. Supabase is only the Postgres database (via SQLAlchemy + DATABASE_URL). |
| 2 | Database | SQLAlchemy + Postgres (Supabase) | Supabase client + RLS | **SQLAlchemy.** RLS enabled on new tables as extra protection (blocks Supabase's public REST API); backend connects with its own DB user. |
| 3 | Signal words | Never "Buy/Sell/sure shot/guaranteed". Bullish / Neutral / Bearish only | "call / put" style levels asked | **Keep existing.** Public: Bullish/Neutral/Bearish + support/resistance + invalidation (same as existing verdict). Admin: also entry zone, stop-loss ref, target ref, R/R. No "buy call / buy put" wording anywhere. |
| 4 | Disclaimer | Exact text in rules.md B5 | Different text | **Use the exact existing text everywhere.** |
| 5 | Design | design.md tokens (bg #0B1220, gold primary, up/down colors, Inter, ▲/▼, 44px targets) | Own emojis 🟢🔴 | **Use design.md tokens only.** Signals use ▲ ▼ and existing up/down/neutral colors. No emojis. |
| 6 | Crypto / Global Markets | PRD originally said "no crypto, no US stocks in MVP" | Crypto in Terminal only | **OWNER OVERRIDE (2026-12-19):** Global markets (US/global equities, indices, commodities, forex) and crypto are allowed **across the entire Naradmuni.ai platform** (Search, Live Market, and Terminal). `ccxt` allowed for crypto adapters. Logged in `docs/memory.md`. |
| 7 | Market data | `services/market_data.py` (yfinance, nsepython), TTL cache, `as_of` | New data engine | **Wrap the existing market_data.py as one provider adapter** inside the new router. Do not duplicate. |
| 8 | Indicators / patterns / backtest | `ta` library + own pandas, patterns.py (9 patterns), vectorbt backtest (fees 0.1%/side, 70/30 split) | New engines | **Extend the existing files/services.** No new indicator library. Reuse fee defaults and train/test split. |
| 9 | Charts | TradingView lightweight-charts + Recharts, existing Chart component | Same library | **Reuse existing Chart component, extend it.** |
| 10 | AI (Claude) | Claude API on backend (paid key) | Deterministic first | **Terminal intelligence is rule-based, needs no Claude key.** (Claude layer optional later. Note: Claude API is not free; owner wants zero budget.) |
| 11 | Scheduler | APScheduler 60 s jobs | No background jobs on free tier | **FIXED (2026-12-19):** Render free sleeps, so APScheduler is now controlled by `ENABLE_SCHEDULER` (default `false` in production / `true` only when explicitly enabled). Live Market uses on-demand wake refresh (`trigger_wake_refresh_if_stale`) when endpoints or SSE streams are hit. |
| 12 | Work style | "Do not stop between phases" | Wait for approval each step | **For Terminal steps: stop after each step and report** (owner pastes steps one by one). Existing phases keep their own style. |
| 13 | Folder/API layout | `backend/app/...`, `frontend/app/(app)/...`, API prefix `/api/v1` | New names | **Backend:** `backend/app/terminal/` and routes under `/api/v1/terminal/...`. **Frontend:** `frontend/app/(app)/terminal/...` and `frontend/components/terminal/`. |
| 14 | Docs files | prd, Architecture, rules, design, brain, phases, memory already exist | Same names | **Do NOT overwrite.** Terminal docs live in `docs/terminal/` with `terminal-` names. Memory: append a Terminal section to the existing memory.md. |
| 15 | 23 website rules | rules.md section A | Own shorter list | **Existing 23 rules apply to every Terminal page** (contrast, mobile, validation, rate limit, generic errors, meta tags, etc.). Tick evidence in memory.md. |
| 16 | Nav | Top tabs Search / Live Market / Watchlist; mobile bottom bar | Terminal tab | Add **Terminal** tab in top bar; on mobile add it to the bottom bar (5 items, tap targets still ≥ 44 px). |
| 17 | CSP | CSP header exists | Browser connects to Binance WebSocket | **Update CSP connect-src** to allow `wss://stream.binance.com:9443` (verify current endpoint in docs). Keep everything else strict. |
| 18 | Admin | Existing admin page/login | New admin | **Find and extend the existing admin page.** If unclear, ask owner. |
