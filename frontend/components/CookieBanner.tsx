"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const CONSENT_KEY = "naradmuni_cookie_consent";

export function CookieBanner() {
  const [visible, setVisible] = useState(false);
  const [managing, setManaging] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = localStorage.getItem(CONSENT_KEY);
        if (!saved) {
          setVisible(true);
        } else {
          const parsed = JSON.parse(saved);
          setAnalyticsEnabled(Boolean(parsed?.analytics));
        }
      } catch {
        setVisible(true);
      }
    }, 0);

    const reopen = () => {
      setManaging(true);
      setVisible(true);
    };
    window.addEventListener("narad:open-cookie-settings", reopen);
    return () => {
      clearTimeout(id);
      window.removeEventListener("narad:open-cookie-settings", reopen);
    };
  }, []);

  const saveChoice = (analytics: boolean) => {
    try {
      localStorage.setItem(
        CONSENT_KEY,
        JSON.stringify({ essential: true, analytics, updatedAt: new Date().toISOString() })
      );
      window.dispatchEvent(new CustomEvent("narad:cookie-consent-updated", { detail: { analytics } }));
    } catch {
      // ignore
    }
    setAnalyticsEnabled(analytics);
    setVisible(false);
    setManaging(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie Consent"
      className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-xl rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-5 shadow-2xl md:bottom-6"
    >
      <h2 className="text-sm font-semibold text-slate-900">Cookie Preferences</h2>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
        We use essential cookies for sign-in sessions and optional analytics to improve
        speed. Analytics load only if you accept. Read our{" "}
        <Link href="/privacy" className="text-emerald-700 hover:underline">
          Privacy Policy
        </Link>
        .
      </p>

      {managing && (
        <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-900">Essential session cookies</span>
            <span className="font-semibold text-emerald-700">Always on</span>
          </div>
          <label className="flex items-center justify-between">
            <span className="text-slate-900">Anonymous analytics</span>
            <input
              type="checkbox"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#047857]"
            />
          </label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => saveChoice(true)}
          className="btn-primary flex-1"
        >
          Accept
        </button>
        <button
          type="button"
          onClick={() => saveChoice(false)}
          className="btn-secondary flex-1"
        >
          Reject
        </button>
        {managing ? (
          <button
            type="button"
            onClick={() => saveChoice(analyticsEnabled)}
            className="btn-primary"
          >
            Save
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setManaging(true)}
            className="btn-secondary"
          >
            Manage
          </button>
        )}
      </div>
    </div>
  );
}
