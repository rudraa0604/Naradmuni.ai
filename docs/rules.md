# rules.md — Rules the AI builder MUST follow

These are hard rules. A phase is not "done" until every rule that applies to it is satisfied.

## A. Website launch checklist (owner's 23 rules)

| # | Rule | How we do it in this project |
|---|---|---|
| 1 | Privacy policy page | `/privacy`. Must cover: account data, watchlist, cookies, analytics, **voice data (voiceprint embedding only, consent, delete anytime)**, third parties (free-tier AI providers, data vendors), contact email. Linked in footer and signup. |
| 2 | Compress images | Use `next/image`, WebP/AVIF, no image over 200 KB, no raw PNG photos. Check with Lighthouse. |
| 3 | Terms & conditions page | `/terms`. Must say: educational tool, not SEBI-registered advice, no guarantees, use at own risk, data may be delayed/wrong, limit of liability. Checkbox on signup. |
| 4 | Check page load speed | Lighthouse Performance ≥ 90 on mobile. Lazy-load charts and voice code. Report scores in memory.md. |
| 5 | Secrets off the front end | Gemini/Groq/OpenRouter keys, DB URL, JWT secret live ONLY in backend `.env`. Only `NEXT_PUBLIC_*` non-secret values in frontend. Run a bundle grep for "sk-", "SECRET", "KEY" before release. |
| 6 | Fix color contrast | WCAG AA: text 4.5:1, large text 3:1. Palette in design.md already passes; re-check with a contrast tool. Never use color alone (green/red) to mean up/down — add ▲▼ and +/- signs. |
| 7 | Force HTTPS | Redirect HTTP→HTTPS, HSTS header (`max-age=31536000; includeSubDomains`), Secure cookies. |
| 8 | Mobile friendly | Mobile-first layout, tested at 360px width. Tables become cards on mobile. Tap targets ≥ 44px. |
| 9 | Cookie consent banner | Banner on first visit: Accept / Reject / Manage. Analytics and any non-essential cookie load ONLY after Accept. Remember choice. |
| 10 | Custom 404 page | `app/not-found.tsx` with search box and link home. Also a generic `error.tsx`. |
| 11 | Fix broken links | Run a link checker before release; zero broken internal links. Footer, legal pages, nav all verified. |
| 12 | Meta titles & descriptions | Unique `title` (≤ 60 chars) and `description` (≤ 160) per page via Next.js `metadata`. Stock pages use dynamic metadata. |
| 13 | Form validation | Client: zod + react-hook-form with clear messages (email format, password strength, required fields). |
| 14 | Social preview image | 1200×630 `opengraph-image.tsx` + Twitter card tags. |
| 15 | Favicon | `app/icon.png` + `apple-icon.png`. |
| 16 | Set up analytics | Google Analytics 4 or Cloudflare Web Analytics (free) loaded after cookie consent. ID in `NEXT_PUBLIC_ANALYTICS_ID`. |
| 17 | Sitemap + robots.txt | `app/sitemap.ts` and `app/robots.ts`. Disallow `/api`, `/login`, `/watchlist`. |
| 18 | One clear CTA | Landing page has ONE main button: **"Analyze a share"** → `/search`. Other buttons are secondary style. |
| 19 | Alt text on images | Every `<Image>` has meaningful `alt`. Decorative ones use `alt=""`. Charts have a text summary for screen readers. |
| 20 | Server-side validation | Every backend endpoint validates input with Pydantic (types, length, allowed characters, enum values). Never trust the frontend. Symbols match `^[A-Z0-9&\-\.]{1,20}$`. Audio uploads: size ≤ 5 MB, type check. |
| 21 | Limit the login rate | slowapi: login 5/min per IP, register 3/min per IP, plus lockout of 15 min after 5 failed logins per account. Other endpoints have sensible limits too (search 60/min, analysis 20/min, voice 10/min). |
| 22 | Encrypt the password | Hash with **argon2id** (argon2-cffi). Never store or log plain passwords. Minimum 10 chars. Note: passwords are hashed (one-way), which is the correct approach — not reversible encryption. |
| 23 | Use generic errors | Login failure always says "Invalid email or password". Server errors say "Something went wrong. Please try again." Never return stack traces, SQL, file paths, or library names. Log details server-side only, with a request ID. |

## B. Product rules (finance safety)

1. Never write "Buy", "Sell", "sure shot", "guaranteed", "will definitely". Use **Bullish / Neutral / Bearish** and "signal".
2. Every analysis shows: score, reasons for, risks, invalidation level, "as of" time, disclaimer.
3. If data is missing or stale, say so. Never invent numbers. The AI may only use numbers given to it.
4. Backtests: always include fees/slippage (default 0.1% per side), show buy-and-hold comparison,
   and a warning "Past performance does not predict future results". Use train/test split to reduce overfitting.
5. Disclaimer text (use exactly): "Educational signal, not investment advice. Naradmuni.ai is not a SEBI-registered advisor. Markets carry risk. Invest at your own risk."
6. No order placement, no broker login on the user's behalf in MVP.

## C. Coding rules

1. Language: TypeScript (strict) on frontend, Python 3.11 with type hints on backend.
2. Small files, clear names, one job per service. No giant functions.
3. All external data calls go through `services/market_data.py` etc. (swappable).
4. Config only via environment variables. Provide `.env.example`. Never commit `.env`.
5. Add tests for: indicators, scoring, symbol resolver, auth (rate limit + lockout), validation, backtest.
6. Handle errors everywhere; no unhandled promise or exception reaching the user.
7. Use `async` and caching; never block the server on slow calls.
8. Pin dependency versions. Run `pip-audit` and `npm audit` before release.
9. Log with request IDs. Never log passwords, tokens, API keys, or raw audio.
10. Comments only where the "why" is not obvious. README must let a beginner run the project.

## D. Voice & privacy rules

1. Ask permission before mic use. Show clear mic-on indicator. Stop listening when tab is hidden or closed.
2. Wake phrase detection runs in the browser; audio is sent to backend ONLY after the wake phrase and only for the command.
3. Store the voiceprint embedding only (not recordings). Delete raw audio right after processing.
4. Voice match is convenience, not security. Never use it to unlock sensitive actions.
5. Voice replies include the disclaimer once per session, and a short risk reminder on every verdict.

## E. Working rules for the AI builder

1. Read all docs in the order given in ANTIGRAVITY_PROMPT.md before writing code.
2. Work phase by phase from phases.md. Do not skip ahead.
3. After each phase: run tests, run the app, tick the checklist, update memory.md.
4. If something is unclear, choose the simplest safe option, write the decision in memory.md, and continue.
5. Stop and ask the owner ONLY for: API keys, domain name, analytics ID, or a legal decision.
6. Do not add libraries that are not needed. Prefer the stack in Architecture.md.
7. Do not copy code from the GitHub repos blindly. Check license, maintenance, and that it works for Indian markets first.
