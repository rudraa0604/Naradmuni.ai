"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, RefreshCw, RotateCcw, Trash2, XCircle } from "lucide-react";
import type { PaperMarketScope } from "./PaperOrderPanel";
import { formatQtyWithLots } from "./lotSizes";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

type PaperSubTab = "positions" | "orders" | "trades" | "pnl" | "journal";

interface PaperBottomTabProps {
  marketScope: PaperMarketScope;
  signedIn: boolean;
  refreshToken: number;
  liveSymbol?: string;
  livePrice?: number | null;
  onWalletChange?: (balance: number, currency: string) => void;
  onPositionChanged?: () => void;
  onOpenOrderPanel?: (side: "BUY" | "SELL") => void;
}

export function PaperBottomTab({
  marketScope,
  signedIn,
  refreshToken,
  liveSymbol,
  livePrice = null,
  onWalletChange,
  onPositionChanged,
  onOpenOrderPanel,
}: PaperBottomTabProps) {
  const [subTab, setSubTab] = useState<PaperSubTab>("positions");
  const [positions, setPositions] = useState<Array<Record<string, unknown>>>([]);
  const [quoteMap, setQuoteMap] = useState<Record<string, number>>({});
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [trades, setTrades] = useState<Array<Record<string, unknown>>>([]);
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [closingId, setClosingId] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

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
      if (pRes.ok) {
        const items = ((await pRes.json()).items || []) as Array<Record<string, unknown>>;
        setPositions(items);
        // Fetch current quotes for each open position to compute TradingView-style Unrealized P&L
        const nextQuotes: Record<string, number> = {};
        await Promise.all(
          items.map(async (p) => {
            const sym = String(p.symbol || "");
            if (!sym) return;
            try {
              const qr = await fetch(
                `${API_BASE}/terminal/paper/quote?symbol=${encodeURIComponent(sym)}&market_scope=${marketScope}`,
                { credentials: "include" }
              );
              if (qr.ok) {
                const qd = await qr.json();
                if (Number.isFinite(Number(qd.price))) {
                  nextQuotes[sym.toUpperCase()] = Number(qd.price);
                }
              }
            } catch {
              // ignore individual quote failure
            }
          })
        );
        setQuoteMap(nextQuotes);
      }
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

  const enrichedPositions = useMemo(() => {
    return positions.map((p) => {
      const sym = String(p.symbol || "").toUpperCase();
      const qty = Number(p.qty || 0);
      const avg = Number(p.avg_price || 0);
      const lot = Math.max(1, Number(p.lot_size || 1));
      const instType = String(p.instrument_type || "EQ");
      const useLive = liveSymbol && livePrice && sym === liveSymbol.toUpperCase();
      const curPx = useLive ? livePrice : quoteMap[sym] ?? null;
      const mktVal = curPx !== null ? curPx * qty * lot : avg * qty * lot;
      const marginUsed = Number(p.margin_used || (instType === "FUT" ? avg * qty * lot * 0.125 : mktVal));
      const unrealized = curPx !== null ? (curPx - avg) * qty * lot : 0;
      const unrlPct = curPx !== null && avg > 0 ? ((curPx - avg) / avg) * 100 : 0;
      return {
        id: Number(p.id),
        realizedPnl: Number(p.realized_pnl || 0),
        sym,
        qty,
        avg,
        lot,
        instType,
        marginUsed,
        curPx,
        mktVal,
        unrealized,
        unrlPct,
      };
    });
  }, [positions, quoteMap, liveSymbol, livePrice]);

  const totalUnrealized = useMemo(
    () => enrichedPositions.reduce((s, p) => s + p.unrealized, 0),
    [enrichedPositions]
  );
  const totalOpenValue = useMemo(
    () => enrichedPositions.reduce((s, p) => s + p.mktVal, 0),
    [enrichedPositions]
  );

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

  const handleClosePosition = async (posId: number, sym: string, qty: number, instType = "EQ", lotSize = 1) => {
    setClosingId(posId);
    setMsg(null);
    setErrMsg(null);
    try {
      const r = await fetch(`${API_BASE}/terminal/paper/orders`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          market_scope: marketScope,
          idempotency_key: `close-${posId}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "req"}`,
          symbol: sym,
          side: "SELL",
          order_type: "MARKET",
          qty,
          instrument_type: instType,
          lot_size: lotSize,
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErrMsg(d?.detail || `Could not close ${sym}.`);
        return;
      }
      setMsg(`Closed ${qty} ${sym} @ ${d.filled_price ?? "market"}.`);
      await loadAll();
      onPositionChanged?.();
    } catch {
      setErrMsg("Network error while closing position.");
    } finally {
      setClosingId(null);
    }
  };

  const handleCancelOrder = async (id: number) => {
    setErrMsg(null);
    const r = await fetch(`${API_BASE}/terminal/paper/orders/${id}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (r.ok) {
      setMsg(`Cancelled virtual order #${id}.`);
      void loadAll();
      onPositionChanged?.();
    } else {
      const d = await r.json().catch(() => ({}));
      setErrMsg(d?.detail || `Could not cancel order #${id}.`);
    }
  };

  const handleResetWallet = async () => {
    setErrMsg(null);
    const r = await fetch(`${API_BASE}/terminal/paper/wallet/reset`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ market_scope: marketScope, confirmed: true }),
    });
    if (r.ok) {
      setMsg("Virtual wallet reset (previous history archived).");
      setConfirmReset(false);
      await loadAll();
      onPositionChanged?.();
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

  const curLabel = marketScope === "CRYPTO_LIVE" ? "USDT" : "INR";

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
              {t === "pnl" ? "P&L" : t === "positions" && positions.length > 0 ? `Positions (${positions.length})` : t}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {errMsg && <span className="text-[10px] text-[#F87171]">{errMsg}</span>}
          {msg && <span className="text-[10px] text-[#34D399]">{msg}</span>}
          {onOpenOrderPanel && (
            <button
              type="button"
              onClick={() => onOpenOrderPanel("BUY")}
              className="inline-flex h-7 items-center gap-1 rounded border border-[#34D399]/50 bg-[#34D399]/15 px-2 text-[10px] font-bold text-[#34D399] hover:bg-[#34D399] hover:text-[#0B1220]"
            >
              Buy / Sell
            </button>
          )}
          <Link
            href="/paper"
            className="inline-flex h-7 items-center gap-1 rounded border border-[#F5B942]/50 bg-[#F5B942]/10 px-2 text-[10px] font-bold text-[#F5B942] hover:bg-[#F5B942]/20"
          >
            <ExternalLink className="h-3 w-3" /> Full Panel
          </Link>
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
          {enrichedPositions.length === 0 ? (
            <p className="py-3 text-slate-400">No open virtual positions in {marketScope}.</p>
          ) : (
            <table className="w-full text-left text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-1 pr-3">Symbol</th>
                  <th className="py-1 pr-3">Qty</th>
                  <th className="py-1 pr-3">Avg Price</th>
                  <th className="py-1 pr-3">Current</th>
                  <th className="py-1 pr-3">Unrealized P&amp;L</th>
                  <th className="py-1 pr-3">Realized P&amp;L</th>
                  <th className="py-1">Action</th>
                </tr>
              </thead>
              <tbody>
                {enrichedPositions.map((p) => {
                  const id = p.id;
                  const up = p.unrealized >= 0;
                  const sign = up ? "+" : "";
                  return (
                    <tr key={id} className="border-b border-slate-800/60">
                      <td className="py-1.5 pr-3 font-semibold text-white">
                        {p.sym}
                        {p.instType !== "EQ" && (
                          <span className="ml-1 rounded bg-[#F5B942]/15 px-1 py-0.5 text-[9px] text-[#F5B942]">
                            {p.instType}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-3">{formatQtyWithLots(p.qty, p.lot, p.instType)}</td>
                      <td className="py-1.5 pr-3">{p.avg.toFixed(2)}</td>
                      <td className="py-1.5 pr-3 text-slate-200">
                        {p.curPx !== null ? p.curPx.toFixed(2) : "—"}
                      </td>
                      <td className={`py-1.5 pr-3 font-semibold ${up ? "text-[#34D399]" : "text-[#F87171]"}`}>
                        {p.curPx !== null
                          ? `${sign}${p.unrealized.toFixed(2)} ${curLabel} (${sign}${p.unrlPct.toFixed(2)}%)`
                          : "—"}
                      </td>
                      <td className={`py-1.5 pr-3 font-semibold ${p.realizedPnl >= 0 ? "text-[#34D399]" : "text-[#F87171]"}`}>
                        {p.realizedPnl.toFixed(2)}
                      </td>
                      <td className="py-1.5">
                        <button
                          type="button"
                          disabled={closingId === id}
                          onClick={() => void handleClosePosition(id, p.sym, p.qty, p.instType, p.lot)}
                          className="inline-flex items-center gap-1 rounded border border-[#F87171]/50 bg-[#F87171]/15 px-2 py-0.5 text-[10px] font-bold text-[#F87171] hover:bg-[#F87171] hover:text-[#0B1220] disabled:opacity-45"
                        >
                          <XCircle className="h-3 w-3" />
                          {closingId === id ? "Closing..." : "Close"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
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
                  <th className="py-1 pr-2">Price / Trig</th>
                  <th className="py-1 pr-2">Status</th>
                  <th className="py-1 pr-2">Source</th>
                  <th className="py-1">Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const pxDisp =
                    o.filled_price ??
                    o.limit_price ??
                    o.trigger_price ??
                    "—";
                  return (
                    <tr key={String(o.id)} className="border-b border-slate-800/60">
                      <td className="py-1 pr-2 font-semibold text-white">{String(o.symbol)}</td>
                      <td className={`py-1 pr-2 font-bold ${o.side === "BUY" ? "text-[#34D399]" : "text-[#F87171]"}`}>{String(o.side)}</td>
                      <td className="py-1 pr-2">{String(o.order_type)}</td>
                      <td className="py-1 pr-2">{String(o.qty)}</td>
                      <td className="py-1 pr-2">{String(pxDisp)}</td>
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
                  );
                })}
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

      {subTab === "pnl" && analytics && (() => {
        const cashBal = Number(analytics.balance || 0);
        const totalEquity = cashBal + totalOpenValue;
        return (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6 tabular-nums">
            <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
              <p className="text-[10px] text-slate-400">Cash Balance</p>
              <p className="text-sm font-bold text-white">{cashBal.toFixed(2)} {String(analytics.currency)}</p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
              <p className="text-[10px] text-slate-400">Total Equity</p>
              <p className="text-sm font-bold text-[#F5B942]">{totalEquity.toFixed(2)} {String(analytics.currency)}</p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
              <p className="text-[10px] text-slate-400">Unrealized P&amp;L</p>
              <p className={`text-sm font-bold ${totalUnrealized >= 0 ? "text-[#34D399]" : "text-[#F87171]"}`}>
                {totalUnrealized >= 0 ? "+" : ""}{totalUnrealized.toFixed(2)}
              </p>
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
              <p className="text-[10px] text-slate-400">Max Drawdown</p>
              <p className="text-sm font-bold text-[#F87171]">{String(analytics.max_drawdown_pct)}%</p>
            </div>
          </div>
        );
      })()}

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
