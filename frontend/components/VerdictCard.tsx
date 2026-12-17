"use client";

import { AlertTriangle, CheckCircle2, ShieldAlert, Sparkles } from "lucide-react";
import type { StockAnalysisResponse } from "@/lib/types";
import { formatAsOf } from "@/lib/format";
import { useLanguage } from "@/components/LanguageProvider";

interface VerdictCardProps {
  analysis: StockAnalysisResponse;
  lang?: "en" | "hi";
}

function getNaradGuidance(
  label: StockAnalysisResponse["label"],
  lang: "en" | "hi"
): { heading: string; stance: string; note: string } {
  if (lang === "hi") {
    if (label === "Bullish") {
      return {
        heading: "नारद मुनि की राय",
        stance: "मज़बूत सकारात्मक रुझान (अनुकूल स्थिति)",
        note: "चार्ट ट्रेंड, मोमेंटम और बुनियादी आंकड़े मज़बूत दिख रहे हैं। दीर्घकालिक निवेश या ब्रेकआउट अध्ययन की दृष्टि से यह शेयर अनुकूल दिखता है — बस नीचे दिए Invalidation स्तर का ध्यान रखें।",
      };
    }
    if (label === "Bearish") {
      return {
        heading: "नारद मुनि की राय",
        stance: "कमज़ोर रुझान (अभी सतर्क रहें)",
        note: "वर्तमान में तकनीकी और मोमेंटम संकेतक कमज़ोरी दर्शा रहे हैं। जब तक भाव प्रमुख रेज़िस्टेंस और मूविंग एवरेज के ऊपर मज़बूती से न टिके, तब तक नया जोखिम लेने से बचना समझदारी होगी।",
      };
    }
    return {
      heading: "नारद मुनि की राय",
      stance: "मिला-जुला रुझान (प्रतीक्षा करें)",
      note: "अभी बाज़ार संकेत मिले-जुले हैं और एकतरफ़ा दिशा स्पष्ट नहीं है। जल्दबाज़ी करने के बजाय ऊपर रेज़िस्टेंस ब्रेकआउट या नीचे सपोर्ट के पास स्थिरता की प्रतीक्षा करना बेहतर रहेगा।",
    };
  }

  if (label === "Bullish") {
    return {
      heading: "Narad Muni's Clear View",
      stance: "Strong Bullish Setup (Favorable Trend)",
      note: "Price trend, momentum, and underlying data currently align favorably. Suitable to study for breakout or long-term strength while respecting the invalidation level below.",
    };
  }
  if (label === "Bearish") {
    return {
      heading: "Narad Muni's Clear View",
      stance: "Weak / Bearish Setup (Exercise Caution)",
      note: "Technical momentum and trend indicators currently show weakness. Waiting until price reclaims key resistance and moving averages helps manage downside risk.",
    };
  }
  return {
    heading: "Narad Muni's Clear View",
    stance: "Balanced / Neutral (Wait & Watch)",
    note: "Current signals are mixed without a decisive one-sided trend. Waiting for clear confirmation above resistance or stability near key support is prudent.",
  };
}

export function VerdictCard({ analysis, lang }: VerdictCardProps) {
  const { lang: siteLang } = useLanguage();
  const effectiveLang: "en" | "hi" = lang ?? (siteLang === "hi" ? "hi" : "en");
  const guidance = getNaradGuidance(analysis.label, effectiveLang);
  const badgeStyle =
    analysis.label === "Bullish"
      ? "border-[#059669]/40 bg-[#059669]/10 text-[#059669]"
      : analysis.label === "Bearish"
      ? "border-[#DC2626]/40 bg-[#DC2626]/10 text-[#DC2626]"
      : "border-[#94A3B8]/40 bg-[#94A3B8]/10 text-[#475569]";

  const ringColor =
    analysis.label === "Bullish"
      ? "#059669"
      : analysis.label === "Bearish"
      ? "#DC2626"
      : "#D97706";

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (analysis.score / 100) * circumference;

  const bars = [
    { name: "Technical", val: analysis.breakdown.technical, max: 40 },
    { name: "Fundamental", val: analysis.breakdown.fundamental, max: 30 },
    { name: "News", val: analysis.breakdown.news, max: 20 },
    { name: "Backtest", val: analysis.breakdown.backtest, max: 10 },
  ];

  return (
    <section
      aria-label="Research Verdict"
      className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-5"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
            <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
              <circle
                cx="40"
                cy="40"
                r={radius}
                stroke="#E2E8F0"
                strokeWidth="7"
                fill="none"
              />
              <circle
                cx="40"
                cy="40"
                r={radius}
                stroke={ringColor}
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
              />
            </svg>
            <span className="tabular-nums absolute text-xl font-bold text-[#0F172A]">
              {analysis.score}
            </span>
          </div>
          <div>
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${badgeStyle}`}
            >
              {analysis.label} Signal
            </span>
            <p className="mt-1.5 text-xs text-[#475569]">
              Confidence: <strong className="text-[#0F172A]">{analysis.confidence}</strong>{" "}
              ({analysis.data_coverage_pct}% data)
            </p>
          </div>
        </div>
      </div>

      {/* Narad Muni Clear Bottom-Line Opinion Card */}
      <div className="mt-4 rounded-xl border border-amber-300/80 bg-gradient-to-br from-amber-50/90 via-white to-emerald-50/70 p-3.5">
        <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
          <Sparkles className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
          {guidance.heading}
        </p>
        <p className="mt-1 text-xs font-bold text-[#047857]">{guidance.stance}</p>
        <p className="mt-1 text-xs leading-relaxed text-[#0F172A]">{guidance.note}</p>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-[#0F172A]">{analysis.summary}</p>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        {bars.map((b) => (
          <div key={b.name} className="rounded-xl bg-[#ECFDF5] p-2.5">
            <div className="flex justify-between text-xs">
              <span className="text-[#475569]">{b.name}</span>
              <span className="tabular-nums font-semibold text-[#0F172A]">
                {b.val}/{b.max}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F8FAFC]">
              <div
                className="h-full rounded-full bg-[#047857]"
                style={{ width: `${(b.val / b.max) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 space-y-4">
        <div>
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#059669]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Top 3 Reasons For
          </h3>
          <ul className="mt-2 space-y-1.5 text-sm text-[#0F172A]">
            {analysis.reasons_for.map((reason, idx) => (
              <li key={idx} className="flex gap-2">
                <span className="text-[#059669]">•</span>
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#DC2626]">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            Top 3 Risks
          </h3>
          <ul className="mt-2 space-y-1.5 text-sm text-[#0F172A]">
            {analysis.risks.map((risk, idx) => (
              <li key={idx} className="flex gap-2">
                <span className="text-[#DC2626]">•</span>
                <span>{risk}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#047857]">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            What would invalidate this
          </p>
          <p className="mt-1 text-xs text-[#0F172A]">{analysis.invalidation}</p>
        </div>
      </div>

      <div className="mt-4 border-t border-[#DCE5EF] pt-3 text-xs text-[#475569]">
        <p>Data as of {formatAsOf(analysis.as_of)} (delayed ~15 min)</p>
        <p className="mt-1">{analysis.disclaimer}</p>
      </div>
    </section>
  );
}
