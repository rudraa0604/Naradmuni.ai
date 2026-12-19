# Terminal Design (addition to docs/design.md)

**docs/design.md is the source of truth.** Use its tokens only: colors (bg #0B1220, surface #131C2E, primary gold #F5B942, up #34D399, down #F87171, neutral #94A3B8, link, focus), Inter font with tabular numbers, spacing, rounded-xl, 44px controls, 150-200ms motion, reduced-motion support, dark-first with optional light theme. Do not invent new colors or fonts.

## Only these things are new
- Nav: add **Terminal** to top tabs (Search | Live Market | Watchlist | Terminal) and to the mobile bottom bar.
- Signal marker: ▲ Bullish (up color), ▼ Bearish (down color), – Neutral (neutral color). Always text label + symbol. No emojis.
- Data-state badge (chip component): LIVE, DELAYED, HISTORICAL, UNAVAILABLE + source name + as_of. Use existing Chip. LIVE uses up color, DELAYED uses primary gold, UNAVAILABLE uses down color, HISTORICAL uses neutral.
- Terminal layout: top bar (symbol search, market switch India/Crypto, timeframe, chart type, badge), left drawing tools, center chart + panes, right **Narad Muni Intelligence** panel (collapsible; slide-over on mobile), bottom tabs (Scanner, Backtest, Risk, Watchlist, Data Health).
- Chart colors: reuse design.md section 7 (candles, indicator line colors). Extra indicator line colors only from the existing palette tints.
- Intelligence panel content: label chip, candle/pattern name + plain meaning, status chip (confirmed / developing / unconfirmed / invalidated / conflicting / insufficient data), support/resistance, invalidation, supporting values with timestamps, "Why this signal?" button, Learn tip, disclaimer (exact text). Admin-only block: entry zone, stop-loss ref, target ref, risk/reward.
- States: skeleton loaders per card, "server is waking up", stale-data banner, generic errors.
- Accessibility: same as design.md section 10, plus text summary toggle for the chart and ARIA live region for alerts.
- Microcopy: simple words, short sentences, human tone (design.md section 11).
