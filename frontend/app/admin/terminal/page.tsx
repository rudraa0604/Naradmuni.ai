"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Download, RefreshCw, Shield, Zap } from "lucide-react";
import { AdminIpoManager } from "@/components/terminal/AdminIpoManager";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

interface FlagItem {
  feature_key: string;
  enabled_for_public: boolean;
  allow_anonymous: boolean;
  config: { label?: string; warning?: string };
  updated_at: string | null;
}

interface UserItem {
  id: number;
  email: string;
  role: "admin" | "public";
  created_at: string | null;
}

interface AuditItem {
  id: number;
  actor_email: string | null;
  action: string;
  target_type: string;
  target_id: string;
  created_at: string | null;
}

interface StrategyAdminItem {
  id: string;
  name: string;
  category: string;
  public_approved: boolean;
  version: string;
}

interface ProviderAdminItem {
  name: string;
  status: string;
  enabled: boolean;
  configured: boolean;
  supported_markets: string[];
  circuit_open_seconds_remaining: number;
  budget: { per_minute_limit: number; minute_used: number; per_day_limit: number | null; day_used: number };
}

export default function AdminTerminalPage() {
  const [flags, setFlags] = useState<FlagItem[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [logs, setLogs] = useState<AuditItem[]>([]);
  const [logFilter, setLogFilter] = useState("");
  const [strategies, setStrategies] = useState<StrategyAdminItem[]>([]);
  const [providers, setProviders] = useState<ProviderAdminItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [authBlocked, setAuthBlocked] = useState<"401" | "403" | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAuthBlocked(null);
    try {
      const [fRes, uRes, lRes, sRes, pRes] = await Promise.all([
        fetch(`${API_BASE}/terminal/admin/flags`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/admin/users`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/admin/audit-logs?limit=50${logFilter ? `&action=${encodeURIComponent(logFilter)}` : ""}`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/admin/strategies`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/data/admin/providers`, { credentials: "include" }),
      ]);
      if (fRes.status === 401) {
        setAuthBlocked("401");
        setError("Please sign in with an admin account to access the Terminal Admin Console.");
        return;
      }
      if (fRes.status === 403) {
        setAuthBlocked("403");
        try {
          const meRes = await fetch(`${API_BASE}/auth/me`, { credentials: "include" });
          if (meRes.ok) {
            const meData = await meRes.json();
            setSignedInEmail(String(meData.email || ""));
          }
        } catch {
          // ignore
        }
        setError("This account does not have admin role in the active database yet.");
        return;
      }
      if (!fRes.ok || !uRes.ok || !lRes.ok) {
        setError("Failed to load Terminal admin data.");
        return;
      }
      const [fData, uData, lData, sData, pData] = await Promise.all([
        fRes.json(),
        uRes.json(),
        lRes.json(),
        sRes.ok ? sRes.json() : { items: [] },
        pRes.ok ? pRes.json() : { providers: [] },
      ]);
      setFlags(fData.items || []);
      setUsers(uData.items || []);
      setLogs(lData.items || []);
      setStrategies(sData.items || []);
      setProviders(pData.providers || []);
    } catch {
      setError("Network error while loading Terminal admin panel.");
    } finally {
      setLoading(false);
    }
  }, [logFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(t);
  }, [loadAll]);

  const toggleFlag = async (flag: FlagItem, field: "enabled_for_public" | "allow_anonymous") => {
    setSavingKey(flag.feature_key);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/terminal/admin/flags/${flag.feature_key}`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled_for_public: field === "enabled_for_public" ? !flag.enabled_for_public : flag.enabled_for_public,
          allow_anonymous: field === "allow_anonymous" ? !flag.allow_anonymous : flag.allow_anonymous,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.detail || "Could not update feature flag.");
        return;
      }
      await loadAll();
    } finally {
      setSavingKey(null);
    }
  };

  const toggleRole = async (user: UserItem) => {
    setSavingKey(`user-${user.id}`);
    setError(null);
    const nextRole = user.role === "admin" ? "public" : "admin";
    try {
      const res = await fetch(`${API_BASE}/terminal/admin/users/${user.id}/role`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.detail || "Could not update user role.");
        return;
      }
      await loadAll();
    } finally {
      setSavingKey(null);
    }
  };

  const toggleStrategyPublish = async (s: StrategyAdminItem) => {
    setSavingKey(`strat-${s.id}`);
    const res = await fetch(`${API_BASE}/terminal/admin/strategies/${s.id}/publish`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ public_approved: !s.public_approved }),
    });
    if (res.ok) {
      setNotice(`Strategy '${s.id}' updated.`);
      await loadAll();
    }
    setSavingKey(null);
  };

  const forceFailover = async (name: string) => {
    setSavingKey(`prov-${name}`);
    const res = await fetch(`${API_BASE}/terminal/admin/providers/force-failover`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider_name: name, cooldown_seconds: 60 }),
    });
    if (res.ok) {
      setNotice(`Failover test triggered: '${name}' placed in 60s cooldown.`);
      await loadAll();
    }
    setSavingKey(null);
  };

  const toggleProviderEnabled = async (name: string, current: boolean) => {
    setSavingKey(`prov-${name}`);
    const res = await fetch(`${API_BASE}/terminal/data/admin/providers/config`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled_map: { [name]: !current } }),
    });
    if (res.ok) await loadAll();
    setSavingKey(null);
  };

  const handleExportBackup = async () => {
    const res = await fetch(`${API_BASE}/terminal/admin/export`, { credentials: "include" });
    if (!res.ok) return;
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `naradmuni-terminal-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice("Safe JSON config backup exported (no secrets/passwords included).");
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-[1280px] px-4 py-8 text-sm text-slate-600">
        Loading Terminal Admin Console...
      </main>
    );
  }

  if (authBlocked) {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white/95 p-6 shadow-sm">
          <Shield className="mx-auto h-8 w-8 text-emerald-700" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-bold text-[#0F172A]">Terminal Admin Console</h1>
          {signedInEmail && authBlocked === "403" && (
            <p className="mt-1.5 text-xs font-medium text-slate-600">
              Signed in as: <strong className="text-slate-900">{signedInEmail}</strong> (role: <code>public</code>)
            </p>
          )}
          <p className="mt-2 text-sm text-[#DC2626]">{error}</p>
          {authBlocked === "403" && (
            <p className="mt-2 text-[11px] text-slate-500">
              API: <code>{API_BASE}</code>
            </p>
          )}
          <div className="mt-5 flex items-center justify-center gap-2">
            <Link
              href="/login"
              className="inline-flex h-11 items-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              {authBlocked === "401" ? "Sign in" : "Switch Account"}
            </Link>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Retry
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1280px] space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-[#0F172A]">
            <Shield className="h-6 w-6 text-emerald-700" aria-hidden="true" />
            Terminal Admin Console
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Full owner control: feature flags, providers, failover tests, strategy publishing, users, audit log & backups.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/admin/dashboard" className="inline-flex min-h-[44px] items-center rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800">
            Owner Dashboard
          </Link>
          <Link href="/admin/llm" className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            LLM Monitor
          </Link>
          <Link href="/terminal/data-health" className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            Data Health
          </Link>
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Backup
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{notice}</div>}

      {/* Feature flags */}
      <AdminIpoManager />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-[#0F172A]">Feature Flags</h2>
        <div className="mt-4 divide-y divide-slate-100">
          {flags.map((flag) => (
            <div key={flag.feature_key} className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  {flag.config?.label || flag.feature_key}{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{flag.feature_key}</code>
                </p>
                {flag.config?.warning && (
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-700">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{flag.config.warning}</span>
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={savingKey === flag.feature_key}
                  onClick={() => void toggleFlag(flag, "enabled_for_public")}
                  className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
                    flag.enabled_for_public ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  Public: {flag.enabled_for_public ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  disabled={savingKey === flag.feature_key}
                  onClick={() => void toggleFlag(flag, "allow_anonymous")}
                  className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
                    flag.allow_anonymous ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  Anon: {flag.allow_anonymous ? "ON" : "OFF"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Providers & Failover test */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-[#0F172A]">Data Providers & Failover Control</h2>
        <div className="mt-3 divide-y divide-slate-100 text-xs">
          {providers.map((p) => (
            <div key={p.name} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-semibold text-slate-900">
                  {p.name} <span className="uppercase text-slate-500">({p.status})</span>
                </p>
                <p className="text-slate-500">
                  {p.supported_markets.join(", ")} · Budget/min: {p.budget.minute_used}/{p.budget.per_minute_limit}
                  {p.circuit_open_seconds_remaining > 0 ? ` · Cooldown ${p.circuit_open_seconds_remaining}s` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingKey === `prov-${p.name}`}
                  onClick={() => void toggleProviderEnabled(p.name, p.enabled)}
                  className={`min-h-[38px] rounded-lg px-3 font-semibold ${p.enabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
                >
                  {p.enabled ? "Enabled" : "Disabled"}
                </button>
                <button
                  type="button"
                  disabled={savingKey === `prov-${p.name}`}
                  onClick={() => void forceFailover(p.name)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  Force Failover
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Strategies publishing */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-[#0F172A]">Strategies Publishing</h2>
        <div className="mt-3 divide-y divide-slate-100 text-xs">
          {strategies.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-semibold text-slate-900">
                  {s.name} <span className="text-slate-500">({s.category} · v{s.version})</span>
                </p>
              </div>
              <button
                type="button"
                disabled={savingKey === `strat-${s.id}`}
                onClick={() => void toggleStrategyPublish(s)}
                className={`min-h-[38px] rounded-lg px-3 font-semibold ${s.public_approved ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
              >
                {s.public_approved ? "Published (Public)" : "Private (Admin Only)"}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Users */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-[#0F172A]">Users & Roles</h2>
        <div className="mt-3 divide-y divide-slate-100">
          {users.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <div>
                <p className="font-medium text-slate-900">{u.email}</p>
                <p className="text-xs text-slate-500">ID #{u.id}</p>
              </div>
              <button
                type="button"
                disabled={savingKey === `user-${u.id}`}
                onClick={() => void toggleRole(u)}
                className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
                  u.role === "admin" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"
                }`}
              >
                Role: {u.role}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Audit log with filter */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#0F172A]">Audit Log</h2>
          <input
            type="text"
            value={logFilter}
            onChange={(e) => setLogFilter(e.target.value)}
            placeholder="Filter action (e.g. flag, strategy, provider)"
            className="min-h-[38px] w-64 rounded-lg border border-slate-300 px-3 text-xs"
          />
        </div>
        <div className="mt-3 space-y-2 text-xs">
          {logs.length === 0 ? (
            <p className="text-slate-500">No matching admin actions recorded yet.</p>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <div className="flex flex-wrap justify-between gap-1">
                  <span className="font-semibold text-slate-900">{entry.action}</span>
                  <span className="text-slate-500">{entry.created_at}</span>
                </div>
                <p className="mt-0.5 text-slate-600">
                  Actor: {entry.actor_email || "CLI/system"} · Target: {entry.target_type}:{entry.target_id}
                </p>
              </div>
            ))
          )}
        </div>
      </section>
    </main>
  );
}
