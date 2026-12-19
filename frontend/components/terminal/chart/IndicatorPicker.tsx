"use client";

import { useMemo, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";

export interface IndicatorCatalogItem {
  id: string;
  name: string;
  category: string;
  pane: "main" | "separate" | "levels";
  description: string;
  default_params: Record<string, number>;
  requires_volume: boolean;
  color: string;
}

export interface SelectedIndicator {
  id: string;
  params: Record<string, number>;
}

interface IndicatorPickerProps {
  catalog: IndicatorCatalogItem[];
  selected: SelectedIndicator[];
  onToggle: (item: IndicatorCatalogItem) => void;
  onUpdateParam: (id: string, key: string, value: number) => void;
  onClose: () => void;
}

const CATEGORIES = ["All", "Trend", "Momentum", "Volatility", "Volume", "Levels"] as const;

export function IndicatorPicker({
  catalog,
  selected,
  onToggle,
  onUpdateParam,
  onClose,
}: IndicatorPickerProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (category !== "All" && item.category !== category) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    });
  }, [catalog, query, category]);

  const selectedMap = useMemo(() => {
    const m = new Map<string, SelectedIndicator>();
    for (const s of selected) m.set(s.id, s);
    return m;
  }, [selected]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-700 bg-[#0B1220] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#F5B942]" aria-hidden="true" />
            <h2 className="text-base font-bold text-white">Indicators ({selected.length} active)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close indicator picker"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2 border-b border-slate-800 px-5 py-3">
          <div className="flex min-h-[40px] items-center rounded-xl border border-slate-700 bg-[#131C2E] px-3">
            <Search className="mr-2 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search indicators (SMA, RSI, Supertrend, VWAP...)"
              className="w-full bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[32px] rounded-lg px-2.5 text-xs font-semibold transition ${
                  category === cat ? "bg-[#F5B942] text-[#0B1220]" : "bg-[#131C2E] text-slate-300 hover:bg-slate-800"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-3">
          {filtered.map((item) => {
            const active = selectedMap.get(item.id);
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-3 text-xs transition ${
                  active ? "border-[#F5B942]/50 bg-[#131C2E]" : "border-slate-800 bg-[#131C2E]/60"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="font-semibold text-white">{item.name}</span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                        {item.pane}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">{item.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggle(item)}
                    className={`min-h-[36px] shrink-0 rounded-lg px-3 font-semibold ${
                      active ? "bg-[#F5B942] text-[#0B1220]" : "border border-slate-600 text-slate-200 hover:bg-slate-800"
                    }`}
                  >
                    {active ? "Remove" : "Add"}
                  </button>
                </div>

                {active && Object.keys(item.default_params).length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2 border-t border-slate-800 pt-2">
                    {Object.entries(item.default_params).map(([key, defVal]) => (
                      <label key={key} className="flex items-center gap-1.5 text-[11px] text-slate-300">
                        <span>{key}:</span>
                        <input
                          type="number"
                          step="any"
                          value={active.params[key] ?? defVal}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v)) onUpdateParam(item.id, key, v);
                          }}
                          className="w-16 rounded border border-slate-600 bg-[#0B1220] px-1.5 py-0.5 text-white tabular-nums"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
