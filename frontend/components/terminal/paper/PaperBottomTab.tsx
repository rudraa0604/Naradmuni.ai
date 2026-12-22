"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import type { PaperMarketScope } from "./PaperOrderPanel";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

type PaperSubTab = "positions" | "orders" | "trades" | "pnl" | "journal";

interface PaperBottomTabProps {
  marketScope: PaperMarketScope;
  signedIn: boolean;
  refreshToken: number;
  onWalletChange?: (balance: number, currency: string) => void;
}

export function PaperBottomTab({
  marketScope,
  signedIn,
  refreshToken,
  onWalletChange,
}: PaperBottomTabProps) {
  const [subTab, setSubTab] = useState<PaperSubTab>("positions");
  const [positions, setPositions] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [trades, setTrades] = useState<Array<Record<string, unknown>>>([]);
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [confirmReset, setConfirmReset] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!signedIn) return;
    try {
      const [wRes, pRes, oRes, tRes, aRes] = await Promise.all([
        fetch(`${API_BASE}/terminal/paper/wallet?market_scope=${marketScope}`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/paper/positions?market_scope=${marketScope}`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/paper/orders?market_scope=${marketScope}`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/paper/trades?market_scope=${marketScope}`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/paper/analytics?market_scope=${marketScope}`, { credentials: "include" }),
      ]);
      if (wRes.ok) {
        const w = await wRes.json();
        onWalletChange?.(Number(w.balance), String(w.currency));
      }
      if (pRes.ok) setPositions((await pRes.json()).items || []);
      if (oRes.ok) setOrders((await oRes.json()).items || []);
      if (tRes.ok) setTrades((await tRes.json()).items || []);
      if (aRes.ok) setAnalytics(await aRes.json());
    } catch {
      // ignore transient error
    }
  }, [signedIn, marketScope, onWalletChange]);

  useEffect(() => {
    const t = setTimeout(() => void loadAll(), 0);
    return () => clearTimeout(t);
  }, [loadAll, refreshToken]);

  if (!signedIn) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs text-slate-300">
        <span>Sign in to access virtual paper trading (₹10,00,000 INR replay / USDT crypto live — zero real orders).</span>
        <Link href="/login" className="rounded-lg bg-[#F5B942] px-3 py-1.5 font-bold text-[#0B1220]">
          Sign in
        </Link>
      </div>
    );
  }

  const handleCancelOrder = async (id: number) => {
    const r = await fetch(`${API_BASE}/terminal/paper/orders/${id}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (r.ok) {
      setMsg(`Cancelled virtual order #${id}.`);
      void loadAll();
    }
  };

  const handleResetWallet = async () => {
    const r = await fetch(`${API_BASE}/terminal/paper/wallet/reset`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ market_scope: marketScope, confirmed: true }),
    });
    if (r.ok) {
      setMsg("Virtual wallet reset (previous history archived).");
      setConfirmReset(false);
      void loadAll();
    }
  };

  const handleSaveNote = async (tradeId: number) => {
    const r = await fetch(`${API_BASE}/terminal/paper/journal/${tradeId}`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: noteDrafts[tradeId] ?? "", tags: "" }),
    });
    if (r.ok) {
      setMsg(`Saved journal note for trade #${tradeId}.`);
      void loadAll();
    }
  };

  return (
    <div className="space-y-2 text-xs text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {(["positions", "orders", "trades", "pnl", "journal"] as PaperSubTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSubTab(t)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold capitalize ${
                subTab === t ? "bg-[#F5B942] text-[#0B1220]" : "bg-[#0B1220] text-slate-300 hover:bg-slate-800"
              }`}
            >
              {t === "pnl" ? "P&L" : t}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {msg && <span className="text-[10px] text-[#34D399]">{msg}</span>}
          <button type="button" onClick={() => void loadAll()} className="inline-flex h-7 items-center gap-1 rounded border border-slate-700 px-2 text-[10px] hover:bg-slate-800">
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
          {confirmReset ? (
            <div className="inline-flex items-center gap-1">
              <button type="button" onClick={() => void handleResetWallet()} className="h-7 rounded bg-[#F87171] px-2 text-[10px] font-bold text-[#0B1220]">
                Confirm Reset
              </button>
              <button type="button" onClick={() => setConfirmReset(false)} className="h-7 rounded border border-slate-600 px-2 text-[10px]">
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmReset(true)} className="inline-flex h-7 items-center gap-1 rounded border border-slate-700 px-2 text-[10px] text-slate-300 hover:border-[#F87171] hover:text-[#F87171]">
              <RotateCcw className="h-3 w-3" /> Reset Wallet
            </button>
          )}
        </div>
      </div>

      {subTab === "positions" && (
        <div className="overflow-x-auto">
          {positions.length === 0 ? (
            <p className="py-3 text-slate-400">No open virtual positions in {marketScope}.</p>
          ) : (
            <table className="w-full text-left text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-1 pr-3">Symbol</th>
                  <th className="py-1 pr-3">Qty</th>
                  <th className="py-1 pr-3">Avg Price</th>
                  <th className="py-1 pr-3">Realized P&amp;L</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={String(p.id)} className="border-b border-slate-800/60">
                    <td className="py-1 pr-3 font-semibold text-white">{String(p.symbol)}</td>
                    <td className="py-1 pr-3">{String(p.qty)}</td>
                    <td className="py-1 pr-3">{String(p.avg_price)}</td>
                    <td className={`py-1 pr-3 font-semibold ${Number(p.realized_pnl) >= 0 ? "text-[#34D399]" : "text-[#F87171]"}`}>
                      {String(p.realized_pnl)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {subTab === "orders" && (
        <div className="overflow-x-auto">
          {orders.length === 0 ? (
            <p className="py-3 text-slate-400">No virtual orders yet.</p>
          ) : (
            <table className="w-full text-left text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-1 pr-2">Symbol</th>
                  <th className="py-1 pr-2">Side</th>
                  <th className="py-1 pr-2">Type</th>
                  <th className="py-1 pr-2">Qty</th>
                  <th className="py-1 pr-2">Status</th>
                  <th className="py-1 pr-2">Source</th>
                  <th className="py-1">Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={String(o.id)} className="border-b border-slate-800/60">
                    <td className="py-1 pr-2 font-semibold text-white">{String(o.symbol)}</td>
                    <td className={`py-1 pr-2 font-bold ${o.side === "BUY" ? "text-[#34D399]" : "text-[#F87171]"}`}>{String(o.side)}</td>
                    <td className="py-1 pr-2">{String(o.order_type)}</td>
                    <td className="py-1 pr-2">{String(o.qty)}</td>
                    <td className="py-1 pr-2">{String(o.status)}</td>
                    <td className="py-1 pr-2 text-slate-400">{String(o.data_state)}</td>
                    <td className="py-1">
                      {o.status === "PENDING" && (
                        <button type="button" onClick={() => void handleCancelOrder(Number(o.id))} className="inline-flex items-center gap-0.5 text-[#F87171] hover:underline">
                          <Trash2 className="h-3 w-3" /> Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {subTab === "trades" && (
        <div className="overflow-x-auto">
          {trades.length === 0 ? (
            <p className="py-3 text-slate-400">No executed virtual trades yet.</p>
          ) : (
            <table className="w-full text-left text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-1 pr-2">Symbol</th>
                  <th className="py-1 pr-2">Side</th>
                  <th className="py-1 pr-2">Qty</th>
                  <th className="py-1 pr-2">Price</th>
                  <th className="py-1 pr-2">Charges</th>
                  <th className="py-1 pr-2">P&amp;L</th>
                  <th className="py-1">State</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((t) => (
                  <tr key={String(t.id)} className="border-b border-slate-800/60">
                    <td className="py-1 pr-2 font-semibold text-white">{String(t.symbol)}</td>
                    <td className={`py-1 pr-2 font-bold ${t.side === "BUY" ? "text-[#34D399]" : "text-[#F87171]"}`}>{String(t.side)}</td>
                    <td className="py-1 pr-2">{String(t.qty)}</td>
                    <td className="py-1 pr-2">{String(t.price)}</td>
                    <td className="py-1 pr-2 text-slate-400">{String(t.charges_total)}</td>
                    <td className={`py-1 pr-2 font-semibold ${Number(t.realized_pnl) >= 0 ? "text-[#34D399]" : "text-[#F87171]"}`}>
                      {String(t.realized_pnl)}
                    </td>
                    <td className="py-1 text-slate-400">{String(t.data_state)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {subTab === "pnl" && analytics && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 tabular-nums">
          <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
            <p className="text-[10px] text-slate-400">Balance</p>
            <p className="text-sm font-bold text-white">{String(analytics.balance)} {String(analytics.currency)}</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
            <p className="text-[10px] text-slate-400">Realized P&amp;L</p>
            <p className={`text-sm font-bold ${Number(analytics.realized_pnl) >= 0 ? "text-[#34D399]" : "text-[#F87171]"}`}>
              {String(analytics.realized_pnl)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
            <p className="text-[10px] text-slate-400">Win Rate</p>
            <p className="text-sm font-bold text-white">{String(analytics.win_rate_pct)}%</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
            <p className="text-[10px] text-slate-400">Profit Factor</p>
            <p className="text-sm font-bold text-white">{String(analytics.profit_factor)}</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
            <p className="text-[10px] text-slate-400">Max Drawdown</p>
            <p className="text-sm font-bold text-[#F87171]">{String(analytics.max_drawdown_pct)}%</p>
          </div>
        </div>
      )}

      {subTab === "journal" && (
        <div className="space-y-2">
          {trades.length === 0 ? (
            <p className="py-3 text-slate-400">Execute a virtual trade to add journal notes.</p>
          ) : (
            trades.slice(0, 10).map((t) => {
              const id = Number(t.id);
              const val = noteDrafts[id] ?? String(t.journal_note || "");
              return (
                <div key={id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-[#0B1220] p-2">
                  <span className="font-semibold text-white">#{id} {String(t.side)} {String(t.symbol)}</span>
                  <input
                    type="text"
                    value={val}
                    onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [id]: e.target.value }))}
                    placeholder="Add lesson / entry reason..."
                    className="min-w-[160px] flex-1 rounded border border-slate-700 bg-[#131C2E] px-2 py-1 text-white"
                  />
                  <button type="button" onClick={() => void handleSaveNote(id)} className="rounded bg-[#F5B942] px-2.5 py-1 text-[10px] font-bold text-[#0B1220]">
                    Save Note
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
