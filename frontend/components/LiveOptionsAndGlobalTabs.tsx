"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Globe, Layers, RefreshCw } from "lucide-react";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

interface OptionChainRow {
  strike: number;
  is_atm: boolean;
  call_oi: number;
  put_oi: number;
  call_iv: number | null;
  put_iv: number | null;
  call_ltp: number | null;
  put_ltp: number | null;
}

interface OptionsPreview {
  instrument: { symbol: string; name: string };
  overview: { price: number | null; change_pct: number | null };
  option_chain: {
    expiry: string | null;
    pcr: number | null;
    max_pain: number | null;
    source_mode: string;
    note: string;
    strikes: OptionChainRow[];
  };
  live_setup: { bias: string; score: number; zone_label: string };
}

interface GlobalCueItem {
  symbol: string;
  name: string;
  price: number | null;
  change_pct: number | null;
}

interface CatalogCategory {
  id: string;
  title: string;
  badge: string;
  group: string;
  items: { symbol: string; name: string; market: string; exchange: string }[];
}

const INDEX_LIST = ["NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "SENSEX"];

export function LiveOptionsTab() {
  const [symbol, setSymbol] = useState("NIFTY");
  const [data, setData] = useState<OptionsPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = async (sym: string) => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch(`${API_BASE}/options/${encodeURIComponent(sym)}/analysis?period=1D&lang=en`, {
        credentials: "include",
      });
      if (!r.ok) throw new Error("Could not load options snapshot.");
      setData(await r.json());
    } catch {
      setErr("Options data temporarily unavailable.");
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => void load(symbol), 0);
    return () => clearTimeout(t);
  }, [symbol]);

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {INDEX_LIST.map((idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setSymbol(idx)}
              className={`h-9 rounded-xl px-3.5 text-xs font-semibold transition ${
                symbol === idx
                  ? "bg-[#047857] text-white"
                  : "border border-[#DCE5EF] bg-white/90 text-[#475569] hover:border-[#047857]"
              }`}
            >
              {idx}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load(symbol)} className="btn-secondary !h-9 !px-3">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <Link href={`/options?symbol=${encodeURIComponent(symbol)}`} className="btn-primary !h-9 !px-3.5">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Full Options Workbench</span>
          </Link>
          <Link href={`/terminal?symbol=${encodeURIComponent(symbol)}&market=IN`} className="btn-secondary !h-9 !px-3">
            <span>Open in Terminal</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="h-52 animate-pulse rounded-2xl border border-[#DCE5EF] bg-white/70 p-6" />
      ) : err || !data ? (
        <div className="rounded-2xl border border-[#DCE5EF] bg-white/85 p-6 text-sm text-[#475569]">
          {err || "No option data available right now."}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#DCE5EF] bg-white/90 p-4">
              <p className="text-[11px] text-[#475569]">{data.instrument.symbol} Spot</p>
              <p className="mt-1 tabular-nums text-lg font-bold text-[#0F172A]">
                {data.overview.price !== null ? `₹${data.overview.price.toLocaleString("en-IN")}` : "N/A"}
              </p>
            </div>
            <div className="rounded-2xl border border-[#DCE5EF] bg-white/90 p-4">
              <p className="text-[11px] text-[#475569]">Setup Bias</p>
              <p className="mt-1 text-base font-bold text-[#047857]">
                {data.live_setup.bias} ({data.live_setup.score})
              </p>
            </div>
            <div className="rounded-2xl border border-[#DCE5EF] bg-white/90 p-4">
              <p className="text-[11px] text-[#475569]">PCR / Max Pain</p>
              <p className="mt-1 tabular-nums text-base font-bold text-[#0F172A]">
                {data.option_chain.pcr ?? "N/A"} / {data.option_chain.max_pain ?? "N/A"}
              </p>
            </div>
            <div className="rounded-2xl border border-[#DCE5EF] bg-white/90 p-4">
              <p className="text-[11px] text-[#475569]">Source Mode</p>
              <p className="mt-1 text-xs font-bold uppercase text-amber-700">
                {data.option_chain.source_mode === "nse_live" ? "Delayed NSE OI" : "Theoretical Model"}
              </p>
              <p className="text-[10px] text-[#475569]">{data.option_chain.expiry || "—"}</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#DCE5EF] bg-white/90">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[#DCE5EF] bg-[#F8FAFC] text-[#475569]">
                  <th className="px-3 py-2.5">Call OI</th>
                  <th className="px-3 py-2.5">Call LTP</th>
                  <th className="px-3 py-2.5 text-center">Strike</th>
                  <th className="px-3 py-2.5">Put LTP</th>
                  <th className="px-3 py-2.5">Put OI</th>
                </tr>
              </thead>
              <tbody>
                {data.option_chain.strikes.map((row) => (
                  <tr
                    key={row.strike}
                    className={`border-b border-[#DCE5EF]/50 ${row.is_atm ? "bg-amber-50 font-bold" : ""}`}
                  >
                    <td className="px-3 py-2">{row.call_oi?.toLocaleString("en-IN") || "—"}</td>
                    <td className="px-3 py-2 text-[#059669]">{row.call_ltp !== null ? `₹${row.call_ltp}` : "—"}</td>
                    <td className="px-3 py-2 text-center font-bold text-[#0F172A]">
                      {row.strike} {row.is_atm && <span className="ml-1 rounded bg-amber-300 px-1 text-[9px]">ATM</span>}
                    </td>
                    <td className="px-3 py-2 text-[#DC2626]">{row.put_ltp !== null ? `₹${row.put_ltp}` : "—"}</td>
                    <td className="px-3 py-2">{row.put_oi?.toLocaleString("en-IN") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-[11px] text-[#475569]">{data.option_chain.note}</p>
        </div>
      )}
    </div>
  );
}

export function LiveGlobalTab() {
  const [cues, setCues] = useState<GlobalCueItem[]>([]);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [gRes, cRes] = await Promise.all([
        fetch(`${API_BASE}/market/global`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/data/catalog`, { credentials: "include" }),
      ]);
      if (gRes.ok) {
        const g = await gRes.json();
        setCues(Array.isArray(g.cues) ? g.cues : Array.isArray(g.global_cues) ? g.global_cues : []);
      }
      if (cRes.ok) {
        const c = await cRes.json();
        const raw: CatalogCategory[] = Array.isArray(c.categories) ? c.categories : [];
        setCategories(raw.filter((cat) => cat.group === "Global" || cat.group === "Crypto"));
      }
    } catch {
      // keep existing
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="mt-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
          <Globe className="h-4 w-4 text-[#047857]" aria-hidden="true" />
          <span>Global Indices, Shares, Gold/Silver, Forex &amp; Crypto</span>
        </div>
        <button type="button" onClick={() => void load()} className="btn-secondary !h-9 !px-3">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {cues.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {cues.map((cue) => {
            const up = (cue.change_pct ?? 0) >= 0;
            return (
              <div key={cue.symbol} className="rounded-2xl border border-[#DCE5EF] bg-white/90 p-3.5">
                <p className="truncate text-[11px] font-semibold text-[#475569]">{cue.name}</p>
                <p className="mt-1 tabular-nums text-sm font-bold text-[#0F172A]">
                  {cue.price !== null ? cue.price.toLocaleString("en-US") : "N/A"}
                </p>
                <p className={`tabular-nums text-[11px] font-semibold ${up ? "text-[#059669]" : "text-[#DC2626]"}`}>
                  {cue.change_pct !== null ? `${up ? "▲ +" : "▼ "}${cue.change_pct.toFixed(2)}%` : "—"}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl border border-[#DCE5EF] bg-white/70" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {categories.map((cat) => (
            <section key={cat.id} className="rounded-2xl border border-[#DCE5EF] bg-white/90 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F172A]">{cat.title}</h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  {cat.badge}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {cat.items.slice(0, 14).map((item) => (
                  <Link
                    key={item.symbol}
                    href={`/terminal?symbol=${encodeURIComponent(item.symbol)}&market=${encodeURIComponent(item.market)}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EF] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#047857] hover:bg-[#ECFDF5]"
                  >
                    <span>{item.symbol}</span>
                    <ArrowUpRight className="h-3 w-3 text-[#047857]" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <p className="text-[11px] text-[#475569]">
        Click any global share, index, commodity, forex pair, or crypto symbol to open its full chart inside Terminal. Global quotes are delayed snapshots; Crypto streams LIVE from Binance.
      </p>
    </div>
  );
}
