"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getAdminLlmStatus } from "@/lib/api";
import type { LlmAdminStatus } from "@/lib/types";
import { NaradLoader } from "@/components/NaradLoader";

export default function AdminLlmPage() {
  const [status, setStatus] = useState<LlmAdminStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const id = setTimeout(() => {
      getAdminLlmStatus()
        .then(setStatus)
        .catch((e) =>
          setError(e instanceof Error ? e.message : "Owner login required.")
        )
        .finally(() => setLoading(false));
    }, 0);
    return () => clearTimeout(id);
  }, []);

  if (loading) {
    return (
      <main className="mx-auto max-w-[1280px] px-4 py-8">
        <NaradLoader variant="compact" titleEn="Loading LLM Telemetry..." titleHi="LLM स्थिति लोड हो रही है..." />
      </main>
    );
  }

  if (error || !status) {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-6">
          <h1 className="text-xl font-bold text-[#0F172A]">Owner LLM Monitor</h1>
          <p className="mt-2 text-sm text-[#DC2626]">
            {error || "Please sign in with the owner account."}
          </p>
          <Link
            href="/login"
            className="mt-5 inline-flex h-11 items-center rounded-xl bg-[#047857] px-5 text-sm font-semibold text-white hover:bg-[#065F46]"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1280px] px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#0F172A]">Free LLM Router Status</h1>
        <Link
          href="/admin/terminal"
          className="inline-flex h-10 items-center rounded-xl border border-emerald-600/30 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
        >
          Terminal Admin Console
        </Link>
      </div>
      <p className="mt-1 text-xs text-[#475569]">
        Owner: {status.owner} · Last used: <strong>{status.last_provider_used}</strong> ·
        Daily soft limit: {status.daily_soft_limit} · RPM limit: {status.rpm_limit} ·
        Crosscheck: {status.crosscheck_enabled ? "ON" : "OFF"}
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(status.providers).map(([name, info]) => (
          <div
            key={name}
            className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold uppercase text-[#0F172A]">{name}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold ${
                  info.configured
                    ? "bg-[#059669]/15 text-[#059669]"
                    : "bg-[#94A3B8]/15 text-[#475569]"
                }`}
              >
                {info.configured ? "Configured" : "Not configured"}
              </span>
            </div>
            <div className="mt-3 space-y-1 text-[#475569]">
              <p>Keys configured: {info.key_count}</p>
              <p>Calls today: {info.calls_today}{info.soft_limit ? ` / ${info.soft_limit}` : ""}</p>
              <p>Failures today: {info.failures_today}</p>
              <p>
                Circuit breaker:{" "}
                {info.circuit_open_seconds_remaining > 0
                  ? `OPEN (${info.circuit_open_seconds_remaining}s)`
                  : "Closed"}
              </p>
              <p>Last success: {info.last_success_at || "—"}</p>
              <p>Last failure: {info.last_failure_at || "—"}</p>
            </div>
          </div>
        ))}
      </div>

      <section className="mt-6 rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-5">
        <h2 className="text-base font-semibold text-[#0F172A]">Task Routes</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {Object.entries(status.routes).map(([task, route]) => (
            <div key={task} className="rounded-xl bg-[#F8FAFC] p-3 text-xs">
              <span className="font-semibold text-[#047857]">{task}</span>
              <p className="mt-1 text-[#475569]">{route.join(" → ")}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
