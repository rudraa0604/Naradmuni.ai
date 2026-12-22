"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Bookmark,
  BookOpen,
  Building2,
  ChevronDown,
  GitCompare,
  Globe,
  Home,
  Layers,
  LineChart,
  Mic,
  Search,
  Terminal,
  User,
} from "lucide-react";

import { SUPPORTED_LANGUAGES, useLanguage, type AppLanguage } from "@/components/LanguageProvider";
import { useTheme } from "@/components/ThemeProvider";
import { StarlightThemeSwitch } from "@/components/StarlightThemeSwitch";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home, exact: true },
  { href: "/search", label: "Search", icon: Search, exact: false },
  { href: "/charts", label: "Charts", icon: LineChart, exact: false },
  { href: "/options", label: "Options", icon: Layers, exact: false },
  { href: "/live", label: "Live", icon: Activity, exact: false },
  { href: "/compare", label: "Compare", icon: GitCompare, exact: false },
  { href: "/watchlist", label: "Saved", icon: Bookmark, exact: false },
  { href: "/ipo", label: "IPO", icon: Building2, exact: false },
  { href: "/granth", label: "Granth", icon: BookOpen, exact: false },
  { href: "/terminal", label: "Terminal", icon: Terminal, exact: false },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, setLang, translating } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const isHi = lang === "hi";

  const PAGE_TITLES: Record<string, { en: string; hi: string }> = {
    "/search": { en: "Share Search", hi: "शेयर सर्च" },
    "/charts": { en: "Pro Charts", hi: "प्रो चार्ट्स" },
    "/options": { en: "Options & Mentor", hi: "ऑप्शन और मेंटर" },
    "/live": { en: "Live Market", hi: "लाइव मार्केट" },
    "/compare": { en: "Compare Shares", hi: "शेयर तुलना" },
    "/watchlist": { en: "Saved Watchlist", hi: "सेव्ड वॉचलिस्ट" },
    "/ipo": { en: "IPO Tracker", hi: "आईपीओ ट्रैकर" },
    "/granth": { en: "Naradmuni Granth", hi: "नारदमुनि ग्रंथ" },
    "/login": { en: "Account & Voice", hi: "अकाउंट व वॉइस" },
    "/register": { en: "Create Account", hi: "नया अकाउंट" },
    "/privacy": { en: "Privacy Policy", hi: "गोपनीयता नीति" },
    "/terms": { en: "Terms & Conditions", hi: "नियम व शर्तें" },
    "/admin/llm": { en: "LLM Monitor", hi: "LLM मॉनिटर" },
    "/admin/terminal": { en: "Terminal Admin", hi: "टर्मिनल एडमिन" },
    "/terminal": { en: "Narad Muni Terminal", hi: "नारद मुनि टर्मिनल" },
  };

  const currentPageTitle =
    Object.entries(PAGE_TITLES).find(([prefix]) => pathname?.startsWith(prefix))?.[1] ?? {
      en: "Workspace",
      hi: "पेज",
    };

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-emerald-900/15 bg-white/80 backdrop-blur-xl shadow-[0_6px_28px_-10px_rgba(6,78,59,0.12)]">
        <div className="mx-auto flex h-14 sm:h-16 w-full max-w-[1440px] items-center justify-between gap-1 sm:gap-2 lg:gap-2.5 px-2 sm:px-3 xl:px-4">
          {/* Brand */}
          <Link
            href="/"
            className="notranslate group flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2 text-[14px] sm:text-base xl:text-lg font-bold text-slate-900"
          >
            <span className="relative flex h-7 w-7 sm:h-8 sm:w-8 xl:h-10 xl:w-10 shrink-0 items-center justify-center rounded-full shadow-[0_0_16px_rgba(245,158,11,0.42)] ring-2 ring-amber-400/75 transition group-hover:scale-105 group-hover:shadow-[0_0_24px_rgba(5,150,105,0.45)]">
              <Image
                src="/logo-circle.png"
                alt="Naradmuni AI logo"
                width={40}
                height={40}
                className="h-7 w-7 sm:h-8 sm:w-8 xl:h-10 xl:w-10 rounded-full object-cover"
                priority
              />
            </span>
            <span className="truncate whitespace-nowrap">
              Naradmuni<span className="text-emerald-700">.ai</span>
            </span>
          </Link>

          {/* Curved-Notch Tab Bar harmonized to emerald-gold theme — fits cleanly from 1024px laptops up to widescreens */}
          <nav
            aria-label="Primary"
            className="relative hidden min-w-0 items-start self-stretch lg:flex"
          >
            {/* Left concave outer curve wing */}
            <svg
              aria-hidden="true"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              className="mt-0 hidden h-5 w-5 shrink-0 text-[#0B2E26] drop-shadow-[0_4px_8px_rgba(4,120,87,0.15)] xl:block 2xl:h-6 2xl:w-6"
            >
              <path d="M0,0 L24,0 L24,24 C24,10 14,0 0,0 Z" fill="currentColor" />
            </svg>

            <div className="flex h-[48px] items-center gap-0.5 rounded-b-[20px] border-x border-b border-emerald-400/30 bg-[#0B2E26] px-2 shadow-[0_12px_28px_-8px_rgba(4,120,87,0.35)] xl:h-[52px] xl:rounded-b-[24px] xl:px-2 2xl:h-[54px] 2xl:gap-1 2xl:rounded-b-[26px] 2xl:px-2.5">
              {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
                const active = exact ? pathname === "/" : Boolean(pathname?.startsWith(href));
                const isGranth = href === "/granth";
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full text-[11px] font-semibold transition-all duration-200 xl:h-9 xl:text-[11.5px] 2xl:h-10 2xl:gap-1.5 2xl:text-xs ${
                      isGranth
                        ? "px-2 ring-1 ring-amber-400/45 2xl:px-3"
                        : "px-2 xl:px-2 2xl:px-2.5"
                    } ${
                      active
                        ? "bg-emerald-700 text-white shadow-[0_0_20px_rgba(16,185,129,0.45)]"
                        : "text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {isGranth ? (
                      <Image
                        src="/logo-granth.jpg"
                        alt=""
                        width={24}
                        height={24}
                        className="h-4.5 w-4.5 shrink-0 rounded-full object-cover scale-[1.06] ring-1 ring-amber-300 xl:h-5 xl:w-5 2xl:h-6 2xl:w-6"
                      />
                    ) : (
                      <Icon className="hidden h-3 w-3 shrink-0 xl:block 2xl:h-3.5 2xl:w-3.5" aria-hidden="true" />
                    )}
                    <span>{label}</span>
                  </Link>
                );
              })}
            </div>

            {/* Right concave outer curve wing */}
            <svg
              aria-hidden="true"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              className="mt-0 hidden h-5 w-5 shrink-0 text-[#0B2E26] drop-shadow-[0_4px_8px_rgba(4,120,87,0.15)] xl:block 2xl:h-6 2xl:w-6"
            >
              <path d="M0,0 L24,0 C10,0 0,10 0,24 Z" fill="currentColor" />
            </svg>
          </nav>

          {/* Compact Nav for medium/tablet screens */}
          <nav
            aria-label="Tablet Navigation"
            className="no-scrollbar hidden min-w-0 flex-1 items-center justify-center gap-1 overflow-x-auto px-1 md:flex lg:hidden"
          >
            {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
              const active = exact ? pathname === "/" : Boolean(pathname?.startsWith(href));
              return (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold transition ${
                    active
                      ? "bg-emerald-700 text-white shadow-sm"
                      : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-700"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right side: Gold Rush EN | हिं + Starlight Day/Night + Account */}
          <div className="flex shrink-0 items-center gap-1 xl:gap-2">
            {/* Gold Rush Language Pill + All-Language dropdown */}
            <div className="relative flex items-center gap-0.5 sm:gap-1 rounded-full border border-amber-400/45 bg-[#0B2E26] p-0.5 sm:p-1 shadow-[0_4px_16px_-4px_rgba(217,119,6,0.28)]">
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`notranslate btn-pill !px-1.5 sm:!px-2.5 !py-0.5 sm:!py-1 !text-[11px] sm:!text-xs ${
                  lang === "en" ? "gold-rush-active" : "text-slate-300 hover:text-white"
                }`}
                aria-label="Switch website language to English"
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang("hi")}
                className={`notranslate btn-pill !px-1.5 sm:!px-2.5 !py-0.5 sm:!py-1 !text-[11px] sm:!text-xs ${
                  lang === "hi" ? "gold-rush-active" : "text-slate-300 hover:text-white"
                }`}
                aria-label="Switch website language to Hindi"
              >
                हिं
              </button>

              <button
                type="button"
                onClick={() => setLangMenuOpen((v) => !v)}
                aria-expanded={langMenuOpen}
                aria-label="Open all languages website translator"
                title="Translate website to any Indian or global language"
                className={`btn-pill !px-1.5 sm:!px-2 !py-0.5 sm:!py-1 !text-[11px] sm:!text-xs ${
                  lang !== "en" && lang !== "hi"
                    ? "gold-rush-active"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Globe className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${translating ? "animate-spin" : ""}`} aria-hidden="true" />
                {lang !== "en" && lang !== "hi" && (
                  <span className="notranslate">
                    {SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.short || lang}
                  </span>
                )}
                <ChevronDown className="hidden sm:inline h-3 w-3" aria-hidden="true" />
              </button>

              {langMenuOpen && (
                <div className="notranslate fixed sm:absolute right-2 sm:right-0 top-14 sm:top-12 z-50 w-52 max-w-[calc(100vw-1rem)] rounded-2xl border border-emerald-200 bg-white/95 p-1.5 shadow-2xl backdrop-blur-xl">
                  <p className="px-2.5 py-1.5 text-xs font-bold text-emerald-700">
                    Website Translator
                  </p>
                  <div className="max-h-64 overflow-y-auto">
                    {SUPPORTED_LANGUAGES.map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => {
                          setLang(item.code as AppLanguage);
                          setLangMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-medium transition ${
                          lang === item.code
                            ? "bg-emerald-50 font-semibold text-emerald-700"
                            : "text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <span>{item.label}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">
                          {item.short}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <StarlightThemeSwitch
              isDark={theme === "dark"}
              onToggle={toggleTheme}
              compact
              label={theme === "dark" ? "Switch website to Day Mode" : "Switch website to Night Mode"}
            />

            <Link
              href="/login"
              aria-label="Account & Voice Settings"
              title="Account & Voice Settings"
              className="inline-flex h-8 w-8 2xl:h-10 2xl:w-auto shrink-0 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white/95 p-0 2xl:px-3.5 text-xs font-semibold text-slate-900 shadow-xs transition hover:border-emerald-300 hover:bg-emerald-50/70"
            >
              <User className="h-3.5 w-3.5 2xl:h-4 2xl:w-4 text-emerald-700" aria-hidden="true" />
              <span className="hidden 2xl:inline whitespace-nowrap">Account</span>
            </Link>
          </div>
        </div>

        {/* Mobile All-Tabs Scrollable Pill Strip */}
        <nav
          aria-label="Mobile Quick Tabs"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-emerald-900/10 bg-white/70 px-3 py-1.5 md:hidden"
        >
          {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
            const active = exact ? pathname === "/" : Boolean(pathname?.startsWith(href));
            const isGranth = href === "/granth";
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full py-1 text-xs font-semibold transition ${
                  isGranth ? "px-3 ring-1 ring-amber-400/50" : "px-2.5"
                } ${
                  active
                    ? "bg-emerald-700 text-white shadow-xs"
                    : "border border-slate-200/80 bg-white/90 text-slate-600 hover:border-emerald-300"
                }`}
              >
                {isGranth ? (
                  <Image
                    src="/logo-granth.jpg"
                    alt=""
                    width={20}
                    height={20}
                    className="h-5 w-5 shrink-0 rounded-full object-cover scale-[1.06] ring-1 ring-amber-400"
                  />
                ) : (
                  <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      {/* Global Back Bar on every inner page (Desktop & Mobile) */}
      {pathname && pathname !== "/" && (
        <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-3 px-3 sm:px-4 pt-2.5 print:hidden">
          <button
            type="button"
            onClick={handleBack}
            className="btn-secondary !h-8 !rounded-full !px-3"
            aria-label={isHi ? "पिछले पेज पर वापस जाएँ" : "Go back to previous page"}
          >
            <ArrowLeft className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>{isHi ? "पीछे जाएँ" : "Back"}</span>
          </button>

          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Link href="/" className="font-semibold text-emerald-700 hover:underline">
              {isHi ? "होम" : "Home"}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-slate-900">
              {isHi ? currentPageTitle.hi : currentPageTitle.en}
            </span>
          </div>
        </div>
      )}

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-emerald-900/10 bg-[#0B2E26]/95 text-slate-300 backdrop-blur-xl md:hidden"
      >
        {[NAV_ITEMS[1], NAV_ITEMS[2], NAV_ITEMS[4], NAV_ITEMS[8]].map(({ href, label, icon: Icon }) => {
          const active = pathname?.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-medium ${
                active ? "text-white" : "text-slate-300"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label === "Live Market" ? "Live" : label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => {
            window.dispatchEvent(new CustomEvent("narad:toggle-voice"));
          }}
          className="btn-pill flex min-h-[56px] flex-col justify-center rounded-none text-amber-400"
          aria-label="Toggle Narad Voice Assistant"
        >
          <Mic className="h-4 w-4" aria-hidden="true" />
          <span>Voice</span>
        </button>
      </nav>
    </>
  );
}
