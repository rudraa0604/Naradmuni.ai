"use client";

import Image from "next/image";
import Link from "next/link";
import { AlertTriangle, ShieldCheck, Sparkles } from "lucide-react";

import { useLanguage } from "@/components/LanguageProvider";

export function Footer() {
  const { lang } = useLanguage();
  const isHi = lang === "hi";

  return (
    <footer className="relative mt-10 sm:mt-12 w-full overflow-x-clip border-t border-emerald-900/10 bg-white/85 pb-28 pt-6 sm:pt-8 backdrop-blur-xl md:pb-8">
      <div className="mx-auto w-full max-w-[1280px] px-3 sm:px-4 space-y-6">
        {/* Angel One-Style Dark Market Risk Disclosure Banner */}
        <section
          aria-label={isHi ? "बाज़ार जोखिम अस्वीकरण" : "Market Risk Disclosure"}
          className="rounded-2xl border border-amber-500/35 bg-[#0B1721] px-4 py-4 sm:px-6 sm:py-5 shadow-lg"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:gap-4">
            <div className="flex shrink-0 items-center gap-2 text-amber-400">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h2 className="text-xs sm:text-sm font-bold text-white">
                {isHi ? "बाज़ार जोखिम अस्वीकरण (महत्वपूर्ण सूचना)" : "Investments in Securities Market are Subject to Market Risks"}
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              {isHi
                ? "शेयर बाज़ार (इक्विटी और फ्यूचर्स/ऑप्शंस) में निवेश पूरी तरह बाज़ार जोखिमों के अधीन है। किसी भी निवेश से पहले सभी संबंधित जानकारी ध्यानपूर्वक पढ़ें। Naradmuni.ai केवल शैक्षिक डेटा, चार्ट और शोध संकेत प्रदान करता है — यह SEBI-पंजीकृत निवेश सलाहकार या ब्रोकर नहीं है। आपका हर निवेश निर्णय और लाभ-हानि पूरी तरह आपके स्वयं के जोखिम पर आधारित है।"
                : "Read all related market information carefully before investing or trading in Equities, Futures, or Options. Naradmuni.ai is strictly an educational research and chart-study platform — not a SEBI-registered investment advisor or broker. Every financial decision, profit, or loss is solely at your own risk and judgment."}
            </p>
          </div>
        </section>

        <div className="grid gap-6 md:grid-cols-[180px_1fr] md:items-center [&>*]:min-w-0">
          {/* Second Naradmuni AI Card Logo placed cleanly on the footer side */}
          <div className="flex justify-center md:justify-start">
            <div className="group relative overflow-hidden rounded-2xl border border-amber-300/80 bg-gradient-to-br from-amber-50 via-white to-emerald-50 p-1 shadow-sm">
              <div className="overflow-hidden rounded-xl">
                <Image
                  src="/logo-card.jpg"
                  alt="Naradmuni AI — Search, Analyze, Compare"
                  width={180}
                  height={148}
                  className="h-auto w-40 sm:w-44 rounded-xl object-cover transition duration-500 group-hover:scale-[1.03]"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <Sparkles className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                Naradmuni.ai — Indian Equity Research
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                100% Free &amp; Transparent
              </span>
            </div>

            <p className="max-w-3xl text-xs sm:text-sm leading-relaxed text-slate-600">
              Naradmuni.ai brings NSE/BSE charts, fundamentals, news sentiment, 5-year backtests,
              and Hindi/English voice research into one calm workspace built for Indian retail
              investors.
            </p>

            <p className="text-xs leading-relaxed text-slate-600">
              Educational signal, not investment advice. Naradmuni.ai is not a SEBI-registered
              advisor. Data sourced from Yahoo Finance, NSE snapshots, and Google News RSS.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-t border-slate-200/80 pt-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-3.5 sm:gap-5">
                <Link href="/privacy" className="font-semibold text-emerald-700 hover:underline">
                  Privacy Policy
                </Link>
                <Link href="/terms" className="font-semibold text-emerald-700 hover:underline">
                  Terms &amp; Conditions
                </Link>
                <Link href="/#about-naradmuni" className="font-semibold text-emerald-700 hover:underline">
                  Contact Developer
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(new CustomEvent("narad:open-cookie-settings"))
                  }
                  className="bg-transparent p-0 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  Cookie settings
                </button>
              </div>

              <p className="font-semibold text-slate-900">
                {isHi ? (
                  <>
                    डेवलप्ड बाय{" "}
                    <span className="text-emerald-700">रुद्र प्रताप चौरसिया</span> · 18 दिसंबर 2026
                  </>
                ) : (
                  <>
                    Developed by{" "}
                    <span className="text-emerald-700">Rudra Pratap Chaurasiya</span> · 18 Dec 2026
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
