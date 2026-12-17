"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bookmark,
  CheckCircle2,
  GitCompare,
  Layers,
  LineChart,
  MessageSquareText,
  Mic,
  Newspaper,
  Scale,
  Search,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";

import { useLanguage } from "@/components/LanguageProvider";
import { ScrollReveal } from "@/components/ScrollReveal";
import { NaradGranthLogo } from "@/components/granth/NaradGranthLogo";

type ResearchTab = "search-report" | "compare" | "ask-simple";

const ALL_TABS_CARDS = [
  {
    href: "/search",
    icon: Search,
    badge: "Tab 1",
    badgeHi: "टैब 1",
    titleEn: "Share Search & Report",
    titleHi: "शेयर सर्च व पूरी रिपोर्ट",
    descEn: "Search any NSE/BSE company for score, fundamentals, news & 5-year backtest.",
    descHi: "किसी भी NSE/BSE कंपनी का स्कोर, फंडामेंटल, न्यूज़ और 5-साल बैकटेस्ट देखें।",
    ctaEn: "Open Search",
    ctaHi: "सर्च खोलें",
    accent: "text-emerald-700 bg-emerald-50 border-emerald-200",
  },
  {
    href: "/charts",
    icon: LineChart,
    badge: "Tab 2",
    badgeHi: "टैब 2",
    titleEn: "Pro Intraday Charts",
    titleHi: "प्रो ट्रेडिंगव्यू चार्ट",
    descEn: "1m to 1h timeframes with VWAP, Supertrend, EMA, Lock mode & Mentor Feed.",
    descHi: "1m से 1h तक VWAP, Supertrend, EMA और लाइव मेंटर फ़ीड के साथ।",
    ctaEn: "Open Charts",
    ctaHi: "चार्ट खोलें",
    accent: "text-emerald-700 bg-emerald-50 border-emerald-200",
  },
  {
    href: "/options",
    icon: Layers,
    badge: "Tab 3",
    badgeHi: "टैब 3",
    titleEn: "Options & Mentor Feed",
    titleHi: "ऑप्शन और मेंटर फ़ीड",
    descEn: "Pre-market outlook, ATM strike chain, CE Bullish / PE Bearish & Theta zones.",
    descHi: "प्री-मार्केट दिशा, ऑप्शन चेन, और कॉल/पुट/थीटा अध्ययन ज़ोन।",
    ctaEn: "Open Options",
    ctaHi: "ऑप्शन खोलें",
    accent: "text-amber-700 bg-amber-50 border-amber-200",
  },
  {
    href: "/live",
    icon: Activity,
    badge: "Tab 4",
    badgeHi: "टैब 4",
    titleEn: "Live Market Scanner",
    titleHi: "लाइव मार्केट स्कैनर",
    descEn: "Track NSE top gainers, losers, 52W breakouts, volume spikes & morning brief.",
    descHi: "आज के टॉप गेनर्स, लूज़र्स, 52W हाई/लो और मॉर्निंग ब्रीफ़ तुरंत देखें।",
    ctaEn: "Open Live Data",
    ctaHi: "लाइव डेटा देखें",
    accent: "text-emerald-700 bg-emerald-50 border-emerald-200",
  },
  {
    href: "/compare",
    icon: GitCompare,
    badge: "Tab 5",
    badgeHi: "टैब 5",
    titleEn: "Compare Two Shares",
    titleHi: "दो शेयरों की तुलना",
    descEn: "Place two rivals side by side to compare score, ROE, valuation & risk.",
    descHi: "किसी भी दो कंपनियों का स्कोर, ROE, कर्ज़ और प्रदर्शन आमने-सामने जाँचें।",
    ctaEn: "Compare Now",
    ctaHi: "तुलना करें",
    accent: "text-slate-900 bg-slate-50 border-slate-200",
  },
  {
    href: "/watchlist",
    icon: Bookmark,
    badge: "Tab 6",
    badgeHi: "टैब 6",
    titleEn: "Saved Watchlist & Alerts",
    titleHi: "सेव्ड वॉचलिस्ट व अलर्ट",
    descEn: "Save favourite stocks and get free browser alerts near support or resistance.",
    descHi: "पसंदीदा शेयर सेव करें और सपोर्ट/प्रतिरोध पर फ्री ब्राउज़र अलर्ट पाएँ।",
    ctaEn: "View Watchlist",
    ctaHi: "वॉचलिस्ट देखें",
    accent: "text-amber-700 bg-amber-50 border-amber-200",
  },
];

const REPORT_PARTS = [
  {
    icon: BarChart3,
    titleEn: "Score & Clear Bias (0–100)",
    titleHi: "स्कोर और स्पष्ट संकेत (0–100)",
    descEn: "Combines technical trend, fundamentals, news sentiment, and backtest strength.",
    descHi: "टेक्निकल ट्रेंड, कंपनी सेहत, न्यूज़ और बैकटेस्ट को मिलाकर पारदर्शी स्कोर।",
  },
  {
    icon: LineChart,
    titleEn: "Candlesticks + Support Zones",
    titleHi: "कैंडलस्टिक और मुख्य स्तर",
    descEn: "Interactive 1m–5Y charts with RSI, MACD, VWAP, Supertrend, and key levels.",
    descHi: "RSI, MACD, VWAP, Supertrend और सपोर्ट-प्रतिरोध वाले इंटरैक्टिव चार्ट।",
  },
  {
    icon: Scale,
    titleEn: "Fundamentals & Debt Check",
    titleHi: "फंडामेंटल और कर्ज़ जाँच",
    descEn: "P/E ratio, ROE%, ROCE%, Debt-to-Equity, and price cross-check badges.",
    descHi: "P/E, ROE%, ROCE%, कर्ज़-से-इक्विटी और डेटा गुणवत्ता बैज।",
  },
  {
    icon: TrendingUp,
    titleEn: "5-Year Historical Backtest",
    titleHi: "5-वर्षीय ऐतिहासिक बैकटेस्ट",
    descEn: "Tests rules honestly against Buy-and-Hold across out-of-sample years.",
    descHi: "पिछले 5 वर्षों के डेटा पर रणनीति और सामान्य होल्डिंग की ईमानदार तुलना।",
  },
  {
    icon: Newspaper,
    titleEn: "News Sentiment Scoring",
    titleHi: "ताज़ा समाचार प्रभाव",
    descEn: "Reads company headlines locally to highlight positive or negative triggers.",
    descHi: "कंपनी से जुड़ी ख़बरों का सकारात्मक या नकारात्मक प्रभाव तुरंत दिखाता है।",
  },
  {
    icon: ShieldCheck,
    titleEn: "Risks & Invalidation Price",
    titleHi: "जोखिम और अमान्यकरण स्तर",
    descEn: "Shows downside risks and exact price where bullish setup stops holding.",
    descHi: "साफ़ चेतावनी और वह सटीक स्तर जहाँ विश्लेषण अमान्य माना जाएगा।",
  },
];

const SCANNER_TILES = [
  {
    labelEn: "Top Gainers",
    labelHi: "टॉप गेनर्स",
    metricEn: "Strongest intraday momentum",
    metricHi: "आज सबसे तेज़ बढ़त वाले शेयर",
    tone: "text-emerald-700 bg-emerald-50 border-emerald-200",
  },
  {
    labelEn: "Top Losers",
    labelHi: "टॉप लूज़र्स",
    metricEn: "Stocks seeing sharp pullbacks",
    metricHi: "आज दबाव में आए शेयर",
    tone: "text-red-700 bg-red-50 border-red-200",
  },
  {
    labelEn: "52-Week High / Low",
    labelHi: "52-सप्ताह हाई / लो",
    metricEn: "Breakout & value zone watch",
    metricHi: "ब्रेकआउट और निचले स्तर की निगरानी",
    tone: "text-amber-700 bg-amber-50 border-amber-200",
  },
  {
    labelEn: "Volume Spikes",
    labelHi: "असामान्य वॉल्यूम",
    metricEn: "2x volume surges + setups",
    metricHi: "दोगुने से ज़्यादा वॉल्यूम वाले शेयर",
    tone: "text-slate-900 bg-white border-emerald-200",
  },
];

export function LandingInteractiveSlides() {
  const { lang } = useLanguage();
  const isHi = lang === "hi";
  const [activeTab, setActiveTab] = useState<ResearchTab>("search-report");

  return (
    <div className="space-y-8 sm:space-y-12 min-w-0 [&>*]:min-w-0">
      {/* HIGHLIGHTED BOOK SECTION FIRST: Narad Granth Stock Market Book */}
      <ScrollReveal>
        <Link
          href="/granth"
          className="glass-panel group flex flex-col items-center justify-between gap-4 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-amber-50/70 via-white/90 to-emerald-50/70 p-4 sm:p-5 transition hover:border-emerald-400 hover:shadow-md sm:flex-row"
        >
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
            <NaradGranthLogo size="md" />
            <div>
              <h2 className="text-base sm:text-xl font-extrabold text-slate-900 group-hover:text-emerald-700">
                {isHi
                  ? "नारदमुनि ग्रंथ स्टॉक मार्केट बुक"
                  : "Naradmuni Granth Stock Market Book"}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-600">
                {isHi
                  ? "शेयर बाज़ार की बुनियादी समझ, 7-पॉइंट जाँच, चार्ट, 12 कैंडलस्टिक्स के चित्र, इंडिकेटर्स, ऑप्शंस व जोखिम नियम।"
                  : "Shares basics, 7-point fundamental check, chart types, 12 candlestick diagrams, indicators, options, swing vs intraday & motivation."}
              </p>
            </div>
          </div>
          <span className="btn-primary shrink-0">
            <span>{isHi ? "नारदमुनि ग्रंथ खोलें" : "Open Naradmuni Granth"}</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </span>
        </Link>
      </ScrollReveal>

      {/* SLIDE 2: ALL WEBSITE TABS — CLICKABLE SCROLL SHOWCASE */}
      <section id="all-tools" aria-label={isHi ? "वेबसाइट के सभी टूल्स" : "Explore All Website Tools"} className="scroll-mt-28">
        <ScrollReveal>
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200/80 pb-3">
            <div>
              <p className="text-xs font-bold text-emerald-700">
                {isHi ? "सभी सेक्शन एक नज़र में" : "Explore Naradmuni Tools"}
              </p>
              <h2 className="mt-1 text-xl font-bold leading-snug text-slate-900 sm:text-2xl">
                {isHi ? "हर टैब पर क्लिक करें और सीधे शुरू करें" : "Pick any tool below to get started"}
              </h2>
            </div>
            <Link
              href="/search"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline"
            >
              <span>{isHi ? "सीधे शेयर खोजें" : "Jump to Search"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </ScrollReveal>

        <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {ALL_TABS_CARDS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <ScrollReveal key={item.href} delayMs={idx * 50}>
                <Link
                  href={item.href}
                  className="glass-card group flex h-full flex-col justify-between rounded-2xl p-4 sm:p-5 transition duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${item.accent}`}>
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                        {isHi ? item.badgeHi : item.badge}
                      </span>
                    </div>
                    <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-emerald-700">
                      {isHi ? item.titleHi : item.titleEn}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {isHi ? item.descHi : item.descEn}
                    </p>
                  </div>

                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                    <span>{isHi ? item.ctaHi : item.ctaEn}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </div>
                </Link>
              </ScrollReveal>
            );
          })}
        </div>
      </section>

      {/* SLIDE 3: HOW SHARE REPORTS WORK */}
      <section id="research-suite" aria-label="Share Report Guide" className="scroll-mt-28">
        <ScrollReveal>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-emerald-700">
                {isHi ? "रिसर्च गाइड" : "How Reports Work"}
              </p>
              <h2 className="mt-1 text-xl font-bold leading-snug text-slate-900 sm:text-2xl">
                {isHi
                  ? "शेयर रिपोर्ट, तुलना और सवाल-जवाब"
                  : "Inside a Share Report, Compare View & Q&A"}
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("search-report")}
                className={activeTab === "search-report" ? "btn-primary" : "btn-secondary"}
              >
                <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                {isHi ? "रिपोर्ट के 6 भाग" : "Report Modules"}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("compare")}
                className={activeTab === "compare" ? "btn-primary" : "btn-secondary"}
              >
                <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                {isHi ? "2 शेयरों की तुलना" : "Compare Two Shares"}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("ask-simple")}
                className={activeTab === "ask-simple" ? "btn-primary" : "btn-secondary"}
              >
                <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                {isHi ? "सरल प्रश्नोत्तर" : "Ask & Simple Mode"}
              </button>
            </div>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={100} direction="scale">
          <div className="glass-panel mt-4 rounded-2xl sm:rounded-3xl p-4 sm:p-6">
            {activeTab === "search-report" && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {REPORT_PARTS.map((part) => {
                    const Icon = part.icon;
                    return (
                      <div
                        key={part.titleEn}
                        className="glass-card rounded-2xl p-4 transition duration-200 hover:border-emerald-300"
                      >
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <h3 className="mt-3 text-sm font-bold text-slate-900">
                          {isHi ? part.titleHi : part.titleEn}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {isHi ? part.descHi : part.descEn}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/70 bg-emerald-50/60 px-5 py-4">
                  <div className="text-xs text-slate-600">
                    <strong className="text-slate-900">
                      {isHi ? "उदाहरण:" : "Example preview:"}
                    </strong>{" "}
                    {isHi
                      ? "TCS.NS खोलें — Score, Support/Resistance, ROE%, 5-साल बैकटेस्ट और जोख़िम सब एक स्क्रीन पर दिखेंगे।"
                      : "Open TCS.NS or BANKINDIA.NS to inspect score breakdown, key levels, ROE%, and risks."}
                  </div>
                  <Link
                    href="/search?symbol=TCS.NS"
                    className="btn-primary"
                  >
                    {isHi ? "सैंपल रिपोर्ट देखें" : "Open Sample Report"}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}

            {activeTab === "compare" && (
              <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
                <div className="space-y-4">
                  <h3 className="text-xl font-bold text-slate-900 sm:text-2xl">
                    {isHi
                      ? "दो शेयरों में उलझन है? आमने-सामने तुलना करें।"
                      : "Compare Any Two Indian Stocks Side by Side"}
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-600">
                    {isHi
                      ? "TCS बनाम INFY या BANKINDIA बनाम SBIN — दोनों कंपनियों के स्कोर, मुनाफ़ा, कर्ज़ और 5-साल के टेस्ट परिणाम एक साथ देखें।"
                      : "Put TCS vs Infosys or Bank of India vs SBI side by side. See which scores higher on momentum, valuation, ROE, debt safety, and 5-year test-split performance."}
                  </p>
                  <ul className="space-y-2 text-xs text-slate-600">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      {isHi
                        ? "असली आंकड़ों के आधार पर सीधा तुलना सारांश"
                        : "Clear side-by-side strength summary grounded in numbers"}
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      {isHi
                        ? "P/E, ROE%, ROCE%, सपोर्ट/प्रतिरोध और अल्फा एक साथ"
                        : "Identical metrics: P/E, ROE%, ROCE%, Support/Resistance & Alpha"}
                    </li>
                  </ul>
                  <Link href="/compare?a=TCS.NS&b=INFY.NS" className="btn-primary">
                    {isHi ? "तुलना पेज खोलें" : "Launch Compare Tool"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>

                <div className="glass-card rounded-2xl p-5 space-y-3">
                  <p className="text-xs font-bold text-slate-600">
                    TCS.NS vs INFY.NS
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4">
                      <span className="text-xs font-bold text-emerald-700">TCS.NS</span>
                      <p className="tabular-nums mt-1 text-2xl font-bold text-slate-900">72/100</p>
                      <p className="text-xs font-semibold text-emerald-700">
                        {isHi ? "सकारात्मक · मज़बूत ROE" : "Bullish · Strong ROE"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <span className="text-xs font-bold text-slate-900">INFY.NS</span>
                      <p className="tabular-nums mt-1 text-2xl font-bold text-slate-900">64/100</p>
                      <p className="text-xs font-semibold text-slate-600">
                        {isHi ? "तटस्थ · स्थिर" : "Neutral · Steady"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "ask-simple" && (
              <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
                <div className="space-y-4">
                  <h3 className="text-xl font-bold text-slate-900 sm:text-2xl">
                    {isHi
                      ? "सरल हिंदी या अंग्रेज़ी में अपना सवाल पूछें"
                      : "Ask Follow-Up Questions in Plain English or Hindi"}
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-600">
                    {isHi
                      ? "यदि RSI, P/E या MACD समझने में कठिन लगें, तो शेयर पेज पर Simple Mode चालू करें या Ask Narad बॉक्स में सीधे पूछें।"
                      : "New to RSI, P/E, or MACD? Switch on Simple Mode on any stock page or ask follow-up questions in Ask Narad — answered strictly from that stock's data."}
                  </p>
                  <Link href="/search?symbol=BANKINDIA.NS" className="btn-primary">
                    {isHi ? "बैंक ऑफ़ इंडिया पर आज़माएँ" : "Try on Bank of India Report"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>

                <div className="glass-card rounded-2xl p-5 space-y-3 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="font-semibold text-slate-600">
                      {isHi ? "आपका प्रश्न:" : "Example question:"}
                    </p>
                    <p className="mt-1 font-medium text-slate-900">
                      {isHi
                        ? "“इसका RSI और P/E सरल शब्दों में समझाइए?”"
                        : "“Explain this stock's RSI and P/E in beginner language?”"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-slate-900">
                    <p className="font-bold text-emerald-700">
                      {isHi ? "नारदमुनि उत्तर:" : "Naradmuni Answer:"}
                    </p>
                    <p className="mt-1 leading-relaxed">
                      {isHi
                        ? "RSI अभी संतुलित क्षेत्र में है — शेयर न ज़्यादा महंगा हुआ है और न अधिक गिरा है। P/E क्षेत्र के औसत के पास है और सपोर्ट स्तर नियमित निगरानी के लिए उपयोगी है।"
                        : "RSI sits in a balanced zone — neither overheated nor oversold. P/E stays near sector norms, while nearby support marks the key invalidation watch level."}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </ScrollReveal>
      </section>

      {/* SLIDE 4: LIVE NSE MARKET SCANNER */}
      <section aria-label="Live NSE Market Scanner" className="scroll-mt-28">
        <div className="glass-panel rounded-2xl sm:rounded-3xl p-4 sm:p-7">
          <div className="grid gap-6 lg:grid-cols-2 lg:items-center">
            <ScrollReveal direction="left">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <Activity className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                {isHi ? "लाइव NSE मार्केट स्कैनर" : "Live NSE Market Scanner"}
              </span>
              <h2 className="mt-3 text-xl font-bold leading-snug text-slate-900 sm:text-2xl">
                {isHi
                  ? "आज के मुख्य बदलाव, 52W ब्रेकआउट और मॉर्निंग ब्रीफ़"
                  : "Track Market Movers, 52-Week Breakouts & Morning Brief"}
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                {isHi
                  ? "तेज़ और स्पष्ट तालिका में आज के टॉप गेनर्स, लूज़र्स, वॉल्यूम सर्ज और सटीक IST समय देखें — एक क्लिक में लाइव पेज खोलें।"
                  : "Clean math over NSE snapshots brings you Gainers, Losers, 52W High/Low alerts, unusual Volume Spikes, Bullish setups, and a daily Morning Brief."}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Link href="/live" className="btn-primary">
                  {isHi ? "लाइव मार्केट खोलें" : "Open Live Market"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </ScrollReveal>

            <ScrollReveal direction="right" delayMs={100}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {SCANNER_TILES.map((tile) => (
                  <Link
                    href="/live"
                    key={tile.labelEn}
                    className={`rounded-2xl border p-4 shadow-xs transition hover:-translate-y-0.5 ${tile.tone}`}
                  >
                    <p className="text-sm font-bold">{isHi ? tile.labelHi : tile.labelEn}</p>
                    <p className="mt-1 text-xs opacity-85">{isHi ? tile.metricHi : tile.metricEn}</p>
                  </Link>
                ))}
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* SLIDE 5: HELLO NARAD VOICE ASSISTANT */}
      <section aria-label="Hello Narad Voice Assistant" className="scroll-mt-28">
        <div className="glass-panel rounded-2xl sm:rounded-3xl bg-gradient-to-br from-white/80 via-emerald-50/40 to-amber-50/50 p-4 sm:p-7">
          <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
            <ScrollReveal direction="left">
              <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                    <Mic className="h-4 w-4 text-amber-700" aria-hidden="true" />
                    {isHi ? "वॉइस असिस्टेंट उदाहरण" : "Voice Flow Preview"}
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    {isHi ? "हिंदी + अंग्रेज़ी" : "Hindi + English"}
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-slate-900">
                    <strong>{isHi ? "आप बोलें:" : "You say:"}</strong>{" "}
                    &ldquo;{isHi ? "हेलो नारद, मुझे बैंक ऑफ़ इंडिया के बारे में बताओ" : "Hello Narad, tell me about Bank of India"}&rdquo;
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-slate-900">
                    <strong>{isHi ? "नारद का उत्तर:" : "Narad opens:"}</strong>{" "}
                    {isHi
                      ? "तुरंत BANKINDIA.NS रिपोर्ट खोलकर भाव, स्कोर, RSI, P/E, बैकटेस्ट और जोख़िम पढ़कर सुनाता है।"
                      : "Opens BANKINDIA.NS report and reads out price, score, RSI, P/E, 5Y backtest & risks."}
                  </div>
                </div>
              </div>
            </ScrollReveal>

            <ScrollReveal direction="right" delayMs={100}>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-700">
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                {isHi ? "हेलो नारद वॉइस असिस्टेंट" : "Hello Narad Voice Assistant"}
              </span>
              <h2 className="mt-3 text-xl font-bold leading-snug text-slate-900 sm:text-2xl">
                {isHi
                  ? "अपनी आवाज़ में पूछें — और अपनी वॉइस प्रोफ़ाइल सुरक्षित रखें"
                  : "Ask Hands-Free by Voice — Protected by Your Voiceprint"}
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                {isHi
                  ? "नीचे दाईं ओर माइक आइकन दबाकर किसी भी भारतीय शेयर का नाम बोलें। आप अकाउंट पेज से अपनी 5-सैंपल वॉइसप्रिंट कभी भी अपडेट कर सकते हैं।"
                  : "Tap the floating Mic orb anytime and speak an Indian company name. Manage or update your 5-sample owner voiceprint inside your Account page."}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent("narad:toggle-voice"))}
                  className="btn-primary"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  {isHi ? "अभी बोलकर आज़माएँ" : "Try Hello Narad Now"}
                </button>
                <Link href="/login" className="btn-secondary">
                  {isHi ? "वॉइसप्रिंट मैनेज करें" : "Manage Voiceprint"}
                </Link>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>
    </div>
  );
}
