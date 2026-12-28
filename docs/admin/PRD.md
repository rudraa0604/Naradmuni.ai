# Admin Dashboard — Product Requirements (`docs/admin/PRD.md`)

Owner-only, educational, paper-trading command center for the **Indian market (NSE/BSE)** inside Naradmuni.ai.

## Goals
1. Give the owner one calm, fast, dark-first command center at `/admin/dashboard` with 12 tabs:
   - **Daily**: Today, Pre-Market Briefing, 52-Week Board, Track Record
   - **Research**: News Intelligence, Pattern Lab, Strategy Library, Learn
   - **Trading**: Paper Trading (window into `/terminal` engine), Watchlists & Alerts
   - **Admin**: System Health, Controls & Settings
2. Integrate the owner's additional requirements strictly inside the admin namespace:
   - **Probability / Prediction Engine**: data-driven historical win-rate + trend + catalyst probability estimate (0–100%), never "guaranteed" or "sure shot".
   - **Intraday Real-Time Check (09:15–15:30 IST)**: live check on locked picks & core NSE indices/watchlist using multi-source fallback.
   - **Educational Options Setup Study (CE/PE)**: ATM/near-ATM strike, Call vs Put bias, entry zone, stop-loss, target, official Jan 2026 lot size, R:R, and honest `"Premium unavailable"` label when no broker option feed is connected.
   - **Instant Pattern / Setup Alerts**: whenever a confirmed candlestick/chart pattern triggers (EOD or intraday), create an alert in `adm_alerts` with Entry, SL, Target, and `"Why?"` chips.
3. Zero duplication of existing engines (paper orders, indicators, patterns, strategies, backtests, LLM router, data fallback).
4. Strict backend security: generic `404` for non-admin/logged-out/disabled flag; no public leakage of `BUY`/`SELL` signal labels.
5. 100% free services only. No paid API, no credit card.

## Non-Goals
- No real order placement, no broker order APIs, no SEBI advisory claims.
- No global/crypto markets inside the Admin Dashboard (public `/terminal` & `/paper` keep their existing global/crypto modes untouched).
- No scraping full news articles; headlines, snippets, timestamps, and source links only.
