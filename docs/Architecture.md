# Architecture — Naradmuni.ai

## 1. Overview
```
 Browser (Next.js)  ──HTTPS──>  FastAPI backend  ──>  Data services
  - Search tab                   - Auth, rate limit     yfinance / nsepython
  - Live tab                     - Analysis engine      Google News RSS
  - Voice (mic, wake word)       - Scanner (scheduler)  Free LLM chain (Gemini/Groq/OpenRouter/Rules)
                                 - Voice pipeline       faster-whisper / speechbrain
                                      │
                                 Postgres (SQLite in dev) + in-memory/Redis cache
```
Rule: the browser NEVER talks to LLM providers, data vendors, or the database directly.
Only to our backend.

## 2. Stack
| Layer | Choice | Why |
|---|---|---|
| Frontend | Next.js 14+ (App Router), TypeScript, Tailwind CSS | SEO, fast, mic support, professional |
| Charts | TradingView lightweight-charts (candles) + Recharts (small charts) | Free, fast |
| Validation (client) | zod + react-hook-form | Form validation |
| Backend | Python 3.11+, FastAPI, Pydantic v2 | All finance libs are Python |
| DB | SQLAlchemy + Postgres (Neon/Supabase); SQLite for local dev | |
| Auth | Own JWT in httpOnly cookie, argon2 password hashing | |
| Rate limit | slowapi (+ Redis in prod if available) | |
| Scheduler | APScheduler (market-hours jobs) | |
| Cache | cachetools TTL (dev) / Redis (prod) | |
| AI | `OpenAICompatProvider` + Gemini REST (`services/llm/`): smart task routes across Gemini, Groq, Cerebras, OpenRouter (`:free`), Cloudflare, NVIDIA, Mistral (opt-in), HF, and `rules`, with DB counters, RPM limit, circuit breaker, number check, and optional crosscheck | |
| Voice | Web Speech API (wake phrase, in browser) + faster-whisper + speaker verification (backend) | |
| Hosting | Local laptop (default, 100% free) or Vercel Hobby + Render free + Neon free | HTTPS by default |
| Analytics | Google Analytics 4 or Cloudflare Web Analytics after cookie consent | |

## 3. Folder structure
```
naradmuni/
├─ docs/                      # these 7 md files + README
├─ frontend/
│  ├─ app/
│  │  ├─ (site)/page.tsx            # landing page (one CTA)
│  │  ├─ (site)/privacy/page.tsx
│  │  ├─ (site)/terms/page.tsx
│  │  ├─ (app)/search/page.tsx      # Tab 1
│  │  ├─ (app)/live/page.tsx        # Tab 2
│  │  ├─ (app)/watchlist/page.tsx
│  │  ├─ login/ register/
│  │  ├─ not-found.tsx              # custom 404
│  │  ├─ error.tsx                  # generic error page
│  │  ├─ sitemap.ts  robots.ts  opengraph-image.tsx  icon.png
│  │  └─ layout.tsx                 # meta, fonts, cookie banner, analytics
│  ├─ components/ (Chart, VerdictCard, NewsTimeline, FundamentalsCard,
│  │               BacktestPanel, MarketTable, VoiceOrb, CookieBanner, SearchBox)
│  ├─ lib/ (api.ts, schemas.ts, voice.ts, format.ts)
│  ├─ public/ (compressed images, webp/avif)
│  └─ next.config.js (security headers, HTTPS redirect, image config)
├─ backend/
│  ├─ app/
│  │  ├─ main.py                    # FastAPI app, middleware, CORS, headers
│  │  ├─ core/ (config.py, security.py, rate_limit.py, errors.py, logging.py)
│  │  ├─ api/routes/ (auth.py, stocks.py, market.py, voice.py, watchlist.py, health.py)
│  │  ├─ services/
│  │  │   market_data.py  indicators.py  patterns.py  fundamentals.py
│  │  │   news.py  sentiment.py  backtest.py  scoring.py  ai_verdict.py
│  │  │   scanner.py  symbols.py  voice_stt.py  voice_speaker.py  voice_intent.py
│  │  ├─ models/ (user.py, watchlist.py, voiceprint.py)
│  │  ├─ schemas/ (pydantic models)
│  │  └─ db.py
│  ├─ data/nifty500.csv  aliases.json   # symbol list + spoken-name aliases
│  ├─ tests/
│  └─ requirements.txt
├─ .env.example
└─ README.md
```

## 4. API (all under /api/v1)
| Method | Path | Purpose |
|---|---|---|
| POST | /auth/register, /auth/login, /auth/logout | Auth |
| GET | /auth/me | Current user |
| GET | /stocks/search?q= | Autocomplete |
| GET | /stocks/{symbol}/overview | Price + basics |
| GET | /stocks/{symbol}/history?period=&interval= | OHLCV |
| GET | /stocks/{symbol}/technicals | Indicators, patterns, levels |
| GET | /stocks/{symbol}/fundamentals | Ratios + plain-words notes |
| GET | /stocks/{symbol}/news | Headlines, sentiment, price reaction |
| GET | /stocks/{symbol}/backtest?strategy= | Backtest result |
| GET | /stocks/compare?a=&b= | Compare two shares side by side |
| POST | /stocks/{symbol}/ask | Follow-up Q&A grounded in computed JSON (10/hr) |
| GET | /stocks/{symbol}/analysis | Everything + verdict (supports `simple=` & `lang=`) |
| GET | /market/status, /market/brief | Open/closed status & daily morning brief |
| GET | /market/gainers, /losers, /lows52, /highs52, /volume-spikes, /signals | Scanner lists |
| GET | /market/stream (SSE) | Live updates |
| POST | /voice/enroll | Save owner voiceprint (5 samples) |
| POST | /voice/command | Audio -> text -> intent -> answer |
| DELETE | /voice/profile | Delete voiceprint |
| GET/POST/DELETE | /watchlist, /watchlist/alerts | Saved shares & browser alert triggers |
| GET | /health, /health/llm, /admin/llm | Uptime, LLM health, and owner-only router stats |

## 5. Data model (minimum)
- users(id, email unique, password_hash, created_at, failed_logins, locked_until)
- watchlist(id, user_id, symbol, added_at)
- voiceprints(id, user_id, embedding (bytes), created_at)  # embedding only, never raw audio
- analysis_cache(symbol, payload_json, as_of, ttl)
- scanner_snapshots(ts, list_name, payload_json)

## 6. Key flows
**Search:** symbol resolve -> parallel fetch (history, fundamentals, news) -> indicators/patterns
-> backtest -> scoring -> 1 free LLM call (or rules template) writes explanation from the numbers -> JSON -> UI.
Cache 5 min during market hours, 6 h after close.

**Live scanner:** APScheduler every 60 s (9:15–15:30 IST, Mon–Fri, skip NSE holidays; on-demand wake refresh on free hosts) ->
fetch Nifty 500 quotes in batch -> compute change %, volume ratio, 52w distance, quick score ->
store snapshot -> SSE pushes to clients. Outside hours: show last snapshot + "market closed".

**Voice:** browser listens for "Hello Narad" (Web Speech API, hi-IN + en-IN) ->
plays "Yes sir" -> records the command (max 15 s) -> POST /voice/command ->
backend: speaker check -> STT (faster-whisper) -> rule-based intent parser (free LLM fallback only if unknown) ->
resolve symbol (aliases + fuzzy match; ask back if unclear) -> run analysis ->
return {transcript, symbol, spoken_summary, analysis} -> UI shows screen + speaks summary
with speechSynthesis (hi-IN / en-IN).

## 7. Security architecture (maps to rules.md)
- Secrets only in backend env vars. Frontend gets only NEXT_PUBLIC_* non-secret values.
- HTTPS forced (redirect + HSTS). Secure, httpOnly, SameSite cookies.
- Server-side validation on every endpoint (Pydantic), client validation only for UX.
- Login rate limit + temporary lockout. argon2 hashing.
- Generic error messages to users; details only in server logs.
- CORS limited to our frontend domain. Security headers: CSP, X-Content-Type-Options,
  X-Frame-Options, Referrer-Policy, Permissions-Policy (mic only for self).
- Voice: store embedding only, with consent; user can delete anytime.

## 8. Failure handling
- Any data source down -> try fallback -> else show "data unavailable" for that card only.
- Never show a score if less than 60% of inputs are available; say "not enough data".
- Free LLM providers down or rate limited -> automatically fall back through chain to `rules` template text.
- Every card shows its own "as of" time.

## 9. Performance
- Parallel fetch with asyncio/threads, TTL cache, gzip, paginated lists.
- Charts load last 1Y by default, longer ranges on demand.
- Next.js: dynamic import for charts and voice, next/image, font subsetting.
