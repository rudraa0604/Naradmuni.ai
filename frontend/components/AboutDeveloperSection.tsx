"use client";

import Image from "next/image";
import { Calendar, Mail, MessageCircle, Phone, ShieldCheck, UserCheck } from "lucide-react";

import { useLanguage } from "@/components/LanguageProvider";
import { ScrollReveal } from "@/components/ScrollReveal";

export function AboutDeveloperSection() {
  const { lang } = useLanguage();
  const isHi = lang === "hi";

  return (
    <section
      id="about-naradmuni"
      aria-label={isHi ? "नारद मुनी AI और डेवलपर परिचय" : "About Naradmuni and Developer"}
      className="mt-10 sm:mt-12 scroll-mt-28"
    >
      <div className="glass-panel rounded-2xl sm:rounded-3xl p-4 sm:p-7">
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center [&>*]:min-w-0">
          {/* About Naradmuni */}
          <ScrollReveal direction="left">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              {isHi ? "वेबसाइट के बारे में" : "About Naradmuni.ai"}
            </span>

            <h2 className="mt-3 text-xl font-bold leading-snug text-slate-900 sm:text-2xl">
              {isHi
                ? "नारद मुनी AI कैसे काम करता है और यह क्यों बनाया गया है?"
                : "What Naradmuni Does & How It Works"}
            </h2>

            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              {isHi
                ? "नारद मुनी AI भारतीय खुदरा निवेशकों के लिए बनाया गया एक सरल रिसर्च प्लेटफॉर्म है। यह बाज़ार की अफवाहों या पेड टिप्स के बजाय असली डेटा पर आधारित स्पष्ट जानकारी देता है।"
                : "Naradmuni.ai is built for everyday Indian investors who want honest market data without hype or paid tip groups. Every screen pulls live market numbers and presents them clearly."}
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-2xl border border-slate-200/90 bg-white/85 p-3.5">
                <p className="font-bold text-slate-900">
                  {isHi ? "1. डेटा संग्रह" : "1. Real Market Data"}
                </p>
                <p className="mt-1 leading-relaxed text-slate-600">
                  {isHi
                    ? "NSE/BSE भाव, कंपनी के फंडामेंटल और ताज़ा समाचार एक जगह लाता है।"
                    : "Fetches NSE/BSE prices, company ratios, option chains, and public news."}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/90 bg-white/85 p-3.5">
                <p className="font-bold text-slate-900">
                  {isHi ? "2. चार्ट व स्कोरिंग" : "2. Charts & Math"}
                </p>
                <p className="mt-1 leading-relaxed text-slate-600">
                  {isHi
                    ? "VWAP, Supertrend, EMA, RSI और 5-साल का बैकटेस्ट अपने आप जाँचता है।"
                    : "Computes VWAP, Supertrend, EMAs, RSI patterns, and 5-year test-split backtests."}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/90 bg-white/85 p-3.5">
                <p className="font-bold text-slate-900">
                  {isHi ? "3. आसान भाषा व वॉइस" : "3. Clear Words & Voice"}
                </p>
                <p className="mt-1 leading-relaxed text-slate-600">
                  {isHi
                    ? "हिंदी व अंग्रेज़ी में बिना किसी Buy/Sell दबाव के स्पष्ट अध्ययन दिखाता है।"
                    : "Explains strengths, risks, and study zones cleanly in English or Hindi voice."}
                </p>
              </div>
            </div>
          </ScrollReveal>

          {/* Developer Card with Rudra's Photo & Contact */}
          <ScrollReveal direction="right" delayMs={100}>
            <div className="glass-card rounded-2xl sm:rounded-3xl border border-amber-200/80 bg-gradient-to-br from-white via-emerald-50/35 to-amber-50/45 p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="relative mx-auto sm:mx-0 shrink-0">
                  <div className="overflow-hidden rounded-full border-2 border-amber-400/90 bg-white p-1 shadow-[0_10px_28px_-8px_rgba(4,120,87,0.3)] ring-2 ring-emerald-500/20">
                    <Image
                      src="/developer-rudra.jpg"
                      alt="Rudra Pratap Chaurasiya — Developer of Naradmuni.ai"
                      width={128}
                      height={128}
                      className="h-28 w-28 sm:h-32 sm:w-32 rounded-full object-cover object-top"
                    />
                  </div>
                </div>

                <div className="min-w-0 text-center sm:text-left">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/90 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                    <UserCheck className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                    {isHi ? "डेवलपर परिचय" : "Built & Maintained By"}
                  </span>

                  <h3 className="mt-2 text-lg font-extrabold text-slate-900">
                    {isHi ? "रुद्र प्रताप चौरसिया" : "Rudra Pratap Chaurasiya"}
                  </h3>
                  <p className="text-xs font-medium text-slate-600">
                    {isHi
                      ? "निर्माता और डेवलपर — Naradmuni.ai"
                      : "Creator & Developer — Naradmuni.ai"}
                  </p>

                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1 text-xs font-semibold text-slate-600">
                    <Calendar className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                    <span>{isHi ? "विकसित: 18 दिसंबर 2026" : "Developed on: 18 December 2026"}</span>
                  </div>
                </div>
              </div>

              {/* Compact Direct Contact Strip */}
              <div className="mt-4 flex flex-wrap items-center justify-center sm:justify-start gap-2 border-t border-slate-200/80 pt-3.5 text-xs">
                <a
                  href="mailto:rudraa0604@gmail.com"
                  className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/90 px-3 py-2 font-semibold text-emerald-700 transition hover:border-emerald-700 break-all sm:break-normal"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>rudraa0604@gmail.com</span>
                </a>

                <a
                  href="tel:+917570894518"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/90 px-3 py-2 font-semibold text-slate-900 transition hover:border-emerald-700 hover:text-emerald-700"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>+91 7570894518</span>
                </a>

                <a
                  href="https://wa.me/917570894518"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 font-bold text-emerald-700 transition hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>WhatsApp</span>
                </a>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
