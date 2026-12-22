"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { searchStocks } from "@/lib/api";
import type { StockSearchItem } from "@/lib/types";

interface SearchBoxProps {
  initialQuery?: string;
  onSelectSymbol: (symbol: string) => void;
  placeholder?: string;
}

const RECENT_KEY = "naradmuni_recent_searches";

export function SearchBox({
  initialQuery = "",
  onSelectSymbol,
  placeholder = "Search share, crypto (BTC), gold, silver, US stock or index...",
}: SearchBoxProps) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<StockSearchItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
        if (Array.isArray(saved)) setRecent(saved.slice(0, 5));
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    const timer = setTimeout(async () => {
      if (!trimmed) {
        setResults([]);
        return;
      }
      setLoading(true);
      try {
        const res = await searchStocks(trimmed, 8);
        setResults(res.results);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, trimmed ? 220 : 0);
    return () => clearTimeout(timer);
  }, [query]);

  const choose = (symbol: string) => {
    setOpen(false);
    setQuery(symbol);
    try {
      const next = [symbol, ...recent.filter((s) => s !== symbol)].slice(0, 5);
      setRecent(next);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    onSelectSymbol(symbol);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (results.length > 0) {
      choose(results[0].symbol);
    } else if (query.trim()) {
      choose(query.trim().toUpperCase());
    }
  };

  return (
    <div ref={wrapRef} className="relative w-full">
      <form onSubmit={handleSubmit} role="search" className="relative flex w-full gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            aria-label="Search NSE or BSE share"
            placeholder={placeholder}
            className="h-12 w-full rounded-xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm pl-10 pr-10 text-sm text-[#0F172A] placeholder-[#475569] transition focus:border-[#047857] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setResults([]);
              }}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#475569] hover:bg-[#ECFDF5]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="h-12 shrink-0 rounded-xl bg-[#047857] px-5 text-sm font-semibold text-white hover:bg-[#065F46] transition hover:brightness-105"
        >
          Analyze
        </button>
      </form>

      {open && (results.length > 0 || loading || (!query.trim() && recent.length > 0)) && (
        <div
          role="listbox"
          aria-label="Stock suggestions"
          className="absolute left-0 right-0 top-14 z-30 max-h-80 overflow-y-auto rounded-xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-1.5 shadow-xl"
        >
          {loading && (
            <div className="px-3 py-2 text-xs text-[#475569]">Searching Indian &amp; global markets...</div>
          )}
          {!query.trim() && recent.length > 0 && (
            <div className="p-2">
              <p className="mb-1.5 text-xs font-medium text-[#475569]">Recent searches</p>
              <div className="flex flex-wrap gap-1.5">
                {recent.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => choose(sym)}
                    className="min-h-[36px] rounded-lg border border-[#DCE5EF] bg-[#ECFDF5] px-3 text-xs font-medium text-[#0F172A] hover:border-[#047857]"
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>
          )}
          {results.map((item) => (
            <button
              key={item.symbol}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => choose(item.symbol)}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 py-2 text-left transition hover:bg-[#ECFDF5]"
            >
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">{item.name}</p>
                <p className="text-xs text-[#475569]">{item.sector}</p>
              </div>
              <span className="rounded-md bg-[#ECFDF5] px-2 py-0.5 text-xs font-semibold text-[#047857]">
                {item.symbol}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
