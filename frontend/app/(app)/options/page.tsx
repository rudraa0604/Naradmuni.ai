"use client";

import dynamic from "next/dynamic";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Compass,
  Download,
  Globe,
  Layers,
  Newspaper,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";

import {
  getOptionsAnalysis,
  getOptionsHistory,
  getOptionsUniverse,
} from "@/lib/api";
import { formatAsOf, formatINR, formatSignedPct } from "@/lib/format";
import type {
  IntervalKey,
  OptionsAnalysisResponse,
  OptionsUniverse,
  PeriodKey,
} from "@/lib/types";
import { AnalysisSkeleton } from "@/components/AnalysisSkeleton";
import { useLanguage } from "@/components/LanguageProvider";
import NaradMentorFeed from "@/components/NaradMentorFeed";
import { NaradLoader } from "@/components/NaradLoader";
import { OptionsAnalysisA4Sheet } from "@/components/StockReportA4Print";

const StockChart = dynamic(
  () => import("@/components/StockChart").then((m) => m.StockChart),
  {
    ssr: false,
    loading: () => <NaradLoader variant="chart" />,
  }
);

function OptionsPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const paramSym = searchParams.get("symbol") || "NIFTY";

  const { lang: siteLang } = useLanguage();
  const lang: "en" | "hi" = siteLang === "hi" ? "hi" : "en";
  const [universe, setUniverse] = useState<OptionsUniverse | null>(null);
  const [fnoFilter, setFnoFilter] = useState("");
  const [symbol, setSymbol] = useState(paramSym);
  const [period, setPeriod] = useState<PeriodKey>("1D");
  const [interval, setInterval] = useState<IntervalKey | null>(null);
  const [autoLive, setAutoLive] = useState(false);
  const [data, setData] = useState<OptionsAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingPeriod, setLoadingPeriod] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getOptionsUniverse()
      .then(setUniverse)
      .catch(() => setUniverse(null));
  }, []);

  const loadOptions = useCallback(
    async (sym: string, outLang = lang, soft = false) => {
      if (!soft) setLoading(true);
      setError(null);
      try {
        const res = await getOptionsAnalysis(sym, "1D", outLang);
        setData(res);
        setSymbol(res.instrument.symbol);
        setPeriod("1D");
        setInterval(null);
      } catch (err) {
        if (!soft) setData(null);
        setError(
          err instanceof Error ? err.message : "Could not load options data."
        );
      } finally {
        setLoading(false);
      }
    },
    [lang]
  );

  useEffect(() => {
    const id = setTimeout(() => {
      const same = Boolean(data && data.instrument.symbol === paramSym.toUpperCase());
      void loadOptions(paramSym, lang, same);
    }, 0);
    return () => clearTimeout(id);
  }, [paramSym, lang, loadOptions]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectInstrument = (sym: string) => {
    router.push(`/options?symbol=${encodeURIComponent(sym)}`);
  };

  const handlePeriodChange = async (nextPeriod: PeriodKey) => {
    if (!data) return;
    setPeriod(nextPeriod);
    setInterval(null);
    setLoadingPeriod(true);
    try {
      const hist = await getOptionsHistory(data.instrument.symbol, nextPeriod);
      setData((prev) => (prev ? { ...prev, history: hist } : prev));
    } catch {
      // keep existing bars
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
      const hist = await getOptionsHistory(data.instrument.symbol, "1D", nextIv);
      setData((prev) => (prev ? { ...prev, history: hist } : prev));
    } catch {
      // keep existing bars
    } finally {
      setLoadingPeriod(false);
    }
  };

  useEffect(() => {
    if (!autoLive || !data) return;
    const timer = window.setInterval(async () => {
      try {
        const hist = await getOptionsHistory(
          data.instrument.symbol,
          interval ? "1D" : period,
          interval,
          true
        );
        setData((prev) => (prev ? { ...prev, history: hist } : prev));
      } catch {
        // ignore transient poll failure
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [autoLive, data?.instrument.symbol, period, interval]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredFno = useMemo(() => {
    if (!universe) return [];
    const q = fnoFilter.trim().toLowerCase();
    const list = universe.fno_stocks;
    if (!q) return list.slice(0, 24);
    return list
      .filter(
        (x) =>
          x.symbol.toLowerCase().includes(q) || x.name.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [universe, fnoFilter]);

  const pct = formatSignedPct(data?.overview.change_pct);

  return (
    <main className="mx-auto w-full max-w-[1280px] overflow-x-clip px-3 sm:px-4 py-5 sm:py-6">
      <div className="print:hidden">
      {/* Options Universe Selector Bar (Indices + Searchable NSE F&O Stocks) */}
      <section
        aria-label="Options Instrument Selector"
        className="glass-panel rounded-3xl p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 text-xs font-semibold text-emerald-700">
              <Layers className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
              {lang === "hi" ? "ऑप्शन अध्ययन और प्री-मार्केट" : "Options Study & Pre-Market"}
            </span>
            <h1 className="mt-2 text-xl font-bold text-slate-900 sm:text-2xl">
              {lang === "hi" ? "इंडेक्स और NSE F&O ऑप्शन विश्लेषण" : "Indices & NSE Options Workbench"}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-primary"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{lang === "hi" ? "A4 शीट (PDF)" : "Download A4"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadOptions(symbol, lang, false)}
              className="btn-secondary"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {lang === "hi" ? "रीफ्रेश" : "Refresh"}
            </button>
          </div>
        </div>

        {/* Major Index Option Chips */}
        <div className="mt-4 flex flex-wrap gap-2">
          {(universe?.indices || [
            { symbol: "NIFTY", name: "NIFTY 50" },
            { symbol: "BANKNIFTY", name: "BANK NIFTY" },
            { symbol: "FINNIFTY", name: "FINNIFTY" },
            { symbol: "MIDCPNIFTY", name: "MIDCAP NIFTY" },
            { symbol: "SENSEX", name: "SENSEX" },
            { symbol: "INDIAVIX", name: "INDIA VIX" },
          ]).map((idx) => {
            const active = symbol.toUpperCase() === idx.symbol.toUpperCase();
            return (
              <button
                key={idx.symbol}
                type="button"
                onClick={() => selectInstrument(idx.symbol)}
                className={`min-h-[38px] rounded-xl border px-3.5 text-xs font-bold transition ${
                  active
                    ? "border-emerald-600 bg-emerald-700 text-white shadow-md shadow-emerald-700/25"
                    : "border-[#DCE5EF] bg-white/90 text-[#0F172A] hover:border-emerald-400 hover:bg-emerald-50/70"
                }`}
              >
                {idx.symbol}
              </button>
            );
          })}
        </div>

        {/* Searchable NSE F&O Stock Options Selector */}
        <div className="mt-4 border-t border-[#DCE5EF]/80 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={fnoFilter}
                onChange={(e) => setFnoFilter(e.target.value)}
                placeholder="Search F&O stock (e.g. Reliance, SBI, Bank of India, TCS)..."
                aria-label="Filter NSE F&O option instruments"
                className="h-9 w-full rounded-xl border border-[#DCE5EF] bg-white pl-8 pr-3 text-xs text-[#0F172A] placeholder:text-[#64748B] focus:border-[#047857] focus:outline-none"
              />
            </div>
            <span className="text-xs font-medium text-slate-600">
              {lang === "hi"
                ? "चार्ट व ऑप्शन चेन देखने के लिए नीचे कोई शेयर चुनें:"
                : "Select any stock or index below to open chart & option chain:"}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {filteredFno.map((item) => {
              const active = symbol.toUpperCase() === item.symbol.toUpperCase();
              return (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => selectInstrument(item.symbol)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? "border-[#047857] bg-[#ECFDF5] text-[#047857]"
                      : "border-[#DCE5EF] bg-white/80 text-[#475569] hover:border-[#047857] hover:text-[#0F172A]"
                  }`}
                >
                  {item.symbol.replace(".NS", "")}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {loading && <AnalysisSkeleton />}

      {!loading && error && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-[#DC2626]/40 bg-white/90 p-6 text-center"
        >
          <p className="text-base font-semibold text-[#DC2626]">
            Unable to load options analysis
          </p>
          <p className="mt-1 text-sm text-[#475569]">{error}</p>
        </div>
      )}

      {!loading && data && (
        <div className="mt-6 grid gap-5 sm:gap-6 md:grid-cols-12 [&>*]:min-w-0">
          {/* Right Sticky Live Setup Hint Column */}
          <div className="min-w-0 order-1 md:order-2 md:col-span-5 lg:col-span-4">
            <div className="md:sticky md:top-20 md:max-h-[calc(100vh-5.5rem)] md:overflow-y-auto md:pr-1 space-y-4">
              <section
                aria-label="Live Intraday Setup Hint"
                className="rounded-2xl border border-[#DCE5EF] bg-white/90 backdrop-blur-md p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${
                        data.live_setup.bias === "Bullish"
                          ? "border-[#059669]/40 bg-[#059669]/10 text-[#059669]"
                          : data.live_setup.bias === "Bearish"
                          ? "border-[#DC2626]/40 bg-[#DC2626]/10 text-[#DC2626]"
                          : "border-amber-300 bg-amber-50 text-amber-800"
                      }`}
                    >
                      {data.live_setup.zone_label}
                    </span>
                    <p className="mt-1.5 text-xs text-[#475569]">
                      Setup Score: <strong className="text-[#0F172A]">{data.live_setup.score}/100</strong>{" "}
                      · Confidence: {data.live_setup.confidence}
                    </p>
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-amber-300/80 bg-gradient-to-br from-amber-50/90 via-white to-emerald-50/70 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <Sparkles className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    {lang === "hi" ? "नारद मुनि की राय" : "Narad Muni's Clear View"}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#0F172A]">
                    {data.live_setup.ai_commentary}
                  </p>
                </div>

                {/* Key Intraday Levels: VWAP / Pivot / R1 / S1 */}
                <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl bg-[#F8FAFC] p-2.5 border border-[#DCE5EF]">
                    <span className="text-[#475569]">VWAP</span>
                    <p className="tabular-nums font-bold text-[#0F172A]">
                      {data.live_setup.vwap ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] p-2.5 border border-[#DCE5EF]">
                    <span className="text-[#475569]">Pivot</span>
                    <p className="tabular-nums font-bold text-[#0F172A]">
                      {data.live_setup.pivot ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#ECFDF5] p-2.5 border border-emerald-200">
                    <span className="text-emerald-800">R1 / S1</span>
                    <p className="tabular-nums text-[11px] font-bold text-emerald-900">
                      {data.live_setup.r1 ?? "—"} / {data.live_setup.s1 ?? "—"}
                    </p>
                  </div>
                </div>

                {/* Live Pattern & Indicator Triggers */}
                <div className="mt-4 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#059669]">
                    <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                    Candlestick &amp; Level Hints
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#0F172A]">
                    {data.live_setup.trigger_reasons.map((r, i) => (
                      <li key={i}>• {r}</li>
                    ))}
                  </ul>
                </div>

                {/* Invalidation & Key Risks */}
                <div className="mt-3 rounded-xl border border-[#DC2626]/25 bg-red-50/50 p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#DC2626]">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Risks &amp; Invalidation
                  </p>
                  <p className="mt-1.5 text-xs font-semibold text-[#0F172A]">
                    {data.live_setup.invalidation}
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs text-[#475569]">
                    {data.live_setup.key_risks.map((k, i) => (
                      <li key={i}>• {k}</li>
                    ))}
                  </ul>
                </div>

                <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3 text-[11px] text-[#475569]">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#047857]" aria-hidden="true" />
                  <span>{data.disclaimer}</span>
                </div>
              </section>

              <NaradMentorFeed
                bars={data.history.bars}
                symbol={data.instrument.symbol}
                support={data.technicals.levels.support}
                resistance={data.technicals.levels.resistance}
                intervalLabel={interval ?? period}
                compact
              />
            </div>
          </div>

          {/* Left Main Column */}
          <div className="order-2 space-y-6 md:order-1 md:col-span-7 lg:col-span-8">
            {/* Spot Price Overview Card */}
            <section className="rounded-2xl border border-[#DCE5EF] bg-white/90 backdrop-blur-md p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-2xl font-bold text-[#0F172A]">
                      {data.instrument.name}
                    </h2>
                    <span className="rounded-lg bg-[#ECFDF5] px-2.5 py-1 text-xs font-bold text-[#047857]">
                      {data.instrument.symbol}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#475569]">
                    {data.instrument.sector} · As of {formatAsOf(data.as_of)} ·{" "}
                    {data.overview.is_delayed ? "Delayed free snapshot" : "Live"}
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <p className="tabular-nums text-3xl font-bold text-[#0F172A]">
                    {data.instrument.symbol === "INDIAVIX"
                      ? data.overview.price ?? "—"
                      : formatINR(data.overview.price)}
                  </p>
                  <p
                    className={`tabular-nums text-xs font-bold ${
                      pct.tone === "up"
                        ? "text-[#059669]"
                        : pct.tone === "down"
                        ? "text-[#DC2626]"
                        : "text-[#64748B]"
                    }`}
                  >
                    {pct.arrow} {pct.text}
                  </p>
                </div>
              </div>
            </section>

            {/* Pre-Market Overnight Outlook & Global Cues */}
            <section
              aria-label="Pre-Market Outlook and Global Cues"
              className="rounded-2xl border border-[#DCE5EF] bg-white/90 backdrop-blur-md p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
                  <Compass className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  Pre-Market &amp; Overnight Opening Model
                </h3>
                <span
                  className={`rounded-full border px-3 py-0.5 text-xs font-bold ${
                    data.pre_market.expected_open_bias === "Gap Up Bias"
                      ? "border-[#059669]/40 bg-[#059669]/10 text-[#059669]"
                      : data.pre_market.expected_open_bias === "Gap Down Bias"
                      ? "border-[#DC2626]/40 bg-[#DC2626]/10 text-[#DC2626]"
                      : "border-amber-300 bg-amber-50 text-amber-800"
                  }`}
                >
                  {data.pre_market.expected_open_bias} ({data.pre_market.expected_open_pct_est >= 0 ? "+" : ""}
                  {data.pre_market.expected_open_pct_est}%)
                </span>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-[#475569]">
                {data.pre_market.narrative}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
                  <span className="text-[#475569]">Est. Open Level</span>
                  <p className="tabular-nums mt-0.5 font-bold text-[#0F172A]">
                    {data.pre_market.expected_open_level ?? "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
                  <span className="text-[#475569]">Projected Day Range</span>
                  <p className="tabular-nums mt-0.5 font-bold text-[#0F172A]">
                    {data.pre_market.projected_day_low ?? "—"} – {data.pre_market.projected_day_high ?? "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
                  <span className="text-[#475569]">14D Avg Daily Range</span>
                  <p className="tabular-nums mt-0.5 font-bold text-[#0F172A]">
                    ±{data.pre_market.adr_points ?? "—"} pts
                  </p>
                </div>
                <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
                  <span className="text-[#475569]">India VIX</span>
                  <p className="tabular-nums mt-0.5 font-bold text-[#0F172A]">
                    {data.pre_market.vix_level ?? "—"}
                  </p>
                </div>
              </div>

              {/* Global Cues Strip */}
              <div className="mt-4">
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#475569]">
                  <Globe className="h-3.5 w-3.5 text-[#047857]" aria-hidden="true" />
                  Global Markets &amp; Macro Cues
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  {data.pre_market.global_cues.map((c) => {
                    const p = formatSignedPct(c.change_pct);
                    return (
                      <div
                        key={c.symbol}
                        className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-2.5 text-xs"
                      >
                        <p className="truncate font-semibold text-[#0F172A]">{c.name}</p>
                        <p
                          className={`tabular-nums mt-0.5 font-bold ${
                            p.tone === "up"
                              ? "text-[#059669]"
                              : p.tone === "down"
                              ? "text-[#DC2626]"
                              : "text-[#64748B]"
                          }`}
                        >
                          {p.arrow} {p.text}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* TradingView-Style Chart */}
            <StockChart
              symbol={data.instrument.symbol}
              bars={data.history.bars}
              period={period}
              series={data.technicals.series}
              levels={data.technicals.levels}
              patterns={data.technicals.patterns}
              newsItems={data.pre_market.overnight_news}
              onChangePeriod={handlePeriodChange}
              onChangeInterval={handleIntervalChange}
              interval={interval}
              autoLive={autoLive}
              onToggleAutoLive={() => setAutoLive((v) => !v)}
              loadingPeriod={loadingPeriod}
            />

            {/* Intraday (5m) + Daily Candlestick Patterns Grid */}
            <section
              aria-label="Detected Candlestick Patterns"
              className="rounded-2xl border border-[#DCE5EF] bg-white/90 backdrop-blur-md p-5 shadow-sm"
            >
              <h3 className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
                <Activity className="h-4 w-4 text-[#047857]" aria-hidden="true" />
                Candlestick Pattern Scanner (5m Intraday &amp; Daily History)
              </h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#047857]">
                    Recent 5m Intraday Candles
                  </p>
                  {data.live_setup.intraday_patterns.length === 0 ? (
                    <p className="mt-2 text-xs text-[#64748B]">
                      No strong reversal candle detected in recent 5m bars.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2 text-xs">
                      {data.live_setup.intraday_patterns.map((pt, i) => (
                        <li key={i} className="rounded-lg bg-white p-2 border border-[#DCE5EF]">
                          <span className="font-bold text-[#0F172A]">{pt.pattern}</span>{" "}
                          <span
                            className={`text-[11px] font-semibold ${
                              pt.direction === "bullish"
                                ? "text-[#059669]"
                                : pt.direction === "bearish"
                                ? "text-[#DC2626]"
                                : "text-[#64748B]"
                            }`}
                          >
                            ({pt.direction})
                          </span>{" "}
                          <span className="text-[11px] text-[#64748B]">· {pt.date}</span>
                          <p className="mt-0.5 text-[#475569]">{pt.meaning}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-amber-700">
                    Daily Historical Candles
                  </p>
                  {data.live_setup.daily_patterns.length === 0 ? (
                    <p className="mt-2 text-xs text-[#64748B]">
                      No strong daily candle pattern in lookback window.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2 text-xs">
                      {data.live_setup.daily_patterns.map((pt, i) => (
                        <li key={i} className="rounded-lg bg-white p-2 border border-[#DCE5EF]">
                          <span className="font-bold text-[#0F172A]">{pt.pattern}</span>{" "}
                          <span
                            className={`text-[11px] font-semibold ${
                              pt.direction === "bullish"
                                ? "text-[#059669]"
                                : pt.direction === "bearish"
                                ? "text-[#DC2626]"
                                : "text-[#64748B]"
                            }`}
                          >
                            ({pt.direction})
                          </span>{" "}
                          <span className="text-[11px] text-[#64748B]">· {pt.date}</span>
                          <p className="mt-0.5 text-[#475569]">{pt.meaning}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>

            {/* Option Chain Strikes Table (ATM ± 5 strikes) */}
            <section
              aria-label="Option Chain Strike Ladder"
              className="rounded-2xl border border-[#DCE5EF] bg-white/90 backdrop-blur-md p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#0F172A]">
                    Option Chain &amp; ATM Strike Map
                  </h3>
                  <p className="text-xs text-[#475569]">
                    {data.option_chain.note}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {data.option_chain.pcr !== null && (
                    <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800">
                      PCR: {data.option_chain.pcr}
                    </span>
                  )}
                  {data.option_chain.max_pain !== null && (
                    <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-bold text-amber-800">
                      Max Pain / Anchor: {data.option_chain.max_pain}
                    </span>
                  )}
                </div>
              </div>

              {data.option_chain.strikes.length > 0 && (
                <>
                  {/* Desktop Table */}
                  <div className="mt-4 hidden overflow-x-auto md:block">
                    <table className="w-full text-center text-xs">
                      <thead>
                        <tr className="border-b border-[#DCE5EF] bg-[#F8FAFC] text-[#475569]">
                          <th className="py-2 px-2">Call OI</th>
                          <th className="py-2 px-2">Call IV%</th>
                          <th className="py-2 px-2">Call Delta</th>
                          <th className="py-2 px-2 text-[#059669]">Call Est/LTP</th>
                          <th className="py-2 px-3 bg-amber-50 font-bold text-[#0F172A]">Strike</th>
                          <th className="py-2 px-2 text-[#DC2626]">Put Est/LTP</th>
                          <th className="py-2 px-2">Put Delta</th>
                          <th className="py-2 px-2">Put IV%</th>
                          <th className="py-2 px-2">Put OI</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.option_chain.strikes.map((row) => (
                          <tr
                            key={row.strike}
                            className={`tabular-nums border-b border-[#DCE5EF]/60 ${
                              row.is_atm ? "bg-emerald-50/70 font-bold" : ""
                            }`}
                          >
                            <td className="py-2 px-2 text-[#475569]">
                              {row.call_oi !== null ? row.call_oi.toLocaleString("en-IN") : "—"}
                            </td>
                            <td className="py-2 px-2 text-[#475569]">{row.call_iv ?? "—"}</td>
                            <td className="py-2 px-2 text-[#475569]">{row.call_delta ?? "—"}</td>
                            <td className="py-2 px-2 font-semibold text-[#059669]">
                              {row.call_ltp !== null ? formatINR(row.call_ltp) : "—"}
                            </td>
                            <td className="py-2 px-3 bg-amber-50/60 font-bold text-[#0F172A]">
                              {row.strike} {row.is_atm ? "· ATM" : ""}
                            </td>
                            <td className="py-2 px-2 font-semibold text-[#DC2626]">
                              {row.put_ltp !== null ? formatINR(row.put_ltp) : "—"}
                            </td>
                            <td className="py-2 px-2 text-[#475569]">{row.put_delta ?? "—"}</td>
                            <td className="py-2 px-2 text-[#475569]">{row.put_iv ?? "—"}</td>
                            <td className="py-2 px-2 text-[#475569]">
                              {row.put_oi !== null ? row.put_oi.toLocaleString("en-IN") : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards (Rule 8) */}
                  <div className="mt-4 space-y-2 md:hidden">
                    {data.option_chain.strikes.map((row) => (
                      <div
                        key={row.strike}
                        className={`rounded-xl border p-3 text-xs ${
                          row.is_atm
                            ? "border-emerald-400 bg-emerald-50/70"
                            : "border-[#DCE5EF] bg-[#F8FAFC]"
                        }`}
                      >
                        <p className="font-bold text-[#0F172A]">
                          Strike {row.strike} {row.is_atm ? "(ATM)" : ""}
                        </p>
                        <div className="mt-1.5 grid grid-cols-2 gap-2">
                          <div>
                            <span className="text-[#059669] font-semibold">
                              Call LTP: {row.call_ltp !== null ? formatINR(row.call_ltp) : "—"}
                            </span>
                            <p className="text-[11px] text-[#475569]">
                              Δ {row.call_delta ?? "—"} · OI {row.call_oi ?? "—"}
                            </p>
                          </div>
                          <div>
                            <span className="text-[#DC2626] font-semibold">
                              Put LTP: {row.put_ltp !== null ? formatINR(row.put_ltp) : "—"}
                            </span>
                            <p className="text-[11px] text-[#475569]">
                              Δ {row.put_delta ?? "—"} · OI {row.put_oi ?? "—"}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>

            {/* Overnight & Market News */}
            {data.pre_market.overnight_news.length > 0 && (
              <section className="rounded-2xl border border-[#DCE5EF] bg-white/90 backdrop-blur-md p-5 shadow-sm">
                <h3 className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
                  <Newspaper className="h-4 w-4 text-[#047857]" aria-hidden="true" />
                  Overnight &amp; Sector Headlines
                </h3>
                <ul className="mt-3 space-y-2 text-xs">
                  {data.pre_market.overnight_news.map((n, i) => (
                    <li
                      key={i}
                      className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3"
                    >
                      <a
                        href={n.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#0369A1] hover:underline"
                      >
                        {n.title}
                      </a>
                      <p className="mt-1 text-[#475569]">
                        {n.source} · {n.one_line}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
      </div>

      {!loading && data && <OptionsAnalysisA4Sheet data={data} lang={lang} />}
    </main>
  );
}

export default function OptionsPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1280px] p-4"><AnalysisSkeleton /></div>}>
      <OptionsPageInner />
    </Suspense>
  );
}
