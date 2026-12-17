"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Activity, BarChart3, Layers, LineChart, RefreshCw } from "lucide-react";

import {
  getOptionsAnalysis,
  getOptionsHistory,
  getStockAnalysis,
  getStockHistory,
} from "@/lib/api";
import { formatAsOf, formatINR, formatSignedPct } from "@/lib/format";
import type {
  CandlePattern,
  IntervalKey,
  NewsItem,
  OHLCVBar,
  PeriodKey,
  StockOverview,
  TechnicalsData,
} from "@/lib/types";
import { useLanguage } from "@/components/LanguageProvider";
import { SearchBox } from "@/components/SearchBox";
import { AnalysisSkeleton } from "@/components/AnalysisSkeleton";
import NaradMentorFeed from "@/components/NaradMentorFeed";
import { NaradLoader } from "@/components/NaradLoader";

const StockChart = dynamic(
  () => import("@/components/StockChart").then((m) => m.StockChart),
  {
    ssr: false,
    loading: () => <NaradLoader variant="chart" />,
  }
);

const INDEX_CHIPS = [
  "NIFTY",
  "BANKNIFTY",
  "FINNIFTY",
  "MIDCPNIFTY",
  "SENSEX",
  "INDIAVIX",
];

const STOCK_CHIPS = [
  { label: "RELIANCE", symbol: "RELIANCE.NS" },
  { label: "TCS", symbol: "TCS.NS" },
  { label: "HDFCBANK", symbol: "HDFCBANK.NS" },
  { label: "BANKINDIA", symbol: "BANKINDIA.NS" },
  { label: "SBIN", symbol: "SBIN.NS" },
  { label: "INFY", symbol: "INFY.NS" },
];

const INDEX_ALIAS_MAP: Record<string, string> = {
  "^NSEI": "NIFTY",
  NIFTY: "NIFTY",
  NIFTY50: "NIFTY",
  "^NSEBANK": "BANKNIFTY",
  BANKNIFTY: "BANKNIFTY",
  NIFTY_FIN_SERVICE: "FINNIFTY",
  "NIFTY_FIN_SERVICE.NS": "FINNIFTY",
  FINNIFTY: "FINNIFTY",
  "^NSEMDCP50": "MIDCPNIFTY",
  MIDCPNIFTY: "MIDCPNIFTY",
  "^BSESN": "SENSEX",
  SENSEX: "SENSEX",
  "^INDIAVIX": "INDIAVIX",
  INDIAVIX: "INDIAVIX",
};

interface ChartWorkspaceData {
  symbol: string;
  isIndex: boolean;
  overview: StockOverview;
  bars: OHLCVBar[];
  technicals: TechnicalsData;
  newsItems: NewsItem[];
  score: number;
  label: "Bullish" | "Neutral" | "Bearish" | "Not enough data";
  summary: string;
  invalidation: string;
}

function ChartsInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { lang } = useLanguage();

  const rawParam = (searchParams.get("symbol") || "NIFTY").toUpperCase();
  const normalizedSym = INDEX_ALIAS_MAP[rawParam] || rawParam;
  const initialPeriod = (searchParams.get("period") as PeriodKey) || "1Y";
  const initialIv = (searchParams.get("interval") as IntervalKey | null) || null;

  const [symbol, setSymbol] = useState(normalizedSym);
  const [period, setPeriod] = useState<PeriodKey>(initialPeriod);
  const [interval, setInterval] = useState<IntervalKey | null>(initialIv);
  const [autoLive, setAutoLive] = useState(false);
  const [data, setData] = useState<ChartWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingPeriod, setLoadingPeriod] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isHi = lang === "hi";
  const outLang = isHi ? "hi" : "en";
  const [showSummaryDrawer, setShowSummaryDrawer] = useState(false);
  const [showMentorPane, setShowMentorPane] = useState(true);
  const [chartHeight, setChartHeight] = useState(500);

  useEffect(() => {
    const updateH = () => {
      const h = Math.max(360, Math.min(540, window.innerHeight - 330));
      setChartHeight(h);
    };
    const id = setTimeout(updateH, 0);
    window.addEventListener("resize", updateH);
    return () => {
      clearTimeout(id);
      window.removeEventListener("resize", updateH);
    };
  }, []);

  const loadChart = useCallback(
    async (sym: string, per: PeriodKey) => {
      setLoading(true);
      setError(null);
      const isIndex = Boolean(INDEX_ALIAS_MAP[sym.toUpperCase()]);
      try {
        if (isIndex) {
          const idxSym = INDEX_ALIAS_MAP[sym.toUpperCase()] || sym;
          const res = await getOptionsAnalysis(idxSym, per, outLang);
          setData({
            symbol: res.instrument.symbol,
            isIndex: true,
            overview: res.overview,
            bars: res.history.bars,
            technicals: res.technicals,
            newsItems: res.pre_market.overnight_news,
            score: res.live_setup.score,
            label: res.live_setup.bias,
            summary: res.live_setup.ai_commentary,
            invalidation: res.live_setup.invalidation,
          });
          setSymbol(res.instrument.symbol);
        } else {
          const res = await getStockAnalysis(sym, per, "sma_crossover", false, outLang);
          setData({
            symbol: res.symbol,
            isIndex: false,
            overview: res.overview,
            bars: res.history.bars,
            technicals: res.technicals,
            newsItems: res.news.items,
            score: res.score,
            label: res.label,
            summary: res.summary,
            invalidation: res.invalidation,
          });
          setSymbol(res.symbol);
        }
      } catch (err) {
        setData(null);
        setError(err instanceof Error ? err.message : "Could not load chart.");
      } finally {
        setLoading(false);
      }
    },
    [outLang]
  );

  useEffect(() => {
    const p = (searchParams.get("period") as PeriodKey) || (INDEX_ALIAS_MAP[normalizedSym] ? "1D" : "1Y");
    const iv = (searchParams.get("interval") as IntervalKey | null) || null;
    const id = setTimeout(() => {
      setPeriod(p);
      setInterval(iv);
      void loadChart(normalizedSym, p).then(async () => {
        if (iv) {
          const isIdx = Boolean(INDEX_ALIAS_MAP[normalizedSym.toUpperCase()]);
          const symArg = INDEX_ALIAS_MAP[normalizedSym.toUpperCase()] || normalizedSym;
          try {
            const h = isIdx
              ? await getOptionsHistory(symArg, "1D", iv)
              : await getStockHistory(symArg, "1D", iv);
            setData((prev) => (prev ? { ...prev, bars: h.bars } : prev));
          } catch {
            // ignore
          }
        }
      });
    }, 0);
    return () => clearTimeout(id);
  }, [normalizedSym, searchParams, loadChart]);

  const handleSelectSymbol = (sym: string) => {
    const p = INDEX_ALIAS_MAP[sym.toUpperCase()] ? "1D" : "1Y";
    router.push(`/charts?symbol=${encodeURIComponent(sym)}&period=${p}`);
  };

  const handlePeriodChange = async (nextPeriod: PeriodKey) => {
    if (!data) return;
    setPeriod(nextPeriod);
    setInterval(null);
    setLoadingPeriod(true);
    try {
      const hist = data.isIndex
        ? await getOptionsHistory(data.symbol, nextPeriod)
        : await getStockHistory(data.symbol, nextPeriod);
      setData((prev) => (prev ? { ...prev, bars: hist.bars } : prev));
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
      const hist = data.isIndex
        ? await getOptionsHistory(data.symbol, "1D", nextIv)
        : await getStockHistory(data.symbol, "1D", nextIv);
      setData((prev) => (prev ? { ...prev, bars: hist.bars } : prev));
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
        const hist = data.isIndex
          ? await getOptionsHistory(data.symbol, interval ? "1D" : period, interval, true)
          : await getStockHistory(data.symbol, interval ? "1D" : period, interval, true);
        setData((prev) => (prev ? { ...prev, bars: hist.bars } : prev));
      } catch {
        // ignore transient failure
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [autoLive, data?.symbol, data?.isIndex, period, interval]); // eslint-disable-line react-hooks/exhaustive-deps

  const pct = formatSignedPct(data?.overview.change_pct);

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-3 overflow-x-clip px-3 py-3 lg:min-h-[calc(100vh-4.5rem)]">
      {/* Compact Static Pro Control Strip */}
      <section className="glass-panel shrink-0 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <LineChart className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
            <div className="w-60 sm:w-72">
              <SearchBox initialQuery={symbol} onSelectSymbol={handleSelectSymbol} />
            </div>

            {data && (
              <div className="flex items-baseline gap-2 pl-1">
                <span className="text-sm font-bold text-[#0F172A]">{data.symbol}</span>
                <span className="tabular-nums text-base font-extrabold text-[#0F172A]">
                  {data.symbol === "INDIAVIX" ? data.overview.price ?? "—" : formatINR(data.overview.price)}
                </span>
                <span
                  className={`tabular-nums text-xs font-bold ${
                    pct.tone === "up"
                      ? "text-[#059669]"
                      : pct.tone === "down"
                      ? "text-[#DC2626]"
                      : "text-[#64748B]"
                  }`}
                >
                  {pct.arrow} {pct.text}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {data && !data.isIndex && (
              <Link
                href={`/search?symbol=${encodeURIComponent(data.symbol)}`}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DCE5EF] bg-white px-2.5 text-xs font-semibold text-[#047857] hover:border-[#047857]"
              >
                <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                {isHi ? "रिपोर्ट" : "Report"}
              </Link>
            )}
            {data && (
              <Link
                href={`/options?symbol=${encodeURIComponent(data.symbol)}`}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DCE5EF] bg-white px-2.5 text-xs font-semibold text-amber-800 hover:border-amber-400"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Options
              </Link>
            )}
            {data && (
              <button
                type="button"
                onClick={() => setShowMentorPane((v) => !v)}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold ${
                  showMentorPane
                    ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                    : "border-[#DCE5EF] bg-white text-[#475569] hover:border-[#047857]"
                }`}
              >
                {isHi ? "मेंटर फ़ीड" : "Mentor Feed"}
              </button>
            )}
            {data && (
              <button
                type="button"
                onClick={() => setShowSummaryDrawer((v) => !v)}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold ${
                  showSummaryDrawer
                    ? "border-amber-400 bg-amber-50 text-amber-900"
                    : "border-[#DCE5EF] bg-white text-[#475569] hover:border-[#047857]"
                }`}
              >
                {isHi ? "नारद राय & पैटर्न" : "Insights & Patterns"}
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadChart(symbol, period)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DCE5EF] bg-white px-2.5 text-xs font-semibold text-[#475569] hover:border-[#047857] hover:text-[#047857]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        {/* Single-line Quick Index + Share Pills */}
        <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px]">
          {INDEX_CHIPS.map((idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSelectSymbol(idx)}
              className={`rounded-md border px-2 py-0.5 font-bold transition ${
                symbol.toUpperCase() === idx
                  ? "border-emerald-600 bg-emerald-700 text-white"
                  : "border-[#DCE5EF] bg-white text-[#0F172A] hover:border-emerald-400"
              }`}
            >
              {idx}
            </button>
          ))}
          <span className="mx-1 text-[#CBD5E1]">|</span>
          {STOCK_CHIPS.map((st) => (
            <button
              key={st.symbol}
              type="button"
              onClick={() => handleSelectSymbol(st.symbol)}
              className={`rounded-md border px-2 py-0.5 font-semibold transition ${
                symbol.toUpperCase() === st.symbol
                  ? "border-[#047857] bg-[#ECFDF5] text-[#047857]"
                  : "border-[#DCE5EF] bg-white text-[#475569] hover:border-[#047857]"
              }`}
            >
              {st.label}
            </button>
          ))}
          {data && (
            <span className="ml-auto hidden text-[11px] text-[#64748B] xl:inline">
              Sup: <strong className="text-[#059669]">{data.technicals.levels.support[0] ?? "—"}</strong> · Res:{" "}
              <strong className="text-[#DC2626]">{data.technicals.levels.resistance[0] ?? "—"}</strong> · As of{" "}
              {formatAsOf(data.overview.as_of)}
            </span>
          )}
        </div>
      </section>

      {loading && <AnalysisSkeleton />}

      {!loading && error && (
        <div role="alert" className="rounded-2xl border border-[#DC2626]/40 bg-white/90 p-6 text-center">
          <p className="font-semibold text-[#DC2626]">Unable to load chart</p>
          <p className="mt-1 text-sm text-[#475569]">{error}</p>
        </div>
      )}

      {!loading && data && (
        <div className="relative flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
          <div className="flex-1 min-w-0">
            <StockChart
              symbol={data.symbol}
              bars={data.bars}
              period={period}
              series={data.technicals.series}
              levels={data.technicals.levels}
              patterns={data.technicals.patterns}
              newsItems={data.newsItems}
              onChangePeriod={handlePeriodChange}
              onChangeInterval={handleIntervalChange}
              interval={interval}
              autoLive={autoLive}
              onToggleAutoLive={() => setAutoLive((v) => !v)}
              loadingPeriod={loadingPeriod}
              height={chartHeight}
              allowExpand={false}
              defaultLocked={true}
            />
          </div>

          {showMentorPane && (
            <aside className="w-full lg:w-[340px] xl:w-[370px] shrink-0 lg:max-h-[calc(100vh-14.5rem)] lg:overflow-y-auto pr-0.5">
              <NaradMentorFeed
                bars={data.bars}
                symbol={data.symbol}
                support={data.technicals.levels.support}
                resistance={data.technicals.levels.resistance}
                intervalLabel={interval ?? period}
                compact
              />
            </aside>
          )}

          {/* Floating Toggleable Insights Drawer so Chart Stays 100% Static */}
          {showSummaryDrawer && (
            <div className="absolute right-4 top-20 z-30 w-96 max-w-[calc(100vw-2rem)] space-y-3 rounded-2xl border border-emerald-200 bg-white/95 p-4 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {isHi ? "नारद मुनि की राय" : "Narad Muni's Clear View"}
                </h3>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  {data.label} · {data.score}/100
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#0F172A]">{data.summary}</p>
              <p className="text-[11px] font-semibold text-[#DC2626]">{data.invalidation}</p>

              <div className="border-t border-[#DCE5EF] pt-2">
                <h4 className="flex items-center gap-1 text-xs font-bold text-[#0F172A]">
                  <Activity className="h-3.5 w-3.5 text-[#047857]" aria-hidden="true" />
                  {isHi ? "कैंडलस्टिक पैटर्न" : "Candle Patterns"}
                </h4>
                <div className="mt-1.5 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  {data.technicals.patterns.slice(0, 6).map((pt: CandlePattern, i: number) => (
                    <span
                      key={i}
                      className="rounded-lg border border-[#DCE5EF] bg-[#F8FAFC] px-2 py-1 text-[11px]"
                    >
                      <strong>{pt.pattern}</strong> ({pt.direction})
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

export default function ChartsPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1380px] p-4"><AnalysisSkeleton /></div>}>
      <ChartsInner />
    </Suspense>
  );
}
