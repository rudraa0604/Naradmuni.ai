"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, Database, RefreshCw } from "lucide-react";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

interface ProviderItem {
  name: string;
  status: "up" | "down" | "limited" | "skipped" | "disabled";
  enabled: boolean;
  configured: boolean;
  fragile: boolean;
  requires_key: boolean;
  supported_markets: string[];
  fail_streak: number;
  total_successes: number;
  total_failures: number;
  circuit_open_seconds_remaining: number;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_error: string | null;
  budget: {
    per_minute_limit: number;
    minute_used: number;
    per_day_limit: number | null;
    day_used: number;
  };
}

interface SwitchEvent {
  timestamp: string;
  market: string;
  symbol: string;
  from: string;
  to: string;
  reason: string;
}

interface HealthPayload {
  checked_at: string;
  priorities: Record<string, string[]>;
  primary_by_market: Record<string, string | null>;
  providers: ProviderItem[];
  recent_switches: SwitchEvent[];
}

const STATUS_STYLE: Record<ProviderItem["status"], string> = {
  up: "border-[#34D399]/40 bg-[#34D399]/15 text-[#34D399]",
  limited: "border-[#F5B942]/40 bg-[#F5B942]/15 text-[#F5B942]",
  down: "border-[#F87171]/40 bg-[#F87171]/15 text-[#F87171]",
  skipped: "border-slate-600 bg-slate-800 text-[#94A3B8]",
  disabled: "border-slate-700 bg-slate-900 text-slate-400",
};

export default function DataHealthPage() {
  const [data, setData] = useState<HealthPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/terminal/data/providers/status`, {
        credentials: "include",
      });
      if (res.status === 401 || res.status === 403) {
        setError("Data Health is currently admin-only (enable `data_health_public` flag in Admin Console to make it public).");
        setData(null);
        return;
      }
      if (!res.ok) {
        setError("Could not fetch provider status.");
        return;
      }
      setData(await res.json());
    } catch {
      setError("Network error while checking provider health.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <main className="mx-auto max-w-[1280px] space-y-5 px-4 py-6 text-slate-100">
      <div className="rounded-xl border border-slate-700/70 bg-[#0B1220] p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <Link
              href="/terminal"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5B942] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Terminal
            </Link>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold text-white">
              <Database className="h-6 w-6 text-[#F5B942]" aria-hidden="true" />
              Terminal Data Health
            </h1>
            {data && (
              <p className="mt-1 text-xs text-slate-400">
                Checked at: <span className="tabular-nums text-slate-200">{data.checked_at}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#F5B942] px-4 text-xs font-semibold text-[#0B1220] hover:bg-amber-300"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </button>
        </div>

        {loading && <p className="py-8 text-sm text-slate-400">Checking providers...</p>}

        {error && (
          <div className="mt-4 rounded-xl border border-[#F87171]/40 bg-[#F87171]/10 p-4 text-sm text-[#F87171]">
            {error}
          </div>
        )}

        {data && (
          <>
            {/* Active primary per market */}
            <section className="mt-5 grid gap-3 sm:grid-cols-3">
              {Object.entries(data.primary_by_market).map(([mkt, primary]) => (
                <div key={mkt} className="rounded-xl border border-slate-800 bg-[#131C2E] p-4">
                  <p className="text-xs font-semibold uppercase text-slate-400">{mkt} Primary Source</p>
                  <p className="mt-1 text-lg font-bold text-white">
                    {primary || "UNAVAILABLE"}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Fallback chain: {(data.priorities[mkt] || []).join(" → ")}
                  </p>
                </div>
              ))}
            </section>

            {/* Providers grid */}
            <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.providers.map((p) => (
                <div key={p.name} className="rounded-xl border border-slate-800 bg-[#131C2E] p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-white">{p.name}</span>
                    <span className={`rounded-full border px-2.5 py-0.5 font-semibold uppercase ${STATUS_STYLE[p.status]}`}>
                      {p.status}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-400">
                    Markets: {p.supported_markets.join(", ")}
                    {p.requires_key ? " · Optional API key" : " · No key needed"}
                  </p>
                  {p.fragile && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-[#F5B942]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Unofficial / fragile source
                    </p>
                  )}
                  <div className="mt-3 space-y-1 text-slate-300 tabular-nums">
                    <p>
                      Budget (min): {p.budget.minute_used} / {p.budget.per_minute_limit}
                    </p>
                    {p.budget.per_day_limit !== null && (
                      <p>
                        Budget (day): {p.budget.day_used} / {p.budget.per_day_limit}
                      </p>
                    )}
                    <p>
                      Successes: {p.total_successes} · Failures: {p.total_failures}
                    </p>
                    <p>Last success: {p.last_success_at || "—"}</p>
                    {p.circuit_open_seconds_remaining > 0 && (
                      <p className="text-[#F87171]">
                        Circuit cooldown: {p.circuit_open_seconds_remaining}s
                      </p>
                    )}
                    {p.last_error && (
                      <p className="truncate text-[#F87171]" title={p.last_error}>
                        Last error: {p.last_error}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </section>

            {/* Recent failover switches */}
            <section className="mt-6 rounded-xl border border-slate-800 bg-[#131C2E] p-4">
              <h2 className="text-sm font-bold text-white">Recent Failover Switches</h2>
              <div className="mt-3 space-y-2 text-xs">
                {data.recent_switches.length === 0 ? (
                  <p className="text-slate-400">No failover switches logged yet.</p>
                ) : (
                  data.recent_switches.map((sw, idx) => (
                    <div key={`${sw.timestamp}-${idx}`} className="rounded-lg border border-slate-800 bg-[#0B1220] p-3">
                      <p className="font-semibold text-white">
                        [{sw.market}] {sw.symbol}: {sw.from} → {sw.to}
                      </p>
                      <p className="text-slate-400">
                        {sw.timestamp} · {sw.reason}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
