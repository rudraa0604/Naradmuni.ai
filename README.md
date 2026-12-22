# Naradmuni.ai — Indian, Global & Crypto Equity Research + Pro Trading Terminal

> **Clarity before capital.** A **100% free-first**, bilingual (**English, Hindi & 11-language translator**) market research platform, **TradingView-style multi-market Terminal** (India, Global, Crypto), intraday chart studio, options workbench, AI voice assistant, and illustrated 8-chapter stock market textbook built for retail learners.

- **Developer:** Rudra Pratap Chaurasiya
- **Repository:** https://github.com/rudraa0604/Naradmuni.ai
- **Cost Model:** 100% Free-First Architecture (zero paid APIs, brokers, or subscriptions required)

> [!IMPORTANT]
> **SEBI Educational Disclaimer:** *Investments and trading in securities markets (Equity, Futures, Options, Commodities, Forex & Crypto) carry risk. Naradmuni.ai provides educational data, technical visualization, historical backtests, and rule-based research studies only — it is **not** a SEBI-registered investment advisor or broker. It never places real orders. It offers virtual-money paper trading for education only, and never emits "Buy", "Sell", "sure shot", or guaranteed-return recommendations. Every financial decision is solely at the user's own judgment and risk.*

---

## 1. What Makes Naradmuni.ai Different

Retail traders and beginners usually jump between separate apps for charts, fundamentals, news, option chains, scanners, and learning. **Naradmuni.ai unites everything in one calm, transparent workspace:**

1. **Main Research Platform (India NSE/BSE):** Deep share analysis (`/search`), pro intraday charts (`/charts`), options workbench (`/options`), live scanner (`/live`), side-by-side share comparison (`/compare`), saved watchlist with browser alerts (`/watchlist` & `/saved`), and the illustrated 8-chapter book (*Naradmuni Granth*, `/granth`).
2. **Narad Muni Terminal (`/terminal`):** A fullscreen `100dvh` TradingView-style multi-market terminal supporting **Indian Equities & Indices (`IN`)**, **Global Shares, Indices, Gold/Silver/Oil & Forex (`GLOBAL`)**, and **Live Crypto (`CRYPTO`)** with a **9-provider automatic failover router**, **18 editable drawing tools**, **32 technical indicators**, **20+ candlestick & chart patterns**, **deterministic `नारद मुनी Intelligence`**, **10 chart-overlay & 5-year backtest strategies**, **risk calculator**, **on-demand scanner**, and a full **owner Admin Console (`/admin/terminal`)**.
3. **Bilingual Voice Assistant (`Hello Narad` / `हेलो नारद`):** Draggable circular VoiceOrb with English/Hindi wake phrases, chunked TTS narration, `faster-whisper` fallback transcription, and an optional local speaker-embedding convenience lock.
4. **Zero-Paid-API Resilience:** Runs end-to-end on free public feeds and deterministic rule-based engines — external free LLM and market API keys are completely optional enhancements.

---

## 2. System Architecture

```text
+-------------------------------------------------------------------------------------+
|                    FRONTEND — Next.js 16 (App Router + Turbopack)                   |
|  React 19 | TypeScript | Tailwind CSS v4 | Day/Night Theme | 11-Lang Translator     |
|  lightweight-charts v5 (Candles, Overlays, SeriesMarkers) | A4 PDF Print Engine     |
|  Binance Live WebSocket (Crypto) | Web Speech VoiceOrb | Responsive Laptop & Mobile |
+------------------------------------------+------------------------------------------+
                                           | REST JSON + SSE (/api/v1)
                                           v
+-------------------------------------------------------------------------------------+
|                         BACKEND — FastAPI (Python 3.14)                             |
|  Pydantic v2 | Argon2id + HttpOnly JWT | SlowAPI Rate Limiter | CSRF Origin Guards  |
|  SecurityHeadersMiddleware | Wake-Refresh Scanner (Render Free-Tier Safe)           |
+--------------------+----------------------------+--------------------+--------------+
                     |                            |                    |
                     v                            v                    v
+-------------------------+  +-------------------------+  +---------------------------+
| 9-Provider Data Router  |  |  Free-First LLM Router  |  |   Engines & Persistence   |
| • yfinance / nsepython  |  | Gemini, Groq, Cerebras, |  | SQLite / Neon Postgres    |
| • Binance/Bybit/OKX     |  | OpenRouter, Cloudflare, |  | Pure-NumPy Backtester     |
| • CoinGecko, Finnhub,   |  | NVIDIA, Mistral(opt-in) |  | 32 Indicators + Patterns  |
|   TwelveData, AlphaVant.|  | -> Local Rules Fallback |  | faster-whisper + MFCC     |
| Auto-Failover & Circuit |  | Grounding & Guardrails  |  | Feature Flags & Audit Log |
+-------------------------+  +-------------------------+  +---------------------------+
```

---

## 3. Complete Route Map

### Frontend Pages (`25` Static/App Routes)

| Route | Purpose |
|---|---|
| `/` | Landing hero, *Naradmuni Granth* spotlight, tool grid, interactive walkthrough, developer card & SEBI disclosure |
| `/search` | Deep Indian stock report (4-pillar score, fundamentals, technicals, news, 5Y backtest, Ask Narad, **A4 PDF export**) |
| `/charts` | Pro `lightweight-charts` studio (`1m`–`5Y`), tap-to-add indicators, Day/Night toggle & Mentor Feed |
| `/options` | Indices (`NIFTY`, `BANKNIFTY`, `FINNIFTY`, `MIDCPNIFTY`, `SENSEX`, `INDIAVIX`) & NSE F&O workbench, pre-market cues, ATM strike ladder (live NSE or Black-Scholes model), Mentor Feed & **A4 PDF** |
| `/live` | Live NSE scanner (*Gainers*, *Losers*, *52W Low*, *52W High*, *Volume Spikes*, *Signals Now*), SSE push + wake-refresh, AI Morning Brief |
| `/compare` | Side-by-side comparison of any two Indian shares (scores, ratios, valuation, backtest delta) |
| `/watchlist` (`/saved` redirects here) | Auth-backed saved watchlist + browser `Notification` alerts for S/R proximity & new candlestick patterns |
| `/ipo` | **IPO Tracker (India):** Open, Upcoming, Closed & Listed tabs, `NEW` badge & alert, RHP links, broker apply links (`Zerodha`/`Groww`/`Upstox`/`Angel One`), official registrar allotment links (zero PAN stored, no GMP/ratings) |
| `/granth` | *Naradmuni Granth* — 8 illustrated beginner chapters, 12-pattern SVG atlas, search, progress tracker, audio narration & **A4 PDF print** |
| `/terminal` | **Narad Muni Terminal** — Fullscreen laptop & mobile trading research terminal (`IN`, `GLOBAL`, `CRYPTO`) |
| `/terminal/data-health` | Public/transparent data provider status, rate budgets, circuit cooldowns & failover log |
| `/login` & `/register` | Argon2id authentication, password change, account deletion & optional Voiceprint enrollment |
| `/admin/terminal` | Owner-only console: feature flags, provider priorities, force failover test, strategy publishing, user roles, audit log & safe JSON export |
| `/admin/llm` | Owner-only free LLM router health & usage counters (zero keys exposed) |
| `/privacy` & `/terms` | Privacy disclosures & SEBI educational terms |

### Backend API Groups (`/api/v1`)

| Prefix | Responsibilities |
|---|---|
| `/health`, `/health/llm`, `/admin/llm` | Readiness check & non-secret LLM usage telemetry |
| `/auth/*` | Register, login, logout, session check (`/me`), change password, delete account |
| `/stocks/*` | Search, overview, history (`1m`–`5Y`), technicals, fundamentals, news, backtest, compare, full analysis, Ask Narad |
| `/options/*` | Options universe, pre-market + option chain + live setup analysis, intraday history |
| `/market/*` | Market status, global macro cues, morning brief, 6 scanner lists, manual refresh, SSE `/stream` |
| `/watchlist/*` | Saved watchlist CRUD & S/R + pattern alert checks |
| `/voice/*` | Status, 3–5 sample enrollment, verify-test, profile delete, command understanding + spoken summary |
| `/ui/translate` | Cached batch translator for website languages |
| `/terminal/*` | Flags, health, shell, admin flags/users/strategies/providers/audit/export |
| `/terminal/data/*` | Instrument catalog, symbol search, multi-provider candles & quotes, provider status, drawings CRUD (`GET/POST/PUT/DELETE`) |
| `/terminal/indicators/*` | Catalog & computation for 32 technical indicators |
| `/terminal/patterns/*` | Candlestick & chart pattern detection, structure (BOS) & S/R levels |
| `/terminal/intelligence/*` | Deterministic rule-based `नारद मुनी Intelligence`, closed-candle `alerts_log`, Learn Mode guide |
| `/terminal/backtest/*` | 10 strategies list, 5-year no-look-ahead backtest, multi-strategy compare, live chart **overlay & auto alerts** |
| `/terminal/tools/*` | Risk/position calculator, on-demand multi-market scanner, breadth/heatmap, replay slice, calendar & FII/DII status |
| `/terminal/paper/*` | Virtual-money paper trading inside `/terminal` (wallets, reset w/ archive, quotes, 30d+ replay candles, orders, OCO, positions, trades, analytics, journal, owner-only option chain) |
| `/ipo/*` | Public IPO tracker (`GET /ipo`) & Admin CRUD/refresh (`/ipo/admin*`) |

---

## 4. Narad Muni Terminal (`/terminal`) Deep Dive

- **Fullscreen Responsive Shell:** Adapts cleanly from `390px` phones (2-row compact header, horizontally scrollable drawing toolbar, slide-over drawers with tap-to-close backdrops, pinned bottom drawer chevron) to `1024px–1280px+` laptops (single-row header, resizable right sidebar `240px–560px`, resizable bottom drawer `140px–70vh`).
- **Markets & Options Explorer (`Globe` button):** Categorized slide-out drawer covering Indian Options & Indices (with link to `/options`), Nifty 500 equities, Global Indices, Global Shares, Gold/Silver/Oil Commodities, Forex, and Crypto.
- **18 Editable Drawing Tools:** Trendline, Ray, Parallel Channel, Horizontal Line, Vertical Line, Arrow, Fib Retracement, Fib Extension, Rectangle, Circle, Ellipse, Triangle, Brush, Text Note, Callout, Price Range, Bullish/Bearish Zone Box — select, move, resize, color, width, style, duplicate, undo, hide-all, and cloud save for signed-in users.
- **Live Crypto + Honest Data States:** Real-time Binance WebSocket tick streaming for crypto (`LIVE`), paired with clear `DELAYED`, `HISTORICAL`, and `UNAVAILABLE` badges for Indian & Global feeds.
- **Volume Legend & Chart Controls:** Hide/Remove/`+ Vol` chip, `Auto Y` vs true 1:1 `Free Y` vertical drag panning, `Log` scale, dark/light chart theme, accessible OHLCV table view, compare `%` overlay, and fullscreen mode.
- **32 Indicators & Live Pattern Labels:** Overlay & separate oscillator panes plus toggleable **`Patterns`** markers directly on candlesticks (`▲ Hammer`, `▼ Shooting Star`, `– Doji`, etc.).
- **Multi-Strategy Live Overlays (`Strategies` button):** Apply **1 to 6 strategies simultaneously** right on the chart (separate from the `Backtest` tab). Admin sees all **10 strategies** (including `vwap_reversion` & `orb_intraday`); public users see admin-approved strategies only.
  - **Strict Anti-Repainting:** Confirmed markers evaluate only on **closed candles** (`candles[:-1]`); triggers on the forming final candle are tagged **`(dev)`** in amber.
  - **SEBI-Safe Markers:** Uses **`▲ Bullish`** (green), **`▼ Bearish`** (red), and **`– Neutral`** (grey) — never directive `Buy`/`Sell` labels.
  - **Auto Alerts:** Confirmed closed-candle strategy signals automatically log (deduplicated) into `नारद मुनी Intelligence → Alerts`.
- **Bottom Resizable Drawer:** `Scanner` (on-demand), `Backtest` (up to 5Y, fees/slippage, 70/30 IS/OOS validation), `Risk` (position sizing & R:R), `Watchlist`, and `Data Health`.

---

## 5. Multi-Provider Data Router & Render Free-Tier Reliability

| Market | Priority Order | Notes |
|---|---|---|
| **IN** | `existing_market_data` (yfinance/NSE) → `twelvedata` → `alphavantage` → `nse_unofficial` | `twelvedata` free tier covers global well (returns `404` on NSE); `nse_unofficial` disabled by default (`403 Forbidden`) |
| **GLOBAL** | `existing_market_data` → `finnhub` → `twelvedata` → `alphavantage` | Covers US stocks, global indices, commodities (`GC=F`, `SI=F`, `BZ=F`), forex (`EURUSD=X`) |
| **CRYPTO** | `binance` → `bybit` → `okx` → `coingecko` | Live Binance WebSocket + automatic REST failover |

- **Secret Redaction:** `redact_secrets()` strips API keys/tokens from error strings and logs.
- **Circuit Breakers & Rate Budgets:** Automatic cooldowns + last-good cache prevent hammering failing providers.
- **Render Free-Tier Sleep Fix:** `ENABLE_SCHEDULER=false` by default; `scanner.trigger_wake_refresh_if_stale()` refreshes snapshots on demand after host wake-up instead of relying on an APScheduler loop that sleeps.

---

## 6. Security, Privacy & Known Limitations

- **Authentication & RBAC:** Argon2id password hashing, JWT in `HttpOnly` cookies (`SameSite=None; Secure` in production, `SameSite=Lax` in dev), brute-force lockout (5 fails → 15 min), and strict `role == "admin"` checks (`admin/llm` checks role or `OWNER_EMAIL`).
- **CSRF Defense:** `verify_admin_origin` enforces `Origin` on admin writes; `verify_cookie_origin` enforces `Origin` on cookie-authenticated write routes (`auth`, `watchlist`, `voice`, `drawings`) when `ENV=production`.
- **Rate Limiting & Headers:** SlowAPI rate limits on auth, search, analysis, backtest, voice, and admin routes; `SecurityHeadersMiddleware` sets CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and production HSTS.
- **SEBI-Safe AI Guardrails:** Blocks banned directive phrasing (`buy`, `sell`, `sure shot`, `guaranteed`, etc.), verifies number grounding, and always attaches the educational disclaimer.
- **Honest Caveats / Known Limitations:**
  - **Voiceprint lock is a convenience lock, not high-security biometrics:** When SpeechBrain ECAPA is unavailable, fallback uses 64-dim MFCC cosine similarity (`VOICE_MATCH_THRESHOLD=0.60`), which can have higher false-accept rates than neural speaker verification.
  - **BSE autocomplete:** `nifty500.csv` powers NSE autocomplete; direct BSE tickers (e.g., `TCS.BO`) work for price/analysis via `yfinance` but are not indexed in search suggestions.
  - **Option Chain off-hours / NSE blocks:** Falls back cleanly to a labeled 7-DTE Black-Scholes theoretical model (`pcr=None`); multi-expiry selector is not yet implemented.
  - **Calendar & FII/DII endpoints:** Return honest `UNAVAILABLE` states until reliable official/configured feeds are wired.
  - **Admin strategy publish & provider priority overrides:** Currently updated in memory on `/admin/terminal` (resets on server restart unless persisted to DB).
  - **Production `JWT_SECRET`:** Always set a strong random `JWT_SECRET` (≥32 chars) in production hosting env vars; never leave the dev default.

---

## 7. Naradmuni Granth (8 Illustrated Chapters)

1. Basics of the Indian Stock Market (NSE, BSE, Nifty, Sensex, Market Cap, Demat, IPO)
2. 7 Things to Check Before Studying Any Share (Business, Revenue, P/E, ROE, ROCE, D/E, Promoters)
3. Types of Price Charts & Candlestick Anatomy (Line, OHLC, Heikin-Ashi, Candlestick SVG)
4. Complete Candlestick Patterns Atlas (12 custom SVG illustrations)
5. Main Technical Indicators Explained Clearly (Supertrend, VWAP, EMA, SMA, RSI, MACD, BB, S/R)
6. Options Trading Basics (CE, PE, ATM/ITM/OTM, Lot Size, Theta Decay, VIX, PCR)
7. Intraday vs Swing Trading (Timeframes, Screen Time, Gap Risk & Discipline)
8. Market Risk Rules, Discipline & Investor Mindset

Includes search, `localStorage` reading progress, **Listen Chapter** (TTS), inspirational investor quotes, and **A4 PDF printing**.

---

## 8. Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js `16.5.3` (App Router + Turbopack), React `19.3.1`, TypeScript `^5`, Tailwind CSS `^4.3.3`, `lucide-react`, `lightweight-charts@^5.4.0`, `recharts`, `zod` |
| **Backend** | FastAPI (Python 3.14), Uvicorn, Pydantic v2, SlowAPI, APScheduler (optional), SQLAlchemy `2.0.48`, `cachetools` |
| **Quant & Data** | `pandas==2.3.3`, `numpy`, `ta`, pure-NumPy long-only & next-open backtesters (no heavy numba/vectorbt RAM spike), Black-Scholes options pricing, `yfinance`, `nsepython`, `httpx`, `feedparser`, `rapidfuzz` |
| **Voice & Security** | Web Speech API, `faster-whisper`, spectral MFCC / optional SpeechBrain ECAPA, `argon2-cffi`, PyJWT |
| **Database** | SQLite (local dev) / PostgreSQL (Supabase or Neon free tier with RLS enabled on terminal tables) |

---

## 9. Local Setup & Verification

### 1. Environment Variables
Copy `.env.example` to `backend/.env` and configure:
- **Required for production:** `ENV=production`, strong `JWT_SECRET`, `ALLOWED_ORIGINS`, `DATABASE_URL`, `OWNER_EMAIL`.
- **Optional Terminal data keys:** `FINNHUB_API_KEY`, `TWELVEDATA_API_KEY`, `ALPHAVANTAGE_API_KEY`, `COINGECKO_API_KEY`.
- **Paper Trading (optional broker data for owner `IN_LIVE` only — never places real orders):** `PAPER_PUBLIC_LIVE_IN=false`, `PAPER_STALE_MAX_SECONDS=60`, `PAPER_DEFAULT_INR=1000000`, `PAPER_DEFAULT_USDT=10000`, `PAPER_SLIPPAGE_PCT`, `PAPER_BROKERAGE_FLAT`, `PAPER_STT_SELL_PCT`, `PAPER_EXCHANGE_PCT`, `PAPER_GST_PCT`, `PAPER_STAMP_BUY_PCT`, `PAPER_SEBI_PCT`, `UPSTOX_API_KEY`, `UPSTOX_ACCESS_TOKEN`, `ANGELONE_API_KEY`, `ANGELONE_CLIENT_ID`, `ANGELONE_PIN`, `ANGELONE_TOTP_SECRET`, `FYERS_APP_ID`, `FYERS_ACCESS_TOKEN`.
- **Optional free LLM keys:** `GEMINI_API_KEY`, `GROQ_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY`, `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN`, `NVIDIA_API_KEY`, `HF_API_KEY` (`MISTRAL_ALLOWED=false` by default).
- **Frontend (`frontend/.env.local`):** `NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1` and `NEXT_PUBLIC_SITE_URL=http://localhost:3000`.

### 2. Start Locally
```powershell
npm run dev
```
- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000` (Swagger docs at `/api/docs` in dev)

### 3. Promote an Owner/Admin Account
```powershell
cd backend
.\.venv\Scripts\python.exe -m app.scripts.make_admin your-email@example.com
```

### 4. Run Tests & Builds
```powershell
# Backend test suite
cd backend
.\.venv\Scripts\pytest.exe -q

# Frontend lint, TypeScript & production build
cd frontend
npm run lint
npx tsc --noEmit
npm run build
```

---

## 10. Deployment Guide (Vercel + Render Free Tier)

1. **Frontend (Vercel):** Set **Root Directory** to `frontend`; configure `NEXT_PUBLIC_API_URL` (Render backend `/api/v1`) and `NEXT_PUBLIC_SITE_URL` (Vercel domain).
2. **Backend (Render):** Deploy `backend/` with `uvicorn app.main:app --host 0.0.0.0 --port $PORT`; set `ENV=production`, `ENABLE_SCHEDULER=false`, strong `JWT_SECRET`, `ALLOWED_ORIGINS`, `ADMIN_ALLOWED_ORIGINS`, `DATABASE_URL` (Supabase/Neon Postgres), `OWNER_EMAIL`, and optional data/LLM keys in Render's Environment panel.
3. **Never commit** `.env`, `.env.local`, `*.db`, or real API keys to git.
