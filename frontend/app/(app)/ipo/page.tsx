"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  Building2,
  Calendar,
  ExternalLink,
  FileText,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { NaradLoader } from "@/components/NaradLoader";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

type IpoStatusTab = "Open" | "Upcoming" | "Closed" | "Listed";

interface IpoItem {
  id: number;
  slug: string;
  company_name: string;
  category: "MAINBOARD" | "SME";
  symbol: string | null;
  status: IpoStatusTab;
  is_new: boolean;
  open_date: string | null;
  close_date: string | null;
  allotment_date: string | null;
  listing_date: string | null;
  price_band_min: number | null;
  price_band_max: number | null;
  lot_size: number | null;
  min_amount: number | null;
  issue_size_cr: number | null;
  registrar_name: string | null;
  registrar_url: string | null;
  rhp_url: string | null;
  notes: string | null;
  source: string;
}

const TABS: IpoStatusTab[] = ["Open", "Upcoming", "Closed", "Listed"];

const BROKERS = [
  { name: "Zerodha Kite Login", url: "https://kite.zerodha.com" },
  { name: "Groww Login", url: "https://groww.in/login" },
  { name: "Upstox Login", url: "https://login.upstox.com" },
  { name: "Angel One Login", url: "https://www.angelone.in/login" },
];

const REGISTRARS = [
  { name: "KFintech", url: "https://ipostatus.kfintech.com", match: "kfin" },
  { name: "MUFG Intime (Link Intime)", url: "https://in.mpms.mufg.com/Initial_Offer/public-issues.html", match: "mufg" },
  { name: "Bigshare Services", url: "https://ipo.bigshareonline.com/IPO_Status.html", match: "bigshare" },
  { name: "Maashitla Securities", url: "https://maashitla.com", match: "maashitla" },
  { name: "BSE India (Fallback)", url: "https://www.bseindia.com", match: "bse" },
  { name: "NSE India (Fallback)", url: "https://www.nseindia.com", match: "nse" },
];

function fmtDate(val: string | null): string {
  if (!val) return "Not available";
  try {
    return new Date(`${val}T00:00:00+05:30`).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return val;
  }
}

function fmtPriceBand(min: number | null, max: number | null): string {
  if (min === null && max === null) return "Not available";
  if (min !== null && max !== null && min !== max) return `₹${min} – ₹${max}`;
  return `₹${max ?? min}`;
}

export default function IpoPage() {
  const [tab, setTab] = useState<IpoStatusTab>("Open");
  const [category, setCategory] = useState<"ALL" | "MAINBOARD" | "SME">("ALL");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<IpoItem[]>([]);
  const [counts, setCounts] = useState<Record<IpoStatusTab, number>>({
    Open: 0,
    Upcoming: 0,
    Closed: 0,
    Listed: 0,
  });
  const [newCount, setNewCount] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [sourceStatus, setSourceStatus] = useState<string>("");
  const [disclaimer, setDisclaimer] = useState(
    "Educational IPO information only — Naradmuni.ai is not a SEBI-registered advisor, broker, or registrar. We never accept IPO applications, money, PAN, DP ID, or application numbers."
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openBrokerId, setOpenBrokerId] = useState<number | null>(null);
  const [openRegistrarId, setOpenRegistrarId] = useState<number | null>(null);

  // Auto-close any open Apply / Allotment dropdown on scroll or outside click
  useEffect(() => {
    if (openBrokerId === null && openRegistrarId === null) return;
    const closeAll = () => {
      setOpenBrokerId(null);
      setOpenRegistrarId(null);
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-ipo-popover]")) {
        closeAll();
      }
    };
    window.addEventListener("scroll", closeAll, { passive: true });
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("scroll", closeAll);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [openBrokerId, openRegistrarId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/ipo`, { credentials: "include" });
      if (!res.ok) throw new Error("Could not load IPO data.");
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
      if (data.counts) setCounts(data.counts);
      setNewCount(Number(data.new_count || 0));
      setLastUpdated(data.last_updated || null);
      setSourceStatus(String(data.source_status || ""));
      if (data.disclaimer) setDisclaimer(String(data.disclaimer));
    } catch {
      setError("Could not reach IPO service right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (item.status !== tab) return false;
      if (category !== "ALL" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.company_name.toLowerCase().includes(q) ||
        (item.symbol && item.symbol.toLowerCase().includes(q)) ||
        (item.registrar_name && item.registrar_name.toLowerCase().includes(q))
      );
    });
  }, [items, tab, category, query]);

  const statusBadgeClass = (st: IpoStatusTab) => {
    if (st === "Open") return "border-emerald-300 bg-emerald-50 text-emerald-800";
    if (st === "Upcoming") return "border-amber-300 bg-amber-50 text-amber-800";
    if (st === "Closed") return "border-slate-300 bg-slate-100 text-slate-700";
    return "border-sky-300 bg-sky-50 text-sky-800";
  };

  return (
    <main className="mx-auto w-full max-w-[1280px] overflow-x-clip px-3 py-5 sm:px-4 sm:py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-[#0F172A]">
            <Building2 className="h-6 w-6 text-[#047857]" aria-hidden="true" />
            <span>IPO Tracker (India)</span>
          </h1>
          <p className="mt-1 text-xs text-[#475569]">
            Official dates, price bands, lot sizes, RHP links, broker apply links &amp; registrar allotment portals. No GMP, no Buy/Avoid ratings, no PAN stored.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
          <span className="rounded-full border border-slate-200 bg-white/90 px-3 py-1 tabular-nums">
            Last updated:{" "}
            {lastUpdated
              ? new Date(lastUpdated).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST"
              : "Not available"}
          </span>
          <button
            type="button"
            onClick={() => void load()}
            className="btn-secondary !h-8 !rounded-full !px-3"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* In-app NEW IPO Alert Banner */}
      {newCount > 0 && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900"
        >
          <Bell className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>
            <strong>{newCount} new IPO{newCount > 1 ? "s" : ""}</strong> detected in the last 72 hours. Review dates &amp; official RHP before applying via your own broker/bank (UPI/ASBA).
          </span>
        </div>
      )}

      {/* Educational disclaimer & privacy notice */}
      <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-[11px] text-amber-950">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        <p>{disclaimer}</p>
      </div>

      {/* Controls: Tabs + Category + Search */}
      <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="IPO status tabs">
          {TABS.map((t) => {
            const active = tab === t;
            return (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t)}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${
                  active
                    ? "bg-[#047857] text-white shadow-sm"
                    : "border border-slate-200 bg-white/90 text-slate-700 hover:border-emerald-300"
                }`}
              >
                <span>{t}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {counts[t] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-full border border-slate-200 bg-white/90 p-0.5 text-xs">
            {(["ALL", "MAINBOARD", "SME"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={`h-8 rounded-full px-3 font-semibold transition ${
                  category === c ? "bg-[#0B2E26] text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {c === "ALL" ? "All" : c === "MAINBOARD" ? "Mainboard" : "SME"}
              </button>
            ))}
          </div>

          <div className="flex h-9 min-w-[200px] sm:min-w-[240px] flex-1 items-center rounded-full border border-slate-200 bg-white/95 px-3 sm:flex-none">
            <Search className="mr-1.5 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search company or registrar..."
              aria-label="Search IPOs"
              className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Cards */}
      <div className="mt-5">
        {loading ? (
          <div className="py-10">
            <NaradLoader
              variant="compact"
              titleEn="Refreshing latest IPO listings..."
              titleHi="ताज़ा IPO जानकारी लोड हो रही है..."
            />
          </div>
        ) : error ? (
          <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 text-center">
            <Calendar className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-slate-800">
              No {tab.toLowerCase()} IPOs right now
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {sourceStatus
                ? `Data source status: ${sourceStatus}. `
                : ""}
              Admins can also add or update IPO listings manually from the Terminal Admin Console.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filtered.map((ipo) => (
              <article
                key={ipo.id}
                className="flex flex-col rounded-2xl border border-[#DCE5EF] bg-white/90 p-5 shadow-sm backdrop-blur-md transition hover:border-emerald-300"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(ipo.status)}`}>
                        {ipo.status}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        {ipo.category === "MAINBOARD" ? "Mainboard" : "SME"}
                      </span>
                      {ipo.is_new && (
                        <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-[#0B2E26]">
                          NEW
                        </span>
                      )}
                    </div>
                    <h2 className="mt-2 text-base font-bold text-[#0F172A]">{ipo.company_name}</h2>
                    {ipo.symbol && <p className="text-[11px] font-medium text-slate-500">Symbol: {ipo.symbol}</p>}
                  </div>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-slate-500">Open Date</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">{fmtDate(ipo.open_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-slate-500">Close Date</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">{fmtDate(ipo.close_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-slate-500">Price Band</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">
                      {fmtPriceBand(ipo.price_band_min, ipo.price_band_max)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-slate-500">Lot Size</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">
                      {ipo.lot_size !== null ? `${ipo.lot_size} shares` : "Not available"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-slate-500">Min Amount</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">
                      {ipo.min_amount !== null ? `₹${ipo.min_amount.toLocaleString("en-IN")}` : "Not available"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-slate-500">Issue Size</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">
                      {ipo.issue_size_cr !== null ? `₹${ipo.issue_size_cr.toLocaleString("en-IN")} Cr` : "Not available"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-slate-500">Allotment Date</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">{fmtDate(ipo.allotment_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-slate-500">Listing Date</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">{fmtDate(ipo.listing_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wide text-slate-500">Registrar</dt>
                    <dd className="truncate font-semibold text-slate-900">
                      {ipo.registrar_name || "Not available"}
                    </dd>
                  </div>
                </dl>

                {ipo.notes && <p className="mt-3 text-[11px] text-slate-600">{ipo.notes}</p>}

                {/* Action Buttons */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <div className="relative" data-ipo-popover="1">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenRegistrarId(null);
                        setOpenBrokerId(openBrokerId === ipo.id ? null : ipo.id);
                      }}
                      className="btn-primary !h-9 !rounded-xl !px-3.5 !text-[11px]"
                    >
                      <span>Apply (UPI/ASBA)</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </button>
                    {openBrokerId === ipo.id && (
                      <div className="absolute bottom-11 left-0 z-30 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-2xl">
                        <p className="px-2 pb-1 text-[10px] font-semibold text-slate-500">
                          Apply from your own broker or bank (UPI/ASBA):
                        </p>
                        {BROKERS.map((b) => (
                          <a
                            key={b.name}
                            href={b.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setOpenBrokerId(null)}
                            className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-emerald-50 hover:text-emerald-800"
                          >
                            <span>{b.name}</span>
                            <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="relative" data-ipo-popover="1">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenBrokerId(null);
                        setOpenRegistrarId(openRegistrarId === ipo.id ? null : ipo.id);
                      }}
                      className="btn-secondary !h-9 !rounded-xl !px-3.5 !text-[11px]"
                    >
                      <span>Check Allotment Status</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </button>
                    {openRegistrarId === ipo.id && (
                      <div className="absolute bottom-11 left-0 z-30 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-2xl sm:left-auto sm:right-0">
                        <p className="px-2 pb-1 text-[10px] font-semibold text-slate-500">
                          Select official registrar portal (opens in new tab):
                        </p>
                        {REGISTRARS.map((reg) => {
                          const isMatched = Boolean(
                            ipo.registrar_name && ipo.registrar_name.toLowerCase().includes(reg.match)
                          );
                          return (
                            <a
                              key={reg.name}
                              href={reg.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setOpenRegistrarId(null)}
                              className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                                isMatched
                                  ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300"
                                  : "text-slate-800 hover:bg-slate-50"
                              }`}
                            >
                              <span>
                                {reg.name}
                                {isMatched ? " (Matched)" : ""}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {ipo.rhp_url && (
                    <a
                      href={ipo.rhp_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <FileText className="h-3 w-3" aria-hidden="true" />
                      <span>RHP</span>
                    </a>
                  )}
                </div>

                <p className="mt-2 text-[10px] text-slate-400">
                  Apply from your own broker or bank (UPI/ASBA). Allotment opens the official registrar page in a new tab — never enter your PAN on Naradmuni.ai.
                </p>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
