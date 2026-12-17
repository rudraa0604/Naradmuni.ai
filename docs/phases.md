# phases.md — Step-by-step build plan

Follow in order. Each phase has Tasks and a "Done when" check.
After each phase: run tests, run the app, update memory.md.

---
## Phase 0 — Project setup
Tasks
1. Create folders per Architecture.md. Init git, `.gitignore` (include `.env`, `__pycache__`, `node_modules`, `.next`).
2. Backend: Python venv, FastAPI, uvicorn, pydantic-settings, SQLAlchemy, yfinance, pandas, numpy, ta, vectorbt,
   feedparser, anthropic, slowapi, argon2-cffi, python-jose (or pyjwt), apscheduler, cachetools, pytest, httpx.
3. Frontend: `create-next-app` (TypeScript, Tailwind, App Router). Add lightweight-charts, recharts, zod, react-hook-form.
4. Add `.env.example` (see file in pack). Load config in `core/config.py`.
5. `/health` endpoint, CORS for the frontend origin only, security headers middleware.
Done when: backend runs on :8000, frontend on :3000, frontend can call `/health`.

---
## Phase 1 — Market data layer
Tasks
1. `symbols.py`: load `data/nifty500.csv` (name, symbol, sector) + `aliases.json` (spoken names:
   "tata motors", "टाटा मोटर्स", "reliance", "tcs", "hdfc bank"...). Fuzzy search (rapidfuzz).
2. `market_data.py`: get_quote, get_history(period, interval), get_info — via yfinance (`.NS`).
   TTL cache. Retry + fallback. Always return `as_of`.
3. Endpoints: `/stocks/search`, `/stocks/{symbol}/overview`, `/stocks/{symbol}/history`.
4. Server-side validation of symbol, period, interval (enums).
Done when: searching "tata mot" returns Tata Motors; history returns clean OHLCV; bad input returns 422 generic error.

---
## Phase 2 — Technical analysis engine
Tasks
1. `indicators.py`: SMA/EMA 20/50/200, RSI(14), MACD, Bollinger(20,2), ATR, OBV, volume vs 20-day avg,
   52-week high/low position, support/resistance (swing highs/lows + clustering), trend state.
2. `patterns.py`: pure-pandas detection of Doji, Hammer, Inverted Hammer, Shooting Star,
   Bullish/Bearish Engulfing, Morning/Evening Star, Three White Soldiers/Black Crows. Return date + type + meaning.
3. Endpoint `/stocks/{symbol}/technicals` returning indicators (latest + series), patterns, levels, plain-words notes.
4. Unit tests against hand-checked values.
Done when: technicals endpoint returns all fields for 5 test stocks; tests pass.

---
## Phase 3 — Fundamentals and news
Tasks
1. `fundamentals.py`: P/E, P/B, ROE, ROCE (if available), debt/equity, margins, revenue & profit growth,
   dividend yield, promoter holding (if available). Mark missing fields as null, never guess.
   Add plain-words label good/okay/weak using simple thresholds (documented in code).
2. `news.py`: Google News RSS query "<company name> share NSE", last 90 days, dedupe, date, source.
3. `sentiment.py`: score each headline (Claude batch call, JSON out: sentiment -1..1, event_type).
   Fallback: simple keyword scorer if Claude is down.
4. News-vs-price: for each headline date, compute % move after 1, 5, 20 trading days.
5. Endpoints `/fundamentals`, `/news`.
Done when: both endpoints work for 5 stocks; missing data shows as "not available".

---
## Phase 4 — Backtesting
Tasks
1. `backtest.py` with vectorbt: strategies = SMA crossover (20/50), RSI mean reversion (30/70),
   MACD cross, Bollinger breakout. Fees 0.1% per side.
2. Output: total return, CAGR, win rate, number of trades, max drawdown, Sharpe, buy-and-hold comparison,
   equity curve points, and the last 10 trades. Train/test split (first 70% / last 30%) shown separately.
3. Also compute yearly returns and worst drawdown periods ("growth history").
4. Endpoint `/backtest?strategy=` (enum validated). Add warning text in response.
Done when: all 4 strategies run on 5 stocks in < 5 s each; results include test-period numbers.

---
## Phase 5 — Scoring and AI verdict
Tasks
1. `scoring.py`: implement formula from brain.md (technical 40, fundamental 30, news 20, backtest edge 10).
   If < 60% of inputs available -> return "Not enough data".
2. `ai_verdict.py`: send ONLY computed numbers to Claude with the verdict prompt from brain.md; require JSON
   output matching the contract in prd.md; validate with Pydantic; retry once; fallback to template text.
3. Endpoint `/stocks/{symbol}/analysis` (combined, parallel fetch, cached).
4. Guardrail test: output must never contain "buy now", "sell now", "guaranteed", "sure".
Done when: analysis returns valid verdict JSON in < 10 s; guardrail test passes.

---
## Phase 6 — Frontend: Search tab
Tasks
1. Layout, theme tokens from design.md, top bar, bottom bar (mobile), footer.
2. SearchBox with autocomplete (debounced).
3. Stock page: header, VerdictCard, candlestick Chart (indicator toggles, pattern + news markers),
   Technicals, Fundamentals, NewsTimeline, Growth, BacktestPanel. Skeleton loaders. Error states.
4. Disclaimer visible. Contrast and keyboard checks.
Done when: search "TCS" shows complete page on mobile and desktop; Lighthouse accessibility ≥ 95.

---
## Phase 7 — Live Market (backend + frontend)
Tasks
1. `scanner.py`: batch download Nifty 500 quotes (yfinance multi-ticker) or nsepython; compute change %,
   volume ratio, distance from 52w high/low, quick score. APScheduler every 60 s, only 9:15–15:30 IST Mon–Fri.
   Store snapshot; outside hours serve last snapshot with "Market closed".
2. Endpoints `/market/status`, `/gainers`, `/losers`, `/lows52`, `/highs52`, `/volume-spikes`, `/signals`, `/stream` (SSE).
3. Frontend `/live`: status strip, sub-tabs, table (desktop) / cards (mobile), slide-over detail, auto refresh via SSE
   with polling fallback.
4. Respect NSE holidays (small JSON list, editable).
Done when: during market hours lists update without reload; after hours it shows last snapshot clearly labelled.

---
## Phase 8 — Accounts and security hardening
Tasks
1. `auth.py`: register, login, logout, me. argon2id hashing, JWT in httpOnly+Secure+SameSite=Lax cookie.
2. slowapi limits: login 5/min/IP, register 3/min/IP; lockout 15 min after 5 failed logins.
3. Generic errors everywhere (see rules.md #23). Global exception handler + request IDs.
4. Watchlist CRUD (auth required). Delete-my-account endpoint.
5. Frontend login/register forms with zod validation; server errors shown generically.
6. Security headers (CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy `microphone=(self)`).
7. Tests: rate limit triggers, lockout works, weak password rejected, no stack trace in any error response.
Done when: all security tests pass; bundle contains no secrets (grep check).

---
## Phase 9 — Voice assistant
Tasks
1. Backend `voice_stt.py`: faster-whisper (small or base model, language auto, Hindi+English).
2. Backend `voice_speaker.py`: speechbrain ECAPA embeddings. `/voice/enroll` takes 5 clips -> average embedding,
   stores embedding only. Verify with cosine similarity; threshold configurable (start 0.60), log false rejects.
3. Backend `voice_intent.py`: Claude parses transcript -> JSON {intent, symbol_text, timeframe, language}.
   Intents: analyze_stock, market_gainers, market_losers, market_signals, open_watchlist, unknown.
   Resolve symbol with aliases + fuzzy match; if ambiguous return `clarify` options.
4. `/voice/command`: audio (≤ 5 MB) -> speaker check -> STT -> intent -> analysis -> {transcript, spoken_summary, data}.
5. Frontend VoiceOrb: Web Speech API listens for "hello narad" / "हेलो नारद" (also accept "hello naarad", "hello narada");
   on hit, speak "Yes sir", record command with MediaRecorder (stop on 1.5 s silence, max 15 s), send, show caption,
   open the result page, speak the summary with speechSynthesis (hi-IN or en-IN based on reply language).
6. Enrolment screen (5 sentences), delete voiceprint button, consent text.
7. Fallbacks: browsers without Web Speech -> push-to-talk button.
Done when: say "Hello Narad" -> "Yes sir" -> "Tata Motors lene layak hai kya, poori research batao" opens the
Tata Motors analysis and speaks a short summary; a different person's voice is rejected most of the time.

---
## Phase 10 — Launch checklist (rules.md section A)
Tasks
1. Landing page with ONE CTA. Privacy and Terms pages written (plain words, include voice data section).
2. Cookie banner + analytics only after consent. Favicon, OG image, meta titles/descriptions per page.
3. `sitemap.ts`, `robots.ts`. Custom `not-found.tsx` and `error.tsx`.
4. Compress images, alt text everywhere, run a broken-link check.
5. Lighthouse mobile: Performance ≥ 90, Accessibility ≥ 95, SEO ≥ 95. Fix issues.
6. Contrast check on every colour pair used.
7. Tick all 23 rules in memory.md with evidence (file/line or test name).
Done when: all 23 rules are ticked with evidence.

---
## Phase 11 — Test, deploy, handover
Tasks
1. Run full test suite, `pip-audit`, `npm audit`. Fix high issues.
2. Manual test on a real phone (mobile layout + voice).
3. Deploy: DB on Neon/Supabase, backend on Render/Railway, frontend on Vercel. Set env vars. Force HTTPS.
4. Set CORS to the real domain. Smoke test production.
5. Write README: how to run locally, env vars, how to add a new strategy, how to swap data source.
6. Final update of memory.md with known limits and next ideas.
Done when: live URL works end-to-end over HTTPS and README is complete.

---
## Later ideas (not in MVP)
Broker API for true real-time data, price alerts (email/Telegram), portfolio tracking, US stocks,
sector heatmap, earnings calendar, voice replies in a natural neural voice.
