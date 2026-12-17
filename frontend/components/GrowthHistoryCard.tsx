"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
} from "recharts";
import type { GrowthHistory } from "@/lib/types";
import { formatSignedPct } from "@/lib/format";

interface GrowthHistoryCardProps {
  growth: GrowthHistory;
}

export function GrowthHistoryCard({ growth }: GrowthHistoryCardProps) {
  return (
    <section
      aria-label="Growth History"
      className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-5"
    >
      <h2 className="text-lg font-semibold text-[#0F172A]">Growth History (5Y)</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
          <p className="text-xs text-[#475569]">Best Year</p>
          {growth.best_year ? (
            <p className="tabular-nums mt-1 text-base font-semibold text-[#059669]">
              {growth.best_year.year}: ▲ +{growth.best_year.return_pct}%
            </p>
          ) : (
            <p className="mt-1 text-sm text-[#475569]">—</p>
          )}
        </div>
        <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
          <p className="text-xs text-[#475569]">Worst Year</p>
          {growth.worst_year ? (
            <p className="tabular-nums mt-1 text-base font-semibold text-[#DC2626]">
              {growth.worst_year.year}: {formatSignedPct(growth.worst_year.return_pct).arrow}{" "}
              {formatSignedPct(growth.worst_year.return_pct).text}
            </p>
          ) : (
            <p className="mt-1 text-sm text-[#475569]">—</p>
          )}
        </div>
        <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
          <p className="text-xs text-[#475569]">Max Drawdown</p>
          <p className="tabular-nums mt-1 text-base font-semibold text-[#DC2626]">
            ▼ -{growth.max_drawdown_pct}%
          </p>
          {growth.worst_drawdown_period && (
            <p className="text-[11px] text-[#475569]">
              {growth.worst_drawdown_period.peak_date} → {growth.worst_drawdown_period.trough_date}
            </p>
          )}
        </div>
      </div>

      {growth.yearly_returns.length > 0 && (
        <div className="mt-4 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={growth.yearly_returns}>
              <XAxis dataKey="year" stroke="#475569" fontSize={12} />
              <YAxis stroke="#475569" fontSize={12} unit="%" />
              <ReferenceLine y={0} stroke="#DCE5EF" />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #DCE5EF",
                  borderRadius: "10px",
                  color: "#0F172A",
                }}
              />
              <Bar dataKey="return_pct" name="Yearly Return %">
                {growth.yearly_returns.map((yr) => (
                  <Cell
                    key={yr.year}
                    fill={yr.return_pct >= 0 ? "#059669" : "#DC2626"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
