# STEP 6 – Strategies and 5-year backtesting

Context: read docs/terminal/* and obey existing docs/*. Existing docs and code win on conflict. Reuse and extend existing services; do not rebuild or overwrite them.

Goal: honest historical testing. Max 5 years.

Build (strategies in `backend/app/terminal/strategies/`; **extend the existing vectorbt `services/backtest.py`**, keep its fee default 0.1% per side, train/test 70/30 split, buy-and-hold comparison and warning text):
1. Strategy definition format (data, not code): name, category, markets, timeframe, required indicators, entry rules, exit rules, stop-loss method, target method, confirmation, invalidation, known weaknesses, version.
2. Start with 8 to 10 core strategies from public concepts (label them as independent implementations): MA crossover, EMA trend pullback, Supertrend, RSI mean reversion, Bollinger mean reversion, Donchian breakout, MACD momentum, VWAP intraday reversion, Opening Range Breakout (intraday data only), candlestick + trend confirmation.
3. Backtest engine: single and multi-symbol, date range limited to the last 5 years (reject longer), report the real available period if less.
4. Realism: brokerage and charges (configurable, India defaults editable), slippage, spread, lot size where relevant, session hours, holidays. Signal on candle close, fill on next candle open. No look-ahead, no data leakage, no use of incomplete candles. Mention survivorship bias limits.
5. Metrics: trades, win rate, profit factor, net P/L, max drawdown, average drawdown, expectancy, avg R/R, avg holding time, max consecutive losses, Sharpe, Sortino, Calmar, recovery factor.
6. Validation: in-sample/out-of-sample split, walk-forward, parameter sensitivity. Show warnings when trade count is low or results look overfitted.
7. **Report card:** equity curve, drawdown chart, trade list, monthly returns, plain-language note (no Buy/Sell wording) that never ranks by win rate alone and always states "Past performance does not predict future results." plus the exact disclaimer from docs/rules.md B5
8. Strategy comparison page (by risk-adjusted performance, sample size, drawdown).
9. Run jobs in background with progress; on Render free keep jobs short and bounded; save results in Supabase (`backtest_jobs`, `backtest_results`).
10. Access: admin runs everything; public only approved strategies and limited runs (flag `backtest_basic`), with rate limits.
11. No paper trading, no virtual account. This is history only.

Tests: hand-calculated small backtest matches engine output; no look-ahead test (shift data and compare); cost application; 5-year cap enforced; reproducible results.

Finish: run, report (format in master prompt), update docs/memory.md (Terminal section), STOP and wait for my approval.
