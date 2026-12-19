# API KEYS GUIDE – rules for the agent (used in Step 9)

The owner has no API keys. Backend is on Render (free), frontend on Vercel, database Supabase. Variable names must match `docs/terminal/env.terminal.append` and `.env.example`. When the project is fully built, before the first full run, give the owner a clear step-by-step guide. Use simple words, English and Hindi, short steps, one provider at a time. Check each provider's current sign-up page and free plan limits first; do not rely on memory.

## Providers
Needs NO key: Binance public market data, yfinance (unofficial), CCXT public endpoints for Bybit/OKX.
Needs a free key (verify current terms and limits):
1. Finnhub
2. Twelve Data
3. Alpha Vantage
4. CoinGecko (demo key if required by current terms)

## For each provider the guide must contain
- Official sign-up link (confirm it is the real official site).
- Exact steps to create the account and copy the key.
- What the free plan gives and its limits today.
- The exact environment variable name to use (match `.env.example`).
- Where to paste it:
  - Local: `.env` file in the backend folder (never commit it).
  - Render: Dashboard, the service, Environment, add the variable, save, redeploy. (Render free restarts the service after saving; the first request may be slow.)
  - NEVER put keys in the frontend, in Vercel public variables (no NEXT_PUBLIC_ prefix), or in git.
- How to test that the key works (a simple command or the Data Health page).
- What to do if the key leaks: revoke and create a new one.

## Also give
- Order to follow, with a checklist the owner can tick.
- What still works without each key (so the owner knows the app runs even if one signup is skipped).
- A final check: open the Data Health page and confirm each provider shows "up".

## Not needed for Terminal
- The Anthropic (Claude) key used by the main Naradmuni.ai features is NOT needed by the Terminal. Terminal intelligence is rule-based. Mention this so the owner does not buy anything for it.
