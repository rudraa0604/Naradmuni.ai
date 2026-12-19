"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Play } from "lucide-react";
import type { TerminalMarket, TerminalTimeframe } from "./chart/chartUtils";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

interface StrategyItem {
  id: string;
  name: string;
  category: string;
  known_weaknesses: string;
}

interface BacktestReportDTO {
  strategy_name: string;
  status: string;
  available_from?: string;
  available_to?: string;
  bars_tested?: number;
  metrics: Record<string, number>;
  validation?: {
    train_70_pct: Record<string, number>;
    test_30_pct: Record<string, number>;
  };
  warnings: string[];
  disclaimer: string;
}

export function BacktestPanelTerminal({
  symbol,
  market,
  timeframe,
}: {
  symbol: string;
  market: TerminalMarket;
  timeframe: TerminalTimeframe;
}) {
  const [strategies, setStrategies] = useState<StrategyItem[]>([]);
  const [strategyId, setStrategyId] = useState("ma_crossover");
  const [years, setYears] = useState(5);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<BacktestReportDTO | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/terminal/backtest/strategies`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStrategies(d?.items || []))
      .catch(() => {});
  }, []);

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/terminal/backtest/run`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol,
          market,
          timeframe,
          years,
          strategy_id: strategyId,
          fee_pct: 0.001,
          slippage_pct: 0.0005,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        setError("Sign in to run backtests (backtest_basic flag).");
        return;
      }
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setError(b.detail || "Backtest failed.");
        return;
      }
      setReport(await res.json());
    } catch {
      setError("Network error while running backtest.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-3 p-2 text-xs text-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={strategyId}
          onChange={(e) => setStrategyId(e.target.value)}
          aria-label="Select strategy"
          className="min-h-[40px] rounded-lg border border-slate-700 bg-[#0B1220] px-2.5 text-xs text-white"
        >
          {strategies.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.category})
            </option>
          ))}
        </select>

        <select
          value={years}
          onChange={(e) => setYears(Number(e.target.value))}
          aria-label="Backtest years"
          className="min-h-[40px] rounded-lg border border-slate-700 bg-[#0B1220] px-2.5 text-xs text-white"
        >
          <option value={1}>1 Year</option>
          <option value={3}>3 Years</option>
          <option value={5}>5 Years (max)</option>
        </select>

        <button
          type="button"
          disabled={running}
          onClick={() => void handleRun()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#F5B942] px-4 font-semibold text-[#0B1220] hover:bg-amber-300 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          {running ? "Running..." : `Run on ${symbol}`}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-[#F87171]/40 bg-[#F87171]/10 p-3 text-[#F87171]">
          {error}
        </div>
      )}

      {report && (
        <div className="space-y-3 rounded-xl border border-slate-700 bg-[#0B1220] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">{report.strategy_name}</h3>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {report.bars_tested ?? 0} bars · {report.available_from?.slice(0, 10)} → {report.available_to?.slice(0, 10)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 tabular-nums">
            {[
              ["Net Return", `${report.metrics.net_return_pct ?? 0}%`],
              ["Buy & Hold", `${report.metrics.buy_and_hold_pct ?? 0}%`],
              ["Max Drawdown", `${report.metrics.max_drawdown_pct ?? 0}%`],
              ["Sharpe", `${report.metrics.sharpe ?? 0}`],
              ["Profit Factor", `${report.metrics.profit_factor ?? 0}`],
              ["Trades", `${report.metrics.trades_count ?? 0}`],
            ].map(([label, val]) => (
              <div key={label} className="rounded-lg border border-slate-800 bg-[#131C2E] p-2.5">
                <p className="text-[10px] text-slate-400">{label}</p>
                <p className="mt-0.5 text-sm font-bold text-white">{val}</p>
              </div>
            ))}
          </div>

          {report.validation && (
            <div className="grid gap-2 text-[11px] sm:grid-cols-2 tabular-nums">
              <div className="rounded-lg border border-slate-800 bg-[#131C2E] p-2.5">
                <p className="font-semibold text-slate-300">Train (70% In-Sample)</p>
                <p className="text-slate-400">
                  Return: {report.validation.train_70_pct.net_return_pct}% · Drawdown: {report.validation.train_70_pct.max_drawdown_pct}% · Trades: {report.validation.train_70_pct.trades_count}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#131C2E] p-2.5">
                <p className="font-semibold text-slate-300">Test (30% Out-of-Sample)</p>
                <p className="text-slate-400">
                  Return: {report.validation.test_30_pct.net_return_pct}% · Drawdown: {report.validation.test_30_pct.max_drawdown_pct}% · Trades: {report.validation.test_30_pct.trades_count}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-1 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
            {report.warnings.map((w, i) => (
              <p key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{w}</span>
              </p>
            ))}
          </div>
          <p className="text-[10px] text-slate-400">{report.disclaimer}</p>
        </div>
      )}
    </div>
  );
}
