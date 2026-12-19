"use client";

import { useMemo, useState } from "react";
import { Compass, Lock, Search, X } from "lucide-react";

export interface StrategyCatalogItem {
  id: string;
  name: string;
  category: string;
  markets: string[];
  timeframes: string[];
  required_indicators: string[];
  entry_rules: string;
  exit_rules: string;
  invalidation?: string;
  known_weaknesses: string;
  version?: string;
  public_approved: boolean;
}

interface StrategyPickerProps {
  catalog: StrategyCatalogItem[];
  selectedIds: string[];
  maxSelected?: number;
  disclaimer: string;
  onToggle: (id: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}

const CATEGORIES = ["All", "Trend", "Mean Reversion", "Breakout", "Momentum", "Price Action"] as const;

export function StrategyPicker({
  catalog,
  selectedIds,
  maxSelected = 6,
  disclaimer,
  onToggle,
  onClearAll,
  onClose,
}: StrategyPickerProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (category !== "All" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.required_indicators.some((ind) => ind.toLowerCase().includes(q))
      );
    });
  }, [catalog, query, category]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const atLimit = selectedIds.length >= maxSelected;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-700 bg-[#0B1220] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-[#F5B942]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold text-white">
                Chart Strategies ({selectedIds.length}/{maxSelected} active)
              </h2>
              <p className="text-[11px] text-slate-400">
                Live overlays plot indicator lines + closed-candle ▲ Bullish / ▼ Bearish markers (anti-repaint).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Clear All
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close strategy picker"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-2 border-b border-slate-800 px-5 py-3">
          <div className="flex min-h-[40px] items-center rounded-xl border border-slate-700 bg-[#131C2E] px-3">
            <Search className="mr-2 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search strategies (SMA, EMA, Supertrend, RSI, VWAP, ORB...)"
              className="w-full bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`min-h-[30px] rounded-lg px-2.5 text-xs font-semibold transition ${
                    category === cat ? "bg-[#F5B942] text-[#0B1220]" : "bg-[#131C2E] text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            {atLimit && (
              <span className="text-[11px] font-medium text-[#F5B942]">
                Max {maxSelected} active at once
              </span>
            )}
          </div>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-3">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No strategies match your filter.
            </p>
          ) : (
            filtered.map((item) => {
              const active = selectedSet.has(item.id);
              const disabled = !active && atLimit;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3 text-xs transition ${
                    active ? "border-[#F5B942]/60 bg-[#131C2E]" : "border-slate-800 bg-[#131C2E]/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-white">{item.name}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {item.category}
                        </span>
                        {!item.public_approved && (
                          <span className="inline-flex items-center gap-1 rounded border border-[#F5B942]/40 bg-[#F5B942]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#F5B942]">
                            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                            Admin only
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">{item.entry_rules}</p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        Indicators: {item.required_indicators.join(", ")} · Timeframes: {item.timeframes.join(", ")}
                      </p>
                      <p className="mt-0.5 text-[10px] text-amber-300/80">
                        Note: {item.known_weaknesses}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onToggle(item.id)}
                      className={`min-h-[36px] shrink-0 rounded-lg px-3 font-semibold transition ${
                        active
                          ? "bg-[#F5B942] text-[#0B1220] hover:bg-[#e5aa33]"
                          : disabled
                          ? "cursor-not-allowed border border-slate-800 text-slate-500"
                          : "border border-slate-600 text-slate-200 hover:bg-slate-800"
                      }`}
                    >
                      {active ? "Remove" : "Apply"}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="border-t border-slate-800 bg-[#0F172A] px-5 py-2.5 text-[10px] leading-relaxed text-slate-400">
          {disclaimer} Confirmed closed-candle signals also log automatically to <strong className="text-slate-200">नारद मुनी Intelligence → Alerts</strong>. Use the bottom <strong className="text-slate-200">Backtest</strong> tab for historical performance testing.
        </div>
      </div>
    </div>
  );
}
