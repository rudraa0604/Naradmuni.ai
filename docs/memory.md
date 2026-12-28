# memory.md — Project memory (AI builder keeps this updated)

> Read this FIRST in every new session. Update it at the end of every phase.

## Project
- Name: Naradmuni.ai
- One line: AI stock research tool for Indian shares with Search tab, Live Market tab and a voice assistant ("Hello Narad").
- Owner prefers: simple words, short answers, natural tone. Owner writes Hindi/Hinglish; code and docs in English.

## Fixed decisions
- Frontend: Next.js (App Router, TypeScript, Tailwind). Backend: Python FastAPI.
- Market: NSE/BSE India first. Data: yfinance + nsepython (free, delayed ~15 min). Real-time via broker API later.
- Signals only: Bullish / Neutral / Bearish. Never "Buy/Sell".
- Auth: own JWT cookie + argon2. DB: SQLite dev, Postgres prod.
- AI: Free-first LLM chain on backend (`gemini -> groq -> openrouter (:free) -> rules`), zero paid APIs.
- Voice: wake phrase in browser, STT with faster-whisper, local speaker verification.
- Hosting plan: Local laptop (default, 100% free) or Vercel Hobby + Render free + Neon free.

## Owner has NOT given yet (ask only when needed)
- Optional backup keys (`GROQ_API_KEY`, `CEREBRAS_API_KEY`, etc.) — `GEMINI_API_KEY` is now configured in `backend/.env` and verified live!
- Domain name
- Analytics ID (GA4 / Cloudflare Web Analytics)
- Contact email for legal pages

## Phase status
| Phase | Status | Notes |
|---|---|---|
| 0 Setup | done | Backend :8000, Frontend :3000, 2 pytest checks pass, next build passes |
| 1 Data layer | done | Nifty 500 CSV + Hindi/Hinglish aliases, yfinance + .BO fallback + TTL cache, 8 pytest pass |
| 2 Technicals | done | indicators.py (SMA/EMA/RSI/MACD/BB/ATR/OBV/S&R) + patterns.py, 12 pytest pass |
| 3 Fundamentals + news | done | fundamentals.py (10 ratios + ROCE), Google News RSS + sentiment.py (Claude + keyword fallback), 14 pytest + 5 live stocks pass |
| 4 Backtesting | done | vectorbt 4 strategies, 0.1% fee/side, 70/30 train-test split, growth history, 16 pytest + 5 live stocks <0.7s |
| 5 Scoring + AI verdict | done | scoring.py (40/30/20/10), ai_verdict.py (Claude + guardrails + template fallback), 19 pytest pass |
| 6 Search tab UI | done | Layout, SearchBox, VerdictCard, Chart (lightweight-charts + table toggle), Technicals, Fundamentals, News, Growth, Backtest |
| 7 Live Market | done | scanner.py (Nifty 500 batch, NSE holidays, SSE + polling fallback), /live page, 21 pytest + next build pass |
| 8 Auth + security | done | argon2id + httpOnly JWT cookie, slowapi rate limits, 5-fail 15m lockout, watchlist CRUD, 25 pytest pass, 0 secrets in frontend |
| 9 Voice | done | faster-whisper + speaker MFCC/ECAPA verification + Hinglish intent + VoiceOrb + 5-sample enrollment, 28 pytest pass |
| 10 Launch checklist | done | All 23 rules implemented and verified (routes 200, 404, contrast >=6:1, 0 bundle secrets) |
| 11 Test + deploy | done | 28/28 pytest pass, 0 eslint errors/warnings, tsc/next build clean, npm audit 0 vulns, README.md complete (cloud deploy ready) |

## 23-rule checklist (tick with evidence)
- [x] 1 Privacy policy (`frontend/app/(site)/privacy/page.tsx`, linked in `Footer.tsx` & `register/page.tsx`, covers voice embedding + delete)
- [x] 2 Compress images (`frontend/next.config.ts` AVIF/WebP, `app/icon.png` 64x64, `app/apple-icon.png` 180x180, no heavy PNGs)
- [x] 3 Terms (`frontend/app/(site)/terms/page.tsx`, required checkbox in `frontend/app/register/page.tsx`)
- [x] 4 Page speed (`next/dynamic` for `StockChart` and `VoiceOrb`, `next/font` subsetting, static pre-rendered marketing/legal pages)
- [x] 5 No secrets in frontend (`Select-String` on `.next/static/chunks/*.js` returned 0 matches; LLM/JWT/DB keys stay in `backend/.env`)
- [x] 6 Color contrast (WCAG AA script passed: text 17.09:1, muted 9.14:1, gold CTA 10.61:1, up 8.86:1, down 6.16:1; paired with ▲/▼ & +/-)
- [x] 7 HTTPS (`backend/app/main.py` HTTPS redirect + HSTS in prod, `frontend/next.config.ts` HSTS in prod, Secure cookies in prod)
- [x] 8 Mobile friendly (bottom nav in `Navbar.tsx`, card fallbacks on mobile in `live/page.tsx` & `BacktestPanel.tsx`, >=44px tap targets)
- [x] 9 Cookie banner (`frontend/components/CookieBanner.tsx`, equal Accept/Reject + Manage, Footer "Cookie settings")
- [x] 10 Custom 404 (`frontend/app/not-found.tsx` with `SearchBox` + `frontend/app/error.tsx`, `/does-not-exist-404` returned HTTP 404)
- [x] 11 No broken links (all 13 routes verified HTTP 200 via `next start`)
- [x] 12 Meta tags (unique `metadata` in `layout.tsx`, `search/layout.tsx`, `live/layout.tsx`, `watchlist/layout.tsx`, `login/layout.tsx`, `register/layout.tsx`, `privacy`, `terms`)
- [x] 13 Form validation (`frontend/lib/schemas.ts` zod + `react-hook-form` in `login/page.tsx` and `register/page.tsx`)
- [x] 14 Social preview image (`frontend/app/opengraph-image.tsx` 1200x630 + Twitter card tags in `layout.tsx`)
- [x] 15 Favicon (`frontend/app/icon.png` and `frontend/app/apple-icon.png` both HTTP 200)
- [x] 16 Analytics (`frontend/components/AnalyticsLoader.tsx`, free GA4 or Cloudflare Web Analytics loaded only after cookie consent)
- [x] Zero paid services (`LLM_PROVIDERS=gemini,groq,openrouter,rules`; runs 100% free with empty API keys via local `rules`, VADER/Hinglish sentiment, rule-first voice intent, SQLite, and local `faster-whisper`)
- [x] 17 Sitemap + robots (`frontend/app/sitemap.ts` and `frontend/app/robots.ts` disallowing `/api`, `/login`, `/register`, `/watchlist`)
- [x] 18 One CTA (`frontend/app/page.tsx` hero has one primary button `"Analyze a share"` -> `/search`)
- [x] 19 Alt text (`aria-hidden` on decorative SVGs, `aria-label` on charts, Table View toggle in `StockChart.tsx`)
- [x] 20 Server-side validation (Pydantic v2 on every route, symbol regex `^[A-Z0-9&\-\.]{1,20}$`, 5 MB audio limit)
- [x] 21 Login rate limit (`slowapi` 5/min login, 3/min register, 15-min lockout after 5 fails in `auth.py`, tested in `test_security_phase8.py`)
- [x] 22 Password hashing (`argon2id` via `argon2-cffi` in `core/security.py`, tested in `test_argon2id_hashing`)
- [x] 23 Generic errors (`core/errors.py` global handlers + request IDs, `"Invalid email or password."` in `auth.py`, tested in `test_security_phase8.py`)

## Decision log (newest first)
- 2026-12-18 — Educational Mentor Feed & full security/code audit — Added timestamped `computeMentorFeed` (`frontend/lib/chartIndicators.ts`) and `NaradMentorFeed.tsx` across both `/options` and `/charts` with CE/Call-Side Bullish Zone, PE/Put-Side Bearish Zone, Sideways/Theta Decay Risk, Study Target & Invalidation levels, historical candle outcome counters, Call/Put concept explainer, and pure EN/HI copy (zero paper trading simulator, zero banned Buy/Sell language). Completed secret scan, `.gitignore`/CORS/CSP header audit, `tsc --noEmit`, `eslint`, `next build` (20/20 routes), and backend `pytest` (47 passed).
- 2026-12-17 — Options Workbench (/options), Curved Navbar + Translator, TradingView chart fix & cultural Sanskrit hero — Built full `/options` tab & `/api/v1/options/*` routes covering NIFTY/BANKNIFTY/FINNIFTY/MIDCPNIFTY/SENSEX/INDIAVIX + searchable F&O stocks, global overnight cues (`^GSPC`, `^IXIC`, `^N225`, `^HSI`, `BZ=F`, `INR=X`), Pre-Market Gap Up/Down & ADR range outlook, 2s-timeout NSE Option Chain + Black-Scholes strike ladder, 5m+daily candlestick patterns, VWAP/Pivot R1/S1/R2/S2 hints strictly using SEBI-safe `Bullish`/`Neutral`/`Bearish` framing; fixed `StockChart.tsx` with in-place overlay updates + `kineticScroll` + `Auto Y / Free Drag Y` + `Wheel Zoom: Off` default; fixed `/search` right rating panel `md:sticky` scrollable height; built curved-notch `Navbar` with `EN | हिं` + `/api/v1/ui/translate` website translator and Sanskrit/Hindi hero copy.
- 2026-12-17 — Glassmorphic light UI, glowing logo slides, footer & Devanagari/Groq/Gemini voice upgrade — Replaced dark UI with pearl/emerald/gold glassmorphic theme across all pages; added `frontend/public/logo-circle.png` (glowing hero + navbar emblem) and `frontend/public/logo-card.jpg` (footer badge + `Developed by Rudra Pratap Chaurasiya`); separated homepage `/` into scroll-animated slides (`ScrollReveal`, interactive Search/Compare/Ask tabs in `LandingInteractiveSlides`, Live Scanner showcase, Voice showcase); added Devanagari Hindi/Hinglish phonetic transliteration + stopwords in `voice_intent.py`, exact-name matching without false ambiguity in `symbols.py`, free Groq Whisper / Gemini audio STT in `voice_stt.py`, `550ms` wake settle debounce + `hi-IN`/`en-IN` toggle in `VoiceOrb.tsx`, and `.info` singleflight cache in `market_data.py`.
- 2026-12-17 — Speed optimization, A-to-Z voice research & owner account panel — Parallelized yfinance/nsepython/ROCE fetches with 1.8s–2.5s timeouts + shared 2y/5y daily windows across history and vectorbt backtests; upgraded `VoiceOrb` + `/voice/command` with inline wake-command parsing, non-blocking Whisper check, chunked `speechSynthesis`, and full A-to-Z research narration; added env-seeded owner credentials (`OWNER_EMAIL`/`OWNER_INITIAL_PASSWORD`), `POST /api/v1/auth/change-password`, `POST /api/v1/voice/verify-test`, and `/login` Account & Voice Profile management UI.
- 2026-12-17 — FinBERT check & local sentiment — Checked `ProsusAI/finbert`: license is `cc-by-nc-sa-4.0` (non-commercial) and ~440 MB PyTorch weights + `torch` is too heavy for 512 MB free hosts and restricted Windows DLL checks. Added lazy optional `_try_finbert_score` hook and kept our zero-dependency VADER + Hindi/Hinglish lexicon scorer as default.
- 2026-12-17 — Multi-provider free LLM router & trust upgrades — Built generic `OpenAICompatProvider` supporting Gemini, Groq, Cerebras, OpenRouter (`:free`), Cloudflare, NVIDIA, Mistral (`MISTRAL_ALLOWED=false` by default), Hugging Face, and `rules` with per-task `LLM_ROUTES`, RPM limiter, 3-fail 10m circuit breaker, key rotation, DB usage counters, number grounding check, `LLM_CROSSCHECK`, `yfinance` vs `nsepython` >1% mismatch check, adjusted backtests, Simple Mode, Ask Narad, Compare, Daily Morning Brief, Watchlist browser alerts, `scripts/benchmark_llm.py`, and `/admin/llm`.
- 2026-12-17 — Free-only mode — Removed `anthropic` SDK and Plausible; added provider-agnostic `services/llm/` (`gemini -> groq -> openrouter (:free) -> rules`) with 429 backoff and daily soft limits, local VADER/Hinglish sentiment, rule-first voice intent, `/health/llm`, wake-up scanner refresh, and GA4/Cloudflare free analytics. Zero paid APIs or credit cards required.
- 2026-12-17 — Used 64-dim MFCC/spectral speaker embedding with automatic SpeechBrain ECAPA hook in `voice_speaker.py`, and `faster-whisper` + browser transcript hint fallback in `voice_stt.py` — avoids heavy/blocked PyTorch DLLs on restricted Windows hosts while preserving full owner-voice cosine verification.
- 2026-12-17 — Pinned `sqlalchemy==2.0.48` instead of `2.1.10` — Windows Smart App Control blocked `2.1.10`'s `_util_cy.pyd`, and `2.0.48` supports Python 3.14 typing cleanly.
- 2026-12-17 — Added `claude_client.py` with lazy SDK import and direct `httpx` fallback to Anthropic Messages API — Windows Smart App Control blocked `jiter` `.pyd` inside `anthropic` SDK.
- 2026-12-17 — Mapped `TATAMOTORS.NS` alias/legacy remap to `TMPV.NS` (and `TMCV.NS` for CV), `ZOMATO.NS` to `ETERNAL.NS` — verified against NSE Nifty 500 CSV and live yfinance (TATAMOTORS.NS is delisted post-demerger).
- 2026-12-17 — Pinned `pandas==2.3.3` instead of `3.1.2` — Windows Smart App Control blocked `pandas 3.1.2` unsigned `.pyd`; `2.3.3` loads cleanly and works with `vectorbt`.
- 2026-12-17 — Used system Python 3.14.7 (`py -m venv`) instead of `uv`-downloaded Python 3.11 — Windows Application Control blocked unsigned `uv` standalone Python; all backend libs including `vectorbt` 1.2.2 and `numba` installed cleanly on 3.14.7.
- 2026-12-17 — Kept workspace root `Naradmuni.Ai/` as repo root with `docs/`, `backend/`, `frontend/` — cleaner than nesting another `naradmuni/` folder.

## Known issues / limits
- Free data is delayed and can break (NSE blocks bots sometimes). Fallback to yfinance.
- Voice match is convenience, not security.
- Backtests can mislead; always show test-period and buy-and-hold.
- Cloud deployment (Vercel + Render/Railway + Neon) and live Lighthouse run await owner's domain, free AI keys, analytics ID, and contact email.

## Useful commands
- Backend: `cd backend && uvicorn app.main:app --reload`
- Frontend: `cd frontend && npm run dev`
- Tests: `pytest` (backend), `npm test` (frontend)

## Narad Muni Terminal (appended from docs/terminal/terminal-memory-section.md)

### Fixed decisions
- Terminal is a new tab inside Naradmuni.ai, separate module (`backend/app/terminal/`, `frontend/app/(app)/terminal/`).
- Hosting: frontend Vercel, backend Render FREE plan, database Supabase Postgres via SQLAlchemy.
- Auth stays: own JWT cookie + argon2. New `users.role` (admin/public). Owner promoted by one-time local script (`python -m app.scripts.make_admin <email>`).
- **OWNER OVERRIDE (2026-12-19):** Global markets (US/global equities, indices, commodities, forex) and crypto are now allowed **across the entire Naradmuni.ai platform** (Search, Live Market, and Terminal), not just Terminal.
- **Render free-tier scheduler fix (2026-12-19):** `APScheduler` 60s job is now gated behind `ENABLE_SCHEDULER` (default `false`). Live Market refreshes on demand via `scanner.trigger_wake_refresh_if_stale()` on `/market/status`, `/market/stream`, and all scanner routes.
- Zero budget, free/open-source only. No paper trading, no order execution.
- Hybrid access via `feature_flags`, enforced in backend, managed from `/admin/terminal`.
- Public signal output = Bullish/Neutral/Bearish + support/resistance + invalidation. Trade levels admin-only unless `show_trade_levels_public` is ON.
- Owner has NO Terminal provider API keys yet (optional keys skip safely). Key guide at the end of Step 9.
- Terminal docs live in `docs/terminal/`. Existing docs win on conflict unless owner overrides.

### Terminal step status
| Step | Status | Notes |
|---|---|---|
| 0 Foundation | done | `users.role`, `feature_flags` (13 seeded), `audit_logs`, `make_admin.py`, Origin CSRF check, CSP `wss://stream.binance.com:9443`, Postgres RLS hook, `/terminal` shell, `/admin/terminal` console, Navbar + robots.ts updated |
| 1 Data engine | done | `terminal/data/` (`models`, `quality`, `resilience`, `adapters`, `router`, `instruments`), wrapped `existing_market_data`, Binance/Bybit/OKX/CoinGecko + optional Twelve Data/Alpha Vantage/Finnhub + fragile `nse_unofficial` (OFF), `/api/v1/terminal/data/*`, `/terminal/data-health` page |
| 2 Chart | done | `TerminalChart.tsx` (lightweight-charts 5.4.0, 7 chart types, OHLCV tooltip, volume, log/theme/fullscreen, accessible table toggle, 8 drawing tools + `drawings` table w/ RLS + per-user CRUD API, 2-symbol compare overlay, indicator overlay hook, Binance WS live crypto w/ auto-reconnect & 30s REST fallback) |
| 3 Indicators | done | `terminal/indicators_engine.py` (32 registry indicators using `ta` + pandas: Trend 10, Momentum 7, Volatility 5, Volume 5, Levels 5; warm-up None, no look-ahead, missing-volume honesty, SHA256 cache), `/api/v1/terminal/indicators/*`, `IndicatorPicker.tsx`, `IndicatorPaneChart.tsx` |
| 4 Patterns | done | `terminal/patterns_engine.py` (20+ candlestick patterns w/ rules/invalidation/trend-context/status, core chart patterns Double Top/Bottom, H&S/Inverse, Triangles/Rectangle/Wedges, HH/HL/BOS/S&R, historical 5-bar stats w/ small-sample warning), `/api/v1/terminal/patterns/analyze`, `PatternsSummary.tsx` |
| 5 Intelligence | done | `terminal/intelligence/` (`engine.py` deterministic rule engine, banned-word safe, backend public/admin trade-levels split, `alerts_log` dedupe w/ RLS, `learn_content.py`), `/api/v1/terminal/intelligence/*`, `IntelligencePanel.tsx` |
| 6 Backtest | done | `terminal/strategies/` (10 independent strategy definitions, 5-year cap, next-bar open fill no look-ahead, fees+slippage, 70/30 train/test, overfitting warnings, `backtest_jobs`/`backtest_results` w/ RLS), `/api/v1/terminal/backtest/*` (5/min limit), `BacktestPanelTerminal.tsx` |
| 7 Tools | done | `terminal/risk/calculator.py`, `terminal/scanner/engine.py` (on-demand bounded scanner, AND/OR logic, breadth/heatmap), `/api/v1/terminal/tools/*` (risk, scanner 10/min, breadth-heatmap, honest UNAVAILABLE calendar/FII-DII, replay hiding future bars), `ToolsPanelTerminal.tsx` |
| 8 Admin | done | Full `/admin/terminal` console (feature flags + SEBI warning, provider enable/disable + force failover test, strategy publish toggle, users/roles + last-admin guard, filtered audit log, safe JSON backup export) |
| 9 Release | done | Full security audit passed (0 frontend bundle secrets, 0 npm high vulns, RLS on all 6 new tables, CSP Binance WS, Origin CSRF check, banned-words test), `RELEASE_AND_API_KEYS_GUIDE.md` written |

### Terminal decision log (newest first)
- 2026-12-19 — Step 0 Foundation built — Reused existing JWT cookie + argon2 auth, SQLAlchemy models, slowapi limiter, and existing `/admin/llm` console (linked to new `/admin/terminal`). Fixed `APScheduler` via `ENABLE_SCHEDULER=false` default.
- 2026-12-19 — Platform-wide Global Markets + Crypto override — Updated `docs/prd.md`, `docs/terminal/CONFLICTS_AND_DECISIONS.md`, and `docs/terminal/terminal-rules.md` per owner request.

### Verified free-tier limits (checked 2026-12-19 from official docs)
- **Render free:** sleeps when idle; on-demand wake refresh enabled, `ENABLE_SCHEDULER=false`.
- **Supabase free:** Postgres via SQLAlchemy pooler URL; RLS enabled on `feature_flags` and `audit_logs` with no public policies.
- **Binance public API/WS (`wss://stream.binance.com:9443` or `:443`):** 5 incoming msg/s, 1,024 streams/conn, 300 conn attempts/5 min/IP, 24h max conn lifespan (auto-reconnect needed), ping every 20s / pong within 1 min. No key required for market data.
- **Bybit V5 public REST (`/v5/market/kline`):** 600 req/5s IP cap (`retCode: 10006` on limit, `403` ban risk if abused). No key required.
- **OKX V5 public REST (`/api/v5/market/candles`):** 20 req/2s per IP (error `50011` on limit). No key required.
- **CoinGecko:** Free Demo plan (with registered key): 100 calls/min, 10,000 calls/month. Keyless public endpoints are stricter (we cap at 20/min, 300/day conservatively).
- **yfinance (unofficial Yahoo Finance wrapper):** Apache-2.0 code license, **unofficial / fragile** (Yahoo ToS restricts data to personal/non-commercial research only). No key required.
- **Twelve Data Basic (free):** 8 credits/min, 800 req/day (resets midnight UTC). Non-commercial only. Lists NSE, though intraday/non-US feeds may be tier-restricted.
- **Alpha Vantage (free):** 5 req/min, **25 req/day** hard cap. BSE EOD works better than NSE; intraday India restricted on free tier.
- **Finnhub (free):** 60 req/min, 30 req/s, non-commercial. US/select global focus — **direct NSE/BSE quotes not supported on free tier** (returns 403/empty).
- **nse_unofficial:** Unofficial/fragile scraping endpoint, **OFF by default** in router.

### Known issues / limits
- Render free sleeps; APScheduler is disabled by default (`ENABLE_SCHEDULER=false`) so Live Market refreshes on demand when woken up.
- Indian free data is delayed and may break.
- Backtests can mislead; always show test period and buy-and-hold.

## Admin Dashboard (owner-only, added 2026-12-28)
- Strictly namespaced under `/api/v1/admin/*`, `backend/app/services/admin/`, `backend/app/models/admin_dashboard.py` (15 `adm_*` tables added to `RLS_TABLES`), `frontend/app/admin/dashboard/*`, `frontend/components/admin/*`, `docs/admin/*`, and `ADM_*` env vars.
- Indian market (NSE/BSE) only inside Admin Dashboard; public website/APIs remain untouched (Bullish / Neutral / Bearish only, automated regression test guards against BUY/SELL label leaks).
- Features built across all 12 tabs: Today, Pre-Market Briefing (with SHA-256 lock immutability + post-lock notes + **Intraday 15m live check** + **educational CE/PE Option Setup study** using official lot sizes without fake premiums), 52-Week Board, Track Record (no-look-ahead, conservative SL-before-target, vs Nifty 50, ≥30 sample honesty rule), News Intelligence (ET/Moneycontrol/BS/Mint/Google RSS + dedupe + regulatory warning exclusion), Pattern Lab (+ historical stats + instant alerts), Strategy Library (read-only reuse), Learn (EN/HI/Hinglish + LLM Explain), Paper Trading Window (reads terminal engine directly + journal/reviews/weekly summary), Watchlists & Alerts, System Health (manual job runner + data providers + LLM health), Controls (thresholds, 2FA banner toggle, audit log, CSV/JSON exports).
- Free cron supported via `POST /api/v1/admin/cron/{job}` protected with constant-time `X-ADM-CRON-KEY` header (GitHub Actions / cron-job.org) or local APScheduler (`ENABLE_SCHEDULER=true`).
- Docs: `docs/admin/CONFLICTS.md`, `PRD.md`, `ARCHITECTURE.md`, `RULES.md`, `CANDIDATE_RULES.md`, `EVALUATION_RULES.md`, `README.md`.
