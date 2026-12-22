"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import {
  getMarketList,
  getMarketStatus,
  getMorningBrief,
  refreshMarketSnapshot,
} from "@/lib/api";
import { formatAsOf, formatINR, formatSignedPct } from "@/lib/format";
import type { MarketStatus, MorningBrief, ScannerItem } from "@/lib/types";
import { Sparkline } from "@/components/Sparkline";
import { StockSlideOver } from "@/components/StockSlideOver";
import { NaradLoader } from "@/components/NaradLoader";
import { LiveGlobalTab, LiveOptionsTab } from "@/components/LiveOptionsAndGlobalTabs";

type LiveSection = "shares" | "options" | "global";

type TabKey =
  | "gainers"
  | "losers"
  | "lows52"
  | "highs52"
  | "volume-spikes"
  | "signals";

const TABS: { key: TabKey; label: string }[] = [
  { key: "gainers", label: "Gainers" },
  { key: "losers", label: "Losers" },
  { key: "lows52", label: "Near 52W Low" },
  { key: "highs52", label: "Near 52W High" },
  { key: "volume-spikes", label: "Volume Spikes" },
  { key: "signals", label: "Signals Now" },
];

export default function LiveMarketPage() {
  const [section, setSection] = useState<LiveSection>("shares");
  const [activeTab, setActiveTab] = useState<TabKey>("gainers");
  const [status, setStatus] = useState<MarketStatus | null>(null);
  const [brief, setBrief] = useState<MorningBrief | null>(null);
  const [lists, setLists] = useState<Record<TabKey, ScannerItem[]>>({
    gainers: [],
    losers: [],
    lows52: [],
    highs52: [],
    "volume-spikes": [],
    signals: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<ScannerItem | null>(null);
  const [sseLive, setSseLive] = useState(false);

  const loadTab = useCallback(async (tab: TabKey) => {
    try {
      const [st, res, br] = await Promise.all([
        getMarketStatus(),
        getMarketList(tab),
        getMorningBrief().catch(() => null),
      ]);
      setStatus(st);
      setLists((prev) => ({ ...prev, [tab]: res.items }));
      if (br) setBrief(br);
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadTab(activeTab);
    }, 0);
    return () => clearTimeout(id);
  }, [activeTab, loadTab]);

  // Keep a single SSE connection alive across tab switches; only poll if SSE drops
  useEffect(() => {
    const apiBase =
      process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
    let es: EventSource | null = null;
    let connected = false;
    try {
      es = new EventSource(`${apiBase}/market/stream`);
      es.onopen = () => {
        connected = true;
        setSseLive(true);
      };
      es.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data);
          if (payload?.status) setStatus(payload.status);
          if (payload?.lists) setLists((prev) => ({ ...prev, ...payload.lists }));
          setLoading(false);
        } catch {
          // ignore malformed heartbeat
        }
      };
      es.onerror = () => {
        connected = false;
        setSseLive(false);
      };
    } catch {
      // fallback polling remains active
    }

    const poll = setInterval(() => {
      if (!connected) void loadTab("gainers");
    }, 60_000);

    return () => {
      es?.close();
      clearInterval(poll);
    };
  }, [loadTab]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshMarketSnapshot();
      await loadTab(activeTab);
    } finally {
      setRefreshing(false);
    }
  };

  const items = lists[activeTab] || [];

  return (
    <main className="mx-auto w-full max-w-[1280px] overflow-x-clip px-3 sm:px-4 py-5 sm:py-6">
      {/* Status strip */}
      <section
        aria-label="Market Status"
        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-4"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
              status?.is_open
                ? "border-[#059669]/40 bg-[#059669]/10 text-[#059669]"
                : "border-[#94A3B8]/40 bg-[#94A3B8]/10 text-[#475569]"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                status?.is_open ? "animate-pulse bg-[#059669]" : "bg-[#94A3B8]"
              }`}
              aria-hidden="true"
            />
            {status?.status_label || "Loading status..."}
          </span>
          <p className="text-xs text-[#475569]">
            {status?.reason || "Checking NSE market hours..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[#475569]">
          <span aria-live="polite">
            {sseLive ? "Live stream on" : "Polling"} · Updated{" "}
            {formatAsOf(status?.last_snapshot_at)}
          </span>
          <button
            type="button"
            disabled={refreshing}
            onClick={handleManualRefresh}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#0F172A] hover:border-[#047857] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </section>

      {/* Daily Morning Brief */}
      {brief && (
        <section
          aria-label="Daily Morning Brief"
          className="mt-4 rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-base font-bold text-[#047857]">{brief.headline}</h1>
            <span className="text-[11px] text-[#475569]">
              Daily Brief ({brief.provider_used}) · {formatAsOf(brief.as_of)}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-[#0F172A]">{brief.summary}</p>
          <ul className="mt-2.5 grid gap-1.5 text-xs text-[#475569] sm:grid-cols-3">
            {brief.highlights.map((h, idx) => (
              <li key={idx} className="rounded-xl bg-[#F8FAFC] p-2.5">
                {h}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Primary Live Market Switcher: Indian Shares | Live Options | Global Markets */}
      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Live market section">
        {(
          [
            { id: "shares", label: "Indian Shares" },
            { id: "options", label: "Live Options" },
            { id: "global", label: "Global Markets" },
          ] as const
        ).map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={section === s.id}
            onClick={() => setSection(s.id)}
            className={`min-h-[40px] rounded-full px-4 text-xs font-bold transition ${
              section === s.id
                ? "bg-[#0B2E26] text-white shadow-sm"
                : "border border-[#DCE5EF] bg-white/90 text-[#475569] hover:border-[#047857]"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {section === "options" && <LiveOptionsTab />}
      {section === "global" && <LiveGlobalTab />}

      {section === "shares" && (
        <>
          {/* Sub-tabs */}
          <div
            role="tablist"
            aria-label="Market Scanner Lists"
            className="mt-5 flex gap-2 overflow-x-auto pb-1"
          >
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={activeTab === t.key}
            onClick={() => setActiveTab(t.key)}
            className={`min-h-[44px] shrink-0 rounded-xl px-4 text-sm font-medium transition ${
              activeTab === t.key
                ? "bg-[#047857] font-semibold text-white"
                : "border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm text-[#475569] hover:text-[#0F172A]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mt-5">
          <NaradLoader
            variant="report"
            titleEn="Loading live market scanner..."
            titleHi="लाइव मार्केट स्कैनर लोड हो रहा है..."
          />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-8 text-center">
          <p className="text-sm text-[#475569]">
            Snapshot is building or no matching shares right now. Click Refresh to fetch latest quotes.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="mt-5 hidden overflow-hidden rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#DCE5EF] bg-[#F8FAFC] text-xs text-[#475569]">
                  <th className="px-4 py-3">Share</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Change</th>
                  <th className="px-4 py-3">Vol Ratio</th>
                  <th className="px-4 py-3">Trend</th>
                  <th className="px-4 py-3">Signal</th>
                  <th className="px-4 py-3">Note</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const pct = formatSignedPct(item.change_pct);
                  return (
                    <tr
                      key={item.symbol}
                      onClick={() => setSelected(item)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelected(item);
                        }
                      }}
                      className="cursor-pointer border-b border-[#DCE5EF]/50 transition hover:bg-[#ECFDF5]"
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F172A]">{item.symbol}</p>
                        <p className="text-xs text-[#475569]">{item.name}</p>
                      </td>
                      <td className="tabular-nums px-4 py-3 font-semibold text-[#0F172A]">
                        {formatINR(item.price)}
                      </td>
                      <td
                        className={`tabular-nums px-4 py-3 font-semibold ${
                          pct.tone === "up"
                            ? "text-[#059669]"
                            : pct.tone === "down"
                            ? "text-[#DC2626]"
                            : "text-[#94A3B8]"
                        }`}
                      >
                        {pct.arrow} {pct.text}
                      </td>
                      <td className="tabular-nums px-4 py-3 text-[#0F172A]">
                        {item.volume_ratio.toFixed(2)}x
                      </td>
                      <td className="px-4 py-3">
                        <Sparkline values={item.sparkline} positive={item.change_pct >= 0} />
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            item.signal_label === "Bullish"
                              ? "bg-[#059669]/15 text-[#059669]"
                              : item.signal_label === "Bearish"
                              ? "bg-[#DC2626]/15 text-[#DC2626]"
                              : "bg-[#94A3B8]/15 text-[#475569]"
                          }`}
                        >
                          {item.signal_label} ({item.quick_score})
                        </span>
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-xs text-[#475569]">
                        {item.one_line_reason}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="mt-5 grid gap-3 md:hidden">
            {items.map((item) => {
              const pct = formatSignedPct(item.change_pct);
              return (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => setSelected(item)}
                  className="w-full rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-4 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#0F172A]">{item.symbol}</p>
                      <p className="text-xs text-[#475569]">{item.name}</p>
                    </div>
                    <div className="text-right">
                      <p className="tabular-nums font-semibold text-[#0F172A]">
                        {formatINR(item.price)}
                      </p>
                      <p
                        className={`tabular-nums text-xs font-semibold ${
                          pct.tone === "up"
                            ? "text-[#059669]"
                            : pct.tone === "down"
                            ? "text-[#DC2626]"
                            : "text-[#94A3B8]"
                        }`}
                      >
                        {pct.arrow} {pct.text}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="text-[#475569]">Vol {item.volume_ratio.toFixed(1)}x</span>
                    <Sparkline values={item.sparkline} positive={item.change_pct >= 0} />
                    <span className="font-semibold text-[#047857]">
                      {item.signal_label} ({item.quick_score})
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      <p className="mt-6 text-xs text-[#475569]">
        Educational signal, not investment advice. Naradmuni.ai is not a SEBI-registered advisor.
        Markets carry risk. Invest at your own risk.
      </p>

      <StockSlideOver item={selected} onClose={() => setSelected(null)} />
        </>
      )}
    </main>
  );
}
