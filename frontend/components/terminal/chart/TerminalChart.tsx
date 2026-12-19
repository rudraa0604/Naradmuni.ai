"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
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
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { Maximize2, Minimize2, RotateCcw, Table2, Trash2 } from "lucide-react";
import {
  normalizeComparePercent,
  toHeikinAshi,
  toUnixSeconds,
  type DrawingItem,
  type OverlaySeriesInput,
  type TerminalChartType,
  type TerminalCandleDTO,
} from "./chartUtils";

interface TerminalChartProps {
  symbol: string;
  currency: string;
  candles: TerminalCandleDTO[];
  liveCandle?: TerminalCandleDTO | null;
  compareSymbol?: string | null;
  compareCandles?: TerminalCandleDTO[];
  chartType: TerminalChartType;
  theme: "dark" | "light";
  logScale: boolean;
  activeTool: string;
  drawings: DrawingItem[];
  onAddDrawing?: (d: DrawingItem) => void;
  onClearDrawings?: () => void;
  indicatorOverlays?: OverlaySeriesInput[];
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

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

export function TerminalChart({
  symbol,
  currency,
  candles,
  liveCandle = null,
  compareSymbol = null,
  compareCandles = [],
  chartType,
  theme,
  logScale,
  activeTool,
  drawings,
  onAddDrawing,
  onClearDrawings,
  indicatorOverlays = [],
  loading = false,
  error = null,
  height = 440,
}: TerminalChartProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mainSeriesRef = useRef<ISeriesApi<any> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const volSeriesRef = useRef<ISeriesApi<any> | null>(null);

  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [showTable, setShowTable] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pendingStart, setPendingStart] = useState<{ x: number; y: number } | null>(null);
  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({ w: 800, h: height || 400 });
  const chartAreaRef = useRef<HTMLDivElement | null>(null);

  const displayCandles = useMemo(() => {
    return chartType === "heikin_ashi" ? toHeikinAshi(candles) : candles;
  }, [candles, chartType]);

  const volumeByTime = useMemo(() => {
    const m = new Map<number, number>();
    for (const c of candles) m.set(toUnixSeconds(c.timestamp), c.volume);
    return m;
  }, [candles]);

  const isDark = theme === "dark";
  const upColor = isDark ? "#34D399" : "#059669";
  const downColor = isDark ? "#F87171" : "#DC2626";
  const goldColor = "#F5B942";

  // Create & rebuild chart when structural settings change (not on every live tick)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const initW = el.clientWidth || 720;
    const initH = Math.max(220, el.clientHeight || height || 400);
    const chart = createChart(el, {
      width: initW,
      height: initH,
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
        autoScale: true,
      },
      timeScale: {
        borderColor: isDark ? "#1E293B" : "#CBD5E1",
        timeVisible: true,
        secondsVisible: false,
      },
    });
    chartRef.current = chart;

    // Main price series based on chart type
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let mainSeries: ISeriesApi<any>;
    if (chartType === "bar") {
      mainSeries = chart.addSeries(BarSeries, { upColor, downColor });
      mainSeries.setData(
        displayCandles.map((c) => ({
          time: toUnixSeconds(c.timestamp) as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    } else if (chartType === "line") {
      mainSeries = chart.addSeries(LineSeries, { color: goldColor, lineWidth: 2 });
      mainSeries.setData(
        displayCandles.map((c) => ({
          time: toUnixSeconds(c.timestamp) as UTCTimestamp,
          value: c.close,
        }))
      );
    } else if (chartType === "area") {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: goldColor,
        topColor: "rgba(245, 185, 66, 0.28)",
        bottomColor: "rgba(245, 185, 66, 0.02)",
        lineWidth: 2,
      });
      mainSeries.setData(
        displayCandles.map((c) => ({
          time: toUnixSeconds(c.timestamp) as UTCTimestamp,
          value: c.close,
        }))
      );
    } else if (chartType === "baseline") {
      const baseVal = displayCandles[0]?.close ?? 0;
      mainSeries = chart.addSeries(BaselineSeries, {
        baseValue: { type: "price", price: baseVal },
        topLineColor: upColor,
        bottomLineColor: downColor,
        topFillColor1: "rgba(52, 211, 153, 0.22)",
        topFillColor2: "rgba(52, 211, 153, 0.02)",
        bottomFillColor1: "rgba(248, 113, 113, 0.02)",
        bottomFillColor2: "rgba(248, 113, 113, 0.22)",
      });
      mainSeries.setData(
        displayCandles.map((c) => ({
          time: toUnixSeconds(c.timestamp) as UTCTimestamp,
          value: c.close,
        }))
      );
    } else if (chartType === "hollow") {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: "transparent",
        downColor,
        borderUpColor: upColor,
        borderDownColor: downColor,
        wickUpColor: upColor,
        wickDownColor: downColor,
      });
      mainSeries.setData(
        displayCandles.map((c) => ({
          time: toUnixSeconds(c.timestamp) as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    } else {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor,
        downColor,
        borderVisible: false,
        wickUpColor: upColor,
        wickDownColor: downColor,
      });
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
    mainSeriesRef.current = mainSeries;

    // Volume histogram at bottom 22%
    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
    });
    chart.priceScale("vol").applyOptions({
      scaleMargins: { top: 0.78, bottom: 0 },
    });
    volSeries.setData(
      candles.map((c) => ({
        time: toUnixSeconds(c.timestamp) as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? "rgba(52, 211, 153, 0.35)" : "rgba(248, 113, 113, 0.35)",
      }))
    );
    volSeriesRef.current = volSeries;

    // Indicator overlay hook (Step 3 will pass real backend-calculated lines here)
    for (const overlay of indicatorOverlays) {
      if (overlay.pane === "separate") continue;
      const line = chart.addSeries(LineSeries, {
        color: overlay.color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        title: overlay.label,
      });
      line.setData(
        overlay.points.map((pt) => ({
          time: toUnixSeconds(pt.timestamp) as UTCTimestamp,
          value: pt.value,
        }))
      );
    }

    // Multi-symbol compare overlay (left scale normalized % change)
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
      }
    }

    // Crosshair OHLCV tooltip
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
      const tStr = Number.isFinite(tNum) ? new Date(tNum * 1000).toISOString().replace("T", " ").slice(0, 16) : String(param.time);
      const closeVal = d.close ?? d.value ?? 0;
      setTooltip({
        time: tStr,
        open: d.open ?? closeVal,
        high: d.high ?? closeVal,
        low: d.low ?? closeVal,
        close: closeVal,
        volume: volumeByTime.get(tNum) ?? 0,
      });
    });

    chart.timeScale().fitContent();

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
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      volSeriesRef.current = null;
    };
  }, [displayCandles, candles, chartType, isDark, logScale, height, compareSymbol, compareCandles, indicatorOverlays, upColor, downColor, volumeByTime]);

  // Incremental live tick update without re-rendering full history
  useEffect(() => {
    if (!liveCandle || !mainSeriesRef.current || !volSeriesRef.current) return;
    if (chartType === "heikin_ashi") return; // keep pure transform consistent
    const t = toUnixSeconds(liveCandle.timestamp) as UTCTimestamp;
    try {
      if (chartType === "line" || chartType === "area" || chartType === "baseline") {
        mainSeriesRef.current.update({ time: t, value: liveCandle.close });
      } else {
        mainSeriesRef.current.update({
          time: t,
          open: liveCandle.open,
          high: liveCandle.high,
          low: liveCandle.low,
          close: liveCandle.close,
        });
      }
      volSeriesRef.current.update({
        time: t,
        value: liveCandle.volume,
        color: liveCandle.close >= liveCandle.open ? "rgba(52, 211, 153, 0.35)" : "rgba(248, 113, 113, 0.35)",
      });
    } catch {
      // Ignore out-of-order tick older than latest candle safely
    }
  }, [liveCandle, chartType]);

  const handleResetView = () => {
    chartRef.current?.timeScale().fitContent();
    chartRef.current?.priceScale("right").applyOptions({ autoScale: true });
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

  const handleOverlayClick = (e: MouseEvent<SVGSVGElement>) => {
    if (!drawingActive || !onAddDrawing) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 1000;
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 1000;

    if (activeTool === "hline") {
      onAddDrawing({ tool: "hline", payload: { y1: y, color: goldColor } });
      return;
    }
    if (activeTool === "vline") {
      onAddDrawing({ tool: "vline", payload: { x1: x, color: goldColor } });
      return;
    }
    if (activeTool === "text") {
      onAddDrawing({ tool: "text", payload: { x1: x, y1: y, label: "Note", color: goldColor } });
      return;
    }
    if (!pendingStart) {
      setPendingStart({ x, y });
      return;
    }
    onAddDrawing({
      tool: activeTool as DrawingItem["tool"],
      payload: { x1: pendingStart.x, y1: pendingStart.y, x2: x, y2: y, color: goldColor },
    });
    setPendingStart(null);
  };

  if (loading) {
    return (
      <div
        className="flex h-full min-h-[260px] w-full animate-pulse flex-col items-center justify-center rounded-lg border border-slate-800 bg-[#0B1220] text-xs text-slate-400"
      >
        Loading chart candles for {symbol}...
      </div>
    );
  }

  if (error || candles.length === 0) {
    return (
      <div
        className="flex h-full min-h-[260px] w-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-700 bg-[#0B1220] p-6 text-center"
      >
        <p className="text-sm font-semibold text-white">No chart data available for {symbol}</p>
        <p className="mt-1 text-xs text-slate-400">{error || "All providers returned unavailable or empty series."}</p>
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className={`relative flex h-full w-full min-h-0 flex-col overflow-hidden rounded-lg border ${isDark ? "border-slate-800 bg-[#0B1220]" : "border-slate-200 bg-white"}`}>
      {/* Compact chart header actions & live OHLCV readout */}
      <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-[11px] ${isDark ? "border-slate-800 text-slate-300" : "border-slate-200 text-slate-700"}`}>
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span className="font-bold">{symbol}</span>
          {tooltip ? (
            <>
              <span>{tooltip.time} UTC</span>
              <span>O: {tooltip.open.toFixed(2)}</span>
              <span>H: {tooltip.high.toFixed(2)}</span>
              <span>L: {tooltip.low.toFixed(2)}</span>
              <span className={tooltip.close >= tooltip.open ? "text-[#34D399]" : "text-[#F87171]"}>
                C: {tooltip.close.toFixed(2)} {currency}
              </span>
              <span>Vol: {tooltip.volume.toLocaleString()}</span>
            </>
          ) : (
            <span className="text-slate-400">Move cursor over chart for OHLCV values</span>
          )}
          {drawingActive && (
            <span className="rounded bg-[#F5B942]/20 px-2 py-0.5 font-semibold text-[#F5B942]">
              Drawing: {activeTool} {pendingStart ? "(click end point)" : "(click chart)"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {drawings.length > 0 && onClearDrawings && (
            <button
              type="button"
              onClick={onClearDrawings}
              title="Clear drawings"
              aria-label="Clear all drawings"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700/60 px-2 text-xs hover:bg-slate-800/60"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Clear ({drawings.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            title="Toggle text summary table"
            aria-label="Toggle accessible table view"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700/60 px-2 text-xs hover:bg-slate-800/60"
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{showTable ? "Chart" : "Table"}</span>
          </button>
          <button
            type="button"
            onClick={handleResetView}
            title="Reset zoom"
            aria-label="Reset chart zoom"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/60 hover:bg-slate-800/60"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title="Fullscreen"
            aria-label="Toggle fullscreen chart"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/60 hover:bg-slate-800/60"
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
                <th className="py-1.5 pr-3">Timestamp (UTC)</th>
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
                  <td className="py-1 pr-3">{c.timestamp}</td>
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

          {/* Interactive SVG Drawing Overlay */}
          <svg
            viewBox={`0 0 ${svgSize.w} ${svgSize.h}`}
            onClick={handleOverlayClick}
            className={`absolute inset-0 h-full w-full ${drawingActive ? "cursor-crosshair pointer-events-auto" : "pointer-events-none"}`}
            aria-hidden={!drawingActive}
          >
            {drawings.map((d, idx) => {
              const col = d.payload.color || goldColor;
              const x1 = (d.payload.x1 ?? 0) * svgSize.w;
              const y1 = (d.payload.y1 ?? 0) * svgSize.h;
              const x2 = (d.payload.x2 ?? d.payload.x1 ?? 0) * svgSize.w;
              const y2 = (d.payload.y2 ?? d.payload.y1 ?? 0) * svgSize.h;

              if (d.tool === "hline") {
                return <line key={d.id ?? idx} x1={0} y1={y1} x2={svgSize.w} y2={y1} stroke={col} strokeWidth={1.5} strokeDasharray="4 4" />;
              }
              if (d.tool === "vline") {
                return <line key={d.id ?? idx} x1={x1} y1={0} x2={x1} y2={svgSize.h} stroke={col} strokeWidth={1.5} strokeDasharray="4 4" />;
              }
              if (d.tool === "rect") {
                return (
                  <rect
                    key={d.id ?? idx}
                    x={Math.min(x1, x2)}
                    y={Math.min(y1, y2)}
                    width={Math.abs(x2 - x1)}
                    height={Math.abs(y2 - y1)}
                    fill="rgba(245,185,66,0.12)"
                    stroke={col}
                    strokeWidth={1.5}
                  />
                );
              }
              if (d.tool === "fib") {
                const top = Math.min(y1, y2);
                const span = Math.abs(y2 - y1);
                return (
                  <g key={d.id ?? idx}>
                    {FIB_LEVELS.map((lvl) => {
                      const fy = top + span * lvl;
                      return (
                        <g key={lvl}>
                          <line x1={Math.min(x1, x2)} y1={fy} x2={Math.max(x1, x2)} y2={fy} stroke={col} strokeWidth={1} strokeOpacity={0.75} />
                          <text x={Math.min(x1, x2) + 4} y={fy - 3} fill={col} fontSize={10}>
                            {(lvl * 100).toFixed(1)}%
                          </text>
                        </g>
                      );
                    })}
                  </g>
                );
              }
              if (d.tool === "text") {
                return (
                  <text key={d.id ?? idx} x={x1} y={y1} fill={col} fontSize={12} fontWeight={600}>
                    {d.payload.label || "Note"}
                  </text>
                );
              }
              if (d.tool === "ray") {
                const dx = x2 - x1 || 1;
                const slope = (y2 - y1) / dx;
                const rx = dx >= 0 ? svgSize.w : 0;
                const ry = y1 + slope * (rx - x1);
                return <line key={d.id ?? idx} x1={x1} y1={y1} x2={rx} y2={ry} stroke={col} strokeWidth={1.8} />;
              }
              // trendline or arrow
              return (
                <g key={d.id ?? idx}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} strokeWidth={1.8} />
                  {d.tool === "arrow" && <circle cx={x2} cy={y2} r={4} fill={col} />}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
