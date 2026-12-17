"use client";

import { Moon, Sun } from "lucide-react";

interface StarlightThemeSwitchProps {
  isDark: boolean;
  onToggle: () => void;
  compact?: boolean;
  label?: string;
}

export function StarlightThemeSwitch({
  isDark,
  onToggle,
  compact = false,
  label,
}: StarlightThemeSwitchProps) {
  const defaultTitle = isDark
    ? "Night Mode active — Switch to Day Mode"
    : "Day Mode active — Switch to Night Mode";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={label || defaultTitle}
      title={label || defaultTitle}
      onClick={onToggle}
      className={`relative inline-flex shrink-0 items-center rounded-full border transition-all duration-300 ${
        compact ? "h-7 w-[50px] p-0.5 sm:h-8 sm:w-[60px]" : "h-9 w-[66px] p-1"
      } ${
        isDark
          ? "starlight-sky-night border-amber-400/50 shadow-[0_0_16px_rgba(251,191,36,0.28)]"
          : "starlight-sky-day border-amber-300 shadow-xs"
      }`}
    >
      {/* Subtle twinkling star dot on left side during Night Mode */}
      <span
        aria-hidden="true"
        className={`absolute left-2 sm:left-2.5 top-1.5 sm:top-2 h-1 w-1 rounded-full bg-amber-200 transition-opacity duration-300 ${
          isDark ? "opacity-90" : "opacity-0"
        }`}
      />
      <span
        aria-hidden="true"
        className={`absolute left-3.5 sm:left-4 bottom-1.5 sm:bottom-2 h-0.5 w-0.5 rounded-full bg-white transition-opacity duration-300 ${
          isDark ? "opacity-80" : "opacity-0"
        }`}
      />

      {/* Sliding Sun / Moon Thumb */}
      <span
        className={`flex items-center justify-center rounded-full shadow-sm transition-transform duration-300 ${
          compact ? "h-5 w-5 sm:h-6 sm:w-6" : "h-7 w-7"
        } ${
          isDark
            ? `${compact ? "translate-x-[22px] sm:translate-x-[28px]" : "translate-x-[30px]"} bg-slate-900 text-amber-300 ring-1 ring-amber-400/60`
            : "translate-x-0 bg-white text-amber-600 ring-1 ring-amber-300"
        }`}
      >
        {isDark ? (
          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </span>
    </button>
  );
}
