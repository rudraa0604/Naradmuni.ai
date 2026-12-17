import type {
  AskStockResponse,
  BacktestData,
  CompareSharesResponse,
  IntervalKey,
  LlmAdminStatus,
  MarketStatus,
  MorningBrief,
  OptionsAnalysisResponse,
  OptionsUniverse,
  PeriodKey,
  ScannerListResponse,
  StockAnalysisResponse,
  StockHistory,
  StockSearchResponse,
  StrategyKey,
  UserProfile,
  WatchlistAlert,
  WatchlistEntry,
} from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  const res = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let message = "Something went wrong. Please try again.";
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        message = data.detail;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

export interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
}

export function getHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/health");
}

export function searchStocks(q: string, limit = 8): Promise<StockSearchResponse> {
  return apiFetch<StockSearchResponse>(
    `/stocks/search?q=${encodeURIComponent(q)}&limit=${limit}`
  );
}

export function getStockAnalysis(
  symbol: string,
  period: PeriodKey = "1Y",
  strategy: StrategyKey = "sma_crossover",
  simple = false,
  lang: "en" | "hi" | "hinglish" = "en"
): Promise<StockAnalysisResponse> {
  return apiFetch<StockAnalysisResponse>(
    `/stocks/${encodeURIComponent(symbol)}/analysis?period=${period}&strategy=${strategy}&simple=${simple}&lang=${lang}`
  );
}

export function askStockQuestion(
  symbol: string,
  question: string,
  simple = false,
  lang: "en" | "hi" | "hinglish" = "en"
): Promise<AskStockResponse> {
  return apiFetch<AskStockResponse>(
    `/stocks/${encodeURIComponent(symbol)}/ask`,
    {
      method: "POST",
      body: JSON.stringify({ question, simple, lang }),
    }
  );
}

export function compareStocks(a: string, b: string): Promise<CompareSharesResponse> {
  return apiFetch<CompareSharesResponse>(
    `/stocks/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`
  );
}

export function getStockHistory(
  symbol: string,
  period: PeriodKey,
  interval?: IntervalKey | null,
  fresh = false
): Promise<StockHistory> {
  const qs = new URLSearchParams({ period });
  if (interval) qs.set("interval", interval);
  if (fresh) qs.set("fresh", "true");
  return apiFetch<StockHistory>(
    `/stocks/${encodeURIComponent(symbol)}/history?${qs.toString()}`
  );
}

export function getStockBacktest(
  symbol: string,
  strategy: StrategyKey
): Promise<BacktestData> {
  return apiFetch<BacktestData>(
    `/stocks/${encodeURIComponent(symbol)}/backtest?strategy=${strategy}`
  );
}

export function getMarketStatus(): Promise<MarketStatus> {
  return apiFetch<MarketStatus>("/market/status");
}

export function getMorningBrief(): Promise<MorningBrief> {
  return apiFetch<MorningBrief>("/market/brief");
}

export function getMarketList(
  listName: "gainers" | "losers" | "lows52" | "highs52" | "volume-spikes" | "signals"
): Promise<ScannerListResponse> {
  return apiFetch<ScannerListResponse>(`/market/${listName}`);
}

export function refreshMarketSnapshot(): Promise<MarketStatus> {
  return apiFetch<MarketStatus>("/market/refresh?force=true", { method: "POST" });
}

export function registerAccount(payload: {
  email: string;
  password: string;
  accepted_terms: boolean;
}): Promise<UserProfile> {
  return apiFetch<UserProfile>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<UserProfile> {
  return apiFetch<UserProfile>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function logoutAccount(): Promise<{ status: string }> {
  return apiFetch<{ status: string }>("/auth/logout", { method: "POST" });
}

export function getMe(): Promise<UserProfile> {
  return apiFetch<UserProfile>("/auth/me");
}

export function deleteAccount(): Promise<{ status: string }> {
  return apiFetch<{ status: string }>("/auth/me", { method: "DELETE" });
}

export function changePassword(payload: {
  current_password: string;
  new_password: string;
}): Promise<{ status: string }> {
  return apiFetch<{ status: string }>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getWatchlist(): Promise<WatchlistEntry[]> {
  return apiFetch<WatchlistEntry[]>("/watchlist");
}

export function addWatchlist(symbol: string): Promise<WatchlistEntry> {
  return apiFetch<WatchlistEntry>("/watchlist", {
    method: "POST",
    body: JSON.stringify({ symbol }),
  });
}

export function removeWatchlist(symbol: string): Promise<{ status: string }> {
  return apiFetch<{ status: string }>(
    `/watchlist/${encodeURIComponent(symbol)}`,
    { method: "DELETE" }
  );
}

export function getWatchlistAlerts(): Promise<WatchlistAlert[]> {
  return apiFetch<WatchlistAlert[]>("/watchlist/alerts");
}

export function getAdminLlmStatus(): Promise<LlmAdminStatus> {
  return apiFetch<LlmAdminStatus>("/admin/llm");
}

export function getVoiceStatus(): Promise<{
  enrolled: boolean;
  authenticated: boolean;
  threshold: number;
}> {
  return apiFetch("/voice/status");
}

export function enrollVoiceSamples(
  clips: Blob[]
): Promise<{ status: string; samples_used: number; embedding_dim: number }> {
  const fd = new FormData();
  clips.forEach((clip, idx) => fd.append("files", clip, `sample_${idx}.webm`));
  return apiFetch("/voice/enroll", { method: "POST", body: fd });
}

export function deleteVoiceProfile(): Promise<{ status: string }> {
  return apiFetch("/voice/profile", { method: "DELETE" });
}

export function verifyVoiceTest(
  clip: Blob
): Promise<{ matched: boolean; similarity: number; threshold: number }> {
  const fd = new FormData();
  fd.append("audio", clip, "verify.webm");
  return apiFetch("/voice/verify-test", { method: "POST", body: fd });
}

export function translateTexts(
  targetLang: string,
  texts: string[]
): Promise<{ translations: string[] }> {
  return apiFetch("/ui/translate", {
    method: "POST",
    body: JSON.stringify({ target_lang: targetLang, texts }),
  });
}

export function sendVoiceCommand(
  audioBlob: Blob | null,
  transcriptHint: string,
  activeSymbol = "",
  languageHint = "",
  outputLang = ""
): Promise<{
  verified: boolean;
  similarity: number | null;
  transcript: string;
  intent: string;
  language: string;
  symbol: string | null;
  clarify: boolean;
  candidates: { symbol: string; name: string }[];
  spoken_summary: string;
  redirect_to: string | null;
}> {
  const fd = new FormData();
  if (audioBlob) {
    fd.append("audio", audioBlob, "command.webm");
  }
  fd.append("transcript_hint", transcriptHint);
  if (activeSymbol) {
    fd.append("active_symbol", activeSymbol);
  }
  if (languageHint) {
    fd.append("language_hint", languageHint);
  }
  if (outputLang) {
    fd.append("output_lang", outputLang);
  }
  return apiFetch("/voice/command", { method: "POST", body: fd });
}

export function getOptionsUniverse(): Promise<OptionsUniverse> {
  return apiFetch<OptionsUniverse>("/options/universe");
}

export function getOptionsAnalysis(
  symbol: string,
  period: PeriodKey = "1D",
  lang = "en"
): Promise<OptionsAnalysisResponse> {
  return apiFetch<OptionsAnalysisResponse>(
    `/options/${encodeURIComponent(symbol)}/analysis?period=${period}&lang=${lang}`
  );
}

export function getOptionsHistory(
  symbol: string,
  period: PeriodKey,
  interval?: IntervalKey | null,
  fresh = false
): Promise<StockHistory> {
  const qs = new URLSearchParams({ period });
  if (interval) qs.set("interval", interval);
  if (fresh) qs.set("fresh", "true");
  return apiFetch<StockHistory>(
    `/options/${encodeURIComponent(symbol)}/history?${qs.toString()}`
  );
}
