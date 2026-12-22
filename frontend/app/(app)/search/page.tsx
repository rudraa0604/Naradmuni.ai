"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Bookmark, Download, GitCompare, RefreshCw } from "lucide-react";

import {
  getStockAnalysis,
  getStockBacktest,
  getStockHistory,
} from "@/lib/api";
import {
  formatAsOf,
  formatMarketCap,
  formatPrice,
  formatSignedPct,
} from "@/lib/format";
import type {
  IntervalKey,
  PeriodKey,
  StockAnalysisResponse,
  StrategyKey,
} from "@/lib/types";
import { SearchBox } from "@/components/SearchBox";
import { VerdictCard } from "@/components/VerdictCard";
import { TechnicalsGrid } from "@/components/TechnicalsGrid";
import { FundamentalsCard } from "@/components/FundamentalsCard";
import { NewsTimeline } from "@/components/NewsTimeline";
import { GrowthHistoryCard } from "@/components/GrowthHistoryCard";
import { BacktestPanel } from "@/components/BacktestPanel";
import { AnalysisSkeleton } from "@/components/AnalysisSkeleton";
import { AskNaradBox } from "@/components/AskNaradBox";
import { NaradLoader } from "@/components/NaradLoader";
import { useLanguage } from "@/components/LanguageProvider";
import { StockAnalysisA4Sheet } from "@/components/StockReportA4Print";

const StockChart = dynamic(
  () => import("@/components/StockChart").then((m) => m.StockChart),
  {
    ssr: false,
    loading: () => <NaradLoader variant="chart" />,
  }
);

const QUICK_PICKS = [
  { label: "TCS", symbol: "TCS.NS" },
  { label: "Reliance", symbol: "RELIANCE.NS" },
  { label: "NIFTY 50", symbol: "^NSEI" },
  { label: "Bitcoin", symbol: "BTC-USD" },
  { label: "Gold", symbol: "GC=F" },
  { label: "Silver", symbol: "SI=F" },
  { label: "Apple", symbol: "AAPL" },
];

function SearchPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const paramSymbol = searchParams.get("symbol") || searchParams.get("q") || "TCS.NS";

  const { lang: siteLang } = useLanguage();
  const lang: "en" | "hi" = siteLang === "hi" ? "hi" : "en";
  const [symbol, setSymbol] = useState(paramSymbol);
  const [period, setPeriod] = useState<PeriodKey>("1Y");
  const [interval, setInterval] = useState<IntervalKey | null>(null);
  const [simpleMode, setSimpleMode] = useState(false);
  const [data, setData] = useState<StockAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingPeriod, setLoadingPeriod] = useState(false);
  const [loadingStrategy, setLoadingStrategy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [watchMsg, setWatchMsg] = useState<string | null>(null);

  const loadAnalysis = useCallback(
    async (sym: string, simple = simpleMode, outLang = lang, softRefresh = false) => {
      if (!softRefresh) setLoading(true);
      setError(null);
      setWatchMsg(null);
      try {
        const res = await getStockAnalysis(sym, "1Y", "sma_crossover", simple, outLang);
        setData(res);
        setSymbol(res.symbol);
        setPeriod("1Y");
        setInterval(null);
      } catch (err) {
        if (!softRefresh) setData(null);
        setError(
          err instanceof Error
            ? err.message
            : "Could not load share analysis. Please check the symbol and try again."
        );
      } finally {
        setLoading(false);
      }
    },
    [simpleMode, lang]
  );

  useEffect(() => {
    const id = setTimeout(() => {
      const sameStock = Boolean(data && data.symbol === paramSymbol);
      void loadAnalysis(paramSymbol, simpleMode, lang, sameStock);
    }, 0);
    return () => clearTimeout(id);
  }, [paramSymbol, simpleMode, lang, loadAnalysis]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectSymbol = (sym: string) => {
    router.push(`/search?symbol=${encodeURIComponent(sym)}`);
  };

  const handlePeriodChange = async (nextPeriod: PeriodKey) => {
    if (!data) return;
    setPeriod(nextPeriod);
    setInterval(null);
    setLoadingPeriod(true);
    try {
      const hist = await getStockHistory(data.symbol, nextPeriod);
      setData((prev) => (prev ? { ...prev, history: hist } : prev));
    } catch {
      // keep existing chart on transient failure
    } finally {
      setLoadingPeriod(false);
    }
  };

  const handleIntervalChange = async (nextIv: IntervalKey) => {
    if (!data) return;
    setPeriod("1D");
    setInterval(nextIv);
    setLoadingPeriod(true);
    try {
      const hist = await getStockHistory(data.symbol, "1D", nextIv);
      setData((prev) => (prev ? { ...prev, history: hist } : prev));
    } catch {
      // keep existing chart
    } finally {
      setLoadingPeriod(false);
    }
  };

  const handleStrategyChange = async (nextStrategy: StrategyKey) => {
    if (!data) return;
    setLoadingStrategy(true);
    try {
      const bt = await getStockBacktest(data.symbol, nextStrategy);
      setData((prev) => (prev ? { ...prev, backtest: bt } : prev));
    } catch {
      // keep existing backtest on transient failure
    } finally {
      setLoadingStrategy(false);
    }
  };

  const handleSaveWatchlist = async () => {
    if (!data) return;
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
      const res = await fetch(`${apiBase}/watchlist`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: data.symbol }),
      });
      if (res.status === 401) {
        setWatchMsg("Please log in to save shares to your watchlist.");
        return;
      }
      if (!res.ok) {
        setWatchMsg("Could not save to watchlist right now.");
        return;
      }
      setWatchMsg(`Saved ${data.symbol} to watchlist.`);
    } catch {
      setWatchMsg("Could not reach server.");
    }
  };

  const pctInfo = formatSignedPct(data?.overview.change_pct);

  return (
    <main className="mx-auto w-full max-w-[1280px] overflow-x-clip px-3 sm:px-4 py-5 sm:py-6">
      <div className="print:hidden">
      <div className="space-y-3">
        <SearchBox initialQuery={symbol} onSelectSymbol={handleSelectSymbol} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
            <span>Popular:</span>
            {QUICK_PICKS.map((q) => (
              <button
                key={q.symbol}
                type="button"
                onClick={() => handleSelectSymbol(q.symbol)}
                className={`min-h-[32px] rounded-lg border px-2.5 transition ${
                  symbol === q.symbol
                    ? "border-[#047857] bg-[#ECFDF5] text-[#047857]"
                    : "border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm text-[#0F172A] hover:border-[#047857]"
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex rounded-xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-0.5">
              <button
                type="button"
                onClick={() => setSimpleMode(false)}
                className={`min-h-[32px] rounded-lg px-3 font-medium ${
                  !simpleMode ? "bg-[#047857] text-white" : "text-[#475569]"
                }`}
              >
                {lang === "hi" ? "विस्तृत रिपोर्ट" : "Detailed"}
              </button>
              <button
                type="button"
                onClick={() => setSimpleMode(true)}
                className={`min-h-[32px] rounded-lg px-3 font-medium ${
                  simpleMode ? "bg-[#047857] text-white" : "text-[#475569]"
                }`}
              >
                {lang === "hi" ? "सरल भाषा (नए यूज़र)" : "Simple (Beginner)"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {loading && <AnalysisSkeleton />}

      {!loading && error && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-[#DC2626]/40 bg-white/85 backdrop-blur-md shadow-sm p-6 text-center"
        >
          <p className="text-base font-semibold text-[#DC2626]">Unable to load analysis</p>
          <p className="mt-1 text-sm text-[#475569]">{error}</p>
          <button
            type="button"
            onClick={() => loadAnalysis(symbol)}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#047857] px-4 text-sm font-semibold text-white hover:bg-[#065F46]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
        </div>
      )}

      {!loading && data && (
        <div className="mt-6 grid gap-5 sm:gap-6 md:grid-cols-12 [&>*]:min-w-0">
          {/* Verdict/Rating card right column on tablet/desktop (sticky & internally scrollable), top on mobile */}
          <div className="min-w-0 order-1 md:order-2 md:col-span-5 lg:col-span-4">
            <div className="md:sticky md:top-20 md:max-h-[calc(100vh-5.5rem)] md:overflow-y-auto md:pr-1">
              <VerdictCard analysis={data} lang={lang} />
            </div>
          </div>

          <div className="min-w-0 order-2 space-y-5 sm:space-y-6 md:order-1 md:col-span-7 lg:col-span-8">
            {/* Header card */}
            <section
              aria-label="Share Overview"
              className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold text-[#0F172A] sm:text-3xl">
                      {data.overview.name}
                    </h1>
                    <span className="rounded-lg bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#047857]">
                      {data.symbol}
                    </span>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                    <span>
                      {data.overview.sector || "NSE Equity"} · {data.overview.exchange} · As of{" "}
                      {formatAsOf(data.overview.as_of)}
                    </span>
                    <span className="rounded-full border border-[#DCE5EF] bg-[#F8FAFC] px-2 py-0.5 text-[11px] capitalize text-[#0F172A]">
                      Data: {data.overview.data_quality || "delayed"}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="btn-primary !min-h-[44px]"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>{lang === "hi" ? "A4 शीट (PDF)" : "Download A4"}</span>
                  </button>
                  <Link
                    href={`/compare?a=${encodeURIComponent(data.symbol)}&b=INFY.NS`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-3 text-xs font-medium text-[#0369A1] hover:border-[#047857]"
                  >
                    <GitCompare className="h-4 w-4" aria-hidden="true" />
                    Compare
                  </Link>
                  <button
                    type="button"
                    onClick={handleSaveWatchlist}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-3.5 text-xs font-semibold text-[#0F172A] hover:border-[#047857]"
                  >
                    <Bookmark className="h-4 w-4 text-[#047857]" aria-hidden="true" />
                    Save
                  </button>
                </div>
              </div>

              {data.overview.data_mismatch_warning && (
                <div
                  role="alert"
                  className="mt-3 flex items-center gap-2 rounded-xl border border-[#047857]/40 bg-[#047857]/10 p-2.5 text-xs text-[#047857]"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{data.overview.data_mismatch_warning}</span>
                </div>
              )}

              {watchMsg && (
                <p className="mt-2 text-xs text-[#0369A1]" role="status">
                  {watchMsg}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-baseline gap-4">
                <span className="tabular-nums text-3xl font-bold text-[#0F172A]">
                  {formatPrice(data.overview.price, data.overview.currency)}
                </span>
                <span
                  className={`tabular-nums text-sm font-semibold ${
                    pctInfo.tone === "up"
                      ? "text-[#059669]"
                      : pctInfo.tone === "down"
                      ? "text-[#DC2626]"
                      : "text-[#94A3B8]"
                  }`}
                >
                  {pctInfo.arrow} {data.overview.change !== null && data.overview.change > 0 ? "+" : ""}
                  {formatPrice(data.overview.change, data.overview.currency)} ({pctInfo.text})
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#DCE5EF] pt-4 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-[#475569]">Market Cap</span>
                  <p className="tabular-nums mt-0.5 font-semibold text-[#0F172A]">
                    {formatMarketCap(data.overview.market_cap, data.overview.currency)}
                  </p>
                </div>
                <div>
                  <span className="text-[#475569]">52W Range</span>
                  <p className="tabular-nums mt-0.5 font-semibold text-[#0F172A]">
                    {formatPrice(data.overview.week52_low, data.overview.currency)} – {formatPrice(data.overview.week52_high, data.overview.currency)}
                  </p>
                </div>
                <div>
                  <span className="text-[#475569]">Day Range</span>
                  <p className="tabular-nums mt-0.5 font-semibold text-[#0F172A]">
                    {formatPrice(data.overview.day_low, data.overview.currency)} – {formatPrice(data.overview.day_high, data.overview.currency)}
                  </p>
                </div>
                <div>
                  <span className="text-[#475569]">Volume</span>
                  <p className="tabular-nums mt-0.5 font-semibold text-[#0F172A]">
                    {data.overview.volume ? data.overview.volume.toLocaleString("en-IN") : "—"}
                  </p>
                </div>
              </div>
            </section>

            <StockChart
              symbol={data.symbol}
              bars={data.history.bars}
              period={period}
              series={data.technicals.series}
              levels={data.technicals.levels}
              patterns={data.technicals.patterns}
              newsItems={data.news.items}
              onChangePeriod={handlePeriodChange}
              onChangeInterval={handleIntervalChange}
              interval={interval}
              loadingPeriod={loadingPeriod}
            />

            <TechnicalsGrid technicals={data.technicals} />
            <FundamentalsCard fundamentals={data.fundamentals} />
            <NewsTimeline news={data.news} />
            <GrowthHistoryCard growth={data.backtest.growth_history} />
            <BacktestPanel
              backtest={data.backtest}
              loading={loadingStrategy}
              onChangeStrategy={handleStrategyChange}
            />
            <AskNaradBox symbol={data.symbol} simpleMode={simpleMode} lang={lang} />
          </div>
        </div>
      )}
      </div>

      {!loading && data && <StockAnalysisA4Sheet data={data} lang={lang} />}
    </main>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1280px] p-4"><AnalysisSkeleton /></div>}>
      <SearchPageInner />
    </Suspense>
  );
}
