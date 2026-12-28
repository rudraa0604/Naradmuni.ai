# Admin Dashboard — Candidate & Prediction Rules (`docs/admin/CANDIDATE_RULES.md`)

Configurable via `adm_settings` (defaults loaded from `ADM_*` env vars).

## 1. Scoring Model (0–100, Indian NSE/BSE Only)

| Pillar | Max Weight | Inputs (Reused) |
|---|---|---|
| Setup | 35 | Candlestick/chart pattern quality, support/resistance proximity, trend alignment (EMA20/50/ADX), volume confirmation |
| Catalyst | 30 | Overnight/recent news & announcements (type, direction, strength, freshness). No catalyst = **10** (neutral baseline) |
| Fundamental & Trend | 20 | Existing `scoring.py` fundamental + technical health |
| Volume & Liquidity | 15 | Volume vs 20D avg, turnover liquidity filter (exclude below `ADM_MIN_LIQUIDITY_CR`, default ₹5 Cr/day) |

## 2. Signal Thresholds
- **Data Coverage Guard:** If available pillar coverage < `60%`, emit `"Not enough data"` and NO signal.
- **Bearish Regulatory Catalyst Override:** High-severity negative events (`SEBI action`, `fraud`, `default`, `resignation` of auditor/key exec) force a warning chip and **exclude from BUY**.
- `score >= 70` and bullish bias (not excluded) → **`BUY (paper trading)`**
- `score >= 70` and bearish bias → **`SELL (paper trading)`**
- `50 <= score < 69` → **`WATCH`**
- `score < 50` → hidden from main candidates list

## 3. Probability / Prediction Estimate (Educational)
Each candidate computes an honest directional **probability estimate** (`probability_pct`, capped between `15%` and `82%`) combining:
- Historical pattern hit-rate from `adm_pattern_stats` (when sample ≥ 10; else neutral 50% prior)
- Trend alignment & momentum (RSI/EMA/ADX)
- Catalyst sentiment weight & freshness
- Volume confirmation ratio
Always labeled: *"Estimated setup probability (historical context, not guaranteed)."*

## 4. Levels & Risk Sizing
- **Entry zone**: `close * 0.996` to `close * 1.004` (or pattern breakout level)
- **Stop-loss**: ATR-based (`1.5 * ATR14`) or pattern invalidation low/high, clamped safely within `0.8%–6%`
- **Target**: Minimum `1.5R` (default `2.0R` for strong trend/catalyst setups)
- **Suggested Paper Quantity**: `floor((paper_capital * risk_pct) / abs(entry_mid - stop_loss))` (capped at `20%` of capital per position)

## 5. Educational Options Setup (CE/PE) — Admin Only
For F&O index/liquid stocks with a strong candidate or intraday setup:
- Bullish setup → **Call (`CE`) study**, Bearish setup → **Put (`PE`) study**
- Strike rounded to official step (`NIFTY: 50`, `BANKNIFTY: 100`, `FINNIFTY: 50`, `MIDCPNIFTY: 25`, `SENSEX: 100`)
- Official lot size pulled from `app/terminal/paper/lots.py` (`NIFTY=65`, `BANKNIFTY=30`, `FINNIFTY=60`, `MIDCPNIFTY=120`, `SENSEX=20`)
- Underlying Entry / SL / Target clearly shown; Option premium is marked **`"Unavailable (connect broker feed for live premium)"`** unless a real broker quote is available. Never fabricate premiums.
