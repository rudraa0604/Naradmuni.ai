# Terminal PRD – Narad Muni Terminal (addition to docs/prd.md)

Read docs/prd.md first. This file only adds the Terminal. On conflict, docs/prd.md, docs/rules.md and docs/design.md win (see CONFLICTS_AND_DECISIONS.md).

## 1. What
A new tab **Narad Muni Terminal** inside Naradmuni.ai: own chart, indicators, patterns, strategy backtests (max 5 years), risk calculator, scanner, and the side panel **Narad Muni Intelligence**.

## 2. Goals
- Own chart (open-source lightweight-charts, already in project). Real-time only where a free source truly allows it.
- Indian stocks + crypto together, page by page.
- Hybrid access: few features public, everything for admin. Admin controls it from the admin panel. Enforced in backend.
- Work never stops: data sources auto-fallback.
- Help the owner learn: explanations, learn mode, replay.

## 3. Hard limits
- Zero budget, free and open-source only.
- NO paper trading, virtual accounts, simulated orders, broker orders, auto trading.
- Backtest max 5 years. Never invent data. Never show delayed/historical as live.
- Language rules from docs/rules.md B1: never "Buy", "Sell", "sure shot", "guaranteed", "will definitely". Also no "take a call / take a put" style trade instructions. Use Bullish / Neutral / Bearish and "signal".
- Use the exact disclaimer from docs/rules.md B5 on every signal, alert and analysis screen.

## 4. Roles
- **admin** (owner): everything.
- **public** (any logged-in or anonymous visitor as admin allows): only features switched on by admin.

## 5. What public and admin see on a signal
| Item | Public | Admin |
|---|---|---|
| Label Bullish / Neutral / Bearish (▲ ▼ –) + status | yes | yes |
| Candle/pattern name and meaning | yes | yes |
| Support / resistance levels, invalidation level | yes (same as existing verdict card) | yes |
| Supporting indicator values, data source/state | yes | yes |
| Entry zone, stop-loss reference, target reference, risk/reward | only if flag `show_trade_levels_public` ON (default OFF) | yes |
Admin panel shows a warning next to that flag: public trade levels may count as investment advice under SEBI rules; talk to a SEBI-qualified professional first.

## 6. Features
Core: data engine with auto-fallback, data health page, own chart, drawing tools, live crypto.
Analysis: ~30 indicators, candlestick and chart patterns, levels, pivots.
Intelligence panel: candle alerts (notification only), why-signal, learn mode, status.
Research: 8-10 strategies, 5-year backtest, report card with overfitting warnings, comparison.
Tools: risk calculator, scanner, watchlists, chart replay, economic/earnings calendar, market breadth, sector heatmap, FII/DII (India).
Admin: feature toggles, providers, users, audit log, strategy publish.

## 7. Later (not now)
Options chain/OI, smart-money concepts, auto Elliott Wave, formula builder, forex/US, commodities, ML.

## 8. Success checks
- Kill a provider on purpose: data continues from backup, source label changes.
- Public user cannot reach admin data by calling APIs directly.
- Indicators match reference values.
- No secret in frontend bundle (existing rule 5).
