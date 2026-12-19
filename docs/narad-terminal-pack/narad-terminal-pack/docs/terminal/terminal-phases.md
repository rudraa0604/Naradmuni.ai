# Terminal Phases (separate from phases.md; run after or alongside existing phases as the owner decides)

Each step: build, run, test, report, update memory.md, WAIT for owner approval.

| Step | What | Done when |
|---|---|---|
| 0 | Foundation: roles, feature flags, audit log, admin extension, security additions, nav tab, shell page | public blocked from admin APIs, flags work, tests pass |
| 1 | Data engine with auto-fallback + Data Health page | kill a provider: data continues from backup, label changes |
| 2 | Own chart (extend existing Chart), drawing tools, timeframes, live crypto | live crypto candles move, India history loads, labels correct |
| 3 | Indicators (~30) extend existing indicators.py | values match reference tests |
| 4 | Candlestick + chart patterns, levels, pivots | patterns with exact rules and invalidation |
| 5 | Narad Muni Intelligence: alerts, why-signal, learn mode | alerts on closed candles, public/admin split correct |
| 6 | Strategies + 5-year backtest + report card + comparison | no look-ahead, costs included, warnings shown |
| 7 | Risk calculator, scanner, watchlists, replay, calendar, breadth, heatmap, FII/DII | each page works on real data |
| 8 | Full admin panel | admin controls every flag/provider/role, audit log visible |
| 9 | Security review, performance, deploy, API key handover, tick 23 rules for Terminal pages | all checks pass, first full run done |

Later: options/OI, smart money concepts, formula builder, forex/US, commodities, ML.
