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

export interface ChartPaperPosition {
  id: number;
  symbol: string;
  qty: number;
  lot_size?: number;
  instrument_type?: string;
  avg_price: number;
  currency: string;
  realized_pnl?: number;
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

export const ALL_TIMEFRAMES = ["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w", "1mo", "6mo", "1y"] as const;
export type TerminalTimeframe = (typeof ALL_TIMEFRAMES)[number];

export const TIMEFRAME_LABELS: Record<TerminalTimeframe, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "30m": "30m",
  "1h": "1h",
  "4h": "4h",
  "1d": "1D",
  "1w": "1W",
  "1mo": "1M",
  "6mo": "6M",
  "1y": "1Y",
};

/** Only timeframes truly supported by the backing free provider per market. Never fake lower TFs. */
export function getSupportedTimeframes(market: TerminalMarket): TerminalTimeframe[] {
  if (market === "CRYPTO") {
    return ["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w", "1mo", "6mo", "1y"];
  }
  // yfinance free data supports 5m..1h, 1d, 1w, 1mo (plus 6mo/1y daily presets; no native 4h candle)
  return ["5m", "15m", "30m", "1h", "1d", "1w", "1mo", "6mo", "1y"];
}

/** Resolve UI timeframe selector into valid backend candle timeframe + range. */
export function getRequestParamsForTimeframe(tf: TerminalTimeframe): {
  apiTimeframe: string;
  range: string;
} {
  switch (tf) {
    case "1m":
    case "5m":
      return { apiTimeframe: tf, range: "5d" };
    case "15m":
    case "30m":
      return { apiTimeframe: tf, range: "1mo" };
    case "1h":
      return { apiTimeframe: tf, range: "3mo" };
    case "4h":
      return { apiTimeframe: tf, range: "6mo" };
    case "1d":
      return { apiTimeframe: "1d", range: "1y" };
    case "1w":
      return { apiTimeframe: "1w", range: "5y" };
    case "1mo":
      return { apiTimeframe: "1mo", range: "5y" };
    case "6mo":
      return { apiTimeframe: "1d", range: "6mo" };
    case "1y":
      return { apiTimeframe: "1d", range: "1y" };
  }
}

export function getDefaultRangeForTimeframe(tf: TerminalTimeframe): string {
  return getRequestParamsForTimeframe(tf).range;
}

export function getBinanceStreamInterval(tf: TerminalTimeframe): string {
  const apiTf = getRequestParamsForTimeframe(tf).apiTimeframe;
  return apiTf === "1mo" ? "1M" : apiTf;
}

export function isIntradayTimeframe(tf: string): boolean {
  return tf === "1m" || tf === "5m" || tf === "15m" || tf === "30m" || tf === "1h" || tf === "4h";
}

const IST_TZ = "Asia/Kolkata";

const IST_YEAR_FMT = new Intl.DateTimeFormat("en-IN", { timeZone: IST_TZ, year: "numeric" });
const IST_MONTH_FMT = new Intl.DateTimeFormat("en-IN", { timeZone: IST_TZ, month: "short" });
const IST_DAY_FMT = new Intl.DateTimeFormat("en-IN", { timeZone: IST_TZ, day: "2-digit", month: "short" });
const IST_TIME_FMT = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TZ,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const IST_TIME_SEC_FMT = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TZ,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const IST_FULL_DATE_FMT = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TZ,
  day: "2-digit",
  month: "short",
  year: "2-digit",
});
const IST_MONTH_YEAR_FMT = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TZ,
  month: "short",
  year: "2-digit",
});

/** Convert a lightweight-charts Time value (Unix seconds, ISO string, or BusinessDay) to Date. */
export function chartTimeToDate(time: unknown): Date | null {
  if (typeof time === "number" && Number.isFinite(time)) {
    return new Date(time * 1000);
  }
  if (typeof time === "string") {
    const ms = Date.parse(time);
    return Number.isNaN(ms) ? null : new Date(ms);
  }
  if (time && typeof time === "object" && "year" in time && "month" in time && "day" in time) {
    const bd = time as { year: number; month: number; day: number };
    return new Date(Date.UTC(bd.year, bd.month - 1, bd.day));
  }
  return null;
}

/** Format chart tick mark label in IST (Asia/Kolkata). TickMarkType: 0=Year, 1=Month, 2=Day, 3=Time, 4=TimeWithSeconds. */
export function formatChartTickIST(time: unknown, tickMarkType: number): string {
  const d = chartTimeToDate(time);
  if (!d) return "";
  switch (tickMarkType) {
    case 0:
      return IST_YEAR_FMT.format(d);
    case 1:
      return IST_MONTH_FMT.format(d);
    case 2:
      return IST_DAY_FMT.format(d);
    case 4:
      return IST_TIME_SEC_FMT.format(d);
    case 3:
    default:
      return IST_TIME_FMT.format(d);
  }
}

/** Format crosshair badge / tooltip timestamp in IST (Asia/Kolkata). */
export function formatChartDateTimeIST(time: unknown, timeframe: string): string {
  const d = chartTimeToDate(time);
  if (!d) return String(time ?? "");
  if (isIntradayTimeframe(timeframe)) {
    return `${IST_FULL_DATE_FMT.format(d)} ${IST_TIME_FMT.format(d)} IST`;
  }
  if (timeframe === "1mo") {
    return IST_MONTH_YEAR_FMT.format(d);
  }
  return IST_FULL_DATE_FMT.format(d);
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
