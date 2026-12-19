"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Calculator, Play } from "lucide-react";
import type { TerminalMarket, TerminalTimeframe } from "./chart/chartUtils";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

export function RiskCalculatorTab() {
  const [capital, setCapital] = useState(100000);
  const [riskPct, setRiskPct] = useState(1.0);
  const [entry, setEntry] = useState(2500);
  const [sl, setSl] = useState(2450);
  const [target, setTarget] = useState(2600);
  const [lotSize, setLotSize] = useState(1);
  const [result, setResult] = useState<{
    position_size_units: number;
    lots: number;
    capital_required: number;
    potential_loss: number;
    potential_reward: number;
    risk_reward_ratio: number;
    risk_level: string;
    warnings: string[];
    disclaimer: string;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleCalc = async () => {
    setErr(null);
    const res = await fetch(`${API_BASE}/terminal/tools/risk/calculate`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        capital,
        risk_per_trade_pct: riskPct,
        entry_price: entry,
        stop_loss_price: sl,
        target_price: target,
        lot_size: lotSize,
      }),
    });
    if (!res.ok) {
      setErr("Check values and try again.");
      return;
    }
    setResult(await res.json());
  };

  return (
    <div className="space-y-3 p-2 text-xs text-slate-200">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Capital", capital, setCapital],
          ["Risk %", riskPct, setRiskPct],
          ["Entry", entry, setEntry],
          ["Stop-Loss Ref", sl, setSl],
          ["Target Ref", target, setTarget],
          ["Lot Size", lotSize, setLotSize],
        ].map(([label, val, setter]) => (
          <label key={label as string} className="space-y-1">
            <span className="text-[11px] text-slate-400">{label as string}</span>
            <input
              type="number"
              step="any"
              value={val as number}
              onChange={(e) => (setter as (n: number) => void)(Number(e.target.value))}
              className="min-h-[40px] w-full rounded-lg border border-slate-700 bg-[#0B1220] px-2.5 text-xs text-white tabular-nums"
            />
          </label>
        ))}
      </div>

      <button
        type="button"
        onClick={() => void handleCalc()}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#F5B942] px-4 font-semibold text-[#0B1220] hover:bg-amber-300"
      >
        <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
        Calculate Risk
      </button>

      {err && <p className="text-[#F87171]">{err}</p>}

      {result && (
        <div className="space-y-2 rounded-xl border border-slate-700 bg-[#0B1220] p-3 tabular-nums">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg bg-[#131C2E] p-2">
              <p className="text-[10px] text-slate-400">Position Units</p>
              <p className="text-sm font-bold text-white">{result.position_size_units} ({result.lots} lots)</p>
            </div>
            <div className="rounded-lg bg-[#131C2E] p-2">
              <p className="text-[10px] text-slate-400">Potential Loss</p>
              <p className="text-sm font-bold text-[#F87171]">-{result.potential_loss}</p>
            </div>
            <div className="rounded-lg bg-[#131C2E] p-2">
              <p className="text-[10px] text-slate-400">Potential Reward</p>
              <p className="text-sm font-bold text-[#34D399]">+{result.potential_reward}</p>
            </div>
            <div className="rounded-lg bg-[#131C2E] p-2">
              <p className="text-[10px] text-slate-400">R/R · Risk Level</p>
              <p className="text-sm font-bold text-[#F5B942]">
                {result.risk_reward_ratio} · {result.risk_level}
              </p>
            </div>
          </div>
          {result.warnings.map((w, i) => (
            <p key={i} className="flex items-start gap-1.5 text-[11px] text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {w}
            </p>
          ))}
          <p className="text-[10px] text-slate-400">{result.disclaimer}</p>
        </div>
      )}
    </div>
  );
}

export function ScannerTab({
  market,
  timeframe,
  onSelectSymbol,
}: {
  market: TerminalMarket;
  timeframe: TerminalTimeframe;
  onSelectSymbol: (sym: string) => void;
}) {
  const [condition, setCondition] = useState("rsi_above");
  const [threshold, setThreshold] = useState(55);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hits, setHits] = useState<{ symbol: string; price: number; currency: string; matched_reasons: string[]; source: string; data_state: string }[]>([]);
  const [scanned, setScanned] = useState<number | null>(null);

  const runScan = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/terminal/tools/scanner/run`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          market,
          timeframe,
          logic: "AND",
          conditions: [{ type: condition, value: threshold }],
        }),
      });
      if (res.status === 401 || res.status === 403) {
        setError("Sign in to use the on-demand scanner.");
        return;
      }
      if (!res.ok) {
        setError("Scanner failed or rate limit reached (10/min).");
        return;
      }
      const data = await res.json();
      setHits(data.items || []);
      setScanned(data.scanned_count ?? 0);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3 p-2 text-xs text-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={condition}
          onChange={(e) => setCondition(e.target.value)}
          aria-label="Scanner condition"
          className="min-h-[40px] rounded-lg border border-slate-700 bg-[#0B1220] px-2.5 text-xs text-white"
        >
          <option value="rsi_above">RSI Above</option>
          <option value="rsi_below">RSI Below</option>
          <option value="ema_cross_up">EMA20 Cross Up</option>
          <option value="volume_spike">Volume Spike (RVOL)</option>
          <option value="breakout">20-bar Breakout</option>
          <option value="bullish_pattern">Bullish Candle Pattern</option>
          <option value="bearish_pattern">Bearish Candle Pattern</option>
        </select>

        {(condition === "rsi_above" || condition === "rsi_below" || condition === "volume_spike") && (
          <input
            type="number"
            step="any"
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            aria-label="Scanner threshold"
            className="min-h-[40px] w-20 rounded-lg border border-slate-700 bg-[#0B1220] px-2.5 text-xs text-white tabular-nums"
          />
        )}

        <button
          type="button"
          disabled={loading}
          onClick={() => void runScan()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#F5B942] px-4 font-semibold text-[#0B1220] hover:bg-amber-300 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          {loading ? "Scanning..." : `Scan ${market}`}
        </button>

        {scanned !== null && (
          <span className="text-[11px] text-slate-400">
            Scanned {scanned} symbols · {hits.length} matches
          </span>
        )}
      </div>

      {error && <p className="text-[#F87171]">{error}</p>}

      {hits.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {hits.map((h) => (
            <button
              key={h.symbol}
              type="button"
              onClick={() => onSelectSymbol(h.symbol)}
              className="rounded-xl border border-slate-700 bg-[#0B1220] p-3 text-left hover:border-[#F5B942]/60"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">{h.symbol}</span>
                <span className="font-semibold text-[#F5B942] tabular-nums">
                  {h.price} {h.currency}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-300">{h.matched_reasons.join(" · ")}</p>
              <p className="mt-1 text-[10px] text-slate-400">
                {h.source} ({h.data_state})
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function WatchlistLinkTab() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs text-slate-300">
      <span>Your saved per-user Watchlist is available across Search, Live Market, and Terminal.</span>
      <Link
        href="/watchlist"
        className="inline-flex min-h-[36px] items-center rounded-lg border border-[#F5B942]/40 bg-[#0B1220] px-3 font-semibold text-[#F5B942] hover:bg-slate-800"
      >
        Open Saved Watchlist
      </Link>
    </div>
  );
}
