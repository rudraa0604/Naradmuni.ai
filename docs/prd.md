# PRD — Naradmuni.ai

## 1. Vision
Naradmuni.ai is an AI market research tool covering Indian (NSE/BSE) and global markets (US/global equities, indices, commodities, forex, and crypto).
Type a share name (or just say it) and get the full picture in one screen:
history, charts, technical analysis, fundamentals, news timeline, backtesting,
and a clear Bullish / Neutral / Bearish signal with reasons.
A second tab shows the live market after it opens: what is booming, what is at lows,
and what looks interesting right now.

## 2. Users
- Primary: the owner (personal use, learning, research).
- Later: public users of the platform. Because of this, we NEVER say "Buy" or "Sell".
  We show signals and reasons. Decision and risk stay with the user.

## 3. Problem
Checking one share means opening 6+ sites: charts, screener, news, backtest tools.
Naradmuni.ai puts all of it in one place and explains it in simple words.

## 4. Goals
1. One search -> full analysis in under 10 seconds.
2. Live market scanner that refreshes during market hours (9:15–15:30 IST).
3. Honest signals: score + reasons + risks + "what would make this wrong".
4. Voice assistant: say "Hello Narad", get "Yes sir", then ask by voice.
5. Fast, secure, mobile friendly, legally safe website.

## 5. Non-Goals (for now)
- No real buy/sell order placement.
- No guaranteed predictions. No "sure shot" language anywhere.
- **OWNER OVERRIDE (2026-12-19):** Global markets (US/global equities, indices, commodities, forex) and crypto are now **in scope across Naradmuni.ai** (Search, Live Market, and Terminal), not restricted to India-only.
- No paid subscriptions in MVP.

## 6. Features

### F1. Search Tab (single share deep research)
- Search box with autocomplete (company name or symbol, e.g. "tata motors", "TCS").
- Overview: price, change, market cap, 52-week range, sector.
- Interactive candlestick chart (1D, 1W, 1M, 6M, 1Y, 5Y) with volume.
- Indicator overlays: SMA/EMA 20/50/200, Bollinger Bands, RSI, MACD, support/resistance lines.
- Candlestick patterns detected (Doji, Hammer, Shooting Star, Engulfing, Morning/Evening Star)
  marked on the chart.
- Fundamentals card: P/E, P/B, ROE, ROCE, debt/equity, revenue & profit growth, promoter holding,
  dividend yield, with plain-words meaning.
- News timeline: headlines with dates, sentiment tag, and markers on the chart
  (what happened, when, and how price reacted after 1/5/20 days).
- Growth history: yearly returns, best/worst periods, max drawdown.
- Backtesting: run simple strategies on this share (SMA crossover, RSI mean-reversion,
  MACD, Bollinger breakout). Show return, win rate, max drawdown, vs buy-and-hold, after fees.
- Final Verdict card: score 0–100, label (Bullish / Neutral / Bearish), top 3 reasons for,
  top 3 risks, a "what would invalidate this" level, data freshness time.
- Disclaimer always visible.

### F2. Live Market Tab
- Market status (open/closed, time to open).
- Lists: Top Gainers, Top Losers, Near 52-week Low, Near 52-week High, Volume Spikes.
- "Signals now": shares with strong Bullish scores, with a one-line reason each.
- Click any row -> opens it in Search tab.
- Auto refresh every 60 seconds during market hours.
- Small chart (sparkline) per row; "where it may break out / break down" levels on click.

### F3. Voice Assistant
- Wake phrase: "Hello Narad". Reply: "Yes sir".
- Only the owner's voice is accepted (voice enrolment, 5 samples).
- Then ask naturally in Hindi / English / Hinglish, e.g.
  "Tata Motors lene layak hai kya? History aur poori research batao."
- Assistant understands the share, runs the full analysis, shows the screen and speaks a short summary.
- Handles unclear names by asking back: "Tata Motors, Tata Steel ya TCS?"
- Mic is only on when the tab is open and permission is given. Clear on-screen mic indicator.

### F4. Accounts
- Register / login / logout. Passwords hashed. Rate-limited login.
- Watchlist (save shares).
- Delete my data + delete my voiceprint buttons.

### F5. Website essentials
Landing page with one clear call to action, Privacy Policy, Terms & Conditions,
cookie banner, custom 404, sitemap, robots, SEO meta, social preview image, favicon, analytics.
(See rules.md for the full checklist.)

## 7. Signal output format (contract)
```json
{
  "symbol": "TATAMOTORS.NS",
  "score": 68,
  "label": "Bullish",
  "confidence": "Medium",
  "reasons_for": ["..", "..", ".."],
  "risks": ["..", "..", ".."],
  "invalidation": "Closing below 640 breaks the trend",
  "levels": {"support": [..], "resistance": [..]},
  "breakdown": {"technical": 27, "fundamental": 20, "news": 13, "backtest": 8},
  "as_of": "2026-12-17T10:42:00+05:30",
  "disclaimer": "Educational signal, not investment advice. Invest at your own risk."
}
```

## 8. Data sources (free first)
| Need | Source |
|---|---|
| Prices, history, fundamentals | yfinance (NSE symbols end with .NS, BSE with .BO) |
| Live gainers/losers, index data | nsepython (NSE), fallback to yfinance on Nifty 500 list |
| Indicators | `ta` library + own pandas code |
| Backtesting | vectorbt |
| News | Google News RSS (feedparser), optional NewsAPI |
| AI verdict + voice understanding | Claude API (key on backend only) |
| Speech to text | faster-whisper (Hindi + English) |
| Voice match | speechbrain (ECAPA speaker embeddings) |
| Real-time later | Upstox / Angel One / Zerodha Kite APIs (optional) |

Note: free data is delayed (~15 min) and can break. Every response shows "as of" time.
All data sources sit behind one service layer so they can be swapped.

## 9. Success metrics
- Search to full result < 10 s (cached < 2 s).
- Live tab refresh without page reload.
- Lighthouse: Performance ≥ 90, Accessibility ≥ 95, SEO ≥ 95.
- Zero secrets in frontend bundle.
- Wake word + owner voice recognised correctly ≥ 90% in a quiet room.

## 10. Legal position
Tool for education and research. Not a SEBI-registered advisor. No "Buy/Sell" calls.
Disclaimer on every analysis page, in Terms, and in voice replies.
If this becomes public/commercial, talk to a SEBI-qualified professional first.
