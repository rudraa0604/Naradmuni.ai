"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Globe,
  Search,
  X,
} from "lucide-react";
import type { TerminalMarket } from "./chart/chartUtils";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

export interface ExplorerInstrument {
  symbol: string;
  name: string;
  market: TerminalMarket;
  exchange: string;
  asset_class: string;
  sector?: string;
}

export interface ExplorerCategory {
  id: string;
  title: string;
  badge: string;
  group: "India" | "Global" | "Crypto";
  options_link?: boolean;
  items: ExplorerInstrument[];
}

interface MarketsExplorerProps {
  open: boolean;
  activeSymbol: string;
  onSelectInstrument: (item: ExplorerInstrument) => void;
  onClose: () => void;
}

export function MarketsExplorer({
  open,
  activeSymbol,
  onSelectInstrument,
  onClose,
}: MarketsExplorerProps) {
  const [categories, setCategories] = useState<ExplorerCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    india_options: true,
    india_stocks: false,
    global_indices: true,
    global_stocks: false,
    commodities: true,
    forex: false,
    crypto: true,
  });

  useEffect(() => {
    if (!open || categories.length > 0) return;
    let active = true;
    const t = setTimeout(() => setLoading(true), 0);
    fetch(`${API_BASE}/terminal/data/catalog`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && Array.isArray(d?.categories)) {
          setCategories(d.categories);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [open, categories.length]);

  const filteredCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories
      .map((cat) => {
        const hits = cat.items.filter(
          (item) =>
            item.symbol.toLowerCase().includes(q) ||
            item.name.toLowerCase().includes(q) ||
            (item.sector && item.sector.toLowerCase().includes(q)) ||
            cat.title.toLowerCase().includes(q)
        );
        return { ...cat, items: hits };
      })
      .filter((cat) => cat.items.length > 0);
  }, [categories, query]);

  const toggleCategory = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (!open) return null;

  const isSearching = query.trim().length > 0;

  return (
    <>
      <button
        type="button"
        aria-label="Close Markets Explorer backdrop"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[1px] sm:hidden"
      />
      <div
        role="dialog"
        aria-label="Markets & Options Explorer"
        className="fixed inset-y-0 left-0 z-40 flex w-[86vw] max-w-[300px] flex-col border-r border-slate-700 bg-[#0F172A] text-slate-100 shadow-2xl sm:absolute sm:left-12 sm:top-0 sm:bottom-0 sm:w-72"
      >
      {/* Header */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-800 px-3">
        <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#F5B942]">
          <Globe className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Markets &amp; Options</span>
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Markets Explorer"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Search bar */}
      <div className="border-b border-slate-800 p-2">
        <div className="flex h-8 items-center rounded-lg border border-slate-700 bg-[#131C2E] px-2.5">
          <Search className="mr-1.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Nifty, Gold, AAPL, BTC..."
            aria-label="Filter markets and shares"
            className="w-full bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="ml-1 text-slate-400 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Accordion Categories */}
      <div className="flex-1 overflow-y-auto p-1.5 text-xs">
        {loading && (
          <p className="p-3 text-center text-slate-400">Loading markets catalog...</p>
        )}

        {!loading && filteredCategories.length === 0 && (
          <p className="p-3 text-center text-slate-400">No matching symbols found.</p>
        )}

        {filteredCategories.map((cat) => {
          const isOpen = isSearching || Boolean(expanded[cat.id]);
          // Limit non-searched Nifty 500 render initially to 60 for snappy speed; full 500 searchable
          const displayItems =
            !isSearching && cat.id === "india_stocks" ? cat.items.slice(0, 60) : cat.items.slice(0, 80);

          return (
            <div key={cat.id} className="mb-1 rounded-lg border border-slate-800/80 bg-[#131C2E]/60">
              <button
                type="button"
                onClick={() => toggleCategory(cat.id)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-slate-800/70"
              >
                <span className="flex min-w-0 items-center gap-1.5 font-semibold text-slate-200">
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#F5B942]" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  )}
                  <span className="truncate">{cat.title}</span>
                </span>
                <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-400">
                  {cat.items.length}
                </span>
              </button>

              {isOpen && (
                <div className="border-t border-slate-800/80 py-1">
                  {cat.options_link && (
                    <Link
                      href="/options"
                      className="mx-1.5 mb-1 flex items-center justify-between rounded-md border border-[#F5B942]/35 bg-[#F5B942]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#F5B942] hover:bg-[#F5B942]/20"
                    >
                      <span>Open Full Option Chain (CE/PE)</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </Link>
                  )}

                  {displayItems.map((item) => {
                    const isActive = item.symbol.toUpperCase() === activeSymbol.toUpperCase();
                    return (
                      <button
                        key={`${cat.id}-${item.symbol}`}
                        type="button"
                        onClick={() => {
                          onSelectInstrument(item);
                          if (typeof window !== "undefined" && window.innerWidth < 640) {
                            onClose();
                          }
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition ${
                          isActive
                            ? "bg-[#F5B942]/20 text-[#F5B942]"
                            : "text-slate-200 hover:bg-slate-800/70"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[11px] font-bold">{item.symbol}</p>
                          <p className="truncate text-[10px] text-slate-400">{item.name}</p>
                        </div>
                        <span className="shrink-0 rounded bg-slate-900/80 px-1.5 py-0.5 text-[9px] font-semibold text-slate-400">
                          {item.exchange}
                        </span>
                      </button>
                    );
                  })}

                  {!isSearching && cat.items.length > displayItems.length && (
                    <p className="px-2.5 py-1 text-[10px] text-slate-500">
                      Showing {displayItems.length} of {cat.items.length} — type in search to find any share.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
    </>
  );
}
