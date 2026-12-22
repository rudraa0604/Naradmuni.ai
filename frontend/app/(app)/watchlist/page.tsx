"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Trash2, ArrowRight } from "lucide-react";

import {
  addWatchlist,
  getWatchlist,
  getWatchlistAlerts,
  removeWatchlist,
} from "@/lib/api";
import type { WatchlistAlert, WatchlistEntry } from "@/lib/types";
import { SearchBox } from "@/components/SearchBox";
import { NaradLoader } from "@/components/NaradLoader";

export default function WatchlistPage() {
  const [items, setItems] = useState<WatchlistEntry[]>([]);
  const [alerts, setAlerts] = useState<WatchlistAlert[]>([]);
  const [notifStatus, setNotifStatus] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [unauth, setUnauth] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await getWatchlist();
      setItems(rows);
      setUnauth(false);
      if (rows.length > 0) {
        const al = await getWatchlistAlerts().catch(() => []);
        setAlerts(al);
      } else {
        setAlerts([]);
      }
    } catch {
      setUnauth(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const handleAdd = async (symbol: string) => {
    try {
      await addWatchlist(symbol);
      await load();
    } catch {
      // ignore
    }
  };

  const handleRemove = async (symbol: string) => {
    try {
      await removeWatchlist(symbol);
      setItems((prev) => prev.filter((x) => x.symbol !== symbol));
    } catch {
      setNotifStatus(`Could not remove ${symbol}. Please try again.`);
    }
  };

  const enableBrowserAlerts = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotifStatus("Browser notifications are not supported on this device.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      setNotifStatus("Browser notification permission denied.");
      return;
    }
    const latestAlerts = await getWatchlistAlerts().catch(() => []);
    setAlerts(latestAlerts);
    if (latestAlerts.length === 0) {
      setNotifStatus("Alerts enabled. No new S/R crosses or candlestick patterns today.");
      return;
    }
    setNotifStatus(`Alerts enabled (${latestAlerts.length} active triggers).`);
    latestAlerts.slice(0, 3).forEach((al) => {
      new Notification(`Naradmuni Alert: ${al.symbol}`, { body: al.message });
    });
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-[1280px] px-4 py-8">
        <NaradLoader
          variant="compact"
          titleEn="Loading your watchlist..."
          titleHi="आपकी वॉचलिस्ट लोड हो रही है..."
        />
      </main>
    );
  }

  if (unauth) {
    return (
      <main className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-8">
          <h1 className="text-2xl font-bold text-[#0F172A]">Your Watchlist</h1>
          <p className="mt-2 text-sm text-[#475569]">
            Sign in to save Indian shares and track them across sessions.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/login"
              className="inline-flex h-11 items-center rounded-xl bg-[#047857] px-5 text-sm font-semibold text-white hover:bg-[#065F46]"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex h-11 items-center rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-5 text-sm font-medium text-[#0F172A]"
            >
              Register
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1280px] px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Watchlist</h1>
          <p className="text-xs text-[#475569]">
            Saved NSE/BSE shares + free browser S/R &amp; pattern alerts.
          </p>
        </div>

        <button
          type="button"
          onClick={enableBrowserAlerts}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm px-4 text-xs font-semibold text-[#047857] hover:border-[#047857]"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          Check Browser Alerts
        </button>
      </div>

      {notifStatus && (
        <p className="mt-2 text-xs text-[#0369A1]" role="status">
          {notifStatus}
        </p>
      )}

      {alerts.length > 0 && (
        <section
          aria-label="Watchlist Alerts"
          className="mt-4 rounded-2xl border border-[#047857]/40 bg-white/85 backdrop-blur-md shadow-sm p-4"
        >
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[#047857]">
            Active Watchlist Triggers
          </h2>
          <ul className="mt-2 space-y-1.5 text-xs text-[#0F172A]">
            {alerts.map((a, idx) => (
              <li key={idx}>• {a.message}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-4 max-w-xl">
        <SearchBox
          onSelectSymbol={handleAdd}
          placeholder="Add a share to watchlist (e.g. TCS, Infosys)..."
        />
      </div>

      {items.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-8 text-center text-sm text-[#475569]">
          Your watchlist is empty. Search above or click Save on any share analysis page.
        </div>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.symbol}
              className="flex flex-col justify-between rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded-md bg-[#ECFDF5] px-2 py-0.5 text-xs font-semibold text-[#047857]">
                      {item.symbol}
                    </span>
                    <h2 className="mt-2 text-base font-semibold text-[#0F172A]">
                      {item.name}
                    </h2>
                    <p className="text-xs text-[#475569]">{item.sector}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove(item.symbol)}
                    aria-label={`Remove ${item.symbol} from watchlist`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] text-[#475569] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <Link
                href={`/search?symbol=${encodeURIComponent(item.symbol)}`}
                className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-[#0369A1] hover:underline"
              >
                Open research
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
