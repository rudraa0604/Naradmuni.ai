"use client";

export interface CandlestickPatternItem {
  timestamp: string;
  index?: number;
  pattern: string;
  direction: "bullish" | "bearish" | "neutral";
  status: string;
  is_major?: boolean;
  impact?: "high" | "standard";
  price: number;
  invalidation: number;
  meaning: string;
  trend_context: string;
}

export interface ChartPatternItem {
  pattern: string;
  direction: "bullish" | "bearish" | "neutral";
  status: string;
  invalidation: number;
  confidence_method: string;
  meaning: string;
}

export interface PatternAnalysisDTO {
  candlestick_patterns: CandlestickPatternItem[];
  chart_patterns: ChartPatternItem[];
  market_structure: {
    structure: string;
    bos: string | null;
    support: number[];
    resistance: number[];
  };
  stats: {
    pattern: string;
    occurrences: number;
    avg_move_pct_5_bars: number | null;
    small_sample_warning: boolean;
  }[];
}

const MAJOR_CANDLE_NAMES = new Set([
  "Hammer",
  "Shooting Star",
  "Bullish Engulfing",
  "Bearish Engulfing",
  "Morning Star",
  "Evening Star",
]);

export function PatternsSummary({ data }: { data: PatternAnalysisDTO | null }) {
  if (!data) {
    return (
      <div className="rounded-lg border border-slate-700/70 bg-[#0B1220] p-3 text-xs text-slate-400">
        Sign in or enable <code className="text-[#F5B942]">patterns_basic</code> to view detected patterns.
      </div>
    );
  }

  const majorCandles = data.candlestick_patterns
    .filter((cs) => (cs.is_major ?? MAJOR_CANDLE_NAMES.has(cs.pattern)) && cs.status !== "invalidated")
    .slice(-4)
    .reverse();

  const minorCount = data.candlestick_patterns.length - data.candlestick_patterns.filter((cs) => cs.is_major ?? MAJOR_CANDLE_NAMES.has(cs.pattern)).length;

  return (
    <div className="space-y-3 text-xs">
      {/* 1. Market Structure & S/R Levels */}
      <div className="rounded-lg border border-slate-700/70 bg-[#0B1220] p-3">
        <p className="font-semibold text-white">1. Market Structure: {data.market_structure.structure}</p>
        {data.market_structure.bos && (
          <p className="mt-1 text-[11px] text-[#F5B942]">{data.market_structure.bos}</p>
        )}
        <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] tabular-nums">
          <div>
            <span className="text-slate-400">Support</span>
            <p className="font-semibold text-[#34D399]">
              {data.market_structure.support.length ? data.market_structure.support.slice(0, 2).join(", ") : "—"}
            </p>
          </div>
          <div>
            <span className="text-slate-400">Resistance</span>
            <p className="font-semibold text-[#F87171]">
              {data.market_structure.resistance.length ? data.market_structure.resistance.slice(0, 2).join(", ") : "—"}
            </p>
          </div>
        </div>
      </div>

      {/* 2. Chart Patterns (multi-swing structural formations — separate from single candles) */}
      <div className="rounded-lg border border-slate-700/70 bg-[#0B1220] p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold text-white">2. Chart Patterns</p>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9.5px] text-slate-400">Multi-swing</span>
        </div>
        {data.chart_patterns.length === 0 ? (
          <p className="mt-1 text-[11px] text-slate-400">No major structural chart pattern active right now.</p>
        ) : (
          <div className="mt-2 space-y-2">
            {data.chart_patterns.slice(0, 3).map((cp, idx) => (
              <div key={`${cp.pattern}-${idx}`} className="border-t border-slate-800 pt-1.5 first:border-0 first:pt-0">
                <div className="flex items-center justify-between gap-1">
                  <span className={cp.direction === "bullish" ? "font-semibold text-[#34D399]" : cp.direction === "bearish" ? "font-semibold text-[#F87171]" : "font-semibold text-[#94A3B8]"}>
                    {cp.direction === "bullish" ? "▲" : cp.direction === "bearish" ? "▼" : "–"} {cp.pattern}
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">{cp.status}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">{cp.meaning}</p>
                <p className="text-[10px] text-slate-500 tabular-nums">Invalidation: {cp.invalidation}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Key Candlestick Signals (ONLY major high-impact turning-point candles shown on chart) */}
      <div className="rounded-lg border border-slate-700/70 bg-[#0B1220] p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold text-white">3. Key Candlestick Signals</p>
          <span className="rounded bg-[#F5B942]/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#F5B942]">On chart</span>
        </div>
        <p className="mt-0.5 text-[10px] text-slate-500">
          Only major reversal candles (Hammer, Shooting Star, Engulfing, Morning/Evening Star) appear on the chart.
        </p>
        {majorCandles.length === 0 ? (
          <p className="mt-2 text-[11px] text-slate-400">No active high-impact candle reversal right now.</p>
        ) : (
          <div className="mt-2 space-y-2">
            {majorCandles.map((cs, idx) => (
              <div key={`${cs.timestamp}-${idx}`} className="border-t border-slate-800 pt-1.5 first:border-0 first:pt-0">
                <div className="flex items-center justify-between gap-1">
                  <span className={cs.direction === "bullish" ? "font-semibold text-[#34D399]" : cs.direction === "bearish" ? "font-semibold text-[#F87171]" : "font-semibold text-[#94A3B8]"}>
                    {cs.direction === "bullish" ? "▲" : cs.direction === "bearish" ? "▼" : "–"} {cs.pattern}
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">{cs.status}</span>
                </div>
                <p className="text-[10px] text-slate-400">
                  {cs.trend_context} · Inv: {cs.invalidation}
                </p>
                <p className="text-[11px] text-slate-400">{cs.meaning}</p>
              </div>
            ))}
          </div>
        )}
        {minorCount > 0 && (
          <p className="mt-2 border-t border-slate-800 pt-1.5 text-[10px] text-slate-500">
            {minorCount} minor candle note(s) hidden from chart to reduce noise.
          </p>
        )}
      </div>
    </div>
  );
}
