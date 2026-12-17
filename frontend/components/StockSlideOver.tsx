"use client";

import Link from "next/link";
import { X, ArrowRight } from "lucide-react";
import type { ScannerItem } from "@/lib/types";
import { formatINR, formatSignedPct } from "@/lib/format";
import { Sparkline } from "./Sparkline";

interface StockSlideOverProps {
  item: ScannerItem | null;
  onClose: () => void;
}

export function StockSlideOver({ item, onClose }: StockSlideOverProps) {
  if (!item) return null;
  const pct = formatSignedPct(item.change_pct);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`${item.name} quick overview`}
    >
      <div className="flex h-full w-full max-w-md flex-col justify-between border-l border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-6 shadow-2xl">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="rounded-md bg-[#ECFDF5] px-2 py-0.5 text-xs font-semibold text-[#047857]">
                {item.symbol}
              </span>
              <h2 className="mt-2 text-xl font-bold text-[#0F172A]">{item.name}</h2>
              <p className="text-xs text-[#475569]">{item.sector}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close detail drawer"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-5 flex items-center justify-between rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-4">
            <div>
              <p className="tabular-nums text-2xl font-bold text-[#0F172A]">
                {formatINR(item.price)}
              </p>
              <p
                className={`tabular-nums text-sm font-semibold ${
                  pct.tone === "up" ? "text-[#059669]" : pct.tone === "down" ? "text-[#DC2626]" : "text-[#94A3B8]"
                }`}
              >
                {pct.arrow} {pct.text}
              </p>
            </div>
            <Sparkline values={item.sparkline} positive={item.change_pct >= 0} />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
              <p className="text-[#475569]">Potential Breakout</p>
              <p className="tabular-nums mt-1 text-base font-semibold text-[#059669]">
                {formatINR(item.breakout_level)}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
              <p className="text-[#475569]">Potential Breakdown</p>
              <p className="tabular-nums mt-1 text-base font-semibold text-[#DC2626]">
                {formatINR(item.breakdown_level)}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
              <p className="text-[#475569]">Volume vs 20D Avg</p>
              <p className="tabular-nums mt-1 text-base font-semibold text-[#0F172A]">
                {item.volume_ratio.toFixed(2)}x
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3">
              <p className="text-[#475569]">Quick Signal</p>
              <p className="tabular-nums mt-1 text-base font-semibold text-[#047857]">
                {item.signal_label} ({item.quick_score})
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-4">
            <p className="text-xs font-semibold text-[#475569]">Why it stands out</p>
            <p className="mt-1 text-sm text-[#0F172A]">{item.one_line_reason}</p>
          </div>
        </div>

        <div className="space-y-3 pt-4">
          <Link
            href={`/search?symbol=${encodeURIComponent(item.symbol)}`}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#047857] text-sm font-semibold text-white transition hover:brightness-105"
          >
            Open full analysis
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <p className="text-center text-[11px] text-[#475569]">
            Educational signal, not investment advice. Invest at your own risk.
          </p>
        </div>
      </div>
    </div>
  );
}
