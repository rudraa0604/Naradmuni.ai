"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Lock,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  ADM_DISCLAIMER,
  API_BASE,
  fmtInr,
  signalChipClass,
  terminalPrefillUrl,
  type AdmPickItem,
  type AdmTabId,
} from "./types";

function CandidateCard({ pick }: { pick: AdmPickItem }) {
  const isUp = pick.bias === "bullish";
  const opt = pick.option_setup;
  return (
    <article className="rounded-xl border border-slate-800 bg-[#0F172A] p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-sm font-extrabold text-white">{pick.symbol}</h3>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${signalChipClass(pick.signal)}`}>
              {isUp ? <TrendingUp className="h-3 w-3" /> : pick.bias === "bearish" ? <TrendingDown className="h-3 w-3" /> : null}
              {pick.signal}
            </span>
            {pick.gap_risk && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-[#F5B942]">
                <AlertTriangle className="h-3 w-3" /> Gap Risk
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">{pick.company_name} · {pick.sector}</p>
        </div>
        <div className="text-right tabular-nums">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#F5B942] bg-[#F5B942]/10 text-xs font-extrabold text-[#F5B942]">
            {Math.round(pick.score)}
          </div>
          {pick.probability_pct !== null && (
            <p className="mt-0.5 text-[10px] text-slate-400" title="Estimated setup probability from historical context (not guaranteed)">
              Est. prob: <strong className="text-slate-200">{pick.probability_pct}%</strong>
            </p>
          )}
        </div>
      </div>

      {/* Why chips */}
      <div className="flex flex-wrap gap-1">
        {(pick.reasons || []).slice(0, 4).map((r, i) => (
          <span key={i} className="rounded-md border border-slate-700 bg-[#131C2E] px-2 py-0.5 text-[10px] text-slate-200">
            <strong className="text-[#F5B942]">{r.chip}:</strong> {r.text}
          </span>
        ))}
      </div>

      {(pick.warnings || []).length > 0 && (
        <div className="rounded-lg border border-[#F87171]/40 bg-[#F87171]/10 px-2.5 py-1.5 text-[10.5px] text-[#F87171]">
          <ShieldAlert className="mr-1 inline h-3 w-3" />
          {pick.warnings.join(" · ")}
        </div>
      )}

      {/* Levels */}
      <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-[#131C2E] p-2 text-[10.5px] tabular-nums sm:grid-cols-4">
        <div>
          <span className="text-slate-400">Entry Zone</span>
          <p className="font-bold text-white">{fmtInr(pick.entry_low, 1)}–{fmtInr(pick.entry_high, 1)}</p>
        </div>
        <div>
          <span className="text-slate-400">Stop-Loss</span>
          <p className="font-bold text-[#F87171]">{fmtInr(pick.stop_loss)}</p>
        </div>
        <div>
          <span className="text-slate-400">Target</span>
          <p className="font-bold text-[#34D399]">{fmtInr(pick.target)}</p>
        </div>
        <div>
          <span className="text-slate-400">R:R / Qty</span>
          <p className="font-bold text-[#F5B942]">{pick.risk_reward ?? "—"}x · {pick.suggested_qty ?? 1}</p>
        </div>
      </div>

      {/* Educational Options CE/PE Study */}
      {opt && (
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-2 text-[10.5px]">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="font-bold text-blue-300">
              Options Study: {opt.action} · {opt.canonical} {opt.strike} {opt.option_type}
              {opt.lot_size ? ` (1 lot = ${opt.lot_size})` : ""}
            </span>
            <span className="rounded border border-blue-400/30 px-1.5 py-0.5 text-[9px] font-bold text-blue-200">
              {opt.premium_status === "CONNECTED" ? "Feed Connected" : "Premium Unavailable"}
            </span>
          </div>
          <p className="mt-0.5 text-[10px] text-slate-300">{opt.premium_note}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <span className="text-[9.5px] text-slate-500">{ADM_DISCLAIMER}</span>
        <Link
          href={terminalPrefillUrl(pick.symbol, pick.signal, pick.suggested_qty)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#F5B942] px-3 text-[11px] font-bold text-[#0B1220] hover:opacity-95"
        >
          <Send className="h-3 w-3" /> Send to paper terminal
        </Link>
      </div>
    </article>
  );
}

export function TodayTab({
  data,
  onNavigate,
  onRefresh,
  refreshing,
}: {
  data: Record<string, unknown> | null;
  onNavigate: (tab: AdmTabId) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  if (!data) return <div className="py-12 text-center text-xs text-slate-400">Loading command center...</div>;
  const market = (data.market || {}) as Record<string, unknown>;
  const cands = (data.candidates || {}) as { is_locked?: boolean; buy_count?: number; sell_count?: number; watch_count?: number; top5?: AdmPickItem[]; list_hash?: string };
  const paper = (data.paper || {}) as Record<string, number | string>;
  const sb = (data.yesterday_scoreboard || {}) as Record<string, number>;
  const alerts = (data.alerts || []) as Array<Record<string, unknown>>;
  const health = (data.health || {}) as Record<string, unknown>;

  return (
    <div className="space-y-4">
      {/* Market Status + Countdown */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0F172A] p-4">
        <div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${market.is_open ? "border-[#34D399]/50 bg-[#34D399]/15 text-[#34D399]" : "border-[#F5B942]/50 bg-[#F5B942]/15 text-[#F5B942]"}`}>
              <Clock className="h-3 w-3" /> {String(market.status_label || "Market Status")}
            </span>
            <span className="text-[11px] text-slate-400">Updated: {String(data.updated_at || "—")}</span>
          </div>
          <p className="mt-1 text-xs text-slate-300">{String(market.reason || "")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          {market.mins_to_preopen !== null && market.mins_to_preopen !== undefined && (
            <span className="rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-1">Pre-open: {String(market.mins_to_preopen)}m</span>
          )}
          {market.mins_to_open !== null && market.mins_to_open !== undefined && (
            <span className="rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-1">Open: {String(market.mins_to_open)}m</span>
          )}
          {market.mins_to_close !== null && market.mins_to_close !== undefined && (
            <span className="rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-1">Close: {String(market.mins_to_close)}m</span>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 text-xs font-semibold hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 tabular-nums">
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
          <p className="text-[10px] uppercase text-slate-400">Candidates ({cands.is_locked ? "Locked" : "Draft"})</p>
          <p className="mt-1 text-base font-extrabold text-white">
            <span className="text-[#34D399]">{cands.buy_count ?? 0}B</span> / <span className="text-[#F87171]">{cands.sell_count ?? 0}S</span> / <span className="text-[#F5B942]">{cands.watch_count ?? 0}W</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
          <p className="text-[10px] uppercase text-slate-400">Paper Equity (IN Replay)</p>
          <p className="mt-1 text-base font-extrabold text-[#F5B942]">{fmtInr(Number(paper.balance || 0), 0)}</p>
          <p className="text-[10px] text-slate-400">{paper.open_positions ?? 0} open · P&amp;L {fmtInr(Number(paper.realized_pnl || 0), 0)}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
          <p className="text-[10px] uppercase text-slate-400">Yesterday Scoreboard</p>
          <p className="mt-1 text-base font-extrabold text-white">
            <span className="text-[#34D399]">{sb.hit ?? 0} Hit</span> · <span className="text-[#F87171]">{sb.miss ?? 0} Miss</span>
          </p>
          <p className="text-[10px] text-slate-400">{sb.pending ?? 0} pending evaluation</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
          <p className="text-[10px] uppercase text-slate-400">Health &amp; Broker Feed</p>
          <p className="mt-1 text-sm font-extrabold text-white">
            {String(health.providers_total ?? 0)} providers · Option feed: {health.broker_option_feed ? "ON" : "OFF"}
          </p>
          <p className="text-[10px] text-slate-400">Unread alerts: {String(data.unread_alerts ?? 0)}</p>
        </div>
      </div>

      {/* Start Here Checklist */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
        <p className="text-xs font-bold text-[#F5B942]">Start here (Daily Routine)</p>
        <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
          <button type="button" onClick={() => onNavigate("briefing")} className="rounded-lg border border-slate-700 bg-[#131C2E] p-2 text-left hover:border-[#F5B942]">
            <strong className="text-white">1. Read Briefing</strong><p className="text-slate-400">8:00 AM setups + news</p>
          </button>
          <button type="button" onClick={() => onNavigate("briefing")} className="rounded-lg border border-slate-700 bg-[#131C2E] p-2 text-left hover:border-[#F5B942]">
            <strong className="text-white">2. Check Candidates</strong><p className="text-slate-400">Verify Entry / SL / Target</p>
          </button>
          <button type="button" onClick={() => onNavigate("paper")} className="rounded-lg border border-slate-700 bg-[#131C2E] p-2 text-left hover:border-[#F5B942]">
            <strong className="text-white">3. Paper Terminal</strong><p className="text-slate-400">Trade only in virtual wallet</p>
          </button>
          <button type="button" onClick={() => onNavigate("track")} className="rounded-lg border border-slate-700 bg-[#131C2E] p-2 text-left hover:border-[#F5B942]">
            <strong className="text-white">4. Review at Close</strong><p className="text-slate-400">Check Track Record &amp; journal</p>
          </button>
        </div>
      </div>

      {/* Top 5 Candidates + Alerts */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-2.5 lg:col-span-8">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-white">Top Candidates ({String(data.trade_date || "")})</h2>
            <button type="button" onClick={() => onNavigate("briefing")} className="inline-flex items-center gap-1 text-xs font-semibold text-[#F5B942] hover:underline">
              Full Briefing <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {(cands.top5 || []).length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 text-center text-xs text-slate-400">
              No candidates yet. Open <strong>Briefing</strong> → click <strong>Build Now</strong> (after running EOD scan in System Health).
            </div>
          ) : (
            (cands.top5 || []).map((p) => <CandidateCard key={p.id} pick={p} />)
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-white">Latest Alerts</h2>
            <button type="button" onClick={() => onNavigate("alerts")} className="text-[11px] font-semibold text-[#F5B942] hover:underline">View all</button>
          </div>
          <div className="mt-2.5 space-y-2">
            {alerts.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">No alerts yet. Pattern &amp; intraday option alerts appear here automatically.</p>
            ) : (
              alerts.map((a) => (
                <div key={String(a.id)} className="rounded-lg border border-slate-800 bg-[#131C2E] p-2 text-[11px]">
                  <p className={`font-bold ${a.severity === "green" ? "text-[#34D399]" : a.severity === "red" ? "text-[#F87171]" : "text-[#F5B942]"}`}>
                    {String(a.title)}
                  </p>
                  <p className="mt-0.5 text-slate-300">{String(a.message)}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BriefingTab({
  data,
  onReload,
}: {
  data: Record<string, unknown> | null;
  onReload: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [intradayRes, setIntradayRes] = useState<Record<string, unknown> | null>(null);

  if (!data) return <div className="py-12 text-center text-xs text-slate-400">Loading pre-market briefing...</div>;
  const candidates = (data.candidates || []) as AdmPickItem[];
  const isLocked = Boolean(data.is_locked) && candidates.length > 0;
  const gap = (data.gap_info || {}) as Record<string, Record<string, unknown>>;
  const notes = (data.post_lock_notes || []) as Array<Record<string, string>>;
  const setups = (data.close_setups || []) as Array<Record<string, unknown>>;
  const idxMeta = (data.index_options_meta || []) as Array<Record<string, unknown>>;

  const postAction = async (path: string, label: string, body?: unknown) => {
    setBusy(label);
    setMsg(null);
    try {
      const r = await fetch(`${API_BASE}${path}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await r.json();
      if (!r.ok) setMsg(d?.detail || `${label} failed.`);
      else {
        if (path.includes("intraday/check")) setIntradayRes(d);
        setMsg(d?.reason ? String(d.reason) : `${label} completed.`);
        onReload();
      }
    } finally {
      setBusy(null);
    }
  };

  const indexSetups = (intradayRes?.index_option_setups || []) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-4">
      {/* Actions Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#0F172A] p-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-extrabold text-white">Pre-Market Briefing ({String(data.trade_date || "")})</h2>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${isLocked ? "border-[#34D399]/50 bg-[#34D399]/15 text-[#34D399]" : "border-[#F5B942]/50 bg-[#F5B942]/15 text-[#F5B942]"}`}>
              {isLocked ? <Lock className="h-3 w-3" /> : <Activity className="h-3 w-3" />}
              {isLocked ? "LOCKED (Immutable)" : "DRAFT"}
            </span>
          </div>
          {data.list_hash ? (
            <p className="mt-0.5 text-[10px] text-slate-400">SHA-256: {String(data.list_hash).slice(0, 20)}…</p>
          ) : (
            <p className="mt-0.5 text-[11px] text-slate-400">{ADM_DISCLAIMER}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null || isLocked}
            onClick={() => void postAction("/admin/briefing/build", "Build Candidates")}
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-700 bg-[#131C2E] px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5 text-[#F5B942]" /> {busy === "Build Candidates" ? "Building..." : "Build Now"}
          </button>
          <button
            type="button"
            disabled={busy !== null || isLocked}
            onClick={() => void postAction("/admin/briefing/lock", "Lock List")}
            className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#F5B942] px-3 text-xs font-bold text-[#0B1220] disabled:opacity-40"
          >
            <Lock className="h-3.5 w-3.5" /> {busy === "Lock List" ? "Locking..." : isLocked ? "Locked" : "Lock Today's List"}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void postAction("/admin/intraday/check", "Intraday Check")}
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#34D399]/50 bg-[#34D399]/15 px-3 text-xs font-bold text-[#34D399] hover:bg-[#34D399]/25 disabled:opacity-40"
          >
            <Activity className="h-3.5 w-3.5" /> {busy === "Intraday Check" ? "Checking..." : "Run Intraday & Option Check"}
          </button>
        </div>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-xl border border-[#34D399]/40 bg-[#34D399]/10 px-3 py-2 text-xs text-[#34D399]">
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
      )}

      {/* Gap Indicator & Index Lot Reference */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs">
          <p className="text-[10px] uppercase text-slate-400">GIFT Nifty Gap</p>
          <p className="mt-1 font-bold text-[#F5B942]">{String(gap.gift_nifty?.status || "not available")}</p>
          <p className="text-[10px] text-slate-400">{String(gap.gift_nifty?.note || "")}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs tabular-nums">
          <p className="text-[10px] uppercase text-slate-400">NIFTY 50 Last Close</p>
          <p className="mt-1 text-base font-extrabold text-white">{gap.nifty?.available ? fmtInr(Number(gap.nifty.close)) : "Not available"}</p>
          <p className="text-[10px] text-slate-400">{gap.nifty?.available ? `${String(gap.nifty.change_pct)}% · Trend: ${String(gap.nifty.trend)}` : ""}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs tabular-nums">
          <p className="text-[10px] uppercase text-slate-400">BANK NIFTY Last Close</p>
          <p className="mt-1 text-base font-extrabold text-white">{gap.banknifty?.available ? fmtInr(Number(gap.banknifty.close)) : "Not available"}</p>
          <p className="text-[10px] text-slate-400">{gap.banknifty?.available ? `${String(gap.banknifty.change_pct)}% · Trend: ${String(gap.banknifty.trend)}` : ""}</p>
        </div>
      </div>

      {/* Intraday Live Options CE/PE Setups (when run) */}
      {indexSetups.length > 0 && (
        <section className="rounded-xl border border-blue-500/40 bg-blue-500/10 p-3 space-y-2">
          <h3 className="text-xs font-extrabold text-blue-300">Live Intraday 15m Index Option Setups (Paper Study Only)</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {indexSetups.map((s, idx) => {
              const opt = s.option_setup as Record<string, unknown> | undefined;
              return (
                <div key={idx} className="rounded-lg border border-slate-700 bg-[#0F172A] p-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{String(s.symbol)} · {String(s.pattern)}</span>
                    <span className={`font-bold ${s.direction === "bullish" ? "text-[#34D399]" : "text-[#F87171]"}`}>
                      {opt ? `${String(opt.action)} ${String(opt.strike)} ${String(opt.option_type)}` : String(s.direction)}
                    </span>
                  </div>
                  <p className="mt-1 tabular-nums text-[11px] text-slate-300">
                    Spot {fmtInr(Number(s.spot))} | Entry {fmtInr(Number(s.entry_low))}–{fmtInr(Number(s.entry_high))} | SL {fmtInr(Number(s.stop_loss))} | Target {fmtInr(Number(s.target))}
                  </p>
                  {opt && <p className="mt-0.5 text-[10px] text-slate-400">{String(opt.premium_note || "")}</p>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Official Index Lot Meta */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0F172A] px-3 py-2 text-[11px]">
        <span className="mr-1 font-bold text-[#F5B942]">Index Options Lot Sizes:</span>
        {idxMeta.map((m) => (
          <span key={String(m.canonical)} className="rounded border border-slate-700 bg-[#131C2E] px-2 py-0.5 text-slate-200">
            {String(m.canonical)}: <strong>{String(m.lot_size)}</strong> (step {String(m.strike_step)})
          </span>
        ))}
        <span className="ml-auto text-[10px] text-slate-400">
          Broker Option Feed: {data.broker_option_feed ? "Connected" : "Not connected (no fake premiums)"}
        </span>
      </div>

      {/* Candidate List */}
      <section className="space-y-2.5">
        <h3 className="text-sm font-extrabold text-white">Ranked Candidates ({candidates.length})</h3>
        {candidates.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-[#0F172A] p-6 text-center text-xs text-slate-400">
            No candidates built yet. First run <strong>adm_eod_scan</strong> in System Health, then click <strong>Build Now</strong>.
          </p>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {candidates.map((p) => <CandidateCard key={p.id} pick={p} />)}
          </div>
        )}
      </section>

      {/* Post-lock notes */}
      {isLocked && (
        <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 space-y-2">
          <h3 className="text-xs font-extrabold text-[#F5B942]">Update After Lock (Original list stays untouched)</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!note.trim()) return;
              void postAction("/admin/briefing/note", "Add Note", { trade_date: data.trade_date, note });
              setNote("");
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add post-lock market update or news note..."
              className="flex-1 rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 text-xs text-white"
            />
            <button type="submit" className="rounded-lg bg-[#F5B942] px-3 py-1.5 text-xs font-bold text-[#0B1220]">Append</button>
          </form>
          {notes.map((n, i) => (
            <div key={i} className="rounded border border-slate-800 bg-[#131C2E] px-2.5 py-1.5 text-[11px] text-slate-300">
              <span className="text-slate-500">{n.at} · {n.author}:</span> {n.note}
            </div>
          ))}
        </section>
      )}

      {/* Yesterday's Close Pattern Setups */}
      {setups.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
            <h3 className="text-xs font-extrabold text-white">Latest Close Candlestick &amp; Chart Setups ({setups.length})</h3>
            <p className="text-[10px] text-slate-400">
              Bullish (Call/Long): SL niche, Target upar · Bearish (Put/Short): <strong className="text-slate-300">Spot SL upar, Spot Target niche</strong> (PE premium par SL hamesha buy premium se niche hota hai).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-[10.5px] text-slate-400">
                  <th className="py-1.5 pr-2">Symbol</th>
                  <th className="py-1.5 pr-2">Pattern</th>
                  <th className="py-1.5 pr-2">Bias (Side)</th>
                  <th className="py-1.5 pr-2">Spot Close</th>
                  <th className="py-1.5 pr-2">Spot Stop-Loss</th>
                  <th className="py-1.5 pr-2">Spot Target</th>
                  <th className="py-1.5">Context</th>
                </tr>
              </thead>
              <tbody>
                {setups.map((s, i) => {
                  const isBull = s.direction === "bullish";
                  return (
                    <tr key={i} className="border-b border-slate-800/60">
                      <td className="py-1.5 pr-2 font-bold text-white">{String(s.symbol)}</td>
                      <td className="py-1.5 pr-2">{String(s.pattern_name)}</td>
                      <td className={`py-1.5 pr-2 font-bold ${isBull ? "text-[#34D399]" : "text-[#F87171]"}`}>
                        {isBull ? "▲ bullish (Call/Long)" : "▼ bearish (Put/Short)"}
                      </td>
                      <td className="py-1.5 pr-2 text-slate-200">{fmtInr(Number(s.close_price))}</td>
                      <td className="py-1.5 pr-2 font-semibold text-[#F87171]">
                        SL {fmtInr(Number(s.stop_loss))} {isBull ? "↓" : "↑"}
                      </td>
                      <td className="py-1.5 pr-2 font-semibold text-[#34D399]">
                        Tgt {fmtInr(Number(s.target))} {isBull ? "↑" : "↓"}
                      </td>
                      <td className="py-1.5 text-[10.5px] text-slate-400">{String(s.at_level || s.trend_context || "—")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
