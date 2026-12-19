# Terminal Brain (addition to docs/brain.md)

Follow docs/brain.md principles: numbers come from code; signals not advice; show both sides; always an invalidation level; say "not enough data" instead of guessing; simple words.

## Terminal specifics
1. Intelligence is deterministic. A rule engine reads real candles, indicators, patterns and levels, and fills text templates with real values. No Claude call is needed. (Optional later: LLM only rephrases text, never creates numbers; deterministic text must always work alone.)
2. Label rule (simple, documented in code): combine trend (price vs EMA20/50, ADX), momentum (RSI, MACD), volume and latest confirmed pattern into a signed score; map to Bullish / Neutral / Bearish. Conflicting groups => status "conflicting" and show both sides.
3. Status values: confirmed (rules met on a closed candle), developing, unconfirmed, invalidated, conflicting, insufficient data.
4. Alerts only for closed candles when status is confirmed; "developing" alerts are marked and throttled; de-duplicate.
5. Every message ends with the short risk line and shows the exact disclaimer from rules.md B5.
6. Banned words test (automated): buy, sell, sure shot, guaranteed, will definitely, "buy call", "buy put", "take a call", "take a put".
7. Refuse or soften like brain.md section 8 (profit guarantees, "all my savings", manipulation).
8. Learn mode text: what it is, how it is read, common mistakes, one chart example. Plain words, Hindi/Hinglish optional text kept in editable content files.
9. Public vs admin response shapes are built in the backend serializer, never in the UI.
