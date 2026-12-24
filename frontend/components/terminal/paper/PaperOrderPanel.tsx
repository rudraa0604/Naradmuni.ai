"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, ExternalLink, RefreshCw, X } from "lucide-react";
import { findIndexLotMeta } from "./lotSizes";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

export type PaperMarketScope = "CRYPTO_LIVE" | "IN_REPLAY" | "IN_LIVE";

interface PaperQuoteDTO {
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

interface PaperOrderPanelProps {
  open: boolean;
  initialSide: "BUY" | "SELL";
  symbol: string;
  market: "IN" | "GLOBAL" | "CRYPTO";
  inLiveAllowed: boolean;
  signedIn: boolean;
  walletBalance: number | null;
  walletCurrency: string;
  holdingQty: number;
  onOrderPlaced: () => void;
  onScopeChange: (scope: PaperMarketScope) => void;
  marketScope: PaperMarketScope;
  onClose: () => void;
}

export function PaperOrderPanel({
  open,
  initialSide,
  symbol,
  market,
  inLiveAllowed,
  signedIn,
  walletBalance,
  walletCurrency,
  holdingQty,
  onOrderPlaced,
  onScopeChange,
  marketScope,
  onClose,
}: PaperOrderPanelProps) {
  const [side, setSide] = useState<"BUY" | "SELL">(initialSide);
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT" | "SL" | "SL_M">("MARKET");
  const [qty, setQty] = useState(market === "CRYPTO" ? "0.01" : "1");
  const [limitPrice, setLimitPrice] = useState("");
  const [triggerPrice, setTriggerPrice] = useState("");
  const [targetPrice, setTargetPrice] = useState("");
  const [stopLossPrice, setStopLossPrice] = useState("");
  const [instrumentType, setInstrumentType] = useState<"EQ" | "OPT">("EQ");
  const [optionType, setOptionType] = useState<"CE" | "PE">("CE");
  const [strike, setStrike] = useState("");
  const [lotSize, setLotSize] = useState("50");
  const [quote, setQuote] = useState<PaperQuoteDTO | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setSide(initialSide), 0);
    return () => clearTimeout(t);
  }, [initialSide]);

  // Reset sensible default qty whenever market scope changes so Crypto never defaults to 1 BTC ($45k+)
  useEffect(() => {
    const t = setTimeout(() => {
      setQty(marketScope === "CRYPTO_LIVE" ? "0.01" : "1");
      setFeedback(null);
    }, 0);
    return () => clearTimeout(t);
  }, [marketScope, symbol]);

  const loadQuote = useCallback(async () => {
    if (!open || !signedIn) return;
    if (market === "GLOBAL") {
      setQuote(null);
      setQuoteErr("Paper trading supports Crypto LIVE and Indian stocks (IN 30d+ Replay / Owner IN LIVE).");
      return;
    }
    setQuoteErr(null);
    try {
      const r = await fetch(
        `${API_BASE}/terminal/paper/quote?symbol=${encodeURIComponent(symbol)}&market_scope=${marketScope}`,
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
      setQuoteErr("Could not reach paper quote endpoint.");
    }
  }, [open, signedIn, symbol, marketScope, market]);

  useEffect(() => {
    const t = setTimeout(() => void loadQuote(), 0);
    return () => clearTimeout(t);
  }, [loadQuote]);

  if (!open) return null;

  const indexLot = marketScope !== "CRYPTO_LIVE" ? findIndexLotMeta(symbol) : null;
  const isOptAllowed = Boolean(indexLot);
  const effInstrumentType: "EQ" | "FUT" | "OPT" =
    isOptAllowed && instrumentType === "OPT"
      ? "OPT"
      : indexLot
      ? "FUT"
      : "EQ";
  const effLotSize =
    marketScope === "CRYPTO_LIVE"
      ? 1
      : effInstrumentType === "OPT"
      ? Math.max(1, Number(lotSize) || indexLot?.lotSize || quote?.lot_size || 1)
      : indexLot
      ? quote?.lot_size || indexLot.lotSize
      : 1;
  const isLotMode = effLotSize > 1 || effInstrumentType === "FUT" || effInstrumentType === "OPT";
  const effMarginRate =
    effInstrumentType === "FUT"
      ? quote?.margin_rate ?? indexLot?.marginRate ?? 0.125
      : 1;

  const refPrice = quote?.price ?? 0;
  const qtyNum = Number(qty) || 0;
  const totalUnits = qtyNum * effLotSize;
  const estNotional = refPrice > 0 && qtyNum > 0 ? refPrice * totalUnits : null;
  const estMarginRequired = estNotional !== null ? estNotional * effMarginRate : null;

  const applyBuySizePct = (pct: number) => {
    if (!walletBalance || refPrice <= 0) return;
    // Leave 1% cushion for virtual brokerage/STT/slippage
    const budget = walletBalance * pct * 0.99;
    const perUnitCost = refPrice * effLotSize * effMarginRate;
    const raw = budget / perUnitCost;
    const val = marketScope === "CRYPTO_LIVE" ? Number(raw.toFixed(4)) : Math.floor(raw);
    if (val > 0) setQty(String(val));
  };

  const applySellSizePct = (pct: number) => {
    if (holdingQty <= 0) return;
    const raw = holdingQty * pct;
    const val = marketScope === "CRYPTO_LIVE" ? Number(raw.toFixed(4)) : Math.max(1, Math.floor(raw));
    if (val > 0) setQty(String(Math.min(holdingQty, val)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const idemp = `pt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const hasBracket = side === "BUY" && (Boolean(targetPrice) || Boolean(stopLossPrice));
    const ocoGroup = hasBracket ? `oco-${Date.now()}` : null;
    try {
      const body: Record<string, unknown> = {
        market_scope: marketScope,
        idempotency_key: idemp,
        symbol,
        side,
        order_type: orderType,
        qty: isLotMode ? Math.max(1, Math.floor(Number(qty) || 1)) : Number(qty),
        instrument_type: effInstrumentType,
        lot_size: effLotSize,
      };
      if (orderType === "LIMIT" || orderType === "SL") {
        if (limitPrice) body.limit_price = Number(limitPrice);
      }
      if (orderType === "SL" || orderType === "SL_M") {
        if (triggerPrice) body.trigger_price = Number(triggerPrice);
      }
      if (ocoGroup) body.oco_group_id = ocoGroup;
      if (body.instrument_type === "OPT") {
        body.option_type = optionType;
        if (strike) body.strike = Number(strike);
        body.lot_size = Math.max(1, Number(lotSize) || 1);
      }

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

      // Optional TradingView-style OCO Bracket Legs (Take Profit + Stop Loss)
      const bracketNotes: string[] = [];
      const bracketWarnings: string[] = [];
      if (side === "BUY" && d.status === "FILLED" && ocoGroup) {
        if (targetPrice && Number(targetPrice) > 0) {
          const tr = await fetch(`${API_BASE}/terminal/paper/orders`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              market_scope: marketScope,
              idempotency_key: `${idemp}-tp`,
              symbol,
              side: "SELL",
              order_type: "LIMIT",
              qty: Number(qty),
              limit_price: Number(targetPrice),
              oco_group_id: ocoGroup,
              instrument_type: body.instrument_type,
            }),
          }).catch(() => null);
          if (tr && tr.ok) bracketNotes.push(`TP @ ${targetPrice}`);
          else bracketWarnings.push("TP leg failed");
        }
        if (stopLossPrice && Number(stopLossPrice) > 0) {
          const sr = await fetch(`${API_BASE}/terminal/paper/orders`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              market_scope: marketScope,
              idempotency_key: `${idemp}-sl`,
              symbol,
              side: "SELL",
              order_type: "SL_M",
              qty: Number(qty),
              trigger_price: Number(stopLossPrice),
              oco_group_id: ocoGroup,
              instrument_type: body.instrument_type,
            }),
          }).catch(() => null);
          if (sr && sr.ok) bracketNotes.push(`SL @ ${stopLossPrice}`);
          else bracketWarnings.push("SL leg failed");
        }
      }

      const extra = [
        bracketNotes.length ? `Bracket: ${bracketNotes.join(" · ")}` : "",
        bracketWarnings.length ? `(${bracketWarnings.join(", ")})` : "",
      ]
        .filter(Boolean)
        .join(" ");

      setFeedback({
        ok: true,
        msg: `Virtual ${d.side} ${d.status}: ${d.qty} ${d.symbol}${d.filled_price ? ` @ ${d.filled_price}` : ""}${extra ? ` · ${extra}` : ""}`,
      });
      setTargetPrice("");
      setStopLossPrice("");
      onOrderPlaced();
    } catch {
      setFeedback({ ok: false, msg: "Network error while submitting virtual order." });
    } finally {
      setSubmitting(false);
    }
  };

  const stateBadge =
    quote?.data_state === "LIVE"
      ? "bg-[#34D399]/15 text-[#34D399] border-[#34D399]/40"
      : quote?.data_state === "REPLAY"
      ? "bg-[#60A5FA]/15 text-[#60A5FA] border-[#60A5FA]/40"
      : "bg-[#F5B942]/15 text-[#F5B942] border-[#F5B942]/40";

  const showReplaySwitch =
    market === "IN" && marketScope === "IN_LIVE" && Boolean(quoteErr?.toLowerCase().includes("no indian broker"));

  return (
    <>
      <button
        type="button"
        aria-label="Close paper order backdrop"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[1px] lg:hidden"
      />
      <aside
        aria-label="Paper Trading Order Panel"
        className="fixed inset-y-0 right-0 z-40 flex w-[92vw] max-w-[330px] shrink-0 flex-col border-l border-slate-700 bg-[#0F172A] text-slate-100 shadow-2xl lg:static lg:z-auto lg:w-[320px] lg:max-w-none lg:shadow-none"
      >
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-800 px-3">
          <div>
            <h2 className="text-xs font-bold text-[#F5B942]">Paper Order (Virtual Only)</h2>
            <Link
              href="/paper"
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#60A5FA] hover:underline"
            >
              Open Full Paper Panel <ExternalLink className="h-2.5 w-2.5" />
            </Link>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close paper order panel"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
          {!signedIn ? (
            <div className="rounded-xl border border-slate-700 bg-[#131C2E] p-4 text-center">
              <p className="text-xs text-slate-300">Sign in to use your isolated virtual paper wallet.</p>
              <Link href="/login" className="mt-3 inline-flex h-9 items-center rounded-lg bg-[#F5B942] px-4 text-xs font-bold text-[#0B1220]">
                Sign in
              </Link>
            </div>
          ) : (
            <>
              {/* Wallet & current symbol holding bar */}
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-[#131C2E] p-2 text-[10px] tabular-nums">
                <div>
                  <span className="text-slate-400">Available</span>
                  <p className="font-bold text-[#F5B942]">
                    {walletBalance !== null
                      ? `${walletCurrency === "INR" ? "₹" : ""}${walletBalance.toLocaleString(walletCurrency === "INR" ? "en-IN" : "en-US", { maximumFractionDigits: 2 })}${walletCurrency !== "INR" ? ` ${walletCurrency}` : ""}`
                      : "—"}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-slate-400">Holding ({symbol})</span>
                  <p className={`font-bold ${holdingQty > 0 ? "text-[#34D399]" : "text-slate-300"}`}>
                    {holdingQty > 0 ? holdingQty : "0"}
                  </p>
                </div>
              </div>

              {/* Market mode selector — prevents selecting incompatible market modes for current symbol */}
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-700 bg-[#131C2E] p-0.5 text-[10px] font-bold">
                {(
                  [
                    { id: "CRYPTO_LIVE", label: "Crypto LIVE", disabled: market !== "CRYPTO" },
                    { id: "IN_REPLAY", label: "IN 30d+ Replay", disabled: market !== "IN" },
                    { id: "IN_LIVE", label: inLiveAllowed ? "IN LIVE" : "IN LIVE (Owner)", disabled: market !== "IN" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={m.disabled}
                    onClick={() => onScopeChange(m.id)}
                    title={m.disabled ? "Switch chart symbol to change market mode" : m.label}
                    className={`rounded-md px-1.5 py-1.5 transition disabled:cursor-not-allowed disabled:opacity-35 ${
                      marketScope === m.id ? "bg-[#F5B942] text-[#0B1220]" : "text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Quote card with mandatory LIVE / DELAYED / REPLAY + timestamp */}
              <div className="rounded-xl border border-slate-700/80 bg-[#131C2E] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">{symbol}</span>
                  <button type="button" onClick={() => void loadQuote()} aria-label="Refresh paper quote" className="text-slate-400 hover:text-white">
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
                {quote ? (
                  <div className="mt-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="tabular-nums text-base font-bold text-white">
                        {quote.price} <span className="text-[10px] font-normal text-slate-400">{quote.currency}</span>
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${stateBadge}`}>
                        {quote.data_state}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 tabular-nums">
                      {quote.source} · {new Date(quote.as_of).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                    </p>
                  </div>
                ) : (
                  <div className="mt-1 space-y-1.5">
                    <p className="text-[11px] text-[#F87171]">
                      {quoteErr || "Fetching verified price..."}
                    </p>
                    {showReplaySwitch && (
                      <button
                        type="button"
                        onClick={() => onScopeChange("IN_REPLAY")}
                        className="rounded-md bg-[#F5B942] px-2.5 py-1 text-[10px] font-bold text-[#0B1220]"
                      >
                        Switch to IN 30d+ Replay
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* BUY / SELL toggle */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSide("BUY")}
                  className={`h-9 rounded-lg font-bold transition ${
                    side === "BUY" ? "bg-[#34D399] text-[#0B1220]" : "border border-slate-700 bg-[#131C2E] text-slate-300"
                  }`}
                >
                  Virtual Buy
                </button>
                <button
                  type="button"
                  onClick={() => setSide("SELL")}
                  className={`h-9 rounded-lg font-bold transition ${
                    side === "SELL" ? "bg-[#F87171] text-[#0B1220]" : "border border-slate-700 bg-[#131C2E] text-slate-300"
                  }`}
                >
                  Virtual Sell (Exit)
                </button>
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5">
                {isOptAllowed && (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button type="button" onClick={() => setInstrumentType("EQ")} className={`h-7 rounded border text-[10px] font-semibold ${instrumentType === "EQ" ? "border-[#F5B942] bg-[#F5B942]/15 text-[#F5B942]" : "border-slate-700 text-slate-400"}`}>
                        Index Fut (1 lot = {indexLot?.lotSize})
                      </button>
                      <button type="button" onClick={() => setInstrumentType("OPT")} className={`h-7 rounded border text-[10px] font-semibold ${instrumentType === "OPT" ? "border-[#F5B942] bg-[#F5B942]/15 text-[#F5B942]" : "border-slate-700 text-slate-400"}`}>
                        Option (CE/PE)
                      </button>
                    </div>
                    <p className="rounded bg-[#F5B942]/10 px-2 py-1 text-[10px] text-[#F5B942]">
                      Lot-wise contract: 1 lot = <strong>{effLotSize} qty</strong> ({indexLot?.exchange} Jan 2026 cycle)
                      {effMarginRate < 1 ? ` · Margin est. ${(effMarginRate * 100).toFixed(1)}%` : ""}
                    </p>
                  </div>
                )}

                {isOptAllowed && instrumentType === "OPT" && (
                  <div className="grid grid-cols-3 gap-1.5">
                    <select value={optionType} onChange={(e) => setOptionType(e.target.value as "CE" | "PE")} className="rounded-lg border border-slate-700 bg-[#131C2E] px-2 py-1.5 text-white">
                      <option value="CE">CE</option>
                      <option value="PE">PE</option>
                    </select>
                    <input type="number" step="any" value={strike} onChange={(e) => setStrike(e.target.value)} placeholder="Strike" className="rounded-lg border border-slate-700 bg-[#131C2E] px-2 py-1.5 text-white" />
                    <input type="number" value={lotSize} onChange={(e) => setLotSize(e.target.value)} placeholder={String(indexLot?.lotSize || 65)} className="rounded-lg border border-slate-700 bg-[#131C2E] px-2 py-1.5 text-white" />
                  </div>
                )}

                <label className="block">
                  <span className="text-[10px] text-slate-400">Order Type</span>
                  <select
                    value={orderType}
                    onChange={(e) => setOrderType(e.target.value as "MARKET" | "LIMIT" | "SL" | "SL_M")}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-2 text-white"
                  >
                    <option value="MARKET">Market</option>
                    <option value="LIMIT">Limit</option>
                    <option value="SL">Stop Loss (SL)</option>
                    <option value="SL_M">Stop Loss Market (SL-M)</option>
                  </select>
                </label>

                <label className="block">
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span>{isLotMode ? `Lots (= ${totalUnits} total qty)` : "Quantity"}</span>
                    {estMarginRequired !== null && (
                      <span className="tabular-nums text-slate-300">
                        {effMarginRate < 1 ? "Margin: " : "Est: "}
                        {quote?.currency === "INR" ? "₹" : ""}
                        {estMarginRequired.toLocaleString(quote?.currency === "INR" ? "en-IN" : "en-US", { maximumFractionDigits: 2 })}
                        {quote?.currency !== "INR" ? ` ${quote?.currency || ""}` : ""}
                      </span>
                    )}
                  </div>
                  <input
                    required
                    type="number"
                    step={isLotMode ? "1" : "any"}
                    min={isLotMode ? "1" : "0.0001"}
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-2 text-white tabular-nums"
                  />
                  {isLotMode && estNotional !== null && (
                    <p className="mt-0.5 text-[9.5px] text-slate-400 tabular-nums">
                      Notional value: ₹{estNotional.toLocaleString("en-IN", { maximumFractionDigits: 0 })} ({qtyNum} × {effLotSize} qty)
                    </p>
                  )}
                  <div className="mt-1.5 grid grid-cols-4 gap-1">
                    {side === "BUY" ? (
                      isLotMode ? (
                        [1, 2, 5, 10].map((l) => (
                          <button key={l} type="button" onClick={() => setQty(String(l))} className="rounded border border-slate-700 py-0.5 text-[10px] text-slate-300 hover:border-[#F5B942]">
                            {l}L
                          </button>
                        ))
                      ) : (
                        <>
                          <button type="button" onClick={() => applyBuySizePct(0.25)} className="rounded border border-slate-700 py-0.5 text-[10px] text-slate-300 hover:border-[#F5B942]">25%</button>
                          <button type="button" onClick={() => applyBuySizePct(0.5)} className="rounded border border-slate-700 py-0.5 text-[10px] text-slate-300 hover:border-[#F5B942]">50%</button>
                          <button type="button" onClick={() => applyBuySizePct(0.75)} className="rounded border border-slate-700 py-0.5 text-[10px] text-slate-300 hover:border-[#F5B942]">75%</button>
                          <button type="button" onClick={() => applyBuySizePct(1)} className="rounded border border-slate-700 py-0.5 text-[10px] text-slate-300 hover:border-[#F5B942]">Max</button>
                        </>
                      )
                    ) : (
                      <>
                        <button type="button" onClick={() => applySellSizePct(0.25)} disabled={holdingQty <= 0} className="rounded border border-slate-700 py-0.5 text-[10px] text-slate-300 hover:border-[#F87171] disabled:opacity-40">25%</button>
                        <button type="button" onClick={() => applySellSizePct(0.5)} disabled={holdingQty <= 0} className="rounded border border-slate-700 py-0.5 text-[10px] text-slate-300 hover:border-[#F87171] disabled:opacity-40">50%</button>
                        <button type="button" onClick={() => applySellSizePct(0.75)} disabled={holdingQty <= 0} className="rounded border border-slate-700 py-0.5 text-[10px] text-slate-300 hover:border-[#F87171] disabled:opacity-40">75%</button>
                        <button type="button" onClick={() => applySellSizePct(1)} disabled={holdingQty <= 0} className="rounded border border-slate-700 py-0.5 text-[10px] text-slate-300 hover:border-[#F87171] disabled:opacity-40">All</button>
                      </>
                    )}
                  </div>
                </label>

                {(orderType === "LIMIT" || orderType === "SL") && (
                  <label className="block">
                    <span className="text-[10px] text-slate-400">Limit Price</span>
                    <input
                      required
                      type="number"
                      step="any"
                      value={limitPrice}
                      onChange={(e) => setLimitPrice(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-2 text-white tabular-nums"
                    />
                  </label>
                )}

                {(orderType === "SL" || orderType === "SL_M") && (
                  <label className="block">
                    <span className="text-[10px] text-slate-400">Trigger Price</span>
                    <input
                      required
                      type="number"
                      step="any"
                      value={triggerPrice}
                      onChange={(e) => setTriggerPrice(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-2 text-white tabular-nums"
                    />
                  </label>
                )}

                {side === "BUY" && (
                  <div className="rounded-lg border border-slate-800 bg-[#131C2E] p-2 space-y-2">
                    <p className="text-[10px] font-semibold text-slate-300">
                      Bracket Exit (Optional OCO)
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-[9.5px] text-[#34D399]">Take Profit (TP)</span>
                        <input
                          type="number"
                          step="any"
                          value={targetPrice}
                          onChange={(e) => setTargetPrice(e.target.value)}
                          placeholder="Target"
                          className="mt-0.5 w-full rounded-md border border-slate-700 bg-[#0B1220] px-2 py-1.5 text-white tabular-nums"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[9.5px] text-[#F87171]">Stop Loss (SL)</span>
                        <input
                          type="number"
                          step="any"
                          value={stopLossPrice}
                          onChange={(e) => setStopLossPrice(e.target.value)}
                          placeholder="Stop"
                          className="mt-0.5 w-full rounded-md border border-slate-700 bg-[#0B1220] px-2 py-1.5 text-white tabular-nums"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {feedback && (
                  <div
                    className={`flex items-start gap-1.5 rounded-lg border p-2 text-[11px] ${
                      feedback.ok
                        ? "border-[#34D399]/40 bg-[#34D399]/10 text-[#34D399]"
                        : "border-[#F87171]/40 bg-[#F87171]/10 text-[#F87171]"
                    }`}
                  >
                    {feedback.ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                    <span>{feedback.msg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || !quote || (side === "SELL" && holdingQty <= 0)}
                  className={`h-10 w-full rounded-xl font-bold transition disabled:opacity-45 ${
                    side === "BUY" ? "bg-[#34D399] text-[#0B1220]" : "bg-[#F87171] text-[#0B1220]"
                  }`}
                >
                  {submitting ? "Submitting..." : `Place Virtual ${side}`}
                </button>
              </form>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
