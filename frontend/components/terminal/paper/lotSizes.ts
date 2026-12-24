/**
 * Official NSE/BSE index derivative lot sizes (Jan 2026 contract cycle)
 * Mirrors backend/app/terminal/paper/lots.py.
 */
export interface IndexLotMeta {
  canonical: string;
  label: string;
  symbol: string;
  exchange: "NSE" | "BSE";
  lotSize: number;
  marginRate: number; // 0.125 = 12.5% SPAN+Exposure estimate for Futures replay
}

export const INDEX_LOT_LIST: IndexLotMeta[] = [
  { canonical: "NIFTY", label: "NIFTY 50", symbol: "^NSEI", exchange: "NSE", lotSize: 65, marginRate: 0.125 },
  { canonical: "BANKNIFTY", label: "BANK NIFTY", symbol: "^NSEBANK", exchange: "NSE", lotSize: 30, marginRate: 0.125 },
  { canonical: "FINNIFTY", label: "FINNIFTY", symbol: "NIFTY_FIN_SERVICE.NS", exchange: "NSE", lotSize: 60, marginRate: 0.125 },
  { canonical: "MIDCPNIFTY", label: "MIDCAP NIFTY", symbol: "^NSEMDCP50", exchange: "NSE", lotSize: 120, marginRate: 0.125 },
  { canonical: "SENSEX", label: "SENSEX", symbol: "^BSESN", exchange: "BSE", lotSize: 20, marginRate: 0.125 },
];

const LOT_LOOKUP: Record<string, IndexLotMeta> = {
  NIFTY: INDEX_LOT_LIST[0],
  "^NSEI": INDEX_LOT_LIST[0],
  NIFTY50: INDEX_LOT_LIST[0],
  BANKNIFTY: INDEX_LOT_LIST[1],
  "^NSEBANK": INDEX_LOT_LIST[1],
  FINNIFTY: INDEX_LOT_LIST[2],
  "NIFTY_FIN_SERVICE.NS": INDEX_LOT_LIST[2],
  MIDCPNIFTY: INDEX_LOT_LIST[3],
  MIDCAPNIFTY: INDEX_LOT_LIST[3],
  "^NSEMDCP50": INDEX_LOT_LIST[3],
  SENSEX: INDEX_LOT_LIST[4],
  "^BSESN": INDEX_LOT_LIST[4],
};

export function findIndexLotMeta(symbol: string): IndexLotMeta | null {
  const up = symbol.trim().toUpperCase().replace(/\s+/g, "");
  if (LOT_LOOKUP[up]) return LOT_LOOKUP[up];
  const prefix = up.split("-", 1)[0];
  if (LOT_LOOKUP[prefix]) return LOT_LOOKUP[prefix];
  for (const k of ["BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "SENSEX", "NIFTY"]) {
    if (up.startsWith(k)) return LOT_LOOKUP[k];
  }
  return null;
}

export function formatQtyWithLots(qty: number, lotSize?: number, instrumentType?: string): string {
  const lot = Math.max(1, lotSize || 1);
  if (lot > 1 || instrumentType === "FUT" || instrumentType === "OPT") {
    const total = Math.round(qty * lot * 100) / 100;
    return `${qty} ${qty === 1 ? "lot" : "lots"} (${total} qty)`;
  }
  return `${qty}`;
}
