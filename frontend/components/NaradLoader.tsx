"use client";

import Image from "next/image";
import { useLanguage } from "@/components/LanguageProvider";

interface NaradLoaderProps {
  variant?: "page" | "report" | "chart" | "compact";
  titleEn?: string;
  titleHi?: string;
  showSteps?: boolean;
}

export function NaradLoader({
  variant = "report",
  titleEn,
  titleHi,
  showSteps = false,
}: NaradLoaderProps) {
  const { lang } = useLanguage();
  const isHi = lang === "hi";

  const heightCls =
    variant === "page"
      ? "min-h-[calc(100vh-11rem)]"
      : variant === "chart"
      ? "h-80 sm:h-96"
      : variant === "compact"
      ? "py-8"
      : "min-h-[320px] py-10";

  const defaultTitleEn =
    variant === "chart"
      ? "Loading candlesticks..."
      : variant === "page"
      ? "Opening workspace..."
      : "Preparing market research...";

  const defaultTitleHi =
    variant === "chart"
      ? "कैंडलस्टिक चार्ट लोड हो रहा है..."
      : variant === "page"
      ? "पेज खुल रहा है..."
      : "बाज़ार रिपोर्ट तैयार हो रही है...";

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={isHi ? titleHi || defaultTitleHi : titleEn || defaultTitleEn}
      className={`glass-card flex w-full flex-col items-center justify-center rounded-2xl px-4 text-center ${heightCls}`}
    >
      {/* Dual Emerald-Gold Counter-Rotating Rings with Center Naradmuni Logo */}
      <div className="relative flex h-24 w-24 items-center justify-center">
        {/* Outer Emerald Ring */}
        <span
          aria-hidden="true"
          className="narad-ring-outer absolute inset-0 rounded-full border-[3px] border-transparent border-t-emerald-700 border-r-emerald-500"
        />
        {/* Inner Amber/Gold Ring spinning opposite direction */}
        <span
          aria-hidden="true"
          className="narad-ring-inner absolute inset-2 rounded-full border-[3px] border-transparent border-b-amber-500 border-l-amber-400"
        />
        {/* Small Center Naradmuni Circular Emblem */}
        <div className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border border-amber-300/80 bg-white shadow-sm">
          <Image
            src="/logo-circle.png"
            alt="Naradmuni AI loading"
            width={56}
            height={56}
            priority
            className="h-14 w-14 rounded-full object-cover"
          />
        </div>
      </div>

      {/* Subtle Market Heartbeat Pulse Wave */}
      <svg
        aria-hidden="true"
        viewBox="0 0 180 28"
        className="mt-3 h-6 w-40 text-emerald-700"
        fill="none"
      >
        <path
          d="M2 16 L36 16 L48 16 L58 6 L70 24 L82 10 L92 18 L106 14 L120 16 L178 16"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="narad-heartbeat-path"
        />
      </svg>

      <p className="mt-1.5 text-sm font-bold text-slate-900">
        {isHi ? titleHi || defaultTitleHi : titleEn || defaultTitleEn}
      </p>

      {/* Optional Progress Steps Strip */}
      {showSteps && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold">
          <span className="narad-step-1 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-700" aria-hidden="true" />
            {isHi ? "1. लाइव भाव व चार्ट" : "1. Prices & Chart"}
          </span>
          <span className="narad-step-2 inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-amber-700">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-700" aria-hidden="true" />
            {isHi ? "2. फंडामेंटल व न्यूज़" : "2. Data & News"}
          </span>
          <span className="narad-step-3 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-900">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-900" aria-hidden="true" />
            {isHi ? "3. मेंटर व स्कोर" : "3. Score & Mentor"}
          </span>
        </div>
      )}
    </div>
  );
}
