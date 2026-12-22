"use client";

import { useCallback, useEffect, useState, type MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Layers,
  LineChart,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

import { useLanguage } from "@/components/LanguageProvider";
import { useTheme } from "@/components/ThemeProvider";
import { StarlightThemeSwitch } from "@/components/StarlightThemeSwitch";

const SESSION_KEY = "narad:landing-seen";

export function WelcomeLandingSplash() {
  const { lang, setLang } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const isHi = lang === "hi";
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        if (!sessionStorage.getItem(SESSION_KEY)) {
          setOpen(true);
        }
      } catch {
        setOpen(true);
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const dismiss = useCallback(() => {
    setClosing(true);
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // ignore storage errors
    }
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 280);
  }, []);

  const enterHome = useCallback(() => {
    dismiss();
    if (pathname !== "/") {
      router.push("/");
    }
  }, [dismiss, pathname, router]);

  const handleBackdropOrCardTap = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("a, button, input, select, textarea")) {
        return;
      }
      if (typeof window !== "undefined" && window.getSelection()?.toString()) {
        return;
      }
      enterHome();
    },
    [enterHome]
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismiss]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Naradmuni AI Welcome Landing"
      onClick={handleBackdropOrCardTap}
      className={`fixed inset-0 z-50 flex cursor-pointer items-center justify-center overflow-x-hidden overflow-y-auto bg-gradient-to-br from-emerald-950/60 via-slate-900/45 to-amber-950/55 p-4 backdrop-blur-2xl transition-opacity duration-300 ${
        closing ? "opacity-0" : "opacity-100"
      }`}
    >
      {/* Ambient glowing background blobs behind the glass card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-20 top-10 h-80 w-80 rounded-full bg-emerald-400/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 bottom-10 h-80 w-80 rounded-full bg-amber-400/35 blur-3xl"
      />

      {/* Frosted Glassmorphic Landing Card */}
      <div className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-white/60 bg-white/85 p-5 text-center shadow-[0_28px_80px_-15px_rgba(4,120,87,0.42)] backdrop-blur-2xl sm:p-8">
        {/* Top bar: Gold Rush EN | हिं + Starlight Day/Night + Close */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="notranslate inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-[#0B2E26] p-1 text-xs shadow-xs">
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`btn-pill ${
                  lang === "en" ? "gold-rush-active" : "text-slate-300 hover:text-white"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang("hi")}
                className={`btn-pill ${
                  lang === "hi" ? "gold-rush-active" : "text-slate-300 hover:text-white"
                }`}
              >
                हिं
              </button>
            </div>

            <StarlightThemeSwitch
              isDark={theme === "dark"}
              onToggle={toggleTheme}
              compact
            />
          </div>

          <button
            type="button"
            onClick={dismiss}
            aria-label="Close welcome landing screen"
            className="btn-secondary !h-9 !w-9 !rounded-full !p-0 text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Glowing Circular Naradmuni Logo Centerpiece */}
        <div className="mt-2 flex flex-col items-center">
          <div className="relative flex items-center justify-center p-3">
            <div
              aria-hidden="true"
              className="animate-logo-aura absolute inset-1 rounded-full bg-gradient-to-tr from-emerald-400/70 via-amber-300/75 to-emerald-500/65"
            />
            <div
              aria-hidden="true"
              className="animate-spin-slow absolute inset-0 rounded-full border-2 border-dashed border-amber-400/80"
            />
            <div className="animate-float-slow relative rounded-full bg-white/90 p-2 shadow-[0_20px_50px_-8px_rgba(217,119,6,0.45)] ring-2 ring-amber-400/90">
              <Image
                src="/logo-circle.png"
                alt="Naradmuni AI glowing emblem"
                width={200}
                height={200}
                priority
                className="h-28 w-28 rounded-full object-cover sm:h-40 sm:w-40"
              />
            </div>
          </div>

          <span className="notranslate mt-3 inline-flex items-center gap-1 rounded-full border border-amber-300/80 bg-amber-50/90 px-3.5 py-1 text-xs font-bold text-slate-900">
            <Sparkles className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            <span>
              ॐ सत्यं ज्ञानं विवेकः
              <span className="mx-1 text-amber-700/80">·</span>
              नारद मुनी AI
            </span>
          </span>
        </div>

        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          {isHi ? (
            <>
              अर्थस्य मूलं ज्ञानम् —{" "}
              <span className="bg-gradient-to-r from-emerald-800 to-amber-600 bg-clip-text text-transparent">
                भारतीय शेयर बाज़ार की सच्ची परख
              </span>
            </>
          ) : (
            <>
              Welcome to{" "}
              <span className="bg-gradient-to-r from-emerald-800 to-amber-600 bg-clip-text text-transparent">
                Naradmuni.ai
              </span>
            </>
          )}
        </h1>

        <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-slate-600">
          {isHi
            ? "भारतीय शेयर, लाइव चार्ट और ऑप्शन सेटअप को आसान भाषा में समझें।"
            : "Check Indian stocks, live charts, and options setups in simple words."}
        </p>

        {/* Quick What's Inside Pills */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs">
          <Link
            href="/search"
            onClick={dismiss}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/85 px-3 py-1.5 font-semibold text-emerald-700 transition hover:bg-emerald-100"
          >
            <BarChart3 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>{isHi ? "शेयर रिसर्च" : "Share Search"}</span>
          </Link>
          <Link
            href="/charts"
            onClick={dismiss}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 font-semibold text-slate-900 transition hover:border-emerald-300"
          >
            <LineChart className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>{isHi ? "प्रो चार्ट्स" : "Live Charts"}</span>
          </Link>
          <Link
            href="/options"
            onClick={dismiss}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/85 px-3 py-1.5 font-semibold text-amber-700 transition hover:bg-amber-100"
          >
            <Layers className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            <span>{isHi ? "ऑप्शन मेंटर" : "Options Study"}</span>
          </Link>
          <Link
            href="/live"
            onClick={dismiss}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 font-semibold text-slate-900 transition hover:border-emerald-300"
          >
            <Activity className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>{isHi ? "लाइव स्कैनर" : "Live Market"}</span>
          </Link>
        </div>

        <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/search"
            onClick={dismiss}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-800 to-emerald-600 px-7 text-sm font-semibold text-white shadow-[0_14px_30px_-8px_rgba(4,120,87,0.5)] transition hover:scale-[1.02] sm:w-auto"
          >
            <span>{isHi ? "शेयर विश्लेषण शुरू करें" : "Analyze a share"}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={enterHome}
            className="btn-secondary w-full sm:w-auto"
          >
            {isHi ? "वेबसाइट में प्रवेश करें →" : "Enter Website →"}
          </button>
        </div>

        <p className="mt-3 text-xs font-medium text-emerald-700">
          {isHi ? "होम पेज पर जाने के लिए कहीं भी टैप करें" : "Tap anywhere on screen to go to Home"}
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            Educational &amp; SEBI-safe
          </span>
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            Zero paid APIs
          </span>
        </div>
      </div>
    </div>
  );
}
