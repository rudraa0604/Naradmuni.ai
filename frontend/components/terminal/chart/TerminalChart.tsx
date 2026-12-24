"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { Eye, EyeOff, Maximize2, Minimize2, RotateCcw, Table2, X } from "lucide-react";
import {
  formatChartDateTimeIST,
  formatChartTickIST,
  isIntradayTimeframe,
  normalizeComparePercent,
  toHeikinAshi,
  toUnixSeconds,
  type ActiveStrategyBadge,
  type ChartMarkerInput,
  type ChartPaperPosition,
  type DrawingItem,
  type OverlaySeriesInput,
  type TerminalChartType,
  type TerminalCandleDTO,
} from "./chartUtils";
import { DrawingLayer } from "./DrawingLayer";

interface TerminalChartProps {
  symbol: string;
  currency: string;
  timeframe?: string;
  candles: TerminalCandleDTO[];
  liveCandle?: TerminalCandleDTO | null;
  compareSymbol?: string | null;
  compareCandles?: TerminalCandleDTO[];
  chartType: TerminalChartType;
  theme: "dark" | "light";
  logScale: boolean;
  activeTool: string;
  drawings: DrawingItem[];
  drawingsHidden?: boolean;
  onAddDrawing?: (d: DrawingItem) => void;
  onUpdateDrawing?: (index: number, next: DrawingItem) => void;
  onDeleteDrawing?: (index: number) => void;
  onDuplicateDrawing?: (index: number) => void;
  onToolDone?: () => void;
  indicatorOverlays?: OverlaySeriesInput[];
  markers?: ChartMarkerInput[];
  activeStrategyBadges?: ActiveStrategyBadge[];
  paperPositions?: ChartPaperPosition[];
  onRemoveStrategy?: (id: string) => void;
  onOpenPaperOrder?: (side: "BUY" | "SELL") => void;
  loading?: boolean;
  error?: string | null;
  height?: number;
}

interface TooltipData {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export function TerminalChart({
  symbol,
  currency,
  timeframe = "1d",
  candles,
  liveCandle = null,
  compareSymbol = null,
  compareCandles = [],
  chartType,
  theme,
  logScale,
  activeTool,
  drawings,
  drawingsHidden = false,
  onAddDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onDuplicateDrawing,
  onToolDone,
  indicatorOverlays = [],
  markers = [],
  activeStrategyBadges = [],
  paperPositions = [],
  onRemoveStrategy,
  onOpenPaperOrder,
  loading = false,
  error = null,
  height = 440,
}: TerminalChartProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartAreaRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mainSeriesRef = useRef<ISeriesApi<any> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const volSeriesRef = useRef<ISeriesApi<any> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const overlaySeriesRef = useRef<ISeriesApi<any>[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const compareSeriesRef = useRef<ISeriesApi<any> | null>(null);
  const markersPluginRef = useRef<ReturnType<typeof createSeriesMarkers<Time>> | null>(null);
  const markersRef = useRef<SeriesMarker<Time>[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const posPriceLinesRef = useRef<any[]>([]);
  const timeframeRef = useRef<string>(timeframe);
  const volumeByTime = useMemo(() => {
    const m = new Map<number, number>();
    for (const c of candles) m.set(toUnixSeconds(c.timestamp), c.volume);
    return m;
  }, [candles]);
  const volumeByTimeRef = useRef<Map<number, number>>(volumeByTime);

  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [showTable, setShowTable] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [autoY, setAutoY] = useState(true);
  const [volRemoved, setVolRemoved] = useState(false);
  const [volHidden, setVolHidden] = useState(false);
  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({ w: 800, h: height || 400 });
  const latestVol = candles.length > 0 ? candles[candles.length - 1].volume : 0;
  const latestPrice = liveCandle?.close ?? (candles.length > 0 ? candles[candles.length - 1].close : null);

  const displayCandles = useMemo(() => {
    return chartType === "heikin_ashi" ? toHeikinAshi(candles) : candles;
  }, [candles, chartType]);

  const isDark = theme === "dark";
  const upColor = isDark ? "#34D399" : "#059669";
  const downColor = isDark ? "#F87171" : "#DC2626";
  const goldColor = "#F5B942";

  const volHiddenRef = useRef(volHidden);
  const autoYRef = useRef(autoY);
  const hasFittedRef = useRef<string>("");

  useEffect(() => {
    timeframeRef.current = timeframe;
  }, [timeframe]);

  useEffect(() => {
    volumeByTimeRef.current = volumeByTime;
  }, [volumeByTime]);

  useEffect(() => {
    volHiddenRef.current = volHidden;
    if (volSeriesRef.current) {
      volSeriesRef.current.applyOptions({ visible: !volHidden });
    }
  }, [volHidden]);

  useEffect(() => {
    autoYRef.current = autoY;
    const chart = chartRef.current;
    if (chart) {
      chart.priceScale("right").applyOptions({ autoScale: autoY });
    }
  }, [autoY]);

  const chartVisible = !loading && !error && candles.length > 0 && !showTable;

  // 1. Create the chart & main series ONLY when visual theme/scale/type/visibility actually changes.
  //    NEVER destroys the chart when adding/removing indicators, strategies, volume, or clicking tools!
  useEffect(() => {
    if (!chartVisible) return;
    const el = containerRef.current;
    if (!el) return;

    const initW = el.clientWidth || 720;
    const initH = Math.max(220, el.clientHeight || height || 400);
    const chart = createChart(el, {
      width: initW,
      height: initH,
      localization: {
        locale: "en-IN",
        timeFormatter: (time: Time) => formatChartDateTimeIST(time, timeframeRef.current),
      },
      layout: {
        background: { type: ColorType.Solid, color: isDark ? "#0B1220" : "#FFFFFF" },
        textColor: isDark ? "#CBD5E1" : "#334155",
        fontFamily: "Inter, system-ui, sans-serif",
      },
      grid: {
        vertLines: { color: isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)" },
        horzLines: { color: isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)" },
      },
      crosshair: {
        vertLine: { color: goldColor, width: 1, style: 2 },
        horzLine: { color: goldColor, width: 1, style: 2 },
      },
      rightPriceScale: {
        borderColor: isDark ? "#1E293B" : "#CBD5E1",
        mode: logScale ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
        autoScale: autoYRef.current,
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: isDark ? "#1E293B" : "#CBD5E1",
        timeVisible: isIntradayTimeframe(timeframeRef.current),
        secondsVisible: false,
        tickMarkFormatter: (time: Time, tickMarkType: number) => formatChartTickIST(time, tickMarkType),
      },
      kineticScroll: {
        mouse: true,
        touch: true,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
      },
    });
    chartRef.current = chart;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let mainSeries: ISeriesApi<any>;
    if (chartType === "bar") {
      mainSeries = chart.addSeries(BarSeries, { upColor, downColor });
    } else if (chartType === "line") {
      mainSeries = chart.addSeries(LineSeries, { color: goldColor, lineWidth: 2 });
    } else if (chartType === "area") {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: goldColor,
        topColor: "rgba(245, 185, 66, 0.28)",
        bottomColor: "rgba(245, 185, 66, 0.02)",
        lineWidth: 2,
      });
    } else if (chartType === "baseline") {
      mainSeries = chart.addSeries(BaselineSeries, {
        baseValue: { type: "price", price: 0 },
        topLineColor: upColor,
        bottomLineColor: downColor,
        topFillColor1: "rgba(52, 211, 153, 0.22)",
        topFillColor2: "rgba(52, 211, 153, 0.02)",
        bottomFillColor1: "rgba(248, 113, 113, 0.02)",
        bottomFillColor2: "rgba(248, 113, 113, 0.22)",
      });
    } else if (chartType === "hollow") {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: "transparent",
        downColor,
        borderUpColor: upColor,
        borderDownColor: downColor,
        wickUpColor: upColor,
        wickDownColor: downColor,
      });
    } else {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor,
        downColor,
        borderVisible: false,
        wickUpColor: upColor,
        wickDownColor: downColor,
      });
    }
    mainSeriesRef.current = mainSeries;
    markersPluginRef.current = createSeriesMarkers<Time>(mainSeries, markersRef.current);

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setTooltip(null);
        return;
      }
      const d = param.seriesData.get(mainSeries) as { open?: number; high?: number; low?: number; close?: number; value?: number } | undefined;
      if (!d) {
        setTooltip(null);
        return;
      }
      const tNum = Number(param.time);
      const tStr = formatChartDateTimeIST(param.time, timeframeRef.current);
      const closeVal = d.close ?? d.value ?? 0;
      setTooltip({ time: tStr, open: d.open ?? closeVal, high: d.high ?? closeVal, low: d.low ?? closeVal, close: closeVal, volume: volumeByTimeRef.current.get(tNum) ?? 0 });
    });

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        const w = Math.floor(rect.width);
        const h = Math.max(200, Math.floor(rect.height));
        chart.applyOptions({ width: w, height: h });
        setSvgSize({ w, h });
      }
    });
    ro.observe(el);
    setSvgSize({ w: initW, h: initH });

    return () => {
      ro.disconnect();
      posPriceLinesRef.current = [];
      overlaySeriesRef.current = [];
      compareSeriesRef.current = null;
      markersPluginRef.current = null;
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      volSeriesRef.current = null;
    };
  }, [chartVisible, chartType, isDark, logScale, height, upColor, downColor]);

  // 2. Update timeScale options smoothly when timeframe changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions({
      localization: {
        locale: "en-IN",
        timeFormatter: (time: Time) => formatChartDateTimeIST(time, timeframe),
      },
      timeScale: {
        timeVisible: isIntradayTimeframe(timeframe),
      },
    });
  }, [timeframe, chartVisible]);

  // 3. Update main series candle data in-place (preserves user zoom/pan unless symbol/timeframe/chartType changed!)
  useEffect(() => {
    const chart = chartRef.current;
    const mainSeries = mainSeriesRef.current;
    if (!chart || !mainSeries || !chartVisible) return;

    if (chartType === "line" || chartType === "area" || chartType === "baseline") {
      if (chartType === "baseline" && displayCandles[0]) {
        mainSeries.applyOptions({ baseValue: { type: "price", price: displayCandles[0].close } });
      }
      mainSeries.setData(displayCandles.map((c) => ({ time: toUnixSeconds(c.timestamp) as UTCTimestamp, value: c.close })));
    } else {
      mainSeries.setData(
        displayCandles.map((c) => ({
          time: toUnixSeconds(c.timestamp) as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    }

    const fitKey = `${symbol}:${chartType}:${timeframe}`;
    if (hasFittedRef.current !== fitKey) {
      chart.timeScale().fitContent();
      hasFittedRef.current = fitKey;
    }
  }, [symbol, timeframe, chartType, displayCandles, chartVisible]);

  // 4. Add/remove/update Volume histogram series without recreating the chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartVisible) return;

    chart.priceScale("right").applyOptions({
      scaleMargins: { top: 0.08, bottom: volRemoved ? 0.06 : 0.22 },
    });

    if (volRemoved) {
      if (volSeriesRef.current) {
        try {
          chart.removeSeries(volSeriesRef.current);
        } catch {
          // ignore
        }
        volSeriesRef.current = null;
      }
      return;
    }

    if (!volSeriesRef.current) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "vol",
        visible: !volHiddenRef.current,
      });
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });
      volSeriesRef.current = volSeries;
    }
    volSeriesRef.current.setData(
      candles.map((c) => ({
        time: toUnixSeconds(c.timestamp) as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? "rgba(52, 211, 153, 0.35)" : "rgba(248, 113, 113, 0.35)",
      }))
    );
  }, [candles, volRemoved, chartVisible, chartType, isDark, logScale]);

  // 5. Incrementally update indicator & strategy line overlays WITHOUT rebuilding the chart or resetting zoom!
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartVisible) return;

    for (const oldLine of overlaySeriesRef.current) {
      try {
        chart.removeSeries(oldLine);
      } catch {
        // ignore
      }
    }
    overlaySeriesRef.current = [];

    for (const overlay of indicatorOverlays) {
      if (overlay.pane === "separate" || !overlay.points.length) continue;
      const line = chart.addSeries(LineSeries, {
        color: overlay.color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        title: overlay.label,
      });
      line.setData(overlay.points.map((pt) => ({ time: toUnixSeconds(pt.timestamp) as UTCTimestamp, value: pt.value })));
      overlaySeriesRef.current.push(line);
    }
  }, [indicatorOverlays, chartVisible, chartType, isDark, logScale]);

  // 6. Incrementally update optional compare overlay WITHOUT rebuilding the chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chartVisible) return;

    if (compareSeriesRef.current) {
      try {
        chart.removeSeries(compareSeriesRef.current);
      } catch {
        // ignore
      }
      compareSeriesRef.current = null;
    }

    if (compareSymbol && compareCandles.length > 1) {
      const cmp = normalizeComparePercent(compareCandles);
      if (cmp.length > 1) {
        const cmpSeries = chart.addSeries(LineSeries, {
          color: "#60A5FA",
          lineWidth: 2,
          priceScaleId: "compare",
          title: `${compareSymbol} %`,
        });
        chart.priceScale("compare").applyOptions({ visible: true, scaleMargins: { top: 0.1, bottom: 0.25 } });
        cmpSeries.setData(cmp.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        compareSeriesRef.current = cmpSeries;
      }
    }
  }, [compareSymbol, compareCandles, chartVisible, chartType, isDark, logScale]);

  // Draw virtual paper position entry lines + live floating P&L directly on the chart
  useEffect(() => {
    const series = mainSeriesRef.current;
    if (!series) return;
    for (const line of posPriceLinesRef.current) {
      try {
        series.removePriceLine(line);
      } catch {
        // ignore removed series line
      }
    }
    posPriceLinesRef.current = [];

    if (!paperPositions.length) return;
    for (const pos of paperPositions) {
      if (!Number.isFinite(pos.avg_price) || pos.avg_price <= 0 || pos.qty <= 0) continue;
      const lot = Math.max(1, pos.lot_size || 1);
      const totalUnits = pos.qty * lot;
      const hasLive = latestPrice !== null && Number.isFinite(latestPrice);
      const pnl = hasLive ? (latestPrice - pos.avg_price) * totalUnits : 0;
      const pct = hasLive ? ((latestPrice - pos.avg_price) / pos.avg_price) * 100 : 0;
      const isProfit = pnl >= 0;
      const sign = isProfit ? "+" : "";
      const qtyLbl = lot > 1 ? `${pos.qty}L (${totalUnits})` : `${pos.qty}`;
      const title = hasLive
        ? `BUY ${qtyLbl} | P&L ${sign}${pnl.toFixed(2)} (${sign}${pct.toFixed(2)}%)`
        : `BUY ${qtyLbl} @ ${pos.avg_price.toFixed(2)}`;
      try {
        const line = series.createPriceLine({
          price: pos.avg_price,
          color: isProfit ? "#34D399" : "#F87171",
          lineWidth: 2,
          lineStyle: 2,
          axisLabelVisible: true,
          title,
        });
        posPriceLinesRef.current.push(line);
      } catch {
        // ignore safely
      }
    }
  }, [paperPositions, latestPrice, symbol, chartType, candles]);

  // Update strategy + candlestick pattern markers WITHOUT rebuilding the chart
  useEffect(() => {
    const converted: SeriesMarker<Time>[] = markers
      .map((m) => ({
        time: toUnixSeconds(m.timestamp) as UTCTimestamp,
        position: m.position,
        color: m.color,
        shape: m.shape,
        text: m.text,
      }))
      .filter((m) => Number.isFinite(Number(m.time)) && Number(m.time) > 0)
      .sort((a, b) => Number(a.time) - Number(b.time));
    markersRef.current = converted;
    try {
      markersPluginRef.current?.setMarkers(converted);
    } catch {
      // ignore invalid/out-of-range marker timestamps safely
    }
  }, [markers]);

  // True TradingView-style 1:1 vertical drag panning using an immutable snapshot on pointerdown.
  // Keeps the exact price span (to - from) constant so candles NEVER squash or explode!
  useEffect(() => {
    const area = chartAreaRef.current;
    if (!area || (activeTool !== "cursor" && activeTool !== "crosshair")) return;

    let dragging = false;
    let startY = 0;
    let snapFrom = 0;
    let snapTo = 0;
    let plotH = 320;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.pointerType === "touch") return;
      const rect = area.getBoundingClientRect();
      // Leave right price axis (~72px) and bottom time axis (~30px) to native lightweight-charts scaling
      if (e.clientX > rect.right - 72 || e.clientY > rect.bottom - 30) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-draw-idx]") || target?.closest("[data-handle-end]") || target?.closest("[data-vol-legend]")) return;

      const chart = chartRef.current;
      if (!chart) return;
      const vr = chart.priceScale("right").getVisibleRange();
      if (!vr || !Number.isFinite(vr.from) || !Number.isFinite(vr.to) || vr.to <= vr.from) return;

      dragging = true;
      startY = e.clientY;
      snapFrom = vr.from;
      snapTo = vr.to;
      plotH = Math.max(120, area.clientHeight - 30);
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const totalDy = e.clientY - startY;
      if (Math.abs(totalDy) < 3) return;
      const chart = chartRef.current;
      if (!chart) return;

      const span = snapTo - snapFrom;
      // Moving mouse UP (totalDy < 0) shifts visible price range DOWN -> candles glide UP 1:1
      const deltaPrice = (totalDy / plotH) * span;
      if (autoYRef.current) setAutoY(false);
      chart.priceScale("right").setVisibleRange({
        from: snapFrom + deltaPrice,
        to: snapTo + deltaPrice,
      });
    };

    const onUp = () => {
      dragging = false;
    };

    area.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      area.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [activeTool, candles.length, showTable]);

  useEffect(() => {
    if (!liveCandle || !mainSeriesRef.current || !volSeriesRef.current || chartType === "heikin_ashi") return;
    const t = toUnixSeconds(liveCandle.timestamp) as UTCTimestamp;
    try {
      if (chartType === "line" || chartType === "area" || chartType === "baseline") {
        mainSeriesRef.current.update({ time: t, value: liveCandle.close });
      } else {
        mainSeriesRef.current.update({ time: t, open: liveCandle.open, high: liveCandle.high, low: liveCandle.low, close: liveCandle.close });
      }
      volSeriesRef.current.update({
        time: t,
        value: liveCandle.volume,
        color: liveCandle.close >= liveCandle.open ? "rgba(52, 211, 153, 0.35)" : "rgba(248, 113, 113, 0.35)",
      });
    } catch {
      // ignore out-of-order ticks safely
    }
  }, [liveCandle, chartType]);

  const handleResetView = () => {
    setAutoY(true);
    chartRef.current?.priceScale("right").applyOptions({ autoScale: true });
    chartRef.current?.timeScale().fitContent();
  };

  const handleToggleFullscreen = () => {
    const el = wrapperRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const drawingActive = activeTool !== "cursor" && activeTool !== "crosshair";

  if (loading) {
    return (
      <div className="flex h-full min-h-[260px] w-full animate-pulse flex-col items-center justify-center rounded-lg border border-slate-800 bg-[#0B1220] text-xs text-slate-400">
        Loading chart candles for {symbol}...
      </div>
    );
  }

  if (error || candles.length === 0) {
    return (
      <div className="flex h-full min-h-[260px] w-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-700 bg-[#0B1220] p-6 text-center">
        <p className="text-sm font-semibold text-white">No chart data available for {symbol}</p>
        <p className="mt-1 text-xs text-slate-400">{error || "All providers returned unavailable or empty series."}</p>
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className={`relative flex h-full w-full min-h-0 flex-col overflow-hidden rounded-lg border ${isDark ? "border-slate-800 bg-[#0B1220]" : "border-slate-200 bg-white"}`}>
      <div className={`flex flex-wrap items-center justify-between gap-1.5 border-b px-2 py-1 text-[10.5px] sm:gap-2 sm:px-3 sm:py-1.5 sm:text-[11px] ${isDark ? "border-slate-800 text-slate-300" : "border-slate-200 text-slate-700"}`}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums sm:gap-x-3">
          <span className="font-bold text-white">{symbol}</span>
          {tooltip ? (
            <>
              <span className="hidden sm:inline">{tooltip.time}</span>
              <span>O: {tooltip.open.toFixed(2)}</span>
              <span>H: {tooltip.high.toFixed(2)}</span>
              <span>L: {tooltip.low.toFixed(2)}</span>
              <span className={tooltip.close >= tooltip.open ? "text-[#34D399]" : "text-[#F87171]"}>
                C: {tooltip.close.toFixed(2)} {currency}
              </span>
              <span className="hidden md:inline">Vol: {tooltip.volume.toLocaleString()}</span>
            </>
          ) : (
            <span className="truncate text-slate-400">
              <span className="sm:hidden">Tap chart for OHLC</span>
              <span className="hidden sm:inline">Hover chart for OHLCV · Click any drawing in Cursor mode to edit/move</span>
            </span>
          )}
          {drawingActive && (
            <span className="rounded bg-[#F5B942]/20 px-1.5 py-0.5 font-semibold text-[#F5B942]">
              {activeTool}
              <span className="hidden sm:inline"> (drag or click · Esc to cancel)</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {onOpenPaperOrder && (
            <div className="mr-0.5 flex items-center gap-1">
              <button
                type="button"
                onClick={() => onOpenPaperOrder("BUY")}
                title="Open Virtual Paper Buy Panel (no real orders)"
                className="inline-flex h-6 sm:h-7 items-center rounded-md border border-[#34D399]/60 bg-[#34D399]/90 px-2 text-[10px] sm:text-[11px] font-extrabold text-[#0B1220] hover:bg-[#34D399]"
              >
                Buy
              </button>
              <button
                type="button"
                onClick={() => onOpenPaperOrder("SELL")}
                title="Open Virtual Paper Sell Panel (no real orders)"
                className="inline-flex h-6 sm:h-7 items-center rounded-md border border-[#F87171]/60 bg-[#F87171]/90 px-2 text-[10px] sm:text-[11px] font-extrabold text-[#0B1220] hover:bg-[#F87171]"
              >
                Sell
              </button>
            </div>
          )}
          {volRemoved && (
            <button
              type="button"
              onClick={() => {
                setVolRemoved(false);
                setVolHidden(false);
              }}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[#F5B942]/50 bg-[#F5B942]/10 px-2 text-[11px] font-semibold text-[#F5B942] hover:bg-[#F5B942]/20"
            >
              + Vol
            </button>
          )}
          <button
            type="button"
            onClick={() => setAutoY((v) => !v)}
            title="Toggle Auto Y scale vs Free Vertical Drag"
            aria-pressed={!autoY}
            className={`inline-flex h-6 sm:h-7 items-center rounded-md border px-1.5 sm:px-2 text-[10px] sm:text-[11px] font-semibold transition ${
              !autoY
                ? "border-[#F5B942]/60 bg-[#F5B942]/15 text-[#F5B942]"
                : "border-slate-700/60 text-slate-300 hover:bg-slate-800/60"
            }`}
          >
            {autoY ? "Auto Y" : "Free Y"}
          </button>
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            title="Toggle text summary table"
            aria-label="Toggle accessible table view"
            className="inline-flex h-6 sm:h-7 items-center gap-1 rounded-md border border-slate-700/60 px-1.5 sm:px-2 text-[10px] sm:text-[11px] hover:bg-slate-800/60"
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{showTable ? "Chart" : "Table"}</span>
          </button>
          <button
            type="button"
            onClick={handleResetView}
            title="Reset zoom"
            aria-label="Reset chart zoom"
            className="inline-flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-md border border-slate-700/60 hover:bg-slate-800/60"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title="Fullscreen"
            aria-label="Toggle fullscreen chart"
            className="inline-flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-md border border-slate-700/60 hover:bg-slate-800/60"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {showTable ? (
        <div className="flex-1 min-h-0 overflow-auto p-3 text-xs tabular-nums">
          <p className="mb-2 text-slate-400">Accessible OHLCV table for {symbol} (latest 50 candles):</p>
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400">
                <th className="py-1.5 pr-3">Timestamp (IST)</th>
                <th className="py-1.5 pr-3">Open</th>
                <th className="py-1.5 pr-3">High</th>
                <th className="py-1.5 pr-3">Low</th>
                <th className="py-1.5 pr-3">Close</th>
                <th className="py-1.5">Volume</th>
              </tr>
            </thead>
            <tbody>
              {candles.slice(-50).reverse().map((c) => (
                <tr key={c.timestamp} className="border-b border-slate-800/70">
                  <td className="py-1 pr-3">{formatChartDateTimeIST(c.timestamp, timeframe)}</td>
                  <td className="py-1 pr-3">{c.open.toFixed(2)}</td>
                  <td className="py-1 pr-3">{c.high.toFixed(2)}</td>
                  <td className="py-1 pr-3">{c.low.toFixed(2)}</td>
                  <td className={`py-1 pr-3 font-semibold ${c.close >= c.open ? "text-[#34D399]" : "text-[#F87171]"}`}>
                    {c.close >= c.open ? "▲" : "▼"} {c.close.toFixed(2)}
                  </td>
                  <td className="py-1">{c.volume.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={chartAreaRef} className="relative flex-1 min-h-[220px] w-full">
          <div ref={containerRef} className="absolute inset-0 h-full w-full" aria-label={`${symbol} interactive ${chartType} chart`} />

          {/* TradingView-style top-left overlay legend stack (Vol + Active Strategies) */}
          <div data-vol-legend="1" className="absolute left-2.5 top-2 z-20 flex flex-col items-start gap-1">
            {!volRemoved && (
              <div
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] backdrop-blur-sm ${
                  isDark
                    ? "border-slate-700/70 bg-[#0F172A]/85 text-slate-200"
                    : "border-slate-300 bg-white/85 text-slate-800"
                }`}
              >
                <span className={volHidden ? "font-semibold text-slate-500 line-through" : "font-semibold"}>
                  Vol
                </span>
                <span className="tabular-nums text-[10px] text-slate-400">
                  {(tooltip ? tooltip.volume : latestVol).toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={() => setVolHidden((v) => !v)}
                  title={volHidden ? "Show Volume" : "Hide Volume"}
                  aria-label={volHidden ? "Show Volume" : "Hide Volume"}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-700/60 hover:text-white"
                >
                  {volHidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => setVolRemoved(true)}
                  title="Remove Volume"
                  aria-label="Remove Volume"
                  className="rounded p-0.5 text-slate-400 hover:bg-red-500/20 hover:text-[#F87171]"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {paperPositions.map((pos) => {
              const lot = Math.max(1, pos.lot_size || 1);
              const totalUnits = pos.qty * lot;
              const hasLive = latestPrice !== null && Number.isFinite(latestPrice);
              const pnl = hasLive ? (latestPrice - pos.avg_price) * totalUnits : 0;
              const pct = hasLive ? ((latestPrice - pos.avg_price) / pos.avg_price) * 100 : 0;
              const isProfit = pnl >= 0;
              const sign = isProfit ? "+" : "";
              const symCur = pos.currency === "INR" ? "₹" : "";
              const sufCur = pos.currency !== "INR" ? ` ${pos.currency}` : "";
              const qtyLabel = lot > 1 ? `${pos.qty} ${pos.qty === 1 ? "lot" : "lots"} (${totalUnits} qty)` : `${pos.qty}`;
              return (
                <div
                  key={pos.id}
                  className={`inline-flex flex-wrap items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold backdrop-blur-sm tabular-nums ${
                    isProfit
                      ? "border-[#34D399]/50 bg-[#052e22]/90 text-[#34D399]"
                      : "border-[#F87171]/50 bg-[#3b0f14]/90 text-[#F87171]"
                  }`}
                >
                  <span className="text-white">
                    BUY {qtyLabel} @ {symCur}
                    {pos.avg_price.toFixed(2)}
                    {sufCur}
                  </span>
                  {hasLive && (
                    <span>
                      · P&amp;L {sign}
                      {symCur}
                      {pnl.toFixed(2)}
                      {sufCur} ({sign}
                      {pct.toFixed(2)}%)
                    </span>
                  )}
                </div>
              );
            })}

            {activeStrategyBadges.map((b) => {
              const sigColor =
                b.status === "developing"
                  ? "text-[#F5B942]"
                  : b.label === "Bullish"
                  ? "text-[#34D399]"
                  : b.label === "Bearish"
                  ? "text-[#F87171]"
                  : "text-slate-400";
              return (
                <div
                  key={b.id}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10.5px] backdrop-blur-sm ${
                    isDark
                      ? "border-slate-700/70 bg-[#0F172A]/85 text-slate-200"
                      : "border-slate-300 bg-white/85 text-slate-800"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} />
                  <span className="font-semibold">{b.name}</span>
                  <span className={`font-bold ${sigColor}`}>
                    {b.marker} {b.label}
                  </span>
                  <span className="text-[9.5px] text-slate-400">
                    ({b.status === "developing" ? "dev" : b.status === "confirmed" ? "closed" : b.status})
                  </span>
                  {onRemoveStrategy && (
                    <button
                      type="button"
                      onClick={() => onRemoveStrategy(b.id)}
                      title={`Remove ${b.name}`}
                      aria-label={`Remove ${b.name}`}
                      className="rounded p-0.5 text-slate-400 hover:bg-red-500/20 hover:text-[#F87171]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <DrawingLayer
            svgSize={svgSize}
            activeTool={activeTool}
            drawings={drawings}
            hidden={drawingsHidden}
            onAddDrawing={onAddDrawing}
            onUpdateDrawing={onUpdateDrawing}
            onDeleteDrawing={onDeleteDrawing}
            onDuplicateDrawing={onDuplicateDrawing}
            onToolDone={onToolDone}
          />
        </div>
      )}
    </div>
  );
}
