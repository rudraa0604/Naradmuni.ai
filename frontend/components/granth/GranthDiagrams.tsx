"use client";

export type ChartVisualType =
  | "line"
  | "bar_ohlc"
  | "candlestick_anatomy"
  | "heikin_ashi";

export type PatternVisualType =
  | "hammer"
  | "inverted_hammer"
  | "shooting_star"
  | "hanging_man"
  | "doji"
  | "bullish_marubozu"
  | "bullish_engulfing"
  | "bearish_engulfing"
  | "morning_star"
  | "evening_star"
  | "three_white_soldiers"
  | "three_black_crows";

export function ChartTypeSvg({ kind }: { kind: ChartVisualType }) {
  if (kind === "line") {
    return (
      <svg viewBox="0 0 180 90" className="h-24 w-full" aria-hidden="true">
        <path d="M12 75 H168 M12 15 V75" stroke="#94A3B8" strokeWidth="1.4" />
        <path
          d="M16 64 L44 50 L68 56 L98 34 L126 42 L162 20"
          fill="none"
          stroke="#047857"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="98" cy="34" r="3.5" fill="#D97706" />
        <circle cx="162" cy="20" r="3.5" fill="#047857" />
      </svg>
    );
  }
  if (kind === "bar_ohlc") {
    return (
      <svg viewBox="0 0 180 90" className="h-24 w-full" aria-hidden="true">
        <path d="M12 75 H168 M12 15 V75" stroke="#94A3B8" strokeWidth="1.4" />
        {[
          { x: 35, hi: 26, lo: 66, op: 56, cl: 36, up: true },
          { x: 70, hi: 20, lo: 58, op: 28, cl: 48, up: false },
          { x: 105, hi: 24, lo: 62, op: 52, cl: 30, up: true },
          { x: 140, hi: 16, lo: 50, op: 42, cl: 22, up: true },
        ].map((b) => {
          const col = b.up ? "#059669" : "#DC2626";
          return (
            <g key={b.x}>
              <line x1={b.x} y1={b.hi} x2={b.x} y2={b.lo} stroke={col} strokeWidth="2.4" />
              <line x1={b.x - 8} y1={b.op} x2={b.x} y2={b.op} stroke={col} strokeWidth="2.4" />
              <line x1={b.x} y1={b.cl} x2={b.x + 8} y2={b.cl} stroke={col} strokeWidth="2.4" />
            </g>
          );
        })}
      </svg>
    );
  }
  if (kind === "heikin_ashi") {
    return (
      <svg viewBox="0 0 180 90" className="h-24 w-full" aria-hidden="true">
        <path d="M12 75 H168 M12 15 V75" stroke="#94A3B8" strokeWidth="1.4" />
        {[
          { x: 30, y: 52, h: 14, up: true, wt: 44, wb: 66 },
          { x: 58, y: 42, h: 16, up: true, wt: 34, wb: 58 },
          { x: 86, y: 32, h: 16, up: true, wt: 24, wb: 48 },
          { x: 114, y: 24, h: 15, up: true, wt: 16, wb: 39 },
          { x: 142, y: 26, h: 16, up: false, wt: 26, wb: 52 },
        ].map((c) => {
          const col = c.up ? "#059669" : "#DC2626";
          return (
            <g key={c.x}>
              <line x1={c.x} y1={c.wt} x2={c.x} y2={c.wb} stroke={col} strokeWidth="2" />
              <rect x={c.x - 7} y={c.y} width="14" height={c.h} rx="2" fill={col} />
            </g>
          );
        })}
      </svg>
    );
  }
  // Candlestick anatomy
  return (
    <svg viewBox="0 0 260 115" className="h-28 w-full" aria-hidden="true">
      {/* Bullish Candle Anatomy */}
      <line x1="60" y1="12" x2="60" y2="100" stroke="#059669" strokeWidth="2.4" />
      <rect x="46" y="34" width="28" height="42" rx="3" fill="#059669" />
      <text x="82" y="18" fontSize="9" fill="#059669" fontWeight="700">High</text>
      <text x="82" y="39" fontSize="9" fill="#0F172A" fontWeight="600">Close</text>
      <text x="82" y="75" fontSize="9" fill="#0F172A" fontWeight="600">Open</text>
      <text x="82" y="102" fontSize="9" fill="#059669" fontWeight="700">Low</text>

      {/* Bearish Candle Anatomy */}
      <line x1="175" y1="12" x2="175" y2="100" stroke="#DC2626" strokeWidth="2.4" />
      <rect x="161" y="34" width="28" height="42" rx="3" fill="#DC2626" />
      <text x="197" y="18" fontSize="9" fill="#DC2626" fontWeight="700">High</text>
      <text x="197" y="39" fontSize="9" fill="#0F172A" fontWeight="600">Open</text>
      <text x="197" y="75" fontSize="9" fill="#0F172A" fontWeight="600">Close</text>
      <text x="197" y="102" fontSize="9" fill="#DC2626" fontWeight="700">Low</text>
    </svg>
  );
}

export function PatternSvg({ kind }: { kind: PatternVisualType }) {
  const c = { up: "#059669", down: "#DC2626", neutral: "#D97706" };
  return (
    <svg viewBox="0 0 120 84" className="h-20 w-28 shrink-0" aria-hidden="true">
      <line x1="8" y1="74" x2="112" y2="74" stroke="#CBD5E1" strokeWidth="1" />
      {kind === "hammer" && (
        <>
          <line x1="60" y1="18" x2="60" y2="68" stroke={c.up} strokeWidth="2.5" />
          <rect x="49" y="18" width="22" height="14" rx="2" fill={c.up} />
        </>
      )}
      {kind === "inverted_hammer" && (
        <>
          <line x1="60" y1="14" x2="60" y2="64" stroke={c.up} strokeWidth="2.5" />
          <rect x="49" y="50" width="22" height="14" rx="2" fill={c.up} />
        </>
      )}
      {kind === "shooting_star" && (
        <>
          <line x1="60" y1="12" x2="60" y2="64" stroke={c.down} strokeWidth="2.5" />
          <rect x="49" y="50" width="22" height="14" rx="2" fill={c.down} />
        </>
      )}
      {kind === "hanging_man" && (
        <>
          <line x1="60" y1="16" x2="60" y2="68" stroke={c.down} strokeWidth="2.5" />
          <rect x="49" y="16" width="22" height="14" rx="2" fill={c.down} />
        </>
      )}
      {kind === "doji" && (
        <>
          <line x1="60" y1="14" x2="60" y2="68" stroke={c.neutral} strokeWidth="2.5" />
          <line x1="42" y1="41" x2="78" y2="41" stroke={c.neutral} strokeWidth="3.5" strokeLinecap="round" />
        </>
      )}
      {kind === "bullish_marubozu" && (
        <rect x="48" y="14" width="24" height="54" rx="2.5" fill={c.up} />
      )}
      {kind === "bullish_engulfing" && (
        <>
          <line x1="42" y1="26" x2="42" y2="56" stroke={c.down} strokeWidth="2" />
          <rect x="34" y="32" width="16" height="18" rx="2" fill={c.down} />
          <line x1="72" y1="14" x2="72" y2="64" stroke={c.up} strokeWidth="2" />
          <rect x="61" y="20" width="22" height="38" rx="2" fill={c.up} />
        </>
      )}
      {kind === "bearish_engulfing" && (
        <>
          <line x1="42" y1="26" x2="42" y2="56" stroke={c.up} strokeWidth="2" />
          <rect x="34" y="32" width="16" height="18" rx="2" fill={c.up} />
          <line x1="72" y1="14" x2="72" y2="64" stroke={c.down} strokeWidth="2" />
          <rect x="61" y="20" width="22" height="38" rx="2" fill={c.down} />
        </>
      )}
      {kind === "morning_star" && (
        <>
          <rect x="20" y="16" width="16" height="36" rx="2" fill={c.down} />
          <line x1="60" y1="50" x2="60" y2="68" stroke={c.neutral} strokeWidth="2" />
          <rect x="52" y="55" width="16" height="8" rx="1.5" fill={c.neutral} />
          <rect x="84" y="18" width="16" height="36" rx="2" fill={c.up} />
        </>
      )}
      {kind === "evening_star" && (
        <>
          <rect x="20" y="32" width="16" height="36" rx="2" fill={c.up} />
          <line x1="60" y1="14" x2="60" y2="32" stroke={c.neutral} strokeWidth="2" />
          <rect x="52" y="18" width="16" height="8" rx="1.5" fill={c.neutral} />
          <rect x="84" y="30" width="16" height="36" rx="2" fill={c.down} />
        </>
      )}
      {kind === "three_white_soldiers" && (
        <>
          <rect x="22" y="42" width="16" height="24" rx="2" fill={c.up} />
          <rect x="52" y="28" width="16" height="28" rx="2" fill={c.up} />
          <rect x="82" y="14" width="16" height="28" rx="2" fill={c.up} />
        </>
      )}
      {kind === "three_black_crows" && (
        <>
          <rect x="22" y="14" width="16" height="26" rx="2" fill={c.down} />
          <rect x="52" y="28" width="16" height="26" rx="2" fill={c.down} />
          <rect x="82" y="42" width="16" height="26" rx="2" fill={c.down} />
        </>
      )}
    </svg>
  );
}
