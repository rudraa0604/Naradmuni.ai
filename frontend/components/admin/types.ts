export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

export const ADM_DISCLAIMER = "Paper trading only. Educational. Not investment advice.";

export type AdmTabId =
  | "today"
  | "briefing"
  | "board52w"
  | "track"
  | "news"
  | "patterns"
  | "strategies"
  | "learn"
  | "paper"
  | "alerts"
  | "health"
  | "controls";

export interface AdmOptionSetup {
  symbol: string;
  canonical: string;
  option_type: "CE" | "PE";
  action: string;
  strike: number;
  strike_step: number;
  lot_size: number | null;
  spot_reference: number;
  underlying_entry: number;
  underlying_sl: number;
  underlying_target: number;
  underlying_rr: number | null;
  premium_status: "CONNECTED" | "UNAVAILABLE";
  premium_note: string;
  reason: string;
}

export interface AdmPickItem {
  id: number;
  trade_date: string;
  symbol: string;
  company_name: string;
  sector: string;
  signal: string;
  bias: "bullish" | "bearish" | "neutral";
  score: number;
  probability_pct: number | null;
  data_coverage_pct: number;
  pillar_scores: Record<string, number>;
  reasons: { chip: string; text: string }[];
  warnings: string[];
  entry_low: number | null;
  entry_high: number | null;
  stop_loss: number | null;
  target: number | null;
  risk_reward: number | null;
  suggested_qty: number | null;
  option_setup: AdmOptionSetup | null;
  pattern_name: string | null;
  news_category: string | null;
  gap_risk: boolean;
  gap_note: string | null;
  locked_at: string | null;
}

export function fmtInr(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `₹${v.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function terminalPrefillUrl(symbol: string, signal: string, qty?: number | null): string {
  const side = signal.toUpperCase().includes("SELL") ? "SELL" : "BUY";
  const p = new URLSearchParams({
    symbol,
    market: "IN",
    paperOpen: "1",
    paperSide: side,
  });
  if (qty && qty > 0) p.set("paperQty", String(qty));
  return `/terminal?${p.toString()}`;
}

export function signalChipClass(signal: string): string {
  const s = signal.toUpperCase();
  if (s.includes("BUY")) return "border-[#34D399]/50 bg-[#34D399]/15 text-[#34D399]";
  if (s.includes("SELL")) return "border-[#F87171]/50 bg-[#F87171]/15 text-[#F87171]";
  return "border-[#F5B942]/50 bg-[#F5B942]/15 text-[#F5B942]";
}
