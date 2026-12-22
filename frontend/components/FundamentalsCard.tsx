import type { FundamentalsData } from "@/lib/types";
import { formatAsOf, formatNumber } from "@/lib/format";

interface FundamentalsCardProps {
  fundamentals: FundamentalsData;
}

export function FundamentalsCard({ fundamentals }: FundamentalsCardProps) {
  const badgeColor = (rating: string) => {
    if (rating === "good") return "bg-[#059669]/15 text-[#059669] border-[#059669]/30";
    if (rating === "okay") return "bg-[#047857]/15 text-[#047857] border-[#047857]/30";
    if (rating === "weak") return "bg-[#DC2626]/15 text-[#DC2626] border-[#DC2626]/30";
    return "bg-[#94A3B8]/15 text-[#475569] border-[#94A3B8]/30";
  };

  return (
    <section
      aria-label="Company Fundamentals"
      className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[#0F172A]">Fundamentals</h2>
          <p className="text-xs text-[#475569]">
            Data coverage: {fundamentals.coverage_pct}% · Sector P/E benchmark:{" "}
            {fundamentals.sector_pe_median}x
          </p>
        </div>
        <span className="text-xs text-[#475569]">As of {formatAsOf(fundamentals.as_of)}</span>
      </div>

      {!fundamentals.data_available && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800">
          Company valuation ratios (P/E, ROE, ROCE) are not available for market indices or when the free data provider temporarily throttles responses. Try refreshing shortly or search an individual NSE/BSE stock.
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {fundamentals.metrics.map((m) => (
          <div key={m.key} className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#475569]">{m.label}</span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${badgeColor(
                  m.rating
                )}`}
              >
                {m.rating}
              </span>
            </div>
            <p className="tabular-nums mt-1 text-lg font-semibold text-[#0F172A]">
              {m.value !== null ? `${formatNumber(m.value)}${m.unit}` : "Not available"}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#475569]">{m.meaning}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
