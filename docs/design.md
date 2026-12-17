# design.md — Naradmuni.ai UI / UX

## 1. Feel
Calm, serious, trustworthy. Dark-first (traders use it for long hours), light theme optional.
Clean cards, lots of spacing, numbers easy to read. No flashy "get rich" styling.

## 2. Colors (all pass WCAG AA on their backgrounds)
| Token | Hex | Use |
|---|---|---|
| bg | #0B1220 | page background |
| surface | #131C2E | cards |
| surface-2 | #1B2740 | hover, inputs |
| border | #2A3957 | lines |
| text | #F1F5F9 | main text (contrast ~15:1 on bg) |
| text-muted | #A9B6CC | secondary text (≥ 7:1) |
| primary | #F5B942 | brand gold, main CTA (dark text on it, ≥ 9:1) |
| primary-text | #0B1220 | text on gold button |
| up | #34D399 | gains |
| down | #F87171 | losses |
| neutral | #94A3B8 | flat / neutral |
| link | #7DB2FF | links |
| focus | #FFFFFF | focus ring, 2px |
Light theme: bg #F8FAFC, surface #FFFFFF, text #0F172A, up #047857, down #B91C1C, primary #B45309 (white text).
Up/down are ALWAYS paired with ▲/▼ and +/- so color is never the only signal.

## 3. Typography
- Headings & UI: Inter. Numbers: tabular figures (`font-variant-numeric: tabular-nums`).
- Hindi text: Noto Sans Devanagari fallback.
- Sizes: base 16px, small 14px, h1 32/40, h2 24/32, h3 18/28. Line height 1.5.
- Use `next/font` (self-hosted, subset) for speed.

## 4. Layout
- Top bar: logo "Naradmuni.ai", tabs **Search | Live Market | Watchlist**, voice orb, login/profile.
- Mobile: bottom tab bar (Search, Live, Watchlist, Voice). Top bar shrinks.
- Max content width 1280px. 12-col grid desktop, single column mobile.
- Footer: Privacy, Terms, Contact, disclaimer line, "Cookie settings".

## 5. Pages

### Landing (`/`)
Hero: one headline ("Research any Indian share in seconds"), one sub-line,
ONE primary button **Analyze a share**. Below: 3 feature cards, a sample verdict card (static),
disclaimer. No second competing button in the hero.

### Search tab (`/search`)
1. Big search box (autocomplete), recent searches.
2. Result page sections in this order:
   - Header: name, symbol, price, change (▲/▼), market cap, sector, "as of" time.
   - **Verdict card** (top, sticky on desktop right column): score ring 0–100, label chip
     (Bullish / Neutral / Bearish), 3 reasons for, 3 risks, invalidation level, disclaimer.
   - Chart: candlestick + volume, range buttons, indicator toggles, pattern markers, news markers.
   - Technicals: RSI, MACD, MAs in a compact grid, each with a one-line plain meaning.
   - Fundamentals: metric cards with "good / okay / weak" chip + text.
   - News timeline: date, headline, source, sentiment dot, price move after 1/5/20 days.
   - Growth history: yearly return bars, max drawdown.
   - Backtest panel: strategy dropdown, equity curve vs buy-and-hold, stats table, warning text.
3. Skeleton loaders for each card (no blank screen). Each card loads independently.

### Live Market tab (`/live`)
- Status strip: Market Open/Closed, time, last refresh, refresh dot.
- Sub-tabs: Gainers | Losers | Near 52W Low | Near 52W High | Volume Spikes | Signals.
- Desktop: table (symbol, price, change, volume ratio, mini sparkline, score chip).
- Mobile: cards instead of table.
- Click row -> slide-over with mini chart, levels, one-line reason, "Open full analysis" button.

### Watchlist, Login, Register
Simple forms, inline validation messages, show/hide password, password rules visible.

### Legal pages
Privacy and Terms: readable width (max 720px), table of contents, last-updated date.

### 404 & Error
Friendly message, search box, "Go home". No technical text.

## 6. Voice orb
- Floating round button bottom-right (bottom-center on mobile).
- States: Off (grey mic), Listening for "Hello Narad" (soft gold pulse), Heard / "Yes sir" (bright),
  Recording command (waveform), Thinking (spinner), Speaking (animated ring).
- Text caption shows what it heard, so the user can verify.
- Tap to toggle on/off. Visible mic-on indicator always.
- First use: permission screen + enrolment (read 5 short sentences).

## 7. Charts
- Candles: up = #34D399 body, down = #F87171 body, wicks same color. Volume bars muted.
- Indicator lines: SMA20 #7DB2FF, SMA50 #F5B942, SMA200 #C084FC, thin 1.5px.
- Support/resistance: dashed lines with price labels.
- Crosshair tooltip with OHLC + indicator values.
- Provide a "table view" / text summary toggle for accessibility.

## 8. Components
Button (primary, secondary, ghost), Card, Chip, Tabs, Table/Card-list, SearchBox,
Skeleton, Toast, Modal/Slide-over, CookieBanner, VoiceOrb, ScoreRing, Tooltip.
Primary button: gold bg, dark text, 44px high, rounded-xl. Focus ring visible on all controls.

## 9. Motion
Subtle only: 150–200ms fades, number count-up on verdict, pulse on voice orb.
Respect `prefers-reduced-motion`.

## 10. Accessibility
Keyboard reachable everything, visible focus, labels on inputs, ARIA live region for live updates
and voice captions, alt text on images, headings in order, language attribute (`en`, Hindi parts `hi`).

## 11. Microcopy tone
Simple words, short sentences, human tone. Example: "RSI is 72. The share ran up fast and may cool off."
Avoid jargon without a plain-words line next to it.

## 12. Cookie banner
Bottom card, 3 buttons (Accept, Reject, Manage). Equal visual weight for Accept and Reject.
