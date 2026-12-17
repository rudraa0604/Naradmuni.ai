"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type { OHLCVBar } from "@/lib/types";
import {
  computeMentorFeed,
  type MentorFeedEntry,
  type MentorZoneType,
} from "@/lib/chartIndicators";
import { useLanguage } from "@/components/LanguageProvider";

interface NaradMentorFeedProps {
  bars: OHLCVBar[];
  symbol: string;
  support?: number[];
  resistance?: number[];
  intervalLabel?: string;
  compact?: boolean;
}

const ZONE_STYLE: Record<
  MentorZoneType,
  {
    badge: string;
    card: string;
    icon: "up" | "down" | "side";
    labelEn: string;
    labelHi: string;
  }
> = {
  call_bullish: {
    badge: "bg-emerald-50 text-emerald-800 border-emerald-200",
    card: "border-emerald-200/90 bg-gradient-to-br from-emerald-50/80 via-white to-white",
    icon: "up",
    labelEn: "Call-Side Bullish",
    labelHi: "कॉल-साइड बुलिश",
  },
  put_bearish: {
    badge: "bg-red-50 text-red-800 border-red-200",
    card: "border-red-200/90 bg-gradient-to-br from-red-50/80 via-white to-white",
    icon: "down",
    labelEn: "Put-Side Bearish",
    labelHi: "पुट-साइड बियरिश",
  },
  sideways_theta: {
    badge: "bg-amber-50 text-amber-800 border-amber-200",
    card: "border-amber-200/90 bg-gradient-to-br from-amber-50/80 via-white to-white",
    icon: "side",
    labelEn: "Sideways / Theta Risk",
    labelHi: "साइडवेज़ / थीटा जोखिम",
  },
};

function formatFeedTime(raw: string): string {
  if (!raw) return "";
  if (raw.includes(" ")) {
    const [datePart, timePart] = raw.split(" ");
    const mmdd = datePart.slice(5);
    return `${mmdd} · ${timePart.slice(0, 5)}`;
  }
  return raw;
}

export default function NaradMentorFeed({
  bars,
  symbol,
  support,
  resistance,
  intervalLabel,
  compact = false,
}: NaradMentorFeedProps) {
  const { lang } = useLanguage();
  const isHi = lang === "hi";
  const [zoneFilter, setZoneFilter] = useState<"all" | MentorZoneType>("all");
  const [showConceptGuide, setShowConceptGuide] = useState(false);

  const report = useMemo(
    () => computeMentorFeed(bars, { support, resistance }),
    [bars, support, resistance]
  );

  const filteredEntries = useMemo(() => {
    if (!report) return [];
    if (zoneFilter === "all") return report.entries;
    return report.entries.filter((e) => e.zone === zoneFilter);
  }, [report, zoneFilter]);

  if (!report) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <GraduationCap className="h-4 w-4 text-emerald-700" />
          <span>
            {isHi ? "नारदमुनि एजुकेशनल मेंटर फ़ीड" : "Naradmuni Educational Mentor Feed"}
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-600">
          {isHi
            ? "कैंडल संरचना विश्लेषण के लिए कम से कम 15 कैंडल्स आवश्यक हैं।"
            : "At least 15 candles are needed to generate live mentor study zones."}
        </p>
      </div>
    );
  }

  const curStyle = ZONE_STYLE[report.currentZone];

  const renderZoneIcon = (kind: "up" | "down" | "side", cls = "h-4 w-4") => {
    if (kind === "up") return <ArrowUpRight className={`${cls} text-emerald-700`} />;
    if (kind === "down") return <ArrowDownRight className={`${cls} text-red-700`} />;
    return <Activity className={`${cls} text-amber-700`} />;
  };

  const renderOutcomeBadge = (entry: MentorFeedEntry) => {
    if (entry.outcome === "follow_through") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
          <CheckCircle2 className="h-3 w-3" />
          {isHi ? "लक्ष्य पुष्टि" : "Follow-Through"}
        </span>
      );
    }
    if (entry.outcome === "invalidated") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
          <XCircle className="h-3 w-3" />
          {isHi ? "अमान्य" : "Invalidated"}
        </span>
      );
    }
    if (entry.outcome === "range_chop") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
          <AlertTriangle className="h-3 w-3" />
          {isHi ? "सीमित दायरा" : "Range Chop"}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
        <Clock className="h-3 w-3" />
        {isHi ? "निगरानी में" : "Observing"}
      </span>
    );
  };

  return (
    <section
      aria-label={isHi ? "नारदमुनि एजुकेशनल मेंटर फ़ीड" : "Naradmuni Educational Mentor Feed"}
      className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm backdrop-blur-md"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 border border-emerald-200">
            <GraduationCap className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-slate-900 truncate">
              {isHi ? "नारदमुनि मेंटर फ़ीड" : "Naradmuni Mentor Feed"}
            </h3>
            <p className="text-[11px] text-slate-600 truncate">
              {symbol} {intervalLabel ? `(${intervalLabel})` : ""} ·{" "}
              {isHi ? "रीयल-डेटा कैंडल अध्ययन" : "Live-candle educational study"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowConceptGuide((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <BookOpen className="h-3.5 w-3.5 text-emerald-700" />
          <span>{isHi ? "कॉल/पुट गाइड" : "CE / PE Guide"}</span>
        </button>
      </div>

      {/* Collapsible Call vs Put vs Theta Educational Explainer */}
      {showConceptGuide && (
        <div className="mt-2.5 rounded-xl border border-sky-200 bg-sky-50/70 p-2.5 text-[11px] leading-relaxed text-slate-700 space-y-1">
          <p>
            <strong className="text-emerald-800">
              {isHi ? "कॉल-साइड (CE):" : "Call-Side (CE):"}
            </strong>{" "}
            {isHi
              ? "जब बाज़ार ऊपर जाता है तब कॉल ऑप्शन का मूल्य बढ़ने की संभावना रहती है। यह तेज़ी की संरचना में देखा जाता है।"
              : "Call option value tends to rise when spot price moves upward toward higher study targets."}
          </p>
          <p>
            <strong className="text-red-800">
              {isHi ? "पुट-साइड (PE):" : "Put-Side (PE):"}
            </strong>{" "}
            {isHi
              ? "जब बाज़ार नीचे गिरता है तब पुट ऑप्शन का मूल्य बढ़ने की संभावना रहती है। यह मंदी की संरचना में देखा जाता है।"
              : "Put option value tends to rise when spot price falls below VWAP/EMA toward lower support."}
          </p>
          <p>
            <strong className="text-amber-800">
              {isHi ? "थीटा जोखिम (Sideways):" : "Theta Decay Risk:"}
            </strong>{" "}
            {isHi
              ? "जब भाव एक ही दायरे में फंसा रहे, तब समय बीतने के साथ कॉल और पुट दोनों के प्रीमियम में गिरावट आ सकती है।"
              : "When candles stay compressed inside narrow ranges, time decay (Theta) erodes both Call and Put premiums."}
          </p>
        </div>
      )}

      {/* Current Live Study Zone Card */}
      <div className={`mt-3 rounded-xl border p-3 ${curStyle.card}`}>
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${curStyle.badge}`}
          >
            {renderZoneIcon(curStyle.icon, "h-3.5 w-3.5")}
            {isHi ? report.currentTitleHi : report.currentTitleEn}
          </span>
          {report.rsi !== null && (
            <span className="text-[11px] font-semibold text-slate-600">
              RSI {report.rsi}
              {report.vwap !== null ? ` · VWAP ₹${report.vwap}` : ""}
            </span>
          )}
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-700">
          {isHi ? report.currentSummaryHi : report.currentSummaryEn}
        </p>

        <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-[11px]">
          <div className="rounded-lg border border-slate-200/80 bg-white/90 px-2 py-1.5">
            <div className="text-[10px] text-slate-500">{isHi ? "वर्तमान भाव" : "Spot"}</div>
            <div className="font-bold text-slate-900">₹{report.currentPrice}</div>
          </div>
          <div className="rounded-lg border border-emerald-200/80 bg-white/90 px-2 py-1.5">
            <div className="text-[10px] text-emerald-700">{isHi ? "अध्ययन लक्ष्य" : "Study Zone"}</div>
            <div className="font-bold text-emerald-800">₹{report.activeStudyZone}</div>
          </div>
          <div className="rounded-lg border border-red-200/80 bg-white/90 px-2 py-1.5">
            <div className="text-[10px] text-red-700">{isHi ? "अमान्यकरण" : "Invalidation"}</div>
            <div className="font-bold text-red-800">₹{report.activeInvalidation}</div>
          </div>
        </div>
      </div>

      {/* Historical Candle Accuracy Strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px]">
        <div className="font-semibold text-slate-700">
          {isHi ? "पिछली कैंडल समीक्षा:" : "Recent Candle Review:"}{" "}
          <span className="font-bold text-slate-900">{report.totalDirectional}</span>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-emerald-700 font-bold">
            {isHi ? "पुष्टि:" : "Hit:"} {report.followThroughCount}
          </span>
          <span className="text-red-700 font-bold">
            {isHi ? "अमान्य:" : "Inv:"} {report.invalidatedCount}
          </span>
          {report.followThroughPct !== null && (
            <span className="rounded-md bg-white border border-slate-200 px-1.5 py-0.5 font-extrabold text-slate-900">
              {report.followThroughPct}%
            </span>
          )}
        </div>
      </div>

      {/* Filter Pills */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: "all", en: "All", hi: "सभी" },
            { id: "call_bullish", en: "Call Bullish", hi: "कॉल बुलिश" },
            { id: "put_bearish", en: "Put Bearish", hi: "पुट बियरिश" },
            { id: "sideways_theta", en: "Theta Risk", hi: "थीटा जोखिम" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setZoneFilter(tab.id)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              zoneFilter === tab.id
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {isHi ? tab.hi : tab.en}
          </button>
        ))}
      </div>

      {/* Timestamped Feed Entries */}
      <div
        className={`mt-2.5 space-y-2 overflow-y-auto pr-1 ${
          compact ? "max-h-[280px]" : "max-h-[380px]"
        }`}
      >
        {filteredEntries.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">
            {isHi
              ? "इस फ़िल्टर के लिए हालिया कैंडल्स में कोई संरचना नहीं मिली।"
              : "No setups recorded for this filter in the recent candles."}
          </p>
        ) : (
          filteredEntries.map((entry) => {
            const st = ZONE_STYLE[entry.zone];
            return (
              <div
                key={entry.id}
                className="rounded-xl border border-slate-200/90 bg-white p-2.5 hover:border-slate-300 transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.badge}`}
                    >
                      {renderZoneIcon(st.icon, "h-3 w-3")}
                      {isHi ? st.labelHi : st.labelEn}
                    </span>
                    <span className="text-[10px] font-medium text-slate-500">
                      {formatFeedTime(entry.time)}
                    </span>
                  </div>
                  {renderOutcomeBadge(entry)}
                </div>

                <div className="mt-1.5 text-xs font-bold text-slate-900">
                  {isHi ? entry.triggerHi : entry.triggerEn}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  {isHi ? entry.explanationHi : entry.explanationEn}
                </p>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-1.5 text-[10px] text-slate-600">
                  <div className="flex items-center gap-2 font-semibold">
                    <span>@ ₹{entry.price}</span>
                    <span className="text-emerald-700">
                      {isHi ? "लक्ष्य" : "Zone"} ₹{entry.studyZone}
                    </span>
                    <span className="text-red-700">
                      {isHi ? "अमान्य" : "Inv"} ₹{entry.invalidation}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500">
                    {isHi ? entry.outcomeNoteHi : entry.outcomeNoteEn}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* SEBI Compliance Footer */}
      <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[10px] leading-snug text-slate-500">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-slate-500 mt-0.5" />
        <span>
          {isHi
            ? "केवल शैक्षिक अध्ययन के लिए। यह सेबी-पंजीकृत निवेश सलाह या ट्रेड निष्पादन नहीं है।"
            : "Educational chart study only — not SEBI-registered investment advice or trade execution."}
        </span>
      </div>
    </section>
  );
}
