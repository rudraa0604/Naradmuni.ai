"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Compass,
  FileText,
  HelpCircle,
  LayoutDashboard,
  Newspaper,
  Settings,
  Shield,
  ShieldAlert,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { BriefingTab, TodayTab } from "@/components/admin/AdminBriefingAndToday";
import { Board52WTab, LearnTab, NewsTab, PatternsTab, StrategiesTab, TrackRecordTab } from "@/components/admin/AdminResearchTabs";
import { AlertsTab, ControlsTab, HealthTab, PaperWindowTab } from "@/components/admin/AdminTradingAndSystemTabs";
import { ADM_DISCLAIMER, API_BASE, type AdmTabId } from "@/components/admin/types";

const SIDEBAR_GROUPS: { label: string; items: { id: AdmTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] }[] = [
  {
    label: "Daily",
    items: [
      { id: "today", label: "Today", icon: LayoutDashboard },
      { id: "briefing", label: "Briefing", icon: FileText },
      { id: "board52w", label: "52-Week", icon: TrendingUp },
      { id: "track", label: "Track Record", icon: BarChart3 },
    ],
  },
  {
    label: "Research",
    items: [
      { id: "news", label: "News", icon: Newspaper },
      { id: "patterns", label: "Pattern Lab", icon: Activity },
      { id: "strategies", label: "Strategies", icon: Compass },
      { id: "learn", label: "Learn", icon: BookOpen },
    ],
  },
  {
    label: "Trading",
    items: [
      { id: "paper", label: "Paper Trading", icon: Wallet },
      { id: "alerts", label: "Watchlists & Alerts", icon: Bell },
    ],
  },
  {
    label: "Admin",
    items: [
      { id: "health", label: "System Health", icon: Shield },
      { id: "controls", label: "Controls", icon: Settings },
    ],
  },
];

const TOUR_STEPS = [
  "Step 1/5: Open Today each morning for market countdown, locked candidate summary, and alerts.",
  "Step 2/5: Open Briefing to inspect setups, overnight catalysts, intraday 15m option CE/PE study, and lock today's list.",
  "Step 3/5: Click 'Send to paper terminal' on any card — trades execute only inside the existing virtual terminal engine.",
  "Step 4/5: Check Track Record after 16:30 IST to see honest 1D / 3D / 5D outcomes vs Nifty 50.",
  "Step 5/5: Use System Health to run any job manually or verify free cron & data provider status.",
];

export default function AdminDashboardPage() {
  const [tab, setTab] = useState<AdmTabId>("today");
  const [notFoundGate, setNotFoundGate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [horizon, setHorizon] = useState(1);
  const [showTour, setShowTour] = useState(false);
  const [tourIdx, setTourIdx] = useState(0);

  const [todayData, setTodayData] = useState<Record<string, unknown> | null>(null);
  const [briefingData, setBriefingData] = useState<Record<string, unknown> | null>(null);
  const [board52Data, setBoard52Data] = useState<Record<string, unknown> | null>(null);
  const [trackData, setTrackData] = useState<Record<string, unknown> | null>(null);
  const [newsData, setNewsData] = useState<Record<string, unknown> | null>(null);
  const [patternsData, setPatternsData] = useState<Record<string, unknown> | null>(null);
  const [strategiesData, setStrategiesData] = useState<Record<string, unknown> | null>(null);
  const [learnData, setLearnData] = useState<Record<string, unknown> | null>(null);
  const [paperData, setPaperData] = useState<Record<string, unknown> | null>(null);
  const [alertsData, setAlertsData] = useState<Record<string, unknown> | null>(null);
  const [healthData, setHealthData] = useState<Record<string, unknown> | null>(null);
  const [controlsData, setControlsData] = useState<Record<string, unknown> | null>(null);

  const loadTab = useCallback(async (target: AdmTabId, h = horizon) => {
    setRefreshing(true);
    const map: Record<AdmTabId, string> = {
      today: "/admin/today",
      briefing: "/admin/briefing",
      board52w: "/admin/board-52w",
      track: `/admin/track-record?horizon_days=${h}`,
      news: "/admin/news",
      patterns: "/admin/patterns",
      strategies: "/admin/strategies",
      learn: "/admin/learn",
      paper: "/admin/paper",
      alerts: "/admin/watchlists-alerts",
      health: "/admin/health",
      controls: "/admin/controls",
    };
    try {
      const r = await fetch(`${API_BASE}${map[target]}`, { credentials: "include", cache: "no-store" });
      if (r.status === 404 || r.status === 401 || r.status === 403) {
        setNotFoundGate(true);
        return;
      }
      if (!r.ok) return;
      const d = await r.json();
      if (target === "today") {
        setTodayData(d);
        if (!d.tour_dismissed && typeof window !== "undefined" && !window.localStorage.getItem("adm_tour_seen")) {
          setShowTour(true);
        }
      }
      if (target === "briefing") setBriefingData(d);
      if (target === "board52w") setBoard52Data(d);
      if (target === "track") setTrackData(d);
      if (target === "news") setNewsData(d);
      if (target === "patterns") setPatternsData(d);
      if (target === "strategies") setStrategiesData(d);
      if (target === "learn") setLearnData(d);
      if (target === "paper") setPaperData(d);
      if (target === "alerts") setAlertsData(d);
      if (target === "health") setHealthData(d);
      if (target === "controls") setControlsData(d);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [horizon]);

  useEffect(() => {
    const t = setTimeout(() => void loadTab(tab, horizon), 0);
    return () => clearTimeout(t);
  }, [tab, horizon, loadTab]);

  // Generic 404 view (does not leak existence of admin dashboard)
  if (notFoundGate) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#0B1220] px-4 text-center text-slate-200">
        <p className="text-5xl font-extrabold text-slate-700">404</p>
        <h1 className="mt-2 text-lg font-bold text-white">Page not found</h1>
        <p className="mt-1 text-xs text-slate-400">The page you requested does not exist.</p>
        <Link href="/" className="mt-4 rounded-xl bg-[#F5B942] px-5 py-2 text-xs font-bold text-[#0B1220]">
          Go home
        </Link>
      </div>
    );
  }

  const mfaConfirmed = Boolean(
    (controlsData?.settings as Record<string, unknown> | undefined)?.mfa_confirmed ??
      todayData?.mfa_confirmed
  );

  const dismissMfaBanner = async () => {
    const r = await fetch(`${API_BASE}/admin/controls/settings`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updates: { mfa_confirmed: true } }),
    });
    if (r.ok) {
      setTodayData((prev) => (prev ? { ...prev, mfa_confirmed: true } : { mfa_confirmed: true }));
      setControlsData((prev) => {
        if (!prev) return prev;
        const s = (prev.settings || {}) as Record<string, unknown>;
        return { ...prev, settings: { ...s, mfa_confirmed: true } };
      });
    }
  };

  return (
    <div className="flex min-h-[100dvh] w-full bg-[#0B1220] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-slate-800 bg-[#0F172A] p-3 lg:flex">
        <div className="mb-4 px-2">
          <p className="text-sm font-extrabold text-[#F5B942]">Naradmuni Admin</p>
          <p className="text-[10px] text-slate-400">Indian Market · Paper Only</p>
        </div>
        <nav className="flex-1 space-y-4 overflow-y-auto" aria-label="Admin sections">
          {SIDEBAR_GROUPS.map((g) => (
            <div key={g.label}>
              <p className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">{g.label}</p>
              <div className="space-y-0.5">
                {g.items.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                      tab === id ? "bg-[#F5B942] text-[#0B1220]" : "text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3 text-[11px]">
          <button type="button" onClick={() => { setTourIdx(0); setShowTour(true); }} className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-slate-400 hover:bg-slate-800 hover:text-white">
            <HelpCircle className="h-3.5 w-3.5" /> Quick Tour
          </button>
          <Link href="/terminal" className="block rounded-lg px-2 py-1.5 text-slate-400 hover:bg-slate-800 hover:text-white">← Back to Terminal</Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Mobile Header + Scrollable Tabs */}
        <header className="sticky top-0 z-20 border-b border-slate-800 bg-[#0F172A] px-3 py-2 lg:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-sm font-extrabold text-white sm:text-base">Owner Command Center <span className="text-[11px] font-semibold text-[#F5B942]">(NSE/BSE)</span></h1>
              <p className="text-[10px] text-slate-400">{ADM_DISCLAIMER}</p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Link href="/paper" className="rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 font-semibold text-slate-200 hover:border-[#F5B942]">Paper Hub</Link>
              <Link href="/terminal" className="rounded-lg border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 font-semibold text-slate-200 hover:border-[#F5B942]">Terminal</Link>
            </div>
          </div>
          <div className="no-scrollbar mt-2 flex gap-1 overflow-x-auto pb-0.5 lg:hidden">
            {SIDEBAR_GROUPS.flatMap((g) => g.items).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${tab === id ? "bg-[#F5B942] text-[#0B1220]" : "bg-[#131C2E] text-slate-300"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 space-y-4 px-3 py-4 pb-20 sm:px-5">
          {/* 2FA Recommendation Banner */}
          {!loading && !mfaConfirmed && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-[#F5B942]">
              <span className="flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Enable 2FA / MFA on your hosting &amp; database accounts (Supabase, Render, Vercel, GitHub) for owner security.
              </span>
              <div className="flex items-center gap-3">
                {tab !== "controls" && (
                  <button type="button" onClick={() => setTab("controls")} className="underline font-bold">
                    Manage in Controls
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void dismissMfaBanner()}
                  className="rounded-md border border-amber-400/50 bg-[#0F172A]/70 px-2.5 py-1 text-[11px] font-bold text-[#F5B942] hover:bg-[#F5B942] hover:text-[#0B1220]"
                >
                  Done, Hide
                </button>
              </div>
            </div>
          )}

          {/* First-time guided tour */}
          {showTour && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-500/40 bg-blue-500/10 px-3 py-2.5 text-xs text-blue-100">
              <span>{TOUR_STEPS[tourIdx]}</span>
              <div className="flex items-center gap-2">
                {tourIdx < TOUR_STEPS.length - 1 ? (
                  <button type="button" onClick={() => setTourIdx((v) => v + 1)} className="rounded bg-[#F5B942] px-2.5 py-1 font-bold text-[#0B1220]">Next</button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setShowTour(false);
                    try { window.localStorage.setItem("adm_tour_seen", "1"); } catch {}
                  }}
                  className="rounded border border-slate-600 px-2.5 py-1 text-slate-200"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-xs text-slate-400">Verifying admin session...</div>
          ) : (
            <>
              {tab === "today" && <TodayTab data={todayData} onNavigate={setTab} onRefresh={() => void loadTab("today")} refreshing={refreshing} />}
              {tab === "briefing" && <BriefingTab data={briefingData} onReload={() => void loadTab("briefing")} />}
              {tab === "board52w" && <Board52WTab data={board52Data} />}
              {tab === "track" && <TrackRecordTab data={trackData} horizon={horizon} onHorizon={(h) => setHorizon(h)} />}
              {tab === "news" && <NewsTab data={newsData} onReload={() => void loadTab("news")} />}
              {tab === "patterns" && <PatternsTab data={patternsData} />}
              {tab === "strategies" && <StrategiesTab data={strategiesData} />}
              {tab === "learn" && <LearnTab data={learnData} />}
              {tab === "paper" && <PaperWindowTab data={paperData} onReload={() => void loadTab("paper")} />}
              {tab === "alerts" && <AlertsTab data={alertsData} onReload={() => void loadTab("alerts")} />}
              {tab === "health" && <HealthTab data={healthData} onReload={() => void loadTab("health")} />}
              {tab === "controls" && (
                <ControlsTab
                  data={controlsData}
                  onReload={() => {
                    void loadTab("controls");
                    void loadTab("today");
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
