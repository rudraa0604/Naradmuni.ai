"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { Info, Lock, Maximize2, Move, Radio, RotateCcw, Sparkles, Unlock } from "lucide-react";
import type {
  CandlePattern,
  IndicatorSeriesPoint,
  IntervalKey,
  NewsItem,
  OHLCVBar,
  PeriodKey,
  SupportResistanceLevels,
} from "@/lib/types";
import { computeClientIndicators } from "@/lib/chartIndicators";
import { formatINR } from "@/lib/format";
import { useLanguage } from "@/components/LanguageProvider";
import { useTheme } from "@/components/ThemeProvider";
import { StarlightThemeSwitch } from "@/components/StarlightThemeSwitch";

interface StockChartProps {
  symbol: string;
  bars: OHLCVBar[];
  period: PeriodKey;
  interval?: IntervalKey | null;
  series?: IndicatorSeriesPoint[];
  levels: SupportResistanceLevels;
  patterns?: CandlePattern[];
  newsItems: NewsItem[];
  onChangePeriod: (p: PeriodKey) => void;
  onChangeInterval?: (iv: IntervalKey) => void;
  autoLive?: boolean;
  onToggleAutoLive?: () => void;
  loadingPeriod?: boolean;
  height?: number;
  allowExpand?: boolean;
  defaultLocked?: boolean;
}

const PERIODS: PeriodKey[] = ["1D", "1W", "1M", "6M", "1Y", "5Y"];
const MINUTE_INTERVALS: IntervalKey[] = [
  "1m",
  "2m",
  "3m",
  "5m",
  "7m",
  "10m",
  "14m",
  "15m",
  "30m",
  "1h",
];

function toChartTime(t: string): Time {
  if (t.includes(" ")) {
    const iso = t.replace(" ", "T") + "+05:30";
    return Math.floor(new Date(iso).getTime() / 1000) as UTCTimestamp;
  }
  return t as Time;
}

export function StockChart({
  symbol,
  bars,
  period,
  interval = null,
  levels,
  newsItems,
  onChangePeriod,
  onChangeInterval,
  autoLive = false,
  onToggleAutoLive,
  loadingPeriod = false,
  height = 460,
  allowExpand = true,
  defaultLocked = false,
}: StockChartProps) {
  const router = useRouter();
  const { lang } = useLanguage();
  const { theme } = useTheme();
  const isHi = lang === "hi";
  const [chartThemeOverride, setChartThemeOverride] = useState<"light" | "dark" | null>(null);
  const chartIsDark = chartThemeOverride ? chartThemeOverride === "dark" : theme === "dark";

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const markersPluginRef = useRef<ReturnType<typeof createSeriesMarkers<Time>> | null>(null);

  const vwapRef = useRef<ISeriesApi<"Line"> | null>(null);
  const supertrendRef = useRef<ISeriesApi<"Line"> | null>(null);
  const ema9Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const ema21Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const sma50Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const sma200Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const bbUpRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbLowRef = useRef<ISeriesApi<"Line"> | null>(null);
  const lastWidthRef = useRef<number>(0);

  // Clean candlestick chart by default — user applies any indicator on click
  const [showSupertrend, setShowSupertrend] = useState(false);
  const [showVwap, setShowVwap] = useState(false);
  const [showEma, setShowEma] = useState(false);
  const [showSma, setShowSma] = useState(false);
  const [showBollinger, setShowBollinger] = useState(false);
  const [showLevels, setShowLevels] = useState(false);
  const [showPatterns, setShowPatterns] = useState(false);
  const [oscillator, setOscillator] = useState<"rsi" | "macd" | "off">("off");
  const [chartLocked, setChartLocked] = useState(defaultLocked);
  const [autoY, setAutoY] = useState(!defaultLocked);
  const [tableView, setTableView] = useState(false);

  const isIntraday =
    Boolean(interval && interval !== "1d" && interval !== "1wk") ||
    period === "1D" ||
    period === "1W";

  const computed = useMemo(() => computeClientIndicators(bars), [bars]);

  // Spaced-out non-overlapping markers (only shown when user toggles Patterns)
  const cleanMarkers = useMemo(() => {
    const markers: SeriesMarker<Time>[] = [];
    const barIdxByTime = new Map<string, number>();
    bars.forEach((b, idx) => barIdxByTime.set(b.time, idx));

    let lastPatternIdx = -99;
    const seenKeys = new Set<string>();
    for (const pm of computed.patterns) {
      const idx = barIdxByTime.get(pm.time) ?? -1;
      if (idx >= 0 && idx - lastPatternIdx < 4) continue;
      const k = `${pm.time}:${pm.label}`;
      if (seenKeys.has(k)) continue;
      seenKeys.add(k);
      if (idx >= 0) lastPatternIdx = idx;
      markers.push({
        time: toChartTime(pm.time),
        position: pm.direction === "bearish" ? "aboveBar" : "belowBar",
        color: pm.direction === "bearish" ? "#DC2626" : "#059669",
        shape: pm.direction === "bearish" ? "arrowDown" : "arrowUp",
        text: pm.label,
      });
    }
    const barDateSet = new Set(bars.map((b) => b.time.slice(0, 10)));
    const usedNewsDays = new Set<string>();
    for (const item of newsItems.slice(0, 3)) {
      const day = item.published_at.slice(0, 10);
      if (barDateSet.has(day) && !usedNewsDays.has(day)) {
        const matchBar = bars.find((b) => b.time.startsWith(day));
        if (matchBar) {
          usedNewsDays.add(day);
          markers.push({
            time: toChartTime(matchBar.time),
            position: "aboveBar",
            color: "#D97706",
            shape: "circle",
            text: "News",
          });
        }
      }
    }
    markers.sort(
      (a, b) => Number(a.time) - Number(b.time) || String(a.time).localeCompare(String(b.time))
    );
    return markers.slice(-14);
  }, [bars, computed.patterns, newsItems]);

  const hasActiveIndicators =
    showSupertrend ||
    showVwap ||
    showEma ||
    showSma ||
    showBollinger ||
    showLevels ||
    showPatterns ||
    oscillator !== "off";

  const clearAllIndicators = () => {
    setShowSupertrend(false);
    setShowVwap(false);
    setShowEma(false);
    setShowSma(false);
    setShowBollinger(false);
    setShowLevels(false);
    setShowPatterns(false);
    setOscillator("off");
  };

  // Native non-passive wheel lock when chartLocked is ON so mouse wheel NEVER scrolls outer page
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !chartLocked || tableView) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [chartLocked, tableView]);

  useEffect(() => {
    if (tableView || !containerRef.current || bars.length === 0) return;

    const el = containerRef.current;
    lastWidthRef.current = el.clientWidth;

    const effectiveHeight = oscillator !== "off" ? height + 115 : height;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: effectiveHeight,
      layout: {
        background: { type: ColorType.Solid, color: chartIsDark ? "#0B1220" : "#FFFFFF" },
        textColor: chartIsDark ? "#CBD5E1" : "#475569",
      },
      grid: {
        vertLines: { color: chartIsDark ? "#1E293B" : "#E2E8F0" },
        horzLines: { color: chartIsDark ? "#1E293B" : "#E2E8F0" },
      },
      rightPriceScale: {
        borderColor: chartIsDark ? "#334155" : "#DCE5EF",
        autoScale: autoY,
        scaleMargins: { top: 0.08, bottom: 0.16 },
      },
      timeScale: {
        borderColor: chartIsDark ? "#334155" : "#DCE5EF",
        timeVisible: isIntraday,
        rightOffset: 6,
      },
      kineticScroll: {
        mouse: true,
        touch: true,
      },
      handleScroll: {
        mouseWheel: chartLocked,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: !autoY,
      },
      handleScale: {
        mouseWheel: chartLocked,
        pinch: true,
        axisPressedMouseMove: {
          time: true,
          price: true,
        },
        axisDoubleClickReset: {
          time: true,
          price: true,
        },
      },
      crosshair: {
        mode: 0,
      },
    });

    chartRef.current = chart;

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#059669",
      downColor: "#DC2626",
      borderUpColor: "#059669",
      borderDownColor: "#DC2626",
      wickUpColor: "#059669",
      wickDownColor: "#DC2626",
    });
    candleSeriesRef.current = candleSeries;
    priceLinesRef.current = [];

    candleSeries.setData(
      bars.map((b) => ({
        time: toChartTime(b.time),
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.84, bottom: 0 },
    });
    volumeSeries.setData(
      bars.map((b) => ({
        time: toChartTime(b.time),
        value: b.volume,
        color: b.close >= b.open ? "rgba(5, 150, 105, 0.24)" : "rgba(220, 38, 38, 0.24)",
      }))
    );

    const pts = computed.points;

    const addColoredLine = (
      getter: (p: (typeof pts)[number]) => number | null,
      defaultColor: string,
      visible: boolean,
      colorFn?: (p: (typeof pts)[number]) => string,
      lineWidth: 1 | 2 = 2
    ) => {
      const lineData = pts
        .filter((p) => getter(p) !== null)
        .map((p) => ({
          time: toChartTime(p.time),
          value: getter(p) as number,
          ...(colorFn ? { color: colorFn(p) } : {}),
        }));
      const line = chart.addSeries(LineSeries, {
        color: defaultColor,
        lineWidth,
        priceLineVisible: false,
        lastValueVisible: visible,
        visible,
      });
      if (lineData.length > 0) line.setData(lineData);
      return line;
    };

    supertrendRef.current = addColoredLine(
      (p) => p.supertrend,
      "#059669",
      showSupertrend,
      (p) => (p.supertrendDir === 1 ? "#059669" : "#DC2626"),
      2
    );
    vwapRef.current = addColoredLine((p) => p.vwap, "#D97706", showVwap, undefined, 2);
    ema9Ref.current = addColoredLine((p) => p.ema9, "#0284C7", showEma, undefined, 1);
    ema21Ref.current = addColoredLine((p) => p.ema21, "#7C3AED", showEma, undefined, 1);
    sma50Ref.current = addColoredLine((p) => p.sma50, "#047857", showSma, undefined, 1);
    sma200Ref.current = addColoredLine((p) => p.sma200, "#475569", showSma, undefined, 1);
    bbUpRef.current = addColoredLine((p) => p.bbUpper, "#94A3B8", showBollinger, undefined, 1);
    bbLowRef.current = addColoredLine((p) => p.bbLower, "#94A3B8", showBollinger, undefined, 1);

    // Markers plugin (empty initially unless user toggles Patterns ON)
    markersPluginRef.current = createSeriesMarkers(
      candleSeries,
      showPatterns ? cleanMarkers : []
    );

    // Support / Resistance lines (only drawn if user turns Sup / Res ON)
    if (showLevels) {
      for (const sup of levels.support.slice(0, 2)) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: sup,
            color: "#059669",
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: "Sup",
          })
        );
      }
      for (const res of levels.resistance.slice(0, 2)) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: res,
            color: "#DC2626",
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: "Res",
          })
        );
      }
    }

    // Bottom TradingView-style Oscillator Sub-Pane (RSI 14 or MACD 12,26,9)
    if (oscillator === "rsi") {
      const rsiData = pts
        .filter((p) => p.rsi14 !== null)
        .map((p) => ({ time: toChartTime(p.time), value: p.rsi14 as number }));
      if (rsiData.length > 1) {
        const rsiLine = chart.addSeries(
          LineSeries,
          {
            color: "#7C3AED",
            lineWidth: 2,
            title: "RSI(14)",
          },
          1
        );
        rsiLine.setData(rsiData);
        rsiLine.createPriceLine({ price: 70, color: "#DC2626", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "OB" });
        rsiLine.createPriceLine({ price: 30, color: "#059669", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "OS" });
        chart.panes()[1]?.setHeight(110);
      }
    } else if (oscillator === "macd") {
      const histData = pts
        .filter((p) => p.macdHist !== null)
        .map((p) => ({
          time: toChartTime(p.time),
          value: p.macdHist as number,
          color: (p.macdHist as number) >= 0 ? "rgba(5, 150, 105, 0.55)" : "rgba(220, 38, 38, 0.55)",
        }));
      const macdData = pts
        .filter((p) => p.macd !== null)
        .map((p) => ({ time: toChartTime(p.time), value: p.macd as number }));
      const sigData = pts
        .filter((p) => p.macdSignal !== null)
        .map((p) => ({ time: toChartTime(p.time), value: p.macdSignal as number }));
      if (histData.length > 1) {
        const hSeries = chart.addSeries(HistogramSeries, { title: "MACD Hist" }, 1);
        hSeries.setData(histData);
        const mSeries = chart.addSeries(LineSeries, { color: "#0284C7", lineWidth: 2, title: "MACD" }, 1);
        mSeries.setData(macdData);
        const sSeries = chart.addSeries(LineSeries, { color: "#D97706", lineWidth: 1, title: "Signal" }, 1);
        sSeries.setData(sigData);
        chart.panes()[1]?.setHeight(110);
      }
    }

    chart.timeScale().fitContent();

    const handleResize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth;
      if (Math.abs(w - lastWidthRef.current) > 2) {
        lastWidthRef.current = w;
        chart.applyOptions({ width: w });
      }
    };
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      markersPluginRef.current = null;
      candleSeriesRef.current = null;
      priceLinesRef.current = [];
      chartRef.current = null;
      chart.remove();
    };
    // Recreate chart cleanly ONLY when bars, levels, height, oscillator pane, or table view change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bars, levels, cleanMarkers, isIntraday, tableView, height, oscillator, computed]);

  // Instant in-place overlay visibility updates (zero flicker or zoom reset!)
  useEffect(() => {
    supertrendRef.current?.applyOptions({ visible: showSupertrend, lastValueVisible: showSupertrend });
    vwapRef.current?.applyOptions({ visible: showVwap, lastValueVisible: showVwap });
    ema9Ref.current?.applyOptions({ visible: showEma, lastValueVisible: showEma });
    ema21Ref.current?.applyOptions({ visible: showEma, lastValueVisible: showEma });
    sma50Ref.current?.applyOptions({ visible: showSma, lastValueVisible: showSma });
    sma200Ref.current?.applyOptions({ visible: showSma, lastValueVisible: showSma });
    bbUpRef.current?.applyOptions({ visible: showBollinger });
    bbLowRef.current?.applyOptions({ visible: showBollinger });
  }, [showSupertrend, showVwap, showEma, showSma, showBollinger]);

  // Instant in-place toggle for Candle Patterns & News markers
  useEffect(() => {
    markersPluginRef.current?.setMarkers(showPatterns ? cleanMarkers : []);
  }, [showPatterns, cleanMarkers]);

  // Instant in-place toggle for Support / Resistance price lines
  useEffect(() => {
    const cs = candleSeriesRef.current;
    if (!cs) return;
    for (const pl of priceLinesRef.current) {
      try {
        cs.removePriceLine(pl);
      } catch {
        // already removed
      }
    }
    priceLinesRef.current = [];
    if (showLevels) {
      for (const sup of levels.support.slice(0, 2)) {
        priceLinesRef.current.push(
          cs.createPriceLine({
            price: sup,
            color: "#059669",
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: "Sup",
          })
        );
      }
      for (const res of levels.resistance.slice(0, 2)) {
        priceLinesRef.current.push(
          cs.createPriceLine({
            price: res,
            color: "#DC2626",
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: "Res",
          })
        );
      }
    }
  }, [showLevels, levels]);

  // Instant in-place Day/Night chart palette update (zero zoom reset or flicker!)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: chartIsDark ? "#0B1220" : "#FFFFFF" },
        textColor: chartIsDark ? "#CBD5E1" : "#475569",
      },
      grid: {
        vertLines: { color: chartIsDark ? "#1E293B" : "#E2E8F0" },
        horzLines: { color: chartIsDark ? "#1E293B" : "#E2E8F0" },
      },
      rightPriceScale: {
        borderColor: chartIsDark ? "#334155" : "#DCE5EF",
      },
      timeScale: {
        borderColor: chartIsDark ? "#334155" : "#DCE5EF",
      },
    });
  }, [chartIsDark]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions({
      rightPriceScale: {
        autoScale: autoY,
      },
      handleScroll: {
        mouseWheel: chartLocked,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: !autoY,
      },
      handleScale: {
        mouseWheel: chartLocked,
        pinch: true,
        axisPressedMouseMove: {
          time: true,
          price: true,
        },
        axisDoubleClickReset: {
          time: true,
          price: true,
        },
      },
    });
  }, [chartLocked, autoY]);

  const handleResetView = () => {
    const chart = chartRef.current;
    if (!chart) return;
    setAutoY(true);
    chart.priceScale("right").applyOptions({ autoScale: true });
    chart.timeScale().fitContent();
  };

  const openExpandedChart = () => {
    const qs = new URLSearchParams({ symbol, period });
    if (interval) qs.set("interval", interval);
    router.push(`/charts?${qs.toString()}`);
  };

  const sig = computed.signal;
  const sigStyle =
    sig.bias === "Bullish"
      ? "border-emerald-300 bg-emerald-50/80 text-emerald-900"
      : sig.bias === "Bearish"
      ? "border-red-300 bg-red-50/80 text-red-900"
      : "border-amber-300 bg-amber-50/80 text-amber-900";

  return (
    <section
      aria-label={`${symbol} Price Chart`}
      className={`w-full max-w-full overflow-hidden rounded-2xl border backdrop-blur-md shadow-sm p-3.5 sm:p-4 transition-colors duration-300 ${
        chartIsDark ? "chart-force-dark" : "chart-force-light"
      }`}
    >
      {/* Top Educational Live Chart Signal Strip — clean 1-line summary */}
      {bars.length > 0 && (
        <div className={`mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${sigStyle}`}>
          <div className="flex flex-wrap items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="font-bold">{isHi ? sig.headlineHi : sig.headlineEn}</span>
          </div>
          <span className="text-xs font-medium opacity-80">
            {isHi ? "शैक्षिक संकेत (Buy/Sell सलाह नहीं)" : "Educational study only"}
          </span>
        </div>
      )}

      {/* Macro Periods + Intraday Timeframes */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              disabled={loadingPeriod}
              onClick={() => onChangePeriod(p)}
              className={`min-h-[32px] shrink-0 rounded-lg px-2.5 text-xs font-semibold transition ${
                period === p && !interval
                  ? "bg-emerald-700 text-white"
                  : "bg-slate-50 text-slate-600 hover:bg-emerald-50 hover:text-slate-900"
              }`}
            >
              {p}
            </button>
          ))}

          {onChangeInterval && (
            <>
              <span className="mx-1 shrink-0 text-slate-300" aria-hidden="true">|</span>
              {MINUTE_INTERVALS.map((iv) => (
                <button
                  key={iv}
                  type="button"
                  disabled={loadingPeriod}
                  onClick={() => onChangeInterval(iv)}
                  className={`min-h-[32px] shrink-0 rounded-lg px-2 text-xs font-semibold transition ${
                    interval === iv
                      ? "bg-amber-700 text-white shadow-xs"
                      : "bg-amber-50/70 text-amber-700 hover:bg-amber-100"
                  }`}
                >
                  {iv}
                </button>
              ))}
            </>
          )}
        </div>

        {/* Chart Tools Row + Beginner Note right next to Table */}
        <div className="flex flex-wrap items-center gap-1.5">
          {onToggleAutoLive && !tableView && (
            <button
              type="button"
              onClick={onToggleAutoLive}
              aria-pressed={autoLive}
              title="Auto-refresh delayed free candles every 15s"
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition ${
                autoLive
                  ? "border-emerald-400 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-700"
              }`}
            >
              <Radio className={`h-3 w-3 ${autoLive ? "animate-pulse text-emerald-700" : ""}`} aria-hidden="true" />
              {autoLive ? "Live 15s: ON" : "Live 15s"}
            </button>
          )}
          {!tableView && bars.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setChartLocked((v) => !v)}
                aria-pressed={chartLocked}
                title="Lock mouse scroll strictly inside this chart (page will not scroll)"
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition ${
                  chartLocked
                    ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-700"
                }`}
              >
                {chartLocked ? (
                  <Lock className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Unlock className="h-3 w-3" aria-hidden="true" />
                )}
                {chartLocked ? "Chart Locked" : "Lock Chart"}
              </button>

              <button
                type="button"
                onClick={() => setAutoY((v) => !v)}
                aria-pressed={!autoY}
                title="Free Drag Y allows dragging price axis vertically"
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition ${
                  !autoY
                    ? "border-amber-400 bg-amber-50 text-amber-700"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-700"
                }`}
              >
                <Move className="h-3 w-3" aria-hidden="true" />
                {autoY ? "Auto Y" : "Free Y"}
              </button>

              <button
                type="button"
                onClick={handleResetView}
                title="Reset chart zoom and vertical scale"
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-600 hover:border-emerald-700 hover:text-emerald-700"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Fit
              </button>

              {allowExpand && (
                <button
                  type="button"
                  onClick={openExpandedChart}
                  title="Open full-screen static Pro Chart (or double-click chart)"
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <Maximize2 className="h-3 w-3" aria-hidden="true" />
                  Full Chart
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setTableView((v) => !v)}
            className="min-h-[32px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
          >
            {tableView ? "Chart" : "Table"}
          </button>

          {!tableView && bars.length > 0 && (
            <StarlightThemeSwitch
              isDark={chartIsDark}
              onToggle={() => setChartThemeOverride(chartIsDark ? "light" : "dark")}
              compact
              label={
                isHi
                  ? chartIsDark
                    ? "चार्ट डे मोड में देखें"
                    : "चार्ट नाइट मोड में देखें"
                  : chartIsDark
                  ? "Switch Chart to Day Mode"
                  : "Switch Chart to Night Mode"
              }
            />
          )}

          {!tableView && bars.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200/80 bg-amber-50/75 px-2.5 py-1 text-xs font-medium text-amber-700">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {isHi
                ? "टिप: नीचे इंडिकेटर चुनें"
                : "Tip: Tap any indicator below"}
            </span>
          )}
        </div>
      </div>

      {/* Tap-to-Add TradingView Indicators Row (All OFF initially, wraps cleanly with zero clipping) */}
      {!tableView && bars.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: "Supertrend", hint: "Supertrend (10,3)", active: showSupertrend, toggle: () => setShowSupertrend((v) => !v), color: "#059669" },
              { label: "VWAP", hint: "Session VWAP", active: showVwap, toggle: () => setShowVwap((v) => !v), color: "#D97706" },
              { label: "EMA", hint: "EMA 9 & 21", active: showEma, toggle: () => setShowEma((v) => !v), color: "#0284C7" },
              { label: "SMA", hint: "SMA 50 & 200", active: showSma, toggle: () => setShowSma((v) => !v), color: "#047857" },
              { label: "Bollinger", hint: "Bollinger Bands (20,2)", active: showBollinger, toggle: () => setShowBollinger((v) => !v), color: "#64748B" },
              { label: "Levels", hint: "Support & Resistance", active: showLevels, toggle: () => setShowLevels((v) => !v), color: "#DC2626" },
              { label: "Patterns", hint: "Candlestick Patterns & News", active: showPatterns, toggle: () => setShowPatterns((v) => !v), color: "#7C3AED" },
            ].map((ind) => (
              <button
                key={ind.label}
                type="button"
                title={ind.hint}
                onClick={ind.toggle}
                aria-pressed={ind.active}
                className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
                  ind.active
                    ? "border-emerald-600 bg-emerald-50 text-slate-900 shadow-2xs"
                    : "border-slate-200/80 bg-white text-slate-600 hover:border-emerald-300"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: ind.color }}
                  aria-hidden="true"
                />
                {ind.label}
              </button>
            ))}

            {/* Oscillator Sub-Pane Switcher */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {(["off", "rsi", "macd"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setOscillator(mode)}
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    oscillator === mode
                      ? "bg-emerald-700 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {mode === "off" ? "Off" : mode.toUpperCase()}
                </button>
              ))}
            </div>

            {hasActiveIndicators && (
              <button
                type="button"
                onClick={clearAllIndicators}
                className="min-h-[30px] rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                {isHi ? "साफ़ करें" : "Clear"}
              </button>
            )}
          </div>

          <span className="text-xs text-slate-600">
            {chartLocked
              ? isHi ? "माउस स्क्रॉल चार्ट ज़ूम के लिए लॉक है" : "Mouse scroll zooms chart only"
              : allowExpand
              ? isHi ? "बड़ा चार्ट खोलने के लिए चार्ट पर डबल क्लिक करें" : "Double-click chart to open Full View"
              : isHi ? "चार्ट ड्रैग करके समय और मूल्य देखें" : "Drag chart to pan · Double-click axis to reset"}
          </span>
        </div>
      )}

      {bars.length === 0 ? (
        <div className="mt-4 flex h-64 items-center justify-center rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] text-sm text-[#475569]">
          Price history unavailable for this timeframe.
        </div>
      ) : tableView ? (
        <div className="mt-4 max-h-80 overflow-auto rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#DCE5EF] text-[#475569]">
                <th className="py-1.5 pr-3">Date / Time</th>
                <th className="py-1.5 pr-3">Open</th>
                <th className="py-1.5 pr-3">High</th>
                <th className="py-1.5 pr-3">Low</th>
                <th className="py-1.5 pr-3">Close</th>
                <th className="py-1.5">Volume</th>
              </tr>
            </thead>
            <tbody>
              {[...bars].reverse().slice(0, 30).map((b) => (
                <tr key={b.time} className="tabular-nums border-b border-[#DCE5EF]/40 text-[#0F172A]">
                  <td className="py-1.5 pr-3">{b.time}</td>
                  <td className="py-1.5 pr-3">{formatINR(b.open)}</td>
                  <td className="py-1.5 pr-3">{formatINR(b.high)}</td>
                  <td className="py-1.5 pr-3">{formatINR(b.low)}</td>
                  <td className="py-1.5 pr-3 font-semibold">{formatINR(b.close)}</td>
                  <td className="py-1.5">{b.volume.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          ref={containerRef}
          onDoubleClick={(e) => {
            if (!allowExpand || !containerRef.current) return;
            const rect = containerRef.current.getBoundingClientRect();
            if (e.clientX < rect.right - 68 && e.clientY < rect.bottom - 28) {
              openExpandedChart();
            }
          }}
          className={`mt-2.5 w-full max-w-full overflow-hidden rounded-xl border ${
            chartLocked ? "border-emerald-400 ring-2 ring-emerald-200/70" : "border-[#DCE5EF]"
          } ${allowExpand ? "cursor-zoom-in" : ""}`}
          aria-label={`Interactive candlestick chart for ${symbol}`}
        />
      )}
    </section>
  );
}
