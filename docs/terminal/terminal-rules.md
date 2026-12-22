# Terminal Rules (addition to docs/rules.md)

docs/rules.md applies fully to the Terminal: all 23 website rules (privacy, terms, contrast, mobile, cookie banner, 404, meta tags, form validation, server-side validation, login rate limit, argon2, generic errors...), finance safety (section B), coding (C), voice/privacy (D), working rules (E).

## Extra rules for the Terminal
1. NO real orders, broker orders, or auto trading. Ever.
   - **OWNER OVERRIDE (2026-12-22):** Educational virtual-money paper trading is authorized **inside `/terminal` only** (zero real orders, zero broker order API calls). `IN LIVE` is restricted to `OWNER_EMAIL` (`PAPER_PUBLIC_LIVE_IN=false` by default). `IN REPLAY` is strictly ≥30 days old (server-enforced). `CRYPTO LIVE` uses Binance public data with a separate USDT wallet.
2. Zero budget: free and open-source only. If something needs money, stop and tell the owner.
3. Use only the existing wording rules: Bullish / Neutral / Bearish; never Buy/Sell/sure/guaranteed; no "take a call/put" phrasing. Use the exact disclaimer from rules.md B5.
4. Every data item shows source name and state: LIVE / DELAYED / HISTORICAL / UNAVAILABLE, plus `as_of`.
5. Never invent numbers. Missing data => "not available" or "insufficient data". Reuse "<60% inputs => not enough data" idea where a score exists.
6. Backtests: max 5 years, fees/slippage included, buy-and-hold comparison, train/test split, warning "Past performance does not predict future results".
7. Public users get only what admin enabled. Enforce in backend. Trade levels hidden from public unless `show_trade_levels_public` is ON.
8. Reuse existing code (market_data, indicators, patterns, backtest, security, Chart). Do not rebuild.
9. Never overwrite existing docs or files. Terminal docs stay in docs/terminal/. Update memory.md by APPENDING to its Terminal section.
10. Before depending on any free service, read its CURRENT official limits and terms; record in memory.md. No guessing.
11. Before adding a library, check license and maintenance. Prefer libraries already in the project.
12. After every change: run the app and tests, check browser console and server logs, fix errors, then report.
13. Terminal pages follow design.md tokens. ▲/▼ + sign with every up/down color. Tap targets ≥ 44px. Lighthouse targets from rules.md rule 4.
14. Rate limits for terminal endpoints: chart/candles 60/min, indicators 60/min, scanner 10/min, backtest 5/min, admin 30/min (per user/IP). Adjust if needed and log.
15. Admin actions always write audit_logs.
16. **OWNER OVERRIDE (2026-12-19):** Global markets (US/global equities, indices, commodities, forex) and crypto are allowed platform-wide across Search, Live Market, and Terminal.
17. If a conflict appears between existing docs and a Terminal prompt: existing docs win, continue safely, and tell the owner in the step report.
