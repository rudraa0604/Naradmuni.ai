# Naradmuni.ai — Indian Equity, Options & Educational Market Research Platform

> **Clarity before capital.** An institutional-grade, **100% free**, bilingual (English & Hindi + multi-language) Indian stock market research workspace, intraday TradingView chart studio, options workbench, voice assistant, and interactive beginner textbook built for retail investors in India.

- **Developer:** Rudra Pratap Chaurasiya
- **Release Date:** 18 December 2026
- **License / Cost Model:** 100% Free-First Architecture (zero paid APIs or subscriptions required)

> **SEBI Educational Disclaimer:** *Investments and trading in securities markets (Equity, Futures & Options) are subject to market risks. Naradmuni.ai provides educational data, technical visualization, and research studies only — it is **not** a SEBI-registered investment advisor or broker. It never generates "Buy", "Sell", or guaranteed return recommendations. Every market decision is solely at the user's own judgment and risk.*

---

## 1. Executive Summary & Problem Statement (Synopsis Ready)

Retail participation in India's NSE and BSE markets has grown rapidly, yet new investors often struggle with two major problems:
1. **Fragmented & Overwhelming Tools:** Beginners juggle one app for candlesticks, another for company fundamentals, another for news, and rely on unverified social-media/Telegram "tips".
2. **Lack of Structured Financial Literacy:** Most analytics platforms show raw ratios (`P/E`, `ROE%`, `RSI`, `VWAP`, `Theta`) without explaining what they mean or giving objective risk boundaries (*Invalidation levels*).

**Naradmuni.ai solves this in a single calm workspace** by combining:
- Transparent, rule-verified equity & options analysis grounded strictly in real market numbers.
- Zero-jargon **Beginner Mode** and a full **8-chapter illustrated textbook (*Naradmuni Granth*)**.
- Clear **Bullish / Neutral / Bearish** directional framing paired with explicit downside risks and invalidation triggers.
- Bilingual **Hello Narad** voice control (English & Hindi) with local speaker-verification convenience lock.
- Complete **zero-paid-API** sustainability via smart free-tier routing and a deterministic local fallback engine.

---

## 2. System Architecture

```text
+-----------------------------------------------------------------------------------+
|                        FRONTEND — Next.js 16 (Turbopack) + React 19               |
|  Tailwind CSS v4 | Day & Night Theme | Multi-Language Translator | Lightweight    |
|  Charts v5 | Custom A4 PDF Print Engine | Web Speech API VoiceOrb | Dual-Ring UI  |
+-----------------------------------------+-----------------------------------------+
                                          | REST JSON + SSE Stream (/api/v1)
                                          v
+-----------------------------------------------------------------------------------+
|                          BACKEND — FastAPI (Python 3.14)                          |
|  Pydantic v2 Validation | SecurityHeadersMiddleware | SlowAPI Rate Limiter        |
|  APScheduler (60s NSE Snapshot) | Argon2id Auth + HttpOnly Cookie Sessions        |
+------------------+----------------------------+--------------------+--------------+
                   |                            |                    |
                   v                            v                    v
+-------------------------+    +-------------------------+  +-----------------------+
|   Market & News Feeds   |    |  Free-First LLM Router  |  |  Local Data & Voice   |
|  yfinance + nsepython   |    | OpenAI-Compat Routing + |  | SQLite / Neon DB      |
|  Black-Scholes Ladder   |    | Grounding & Guardrails  |  | Vectorbt Backtester   |
|  Google News RSS        |    | -> Local Rules Fallback |  | faster-whisper + MFCC |
+-------------------------+    +-------------------------+  +-----------------------+
```

---

## 3. Complete Feature Breakdown (A to Z)

### A. Glassmorphic Landing Experience (`/`)
- **Click-Anywhere Welcome Splash:** Opens cleanly with glowing circular emblem, concise plain-language summary, quick shortcut chips (`Share Search`, `Live Charts`, `Options Study`, `Live Market`), Gold Rush `EN | हिं` switch, Starlight Day/Night switch, and tap-anywhere-to-enter Home navigation.
- **Naradmuni Granth Spotlight Card:** Placed immediately after the hero section with the custom circular open-book artwork.
- **Scroll-Animated Tool Showcase (`#all-tools`):** Direct cards linking to every major workspace (`/search`, `/charts`, `/options`, `/live`, `/compare`, `/watchlist`).
- **Interactive Report Guide:** Tabbed walkthrough of *Report Modules*, *Compare Preview*, *Ask & Simple Mode*, *Live NSE Scanner*, and *Hello Narad Voice Preview*.
- **About & Developer Card:** Transparent explanation of the 3-step pipeline plus creator profile badge.
- **Angel One-Style Dark Market Risk Disclosure Footer:** Permanent dark SEBI risk notice across all pages (English & Hindi).

### B. Deep Share Research & A4 PDF Export (`/search`)
- **Smart Equity Autocomplete:** Searches across NSE Nifty 500 stocks and Hindi/English spoken aliases (`ETERNAL.NS`, `TMPV.NS`, `BANKINDIA.NS`, etc.).
- **Dual-Source Price Integrity:** Cross-checks `yfinance` against `nsepython` and displays live **Data Quality Badges** (`fresh`, `delayed`, `partial`, `stale`) plus an automatic warning when sources diverge by `> 1%`.
- **4-Pillar Naradmuni Score (`0–100`) & Clear View:** Combines Technicals, Fundamentals, News Sentiment, and Out-of-Sample Backtest performance into a **Bullish / Neutral / Bearish** bias alongside **Reasons For**, **Key Risks**, **Invalidation Price**, and *"Narad Muni's Clear View"*.
- **Simple vs Detailed Toggle + Ask Narad:** Explains ratios cleanly for first-time learners and answers follow-up questions strictly from the computed stock JSON (rate-limited to 10 questions/hour).
- **Interactive Technicals, Fundamentals, News & 5-Year Backtest:** Includes adjusted-price `vectorbt` simulation across 4 rule strategies compared honestly against Buy-and-Hold over train/test splits, plus annual return heatmaps.
- **Download A4 Sheet (PDF):** One-click clean A4 printable/PDF report (`StockAnalysisA4Sheet`) hiding site chrome and formatting overview, verdict, risks, ratios, backtest stats, headlines, and full SEBI risk disclaimer on crisp white paper.

### C. Pro Intraday & Swing Chart Studio (`/charts` + `StockChart`)
- **TradingView `lightweight-charts` v5:** High-FPS candlesticks and volume histogram.
- **All Timeframes:** Macro periods (`1D`, `1W`, `1M`, `6M`, `1Y`, `5Y`) plus true NSE-session-aligned **Intraday Intervals** (`1m`, `2m`, `3m`, `5m`, `7m`, `10m`, `14m`, `15m`, `30m`, `1h`) with **Live 15s auto-refresh** toggle.
- **Uncluttered Default Design:** Opens strictly with candlesticks + volume + a helpful note below `Table` (*"Tip: Tap any indicator below"*).
- **Tap-to-Add Indicators & Oscillators (Zero Flicker In-Place Updates):**
  - Overlays: `Supertrend (10,3)`, `VWAP`, `EMA (9/21)`, `SMA (50/200)`, `Bollinger Bands (20,2)`, `Levels (Support/Resistance)`, `Patterns` (spaced cleanly to prevent label overlap).
  - Oscillators: `Off`, `RSI (14)`, `MACD (12,26,9)` with automatic dynamic vertical sizing so sub-panes never clip.
- **Scroll Lock & Independent Chart Day/Night Switch:** `Lock Chart` prevents outer page scroll while zooming; `Auto Y / Free Y` enables vertical price dragging; `Starlight` mini toggle lets users view charts in dark mode even inside Day theme (and vice versa).
- **Double-Click Zoom-In:** Double-clicking any preview chart opens `/charts` with side-by-side **Naradmuni Mentor Feed** drawer.

### D. Options Workbench & Educational Mentor Feed (`/options`)
- **Instrument Coverage:** Indices (`NIFTY`, `BANKNIFTY`, `FINNIFTY`, `MIDCPNIFTY`, `SENSEX`, `INDIAVIX`) plus searchable NSE F&O stocks.
- **Pre-Market Outlook:** Tracks overnight global cues (`S&P 500`, `Nasdaq`, `Nikkei`, `Hang Seng`, `Brent Crude`, `USD/INR`), estimates Gap Up/Down bias, ATR/ADR projected range, and India VIX.
- **Option Chain & Theoretical Fallback:** Displays live NSE option strikes (ATM highlight, Call/Put OI, IV, LTP) with automatic Black-Scholes Greeks fallback (`Delta`, `PCR`, `Max Pain`, Resistance/Support OI walls).
- **Naradmuni Educational Mentor Feed (`NaradMentorFeed.tsx`):**
  - Scans visible candles live (zero extra AI cost) to log timestamped setups:
    - **Call-Side Bullish Zone (`CE Study`)**: Supertrend Up flips, EMA 9>21 crossovers, Hammer/Engulfing near VWAP.
    - **Put-Side Bearish Zone (`PE Study`)**: Supertrend Down flips, EMA 9<21, Shooting Star/Engulfing below VWAP.
    - **Sideways / Theta Decay Risk**: Compressed EMA/RSI chop warning buyers about time-value decay.
  - Shows **Spot Price**, **Study Zone**, **Invalidation Level**, **Historical Candle Outcome Scoreboard** (`Follow-Through` vs `Invalidated %`), filter tabs, and collapsible `CE / PE` Guide. *(No virtual paper trading simulator.)*
- **Download A4 Options PDF:** Complete A4 printable summary (`OptionsAnalysisA4Sheet`) with option strikes and SEBI disclaimer.

### E. Naradmuni Granth — Illustrated A4 Stock Market Book (`/granth`)
- Built for complete beginners with zero prior stock market knowledge:
  - Custom circular **Naradmuni Granth** crest and official corner Seal Emblem on every A4 chapter page.
  - **Searchable Table of Contents** & persistent reading progress tracker.
  - **Listen Chapter** (voice narration) + **Print A4 / PDF** export.
  - **Inspirational Wisdom Quote** (Warren Buffett, Benjamin Graham, Mark Zuckerberg, Peter Lynch, Charlie Munger, Swami Vivekananda) on every A4 page footer.
  - **8 Pure Stock-Market Chapters** (custom SVG chart & 12-candlestick atlas included):
    1. Basics of the Indian Stock Market (NSE, BSE, Nifty, Sensex, Market Cap, Demat, IPO)
    2. 7 Things to Check Before Studying Any Share (Business, Revenue, P/E, ROE, ROCE, Debt/Equity, Promoters)
    3. Types of Price Charts & Candlestick Anatomy (Line, OHLC Bar, Heikin-Ashi, Candlestick SVG breakdown)
    4. Complete Candlestick Patterns Atlas (12 illustrated SVGs: Hammer, Inverted Hammer, Shooting Star, Hanging Man, Doji, Marubozu, Bull/Bear Engulfing, Morning/Evening Star, Three White Soldiers, Three Black Crows)
    5. Main Technical Indicators Explained Clearly (Supertrend, VWAP, EMAs, SMAs, RSI, MACD, Bollinger, Support/Resistance)
    6. Options Trading Basics (CE, PE, ATM/ITM/OTM, Lot Size, Theta Decay, VIX, PCR)
    7. Intraday vs Swing Trading (Timeframes, Screen Time, Gap Risk & Capital Discipline)
    8. Market Risk Rules, Discipline & Investor Mindset

### F. Live Market Scanner (`/live`), Share Compare (`/compare`) & Watchlist (`/watchlist`)
- **Live Scanner (`/live`):** Real-time snapshot lists (*Gainers*, *Losers*, *Near 52W Low*, *Near 52W High*, *Volume Spikes*, *Signals Now*), SSE push updates with 60s fallback, daily **AI Morning Brief**, and interactive Stock Slide-Over drawer.
- **Compare Shares (`/compare`):** Side-by-side comparison of any two Indian equities across scores, valuation, profitability, leverage, and backtest return delta.
- **Saved Watchlist (`/watchlist`):** Auth-backed personal watchlists with free browser `Notification` alerts when tracked stocks trigger new candlestick patterns or cross key support/resistance zones.

### G. Bilingual Voice Assistant (`VoiceOrb`) & Accessibility
- **Hybrid Wake-to-Speech Pipeline:** Browser Web Speech wake detection (`"Hello Narad"` / `"हेलो नारद"`), calm **Male** wake acknowledgement followed by natural **Female** research narration, chunked `speechSynthesis`, local `faster-whisper` audio transcription fallback, and quick typed query box.
- **Personal Owner Voiceprint Lock:** Optional 5-clip acoustic MFCC speaker-embedding verification on `/login` (discards raw audio immediately).
- **UI Polish & Navigation:** Global **Back bar + Breadcrumbs** on every inner route, **Gold Rush** metallic `EN | हिं` + 11-language translator switch, **Starlight** sun/moon Day & Night switch, and **Dual-Ring + Center Emblem + Heartbeat + Progress Step** loader (`NaradLoader`).

---

## 4. Technology Stack

| Layer | Technologies & Libraries |
|---|---|
| **Frontend Framework** | Next.js `16.5.3` (App Router + Turbopack), React `19.3.1`, TypeScript `^5` |
| **Styling & UI** | Tailwind CSS `^4.3.3`, custom Day/Night CSS variables, Glassmorphic design, `lucide-react` |
| **Financial Charting** | `lightweight-charts@^5.4.0` (Candlesticks, PriceLines, SeriesMarkers, multi-pane RSI/MACD), `recharts` |
| **Forms & Validation** | `react-hook-form`, `@hookform/resolvers`, `zod` |
| **Backend API** | FastAPI (Python 3.14), Uvicorn, Pydantic v2, APScheduler, SlowAPI |
| **Database & ORM** | SQLAlchemy `2.0.48`, SQLite (local) / PostgreSQL (Neon free tier optional) |
| **Quantitative & Backtesting** | `pandas==2.3.3`, `numpy`, `vectorbt`, `ta`, Black-Scholes strike pricing model |
| **Market & News Data** | `yfinance`, `nsepython`, NSE live option-chain endpoints, Google News RSS (`feedparser`), local VADER + Hindi lexicon |
| **AI Routing & Guardrails** | Generic `OpenAICompatProvider`, task-based routing, RPM/daily counters, 3-fail circuit breaker, number grounding validator, banned-word compliance filter, deterministic `rules` fallback |
| **Security & Auth** | `argon2-cffi` password hashing, JWT inside `HttpOnly` cookies, CSP / Frame / Referrer / HSTS middleware |

---

## 5. Security, Privacy & Regulatory Safeguards

1. **Zero Buy/Sell Advisory Language:** Backend guardrails (`app/services/llm/guards.py`) and UI components strictly block directive terms (`"Buy"`, `"Sell"`, `"sure shot"`, `"guaranteed"`) and verify that every number in AI prose matches computed market JSON inputs.
2. **Privacy on Free AI Tiers:** Only public market figures and public news headlines are ever forwarded to external free-tier AI models. Emails, passwords, user IDs, watchlists, voice clips, and voiceprint embeddings never leave the server.
3. **Authentication & Brute-Force Defense:** Passwords use `argon2id` hashing; sessions are stored in `HttpOnly` cookies (`SameSite=Lax`); login/registration routes enforce IP rate limits (`5/min` and `3/min`) plus temporary 15-minute account lockouts after repeated failed attempts.
4. **Input & File Safety:** Strict regex symbol validation (`^[A-Z0-9&-.]{1,20}$`), Pydantic schemas on every endpoint, audio MIME allow-listing, and strict 5 MB upload size limit.
5. **Security Headers & Secret Isolation:** `SecurityHeadersMiddleware` attaches `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`, and production HTTPS/HSTS headers. Environment files (`backend/.env`, `frontend/.env.local`, `*.db`) are excluded via `.gitignore`.

---

## 6. Free Services & Data Sources Used

| Service | Purpose | Free Limit Reference | Documentation |
|---|---|---|---|
| **Local `rules` Engine** | Offline deterministic verdicts & voice intent | Unlimited (0 external calls) | `backend/app/services/ai_verdict.py` |
| **Google AI Studio (Gemini)** | Primary verdict & morning brief (optional) | Free tier (no card required; per-model RPM/RPD in AI Studio) | https://ai.google.dev/pricing |
| **Groq** | Fast voice intent, simple mode & Q&A (optional) | Free developer tier (rate-limited) | https://console.groq.com/docs/rate-limits |
| **Cerebras / OpenRouter (`:free`)** | Optional inference fallbacks | Free tiers (`:free` suffix enforced on OpenRouter) | https://inference-docs.cerebras.ai / https://openrouter.ai |
| **Cloudflare AI / NVIDIA NIM / HF** | Extra optional backups | Free community/developer tiers | https://developers.cloudflare.com/workers-ai/ |
| **Mistral (`MISTRAL_ALLOWED=false`)** | Opt-in public-data only backup | Free tier (disabled by default unless explicitly allowed) | https://docs.mistral.ai |
| **yfinance + nsepython** | Delayed prices, history & option chains | Free public endpoints | Yahoo Finance / NSE India |
| **Google News RSS + Local Lexicon** | Headlines & offline sentiment scoring | Unlimited local CPU | `backend/app/services/sentiment.py` |
| **faster-whisper + Web Speech API** | Speech-to-text, wake phrase & TTS | Unlimited local CPU / Browser | `backend/app/services/voice_stt.py` |
| **SQLite / Neon Free** | App database | Unlimited locally; Neon free tier for cloud | https://neon.tech/pricing |

> **Security Note:** Never paste real API keys, tokens, or credentials into code, docs, or version control. Always configure keys strictly inside your local ignored `backend/.env` or hosting dashboard secrets.

---

## 7. Application Routes Map

### Frontend Pages (`21` Routes)
- `/` — Landing hero, *Naradmuni Granth* spotlight, tool grid, interactive report showcase, developer card & disclaimer
- `/search` — Deep stock research report, technicals, fundamentals, 5Y backtest, Ask Narad & Download A4 PDF
- `/charts` — Pro interactive Candlestick workspace (`1m`–`5Y`), tap-to-add indicators, chart Day/Night toggle & Mentor Feed
- `/options` — Indices & NSE F&O workbench, pre-market cues, ATM strike ladder, Mentor Feed & Download A4 PDF
- `/granth` — *Naradmuni Granth Stock Market Book* (8 illustrated chapters, SVG candlestick atlas, quotes, voice & A4 PDF print)
- `/live` — Live NSE scanner tabs, morning brief & SSE stream
- `/compare` — Side-by-side comparison of two Indian stocks
- `/watchlist` — Saved stocks & free browser notification alerts
- `/login` & `/register` — Account login, registration, password update & personal Voiceprint enrollment
- `/admin/llm` — Owner-only free AI provider health & daily counter telemetry
- `/privacy` & `/terms` — Privacy disclosures & SEBI educational terms

### Backend API Groups (`/api/v1`)
- `/health`, `/health/llm` — Server readiness & non-secret AI provider telemetry
- `/auth/*` — Register, login, logout, session profile, password change
- `/stocks/*` — Symbol search, deep analysis, OHLCV + custom minute intraday history, `vectorbt` backtest, Ask Narad, Compare
- `/options/*` — Options universe, full pre-market + option chain + live setup analysis, intraday history
- `/market/*` — Market status, scanner lists, daily morning brief, manual refresh, SSE live stream
- `/voice/*` — Voice status, 5-sample enrollment, test verify, command understanding + TTS summary
- `/watchlist/*` — Saved symbols CRUD & level/pattern alerts
- `/ui/translate` — Lightweight cached batch translator for website languages

---

## 8. Project Directory Structure

```text
Naradmuni.Ai/
├── backend/
│   ├── app/
│   │   ├── api/routes/       # FastAPI routers (auth, stocks, options, market, voice, watchlist, ui, health)
│   │   ├── core/             # Config settings, Argon2id/JWT security, rate limiter, errors, logging
│   │   ├── models/           # SQLAlchemy tables (User, Watchlist, Voiceprint, LlmUsage)
│   │   ├── schemas/          # Pydantic v2 strict request/response models
│   │   └── services/         # Market data, indicators, options pricing, backtest, sentiment, voice, llm/
│   ├── scripts/              # Benchmark script for configured LLM providers
│   ├── tests/                # Pytest test suite covering offline rules, security & options
│   └── requirements.txt
├── frontend/
│   ├── app/
│   │   ├── (app)/            # Interactive app routes (search, charts, options, granth, live, compare, watchlist)
│   │   ├── (site)/           # Privacy & Terms pages
│   │   ├── admin/llm/        # Owner LLM telemetry view
│   │   ├── globals.css       # Light/Night tokens, Gold Rush/Starlight switches, NaradLoader & A4 print styles
│   │   └── layout.tsx        # Root ThemeProvider, LanguageProvider, WelcomeSplash, Navbar, VoiceOrb, Footer
│   ├── components/           # StockChart, NaradMentorFeed, StockReportA4Print, NaradLoader, Granth visuals, etc.
│   ├── lib/                  # API client, indicator engine, mentor feed rules, granth book chapters, voice helpers
│   └── public/               # Logos (logo-circle.png, logo-card.jpg, logo-granth.jpg, developer portrait)
├── docs/                     # Rules, architecture, security & engineering decision memory
├── scripts/dev.mjs           # Unified local launcher for Backend + Frontend
├── start.ps1                 # Windows PowerShell helper script
└── package.json              # Root convenience scripts (`npm run dev`)
```

---

## 9. How to Run Locally (100% Free Setup)

### Step 1: Configure Environment
Copy `.env.example` into `backend/.env` and `frontend/.env.local`. You can leave every external AI key empty — the app runs end-to-end offline using the local `rules` engine.

### Step 2: Start Backend + Frontend Together
From the project root (`Naradmuni.Ai/`):
```powershell
npm run dev
```
This launches the FastAPI backend on `http://localhost:8000` and the Next.js frontend on `http://localhost:3000`.

### Step 3: Run Verification Checks
```powershell
# Backend tests
cd backend
.\.venv\Scripts\python.exe -m pytest -q

# Frontend TypeScript, Lint & Production Build
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```

---

## 10. Deployment Guide (Vercel + Free Python Host)

1. **Frontend on Vercel:**
   - Import this GitHub repository into Vercel and set **Root Directory** to `frontend`.
   - Set environment variables in Vercel Project Settings: `NEXT_PUBLIC_API_URL` (pointing to your backend `/api/v1`) and `NEXT_PUBLIC_SITE_URL` (your Vercel domain).
2. **Backend on Render (or any Python host):**
   - Deploy `backend/` using Python + `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
   - Configure production secrets (`ENV=production`, strong `JWT_SECRET`, `ALLOWED_ORIGINS`, optional database URL, and optional free AI keys) strictly inside your host's private Environment panel.
