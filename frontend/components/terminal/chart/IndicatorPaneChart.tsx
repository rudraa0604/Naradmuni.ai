"use client";

import { useEffect, useRef } from "react";
import { ColorType, HistogramSeries, LineSeries, createChart, type UTCTimestamp } from "lightweight-charts";
import { toUnixSeconds } from "./chartUtils";

interface PaneLine {
  key: string;
  color: string;
  points: { timestamp: string; value: number }[];
}

interface IndicatorPaneChartProps {
  title: string;
  lines: PaneLine[];
  theme: "dark" | "light";
  height?: number;
}

export function IndicatorPaneChart({
  title,
  lines,
  theme,
  height = 140,
}: IndicatorPaneChartProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const isDark = theme === "dark";

  useEffect(() => {
    const el = ref.current;
    if (!el || lines.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth || 720,
      height,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? "#0B1220" : "#FFFFFF" },
        textColor: isDark ? "#CBD5E1" : "#334155",
        fontFamily: "Inter, system-ui, sans-serif",
      },
      grid: {
        vertLines: { color: isDark ? "rgba(148,163,184,0.08)" : "rgba(15,23,42,0.06)" },
        horzLines: { color: isDark ? "rgba(148,163,184,0.08)" : "rgba(15,23,42,0.06)" },
      },
      rightPriceScale: { borderColor: isDark ? "#1E293B" : "#CBD5E1" },
      timeScale: { borderColor: isDark ? "#1E293B" : "#CBD5E1", timeVisible: true },
    });

    for (const line of lines) {
      if (line.points.length === 0) continue;
      if (line.key === "hist") {
        const s = chart.addSeries(HistogramSeries, { priceLineVisible: false, title: line.key });
        s.setData(
          line.points.map((p) => ({
            time: toUnixSeconds(p.timestamp) as UTCTimestamp,
            value: p.value,
            color: p.value >= 0 ? "rgba(52, 211, 153, 0.55)" : "rgba(248, 113, 113, 0.55)",
          }))
        );
      } else {
        const s = chart.addSeries(LineSeries, {
          color: line.color,
          lineWidth: 2,
          priceLineVisible: false,
          title: line.key,
        });
        s.setData(
          line.points.map((p) => ({
            time: toUnixSeconds(p.timestamp) as UTCTimestamp,
            value: p.value,
          }))
        );
      }
    }

    chart.timeScale().fitContent();
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0) chart.applyOptions({ width: Math.floor(rect.width) });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [lines, isDark, height]);

  return (
    <div className={`mt-2 rounded-xl border ${isDark ? "border-slate-800 bg-[#0B1220]" : "border-slate-200 bg-white"}`}>
      <div className="flex items-center justify-between border-b border-slate-800/70 px-3 py-1.5 text-[11px] font-semibold text-slate-300">
        <span>{title}</span>
        <span className="flex gap-2">
          {lines.map((l) => (
            <span key={l.key} style={{ color: l.color }}>
              {l.key}: {l.points[l.points.length - 1]?.value ?? "—"}
            </span>
          ))}
        </span>
      </div>
      <div ref={ref} style={{ height }} className="w-full" />
    </div>
  );
}
