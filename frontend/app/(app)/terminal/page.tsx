"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Calculator,
  CandlestickChart,
  ChevronDown,
  ChevronUp,
  Compass,
  Database,
  GitCompare,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Shield,
  SlidersHorizontal,
  Sun,
  Wallet,
  X,
} from "lucide-react";
import { DrawingToolbar, type ActiveChartTool } from "@/components/terminal/chart/DrawingToolbar";
import { MarketsExplorer, type ExplorerInstrument } from "@/components/terminal/MarketsExplorer";
import { PaperOrderPanel, type PaperMarketScope } from "@/components/terminal/paper/PaperOrderPanel";
import { PaperBottomTab } from "@/components/terminal/paper/PaperBottomTab";

import { ServerWakingBanner } from "@/components/terminal/ServerWakingBanner";
import {
  TIMEFRAME_LABELS,
  computeDataBadgeState,
  getRequestParamsForTimeframe,
  getSupportedTimeframes,
  normalizeBinancePair,
  type ActiveStrategyBadge,
  type ChartMarkerInput,
  type ChartPaperPosition,
  type DataState,
  type DrawingItem,
  type OverlaySeriesInput,
  type TerminalCandleDTO,
  type TerminalChartType,
  type TerminalMarket,
  type TerminalTimeframe,
} from "@/components/terminal/chart/chartUtils";
import { useBinanceLiveKline } from "@/components/terminal/chart/useBinanceLiveKline";
import {
  IndicatorPicker,
  type IndicatorCatalogItem,
  type SelectedIndicator,
} from "@/components/terminal/chart/IndicatorPicker";
import {
  StrategyPicker,
  type StrategyCatalogItem,
} from "@/components/terminal/chart/StrategyPicker";
import { IndicatorPaneChart } from "@/components/terminal/chart/IndicatorPaneChart";
import { PatternsSummary, type PatternAnalysisDTO } from "@/components/terminal/PatternsSummary";
import {
  IntelligencePanel,
  type AlertItemDTO,
  type IntelligenceReportDTO,
  type LearnItemDTO,
} from "@/components/terminal/IntelligencePanel";
import { BacktestPanelTerminal } from "@/components/terminal/BacktestPanelTerminal";
import { RiskCalculatorTab, ScannerTab, WatchlistLinkTab } from "@/components/terminal/ToolsPanelTerminal";

const TerminalChart = dynamic(
  () => import("@/components/terminal/chart/TerminalChart").then((m) => m.TerminalChart),
  { ssr: false }
);

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

const DISCLAIMER =
  "Educational signal, not investment advice. Naradmuni.ai is not a SEBI-registered advisor. Markets carry risk. Invest at your own risk.";

const CHART_TYPES: { id: TerminalChartType; label: string }[] = [
  { id: "candlestick", label: "Candles" },
  { id: "hollow", label: "Hollow" },
  { id: "heikin_ashi", label: "Heikin Ashi" },
  { id: "bar", label: "Bars" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
  { id: "baseline", label: "Baseline" },
];

const BOTTOM_TABS = [
  { id: "scanner", label: "Scanner", icon: Activity },
  { id: "backtest", label: "Backtest", icon: BarChart3 },
  { id: "paper", label: "Paper", icon: Wallet },
  { id: "risk", label: "Risk", icon: Calculator },
  { id: "watchlist", label: "Watchlist", icon: BookOpen },
  { id: "health", label: "Data Health", icon: Database },
] as const;

interface StrategyOverlayMarkerDTO {
  timestamp: string;
  direction: "bullish" | "bearish";
  label: string;
  text: string;
  price: number;
  status: "confirmed" | "developing";
}

interface StrategyOverlayDTO {
  strategy_id: string;
  strategy_name: string;
  category: string;
  color: string;
  status: string;
  latest_signal: {
    label: string;
    marker: string;
    status: string;
    timestamp: string | null;
    price: number | null;
  };
  lines: { id: string; label: string; color: string; points: { timestamp: string; value: number }[] }[];
  markers: StrategyOverlayMarkerDTO[];
}

interface SymbolSuggestion {
  symbol: string;
  name: string;
  market: TerminalMarket;
  exchange: string;
}

export default function TerminalPage() {
  const router = useRouter();

  const [market, setMarket] = useState<TerminalMarket>("IN");
  const [symbol, setSymbol] = useState("RELIANCE.NS");
  const [searchInput, setSearchInput] = useState("RELIANCE.NS");
  const [suggestions, setSuggestions] = useState<SymbolSuggestion[]>([]);
  const [recentSymbols, setRecentSymbols] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [timeframe, setTimeframe] = useState<TerminalTimeframe>("1d");
  const [chartType, setChartType] = useState<TerminalChartType>("candlestick");
  const [chartTheme, setChartTheme] = useState<"dark" | "light">("dark");
  const logScale = false;

  const [compareInput, setCompareInput] = useState("");
  const [compareSymbol, setCompareSymbol] = useState<string | null>(null);
  const [compareCandles, setCompareCandles] = useState<TerminalCandleDTO[]>([]);
  const showCompare = false;

  const [bottomTab, setBottomTab] = useState<(typeof BOTTOM_TABS)[number]["id"]>("scanner");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerHeight, setDrawerHeight] = useState<number>(240);
  const resizingDrawerRef = useRef(false);
  const [panelOpen, setPanelOpen] = useState(false); // Starts collapsed on mobile; auto-opened on desktop below
  const [panelWidth, setPanelWidth] = useState<number>(320);
  const resizingPanelRef = useRef(false);
  const [activeTool, setActiveTool] = useState<ActiveChartTool>("cursor");
  const [drawingsHidden, setDrawingsHidden] = useState(false);
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [role, setRole] = useState<string>("anonymous");
  const [paperOpen, setPaperOpen] = useState(false);
  const [paperSide, setPaperSide] = useState<"BUY" | "SELL">("BUY");
  const [paperScope, setPaperScope] = useState<PaperMarketScope>("IN_REPLAY");
  const [paperBalance, setPaperBalance] = useState<number | null>(null);
  const [paperCurrency, setPaperCurrency] = useState<string>("INR");
  const [inLiveAllowed, setInLiveAllowed] = useState(false);
  const [paperRefreshTick, setPaperRefreshTick] = useState(0);
  const [paperPositions, setPaperPositions] = useState<ChartPaperPosition[]>([]);

  const [candles, setCandles] = useState<TerminalCandleDTO[]>([]);
  const [currency, setCurrency] = useState("INR");
  const [source, setSource] = useState("—");
  const [apiDataState, setApiDataState] = useState<DataState>("HISTORICAL");
  const [asOf, setAsOf] = useState<string>("—");
  const [cached, setCached] = useState(false);
  const [cacheAge, setCacheAge] = useState<number | null>(null);
  const [switchedFrom, setSwitchedFrom] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [drawings, setDrawings] = useState<DrawingItem[]>([]);
  const [indicatorCatalog, setIndicatorCatalog] = useState<IndicatorCatalogItem[]>([]);
  const [selectedIndicators, setSelectedIndicators] = useState<SelectedIndicator[]>([]);
  const [indicatorResults, setIndicatorResults] = useState<Record<string, {
    available: boolean;
    name?: string;
    pane?: string;
    color?: string;
    reason?: string;
    lines?: Record<string, { timestamp: string; value: number }[]>;
    levels?: Record<string, unknown>;
  }>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [strategyCatalog, setStrategyCatalog] = useState<StrategyCatalogItem[]>([]);
  const [selectedStrategyIds, setSelectedStrategyIds] = useState<string[]>([]);
  const [strategyOverlays, setStrategyOverlays] = useState<StrategyOverlayDTO[]>([]);
  const [strategyPickerOpen, setStrategyPickerOpen] = useState(false);
  const [showPatternMarkers, setShowPatternMarkers] = useState(true);
  const [patternData, setPatternData] = useState<PatternAnalysisDTO | null>(null);
  const [intelligenceReport, setIntelligenceReport] = useState<IntelligenceReportDTO | null>(null);
  const [alerts, setAlerts] = useState<AlertItemDTO[]>([]);
  const [learnItems, setLearnItems] = useState<LearnItemDTO[]>([]);

  const supportedTFs = getSupportedTimeframes(market);

  // Open right Intelligence panel automatically on wide desktop screens only & restore saved panel/drawer sizes + recent searches + URL ?symbol=
  useEffect(() => {
    const t = setTimeout(() => {
      if (typeof window !== "undefined") {
        const savedW = Number(window.localStorage.getItem("narad_terminal_panel_w") || "0");
        if (savedW >= 240 && savedW <= 560) setPanelWidth(savedW);
        const savedH = Number(window.localStorage.getItem("narad_terminal_drawer_h") || "0");
        const maxH = Math.max(200, Math.floor(window.innerHeight * 0.7));
        if (savedH >= 140 && savedH <= maxH) setDrawerHeight(savedH);
        try {
          const rec = JSON.parse(window.localStorage.getItem("narad_terminal_recent_searches") || "[]");
          if (Array.isArray(rec)) setRecentSymbols(rec.slice(0, 6));
        } catch {
          // ignore
        }
        const sp = new URLSearchParams(window.location.search);
        const qSym = sp.get("symbol")?.trim().toUpperCase();
        const qMkt = sp.get("market")?.trim().toUpperCase();
        if (qMkt === "IN" || qMkt === "GLOBAL" || qMkt === "CRYPTO") {
          setMarket(qMkt);
        }
        if (qSym) {
          setSymbol(qSym);
          setSearchInput(qSym);
        }
        if (sp.get("paperOpen") === "1") {
          const pSide = sp.get("paperSide")?.toUpperCase();
          if (pSide === "BUY" || pSide === "SELL") setPaperSide(pSide);
          setPaperScope(qMkt === "CRYPTO" ? "CRYPTO_LIVE" : "IN_REPLAY");
          setPaperOpen(true);
        }
        if (window.innerWidth >= 1024) setPanelOpen(true);
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const handleDrawerResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    resizingDrawerRef.current = true;
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
    const startY = e.clientY;
    const startH = drawerHeight;

    const onMove = (ev: PointerEvent) => {
      if (!resizingDrawerRef.current) return;
      const maxH = Math.max(220, Math.floor(window.innerHeight * 0.7));
      const next = Math.round(Math.max(140, Math.min(maxH, startH + (startY - ev.clientY))));
      setDrawerHeight(next);
    };
    const onUp = () => {
      resizingDrawerRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDrawerHeight((h) => {
        try {
          window.localStorage.setItem("narad_terminal_drawer_h", String(h));
        } catch {
          // ignore
        }
        return h;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    resizingPanelRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: PointerEvent) => {
      if (!resizingPanelRef.current) return;
      const next = Math.round(Math.max(240, Math.min(560, window.innerWidth - ev.clientX)));
      setPanelWidth(next);
    };
    const onUp = () => {
      resizingPanelRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setPanelWidth((w) => {
        try {
          window.localStorage.setItem("narad_terminal_panel_w", String(w));
        } catch {
          // ignore
        }
        return w;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const { liveCandle, receivingTicks, wsFailed } = useBinanceLiveKline({
    enabled: market === "CRYPTO",
    market,
    symbol,
    timeframe,
  });

  const badgeState = computeDataBadgeState({
    market,
    apiState: apiDataState,
    wsReceivingLive: receivingTicks,
    cached,
  });

  const handleExit = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  // Load user role once
  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/terminal/flags`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.role) setRole(String(d.role));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Load virtual paper wallet & open positions when signed in & market scope changes
  useEffect(() => {
    if (role === "anonymous") {
      const t = setTimeout(() => setPaperPositions([]), 0);
      return () => clearTimeout(t);
    }
    let active = true;
    fetch(`${API_BASE}/terminal/paper/wallet?market_scope=${paperScope}`, { credentials: "include" })
      .then(async (r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d) return;
        setPaperBalance(Number(d.balance));
        setPaperCurrency(String(d.currency));
        setInLiveAllowed(Boolean(d.in_live_allowed));
      })
      .catch(() => {});
    fetch(`${API_BASE}/terminal/paper/positions?market_scope=${paperScope}`, { credentials: "include" })
      .then(async (r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d?.items) return;
        setPaperPositions(
          (d.items as Array<Record<string, unknown>>).map((p) => ({
            id: Number(p.id),
            symbol: String(p.symbol || "").toUpperCase(),
            qty: Number(p.qty || 0),
            lot_size: Number(p.lot_size || 1),
            instrument_type: String(p.instrument_type || "EQ"),
            avg_price: Number(p.avg_price || 0),
            currency: paperScope === "CRYPTO_LIVE" ? "USDT" : "INR",
            realized_pnl: Number(p.realized_pnl || 0),
          }))
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [role, paperScope, paperRefreshTick]);

  // Sync paperScope cleanly only when switching between Crypto & Indian markets
  const prevMarketRef = useRef<TerminalMarket>(market);
  useEffect(() => {
    if (prevMarketRef.current === market) return;
    prevMarketRef.current = market;
    const t = setTimeout(() => {
      if (market === "CRYPTO") setPaperScope("CRYPTO_LIVE");
      else if (market === "IN") setPaperScope("IN_REPLAY");
    }, 0);
    return () => clearTimeout(t);
  }, [market]);

  const activeSymbolPaperPositions = useMemo(() => {
    const curNorm = market === "CRYPTO" ? normalizeBinancePair(symbol) : symbol.trim().toUpperCase();
    return paperPositions.filter((p) => {
      const pNorm = market === "CRYPTO" ? normalizeBinancePair(p.symbol) : p.symbol.trim().toUpperCase();
      return pNorm === curNorm && p.qty > 0;
    });
  }, [paperPositions, symbol, market]);

  const activeHoldingQty = useMemo(
    () => activeSymbolPaperPositions.reduce((acc, p) => acc + p.qty, 0),
    [activeSymbolPaperPositions]
  );

  // Load candles (stable callback — supports silent background refresh so chart NEVER unmounts/flashes)
  const loadCandles = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    const { apiTimeframe, range: rangeKey } = getRequestParamsForTimeframe(timeframe);
    try {
      const res = await fetch(
        `${API_BASE}/terminal/data/candles?symbol=${encodeURIComponent(symbol)}&market=${market}&timeframe=${apiTimeframe}&range=${rangeKey}`,
        { credentials: "include" }
      );
      if (!res.ok) {
        if (!silent) {
          setError("Could not load chart data. Please check symbol or try again.");
          setCandles([]);
          setApiDataState("UNAVAILABLE");
        }
        return;
      }
      const data = await res.json();
      setCandles(data.candles || []);
      setCurrency(data.currency || (market === "IN" ? "INR" : "USD"));
      setSource(data.source || "none");
      setApiDataState((data.data_state || "UNAVAILABLE") as DataState);
      setAsOf(data.as_of || "—");
      setCached(Boolean(data.cached));
      setCacheAge(typeof data.cache_age_seconds === "number" ? data.cache_age_seconds : null);
      setSwitchedFrom(data.switched_from || null);
    } catch {
      if (!silent) {
        setError("Server waking up or unreachable. Retrying shortly.");
        setApiDataState("UNAVAILABLE");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [symbol, market, timeframe]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadCandles(false);
    }, 0);
    return () => clearTimeout(t);
  }, [loadCandles]);

  // Fallback REST polling for crypto if Binance WS fails — strictly SILENT so zoom/drawings/tools never reset
  useEffect(() => {
    if (market !== "CRYPTO" || !wsFailed) return;
    const id = setInterval(() => {
      void loadCandles(true);
    }, 30000);
    return () => clearInterval(id);
  }, [market, wsFailed, loadCandles]);

  // Load compare symbol overlay
  useEffect(() => {
    if (!compareSymbol) {
      const t = setTimeout(() => setCompareCandles([]), 0);
      return () => clearTimeout(t);
    }
    const { apiTimeframe, range: rangeKey } = getRequestParamsForTimeframe(timeframe);
    fetch(
      `${API_BASE}/terminal/data/candles?symbol=${encodeURIComponent(compareSymbol)}&market=${market}&timeframe=${apiTimeframe}&range=${rangeKey}`,
      { credentials: "include" }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCompareCandles(d?.candles || []))
      .catch(() => setCompareCandles([]));
  }, [compareSymbol, market, timeframe]);

  // Load saved drawings for logged-in users
  useEffect(() => {
    if (role === "anonymous") {
      const t = setTimeout(() => setDrawings([]), 0);
      return () => clearTimeout(t);
    }
    fetch(`${API_BASE}/terminal/data/drawings?symbol=${encodeURIComponent(symbol)}`, {
      credentials: "include",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setDrawings(d?.items || []))
      .catch(() => {});
  }, [symbol, role]);

  // Load indicator catalog once
  useEffect(() => {
    fetch(`${API_BASE}/terminal/indicators/catalog`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setIndicatorCatalog(d?.items || []))
      .catch(() => {});
  }, []);

  // Load strategy catalog (re-fetches when user role resolves so admin sees all 10 strategies)
  useEffect(() => {
    fetch(`${API_BASE}/terminal/backtest/strategies`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStrategyCatalog(d?.items || []))
      .catch(() => {});
  }, [role]);

  const hasCandles = candles.length > 0;

  // Fetch live chart strategy overlays & refresh Alerts tab with newly confirmed closed-candle signals
  useEffect(() => {
    if (selectedStrategyIds.length === 0) {
      const t = setTimeout(() => setStrategyOverlays([]), 0);
      return () => clearTimeout(t);
    }
    if (loading || !hasCandles) return;
    let active = true;
    const { apiTimeframe, range: rangeKey } = getRequestParamsForTimeframe(timeframe);
    fetch(`${API_BASE}/terminal/backtest/overlay`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol,
        market,
        timeframe: apiTimeframe,
        range: rangeKey,
        strategy_ids: selectedStrategyIds,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        setStrategyOverlays(d?.items || []);
        // Pull newly pushed closed-candle strategy alerts into Intelligence -> Alerts tab
        fetch(`${API_BASE}/terminal/intelligence/alerts?limit=20`, { credentials: "include" })
          .then((ar) => (ar.ok ? ar.json() : null))
          .then((ad) => {
            if (active && ad?.items) setAlerts(ad.items);
          })
          .catch(() => {});
      })
      .catch(() => {
        if (active) setStrategyOverlays([]);
      });
    return () => {
      active = false;
    };
  }, [symbol, market, timeframe, selectedStrategyIds, loading, hasCandles]);

  // Load Intelligence, Alerts, and Patterns sequentially after candles load (avoids hammering providers)
  useEffect(() => {
    if (loading || !hasCandles) return;
    let active = true;
    const { apiTimeframe, range: rangeKey } = getRequestParamsForTimeframe(timeframe);

    fetch(
      `${API_BASE}/terminal/intelligence/analyze?symbol=${encodeURIComponent(symbol)}&market=${market}&timeframe=${apiTimeframe}&range=${rangeKey}`,
      { credentials: "include" }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active) setIntelligenceReport(d || null);
      })
      .catch(() => {
        if (active) setIntelligenceReport(null);
      });

    fetch(`${API_BASE}/terminal/intelligence/alerts?limit=15`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active) setAlerts(d?.items || []);
      })
      .catch(() => {
        if (active) setAlerts([]);
      });

    if (role !== "anonymous") {
      fetch(
        `${API_BASE}/terminal/patterns/analyze?symbol=${encodeURIComponent(symbol)}&market=${market}&timeframe=${apiTimeframe}&range=${rangeKey}`,
        { credentials: "include" }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (active) setPatternData(d || null);
        })
        .catch(() => {
          if (active) setPatternData(null);
        });
    } else {
      setTimeout(() => {
        if (active) setPatternData(null);
      }, 0);
    }

    return () => {
      active = false;
    };
  }, [symbol, market, timeframe, loading, hasCandles, role]);

  useEffect(() => {
    fetch(`${API_BASE}/terminal/intelligence/learn`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setLearnItems(d?.items || []))
      .catch(() => setLearnItems([]));
  }, []);

  // Compute selected indicators from backend
  useEffect(() => {
    if (selectedIndicators.length === 0) {
      const t = setTimeout(() => setIndicatorResults({}), 0);
      return () => clearTimeout(t);
    }
    const { apiTimeframe, range: rangeKey } = getRequestParamsForTimeframe(timeframe);
    fetch(`${API_BASE}/terminal/indicators/compute`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol,
        market,
        timeframe: apiTimeframe,
        range: rangeKey,
        indicators: selectedIndicators,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setIndicatorResults(d?.results || {}))
      .catch(() => setIndicatorResults({}));
  }, [symbol, market, timeframe, selectedIndicators]);

  // Symbol autocomplete
  useEffect(() => {
    const q = searchInput.trim();
    if (!showSuggestions) return;
    const t = setTimeout(() => {
      fetch(`${API_BASE}/terminal/data/symbols?q=${encodeURIComponent(q)}&market=${market}&limit=8`, {
        credentials: "include",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setSuggestions(d?.items || []))
        .catch(() => setSuggestions([]));
    }, 180);
    return () => clearTimeout(t);
  }, [searchInput, market, showSuggestions]);

  const handleToggleIndicator = (item: IndicatorCatalogItem) => {
    setSelectedIndicators((prev) => {
      if (prev.some((s) => s.id === item.id)) {
        return prev.filter((s) => s.id !== item.id);
      }
      return [...prev, { id: item.id, params: { ...item.default_params } }];
    });
  };

  const handleUpdateIndicatorParam = (id: string, key: string, value: number) => {
    setSelectedIndicators((prev) =>
      prev.map((s) => (s.id === id ? { ...s, params: { ...s.params, [key]: value } } : s))
    );
  };

  const handleToggleStrategy = (id: string) => {
    setSelectedStrategyIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  };

  const { mainOverlays, separatePanes } = useMemo(() => {
    const main: OverlaySeriesInput[] = [];
    const sep: { id: string; title: string; lines: { key: string; color: string; points: { timestamp: string; value: number }[] }[] }[] = [];
    const PALETTE = ["#F5B942", "#60A5FA", "#34D399", "#F472B6", "#A78BFA", "#38BDF8"];
    for (const [id, res] of Object.entries(indicatorResults)) {
      if (!res?.available || !res.lines) continue;
      const entries = Object.entries(res.lines);
      if (res.pane === "main") {
        entries.forEach(([lineKey, pts], idx) => {
          main.push({
            id: `${id}-${lineKey}`,
            label: `${id.toUpperCase()}:${lineKey}`,
            color: idx === 0 && res.color ? res.color : PALETTE[idx % PALETTE.length],
            pane: "main",
            points: pts,
          });
        });
      } else if (res.pane === "separate") {
        sep.push({
          id,
          title: res.name || id.toUpperCase(),
          lines: entries.map(([lineKey, pts], idx) => ({
            key: lineKey,
            color: idx === 0 && res.color ? res.color : PALETTE[idx % PALETTE.length],
            points: pts,
          })),
        });
      }
    }
    for (const ov of strategyOverlays) {
      for (const ln of ov.lines || []) {
        main.push({
          id: `strat-${ln.id}`,
          label: ln.label,
          color: ln.color,
          pane: "main",
          points: ln.points,
        });
      }
    }
    return { mainOverlays: main, separatePanes: sep };
  }, [indicatorResults, strategyOverlays]);

  const activeStrategyBadges = useMemo<ActiveStrategyBadge[]>(() => {
    return strategyOverlays.map((ov) => ({
      id: ov.strategy_id,
      name: ov.strategy_name.split(" (")[0],
      label: ov.latest_signal?.label || "Neutral",
      marker: ov.latest_signal?.marker || "–",
      status: ov.latest_signal?.status || "neutral",
      color: ov.color || "#F5B942",
    }));
  }, [strategyOverlays]);

  const chartMarkers = useMemo<ChartMarkerInput[]>(() => {
    const out: ChartMarkerInput[] = [];
    for (const ov of strategyOverlays) {
      for (const m of ov.markers || []) {
        const isDev = m.status === "developing";
        out.push({
          timestamp: m.timestamp,
          position: m.direction === "bullish" ? "belowBar" : "aboveBar",
          color: isDev ? "#F5B942" : m.direction === "bullish" ? "#34D399" : "#F87171",
          shape: m.direction === "bullish" ? "arrowUp" : "arrowDown",
          text: m.text,
        });
      }
    }
    if (showPatternMarkers && patternData?.candlestick_patterns?.length) {
      // Strictly show ONLY major high-impact reversal candles (Hammer, Shooting Star, Engulfing, Morning/Evening Star)
      // Spaced at least 6 bars apart, max 6 labels, skipping invalidated/minor noise candles (e.g. Marubozu, Black Crows).
      const MAJOR_LABELS: Record<string, string> = {
        Hammer: "Hammer",
        "Shooting Star": "Shooting Star",
        "Bullish Engulfing": "Bull Engulf",
        "Bearish Engulfing": "Bear Engulf",
        "Morning Star": "Morning Star",
        "Evening Star": "Evening Star",
      };
      const candidates = [...patternData.candlestick_patterns]
        .filter((cs) => (cs.is_major ?? Boolean(MAJOR_LABELS[cs.pattern])) && cs.status !== "invalidated" && Boolean(MAJOR_LABELS[cs.pattern]))
        .reverse();
      const kept: typeof candidates = [];
      for (const cs of candidates) {
        if (kept.length >= 6) break;
        const idx = typeof cs.index === "number" ? cs.index : null;
        if (idx !== null && kept.some((k) => typeof k.index === "number" && Math.abs(k.index - idx) < 6)) {
          continue;
        }
        kept.push(cs);
      }
      for (const cs of kept.reverse()) {
        const isDev = cs.status === "developing";
        const arrow = cs.direction === "bullish" ? "▲" : cs.direction === "bearish" ? "▼" : "–";
        const shortName = MAJOR_LABELS[cs.pattern] || cs.pattern;
        out.push({
          timestamp: cs.timestamp,
          position: cs.direction === "bullish" ? "belowBar" : "aboveBar",
          color: isDev
            ? "#F5B942"
            : cs.direction === "bullish"
            ? "#34D399"
            : cs.direction === "bearish"
            ? "#F87171"
            : "#94A3B8",
          shape: cs.direction === "bullish" ? "arrowUp" : cs.direction === "bearish" ? "arrowDown" : "circle",
          text: `${arrow} ${shortName}${isDev ? " (dev)" : ""}`,
        });
      }
    }
    return out;
  }, [strategyOverlays, patternData, showPatternMarkers]);

  const handleAddDrawing = async (d: DrawingItem) => {
    setDrawings((prev) => [...prev, d]);
    if (role === "anonymous") return;
    try {
      const res = await fetch(`${API_BASE}/terminal/data/drawings`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, market, timeframe, tool: d.tool, payload: d.payload }),
      });
      if (res.ok) {
        const saved = await res.json();
        setDrawings((prev) => [...prev.slice(0, -1), saved]);
      }
    } catch {
      // Keep local drawing visible safely
    }
  };

  const handleUpdateDrawing = (index: number, next: DrawingItem) => {
    setDrawings((prev) => prev.map((item, i) => (i === index ? next : item)));
    if (role !== "anonymous" && typeof next.id === "number") {
      fetch(`${API_BASE}/terminal/data/drawings/${next.id}`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: next.payload }),
      }).catch(() => {});
    }
  };

  const handleDeleteDrawing = (index: number) => {
    const target = drawings[index];
    setDrawings((prev) => prev.filter((_, i) => i !== index));
    if (role !== "anonymous" && target && typeof target.id === "number") {
      fetch(`${API_BASE}/terminal/data/drawings/${target.id}`, {
        method: "DELETE",
        credentials: "include",
      }).catch(() => {});
    }
  };

  const handleDuplicateDrawing = (index: number) => {
    const src = drawings[index];
    if (!src) return;
    const shifted: DrawingItem["payload"] = { ...src.payload };
    if (typeof shifted.x1 === "number") shifted.x1 = Math.min(0.95, shifted.x1 + 0.03);
    if (typeof shifted.y1 === "number") shifted.y1 = Math.min(0.95, shifted.y1 + 0.03);
    if (typeof shifted.x2 === "number") shifted.x2 = Math.min(0.98, shifted.x2 + 0.03);
    if (typeof shifted.y2 === "number") shifted.y2 = Math.min(0.98, shifted.y2 + 0.03);
    void handleAddDrawing({ tool: src.tool, payload: shifted });
  };

  const handleUndoDrawing = async () => {
    const last = drawings[drawings.length - 1];
    if (!last) return;
    setDrawings((prev) => prev.slice(0, -1));
    if (role !== "anonymous" && typeof last.id === "number") {
      fetch(`${API_BASE}/terminal/data/drawings/${last.id}`, {
        method: "DELETE",
        credentials: "include",
      }).catch(() => {});
    }
  };

  const handleClearDrawings = async () => {
    const toDelete = drawings.filter((d) => typeof d.id === "number");
    setDrawings([]);
    if (role === "anonymous") return;
    await Promise.all(
      toDelete.map((d) =>
        fetch(`${API_BASE}/terminal/data/drawings/${d.id}`, {
          method: "DELETE",
          credentials: "include",
        }).catch(() => {})
      )
    );
  };

  // Also allow quick typing -> clicking "Load" or pressing Enter cleanly resolves NIFTY/BANKNIFTY
  const commitSearchSymbol = (raw: string, nextMarket?: TerminalMarket) => {
    const clean = raw.trim().toUpperCase();
    if (!clean) return;
    if (nextMarket && nextMarket !== market) {
      setMarket(nextMarket);
      const nextTFs = getSupportedTimeframes(nextMarket);
      if (!nextTFs.includes(timeframe)) setTimeframe("1d");
    }
    setError(null);
    setSymbol(clean);
    setSearchInput(clean);
    setShowSuggestions(false);
    setRecentSymbols((prev) => {
      const next = [clean, ...prev.filter((x) => x !== clean)].slice(0, 6);
      try {
        window.localStorage.setItem("narad_terminal_recent_searches", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSelectFromExplorer = (item: ExplorerInstrument) => {
    setMarket(item.market);
    setError(null);
    setSymbol(item.symbol);
    setSearchInput(item.symbol);
    setCompareSymbol(null);
    setCompareInput("");
    const nextTFs = getSupportedTimeframes(item.market);
    if (!nextTFs.includes(timeframe)) setTimeframe("1d");
  };

  // Update search handler on form submit
  const badgeStyle =
    badgeState === "LIVE"
      ? "border-[#34D399]/40 bg-[#34D399]/15 text-[#34D399]"
      : badgeState === "DELAYED"
      ? "border-[#F5B942]/40 bg-[#F5B942]/15 text-[#F5B942]"
      : badgeState === "UNAVAILABLE"
      ? "border-[#F87171]/40 bg-[#F87171]/15 text-[#F87171]"
      : "border-slate-600 bg-slate-800 text-[#94A3B8]";

  return (
    <div className="flex h-[100dvh] w-full max-w-full flex-col overflow-hidden bg-[#0B1220] text-slate-100">
      <ServerWakingBanner onReady={loadCandles} />

      {/* Responsive Header: 2 neat compact rows on mobile/tablet, balanced single-row TradingView bar on laptop/desktop */}
      <header className="shrink-0 border-b border-slate-800 bg-[#0F172A] px-2 py-1 xl:flex xl:h-12 xl:items-center xl:gap-2 xl:py-0">
        {/* Row 1 (mobile/tablet): Back · Search · Badge · Admin · Intelligence */}
        <div className="flex items-center justify-between gap-1.5 xl:shrink-0 xl:justify-start">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleExit}
              aria-label="Exit Terminal and go back"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-[#131C2E] px-2 text-xs font-semibold text-slate-200 hover:border-[#F5B942]/60 hover:text-white xl:h-9 xl:px-2.5"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#F5B942]" aria-hidden="true" />
              <span className="hidden sm:inline">Back</span>
            </button>

            <div className="relative min-w-0">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitSearchSymbol(searchInput);
                }}
                className="flex h-8 items-center rounded-lg border border-slate-700 bg-[#131C2E] px-2 xl:h-9 xl:px-2.5"
              >
                <Search className="mr-1 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <input
                  type="text"
                  value={searchInput}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                  onChange={(e) => {
                    setSearchInput(e.target.value.toUpperCase());
                    setShowSuggestions(true);
                  }}
                  aria-label="Terminal symbol search"
                  placeholder="Search..."
                  className="w-20 bg-transparent text-xs font-bold text-white placeholder:text-slate-400 focus:outline-none sm:w-28 xl:w-28 2xl:w-32"
                />
              </form>
              {showSuggestions && (suggestions.length > 0 || recentSymbols.length > 0) && (
                <div className="fixed left-2 right-2 top-12 z-50 max-h-72 overflow-auto rounded-xl border border-slate-700 bg-[#131C2E] p-1.5 shadow-2xl sm:left-12 sm:right-auto sm:w-64">
                  {recentSymbols.length > 0 && (
                    <div className="mb-1 border-b border-slate-800 pb-1.5">
                      <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Recent searches
                      </p>
                      <div className="flex flex-wrap gap-1 px-1.5">
                        {recentSymbols.map((rs) => (
                          <button
                            key={rs}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              commitSearchSymbol(rs);
                            }}
                            className="rounded-md border border-slate-700 bg-[#0B1220] px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-[#F5B942]/60 hover:text-[#F5B942]"
                          >
                            {rs}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {suggestions.length > 0 && (
                    <ul>
                      {suggestions.map((s) => (
                        <li key={`${s.market}-${s.symbol}`}>
                          <button
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              commitSearchSymbol(s.symbol, s.market);
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-800"
                          >
                            <span className="font-semibold text-white">{s.symbol}</span>
                            <span className="ml-2 truncate text-slate-400">{s.name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Mobile/Tablet compact right action icons */}
          <div className="flex shrink-0 items-center gap-1 xl:hidden">
            <span className={`hidden h-7 items-center whitespace-nowrap rounded-full border px-2 text-[10px] font-bold sm:inline-flex ${badgeStyle}`}>
              {badgeState}
            </span>
            <span
              title={`${badgeState} · ${source}`}
              className={`inline-flex h-2.5 w-2.5 rounded-full sm:hidden ${
                badgeState === "LIVE"
                  ? "bg-[#34D399]"
                  : badgeState === "DELAYED"
                  ? "bg-[#F5B942]"
                  : badgeState === "UNAVAILABLE"
                  ? "bg-[#F87171]"
                  : "bg-slate-400"
              }`}
            />
            {role === "admin" && (
              <Link
                href="/admin/terminal"
                aria-label="Admin console"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#F5B942]/50 bg-[#131C2E] text-[#F5B942]"
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setPanelOpen((v) => {
                  const next = !v;
                  if (next) setPaperOpen(false);
                  return next;
                });
              }}
              aria-label={panelOpen ? "Hide Intelligence panel" : "Show Intelligence panel"}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold ${
                panelOpen ? "border-[#F5B942]/50 bg-[#F5B942]/15 text-[#F5B942]" : "border-slate-700 bg-[#131C2E] text-slate-200"
              }`}
            >
              {panelOpen ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">AI</span>
            </button>
          </div>
        </div>

        {/* Row 2 (mobile/tablet scrollable strip) -> inline on xl desktop */}
        <div className="no-scrollbar mt-1 flex items-center gap-1 overflow-x-auto border-t border-slate-800/70 pt-1 xl:mt-0 xl:border-t-0 xl:pt-0 xl:gap-1.5">
          {/* Compact Timeframe Dropdown */}
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value as TerminalTimeframe)}
            aria-label="Timeframe selector"
            className="h-8 w-[64px] shrink-0 rounded-lg border border-slate-700 bg-[#131C2E] px-1.5 text-[11px] font-bold text-white tabular-nums focus:outline-none xl:h-9"
          >
            {supportedTFs.map((tf) => (
              <option key={tf} value={tf}>
                {TIMEFRAME_LABELS[tf]}
              </option>
            ))}
          </select>

          {/* Snug Chart Type Dropdown */}
          <select
            value={chartType}
            onChange={(e) => setChartType(e.target.value as TerminalChartType)}
            aria-label="Chart type"
            className="h-8 w-[88px] shrink-0 rounded-lg border border-slate-700 bg-[#131C2E] px-1.5 text-[11px] font-semibold text-white focus:outline-none xl:h-9"
          >
            {CHART_TYPES.map((ct) => (
              <option key={ct.id} value={ct.id}>
                {ct.label}
              </option>
            ))}
          </select>

          <Link
            href="/paper"
            title="Open full Paper Trading Hub panel"
            className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#F5B942]/50 bg-[#F5B942]/10 px-2 text-[11px] font-semibold text-[#F5B942] transition hover:bg-[#F5B942]/20 xl:h-9 xl:px-2.5"
          >
            <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Paper Trading Panel</span>
          </Link>

          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-[#131C2E] px-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 xl:h-9 xl:px-2.5"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#F5B942]" aria-hidden="true" />
            <span>Indicators{selectedIndicators.length > 0 ? ` (${selectedIndicators.length})` : ""}</span>
          </button>

          <button
            type="button"
            onClick={() => setStrategyPickerOpen(true)}
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition xl:h-9 xl:px-2.5 ${
              selectedStrategyIds.length > 0
                ? "border-[#F5B942]/60 bg-[#F5B942]/15 text-[#F5B942]"
                : "border-slate-700 bg-[#131C2E] text-slate-200 hover:bg-slate-800"
            }`}
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Strategies{selectedStrategyIds.length > 0 ? ` (${selectedStrategyIds.length})` : ""}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPatternMarkers((v) => !v)}
            aria-pressed={showPatternMarkers}
            title="Show or hide only major reversal candle names (Hammer, Shooting Star, Engulfing, Morning/Evening Star) on chart"
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition xl:h-9 xl:px-2.5 ${
              showPatternMarkers
                ? "border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399]"
                : "border-slate-700 bg-[#131C2E] text-slate-300 hover:bg-slate-800"
            }`}
          >
            <CandlestickChart className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Key Candles</span>
          </button>

          <button
            type="button"
            onClick={() => setChartTheme((t) => (t === "dark" ? "light" : "dark"))}
            aria-label="Toggle chart theme"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-[#131C2E] text-slate-300 xl:hidden"
          >
            {chartTheme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Right controls (laptop/desktop xl+) */}
        <div className="hidden shrink-0 items-center gap-1.5 xl:ml-auto xl:flex">
          {role !== "anonymous" && paperBalance !== null && (
            <button
              type="button"
              onClick={() => {
                setBottomTab("paper");
                setDrawerOpen(true);
                setPaperScope(market === "CRYPTO" ? "CRYPTO_LIVE" : "IN_REPLAY");
                setPaperOpen(true);
              }}
              title="Virtual paper trading balance (education only)"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[#F5B942]/45 bg-[#F5B942]/10 px-2.5 text-[10px] font-bold text-[#F5B942] tabular-nums hover:bg-[#F5B942]/20"
            >
              <Wallet className="h-3 w-3" aria-hidden="true" />
              <span>
                {paperCurrency === "INR" ? "₹" : ""}
                {paperBalance.toLocaleString(paperCurrency === "INR" ? "en-IN" : "en-US", { maximumFractionDigits: 2 })}
                {paperCurrency !== "INR" ? ` ${paperCurrency}` : ""}
              </span>
            </button>
          )}
          <span
            title={`${badgeState} · ${source}${cached && cacheAge !== null ? ` (${cacheAge}s)` : ""}`}
            className={`inline-flex h-7 items-center whitespace-nowrap rounded-full border px-2 text-[10px] font-bold 2xl:px-2.5 ${badgeStyle}`}
          >
            {badgeState}
            <span className="hidden 2xl:inline">
              &nbsp;· {source}
              {cached && cacheAge !== null ? ` (${cacheAge}s)` : ""}
            </span>
          </span>

          <button
            type="button"
            onClick={() => setChartTheme((t) => (t === "dark" ? "light" : "dark"))}
            aria-label="Toggle chart theme"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-[#131C2E] text-slate-300 hover:bg-slate-800"
          >
            {chartTheme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          {role === "admin" && (
            <Link
              href="/admin/terminal"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#F5B942]/50 bg-[#131C2E] px-2.5 text-[11px] font-semibold text-[#F5B942] hover:bg-slate-800"
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden 2xl:inline">Admin</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => {
              setPanelOpen((v) => {
                const next = !v;
                if (next) setPaperOpen(false);
                return next;
              });
            }}
            aria-label={panelOpen ? "Hide Intelligence panel" : "Show Intelligence panel"}
            className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
              panelOpen ? "border-[#F5B942]/50 bg-[#F5B942]/15 text-[#F5B942]" : "border-slate-700 bg-[#131C2E] text-slate-200 hover:bg-slate-800"
            }`}
          >
            {panelOpen ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
            <span className="hidden 2xl:inline">Intelligence</span>
          </button>
        </div>
      </header>

      {/* Optional compact compare overlay bar */}
      {showCompare && (
        <div className="flex shrink-0 items-center gap-2 border-b border-slate-800 bg-[#131C2E] px-3 py-1.5 text-xs">
          <GitCompare className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setCompareSymbol(compareInput.trim().toUpperCase() || null);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={compareInput}
              onChange={(e) => setCompareInput(e.target.value.toUpperCase())}
              placeholder="Compare symbol (e.g. TCS.NS)"
              className="h-7 w-44 rounded border border-slate-700 bg-[#0B1220] px-2 text-xs text-white"
            />
            <button type="submit" className="h-7 rounded bg-[#F5B942] px-2.5 font-semibold text-[#0B1220]">
              Overlay
            </button>
            {compareSymbol && (
              <button
                type="button"
                onClick={() => {
                  setCompareSymbol(null);
                  setCompareInput("");
                }}
                className="text-[#F87171] hover:underline"
              >
                Clear ({compareSymbol})
              </button>
            )}
          </form>
        </div>
      )}

      {/* Main full-viewport workspace */}
      <div className="relative flex flex-1 min-h-0 flex-col overflow-hidden sm:flex-row">
        {/* TradingView-style slide/flyout drawing toolbar */}
        <DrawingToolbar
          activeTool={activeTool}
          onSelectTool={setActiveTool}
          drawingsCount={drawings.length}
          drawingsHidden={drawingsHidden}
          onToggleHideAll={() => setDrawingsHidden((v) => !v)}
          onUndo={() => void handleUndoDrawing()}
          onClearAll={() => void handleClearDrawings()}
          explorerOpen={explorerOpen}
          onToggleExplorer={() => setExplorerOpen((v) => !v)}
        />

        {/* TradingView-style categorized Markets & Options Explorer drawer */}
        <MarketsExplorer
          open={explorerOpen}
          activeSymbol={symbol}
          onSelectInstrument={handleSelectFromExplorer}
          onClose={() => setExplorerOpen(false)}
        />

        {/* Center chart filling 100% remaining viewport */}
        <section className="flex flex-1 min-w-0 min-h-0 flex-col p-1.5">
          <div className="flex-1 min-h-0 w-full">
            <TerminalChart
              symbol={symbol}
              currency={currency}
              timeframe={timeframe}
              candles={candles}
              liveCandle={liveCandle}
              compareSymbol={compareSymbol}
              compareCandles={compareCandles}
              chartType={chartType}
              theme={chartTheme}
              logScale={logScale}
              activeTool={activeTool}
              drawings={drawings}
              drawingsHidden={drawingsHidden}
              onAddDrawing={(d) => void handleAddDrawing(d)}
              onUpdateDrawing={handleUpdateDrawing}
              onDeleteDrawing={handleDeleteDrawing}
              onDuplicateDrawing={handleDuplicateDrawing}
              onToolDone={() => setActiveTool("cursor")}
              indicatorOverlays={mainOverlays}
              markers={chartMarkers}
              activeStrategyBadges={activeStrategyBadges}
              paperPositions={activeSymbolPaperPositions}
              onRemoveStrategy={(id) => setSelectedStrategyIds((prev) => prev.filter((x) => x !== id))}
              onOpenPaperOrder={(side) => {
                setPaperScope(market === "CRYPTO" ? "CRYPTO_LIVE" : "IN_REPLAY");
                setPaperSide(side);
                setPaperOpen(true);
              }}
              loading={loading}
              error={error}
            />
          </div>
          {separatePanes.length > 0 && (
            <div className="max-h-44 shrink-0 overflow-y-auto">
              {separatePanes.map((pane) => (
                <IndicatorPaneChart
                  key={pane.id}
                  title={pane.title}
                  lines={pane.lines}
                  theme={chartTheme}
                  height={120}
                />
              ))}
            </div>
          )}
        </section>

        {/* Docked Paper Order Panel (swaps cleanly with Intelligence — ZERO overlap!) */}
        <PaperOrderPanel
          open={paperOpen}
          initialSide={paperSide}
          symbol={symbol}
          market={market}
          inLiveAllowed={inLiveAllowed}
          signedIn={role !== "anonymous"}
          walletBalance={paperBalance}
          walletCurrency={paperCurrency}
          holdingQty={activeHoldingQty}
          marketScope={paperScope}
          onScopeChange={setPaperScope}
          onOrderPlaced={() => setPaperRefreshTick((v) => v + 1)}
          onClose={() => setPaperOpen(false)}
        />

        {/* Right Intelligence panel (side-by-side next to PaperOrderPanel on 2xl+, clean swap on smaller screens — ZERO overlap!) */}
        {panelOpen && (
          <>
            {!paperOpen && (
              <button
                type="button"
                aria-label="Close Intelligence overlay"
                onClick={() => setPanelOpen(false)}
                className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[1px] lg:hidden"
              />
            )}
            {/* Drag-to-resize handle on desktop */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize Intelligence panel (double-click to reset)"
              title="Drag to resize · Double-click to reset"
              onPointerDown={handleResizeStart}
              onDoubleClick={() => {
                setPanelWidth(320);
                try {
                  window.localStorage.setItem("narad_terminal_panel_w", "320");
                } catch {
                  // ignore
                }
              }}
              className={`group w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-slate-800/80 transition hover:bg-[#F5B942]/70 active:bg-[#F5B942] ${
                paperOpen ? "hidden 2xl:flex" : "hidden lg:flex"
              }`}
            >
              <span className="h-10 w-0.5 rounded-full bg-slate-500 group-hover:bg-[#0B1220]" />
            </div>
            <aside
              aria-label="Narad Muni Intelligence"
              style={{ "--panel-w": `${panelWidth}px` } as React.CSSProperties}
              className={`fixed inset-y-0 right-0 z-40 w-[88vw] max-w-[360px] flex-col border-l border-slate-800 bg-[#0F172A] shadow-2xl lg:static lg:z-auto lg:max-w-none lg:w-[var(--panel-w)] lg:shadow-none ${
                paperOpen ? "hidden 2xl:flex" : "flex"
              }`}
            >
              <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-800 px-3">
                <h2 className="flex items-center gap-2 text-xs font-bold tracking-wide text-slate-100">
                  <Image
                    src="/logo-circle.png"
                    alt="Naradmuni logo"
                    width={22}
                    height={22}
                    className="h-5.5 w-5.5 shrink-0 rounded-full object-cover ring-1 ring-[#F5B942]/70"
                  />
                  <span className="flex items-baseline gap-1.5">
                    <span className="text-[14px] font-bold tracking-normal text-[#F5B942]">नारद मुनी</span>
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-200">
                      Intelligence
                    </span>
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  aria-label="Close Intelligence panel"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-3">
                <IntelligencePanel report={intelligenceReport} alerts={alerts} learnItems={learnItems} />
                <PatternsSummary data={patternData} />
                <p className="text-[10px] leading-relaxed text-slate-500">{DISCLAIMER}</p>
              </div>
            </aside>
          </>
        )}
      </div>

      {/* Collapsible & drag-resizable bottom drawer */}
      <footer className="shrink-0 border-t border-slate-800 bg-[#0F172A]">
        {drawerOpen && (
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize bottom drawer (double-click to reset)"
            title="Drag up/down to resize · Double-click to reset"
            onPointerDown={handleDrawerResizeStart}
            onDoubleClick={() => {
              setDrawerHeight(240);
              try {
                window.localStorage.setItem("narad_terminal_drawer_h", "240");
              } catch {
                // ignore
              }
            }}
            className="group flex h-2.5 w-full touch-none cursor-row-resize items-center justify-center bg-slate-900/90 transition hover:bg-[#F5B942]/60 active:bg-[#F5B942] sm:h-2"
          >
            <span className="h-0.5 w-12 rounded-full bg-slate-500 group-hover:bg-[#0B1220]" />
          </div>
        )}
        <div className="flex h-9 items-center justify-between gap-2 px-2">
          <div className="no-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto" role="tablist" aria-label="Terminal tools">
            {BOTTOM_TABS.filter((tab) => tab.id !== "health" || role === "admin").map(({ id, label, icon: Icon }) => {
              const active = drawerOpen && bottomTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (drawerOpen && bottomTab === id) {
                      setDrawerOpen(false);
                    } else {
                      setBottomTab(id);
                      setDrawerOpen(true);
                      if (id === "paper") {
                        setPaperScope(market === "CRYPTO" ? "CRYPTO_LIVE" : "IN_REPLAY");
                        setPaperOpen(true);
                      }
                    }
                  }}
                  className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold transition ${
                    active ? "bg-[#F5B942] text-[#0B1220]" : "text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              title={drawerOpen ? "Collapse drawer" : "Expand drawer"}
              aria-label={drawerOpen ? "Collapse bottom drawer" : "Expand bottom drawer"}
              className="ml-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-700 bg-[#131C2E] text-[#F5B942] hover:bg-slate-800"
            >
              {drawerOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </button>
          </div>

          <div className="hidden shrink-0 items-center gap-2 text-[10px] text-slate-400 lg:flex">
            <span className="hidden xl:inline tabular-nums">
              As of: {asOf} {switchedFrom ? `(fallback from ${switchedFrom})` : ""}
            </span>
            <span>Not SEBI advice · Educational signal only</span>
          </div>
        </div>

        {drawerOpen && (
          <div
            style={{ height: drawerHeight }}
            className="overflow-y-auto border-t border-slate-800 bg-[#131C2E] p-2"
          >
            {bottomTab === "backtest" && (
              <BacktestPanelTerminal
                symbol={symbol}
                market={market}
                timeframe={getRequestParamsForTimeframe(timeframe).apiTimeframe as TerminalTimeframe}
              />
            )}
            {bottomTab === "paper" && (
              <PaperBottomTab
                marketScope={paperScope}
                signedIn={role !== "anonymous"}
                refreshToken={paperRefreshTick}
                liveSymbol={market === "CRYPTO" ? normalizeBinancePair(symbol) : symbol.trim().toUpperCase()}
                livePrice={liveCandle?.close ?? (candles.length > 0 ? candles[candles.length - 1].close : null)}
                onWalletChange={(bal, curr) => {
                  setPaperBalance(bal);
                  setPaperCurrency(curr);
                }}
                onPositionChanged={() => setPaperRefreshTick((v) => v + 1)}
                onOpenOrderPanel={(side) => {
                  setPaperScope(market === "CRYPTO" ? "CRYPTO_LIVE" : "IN_REPLAY");
                  setPaperSide(side);
                  setPaperOpen(true);
                }}
              />
            )}
            {bottomTab === "risk" && <RiskCalculatorTab />}
            {bottomTab === "scanner" && (
              <ScannerTab
                market={market}
                timeframe={getRequestParamsForTimeframe(timeframe).apiTimeframe as TerminalTimeframe}
                onSelectSymbol={(sym) => {
                  setSymbol(sym);
                  setSearchInput(sym);
                }}
              />
            )}
            {bottomTab === "watchlist" && <WatchlistLinkTab />}
            {bottomTab === "health" && role === "admin" && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs text-slate-300">
                <span>Inspect provider health, rate budgets, circuit cooldowns, and failover history.</span>
                <Link
                  href="/terminal/data-health"
                  className="inline-flex min-h-[36px] items-center rounded-lg border border-[#F5B942]/40 bg-[#0B1220] px-3 font-semibold text-[#F5B942] hover:bg-slate-800"
                >
                  Open Data Health Page
                </Link>
              </div>
            )}
          </div>
        )}
      </footer>

      {pickerOpen && (
        <IndicatorPicker
          catalog={indicatorCatalog}
          selected={selectedIndicators}
          onToggle={handleToggleIndicator}
          onUpdateParam={handleUpdateIndicatorParam}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {strategyPickerOpen && (
        <StrategyPicker
          catalog={strategyCatalog}
          selectedIds={selectedStrategyIds}
          disclaimer={DISCLAIMER}
          onToggle={handleToggleStrategy}
          onClearAll={() => setSelectedStrategyIds([])}
          onClose={() => setStrategyPickerOpen(false)}
        />
      )}
    </div>
  );
}
