"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Brush,
  ChevronRight,
  Circle,
  Crosshair,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  Globe,
  Layers,
  MessageSquare,
  Minus,
  MousePointer,
  MoveUpRight,
  Ruler,
  SeparatorVertical,
  Square,
  Trash2,
  TrendingDown,
  TrendingUp,
  Triangle,
  Type,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import type { DrawingToolType } from "./chartUtils";

export type ActiveChartTool = "cursor" | "crosshair" | DrawingToolType;

interface ToolOption {
  id: ActiveChartTool;
  label: string;
  icon: LucideIcon;
  hint?: string;
}

interface ToolGroup {
  id: string;
  title: string;
  items: ToolOption[];
}

const TOOL_GROUPS: ToolGroup[] = [
  {
    id: "cursors",
    title: "Cursors",
    items: [
      { id: "cursor", label: "Select / Move", icon: MousePointer, hint: "Click drawings to select, move & edit" },
      { id: "crosshair", label: "Crosshair", icon: Crosshair, hint: "Inspect OHLCV values" },
    ],
  },
  {
    id: "lines",
    title: "Trend Lines",
    items: [
      { id: "trendline", label: "Trend Line", icon: TrendingUp },
      { id: "ray", label: "Ray", icon: MoveUpRight },
      { id: "channel", label: "Parallel Channel", icon: GitCommitHorizontal },
      { id: "hline", label: "Horizontal Line", icon: Minus },
      { id: "vline", label: "Vertical Line", icon: SeparatorVertical },
      { id: "arrow", label: "Arrow", icon: ArrowUpRight },
    ],
  },
  {
    id: "fib",
    title: "Fibonacci",
    items: [
      { id: "fib", label: "Fib Retracement", icon: Layers },
      { id: "fib_ext", label: "Fib Extension", icon: Layers },
    ],
  },
  {
    id: "shapes",
    title: "Shapes & Brush",
    items: [
      { id: "rect", label: "Rectangle", icon: Square },
      { id: "circle", label: "Circle", icon: Circle },
      { id: "ellipse", label: "Ellipse", icon: Circle },
      { id: "triangle", label: "Triangle", icon: Triangle },
      { id: "brush", label: "Freehand Brush", icon: Brush },
    ],
  },
  {
    id: "text",
    title: "Text & Notes",
    items: [
      { id: "text", label: "Text Note", icon: Type },
      { id: "callout", label: "Callout Box", icon: MessageSquare },
    ],
  },
  {
    id: "measure",
    title: "Measure & Study",
    items: [
      { id: "price_range", label: "Price Range", icon: Ruler },
      { id: "bullish_box", label: "Bullish Zone Box", icon: TrendingUp, hint: "Educational ratio zone" },
      { id: "bearish_box", label: "Bearish Zone Box", icon: TrendingDown, hint: "Educational ratio zone" },
    ],
  },
];

interface DrawingToolbarProps {
  activeTool: ActiveChartTool;
  onSelectTool: (tool: ActiveChartTool) => void;
  drawingsCount: number;
  drawingsHidden: boolean;
  onToggleHideAll: () => void;
  onUndo: () => void;
  onClearAll: () => void;
  explorerOpen?: boolean;
  onToggleExplorer?: () => void;
}

export function DrawingToolbar({
  activeTool,
  onSelectTool,
  drawingsCount,
  drawingsHidden,
  onToggleHideAll,
  onUndo,
  onClearAll,
  explorerOpen = false,
  onToggleExplorer,
}: DrawingToolbarProps) {
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [lastToolByGroup, setLastToolByGroup] = useState<Record<string, ActiveChartTool>>({
    cursors: "cursor",
    lines: "trendline",
    fib: "fib",
    shapes: "rect",
    text: "text",
    measure: "price_range",
  });
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenGroup(null);
      }
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, []);

  const pickTool = (groupId: string, toolId: ActiveChartTool) => {
    setLastToolByGroup((prev) => ({ ...prev, [groupId]: toolId }));
    onSelectTool(toolId);
    setOpenGroup(null);
  };

  return (
    <aside
      ref={rootRef}
      aria-label="Drawing toolbar"
      className="no-scrollbar relative z-30 flex shrink-0 flex-row items-center gap-1 overflow-x-auto border-b border-slate-800 bg-[#0F172A] px-1.5 py-1 sm:w-12 sm:flex-col sm:justify-start sm:overflow-visible sm:border-b-0 sm:border-r sm:px-0 sm:py-2"
    >
      {TOOL_GROUPS.map((group) => {
        const currentGroupToolId = lastToolByGroup[group.id] || group.items[0].id;
        const currentOption = group.items.find((i) => i.id === currentGroupToolId) || group.items[0];
        const Icon = currentOption.icon;
        const isGroupActive = group.items.some((i) => i.id === activeTool);
        const isMenuOpen = openGroup === group.id;

        return (
          <div key={group.id} className="relative flex items-center">
            <button
              type="button"
              onClick={() => {
                if (isGroupActive || group.items.length === 1) {
                  setOpenGroup(isMenuOpen ? null : group.id);
                } else {
                  onSelectTool(currentOption.id);
                  setOpenGroup(group.id);
                }
              }}
              title={`${currentOption.label} (click for more ${group.title})`}
              aria-label={`${group.title} tool menu`}
              aria-expanded={isMenuOpen}
              className={`group relative flex h-8 w-8 items-center justify-center rounded-lg transition sm:h-9 sm:w-9 ${
                isGroupActive
                  ? "bg-[#F5B942]/20 text-[#F5B942] ring-1 ring-[#F5B942]/40"
                  : "text-slate-400 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <ChevronRight
                className="absolute bottom-0.5 right-0.5 h-2.5 w-2.5 opacity-60"
                aria-hidden="true"
              />
            </button>

            {/* TradingView-style Slide / Flyout Sub-Toolbar */}
            {isMenuOpen && (
              <div
                role="menu"
                className="fixed bottom-12 left-2 right-2 z-50 max-h-[55vh] overflow-y-auto rounded-xl border border-slate-700 bg-[#131C2E] p-1.5 shadow-2xl sm:absolute sm:bottom-auto sm:left-11 sm:right-auto sm:top-0 sm:max-h-none sm:w-52 sm:overflow-visible"
              >
                <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {group.title}
                </p>
                {group.items.map((item) => {
                  const ItemIcon = item.icon;
                  const active = activeTool === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => pickTool(group.id, item.id)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                        active
                          ? "bg-[#F5B942]/20 font-semibold text-[#F5B942]"
                          : "text-slate-200 hover:bg-slate-800"
                      }`}
                    >
                      <ItemIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="flex-1 truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <div className="mx-0.5 h-5 w-px shrink-0 bg-slate-800 sm:mx-0 sm:my-1 sm:h-px sm:w-6" />

      {/* Visibility / Undo / Clear controls */}
      <button
        type="button"
        onClick={onToggleHideAll}
        title={drawingsHidden ? "Show all drawings" : "Hide all drawings"}
        aria-label={drawingsHidden ? "Show all drawings" : "Hide all drawings"}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition sm:h-9 sm:w-9 ${
          drawingsHidden ? "bg-[#F5B942]/20 text-[#F5B942]" : "text-slate-400 hover:bg-slate-800 hover:text-white"
        }`}
      >
        {drawingsHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>

      <button
        type="button"
        disabled={drawingsCount === 0}
        onClick={onUndo}
        title="Undo last drawing"
        aria-label="Undo last drawing"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-35 sm:h-9 sm:w-9"
      >
        <Undo2 className="h-4 w-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        disabled={drawingsCount === 0}
        onClick={onClearAll}
        title={`Clear all drawings (${drawingsCount})`}
        aria-label="Clear all drawings"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-500/20 hover:text-[#F87171] disabled:opacity-35 sm:h-9 sm:w-9"
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>

      {/* Markets & Options Explorer trigger placed in the space below the drawing tools */}
      {onToggleExplorer && (
        <div className="flex shrink-0 items-center sm:mt-auto sm:flex-col sm:gap-1 sm:pt-2">
          <div className="mx-0.5 h-5 w-px shrink-0 bg-slate-800 sm:mx-0 sm:h-px sm:w-6" />
          <button
            type="button"
            onClick={onToggleExplorer}
            aria-pressed={explorerOpen}
            title="Markets, Shares, Options & Global (Gold/Silver/Forex/Crypto)"
            aria-label="Open Markets and Options Explorer"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition sm:h-9 sm:w-9 ${
              explorerOpen
                ? "border-[#F5B942]/70 bg-[#F5B942]/20 text-[#F5B942] shadow-md"
                : "border-slate-700/80 bg-[#131C2E] text-slate-200 hover:border-[#F5B942]/50 hover:text-[#F5B942]"
            }`}
          >
            <Globe className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </aside>
  );
}
