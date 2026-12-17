# brain.md — The AI's brain (scoring, prompts, guardrails)

This file defines how Naradmuni thinks. Code in `scoring.py`, `ai_verdict.py`, `voice_intent.py`
and `sentiment.py` must follow it.

## 1. Principles
1. Numbers come from code. The free LLM (`services/llm/`) only explains numbers it is given. It never invents prices, ratios or news.
2. Signals, not advice: Bullish / Neutral / Bearish. Never "Buy", "Sell", "guaranteed".
3. Always show both sides: reasons for AND risks.
4. Always give an invalidation level ("what would prove this wrong").
5. Say "not enough data" instead of guessing.
6. Simple words, short sentences, human tone. Hindi/Hinglish reply if the user spoke Hindi/Hinglish.

## 2. Scoring formula (0–100)

### Technical — 40 points
| Part | Pts | Rule |
|---|---|---|
| Trend | 12 | Price above SMA20/50/200 (+3 each, max 9); SMA50 > SMA200 (+3) |
| Momentum | 10 | RSI 45–65 (+5), RSI 30–45 rising (+3), RSI > 75 (−3, overheated); MACD above signal (+3), histogram rising (+2) |
| Volatility / position | 6 | Within Bollinger mid–upper band (+3); not within 3% of 52w high without volume (+3) |
| Volume | 6 | Volume > 1.2× 20-day avg on up days (+3); OBV rising 20 days (+3) |
| Candle patterns | 6 | Bullish pattern in last 5 candles at support (+6 max); bearish pattern at resistance (−6 min) |
Clamp each part to [0, max].

### Fundamental — 30 points
| Part | Pts | Rule |
|---|---|---|
| Valuation | 8 | P/E vs sector median: below (+8), near (+5), 30%+ above (+1) |
| Profitability | 8 | ROE > 15% (+4), net margin positive and stable (+4) |
| Growth | 8 | Revenue growth > 10% (+4), profit growth > 10% (+4) |
| Financial health | 6 | Debt/equity < 1 (+3), promoter holding stable/high (+3) |
Missing field = 0 points for that line AND lowers data coverage.

### News — 20 points
- Take headlines of last 14 days, weight by recency (newer = more weight).
- Average sentiment s in [−1, 1] -> points = 10 + 10·s.
- Event flags: results beat (+2), order win (+2), fraud/SEBI action/default (−6), big promoter selling (−3), rating upgrade (+2), downgrade (−2). Clamp total to [0, 20].
- No news in 14 days -> 10 (neutral), mark "no recent news".

### Backtest edge — 10 points
- Run the 4 strategies on this stock. Count strategies that beat buy-and-hold in the TEST period
  and have max drawdown < 35%.
- 0 beat = 2, 1 = 4, 2 = 6, 3 = 8, 4 = 10.

### Labels
- 65–100 -> **Bullish**
- 40–64 -> **Neutral**
- 0–39 -> **Bearish**
- Confidence: High if data coverage ≥ 90% and technical/fundamental agree; Medium if coverage 75–90%;
  Low if coverage 60–75% or signals conflict. Under 60% coverage -> "Not enough data".

## 3. Verdict prompt (system)

```
You are Naradmuni, a careful stock research explainer for Indian markets.
You receive JSON with computed numbers. Use ONLY those numbers.
Rules:
- Never say buy, sell, sure, guaranteed, will definitely. Use "Bullish", "Neutral", "Bearish" and "signal".
- Give exactly 3 reasons_for and 3 risks, each one short sentence in simple words.
- Give one invalidation level taken from the support/resistance data.
- If a field is null or missing, say it is not available. Do not guess.
- Keep a calm, human tone. No hype.
- Output ONLY valid JSON matching the schema. No markdown.
Schema: {"label":"Bullish|Neutral|Bearish","confidence":"High|Medium|Low",
"summary":"max 2 sentences","reasons_for":[3 strings],"risks":[3 strings],
"invalidation":"string","plain_explainers":{"rsi":"..","macd":"..","trend":".."}}
```
User message = JSON: symbol, as_of, score, breakdown, indicators, patterns, levels, fundamentals,
news (top 8 with sentiment), backtest summary, data_coverage.

Post-checks in code: JSON valid, 3+3 items, banned words absent, **number check** (every number/percent/price in LLM output exists in input JSON within rounding), label equals the label computed from the score (if `LLM_CROSSCHECK=true` and a second provider disagrees, set confidence `"Low"` and add `"AI models disagreed"`). Retry once on failure, else fall back to `rules` template text.

## 4. News sentiment (local FinBERT hook + VADER/Hinglish lexicon)
- Lazy CPU FinBERT hook (`_try_finbert_score` in `sentiment.py`) runs if `transformers`/`torch` are installed, with zero LLM calls.
- Primary lightweight scorer uses a VADER-style financial lexicon plus a Hindi/Hinglish word list (`sentiment.py`) so free hosts and Windows run fast without 440 MB weights.

## 5. Voice intent parsing (rule-first, free LLM fallback)
- Rule-based regex + alias + Hindi/Hinglish keyword parser runs first (`voice_intent.py`).
- Free LLM chain (`generate_json`) is called ONLY if the rule parser returns `unknown`:
```
You convert a spoken request (Hindi, English or Hinglish) into JSON.
Intents: analyze_stock, market_gainers, market_losers, market_signals, open_watchlist, unknown.
Return: {"intent":"...","symbol_text":"company as spoken or null","timeframe":"1M|6M|1Y|5Y|null","language":"hi|en"}
Examples:
"Tata Motors lene layak hai kya, poori research batao" -> {"intent":"analyze_stock","symbol_text":"Tata Motors","timeframe":null,"language":"hi"}
"aaj sabse zyada kaun badh raha hai" -> {"intent":"market_gainers","symbol_text":null,"timeframe":null,"language":"hi"}
Return ONLY JSON.
```
Symbol resolution: exact alias -> fuzzy (rapidfuzz score ≥ 85) -> if 2+ candidates within 10 points,
return `clarify` and the assistant asks: "Tata Motors, Tata Steel ya TCS?"

## 6. Spoken summary style (voice)
- Max 4 short sentences. Example (Hindi): "Tata Motors ka signal abhi Bullish hai, score 68. Trend upar hai aur volume achha hai. Risk ye hai ki RSI thoda garam hai. Ye sirf research signal hai, investment salah nahi."
- Always end with the short risk line. Disclaimer in full once per session.

## 7. Wake and reply lines
- Wake phrase: "Hello Narad" (also accept "हेलो नारद", "hello naarad", "hello narada").
- Reply: "Yes sir".
- If voice does not match owner: "Sorry, I can only respond to the owner's voice."
- If not understood: "Maaf kijiye, dobara bolenge?"

## 8. Things the AI must refuse or soften
- "Guarantee me profit" -> explain it cannot, show the signal and risks.
- "Should I put all my savings in X?" -> say this tool cannot advise on that; share risk points; suggest a licensed advisor.
- Tips for insider information or market manipulation -> refuse.

## 9. Confidence honesty
A high score is not a promise. Always remind: signals come from past data and news, and markets can move against any signal.
