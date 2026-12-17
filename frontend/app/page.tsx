import Image from "next/image";

import { LandingHeroCopy } from "@/components/LandingHeroCopy";
import { LandingInteractiveSlides } from "@/components/LandingInteractiveSlides";
import { AboutDeveloperSection } from "@/components/AboutDeveloperSection";

export default function LandingPage() {
  return (
    <main className="mx-auto w-full max-w-[1280px] overflow-x-clip px-3 sm:px-4 pb-10 pt-3.5 sm:pt-7 [&>*]:min-w-0">
      {/* SLIDE 1: GLOWING LOGO GLASSMORPHIC LANDING HERO */}
      <section
        aria-label="Naradmuni AI Hero Landing"
        className="glass-panel relative overflow-hidden rounded-2xl sm:rounded-3xl px-3.5 py-5 sm:px-8 sm:py-9"
      >
        {/* Soft glassmorphic light orbs behind hero */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-emerald-300/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-amber-300/30 blur-3xl"
        />

        <div className="relative grid gap-6 lg:gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-center [&>*]:min-w-0">
          <LandingHeroCopy />

          {/* Glowing Circular Naradmuni AI Logo Showcase */}
          <div className="flex flex-col items-center justify-center">
            <div className="relative flex items-center justify-center p-3">
              {/* Outer animated glowing halo */}
              <div
                aria-hidden="true"
                className="animate-logo-aura absolute inset-2 rounded-full bg-gradient-to-tr from-emerald-400/55 via-amber-300/65 to-emerald-500/50"
              />
              {/* Subtle rotating glass ring */}
              <div
                aria-hidden="true"
                className="animate-spin-slow absolute inset-0 rounded-full border border-dashed border-amber-400/70"
              />
              {/* Frosted glass medallion */}
              <div className="animate-float-slow glass-card relative rounded-full p-2 shadow-[0_16px_40px_-10px_rgba(217,119,6,0.35)] ring-2 ring-amber-400/80">
                <Image
                  src="/logo-circle.png"
                  alt="Naradmuni AI glowing circular emblem — Search, Analyze, Compare"
                  width={260}
                  height={260}
                  priority
                  className="h-40 w-40 rounded-full object-cover sm:h-56 sm:w-56 lg:h-64 lg:w-64"
                />
              </div>
            </div>
            <p className="notranslate mt-1.5 text-center text-xs font-semibold tracking-wide text-emerald-700">
              नारद मुनी AI · Search • Analyze • Compare
            </p>
          </div>
        </div>
      </section>

      {/* SEPARATE SCROLL-ANIMATED SLIDES & INTERACTIVE RESEARCH TABS */}
      <div className="mt-8 sm:mt-12">
        <LandingInteractiveSlides />
      </div>

      {/* ABOUT NARADMUNI & DEVELOPER PROFILE SECTION */}
      <AboutDeveloperSection />
    </main>
  );
}
