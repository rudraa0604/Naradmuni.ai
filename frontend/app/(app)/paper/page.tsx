"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ListOrdered,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  Terminal,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  INDEX_LOT_LIST,
  findIndexLotMeta,
  formatQtyWithLots,
} from "@/components/terminal/paper/lotSizes";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

type Scope = "IN_REPLAY" | "IN_LIVE" | "CRYPTO_LIVE";
type HubTab = "positions" | "orders" | "trades" | "analytics" | "journal";

const IN_STOCK_PICKS = ["RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "INFY.NS", "SBIN.NS"];
const CRYPTO_PICKS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"];

interface QuoteDTO {
  symbol: string;
  price: number;
  source: string;
  data_state: "LIVE" | "DELAYED" | "REPLAY";
  as_of: string;
  currency: string;
  instrument_type?: "EQ" | "FUT" | "OPT";
  lot_size?: number;
  margin_rate?: number;
}

interface AnalyticsDTO {
  market_scope: string;
  currency: string;
  initial_balance: number;
  balance: number;
  realized_pnl: number;
  open_positions_count: number;
  trades_count: number;
  closed_trades_count: number;
  win_rate_pct: number;
  profit_factor: number;
  max_drawdown_pct: number;
  equity_curve: { timestamp: string; equity: number; symbol: string }[];
}

function fmtMoney(val: number, currency: string, signed = false): string {
  const abs = Math.abs(val);
  const sign = signed ? (val > 0 ? "+" : val < 0 ? "-" : "") : val < 0 ? "-" : "";
  if (currency === "INR") {
    return `${sign}₹${abs.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${sign}${abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

export default function PaperTradingHubPage() {
  const router = useRouter();
  const [uiTheme, setUiTheme] = useState<"dark" | "light">("dark");
  const [role, setRole] = useState<string>("loading");
  const [scope, setScope] = useState<Scope>("IN_REPLAY");
  const [inLiveAllowed, setInLiveAllowed] = useState(false);
  const [tab, setTab] = useState<HubTab>("positions");

  const [symbol, setSymbol] = useState("NIFTY");
  const [symbolInput, setSymbolInput] = useState("NIFTY");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT" | "SL" | "SL_M">("MARKET");
  const [qty, setQty] = useState("1");
  const [limitPrice, setLimitPrice] = useState("");
  const [triggerPrice, setTriggerPrice] = useState("");
  const [tpPrice, setTpPrice] = useState("");
  const [slPrice, setSlPrice] = useState("");
  const [quote, setQuote] = useState<QuoteDTO | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);

  const [wallet, setWallet] = useState<{ balance: number; initial_balance: number; currency: string; reset_count: number } | null>(null);
  const [positions, setPositions] = useState<Array<Record<string, unknown>>>([]);
  const [quoteMap, setQuoteMap] = useState<Record<string, number>>({});
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [trades, setTrades] = useState<Array<Record<string, unknown>>>([]);
  const [analytics, setAnalytics] = useState<AnalyticsDTO | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const isDark = uiTheme === "dark";
  const signedIn = role !== "anonymous" && role !== "loading";
  const curLabel = scope === "CRYPTO_LIVE" ? "USDT" : "INR";

  // Theme tokens matching /terminal in dark mode and a crisp high-contrast day mode
  const th = isDark
    ? {
        page: "bg-[#0B1220] text-slate-100",
        header: "border-slate-800 bg-[#0F172A]",
        card: "border-slate-800 bg-[#0F172A]",
        well: "border-slate-700 bg-[#131C2E]",
        subWell: "border-slate-800 bg-[#0B1220]",
        input: "border-slate-700 bg-[#131C2E] text-white placeholder:text-slate-400",
        textMain: "text-white",
        textBody: "text-slate-200",
        textMuted: "text-slate-400",
        textSubtle: "text-slate-500",
        borderSoft: "border-slate-800",
        borderRow: "border-slate-800/60",
        rowHover: "hover:bg-slate-800/30",
        btnGhost: "border-slate-700 bg-[#131C2E] text-slate-200 hover:bg-slate-800",
        btnTabIdle: "bg-[#131C2E] text-slate-300 hover:bg-slate-800",
        goldText: "text-[#F5B942]",
        goldBadge: "border-[#F5B942]/35 bg-[#F5B942]/10 text-[#F5B942]",
        goldPillIdle: "border-slate-700 bg-[#131C2E] text-slate-200 hover:border-[#F5B942]/50",
        goldPillActive: "border-[#F5B942] bg-[#F5B942]/15 text-[#F5B942]",
        greenText: "text-[#34D399]",
        redText: "text-[#F87171]",
        blueBadge: "border-[#60A5FA]/40 bg-[#60A5FA]/15 text-[#60A5FA]",
        liveBadge: "border-[#34D399]/40 bg-[#34D399]/15 text-[#34D399]",
        okBox: "border-[#34D399]/40 bg-[#34D399]/10 text-[#34D399]",
        errBox: "border-[#F87171]/40 bg-[#F87171]/10 text-[#F87171]",
        stockIdle: "border-slate-700 bg-[#0B1220] text-slate-300 hover:border-slate-500",
        stockActive: "border-[#34D399] bg-[#34D399]/15 text-[#34D399]",
        buyActive: "bg-[#34D399] text-[#0B1220]",
        sellActive: "bg-[#F87171] text-[#0B1220]",
        sideIdle: "border border-slate-700 bg-[#131C2E] text-slate-300",
        closeBtn: "border-[#F87171]/50 bg-[#F87171]/15 text-[#F87171] hover:bg-[#F87171] hover:text-[#0B1220]",
        goldAction: "bg-[#F5B942] text-[#0B1220]",
      }
    : {
        page: "bg-[#F1F5F9] text-slate-900",
        header: "border-slate-200 bg-white",
        card: "border-slate-200 bg-white shadow-xs",
        well: "border-slate-300 bg-slate-50",
        subWell: "border-slate-200 bg-slate-50",
        input: "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400",
        textMain: "text-slate-900",
        textBody: "text-slate-700",
        textMuted: "text-slate-500",
        textSubtle: "text-slate-500",
        borderSoft: "border-slate-200",
        borderRow: "border-slate-200/80",
        rowHover: "hover:bg-slate-50",
        btnGhost: "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
        btnTabIdle: "bg-slate-100 text-slate-700 hover:bg-slate-200",
        goldText: "text-amber-700",
        goldBadge: "border-amber-400/60 bg-amber-50 text-amber-800",
        goldPillIdle: "border-slate-300 bg-slate-50 text-slate-700 hover:border-amber-500",
        goldPillActive: "border-amber-500 bg-amber-100 text-amber-900",
        greenText: "text-emerald-700",
        redText: "text-rose-700",
        blueBadge: "border-blue-300 bg-blue-50 text-blue-700",
        liveBadge: "border-emerald-300 bg-emerald-50 text-emerald-700",
        okBox: "border-emerald-300 bg-emerald-50 text-emerald-800",
        errBox: "border-rose-300 bg-rose-50 text-rose-800",
        stockIdle: "border-slate-300 bg-white text-slate-700 hover:border-slate-400",
        stockActive: "border-emerald-600 bg-emerald-50 text-emerald-800",
        buyActive: "bg-emerald-600 text-white",
        sellActive: "bg-rose-600 text-white",
        sideIdle: "border border-slate-300 bg-slate-50 text-slate-700",
        closeBtn: "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white",
        goldAction: "bg-[#F5B942] text-[#0B1220]",
      };

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = window.localStorage.getItem("narad_paper_theme");
        if (saved === "light" || saved === "dark") setUiTheme(saved);
      } catch {
        // ignore
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const toggleUiTheme = () => {
    setUiTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem("narad_paper_theme", next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/terminal");
    }
  };

  useEffect(() => {
    fetch(`${API_BASE}/terminal/flags`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setRole(d?.role ? String(d.role) : "anonymous"))
      .catch(() => setRole("anonymous"));
  }, []);

  const loadAll = useCallback(async () => {
    if (!signedIn) return;
    try {
      const [wRes, pRes, oRes, tRes, aRes] = await Promise.all([
        fetch(`${API_BASE}/terminal/paper/wallet?market_scope=${scope}`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/paper/positions?market_scope=${scope}`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/paper/orders?market_scope=${scope}`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/paper/trades?market_scope=${scope}`, { credentials: "include" }),
        fetch(`${API_BASE}/terminal/paper/analytics?market_scope=${scope}`, { credentials: "include" }),
      ]);
      if (wRes.ok) {
        const w = await wRes.json();
        setWallet({
          balance: Number(w.balance),
          initial_balance: Number(w.initial_balance),
          currency: String(w.currency),
          reset_count: Number(w.reset_count || 0),
        });
        setInLiveAllowed(Boolean(w.in_live_allowed));
      }
      if (pRes.ok) {
        const items = ((await pRes.json()).items || []) as Array<Record<string, unknown>>;
        setPositions(items);
        const qm: Record<string, number> = {};
        await Promise.all(
          items.map(async (p) => {
            const s = String(p.symbol || "");
            if (!s) return;
            try {
              const qr = await fetch(
                `${API_BASE}/terminal/paper/quote?symbol=${encodeURIComponent(s)}&market_scope=${scope}`,
                { credentials: "include" }
              );
              if (qr.ok) {
                const qd = await qr.json();
                if (Number.isFinite(Number(qd.price))) qm[s.toUpperCase()] = Number(qd.price);
              }
            } catch {
              // ignore individual quote error
            }
          })
        );
        setQuoteMap(qm);
      }
      if (oRes.ok) setOrders((await oRes.json()).items || []);
      if (tRes.ok) setTrades((await tRes.json()).items || []);
      if (aRes.ok) setAnalytics(await aRes.json());
    } catch {
      // ignore transient error
    }
  }, [signedIn, scope]);

  const loadQuote = useCallback(async () => {
    if (!signedIn || !symbol.trim()) return;
    setQuoteErr(null);
    try {
      const r = await fetch(
        `${API_BASE}/terminal/paper/quote?symbol=${encodeURIComponent(symbol)}&market_scope=${scope}`,
        { credentials: "include" }
      );
      const d = await r.json();
      if (!r.ok) {
        setQuote(null);
        setQuoteErr(d?.detail || "Quote unavailable.");
        return;
      }
      setQuote(d);
    } catch {
      setQuote(null);
      setQuoteErr("Could not reach server.");
    }
  }, [signedIn, symbol, scope]);

  useEffect(() => {
    const t = setTimeout(() => void loadAll(), 0);
    return () => clearTimeout(t);
  }, [loadAll]);

  useEffect(() => {
    const t = setTimeout(() => void loadQuote(), 0);
    return () => clearTimeout(t);
  }, [loadQuote]);

  const switchScope = (next: Scope) => {
    setScope(next);
    setFeedback(null);
    if (next === "CRYPTO_LIVE") {
      setSymbol("BTCUSDT");
      setSymbolInput("BTCUSDT");
      setQty("0.01");
    } else {
      setSymbol("NIFTY");
      setSymbolInput("NIFTY");
      setQty("1");
    }
  };

  const selectAsset = (sym: string) => {
    const clean = sym.trim().toUpperCase();
    setSymbol(clean);
    setSymbolInput(clean);
    setFeedback(null);
    setQty(scope === "CRYPTO_LIVE" ? "0.01" : "1");
  };

  const indexLot = scope !== "CRYPTO_LIVE" ? findIndexLotMeta(symbol) : null;
  const effInstType: "EQ" | "FUT" = indexLot ? "FUT" : "EQ";
  const effLotSize = scope === "CRYPTO_LIVE" ? 1 : indexLot ? quote?.lot_size || indexLot.lotSize : 1;
  const effMarginRate = effInstType === "FUT" ? quote?.margin_rate ?? indexLot?.marginRate ?? 0.125 : 1;
  const isLotMode = effLotSize > 1 || effInstType === "FUT";
  const qtyNum = Number(qty) || 0;
  const totalUnits = qtyNum * effLotSize;
  const refPx = quote?.price ?? 0;
  const estNotional = refPx > 0 && qtyNum > 0 ? refPx * totalUnits : 0;
  const estMargin = estNotional * effMarginRate;

  const enrichedPositions = useMemo(() => {
    return positions.map((p) => {
      const sym = String(p.symbol || "").toUpperCase();
      const q = Number(p.qty || 0);
      const avg = Number(p.avg_price || 0);
      const lot = Math.max(1, Number(p.lot_size || 1));
      const inst = String(p.instrument_type || "EQ");
      const mUsed = Number(p.margin_used || (inst === "FUT" ? avg * q * lot * 0.125 : avg * q * lot));
      const curPx = quoteMap[sym] ?? null;
      const unrl = curPx !== null ? (curPx - avg) * q * lot : 0;
      const unrlPct = curPx !== null && avg > 0 ? ((curPx - avg) / avg) * 100 : 0;
      return {
        id: Number(p.id),
        sym,
        inst,
        lot,
        qty: q,
        avg,
        marginUsed: mUsed,
        curPx,
        unrl,
        unrlPct,
        realized: Number(p.realized_pnl || 0),
      };
    });
  }, [positions, quoteMap]);

  const totalMarginUsed = useMemo(
    () => enrichedPositions.reduce((s, p) => s + p.marginUsed, 0),
    [enrichedPositions]
  );
  const totalUnrealized = useMemo(
    () => enrichedPositions.reduce((s, p) => s + p.unrl, 0),
    [enrichedPositions]
  );
  const cashBal = wallet?.balance ?? 0;
  const totalEquity = cashBal + totalMarginUsed + totalUnrealized;
  const activeHolding = enrichedPositions.find((p) => p.sym === symbol.toUpperCase())?.qty ?? 0;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const idemp = `hub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const hasBracket = side === "BUY" && (Boolean(tpPrice) || Boolean(slPrice));
    const ocoGroup = hasBracket ? `oco-${Date.now()}` : null;
    try {
      const body: Record<string, unknown> = {
        market_scope: scope,
        idempotency_key: idemp,
        symbol,
        side,
        order_type: orderType,
        qty: isLotMode ? Math.max(1, Math.floor(Number(qty) || 1)) : Number(qty),
        instrument_type: effInstType,
        lot_size: effLotSize,
      };
      if (orderType === "LIMIT" || orderType === "SL") body.limit_price = Number(limitPrice);
      if (orderType === "SL" || orderType === "SL_M") body.trigger_price = Number(triggerPrice);
      if (ocoGroup) body.oco_group_id = ocoGroup;

      const r = await fetch(`${API_BASE}/terminal/paper/orders`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) {
        setFeedback({ ok: false, msg: d?.detail || "Order rejected." });
        return;
      }

      const notes: string[] = [];
      if (side === "BUY" && d.status === "FILLED" && ocoGroup) {
        if (tpPrice && Number(tpPrice) > 0) {
          const tr = await fetch(`${API_BASE}/terminal/paper/orders`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              market_scope: scope,
              idempotency_key: `${idemp}-tp`,
              symbol,
              side: "SELL",
              order_type: "LIMIT",
              qty: body.qty,
              limit_price: Number(tpPrice),
              oco_group_id: ocoGroup,
              instrument_type: effInstType,
              lot_size: effLotSize,
            }),
          }).catch(() => null);
          notes.push(tr?.ok ? `TP @ ${tpPrice}` : "TP leg failed");
        }
        if (slPrice && Number(slPrice) > 0) {
          const sr = await fetch(`${API_BASE}/terminal/paper/orders`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              market_scope: scope,
              idempotency_key: `${idemp}-sl`,
              symbol,
              side: "SELL",
              order_type: "SL_M",
              qty: body.qty,
              trigger_price: Number(slPrice),
              oco_group_id: ocoGroup,
              instrument_type: effInstType,
              lot_size: effLotSize,
            }),
          }).catch(() => null);
          notes.push(sr?.ok ? `SL @ ${slPrice}` : "SL leg failed");
        }
      }

      setFeedback({
        ok: true,
        msg: `Virtual ${d.side} ${d.status}: ${formatQtyWithLots(Number(d.qty), Number(d.lot_size || effLotSize), String(d.instrument_type || effInstType))} ${d.symbol}${d.filled_price ? ` @ ${d.filled_price}` : ""}${notes.length ? ` · ${notes.join(" · ")}` : ""}`,
      });
      setTpPrice("");
      setSlPrice("");
      await loadAll();
    } catch {
      setFeedback({ ok: false, msg: "Network error placing virtual order." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = async (posId: number, sym: string, q: number, inst: string, lot: number) => {
    setClosingId(posId);
    setFeedback(null);
    try {
      const r = await fetch(`${API_BASE}/terminal/paper/orders`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          market_scope: scope,
          idempotency_key: `close-hub-${posId}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "req"}`,
          symbol: sym,
          side: "SELL",
          order_type: "MARKET",
          qty: q,
          instrument_type: inst,
          lot_size: lot,
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        setFeedback({ ok: false, msg: d?.detail || `Could not close ${sym}.` });
        return;
      }
      setFeedback({ ok: true, msg: `Closed ${formatQtyWithLots(q, lot, inst)} ${sym} @ ${d.filled_price ?? "market"}.` });
      await loadAll();
    } finally {
      setClosingId(null);
    }
  };

  const handleCancelOrder = async (id: number) => {
    const r = await fetch(`${API_BASE}/terminal/paper/orders/${id}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (r.ok) {
      setFeedback({ ok: true, msg: `Cancelled virtual order #${id}.` });
      void loadAll();
    }
  };

  const handleResetWallet = async () => {
    const r = await fetch(`${API_BASE}/terminal/paper/wallet/reset`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ market_scope: scope, confirmed: true }),
    });
    if (r.ok) {
      setConfirmReset(false);
      setFeedback({ ok: true, msg: "Virtual wallet reset. Previous run archived." });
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
      setFeedback({ ok: true, msg: `Saved journal note for trade #${tradeId}.` });
      void loadAll();
    }
  };

  const chartLinkFor = (sym: string) => {
    if (scope === "CRYPTO_LIVE") return `/terminal?symbol=${encodeURIComponent(sym)}&market=CRYPTO`;
    const meta = findIndexLotMeta(sym);
    return `/terminal?symbol=${encodeURIComponent(meta ? meta.symbol : sym)}&market=IN`;
  };

  const equitySvg = useMemo(() => {
    const pts = analytics?.equity_curve || [];
    if (pts.length < 2) return null;
    const vals = pts.map((p) => p.equity);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const w = 640;
    const h = 160;
    const d = pts
      .map((p, idx) => {
        const x = (idx / (pts.length - 1)) * w;
        const y = h - 14 - ((p.equity - min) / span) * (h - 28);
        return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    const up = vals[vals.length - 1] >= vals[0];
    return { d, color: up ? "#34D399" : "#F87171", min, max };
  }, [analytics]);

  return (
    <div className={`min-h-[100dvh] w-full transition-colors ${th.page}`}>
      {/* Terminal-matched Top Bar (zero white bar!) */}
      <header className={`sticky top-0 z-30 border-b px-3 py-2 sm:px-5 ${th.header}`}>
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Go back"
              className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition ${th.btnGhost}`}
            >
              <ArrowLeft className={`h-3.5 w-3.5 ${th.goldText}`} aria-hidden="true" />
              <span>Back</span>
            </button>

            <span className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border sm:flex ${th.goldBadge}`}>
              <Wallet className="h-4 w-4" />
            </span>

            <div className="min-w-0">
              <h1 className={`truncate text-sm font-extrabold sm:text-base ${th.textMain}`}>
                Paper Trading Hub <span className={`text-[11px] font-semibold ${th.goldText}`}>(Virtual Only)</span>
              </h1>
              <p className={`hidden truncate text-[10.5px] sm:block ${th.textMuted}`}>
                Lot-wise NIFTY / BANKNIFTY / FINNIFTY / SENSEX futures · NSE shares · 24×7 Crypto. Zero real orders.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <div className={`inline-flex rounded-xl border p-0.5 text-[10.5px] font-bold sm:text-[11px] ${th.well}`}>
              <button
                type="button"
                onClick={() => switchScope("IN_REPLAY")}
                className={`rounded-lg px-2 py-1.5 transition sm:px-2.5 ${scope === "IN_REPLAY" ? th.goldAction : th.textBody}`}
              >
                Indian (₹10L Replay)
              </button>
              {inLiveAllowed && (
                <button
                  type="button"
                  onClick={() => switchScope("IN_LIVE")}
                  className={`rounded-lg px-2 py-1.5 transition sm:px-2.5 ${scope === "IN_LIVE" ? th.buyActive : th.textBody}`}
                >
                  IN Live (Owner)
                </button>
              )}
              <button
                type="button"
                onClick={() => switchScope("CRYPTO_LIVE")}
                className={`rounded-lg px-2 py-1.5 transition sm:px-2.5 ${scope === "CRYPTO_LIVE" ? th.goldAction : th.textBody}`}
              >
                Crypto Live (USDT)
              </button>
            </div>

            <Link
              href="/terminal"
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${th.btnGhost}`}
            >
              <Terminal className={`h-3.5 w-3.5 ${th.goldText}`} />
              <span>Terminal</span>
            </Link>

            <button
              type="button"
              onClick={toggleUiTheme}
              aria-label={isDark ? "Switch Paper Trading to Day Mode" : "Switch Paper Trading to Night Mode"}
              title={isDark ? "Switch to Day Mode" : "Switch to Night Mode"}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition ${th.btnGhost}`}
            >
              {isDark ? <Sun className="h-3.5 w-3.5 text-[#F5B942]" /> : <Moon className="h-3.5 w-3.5 text-slate-700" />}
              <span className="hidden sm:inline">{isDark ? "Day" : "Night"}</span>
            </button>

            {signedIn && (
              <button
                type="button"
                onClick={() => {
                  void loadAll();
                  void loadQuote();
                }}
                aria-label="Refresh paper trading data"
                className={`inline-flex h-9 items-center gap-1 rounded-xl border px-3 text-xs font-semibold transition ${th.btnGhost}`}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-4 px-3 py-4 sm:px-5 sm:py-5">
        {/* Sign-in gate */}
        {!signedIn && role !== "loading" && (
          <div className={`rounded-2xl border p-8 text-center ${th.card}`}>
            <Wallet className={`mx-auto h-10 w-10 ${th.goldText}`} />
            <h2 className={`mt-3 text-lg font-bold ${th.textMain}`}>Sign in to open your virtual trading account</h2>
            <p className={`mt-1 text-sm ${th.textMuted}`}>
              Start with ₹10,00,000 virtual INR (Indian replay) and $10,000 virtual USDT (Crypto live). Completely isolated per user.
            </p>
            <Link
              href="/login"
              className={`mt-4 inline-flex h-10 items-center rounded-xl px-6 text-sm font-bold ${th.goldAction}`}
            >
              Sign in / Create Account
            </Link>
          </div>
        )}

        {signedIn && (
          <>
            {/* 6 Account KPI Cards */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 tabular-nums">
              <div className={`rounded-xl border p-3 ${th.card}`}>
                <p className={`text-[10px] uppercase tracking-wide ${th.textMuted}`}>Cash Available</p>
                <p className={`mt-1 text-sm font-extrabold sm:text-base ${th.textMain}`}>{fmtMoney(cashBal, curLabel)}</p>
              </div>
              <div className={`rounded-xl border p-3 ${th.card}`}>
                <p className={`text-[10px] uppercase tracking-wide ${th.textMuted}`}>Margin / Invested</p>
                <p className={`mt-1 text-sm font-extrabold sm:text-base ${th.textBody}`}>{fmtMoney(totalMarginUsed, curLabel)}</p>
              </div>
              <div className={`rounded-xl border p-3 ${th.card}`}>
                <p className={`text-[10px] uppercase tracking-wide ${th.textMuted}`}>Total Equity</p>
                <p className={`mt-1 text-sm font-extrabold sm:text-base ${th.goldText}`}>{fmtMoney(totalEquity, curLabel)}</p>
              </div>
              <div className={`rounded-xl border p-3 ${th.card}`}>
                <p className={`text-[10px] uppercase tracking-wide ${th.textMuted}`}>Unrealized P&amp;L</p>
                <p className={`mt-1 text-sm font-extrabold sm:text-base ${totalUnrealized >= 0 ? th.greenText : th.redText}`}>
                  {fmtMoney(totalUnrealized, curLabel, true)}
                </p>
              </div>
              <div className={`rounded-xl border p-3 ${th.card}`}>
                <p className={`text-[10px] uppercase tracking-wide ${th.textMuted}`}>Realized P&amp;L</p>
                <p className={`mt-1 text-sm font-extrabold sm:text-base ${(analytics?.realized_pnl ?? 0) >= 0 ? th.greenText : th.redText}`}>
                  {fmtMoney(analytics?.realized_pnl ?? 0, curLabel, true)}
                </p>
              </div>
              <div className={`rounded-xl border p-3 ${th.card}`}>
                <p className={`text-[10px] uppercase tracking-wide ${th.textMuted}`}>Win Rate / Max DD</p>
                <p className={`mt-1 text-sm font-extrabold sm:text-base ${th.textMain}`}>
                  {analytics?.win_rate_pct ?? 0}% <span className={`text-xs ${th.redText}`}>({analytics?.max_drawdown_pct ?? 0}%)</span>
                </p>
              </div>
            </div>

            {/* Official NSE/BSE Lot Size Strip */}
            {scope !== "CRYPTO_LIVE" && (
              <div className={`flex flex-wrap items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] ${th.card}`}>
                <span className={`mr-1 font-bold ${th.goldText}`}>Index Lot Sizes (Jan 2026 cycle):</span>
                {INDEX_LOT_LIST.map((idx) => (
                  <button
                    key={idx.canonical}
                    type="button"
                    onClick={() => selectAsset(idx.canonical)}
                    className={`rounded-lg border px-2 py-1 font-semibold transition ${
                      symbol.toUpperCase() === idx.canonical ? th.goldPillActive : th.goldPillIdle
                    }`}
                  >
                    {idx.canonical}: <span className="font-extrabold">{idx.lotSize}</span>
                  </button>
                ))}
                <span className={`mx-1 ${th.textMuted}`}>|</span>
                {IN_STOCK_PICKS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => selectAsset(s)}
                    className={`rounded-lg border px-2 py-1 text-[10.5px] transition ${
                      symbol.toUpperCase() === s ? th.stockActive : th.stockIdle
                    }`}
                  >
                    {s.replace(".NS", "")}
                  </button>
                ))}
              </div>
            )}

            {scope === "CRYPTO_LIVE" && (
              <div className={`flex flex-wrap items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] ${th.card}`}>
                <span className={`mr-1 font-bold ${th.greenText}`}>Crypto Live Pairs (Binance → Bybit → OKX):</span>
                {CRYPTO_PICKS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => selectAsset(c)}
                    className={`rounded-lg border px-2.5 py-1 font-semibold transition ${
                      symbol.toUpperCase() === c ? th.goldPillActive : th.goldPillIdle
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}

            {feedback && (
              <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${feedback.ok ? th.okBox : th.errBox}`}>
                {feedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                <span>{feedback.msg}</span>
              </div>
            )}

            {/* Main 2-column Workspace */}
            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left: Portfolio, Orders, Trades, Analytics, Journal */}
              <section className={`rounded-2xl border p-3 sm:p-4 lg:col-span-8 ${th.card}`}>
                <div className={`flex flex-wrap items-center justify-between gap-2 border-b pb-2.5 ${th.borderSoft}`}>
                  <div className="flex flex-wrap gap-1" role="tablist">
                    {(
                      [
                        { id: "positions", label: `Portfolio (${enrichedPositions.length})`, icon: Activity },
                        { id: "orders", label: `Orders (${orders.length})`, icon: ListOrdered },
                        { id: "trades", label: `Trades (${trades.length})`, icon: ArrowUpRight },
                        { id: "analytics", label: "Equity Curve", icon: BarChart3 },
                        { id: "journal", label: "Journal", icon: BookOpen },
                      ] as const
                    ).map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={tab === id}
                        onClick={() => setTab(id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                          tab === id ? th.goldAction : th.btnTabIdle
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>

                  {confirmReset ? (
                    <div className="flex items-center gap-1.5 text-xs">
                      <button type="button" onClick={() => void handleResetWallet()} className={`rounded-lg px-2.5 py-1 font-bold ${th.sellActive}`}>
                        Confirm Reset
                      </button>
                      <button type="button" onClick={() => setConfirmReset(false)} className={`rounded-lg border px-2.5 py-1 ${th.btnGhost}`}>
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${th.btnGhost}`}
                    >
                      <RotateCcw className="h-3 w-3" /> Reset Wallet
                    </button>
                  )}
                </div>

                {/* Positions Table */}
                {tab === "positions" && (
                  <div className="mt-3 overflow-x-auto">
                    {enrichedPositions.length === 0 ? (
                      <p className={`py-10 text-center text-xs ${th.textMuted}`}>
                        No open virtual positions yet. Use the order ticket on the right to place your first virtual trade!
                      </p>
                    ) : (
                      <table className="w-full min-w-[640px] text-left text-xs tabular-nums">
                        <thead>
                          <tr className={`border-b text-[11px] ${th.borderSoft} ${th.textMuted}`}>
                            <th className="py-2 pr-3">Instrument</th>
                            <th className="py-2 pr-3">Size (Lots / Qty)</th>
                            <th className="py-2 pr-3">Avg Entry</th>
                            <th className="py-2 pr-3">LTP</th>
                            <th className="py-2 pr-3">Unrealized P&amp;L</th>
                            <th className="py-2 pr-3">Realized</th>
                            <th className="py-2 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {enrichedPositions.map((p) => {
                            const up = p.unrl >= 0;
                            return (
                              <tr key={p.id} className={`border-b ${th.borderRow} ${th.rowHover}`}>
                                <td className="py-2.5 pr-3">
                                  <span className={`font-bold ${th.textMain}`}>{p.sym}</span>
                                  <span className={`ml-1.5 rounded border px-1.5 py-0.5 text-[9.5px] font-bold ${th.goldBadge}`}>
                                    {p.inst}
                                  </span>
                                </td>
                                <td className={`py-2.5 pr-3 ${th.textBody}`}>
                                  {formatQtyWithLots(p.qty, p.lot, p.inst)}
                                </td>
                                <td className="py-2.5 pr-3">{p.avg.toFixed(2)}</td>
                                <td className="py-2.5 pr-3">{p.curPx !== null ? p.curPx.toFixed(2) : "—"}</td>
                                <td className={`py-2.5 pr-3 font-bold ${up ? th.greenText : th.redText}`}>
                                  {p.curPx !== null ? `${fmtMoney(p.unrl, curLabel, true)} (${p.unrlPct >= 0 ? "+" : ""}${p.unrlPct.toFixed(2)}%)` : "—"}
                                </td>
                                <td className={`py-2.5 pr-3 font-semibold ${p.realized >= 0 ? th.greenText : th.redText}`}>
                                  {fmtMoney(p.realized, curLabel, true)}
                                </td>
                                <td className="py-2.5 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    <Link
                                      href={chartLinkFor(p.sym)}
                                      className={`rounded border px-2 py-1 text-[10px] font-semibold ${th.btnGhost}`}
                                    >
                                      Chart
                                    </Link>
                                    <button
                                      type="button"
                                      disabled={closingId === p.id}
                                      onClick={() => void handleClose(p.id, p.sym, p.qty, p.inst, p.lot)}
                                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-bold transition disabled:opacity-45 ${th.closeBtn}`}
                                    >
                                      <XCircle className="h-3 w-3" />
                                      {closingId === p.id ? "..." : "Close"}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {/* Orders Book */}
                {tab === "orders" && (
                  <div className="mt-3 overflow-x-auto">
                    {orders.length === 0 ? (
                      <p className={`py-10 text-center text-xs ${th.textMuted}`}>No virtual orders placed yet.</p>
                    ) : (
                      <table className="w-full min-w-[640px] text-left text-xs tabular-nums">
                        <thead>
                          <tr className={`border-b text-[11px] ${th.borderSoft} ${th.textMuted}`}>
                            <th className="py-2 pr-2">Symbol</th>
                            <th className="py-2 pr-2">Side</th>
                            <th className="py-2 pr-2">Type</th>
                            <th className="py-2 pr-2">Size</th>
                            <th className="py-2 pr-2">Price / Trig</th>
                            <th className="py-2 pr-2">Status</th>
                            <th className="py-2">Action / Note</th>
                          </tr>
                        </thead>
                        <tbody>
                          {orders.map((o) => (
                            <tr key={String(o.id)} className={`border-b ${th.borderRow}`}>
                              <td className={`py-2 pr-2 font-bold ${th.textMain}`}>{String(o.symbol)}</td>
                              <td className={`py-2 pr-2 font-bold ${o.side === "BUY" ? th.greenText : th.redText}`}>{String(o.side)}</td>
                              <td className="py-2 pr-2">{String(o.order_type)}</td>
                              <td className="py-2 pr-2">{formatQtyWithLots(Number(o.qty), Number(o.lot_size || 1), String(o.instrument_type || "EQ"))}</td>
                              <td className="py-2 pr-2">{String(o.filled_price ?? o.limit_price ?? o.trigger_price ?? "—")}</td>
                              <td className="py-2 pr-2">{String(o.status)}</td>
                              <td className={`py-2 text-[11px] ${th.textMuted}`}>
                                {o.status === "PENDING" ? (
                                  <button type="button" onClick={() => void handleCancelOrder(Number(o.id))} className={`inline-flex items-center gap-0.5 hover:underline ${th.redText}`}>
                                    <Trash2 className="h-3 w-3" /> Cancel
                                  </button>
                                ) : (
                                  String(o.reject_reason || o.data_state || "")
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {/* Trade History Ledger */}
                {tab === "trades" && (
                  <div className="mt-3 overflow-x-auto">
                    {trades.length === 0 ? (
                      <p className={`py-10 text-center text-xs ${th.textMuted}`}>No executed Buy/Sell trades yet.</p>
                    ) : (
                      <table className="w-full min-w-[680px] text-left text-xs tabular-nums">
                        <thead>
                          <tr className={`border-b text-[11px] ${th.borderSoft} ${th.textMuted}`}>
                            <th className="py-2 pr-2">Time (IST)</th>
                            <th className="py-2 pr-2">Symbol</th>
                            <th className="py-2 pr-2">Side</th>
                            <th className="py-2 pr-2">Qty / Lots</th>
                            <th className="py-2 pr-2">Fill</th>
                            <th className="py-2 pr-2">Charges</th>
                            <th className="py-2 pr-2">Realized P&amp;L</th>
                            <th className="py-2">Feed</th>
                          </tr>
                        </thead>
                        <tbody>
                          {trades.map((t) => (
                            <tr key={String(t.id)} className={`border-b ${th.borderRow}`}>
                              <td className={`py-2 pr-2 text-[10.5px] ${th.textMuted}`}>
                                {new Date(String(t.executed_at)).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                              </td>
                              <td className={`py-2 pr-2 font-bold ${th.textMain}`}>{String(t.symbol)}</td>
                              <td className={`py-2 pr-2 font-bold ${t.side === "BUY" ? th.greenText : th.redText}`}>{String(t.side)}</td>
                              <td className="py-2 pr-2">{String(t.qty)}</td>
                              <td className="py-2 pr-2">{Number(t.price).toFixed(2)}</td>
                              <td className={`py-2 pr-2 ${th.textMuted}`}>{Number(t.charges_total).toFixed(2)}</td>
                              <td className={`py-2 pr-2 font-bold ${Number(t.realized_pnl) >= 0 ? th.greenText : th.redText}`}>
                                {fmtMoney(Number(t.realized_pnl), curLabel, true)}
                              </td>
                              <td className={`py-2 text-[10px] ${th.textMuted}`}>{String(t.data_source)} · {String(t.data_state)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {/* Analytics & Equity Curve */}
                {tab === "analytics" && (
                  <div className="mt-3 space-y-4">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 tabular-nums">
                      <div className={`rounded-xl border p-3 ${th.subWell}`}>
                        <p className={`text-[10px] ${th.textMuted}`}>Total Trades</p>
                        <p className={`text-lg font-extrabold ${th.textMain}`}>{analytics?.trades_count ?? 0}</p>
                      </div>
                      <div className={`rounded-xl border p-3 ${th.subWell}`}>
                        <p className={`text-[10px] ${th.textMuted}`}>Closed Trades</p>
                        <p className={`text-lg font-extrabold ${th.textMain}`}>{analytics?.closed_trades_count ?? 0}</p>
                      </div>
                      <div className={`rounded-xl border p-3 ${th.subWell}`}>
                        <p className={`text-[10px] ${th.textMuted}`}>Profit Factor</p>
                        <p className={`text-lg font-extrabold ${th.goldText}`}>{analytics?.profit_factor ?? 0}</p>
                      </div>
                      <div className={`rounded-xl border p-3 ${th.subWell}`}>
                        <p className={`text-[10px] ${th.textMuted}`}>Max Drawdown</p>
                        <p className={`text-lg font-extrabold ${th.redText}`}>{analytics?.max_drawdown_pct ?? 0}%</p>
                      </div>
                    </div>

                    <div className={`rounded-xl border p-4 ${th.subWell}`}>
                      <p className={`mb-2 text-xs font-bold ${th.textBody}`}>Equity Curve (Realized Virtual Account)</p>
                      {equitySvg ? (
                        <svg viewBox="0 0 640 160" className="h-40 w-full">
                          <path d={equitySvg.d} fill="none" stroke={equitySvg.color} strokeWidth="2.5" strokeLinejoin="round" />
                        </svg>
                      ) : (
                        <p className={`py-10 text-center text-xs ${th.textMuted}`}>
                          Execute at least 2 virtual trades to plot your equity curve.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Journal */}
                {tab === "journal" && (
                  <div className="mt-3 space-y-2">
                    {trades.length === 0 ? (
                      <p className={`py-10 text-center text-xs ${th.textMuted}`}>Execute a virtual trade to log journal notes.</p>
                    ) : (
                      trades.slice(0, 15).map((t) => {
                        const id = Number(t.id);
                        return (
                          <div key={id} className={`flex flex-wrap items-center gap-2 rounded-xl border p-2.5 text-xs ${th.subWell}`}>
                            <span className={`font-bold ${th.textMain}`}>#{id} {String(t.side)} {String(t.symbol)}</span>
                            <input
                              type="text"
                              value={noteDrafts[id] ?? String(t.journal_note || "")}
                              onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [id]: e.target.value }))}
                              placeholder="Entry reason, mistake, or lesson learned..."
                              className={`min-w-[180px] flex-1 rounded-lg border px-2.5 py-1.5 ${th.input}`}
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveNote(id)}
                              className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${th.goldAction}`}
                            >
                              Save Note
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </section>

              {/* Right: Smart Lot-Aware Order Ticket */}
              <aside className={`rounded-2xl border p-4 lg:col-span-4 ${th.card}`}>
                <h2 className={`text-sm font-extrabold ${th.goldText}`}>Virtual Order Ticket</h2>
                <p className={`text-[10.5px] ${th.textMuted}`}>Simulated execution with realistic slippage, brokerage &amp; taxes.</p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    selectAsset(symbolInput);
                  }}
                  className="mt-3 flex gap-1.5"
                >
                  <input
                    type="text"
                    value={symbolInput}
                    onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
                    placeholder={scope === "CRYPTO_LIVE" ? "BTCUSDT, ETHUSDT..." : "NIFTY, BANKNIFTY, RELIANCE.NS..."}
                    className={`min-w-0 flex-1 rounded-lg border px-2.5 py-2 text-xs font-bold ${th.input}`}
                  />
                  <button type="submit" className={`rounded-lg border px-3 text-xs font-semibold transition ${th.btnGhost} ${th.goldText}`}>
                    Load
                  </button>
                </form>

                {/* Live/Replay Quote */}
                <div className={`mt-3 rounded-xl border p-3 ${th.well}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-bold ${th.textMain}`}>{symbol}</span>
                    {quote && (
                      <span className={`rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${quote.data_state === "LIVE" ? th.liveBadge : th.blueBadge}`}>
                        {quote.data_state}
                      </span>
                    )}
                  </div>
                  {quote ? (
                    <>
                      <p className={`mt-1 tabular-nums text-xl font-extrabold ${th.textMain}`}>
                        {fmtMoney(quote.price, quote.currency)}
                      </p>
                      <p className={`text-[10px] ${th.textMuted}`}>
                        {quote.source} · {new Date(quote.as_of).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                      </p>
                    </>
                  ) : (
                    <p className={`mt-1 text-xs ${th.redText}`}>{quoteErr || "Loading verified price..."}</p>
                  )}
                </div>

                {isLotMode && (
                  <p className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[10.5px] ${th.goldBadge}`}>
                    Official Lot-Wise Contract: <strong>1 lot = {effLotSize} qty</strong> · Margin est. {(effMarginRate * 100).toFixed(1)}%
                  </p>
                )}

                <div className="mt-3 grid grid-cols-2 gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setSide("BUY")}
                    className={`h-9 rounded-lg font-bold transition ${side === "BUY" ? th.buyActive : th.sideIdle}`}
                  >
                    Virtual Buy
                  </button>
                  <button
                    type="button"
                    onClick={() => setSide("SELL")}
                    className={`h-9 rounded-lg font-bold transition ${side === "SELL" ? th.sellActive : th.sideIdle}`}
                  >
                    Virtual Sell ({activeHolding})
                  </button>
                </div>

                <form onSubmit={(e) => void handlePlaceOrder(e)} className="mt-3 space-y-2.5 text-xs">
                  <select
                    value={orderType}
                    onChange={(e) => setOrderType(e.target.value as "MARKET" | "LIMIT" | "SL" | "SL_M")}
                    className={`w-full rounded-lg border px-2.5 py-2 ${th.input}`}
                  >
                    <option value="MARKET">Market</option>
                    <option value="LIMIT">Limit</option>
                    <option value="SL">Stop Loss (SL)</option>
                    <option value="SL_M">Stop Loss Market (SL-M)</option>
                  </select>

                  <div>
                    <div className={`flex items-center justify-between text-[10px] ${th.textMuted}`}>
                      <span>{isLotMode ? `Lots (= ${totalUnits} total qty)` : "Quantity"}</span>
                      <span className={`tabular-nums ${th.textBody}`}>
                        {effMarginRate < 1 ? "Margin: " : "Est: "}
                        {estMargin > 0 ? fmtMoney(estMargin, curLabel) : "—"}
                      </span>
                    </div>
                    <input
                      required
                      type="number"
                      step={isLotMode ? "1" : "any"}
                      min={isLotMode ? "1" : "0.0001"}
                      value={qty}
                      onChange={(e) => setQty(e.target.value)}
                      className={`mt-1 w-full rounded-lg border px-2.5 py-2 tabular-nums ${th.input}`}
                    />
                    {isLotMode && estNotional > 0 && (
                      <p className={`mt-0.5 text-[10px] tabular-nums ${th.textMuted}`}>
                        Contract notional: {fmtMoney(estNotional, "INR")} ({qtyNum} × {effLotSize} qty)
                      </p>
                    )}
                    {side === "BUY" && isLotMode && (
                      <div className="mt-1.5 grid grid-cols-4 gap-1">
                        {[1, 2, 5, 10].map((l) => (
                          <button key={l} type="button" onClick={() => setQty(String(l))} className={`rounded border py-1 text-[10px] font-semibold transition ${th.goldPillIdle}`}>
                            {l}L
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {(orderType === "LIMIT" || orderType === "SL") && (
                    <input
                      required
                      type="number"
                      step="any"
                      value={limitPrice}
                      onChange={(e) => setLimitPrice(e.target.value)}
                      placeholder="Limit price"
                      className={`w-full rounded-lg border px-2.5 py-2 tabular-nums ${th.input}`}
                    />
                  )}
                  {(orderType === "SL" || orderType === "SL_M") && (
                    <input
                      required
                      type="number"
                      step="any"
                      value={triggerPrice}
                      onChange={(e) => setTriggerPrice(e.target.value)}
                      placeholder="Trigger price"
                      className={`w-full rounded-lg border px-2.5 py-2 tabular-nums ${th.input}`}
                    />
                  )}

                  {side === "BUY" && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        step="any"
                        value={tpPrice}
                        onChange={(e) => setTpPrice(e.target.value)}
                        placeholder="TP target (opt)"
                        className={`rounded-lg border px-2 py-1.5 tabular-nums ${isDark ? "border-[#34D399]/30 bg-[#131C2E] text-white" : "border-emerald-300 bg-white text-slate-900"}`}
                      />
                      <input
                        type="number"
                        step="any"
                        value={slPrice}
                        onChange={(e) => setSlPrice(e.target.value)}
                        placeholder="SL stop (opt)"
                        className={`rounded-lg border px-2 py-1.5 tabular-nums ${isDark ? "border-[#F87171]/30 bg-[#131C2E] text-white" : "border-rose-300 bg-white text-slate-900"}`}
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !quote || (side === "SELL" && activeHolding <= 0)}
                    className={`h-10 w-full rounded-xl font-extrabold transition disabled:opacity-45 ${
                      side === "BUY" ? th.buyActive : th.sellActive
                    }`}
                  >
                    {submitting
                      ? "Executing..."
                      : `Place Virtual ${side}${isLotMode ? ` (${qtyNum} ${qtyNum === 1 ? "Lot" : "Lots"})` : ""}`}
                  </button>
                </form>

                <p className={`mt-3 text-[10px] leading-relaxed ${th.textSubtle}`}>
                  Educational simulation only. Never places real orders or collects broker credentials.
                </p>
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
