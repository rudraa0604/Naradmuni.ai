"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Copy, Edit3, Trash2 } from "lucide-react";
import type { DrawingItem, DrawingToolType } from "./chartUtils";

const FIB_RET_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_EXT_LEVELS = [0, 0.618, 1.0, 1.272, 1.618, 2.0, 2.618];
const SWATCHES = ["#F5B942", "#34D399", "#F87171", "#60A5FA", "#A78BFA", "#FFFFFF"];

function dashForStyle(style?: "solid" | "dashed" | "dotted", isPreview = false): string | undefined {
  if (isPreview) return "4 3";
  if (style === "dashed") return "6 4";
  if (style === "dotted") return "2 3";
  return undefined;
}

interface DrawingLayerProps {
  svgSize: { w: number; h: number };
  activeTool: string;
  drawings: DrawingItem[];
  hidden: boolean;
  onAddDrawing?: (d: DrawingItem) => void;
  onUpdateDrawing?: (index: number, next: DrawingItem) => void;
  onDeleteDrawing?: (index: number) => void;
  onDuplicateDrawing?: (index: number) => void;
  onToolDone?: () => void;
}

type DragMode =
  | { kind: "none" }
  | { kind: "create"; start: { x: number; y: number } }
  | { kind: "brush"; points: [number, number][] }
  | { kind: "move"; index: number; start: { x: number; y: number }; orig: DrawingItem["payload"] }
  | { kind: "handle"; index: number; end: "p1" | "p2" };

export function DrawingLayer({
  svgSize,
  activeTool,
  drawings,
  hidden,
  onAddDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onDuplicateDrawing,
  onToolDone,
}: DrawingLayerProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [dblDeleteIdx, setDblDeleteIdx] = useState<number | null>(null);
  const [hoverPt, setHoverPt] = useState<{ x: number; y: number } | null>(null);
  const [previewBrush, setPreviewBrush] = useState<[number, number][]>([]);
  const dragRef = useRef<DragMode>({ kind: "none" });
  const [pendingStart, setPendingStart] = useState<{ x: number; y: number } | null>(null);
  const defaultColor = "#F5B942";

  const drawingActive = activeTool !== "cursor" && activeTool !== "crosshair";
  const selectedDrawing = selectedIdx !== null && drawings[selectedIdx] ? drawings[selectedIdx] : null;

  // Reset pending drawing on tool switch + keyboard shortcuts (Esc cancels, Delete removes selected)
  useEffect(() => {
    const t = setTimeout(() => {
      setPendingStart(null);
      setHoverPt(null);
      setPreviewBrush([]);
      dragRef.current = { kind: "none" };
      if (drawingActive) setSelectedIdx(null);
    }, 0);

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setPendingStart(null);
        setHoverPt(null);
        setPreviewBrush([]);
        setSelectedIdx(null);
        dragRef.current = { kind: "none" };
      } else if ((ev.key === "Delete" || ev.key === "Backspace") && selectedIdx !== null && onDeleteDrawing) {
        const tag = (ev.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        ev.preventDefault();
        onDeleteDrawing(selectedIdx);
        setSelectedIdx(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [activeTool, drawingActive, selectedIdx, onDeleteDrawing]);

  const normPt = (e: ReactPointerEvent<SVGSVGElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 1000)),
      y: Math.max(0, Math.min(1, Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 1000)),
    };
  };

  const handleSvgPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const pt = normPt(e);

    if (!drawingActive) {
      const target = e.target as SVGElement | null;
      const handleEl = target?.closest("[data-handle-end]") as SVGElement | null;
      if (handleEl) {
        const idx = Number(handleEl.getAttribute("data-draw-idx"));
        const end = handleEl.getAttribute("data-handle-end") as "p1" | "p2";
        if (Number.isInteger(idx) && drawings[idx]) {
          e.stopPropagation();
          setSelectedIdx(idx);
          dragRef.current = { kind: "handle", index: idx, end };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          return;
        }
      }
      const shapeEl = target?.closest("[data-draw-idx]") as SVGElement | null;
      if (shapeEl) {
        const idx = Number(shapeEl.getAttribute("data-draw-idx"));
        if (Number.isInteger(idx) && drawings[idx]) {
          e.stopPropagation();
          setSelectedIdx(idx);
          dragRef.current = {
            kind: "move",
            index: idx,
            start: pt,
            orig: { ...drawings[idx].payload },
          };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          return;
        }
      }
      setSelectedIdx(null);
      return;
    }
    if (!onAddDrawing) return;

    e.preventDefault();
    e.stopPropagation();

    if (activeTool === "hline") {
      onAddDrawing({ tool: "hline", payload: { y1: pt.y, color: defaultColor, lineWidth: 2, lineStyle: "dashed" } });
      onToolDone?.();
      return;
    }
    if (activeTool === "vline") {
      onAddDrawing({ tool: "vline", payload: { x1: pt.x, color: defaultColor, lineWidth: 2, lineStyle: "dashed" } });
      onToolDone?.();
      return;
    }
    if (activeTool === "text" || activeTool === "callout") {
      const label = typeof window !== "undefined" ? window.prompt("Enter annotation text:", "Key zone") : "Note";
      if (label && label.trim()) {
        onAddDrawing({
          tool: activeTool as DrawingToolType,
          payload: { x1: pt.x, y1: pt.y, label: label.trim().slice(0, 80), color: defaultColor, lineWidth: 2 },
        });
      }
      onToolDone?.();
      return;
    }
    if (activeTool === "brush") {
      dragRef.current = { kind: "brush", points: [[pt.x, pt.y]] };
      setPreviewBrush([[pt.x, pt.y]]);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    if (!pendingStart) {
      setPendingStart(pt);
      setHoverPt(pt);
      dragRef.current = { kind: "create", start: pt };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    // Second click finishes 2-point drawing
    onAddDrawing({
      tool: activeTool as DrawingToolType,
      payload: {
        x1: pendingStart.x,
        y1: pendingStart.y,
        x2: pt.x,
        y2: pt.y,
        color:
          activeTool === "bullish_box"
            ? "#34D399"
            : activeTool === "bearish_box"
            ? "#F87171"
            : defaultColor,
        lineWidth: 2,
        lineStyle: "solid",
      },
    });
    setPendingStart(null);
    setHoverPt(null);
    dragRef.current = { kind: "none" };
    onToolDone?.();
  };

  const handleSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const pt = normPt(e);
    const mode = dragRef.current;

    if (mode.kind === "brush") {
      const next = [...mode.points, [pt.x, pt.y] as [number, number]];
      mode.points = next;
      setPreviewBrush(next);
      return;
    }
    if (mode.kind === "move" && onUpdateDrawing) {
      const dx = pt.x - mode.start.x;
      const dy = pt.y - mode.start.y;
      const orig = mode.orig;
      const curr = drawings[mode.index];
      if (!curr) return;
      const movedPayload: DrawingItem["payload"] = { ...orig };
      if (typeof orig.x1 === "number") movedPayload.x1 = Math.max(0, Math.min(1, orig.x1 + dx));
      if (typeof orig.y1 === "number") movedPayload.y1 = Math.max(0, Math.min(1, orig.y1 + dy));
      if (typeof orig.x2 === "number") movedPayload.x2 = Math.max(0, Math.min(1, orig.x2 + dx));
      if (typeof orig.y2 === "number") movedPayload.y2 = Math.max(0, Math.min(1, orig.y2 + dy));
      if (orig.points) {
        movedPayload.points = orig.points.map(([px, py]) => [
          Math.max(0, Math.min(1, px + dx)),
          Math.max(0, Math.min(1, py + dy)),
        ]);
      }
      onUpdateDrawing(mode.index, { ...curr, payload: movedPayload });
      return;
    }
    if (mode.kind === "handle" && onUpdateDrawing) {
      const curr = drawings[mode.index];
      if (!curr) return;
      const nextPayload =
        mode.end === "p1"
          ? { ...curr.payload, x1: pt.x, y1: pt.y }
          : { ...curr.payload, x2: pt.x, y2: pt.y };
      onUpdateDrawing(mode.index, { ...curr, payload: nextPayload });
      return;
    }
    if (drawingActive) {
      setHoverPt(pt);
    }
  };

  const handleSvgPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const mode = dragRef.current;
    const pt = normPt(e);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (mode.kind === "brush" && onAddDrawing && mode.points.length >= 2) {
      onAddDrawing({
        tool: "brush",
        payload: { points: mode.points, color: defaultColor, lineWidth: 2, lineStyle: "solid" },
      });
      setPreviewBrush([]);
      dragRef.current = { kind: "none" };
      onToolDone?.();
      return;
    }
    if (mode.kind === "create" && onAddDrawing) {
      const dist = Math.hypot(pt.x - mode.start.x, pt.y - mode.start.y);
      if (dist > 0.015) {
        onAddDrawing({
          tool: activeTool as DrawingToolType,
          payload: {
            x1: mode.start.x,
            y1: mode.start.y,
            x2: pt.x,
            y2: pt.y,
            color:
              activeTool === "bullish_box"
                ? "#34D399"
                : activeTool === "bearish_box"
                ? "#F87171"
                : defaultColor,
            lineWidth: 2,
            lineStyle: "solid",
          },
        });
        setPendingStart(null);
        setHoverPt(null);
        onToolDone?.();
      }
      dragRef.current = { kind: "none" };
      return;
    }
    dragRef.current = { kind: "none" };
  };

  const renderShape = (d: DrawingItem, idx: number, isPreview: boolean) => {
    const col = d.payload.color || defaultColor;
    const sw = d.payload.lineWidth || 2;
    const dash = dashForStyle(d.payload.lineStyle, isPreview);
    const isSel = !isPreview && selectedIdx === idx;
    const x1 = (d.payload.x1 ?? 0) * svgSize.w;
    const y1 = (d.payload.y1 ?? 0) * svgSize.h;
    const x2 = (d.payload.x2 ?? d.payload.x1 ?? 0) * svgSize.w;
    const y2 = (d.payload.y2 ?? d.payload.y1 ?? 0) * svgSize.h;
    const canInteract = !drawingActive && !isPreview;
    const showHandles = isSel && !["hline", "vline", "text", "callout", "brush"].includes(d.tool);

    let shapeNode: React.ReactNode = null;
    if (d.tool === "hline") {
      shapeNode = <line x1={0} y1={y1} x2={svgSize.w} y2={y1} stroke={col} strokeWidth={sw + (isSel ? 1 : 0)} strokeDasharray={dash} />;
    } else if (d.tool === "vline") {
      shapeNode = <line x1={x1} y1={0} x2={x1} y2={svgSize.h} stroke={col} strokeWidth={sw + (isSel ? 1 : 0)} strokeDasharray={dash} />;
    } else if (d.tool === "brush" && d.payload.points && d.payload.points.length >= 2) {
      const pathD = d.payload.points
        .map(([px, py], i) => `${i === 0 ? "M" : "L"} ${px * svgSize.w} ${py * svgSize.h}`)
        .join(" ");
      shapeNode = <path d={pathD} fill="none" stroke={col} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />;
    } else if (d.tool === "rect" || d.tool === "price_range" || d.tool === "bullish_box" || d.tool === "bearish_box") {
      const left = Math.min(x1, x2);
      const top = Math.min(y1, y2);
      const w = Math.max(2, Math.abs(x2 - x1));
      const h = Math.max(2, Math.abs(y2 - y1));
      const fillCol =
        d.tool === "bullish_box"
          ? "rgba(52,211,153,0.18)"
          : d.tool === "bearish_box"
          ? "rgba(248,113,113,0.18)"
          : d.tool === "price_range"
          ? "rgba(96,165,250,0.15)"
          : "rgba(245,185,66,0.12)";
      const labelTxt =
        d.tool === "price_range"
          ? `${y2 < y1 ? "▲" : "▼"} ${Math.abs((y2 - y1) / Math.max(1, svgSize.h) * 100).toFixed(1)}% height`
          : d.tool === "bullish_box"
          ? "Bullish Study Zone"
          : d.tool === "bearish_box"
          ? "Bearish Study Zone"
          : null;
      shapeNode = (
        <g>
          <rect x={left} y={top} width={w} height={h} fill={fillCol} stroke={col} strokeWidth={sw} strokeDasharray={dash} />
          {labelTxt && w > 40 && (
            <text x={left + 6} y={top + 14} fill={col} fontSize={10} fontWeight={700}>
              {labelTxt}
            </text>
          )}
        </g>
      );
    } else if (d.tool === "circle") {
      const r = Math.hypot(x2 - x1, y2 - y1);
      shapeNode = <circle cx={x1} cy={y1} r={Math.max(2, r)} fill="rgba(245,185,66,0.1)" stroke={col} strokeWidth={sw} strokeDasharray={dash} />;
    } else if (d.tool === "ellipse") {
      shapeNode = (
        <ellipse
          cx={(x1 + x2) / 2}
          cy={(y1 + y2) / 2}
          rx={Math.max(2, Math.abs(x2 - x1) / 2)}
          ry={Math.max(2, Math.abs(y2 - y1) / 2)}
          fill="rgba(245,185,66,0.1)"
          stroke={col}
          strokeWidth={sw}
          strokeDasharray={dash}
        />
      );
    } else if (d.tool === "triangle") {
      const topX = (x1 + x2) / 2;
      const pts = `${topX},${Math.min(y1, y2)} ${Math.min(x1, x2)},${Math.max(y1, y2)} ${Math.max(x1, x2)},${Math.max(y1, y2)}`;
      shapeNode = <polygon points={pts} fill="rgba(245,185,66,0.1)" stroke={col} strokeWidth={sw} strokeDasharray={dash} />;
    } else if (d.tool === "channel") {
      const offset = 38;
      shapeNode = (
        <g>
          <polygon points={`${x1},${y1} ${x2},${y2} ${x2},${y2 + offset} ${x1},${y1 + offset}`} fill="rgba(245,185,66,0.08)" />
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} strokeWidth={sw} strokeDasharray={dash} />
          <line x1={x1} y1={y1 + offset} x2={x2} y2={y2 + offset} stroke={col} strokeWidth={sw} strokeDasharray={dash} />
        </g>
      );
    } else if (d.tool === "fib" || d.tool === "fib_ext") {
      const levels = d.tool === "fib_ext" ? FIB_EXT_LEVELS : FIB_RET_LEVELS;
      const top = Math.min(y1, y2);
      const span = Math.max(2, Math.abs(y2 - y1));
      const leftX = Math.min(x1, x2);
      const rightX = Math.max(x1, x2, leftX + 70);
      shapeNode = (
        <g>
          {levels.map((lvl) => {
            const fy = top + span * lvl;
            return (
              <g key={lvl}>
                <line x1={leftX} y1={fy} x2={rightX} y2={fy} stroke={col} strokeWidth={1.2} strokeOpacity={0.85} />
                <text x={leftX + 4} y={fy - 3} fill={col} fontSize={10} fontWeight={600}>
                  {(lvl * 100).toFixed(1)}%
                </text>
              </g>
            );
          })}
        </g>
      );
    } else if (d.tool === "text") {
      shapeNode = (
        <text x={x1} y={y1} fill={col} fontSize={13} fontWeight={700}>
          {d.payload.label || "Note"}
        </text>
      );
    } else if (d.tool === "callout") {
      const txt = d.payload.label || "Note";
      const bw = Math.max(64, txt.length * 7 + 16);
      shapeNode = (
        <g>
          <rect x={x1} y={y1 - 24} width={bw} height={24} rx={6} fill="#131C2E" stroke={col} strokeWidth={1.5} />
          <text x={x1 + 8} y={y1 - 8} fill={col} fontSize={11} fontWeight={600}>
            {txt}
          </text>
        </g>
      );
    } else if (d.tool === "ray") {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const slope = Math.abs(dx) > 0.5 ? dy / dx : 0;
      const rx = dx >= 0 ? svgSize.w : 0;
      const ry = Math.abs(dx) > 0.5 ? y1 + slope * (rx - x1) : (dy >= 0 ? svgSize.h : 0);
      shapeNode = <line x1={x1} y1={y1} x2={rx} y2={ry} stroke={col} strokeWidth={sw} strokeDasharray={dash} />;
    } else {
      shapeNode = (
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={col}
          strokeWidth={sw}
          strokeDasharray={dash}
          markerEnd={d.tool === "arrow" ? "url(#narad-arrow-head)" : undefined}
        />
      );
    }

    return (
      <g
        key={d.id ?? d.clientId ?? idx}
        data-draw-idx={canInteract ? idx : undefined}
        style={canInteract ? { pointerEvents: "all", cursor: "move" } : undefined}
      >
        {shapeNode}
        {showHandles && (
          <>
            <circle
              cx={x1}
              cy={y1}
              r={6}
              data-draw-idx={idx}
              data-handle-end="p1"
              fill="#0B1220"
              stroke="#FDE68A"
              strokeWidth={2}
              style={{ cursor: "grab", pointerEvents: "all" }}
            />
            <circle
              cx={x2}
              cy={y2}
              r={6}
              data-draw-idx={idx}
              data-handle-end="p2"
              fill="#0B1220"
              stroke="#FDE68A"
              strokeWidth={2}
              style={{ cursor: "grab", pointerEvents: "all" }}
            />
          </>
        )}
      </g>
    );
  };

  if (hidden) return null;

  return (
    <>
      {/* Quick Delete confirm pill on double-click */}
      {dblDeleteIdx !== null && drawings[dblDeleteIdx] && (
        <div className="absolute left-1/2 top-2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-red-500/60 bg-[#0F172A]/95 px-3 py-1.5 text-xs text-slate-100 shadow-2xl backdrop-blur">
          <span className="font-semibold uppercase text-[#F5B942]">{drawings[dblDeleteIdx].tool}</span>
          <button
            type="button"
            onClick={() => {
              onDeleteDrawing?.(dblDeleteIdx);
              setDblDeleteIdx(null);
              setSelectedIdx(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#F87171] px-2.5 py-1 text-[11px] font-bold text-[#0B1220] hover:bg-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </button>
          <button
            type="button"
            onClick={() => setDblDeleteIdx(null)}
            className="rounded-lg border border-slate-600 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Floating TradingView Edit Bar whenever a drawing is selected */}
      {dblDeleteIdx === null && selectedDrawing && selectedIdx !== null && (
        <div className="absolute left-1/2 top-2 z-30 flex -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-xl border border-slate-600 bg-[#131C2E]/95 px-2.5 py-1.5 text-xs text-slate-200 shadow-2xl backdrop-blur">
          <span className="font-bold uppercase text-[#F5B942]">{selectedDrawing.tool}</span>
          <div className="h-4 w-px bg-slate-700" />
          {/* Colors */}
          <div className="flex items-center gap-1">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                onClick={() =>
                  onUpdateDrawing?.(selectedIdx, {
                    ...selectedDrawing,
                    payload: { ...selectedDrawing.payload, color: c },
                  })
                }
                className={`h-4 w-4 rounded-full border ${selectedDrawing.payload.color === c ? "border-white scale-110" : "border-slate-600"}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="h-4 w-px bg-slate-700" />
          {/* Line Width */}
          {[1, 2, 3].map((lw) => (
            <button
              key={lw}
              type="button"
              onClick={() =>
                onUpdateDrawing?.(selectedIdx, {
                  ...selectedDrawing,
                  payload: { ...selectedDrawing.payload, lineWidth: lw },
                })
              }
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                (selectedDrawing.payload.lineWidth || 2) === lw ? "bg-[#F5B942] text-[#0B1220]" : "bg-slate-800 text-slate-300"
              }`}
            >
              {lw}px
            </button>
          ))}
          {/* Line Style */}
          <select
            aria-label="Line style"
            value={selectedDrawing.payload.lineStyle || "solid"}
            onChange={(e) =>
              onUpdateDrawing?.(selectedIdx, {
                ...selectedDrawing,
                payload: { ...selectedDrawing.payload, lineStyle: e.target.value as "solid" | "dashed" | "dotted" },
              })
            }
            className="rounded border border-slate-700 bg-[#0B1220] px-1.5 py-0.5 text-[10px] text-white"
          >
            <option value="solid">Solid</option>
            <option value="dashed">Dashed</option>
            <option value="dotted">Dotted</option>
          </select>
          {(selectedDrawing.tool === "text" || selectedDrawing.tool === "callout") && (
            <button
              type="button"
              title="Edit text"
              onClick={() => {
                const nextTxt = window.prompt("Edit annotation text:", selectedDrawing.payload.label || "");
                if (nextTxt !== null && nextTxt.trim()) {
                  onUpdateDrawing?.(selectedIdx, {
                    ...selectedDrawing,
                    payload: { ...selectedDrawing.payload, label: nextTxt.trim().slice(0, 80) },
                  });
                }
              }}
              className="rounded bg-slate-800 p-1 hover:text-[#F5B942]"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            title="Duplicate"
            onClick={() => onDuplicateDrawing?.(selectedIdx)}
            className="rounded bg-slate-800 p-1 hover:text-[#F5B942]"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Delete (Del)"
            onClick={() => {
              onDeleteDrawing?.(selectedIdx);
              setSelectedIdx(null);
            }}
            className="rounded bg-red-500/20 p-1 text-[#F87171] hover:bg-red-500/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <svg
        viewBox={`0 0 ${svgSize.w} ${svgSize.h}`}
        preserveAspectRatio="none"
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onDoubleClick={(e) => {
          if (drawingActive) return;
          const target = e.target as SVGElement | null;
          const shapeEl = target?.closest("[data-draw-idx]") as SVGElement | null;
          if (!shapeEl) return;
          const idx = Number(shapeEl.getAttribute("data-draw-idx"));
          if (Number.isInteger(idx) && drawings[idx]) {
            e.preventDefault();
            e.stopPropagation();
            setSelectedIdx(idx);
            setDblDeleteIdx(idx);
          }
        }}
        style={{ touchAction: drawingActive || selectedIdx !== null ? "none" : "auto" }}
        className={`absolute inset-0 z-20 h-full w-full ${drawingActive ? "cursor-crosshair pointer-events-auto" : "pointer-events-none"}`}
        aria-label="Chart drawing layer"
      >
        <defs>
          <marker id="narad-arrow-head" markerWidth="10" markerHeight="10" refX="7" refY="3.5" orient="auto">
            <polygon points="0 0, 8 3.5, 0 7" fill={defaultColor} />
          </marker>
        </defs>

        {drawings.map((d, i) => renderShape(d, i, false))}

        {/* Live drag / move preview */}
        {drawingActive && pendingStart && hoverPt && renderShape(
          {
            tool: activeTool as DrawingToolType,
            payload: { x1: pendingStart.x, y1: pendingStart.y, x2: hoverPt.x, y2: hoverPt.y, color: "#FDE68A", lineWidth: 2 },
          },
          9999,
          true
        )}
        {previewBrush.length >= 2 && renderShape(
          { tool: "brush", payload: { points: previewBrush, color: "#FDE68A", lineWidth: 2 } },
          9998,
          true
        )}
        {drawingActive && hoverPt && activeTool === "hline" && (
          <line x1={0} y1={hoverPt.y * svgSize.h} x2={svgSize.w} y2={hoverPt.y * svgSize.h} stroke="#FDE68A" strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.7} />
        )}
        {drawingActive && hoverPt && activeTool === "vline" && (
          <line x1={hoverPt.x * svgSize.w} y1={0} x2={hoverPt.x * svgSize.w} y2={svgSize.h} stroke="#FDE68A" strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.7} />
        )}
      </svg>
    </>
  );
}
