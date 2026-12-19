"use client";

import { useState } from "react";
import { AlertTriangle, Bell, BookOpen, HelpCircle, Sparkles } from "lucide-react";

export interface IntelligenceReportDTO {
  symbol: string;
  market: string;
  timeframe: string;
  label: "Bullish" | "Bearish" | "Neutral";
  marker: "▲" | "▼" | "–";
  status: string;
  score: number;
  trend: { state: string; rule: string };
  momentum: string;
  volatility: string;
  latest_pattern: { pattern: string; direction: string; status: string; meaning: string; trend_context: string } | null;
  supporting_indicators: { name: string; value: number; timestamp: string | null }[];
  conflicting_signals: string[];
  levels: {
    support: number[];
    resistance: number[];
    pivots: Record<string, number>;
    invalidation_price?: number;
  };
  invalidation: string;
  why_signal: string[];
  data_status: {
    source: string;
    data_state: string;
    as_of: string;
    switched_from?: string | null;
    incomplete: boolean;
  };
  trade_levels?: {
    entry_zone: [number, number];
    stop_loss_ref: number;
    target_ref: number;
    risk_reward: number;
    note: string;
  };
  disclaimer: string;
}

export interface AlertItemDTO {
  id: number;
  symbol: string;
  timeframe: string;
  label: string;
  status: string;
  title: string;
  message: string;
  source: string;
  created_at: string;
}

export interface LearnItemDTO {
  key: string;
  title: string;
  category: string;
  what_it_is: string;
  formula_idea: string;
  how_to_read: string;
  common_mistakes: string;
  example: string;
}

interface IntelligencePanelProps {
  report: IntelligenceReportDTO | null;
  alerts: AlertItemDTO[];
  learnItems: LearnItemDTO[];
}

export function IntelligencePanel({ report, alerts, learnItems }: IntelligencePanelProps) {
  const [tab, setTab] = useState<"signal" | "alerts" | "learn">("signal");
  const [showWhy, setShowWhy] = useState(false);

  const labelTone =
    report?.label === "Bullish"
      ? "border-[#34D399]/40 bg-[#34D399]/15 text-[#34D399]"
      : report?.label === "Bearish"
      ? "border-[#F87171]/40 bg-[#F87171]/15 text-[#F87171]"
      : "border-slate-600 bg-slate-800 text-[#94A3B8]";

  return (
    <div className="space-y-3 text-xs">
      {/* Sub-tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-[#0B1220] p-1">
        {[
          { id: "signal", label: "Signal", icon: Sparkles },
          { id: "alerts", label: `Alerts (${alerts.length})`, icon: Bell },
          { id: "learn", label: "Learn", icon: BookOpen },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id as "signal" | "alerts" | "learn")}
            className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition ${
              tab === id ? "bg-[#F5B942] text-[#0B1220]" : "text-slate-300 hover:bg-slate-800"
            }`}
          >
            <Icon className="h-3 w-3" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === "signal" && (
        <>
          {!report ? (
            <div className="rounded-lg border border-slate-700/70 bg-[#0B1220] p-3 text-slate-400">
              Loading rule-based intelligence...
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Main signal + status */}
              <div className="rounded-lg border border-slate-700/70 bg-[#0B1220] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${labelTone}`}>
                    {report.marker} {report.label}
                  </span>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                    {report.status}
                  </span>
                </div>

                <div className="mt-2.5 space-y-1 text-[11px] text-slate-300">
                  <p>
                    Trend: <strong className="text-white">{report.trend.state}</strong>
                  </p>
                  <p>
                    Momentum: <strong className="text-white">{report.momentum}</strong>
                  </p>
                  <p>
                    Volatility: <strong className="text-white">{report.volatility}</strong>
                  </p>
                </div>

                <p className="mt-2 border-t border-slate-800 pt-2 text-[11px] text-slate-300">
                  {report.invalidation}
                </p>

                <button
                  type="button"
                  onClick={() => setShowWhy((v) => !v)}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#F5B942] hover:underline"
                >
                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  {showWhy ? "Hide why this signal" : "Why this signal?"}
                </button>

                {showWhy && (
                  <ul className="mt-2 space-y-1 rounded border border-slate-800 bg-[#131C2E] p-2 text-[11px] text-slate-300">
                    {report.why_signal.map((line, i) => (
                      <li key={i}>• {line}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Conflicting signals shown honestly */}
              {report.conflicting_signals.length > 0 && (
                <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-[11px] text-amber-200">
                  <p className="flex items-center gap-1 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Conflicting Signals
                  </p>
                  {report.conflicting_signals.map((c, i) => (
                    <p key={i} className="mt-1">• {c}</p>
                  ))}
                </div>
              )}

              {/* Levels */}
              <div className="rounded-lg border border-slate-700/70 bg-[#0B1220] p-3 text-[11px] tabular-nums">
                <p className="font-semibold text-white">Key Levels</p>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-400">Support</span>
                    <p className="font-semibold text-[#34D399]">
                      {report.levels.support.length ? report.levels.support.join(", ") : "—"}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Resistance</span>
                    <p className="font-semibold text-[#F87171]">
                      {report.levels.resistance.length ? report.levels.resistance.join(", ") : "—"}
                    </p>
                  </div>
                </div>
                {report.levels.pivots?.P && (
                  <p className="mt-1.5 text-[10px] text-slate-400">
                    Pivot P: {report.levels.pivots.P} · R1: {report.levels.pivots.R1} · S1: {report.levels.pivots.S1}
                  </p>
                )}
              </div>

              {/* Admin / flag-gated Trade Levels block (rendered ONLY when backend includes it) */}
              {report.trade_levels && (
                <div className="rounded-lg border border-[#F5B942]/40 bg-[#F5B942]/10 p-3 text-[11px] tabular-nums">
                  <p className="font-bold text-[#F5B942]">Admin Reference Levels</p>
                  <p className="mt-1 text-slate-200">
                    Entry zone: {report.trade_levels.entry_zone[0]} – {report.trade_levels.entry_zone[1]}
                  </p>
                  <p className="text-slate-200">Stop-loss ref: {report.trade_levels.stop_loss_ref}</p>
                  <p className="text-slate-200">Target ref: {report.trade_levels.target_ref}</p>
                  <p className="text-slate-200">R/R ratio: {report.trade_levels.risk_reward}</p>
                  <p className="mt-1 text-[10px] text-slate-400">{report.trade_levels.note}</p>
                </div>
              )}

              {/* Data status */}
              <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5 text-[10px] text-slate-400">
                Source: <strong className="text-slate-200">{report.data_status.source}</strong> ({report.data_status.data_state})
                {report.data_status.switched_from ? ` · Fallback from ${report.data_status.switched_from}` : ""}
                {report.data_status.incomplete ? " · Analysis incomplete" : ""}
              </div>
            </div>
          )}
        </>
      )}

      {tab === "alerts" && (
        <div aria-live="polite" className="max-h-72 space-y-2 overflow-y-auto">
          {alerts.length === 0 ? (
            <p className="rounded-lg border border-slate-800 bg-[#0B1220] p-3 text-[11px] text-slate-400">
              No confirmed closed-candle alerts recorded yet.
            </p>
          ) : (
            alerts.map((a) => (
              <div key={a.id} className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5 text-[11px]">
                <p className="font-semibold text-white">{a.title}</p>
                <p className="mt-1 text-slate-400">{a.message}</p>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "learn" && (
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {learnItems.map((item) => (
            <div key={item.key} className="rounded-lg border border-slate-800 bg-[#0B1220] p-3 text-[11px]">
              <p className="font-bold text-white">
                {item.title} <span className="font-normal text-[#F5B942]">({item.category})</span>
              </p>
              <p className="mt-1 text-slate-300">{item.what_it_is}</p>
              <p className="mt-1 text-slate-400"><strong>Formula idea:</strong> {item.formula_idea}</p>
              <p className="mt-1 text-slate-400"><strong>How to read:</strong> {item.how_to_read}</p>
              <p className="mt-1 text-amber-300/90"><strong>Common mistake:</strong> {item.common_mistakes}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
