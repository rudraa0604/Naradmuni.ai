"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, Play, Trash2 } from "lucide-react";
import { API_BASE, fmtInr } from "./types";

export function PaperWindowTab({ data, onReload }: { data: Record<string, unknown> | null; onReload: () => void }) {
  const [sym, setSym] = useState("NIFTY");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [why, setWhy] = useState("");
  const [expected, setExpected] = useState("");
  const [emotion, setEmotion] = useState("Calm");

  if (!data) return <div className="py-12 text-center text-xs text-slate-400">Loading paper trading window...</div>;
  const wallet = (data.wallet || {}) as Record<string, unknown>;
  const analytics = (data.analytics || {}) as Record<string, unknown>;
  const positions = (data.positions || []) as Array<Record<string, unknown>>;
  const journal = (data.journal || []) as Array<Record<string, unknown>>;
  const weekly = (data.weekly_summary || {}) as Record<string, unknown>;

  const submitJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch(`${API_BASE}/admin/journal`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol: sym, side, why_entered: why, expected, emotion_tag: emotion }),
    });
    setWhy("");
    setExpected("");
    onReload();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <div>
          <h2 className="text-sm font-extrabold text-white">Paper Trading Window (Reads Terminal Engine Directly)</h2>
          <p className="text-xs text-slate-400">Balance: <strong className="text-[#F5B942]">{fmtInr(Number(wallet.balance || 0))}</strong> · Win Rate: {String(analytics.win_rate_pct ?? 0)}% · Realized P&amp;L: {fmtInr(Number(analytics.realized_pnl || 0))}</p>
        </div>
        <Link href="/paper" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#F5B942] px-3 text-xs font-bold text-[#0B1220]">
          Open Full Paper Hub <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3 text-xs text-blue-200">
        <strong>Weekly Review Summary:</strong> {String(weekly.summary_text || "")}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={(e) => void submitJournal(e)} className="space-y-2.5 rounded-xl border border-slate-800 bg-[#0F172A] p-4 text-xs">
          <h3 className="text-sm font-extrabold text-[#F5B942]">Add Trade Journal Entry</h3>
          <div className="grid grid-cols-3 gap-2">
            <input value={sym} onChange={(e) => setSym(e.target.value.toUpperCase())} placeholder="Symbol" className="rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-2 text-white" />
            <select value={side} onChange={(e) => setSide(e.target.value as "BUY" | "SELL")} className="rounded-lg border border-slate-700 bg-[#131C2E] px-2 py-2 text-white">
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
            </select>
            <input value={emotion} onChange={(e) => setEmotion(e.target.value)} placeholder="Emotion tag" className="rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-2 text-white" />
          </div>
          <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why I entered..." className="w-full rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-2 text-white" />
          <input value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="What I expected..." className="w-full rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-2 text-white" />
          <button type="submit" className="h-9 rounded-lg bg-[#F5B942] px-4 font-bold text-[#0B1220]">Save Journal Entry</button>
        </form>

        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4 text-xs">
          <h3 className="mb-2 text-sm font-extrabold text-white">Open Terminal Positions ({positions.length})</h3>
          {positions.length === 0 ? <p className="text-slate-400">No open positions right now.</p> : positions.map((p) => (
            <div key={String(p.id)} className="flex justify-between border-b border-slate-800 py-1.5 tabular-nums">
              <span className="font-bold text-white">{String(p.symbol)} ({String(p.qty)})</span>
              <span className="text-slate-300">Avg {fmtInr(Number(p.avg_price))}</span>
            </div>
          ))}
          <h3 className="mt-4 mb-2 text-sm font-extrabold text-white">Journal Entries ({journal.length})</h3>
          {journal.slice(0, 6).map((j) => (
            <div key={String(j.id)} className="mb-1.5 rounded border border-slate-800 bg-[#131C2E] p-2">
              <strong className="text-[#F5B942]">{String(j.symbol)} {String(j.side)}</strong> · {String(j.emotion_tag || "")}
              <p className="text-slate-300">{String(j.why_entered || "")}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AlertsTab({ data, onReload }: { data: Record<string, unknown> | null; onReload: () => void }) {
  const [symbol, setSymbol] = useState("");
  const [ruleType, setRuleType] = useState("pattern");
  const [threshold, setThreshold] = useState("");

  if (!data) return <div className="py-12 text-center text-xs text-slate-400">Loading alerts &amp; watchlists...</div>;
  const alerts = (data.alerts || []) as Array<Record<string, unknown>>;
  const rules = (data.rules || []) as Array<Record<string, unknown>>;

  const addRule = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch(`${API_BASE}/admin/alerts/rules`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol: symbol || null, rule_type: ruleType, threshold: threshold ? Number(threshold) : null }),
    });
    setSymbol("");
    setThreshold("");
    onReload();
  };

  const delRule = async (id: number) => {
    await fetch(`${API_BASE}/admin/alerts/rules/${id}`, { method: "DELETE", credentials: "include" });
    onReload();
  };

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => void addRule(e)} className="flex flex-wrap gap-2 rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs">
        <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="Symbol (opt)" className="w-32 rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 text-white" />
        <select value={ruleType} onChange={(e) => setRuleType(e.target.value)} className="rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 text-white">
          <option value="pattern">Pattern Alert</option>
          <option value="price_above">Price Above</option>
          <option value="price_below">Price Below</option>
          <option value="news_type">News Catalyst</option>
          <option value="candidate">Candidate Added</option>
        </select>
        <input value={threshold} onChange={(e) => setThreshold(e.target.value)} placeholder="Level (opt)" type="number" step="any" className="w-28 rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 text-white" />
        <button type="submit" className="rounded-lg bg-[#F5B942] px-3 py-1.5 font-bold text-[#0B1220]">Add Rule</button>
      </form>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-extrabold text-white">Alert Feed ({alerts.length})</h3>
            <button type="button" onClick={() => void fetch(`${API_BASE}/admin/alerts/read-all`, { method: "POST", credentials: "include" }).then(onReload)} className="text-[11px] font-bold text-[#F5B942] hover:underline">Mark all read</button>
          </div>
          <div className="space-y-2 max-h-[420px] overflow-y-auto">
            {alerts.length === 0 ? <p className="text-slate-400">No alerts yet.</p> : alerts.map((a) => (
              <div key={String(a.id)} className="rounded-lg border border-slate-800 bg-[#131C2E] p-2.5">
                <p className={`font-bold ${a.severity === "green" ? "text-[#34D399]" : a.severity === "red" ? "text-[#F87171]" : "text-[#F5B942]"}`}>{String(a.title)}</p>
                <p className="mt-0.5 text-slate-300">{String(a.message)}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs">
          <h3 className="mb-2 font-extrabold text-white">Active Rules ({rules.length})</h3>
          {rules.length === 0 ? <p className="text-slate-400">No custom alert rules yet.</p> : rules.map((r) => (
            <div key={String(r.id)} className="flex items-center justify-between border-b border-slate-800 py-2">
              <span className="text-slate-200">{String(r.symbol || "ALL")} · {String(r.rule_type)} {r.threshold ? `@ ${String(r.threshold)}` : ""}</span>
              <button type="button" onClick={() => void delRule(Number(r.id))} className="text-[#F87171] hover:underline"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function HealthTab({ data, onReload }: { data: Record<string, unknown> | null; onReload: () => void }) {
  const [busyJob, setBusyJob] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  if (!data) return <div className="py-12 text-center text-xs text-slate-400">Loading system health...</div>;
  const jobs = (data.jobs || []) as Array<Record<string, unknown>>;
  const providers = ((data.providers as Record<string, unknown> | undefined)?.providers || []) as Array<Record<string, unknown>>;

  const runJob = async (id: string) => {
    setBusyJob(id);
    setMsg(null);
    try {
      const r = await fetch(`${API_BASE}/admin/jobs/${id}/run`, { method: "POST", credentials: "include" });
      const d = await r.json();
      setMsg(`${id}: ${d.status || "done"} (${d.duration_ms ?? 0}ms)`);
      onReload();
    } finally {
      setBusyJob(null);
    }
  };

  return (
    <div className="space-y-4">
      {msg && <div className="rounded-xl border border-[#34D399]/40 bg-[#34D399]/10 px-3 py-2 text-xs text-[#34D399]">{msg}</div>}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
        <h3 className="mb-2 text-xs font-extrabold text-[#F5B942]">Scheduled Jobs (Run Now / Catch-Up)</h3>
        <div className="space-y-2 text-xs">
          {jobs.map((j) => {
            const lr = j.last_run as Record<string, unknown> | null;
            return (
              <div key={String(j.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#131C2E] p-2.5">
                <div>
                  <p className="font-bold text-white">{String(j.id)} <span className="font-normal text-slate-400">· {String(j.schedule_ist)}</span></p>
                  <p className="text-[11px] text-slate-400">{String(j.desc)} {lr ? `| Last: ${String(lr.status)} (${String(lr.duration_ms ?? 0)}ms)` : ""}</p>
                </div>
                <button type="button" disabled={busyJob !== null} onClick={() => void runJob(String(j.id))} className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#F5B942] px-3 text-[11px] font-bold text-[#0B1220] disabled:opacity-40">
                  <Play className="h-3 w-3" /> {busyJob === j.id ? "Running..." : "Run job now"}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
        <h3 className="mb-2 text-xs font-extrabold text-white">Market Data Providers (No Keys Shown)</h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {providers.map((p) => (
            <div key={String(p.name)} className="rounded-lg border border-slate-800 bg-[#131C2E] p-2.5">
              <div className="flex justify-between">
                <strong className="text-white">{String(p.name)}</strong>
                <span className={p.status === "ok" || p.configured ? "text-[#34D399]" : "text-slate-400"}>{String(p.status || "idle")}</span>
              </div>
              <p className="text-[10.5px] text-slate-400">Configured: {p.configured ? "Yes" : "No"}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ControlsTab({ data, onReload }: { data: Record<string, unknown> | null; onReload: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  if (!data) return <div className="py-12 text-center text-xs text-slate-400">Loading controls...</div>;
  const settings = (data.settings || {}) as Record<string, unknown>;
  const logs = (data.audit_logs || []) as Array<Record<string, unknown>>;

  const saveField = async (updates: Record<string, unknown>) => {
    const r = await fetch(`${API_BASE}/admin/controls/settings`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updates }),
    });
    if (r.ok) {
      setMsg("Settings saved.");
      onReload();
    }
  };

  return (
    <div className="space-y-4">
      {msg && <div className="rounded-xl border border-[#34D399]/40 bg-[#34D399]/10 px-3 py-2 text-xs text-[#34D399]">{msg}</div>}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0F172A] p-4 text-xs">
          <h3 className="text-sm font-extrabold text-[#F5B942]">Rules &amp; Thresholds</h3>
          <p className="text-slate-300">Paper Capital: <strong>{fmtInr(Number(settings.paper_capital || 1000000), 0)}</strong> · Risk/Trade: <strong>{String(settings.risk_pct ?? 1)}%</strong></p>
          <p className="text-slate-300">BUY/SELL Score Threshold: <strong>{String(settings.score_threshold ?? 70)}</strong> · Lock Time: <strong>{String(settings.lock_time_ist || "08:30")} IST</strong></p>
          <p className="text-slate-300">Min Liquidity: <strong>₹{String(settings.min_liquidity_cr ?? 5)} Cr</strong> · News Retention: <strong>{String(settings.news_retention_days ?? 180)} days</strong></p>
          <button type="button" onClick={() => void saveField({ mfa_confirmed: !settings.mfa_confirmed })} className="mt-2 rounded-lg border border-slate-700 bg-[#131C2E] px-3 py-1.5 font-semibold text-white hover:border-[#F5B942]">
            {settings.mfa_confirmed ? "2FA Confirmed ✓ (Click to reset)" : "Mark 2FA / MFA Enabled"}
          </button>
        </div>

        <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0F172A] p-4 text-xs">
          <h3 className="text-sm font-extrabold text-white">Export Admin Data</h3>
          <div className="flex flex-wrap gap-2">
            {(["picks", "results", "journal", "news"] as const).map((ds) => (
              <a key={ds} href={`${API_BASE}/admin/export/${ds}?fmt=csv`} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-[#131C2E] px-3 font-semibold text-slate-200 hover:border-[#F5B942]">
                <Download className="h-3 w-3 text-[#F5B942]" /> {ds}.csv
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs">
        <h3 className="mb-2 font-extrabold text-white">Admin Audit Log ({logs.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-[10.5px] text-slate-400">
                <th className="py-1.5 pr-2">Action</th>
                <th className="py-1.5 pr-2">Target</th>
                <th className="py-1.5 pr-2">IP</th>
                <th className="py-1.5">Result</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={String(l.id)} className="border-b border-slate-800/60">
                  <td className="py-1.5 pr-2 font-semibold text-white">{String(l.action)}</td>
                  <td className="py-1.5 pr-2 text-slate-400">{String(l.target || "—")}</td>
                  <td className="py-1.5 pr-2 text-slate-500">{String(l.ip_address || "—")}</td>
                  <td className="py-1.5 text-[#34D399]">{String(l.result)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
