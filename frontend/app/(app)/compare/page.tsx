"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { compareStocks } from "@/lib/api";
import { formatINR, formatNumber, formatSignedPct } from "@/lib/format";
import type { CompareSharesResponse } from "@/lib/types";
import { SearchBox } from "@/components/SearchBox";
import { NaradLoader } from "@/components/NaradLoader";

function CompareInner() {
  const params = useSearchParams();
  const [symA, setSymA] = useState(params.get("a") || "TCS.NS");
  const [symB, setSymB] = useState(params.get("b") || "INFY.NS");
  const [data, setData] = useState<CompareSharesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const runCompare = useCallback(async (a: string, b: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await compareStocks(a, b);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not compare shares.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void runCompare(symA, symB);
    }, 0);
    return () => clearTimeout(id);
  }, [symA, symB, runCompare]);

  return (
    <main className="mx-auto w-full max-w-[1280px] overflow-x-clip px-3 sm:px-4 py-5 sm:py-6">
      <h1 className="text-2xl font-bold text-[#0F172A]">Compare Two Indian Shares</h1>
      <p className="mt-1 text-xs text-[#475569]">
        Side-by-side scores, technicals, fundamentals, and test-period backtests.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
        <div>
          <p className="mb-1.5 text-xs font-semibold text-[#475569]">Share A</p>
          <SearchBox initialQuery={symA} onSelectSymbol={(s) => setSymA(s)} />
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold text-[#475569]">Share B</p>
          <SearchBox initialQuery={symB} onSelectSymbol={(s) => setSymB(s)} />
        </div>
      </div>

      {loading && (
        <div className="mt-6">
          <NaradLoader
            variant="report"
            showSteps
            titleEn="Comparing both shares..."
            titleHi="दोनों शेयरों की तुलना हो रही है..."
          />
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="mt-6 rounded-2xl border border-[#DC2626]/40 bg-white/85 backdrop-blur-md shadow-sm p-5 text-sm text-[#DC2626]">
          {error}
        </div>
      )}

      {!loading && data && (
        <div className="mt-6 space-y-6">
          <section className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-5">
            <h2 className="text-lg font-semibold text-[#047857]">Comparison Verdict</h2>
            <p className="mt-2 text-sm text-[#0F172A]">{data.summary}</p>
            <ul className="mt-3 space-y-1 text-xs text-[#475569]">
              {data.highlights.map((h, i) => (
                <li key={i}>• {h}</li>
              ))}
            </ul>
          </section>

          <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
            {[data.stock_a, data.stock_b].map((st) => {
              const pct = formatSignedPct(st.overview.change_pct);
              const isStronger = data.stronger_symbol === st.symbol;
              return (
                <section
                  key={st.symbol}
                  className={`rounded-2xl border p-5 ${
                    isStronger
                      ? "border-[#047857] bg-white/85 backdrop-blur-md shadow-sm"
                      : "border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="rounded-md bg-[#ECFDF5] px-2 py-0.5 text-xs font-semibold text-[#047857]">
                        {st.symbol}
                      </span>
                      <h3 className="mt-2 text-lg font-bold text-[#0F172A]">
                        {st.overview.name}
                      </h3>
                      <p className="text-xs text-[#475569]">{st.overview.sector}</p>
                    </div>
                    <div className="text-right">
                      <p className="tabular-nums text-2xl font-bold text-[#0F172A]">
                        {st.score}/100
                      </p>
                      <span className="text-xs font-semibold text-[#047857]">
                        {st.label} ({st.confidence})
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-[#F8FAFC] p-3">
                      <span className="text-[#475569]">Price</span>
                      <p className="tabular-nums mt-0.5 font-semibold text-[#0F172A]">
                        {formatINR(st.overview.price)}{" "}
                        <span className={pct.tone === "up" ? "text-[#059669]" : "text-[#DC2626]"}>
                          ({pct.arrow} {pct.text})
                        </span>
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] p-3">
                      <span className="text-[#475569]">Trend / RSI</span>
                      <p className="tabular-nums mt-0.5 font-semibold text-[#0F172A]">
                        {st.technicals.latest.trend_state} · {formatNumber(st.technicals.latest.rsi14)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] p-3">
                      <span className="text-[#475569]">P/E · ROE</span>
                      <p className="tabular-nums mt-0.5 font-semibold text-[#0F172A]">
                        {formatNumber(st.fundamentals.pe_ratio)}x ·{" "}
                        {st.fundamentals.roe_pct !== null ? `${st.fundamentals.roe_pct}%` : "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] p-3">
                      <span className="text-[#475569]">Test Backtest</span>
                      <p className="tabular-nums mt-0.5 font-semibold text-[#0F172A]">
                        {st.backtest.test_period.total_return_pct}% vs BH{" "}
                        {st.backtest.test_period.buy_hold_return_pct}%
                      </p>
                    </div>
                  </div>

                  <Link
                    href={`/search?symbol=${encodeURIComponent(st.symbol)}`}
                    className="mt-4 inline-flex h-10 items-center text-xs font-semibold text-[#0369A1] hover:underline"
                  >
                    Open full {st.symbol} research →
                  </Link>
                </section>
              );
            })}
          </div>

          <p className="text-xs text-[#475569]">{data.disclaimer}</p>
        </div>
      )}
    </main>
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1280px] p-4" />}>
      <CompareInner />
    </Suspense>
  );
}
