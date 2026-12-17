import type { TechnicalsData } from "@/lib/types";
import { formatNumber } from "@/lib/format";

interface TechnicalsGridProps {
  technicals: TechnicalsData;
}

export function TechnicalsGrid({ technicals }: TechnicalsGridProps) {
  const lat = technicals.latest;

  const cards = [
    {
      label: "Trend",
      value: lat.trend_state,
      note: technicals.notes.trend,
    },
    {
      label: "RSI (14)",
      value: formatNumber(lat.rsi14),
      note: technicals.notes.rsi,
    },
    {
      label: "MACD",
      value:
        lat.macd !== null && lat.macd_signal !== null
          ? `${formatNumber(lat.macd)} / ${formatNumber(lat.macd_signal)}`
          : "—",
      note: technicals.notes.macd,
    },
    {
      label: "SMA 20 / 50 / 200",
      value: `${formatNumber(lat.sma20, 0)} / ${formatNumber(lat.sma50, 0)} / ${formatNumber(lat.sma200, 0)}`,
      note: "Key short, medium, and long-term moving averages.",
    },
    {
      label: "Bollinger Bands",
      value:
        lat.bb_lower !== null && lat.bb_upper !== null
          ? `${formatNumber(lat.bb_lower, 0)} – ${formatNumber(lat.bb_upper, 0)}`
          : "—",
      note: technicals.notes.bollinger,
    },
    {
      label: "Volume vs 20D Avg",
      value: lat.volume_ratio !== null ? `${lat.volume_ratio.toFixed(2)}x` : "—",
      note: technicals.notes.volume,
    },
  ];

  return (
    <section
      aria-label="Technical Indicators"
      className="w-full max-w-full overflow-hidden rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-[#0F172A]">Technical Analysis</h2>
        <div className="flex flex-wrap gap-2 text-xs">
          {technicals.levels.support.length > 0 && (
            <span className="rounded-lg border border-[#059669]/30 bg-[#059669]/10 px-2.5 py-1 text-[#059669]">
              Support: {technicals.levels.support.join(", ")}
            </span>
          )}
          {technicals.levels.resistance.length > 0 && (
            <span className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/10 px-2.5 py-1 text-[#DC2626]">
              Resistance: {technicals.levels.resistance.join(", ")}
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3.5">
            <p className="text-xs font-medium text-[#475569]">{c.label}</p>
            <p className="tabular-nums mt-1 text-base font-semibold text-[#0F172A]">{c.value}</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">{c.note}</p>
          </div>
        ))}
      </div>

      {technicals.patterns.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-[#0F172A]">Recent Candlestick Patterns</h3>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            {technicals.patterns.slice(0, 6).map((p, i) => (
              <div
                key={`${p.date}-${p.pattern}-${i}`}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3"
              >
                <div>
                  <p className="text-sm font-medium text-[#0F172A]">
                    {p.pattern}{" "}
                    <span className="text-xs font-normal text-[#475569]">({p.date})</span>
                  </p>
                  <p className="mt-0.5 text-xs text-[#475569]">{p.meaning}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                    p.direction === "bullish"
                      ? "bg-[#059669]/15 text-[#059669]"
                      : p.direction === "bearish"
                      ? "bg-[#DC2626]/15 text-[#DC2626]"
                      : "bg-[#94A3B8]/15 text-[#475569]"
                  }`}
                >
                  {p.direction === "bullish" ? "▲ Bullish" : p.direction === "bearish" ? "▼ Bearish" : "Neutral"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
