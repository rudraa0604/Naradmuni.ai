"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import type { BacktestData, StrategyKey } from "@/lib/types";
import { formatINR, formatSignedPct } from "@/lib/format";

interface BacktestPanelProps {
  backtest: BacktestData;
  loading?: boolean;
  onChangeStrategy: (strategy: StrategyKey) => void;
}

const STRATEGIES: { value: StrategyKey; label: string }[] = [
  { value: "sma_crossover", label: "SMA Crossover (20 / 50)" },
  { value: "rsi_mean_reversion", label: "RSI Mean Reversion (30 / 70)" },
  { value: "macd_cross", label: "MACD Signal Crossover" },
  { value: "bollinger_breakout", label: "Bollinger Breakout (20, 2)" },
];

export function BacktestPanel({
  backtest,
  loading = false,
  onChangeStrategy,
}: BacktestPanelProps) {
  const periods = [backtest.test_period, backtest.train_period, backtest.full_period];

  return (
    <section
      aria-label="Strategy Backtesting"
      className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0F172A]">Backtesting (After 0.1% Fees)</h2>
          <p className="text-xs text-[#475569]">
            Split into Train (70%) and out-of-sample Test (30%) to avoid overfitting.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-[#475569]">
          <span>Strategy:</span>
          <select
            value={backtest.strategy}
            disabled={loading}
            onChange={(e) => onChangeStrategy(e.target.value as StrategyKey)}
            aria-label="Select backtest strategy"
            className="min-h-[44px] rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-3 text-sm text-[#0F172A]"
          >
            {STRATEGIES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {backtest.equity_curve.length > 0 && (
        <div className="mt-4 h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={backtest.equity_curve}>
              <XAxis dataKey="date" stroke="#475569" fontSize={11} minTickGap={35} />
              <YAxis stroke="#475569" fontSize={11} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0B1220",
                  border: "1px solid #DCE5EF",
                  borderRadius: "10px",
                  color: "#0F172A",
                }}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="strategy"
                name="Strategy (Base 100)"
                stroke="#D97706"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="buy_hold"
                name="Buy & Hold (Base 100)"
                stroke="#047857"
                strokeWidth={1.5}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Desktop table + mobile cards */}
      <div className="mt-4 hidden overflow-x-auto sm:block">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#DCE5EF] text-[#475569]">
              <th className="py-2 pr-3">Window</th>
              <th className="py-2 pr-3">Strategy Return</th>
              <th className="py-2 pr-3">Buy &amp; Hold</th>
              <th className="py-2 pr-3">Win Rate</th>
              <th className="py-2 pr-3">Trades</th>
              <th className="py-2 pr-3">Max Drawdown</th>
              <th className="py-2">Sharpe</th>
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => {
              const sRet = formatSignedPct(p.total_return_pct);
              const bRet = formatSignedPct(p.buy_hold_return_pct);
              return (
                <tr key={p.label} className="border-b border-[#DCE5EF]/50 text-[#0F172A]">
                  <td className="py-2.5 pr-3 font-medium">
                    {p.label}
                    <span className="block text-[11px] font-normal text-[#475569]">
                      {p.start_date} to {p.end_date}
                    </span>
                  </td>
                  <td
                    className={`tabular-nums py-2.5 pr-3 font-semibold ${
                      sRet.tone === "up" ? "text-[#059669]" : "text-[#DC2626]"
                    }`}
                  >
                    {sRet.arrow} {sRet.text}
                  </td>
                  <td
                    className={`tabular-nums py-2.5 pr-3 ${
                      bRet.tone === "up" ? "text-[#059669]" : "text-[#DC2626]"
                    }`}
                  >
                    {bRet.arrow} {bRet.text}
                  </td>
                  <td className="tabular-nums py-2.5 pr-3">
                    {p.win_rate_pct !== null ? `${p.win_rate_pct}%` : "—"}
                  </td>
                  <td className="tabular-nums py-2.5 pr-3">{p.num_trades}</td>
                  <td className="tabular-nums py-2.5 pr-3 text-[#DC2626]">
                    ▼ -{p.max_drawdown_pct}%
                  </td>
                  <td className="tabular-nums py-2.5">{p.sharpe_ratio ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="mt-4 grid gap-2.5 sm:hidden">
        {periods.map((p) => {
          const sRet = formatSignedPct(p.total_return_pct);
          const bRet = formatSignedPct(p.buy_hold_return_pct);
          return (
            <div key={p.label} className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3 text-xs">
              <p className="font-semibold text-[#0F172A]">{p.label}</p>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <span>
                  Strategy:{" "}
                  <strong className={sRet.tone === "up" ? "text-[#059669]" : "text-[#DC2626]"}>
                    {sRet.arrow} {sRet.text}
                  </strong>
                </span>
                <span>
                  Buy &amp; Hold: {bRet.arrow} {bRet.text}
                </span>
                <span>Win rate: {p.win_rate_pct !== null ? `${p.win_rate_pct}%` : "—"}</span>
                <span>Trades: {p.num_trades}</span>
                <span>Max DD: ▼ -{p.max_drawdown_pct}%</span>
                <span>Sharpe: {p.sharpe_ratio ?? "—"}</span>
              </div>
            </div>
          );
        })}
      </div>

      {backtest.recent_trades.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
            Recent Trades
          </h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {backtest.recent_trades.slice(0, 4).map((t, i) => {
              const r = formatSignedPct(t.return_pct);
              return (
                <div
                  key={i}
                  className="flex items-center justify-between rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="text-[#0F172A]">
                      {t.entry_date} → {t.exit_date || "Open"}
                    </p>
                    <p className="tabular-nums text-[#475569]">
                      {formatINR(t.entry_price)} → {t.exit_price ? formatINR(t.exit_price) : "—"}
                    </p>
                  </div>
                  <span
                    className={`tabular-nums font-semibold ${
                      r.tone === "up" ? "text-[#059669]" : "text-[#DC2626]"
                    }`}
                  >
                    {r.arrow} {r.text}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="mt-4 text-xs text-[#475569]">{backtest.warning}</p>
    </section>
  );
}
