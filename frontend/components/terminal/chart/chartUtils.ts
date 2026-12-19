export type TerminalMarket = "IN" | "GLOBAL" | "CRYPTO";
export type TerminalChartType =
  | "candlestick"
  | "hollow"
  | "bar"
  | "line"
  | "area"
  | "baseline"
  | "heikin_ashi";

export type DataState = "LIVE" | "DELAYED" | "HISTORICAL" | "UNAVAILABLE";

export interface TerminalCandleDTO {
  symbol: string;
  exchange: string;
  asset_class: string;
  timeframe: string;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  currency: string;
  source: string;
  data_state: DataState;
  delay_seconds: number;
  as_of: string;
}

export interface OverlaySeriesInput {
  id: string;
  label: string;
  color: string;
  pane?: "main" | "separate";
  points: { timestamp: string; value: number }[];
}

export interface ChartMarkerInput {
  timestamp: string;
  position: "aboveBar" | "belowBar";
  color: string;
  shape: "arrowUp" | "arrowDown" | "circle";
  text: string;
}

export interface ActiveStrategyBadge {
  id: string;
  name: string;
  label: string;
  marker: string;
  status: string;
  color: string;
}

export type DrawingToolType =
  | "trendline"
  | "hline"
  | "vline"
  | "ray"
  | "channel"
  | "rect"
  | "circle"
  | "ellipse"
  | "triangle"
  | "fib"
  | "fib_ext"
  | "brush"
  | "text"
  | "callout"
  | "arrow"
  | "price_range"
  | "bullish_box"
  | "bearish_box";

export interface DrawingItem {
  id?: number;
  clientId?: string;
  tool: DrawingToolType;
  payload: {
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
    points?: [number, number][];
    price?: number;
    time?: string;
    label?: string;
    color?: string;
    lineWidth?: number;
    lineStyle?: "solid" | "dashed" | "dotted";
  };
}

export const ALL_TIMEFRAMES = ["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"] as const;
export type TerminalTimeframe = (typeof ALL_TIMEFRAMES)[number];

/** Only timeframes truly supported by the backing free provider per market. Never fake lower TFs. */
export function getSupportedTimeframes(market: TerminalMarket): TerminalTimeframe[] {
  if (market === "CRYPTO") {
    return ["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"];
  }
  // yfinance free data supports 1m..1h, 1d, 1w (no native 4h candle without faking)
  return ["5m", "15m", "30m", "1h", "1d", "1w"];
}

export function getDefaultRangeForTimeframe(tf: TerminalTimeframe): string {
  switch (tf) {
    case "1m":
    case "5m":
      return "5d";
    case "15m":
    case "30m":
      return "1mo";
    case "1h":
      return "3mo";
    case "4h":
      return "6mo";
    case "1d":
      return "1y";
    case "1w":
      return "5y";
  }
}

export function toUnixSeconds(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return Math.floor(Date.now() / 1000);
  return Math.floor(ms / 1000);
}

/** Pure Heikin-Ashi candle transformation (no look-ahead). */
export function toHeikinAshi(candles: TerminalCandleDTO[]): TerminalCandleDTO[] {
  const result: TerminalCandleDTO[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const prev = result[i - 1];
    const haOpen = prev ? (prev.open + prev.close) / 2 : (c.open + c.close) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    result.push({
      ...c,
      open: Number(haOpen.toFixed(6)),
      high: Number(haHigh.toFixed(6)),
      low: Number(haLow.toFixed(6)),
      close: Number(haClose.toFixed(6)),
    });
  }
  return result;
}

/** Normalize a secondary symbol series to % change from first bar for overlay comparison. */
export function normalizeComparePercent(candles: TerminalCandleDTO[]): { time: number; value: number }[] {
  if (!candles.length) return [];
  const base = candles[0].close;
  if (!base || base <= 0) return [];
  return candles.map((c) => ({
    time: toUnixSeconds(c.timestamp),
    value: Number((((c.close - base) / base) * 100).toFixed(2)),
  }));
}

/** Badge logic: LIVE only when crypto WebSocket ticks are actively arriving. */
export function computeDataBadgeState(params: {
  market: TerminalMarket;
  apiState: DataState;
  wsReceivingLive: boolean;
  cached: boolean;
}): DataState {
  if (params.apiState === "UNAVAILABLE" || params.cached) return "UNAVAILABLE";
  if (params.market === "CRYPTO" && params.wsReceivingLive) return "LIVE";
  if (params.market === "CRYPTO" && !params.wsReceivingLive && params.apiState === "LIVE") {
    return "DELAYED"; // REST snapshot only, no live WS ticks yet
  }
  return params.apiState;
}

export function normalizeBinancePair(symbol: string): string {
  const s = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.endsWith("USDT") || s.endsWith("USDC") || s.endsWith("BTC")) return s;
  if (s.endsWith("USD") && s.length > 3) return s.slice(0, -3) + "USDT";
  return `${s}USDT`;
}
