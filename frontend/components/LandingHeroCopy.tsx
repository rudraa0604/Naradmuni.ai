"use client";

import Link from "next/link";
import { ArrowDown, ArrowRight, CheckCircle2, Lock, ShieldCheck, Sparkles } from "lucide-react";

import { useLanguage } from "@/components/LanguageProvider";

export function LandingHeroCopy() {
  const { lang } = useLanguage();
  const isHindiUI = lang === "hi";

  return (
    <div className="min-w-0 text-center lg:text-left">
      <span className="notranslate inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-full border border-amber-300/80 bg-gradient-to-r from-amber-50/90 via-white to-emerald-50/90 px-3 py-1 text-[11px] sm:text-xs font-semibold text-emerald-700 shadow-xs backdrop-blur-md">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
        <span>ॐ सत्यं ज्ञानं विवेकः · नारद मुनी बाज़ार शोध</span>
      </span>

      <h1 className="mt-4 text-slate-900">
        <span className="notranslate block text-base font-bold text-amber-700 sm:text-lg">
          अर्थस्य मूलं ज्ञानम् —
        </span>
        <span className="mt-1 block text-2xl font-extrabold leading-snug sm:text-4xl sm:leading-[1.22]">
          {isHindiUI ? (
            <>
              हर भारतीय शेयर की{" "}
              <span className="bg-gradient-to-r from-emerald-800 via-emerald-600 to-amber-600 bg-clip-text text-transparent">
                सच्ची और शांत परख
              </span>
            </>
          ) : (
            <>
              True clarity for every{" "}
              <span className="bg-gradient-to-r from-emerald-800 via-emerald-600 to-amber-600 bg-clip-text text-transparent">
                Indian share
              </span>
            </>
          )}
        </span>
      </h1>

      <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base lg:mx-0 mx-auto">
        {isHindiUI
          ? "अफवाह या किसी टीप के भरोसे नहीं — एनएसई और बीएसई के हर शेयर का चार्ट, कंपनी की वित्तीय सेहत, 5-वर्षीय ऐतिहासिक बैकटेस्ट और ताज़ा समाचार प्रभाव, सरल भाषा में स्वयं परखें।"
          : "Beyond market noise and blind tips — explore NSE & BSE candlestick charts, business fundamentals, 5-year historical backtests, and honest Bullish / Neutral / Bearish insights."}
      </p>

      {/* Launch Rule 18: Hero has ONE clear primary CTA */}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
        <Link
          href="/search"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800"
        >
          <span>{isHindiUI ? "शेयर विश्लेषण शुरू करें" : "Analyze a share"}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <a
          href="#all-tools"
          className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 transition hover:border-emerald-700 hover:text-emerald-700"
        >
          <span>{isHindiUI ? "सभी टूल्स देखें" : "Explore tools"}</span>
          <ArrowDown className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        </a>
      </div>

      {/* Genuine trust indicators */}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-slate-600 lg:justify-start">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/90 bg-white/75 px-2.5 py-1 shadow-2xs backdrop-blur-md">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          No Buy/Sell Tips
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/90 bg-white/75 px-2.5 py-1 shadow-2xs backdrop-blur-md">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          Verified Data Only
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/90 bg-white/75 px-2.5 py-1 shadow-2xs backdrop-blur-md">
          <Lock className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
          Owner Voice Lock
        </span>
      </div>
    </div>
  );
}
