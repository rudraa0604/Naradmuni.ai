"use client";

import Image from "next/image";

type GranthLogoSize = "xs" | "sm" | "md" | "lg";

const SIZE_MAP: Record<GranthLogoSize, { box: string; px: number; ring: string }> = {
  xs: { box: "h-6 w-6", px: 28, ring: "border border-amber-400" },
  sm: { box: "h-12 w-12 sm:h-14 sm:w-14", px: 56, ring: "border-2 border-amber-400/90" },
  md: { box: "h-20 w-20 sm:h-24 sm:w-24", px: 96, ring: "border-2 border-amber-400/95" },
  lg: { box: "h-28 w-28 sm:h-32 sm:w-32", px: 128, ring: "border-2 border-amber-400" },
};

export function NaradGranthLogo({ size = "md" }: { size?: GranthLogoSize }) {
  const cfg = SIZE_MAP[size];
  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full bg-emerald-950 shadow-[0_10px_28px_-6px_rgba(217,119,6,0.42)] ${cfg.box} ${cfg.ring}`}
    >
      <Image
        src="/logo-granth.jpg"
        alt="Naradmuni Granth circular emblem"
        width={cfg.px}
        height={cfg.px}
        priority={size === "lg" || size === "md"}
        className="h-full w-full rounded-full object-cover scale-[1.06]"
      />
    </div>
  );
}
