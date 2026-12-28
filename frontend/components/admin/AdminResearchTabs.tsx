"use client";

import { useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { API_BASE, fmtInr } from "./types";

export function Board52WTab({ data }: { data: Record<string, unknown> | null }) {
  const [listKey, setListKey] = useState<"highs_52w" | "lows_52w" | "near_high_3pct" | "near_low_3pct" | "top_gainers_1y" | "top_losers_1y">("near_high_3pct");
  if (!data) return <div className="py-12 text-center text-xs text-slate-400">Loading 52-week board...</div>;
  const rows = ((data[listKey] || []) as Array<Record<string, unknown>>);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["highs_52w", "52W High"],
            ["lows_52w", "52W Low"],
            ["near_high_3pct", "Near High (3%)"],
            ["near_low_3pct", "Near Low (3%)"],
            ["top_gainers_1y", "1Y Gainers"],
            ["top_losers_1y", "1Y Losers"],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setListKey(k)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${listKey === k ? "bg-[#F5B942] text-[#0B1220]" : "bg-[#131C2E] text-slate-300 hover:bg-slate-800"}`}
          >
            {lbl}
          </button>
        ))}
        <span className="ml-auto self-center text-[11px] text-slate-400">EOD: {String(data.trade_date || "Run EOD scan")}</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0F172A] p-3">
        {rows.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">No stocks in this list yet. Run <strong>adm_eod_scan</strong> from System Health.</p>
        ) : (
          <table className="w-full min-w-[640px] text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-[10.5px] text-slate-400">
                <th className="py-2 pr-2">Symbol</th>
                <th className="py-2 pr-2">Sector</th>
                <th className="py-2 pr-2">Close</th>
                <th className="py-2 pr-2">Day %</th>
                <th className="py-2 pr-2">From 52W High</th>
                <th className="py-2 pr-2">1Y Return</th>
                <th className="py-2">Vol Ratio</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.symbol)} className="border-b border-slate-800/60">
                  <td className="py-2 pr-2 font-bold text-white">{String(r.symbol)}</td>
                  <td className="py-2 pr-2 text-slate-400">{String(r.sector)}</td>
                  <td className="py-2 pr-2">{fmtInr(Number(r.close))}</td>
                  <td className={`py-2 pr-2 font-bold ${Number(r.change_pct) >= 0 ? "text-[#34D399]" : "text-[#F87171]"}`}>{String(r.change_pct)}%</td>
                  <td className="py-2 pr-2">{String(r.pct_from_52w_high ?? "—")}%</td>
                  <td className={`py-2 pr-2 font-semibold ${Number(r.return_1y_pct) >= 0 ? "text-[#34D399]" : "text-[#F87171]"}`}>{String(r.return_1y_pct ?? "—")}%</td>
                  <td className="py-2">{String(r.volume_ratio ?? "—")}x {r.vol_confirms ? "✓" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function TrackRecordTab({ data, horizon, onHorizon }: { data: Record<string, unknown> | null; horizon: number; onHorizon: (h: number) => void }) {
  if (!data) return <div className="py-12 text-center text-xs text-slate-400">Loading track record...</div>;
  const cards = (data.recent_cards || []) as Array<Record<string, unknown>>;
  const byPat = (data.by_pattern || []) as Array<Record<string, unknown>>;
  const curve = (data.equity_curve || []) as Array<{ equity: number }>;

  let svgPath = "";
  if (curve.length >= 2) {
    const vals = curve.map((c) => c.equity);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    svgPath = curve.map((c, i) => `${i === 0 ? "M" : "L"}${((i / (curve.length - 1)) * 600).toFixed(1)},${(120 - 12 - ((c.equity - min) / span) * 96).toFixed(1)}`).join(" ");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-[#F5B942]">
        <span>{String(data.banner || "Past results do not predict future results.")}</span>
        <div className="flex gap-1">
          {[1, 3, 5].map((h) => (
            <button key={h} type="button" onClick={() => onHorizon(h)} className={`rounded px-2.5 py-1 text-[11px] font-bold ${horizon === h ? "bg-[#F5B942] text-[#0B1220]" : "bg-[#0F172A] text-slate-300"}`}>
              {h}D
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 tabular-nums">
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3"><p className="text-[10px] text-slate-400">Filled Picks</p><p className="text-lg font-extrabold text-white">{String(data.filled_count ?? 0)}</p></div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3"><p className="text-[10px] text-slate-400">Hit Rate</p><p className="text-lg font-extrabold text-[#34D399]">{String(data.hit_rate_pct ?? 0)}%</p></div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3"><p className="text-[10px] text-slate-400">Avg Win / Loss</p><p className="text-sm font-extrabold text-white">{String(data.avg_win_pct ?? 0)}% / {String(data.avg_loss_pct ?? 0)}%</p></div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3"><p className="text-[10px] text-slate-400">Expectancy</p><p className="text-lg font-extrabold text-[#F5B942]">{String(data.expectancy_pct ?? 0)}%</p></div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3"><p className="text-[10px] text-slate-400">Avg Return</p><p className="text-lg font-extrabold text-white">{String(data.avg_return_pct ?? 0)}%</p></div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <p className="mb-2 text-xs font-bold text-slate-200">Paper-Rules Equity Curve (Base 100)</p>
        {svgPath ? (
          <svg viewBox="0 0 600 120" className="h-32 w-full"><path d={svgPath} fill="none" stroke="#34D399" strokeWidth="2.5" /></svg>
        ) : (
          <p className="py-8 text-center text-xs text-slate-400">Lock daily lists and run <strong>adm_evaluate_picks</strong> at 16:30 IST to build your curve.</p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
          <h3 className="mb-2 text-xs font-extrabold text-white">Recent Evaluated Picks</h3>
          {cards.length === 0 ? <p className="text-xs text-slate-400">No evaluated locked picks yet.</p> : (
            <div className="space-y-1.5 text-xs">
              {cards.map((c, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#131C2E] px-2.5 py-1.5 tabular-nums">
                  <span><strong className="text-white">{String(c.symbol)}</strong> · {String(c.trade_date)}</span>
                  <span className={`font-bold ${Number(c.return_pct) >= 0 ? "text-[#34D399]" : "text-[#F87171]"}`}>
                    {String(c.hit_status)} ({String(c.return_pct ?? 0)}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
          <h3 className="mb-2 text-xs font-extrabold text-white">Breakdown by Pattern (≥ 30 sample rule)</h3>
          {byPat.length === 0 ? <p className="text-xs text-slate-400">Not enough data yet.</p> : (
            <div className="space-y-1.5 text-xs">
              {byPat.map((g, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#131C2E] px-2.5 py-1.5">
                  <span className="text-white">{String(g.group)} ({String(g.count)})</span>
                  <span className="text-slate-400">{g.enough_data ? `${String(g.hit_rate_pct)}% hit · ${String(g.avg_return_pct)}% avg` : String(g.note)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function NewsTab({ data, onReload }: { data: Record<string, unknown> | null; onReload: () => void }) {
  const [cat, setCat] = useState("all");
  const [busy, setBusy] = useState(false);
  const items = ((data?.items || []) as Array<Record<string, unknown>>).filter((x) => cat === "all" || x.category === cat);

  const refresh = async () => {
    setBusy(true);
    try {
      await fetch(`${API_BASE}/admin/news/refresh`, { method: "POST", credentials: "include" });
      onReload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {["all", "New Order/Contract", "Results/Profit", "Dividend/Bonus/Split", "Merger/Acquisition", "Rating/Target", "Promoter/Bulk Deal", "Regulatory/Negative"].map((c) => (
            <button key={c} type="button" onClick={() => setCat(c)} className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${cat === c ? "bg-[#F5B942] text-[#0B1220]" : "bg-[#131C2E] text-slate-300"}`}>
              {c === "all" ? "All" : c}
            </button>
          ))}
        </div>
        <button type="button" disabled={busy} onClick={() => void refresh()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-[#131C2E] px-3 text-xs font-semibold hover:bg-slate-800">
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> {busy ? "Fetching RSS..." : "Fetch Latest News"}
        </button>
      </div>

      <div className="space-y-2">
        {items.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-[#0F172A] p-8 text-center text-xs text-slate-400">No news items yet. Click <strong>Fetch Latest News</strong> to pull ET / Moneycontrol / BS / Mint / Google RSS feeds.</p>
        ) : (
          items.map((n, i) => (
            <article key={`${String(n.id)}-${i}`} className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {n.symbol ? <span className="rounded bg-[#F5B942]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#F5B942]">{String(n.symbol)}</span> : null}
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${n.is_regulatory_negative ? "bg-[#F87171]/20 text-[#F87171]" : "bg-slate-800 text-slate-300"}`}>{String(n.category)}</span>
                <span className={`text-[10px] font-bold ${n.direction === "up" ? "text-[#34D399]" : n.direction === "down" ? "text-[#F87171]" : "text-slate-400"}`}>{String(n.direction)} · {String(n.strength)}</span>
                <span className="ml-auto text-[10px] text-slate-500">{String(n.source_name)}</span>
              </div>
              <a href={String(n.url || "#")} target="_blank" rel="noreferrer" className="mt-1 block text-sm font-bold text-white hover:text-[#F5B942]">
                {String(n.headline)}
              </a>
              <p className="mt-0.5 text-[11px] text-slate-400">{String(n.one_line || n.snippet || "")}</p>
            </article>
          ))
        )}
      </div>
    </div>
  );
}

export function PatternsTab({ data }: { data: Record<string, unknown> | null }) {
  if (!data) return <div className="py-12 text-center text-xs text-slate-400">Loading Pattern Lab...</div>;
  const stats = (data.stats || []) as Array<Record<string, unknown>>;
  const events = (data.events || []) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0F172A] p-3">
        <h3 className="mb-2 text-xs font-extrabold text-[#F5B942]">Pattern Historical Scorecard (Indian Stocks)</h3>
        {stats.length === 0 ? <p className="py-6 text-center text-xs text-slate-400">Run <strong>adm_eod_scan</strong> in System Health to compute historical pattern stats.</p> : (
          <table className="w-full min-w-[600px] text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-[10.5px] text-slate-400">
                <th className="py-1.5 pr-2">Pattern</th>
                <th className="py-1.5 pr-2">Filter</th>
                <th className="py-1.5 pr-2">Samples</th>
                <th className="py-1.5 pr-2">Up 1D %</th>
                <th className="py-1.5 pr-2">Up 3D %</th>
                <th className="py-1.5">Up 5D %</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((s, i) => (
                <tr key={i} className="border-b border-slate-800/60">
                  <td className="py-1.5 pr-2 font-bold text-white">{String(s.pattern_name)}</td>
                  <td className="py-1.5 pr-2 text-slate-400">{String(s.filter_key)}</td>
                  <td className="py-1.5 pr-2">{String(s.sample_count)}</td>
                  <td className="py-1.5 pr-2">{String(s.up_1d_pct ?? "—")}%</td>
                  <td className="py-1.5 pr-2">{String(s.up_3d_pct ?? "—")}%</td>
                  <td className="py-1.5">{String(s.up_5d_pct ?? "—")}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3">
        <h3 className="mb-2 text-xs font-extrabold text-white">Recent Pattern Detections ({events.length})</h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {events.slice(0, 18).map((e) => (
            <div key={String(e.id)} className="rounded-lg border border-slate-800 bg-[#131C2E] p-2.5 text-xs">
              <div className="flex justify-between">
                <strong className="text-white">{String(e.symbol)}</strong>
                <span className={e.direction === "bullish" ? "text-[#34D399]" : "text-[#F87171]"}>{String(e.pattern_name)}</span>
              </div>
              <p className="mt-1 tabular-nums text-[10.5px] text-slate-400">
                Close {fmtInr(Number(e.close_price))} · SL {fmtInr(Number(e.stop_loss))} · Target {fmtInr(Number(e.target))}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function StrategiesTab({ data }: { data: Record<string, unknown> | null }) {
  const items = (data?.items || []) as Array<Record<string, unknown>>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {items.map((st) => (
        <article key={String(st.id)} className="rounded-xl border border-slate-800 bg-[#0F172A] p-3.5 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-white">{String(st.name)}</h3>
            <span className="rounded bg-[#F5B942]/15 px-2 py-0.5 text-[10px] font-bold text-[#F5B942]">{String(st.category)}</span>
          </div>
          <p className="text-slate-300"><strong>Entry:</strong> {String(st.entry_rules)}</p>
          <p className="text-slate-400"><strong>Exit:</strong> {String(st.exit_rules)}</p>
          <p className="text-slate-500"><strong>Weakness:</strong> {String(st.known_weaknesses)}</p>
        </article>
      ))}
    </div>
  );
}

export function LearnTab({ data }: { data: Record<string, unknown> | null }) {
  const [lang, setLang] = useState<"en" | "hi" | "hinglish">("hinglish");
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const indicators = (data?.indicators_and_patterns || []) as Array<Record<string, string>>;
  const newsTypes = (data?.news_types || []) as Array<Record<string, string>>;
  const glossary = (data?.glossary || []) as Array<Record<string, string>>;

  const askExplain = async (title: string, context: string) => {
    setBusy(true);
    try {
      const r = await fetch(`${API_BASE}/admin/learn/explain`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, context, lang }),
      });
      if (r.ok) {
        const d = await r.json();
        setAiNote(`${title} (${d.provider}): ${d.explanation} — Risk: ${d.key_risk}`);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-slate-300">Language:</span>
        {(["hinglish", "hi", "en"] as const).map((l) => (
          <button key={l} type="button" onClick={() => setLang(l)} className={`rounded-lg px-2.5 py-1 text-xs font-semibold uppercase ${lang === l ? "bg-[#F5B942] text-[#0B1220]" : "bg-[#131C2E] text-slate-300"}`}>
            {l}
          </button>
        ))}
      </div>

      {aiNote && (
        <div className="rounded-xl border border-[#F5B942]/40 bg-[#F5B942]/10 p-3 text-xs text-[#F5B942]">
          <Sparkles className="mr-1 inline h-3.5 w-3.5" /> {aiNote}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {glossary.map((g) => (
          <div key={g.term} className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs">
            <h3 className="font-bold text-[#F5B942]">{g.term}</h3>
            <p className="mt-1 text-slate-200">{g[lang] || g.en}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {indicators.map((item) => (
          <div key={item.key} className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <strong className="text-white">{item.title}</strong>
              <button type="button" disabled={busy} onClick={() => void askExplain(item.title, `${item.what_it_is} ${item.how_to_read}`)} className="text-[10.5px] font-bold text-[#F5B942] hover:underline">
                Explain this
              </button>
            </div>
            <p className="text-slate-300">{item.what_it_is}</p>
            <p className="text-slate-400">{item.how_to_read}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {newsTypes.map((n) => (
          <div key={n.key} className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 text-xs">
            <strong className="text-white">{n.title}</strong>
            <p className="mt-1 text-slate-300">{n.meaning}</p>
            <p className="mt-0.5 text-[10px] text-[#F5B942]">{n.bias}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
