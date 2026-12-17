export type PeriodKey = "1D" | "1W" | "1M" | "6M" | "1Y" | "5Y";
export type IntervalKey =
  | "1m"
  | "2m"
  | "3m"
  | "5m"
  | "7m"
  | "10m"
  | "14m"
  | "15m"
  | "30m"
  | "1h"
  | "1d"
  | "1wk";
export type StrategyKey =
  | "sma_crossover"
  | "rsi_mean_reversion"
  | "macd_cross"
  | "bollinger_breakout";

export interface StockSearchItem {
  symbol: string;
  name: string;
  sector: string;
  match_score: number;
}

export interface StockSearchResponse {
  query: string;
  results: StockSearchItem[];
  clarify: boolean;
  candidates: StockSearchItem[];
}

export interface StockOverview {
  symbol: string;
  name: string;
  sector: string | null;
  price: number | null;
  change: number | null;
  change_pct: number | null;
  prev_close: number | null;
  open: number | null;
  day_high: number | null;
  day_low: number | null;
  volume: number | null;
  market_cap: number | null;
  week52_high: number | null;
  week52_low: number | null;
  currency: string;
  exchange: string;
  as_of: string;
  is_delayed: boolean;
  data_quality?: "fresh" | "delayed" | "partial" | "stale";
  nse_cross_price?: number | null;
  data_mismatch_warning?: string | null;
  skipped_bad_bars?: number;
  data_available: boolean;
}

export interface OHLCVBar {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StockHistory {
  symbol: string;
  period: PeriodKey;
  interval: string;
  bars: OHLCVBar[];
  as_of: string;
  data_available: boolean;
}

export interface IndicatorSeriesPoint {
  time: string;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  rsi14: number | null;
  macd: number | null;
  macd_signal: number | null;
  macd_hist: number | null;
  bb_upper: number | null;
  bb_mid: number | null;
  bb_lower: number | null;
}

export interface LatestIndicators {
  close: number | null;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  rsi14: number | null;
  macd: number | null;
  macd_signal: number | null;
  macd_hist: number | null;
  bb_upper: number | null;
  bb_mid: number | null;
  bb_lower: number | null;
  atr14: number | null;
  volume: number | null;
  volume_avg_20d: number | null;
  volume_ratio: number | null;
  week52_high: number | null;
  week52_low: number | null;
  pct_from_52w_high: number | null;
  pct_from_52w_low: number | null;
  trend_state: string;
}

export interface CandlePattern {
  date: string;
  pattern: string;
  direction: "bullish" | "bearish" | "neutral";
  meaning: string;
}

export interface SupportResistanceLevels {
  support: number[];
  resistance: number[];
}

export interface PlainTechnicalNotes {
  rsi: string;
  macd: string;
  trend: string;
  bollinger: string;
  volume: string;
}

export interface TechnicalsData {
  symbol: string;
  latest: LatestIndicators;
  series: IndicatorSeriesPoint[];
  patterns: CandlePattern[];
  levels: SupportResistanceLevels;
  notes: PlainTechnicalNotes;
  as_of: string;
  data_available: boolean;
}

export interface FundamentalMetric {
  key: string;
  label: string;
  value: number | null;
  unit: string;
  rating: "good" | "okay" | "weak" | "not available";
  meaning: string;
}

export interface FundamentalsData {
  symbol: string;
  name: string;
  sector: string | null;
  pe_ratio: number | null;
  pb_ratio: number | null;
  roe_pct: number | null;
  roce_pct: number | null;
  debt_to_equity: number | null;
  profit_margin_pct: number | null;
  revenue_growth_pct: number | null;
  profit_growth_pct: number | null;
  dividend_yield_pct: number | null;
  promoter_holding_pct: number | null;
  sector_pe_median: number;
  metrics: FundamentalMetric[];
  coverage_pct: number;
  as_of: string;
  data_available: boolean;
}

export interface NewsItem {
  title: string;
  source: string;
  published_at: string;
  url: string;
  sentiment: number;
  event_type: string;
  one_line: string;
  move_1d_pct: number | null;
  move_5d_pct: number | null;
  move_20d_pct: number | null;
}

export interface NewsData {
  symbol: string;
  items: NewsItem[];
  recent_14d_sentiment: number | null;
  has_recent_news: boolean;
  as_of: string;
  data_available: boolean;
}

export interface PeriodStats {
  label: string;
  start_date: string;
  end_date: string;
  total_return_pct: number;
  cagr_pct: number | null;
  buy_hold_return_pct: number;
  win_rate_pct: number | null;
  num_trades: number;
  max_drawdown_pct: number;
  sharpe_ratio: number | null;
  beats_buy_hold: boolean;
}

export interface EquityCurvePoint {
  date: string;
  strategy: number;
  buy_hold: number;
}

export interface TradeRecord {
  entry_date: string;
  exit_date: string | null;
  entry_price: number;
  exit_price: number | null;
  return_pct: number;
  status: string;
}

export interface YearlyReturn {
  year: number;
  return_pct: number;
}

export interface GrowthHistory {
  yearly_returns: YearlyReturn[];
  best_year: YearlyReturn | null;
  worst_year: YearlyReturn | null;
  max_drawdown_pct: number;
  worst_drawdown_period: {
    peak_date: string;
    trough_date: string;
    drawdown_pct: number;
  } | null;
}

export interface BacktestData {
  symbol: string;
  strategy: StrategyKey;
  strategy_label: string;
  fees_pct: number;
  full_period: PeriodStats;
  train_period: PeriodStats;
  test_period: PeriodStats;
  equity_curve: EquityCurvePoint[];
  recent_trades: TradeRecord[];
  growth_history: GrowthHistory;
  warning: string;
  as_of: string;
  data_available: boolean;
}

export interface StockAnalysisResponse {
  symbol: string;
  score: number;
  label: "Bullish" | "Neutral" | "Bearish" | "Not enough data";
  confidence: "High" | "Medium" | "Low";
  summary: string;
  reasons_for: string[];
  risks: string[];
  invalidation: string;
  levels: SupportResistanceLevels;
  breakdown: {
    technical: number;
    fundamental: number;
    news: number;
    backtest: number;
  };
  plain_explainers: {
    rsi: string;
    macd: string;
    trend: string;
  };
  data_coverage_pct: number;
  as_of: string;
  disclaimer: string;
  overview: StockOverview;
  history: StockHistory;
  technicals: TechnicalsData;
  fundamentals: FundamentalsData;
  news: NewsData;
  backtest: BacktestData;
}

export interface MarketStatus {
  is_open: boolean;
  status_label: "Market Open" | "Market Closed" | "NSE Holiday";
  reason: string;
  ist_now: string;
  next_open_ist: string;
  last_snapshot_at: string | null;
  universe_size: number;
}

export interface ScannerItem {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  change_pct: number;
  volume: number;
  volume_ratio: number;
  pct_from_52w_high: number;
  pct_from_52w_low: number;
  quick_score: number;
  signal_label: "Bullish" | "Neutral" | "Bearish";
  one_line_reason: string;
  sparkline: number[];
  breakout_level: number | null;
  breakdown_level: number | null;
}

export interface ScannerListResponse {
  list_name: string;
  market_open: boolean;
  status_label: string;
  last_updated: string;
  items: ScannerItem[];
  disclaimer: string;
}

export interface UserProfile {
  id: number;
  email: string;
  created_at: string;
  has_voiceprint: boolean;
}

export interface WatchlistEntry {
  id: number;
  symbol: string;
  name: string;
  sector: string;
  added_at: string;
}

export interface AskStockResponse {
  symbol: string;
  question: string;
  answer: string;
  provider_used: string;
  as_of: string;
  disclaimer: string;
}

export interface CompareSharesResponse {
  stock_a: StockAnalysisResponse;
  stock_b: StockAnalysisResponse;
  stronger_symbol: string | null;
  summary: string;
  highlights: string[];
  disclaimer: string;
}

export interface MorningBrief {
  date: string;
  market_status: string;
  headline: string;
  summary: string;
  highlights: string[];
  provider_used: string;
  as_of: string;
  disclaimer: string;
}

export interface WatchlistAlert {
  symbol: string;
  type: string;
  message: string;
}

export interface LlmAdminStatus {
  owner?: string;
  provider_order: string[];
  routes: Record<string, string[]>;
  daily_soft_limit: number;
  rpm_limit: number;
  crosscheck_enabled: boolean;
  last_provider_used: string;
  last_call_at: string | null;
  providers: Record<
    string,
    {
      configured: boolean;
      key_count: number;
      calls_today: number;
      failures_today: number;
      soft_limit: number | null;
      circuit_open_seconds_remaining: number;
      last_success_at: string | null;
      last_failure_at: string | null;
    }
  >;
}

export interface OptionInstrument {
  symbol: string;
  name: string;
  category: "index" | "fno_stock";
  sector: string;
  strike_step: number;
}

export interface OptionsUniverse {
  indices: OptionInstrument[];
  fno_stocks: OptionInstrument[];
}

export interface GlobalCueItem {
  symbol: string;
  name: string;
  price: number | null;
  change_pct: number | null;
}

export interface OptionStrikeRow {
  strike: number;
  is_atm: boolean;
  call_oi: number | null;
  put_oi: number | null;
  call_iv: number | null;
  put_iv: number | null;
  call_ltp: number | null;
  put_ltp: number | null;
  call_delta: number | null;
  put_delta: number | null;
}

export interface OptionChainSummary {
  symbol: string;
  expiry: string | null;
  spot_price: number | null;
  pcr: number | null;
  max_pain: number | null;
  call_resistance_strikes: number[];
  put_support_strikes: number[];
  strikes: OptionStrikeRow[];
  source_mode: "nse_live" | "theoretical_model";
  note: string;
  as_of: string;
}

export interface PreMarketOutlook {
  expected_open_bias: "Gap Up Bias" | "Flat / Balanced Open" | "Gap Down Bias";
  expected_open_pct_est: number;
  expected_open_level: number | null;
  projected_day_low: number | null;
  projected_day_high: number | null;
  adr_points: number | null;
  vix_level: number | null;
  global_cues: GlobalCueItem[];
  overnight_news: NewsItem[];
  narrative: string;
}

export interface IntradaySetupHint {
  bias: "Bullish" | "Neutral" | "Bearish";
  zone_label: string;
  confidence: "High" | "Medium" | "Low";
  score: number;
  vwap: number | null;
  pivot: number | null;
  r1: number | null;
  r2: number | null;
  s1: number | null;
  s2: number | null;
  intraday_patterns: CandlePattern[];
  daily_patterns: CandlePattern[];
  trigger_reasons: string[];
  key_risks: string[];
  invalidation: string;
  ai_commentary: string;
  provider_used: string;
}

export interface OptionsAnalysisResponse {
  instrument: OptionInstrument;
  period: PeriodKey;
  overview: StockOverview;
  history: StockHistory;
  technicals: TechnicalsData;
  pre_market: PreMarketOutlook;
  option_chain: OptionChainSummary;
  live_setup: IntradaySetupHint;
  as_of: string;
  disclaimer: string;
}
