"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Printer,
  Quote,
  Search,
  Volume2,
  VolumeX,
} from "lucide-react";

import { GRANTH_CHAPTERS } from "@/lib/granthData";
import { NaradGranthLogo } from "@/components/granth/NaradGranthLogo";
import { ChartTypeSvg, PatternSvg } from "@/components/granth/GranthDiagrams";
import { useLanguage } from "@/components/LanguageProvider";
import { speakText } from "@/lib/voice";

const READ_KEY = "narad:granth-read-ids";

export default function NaradGranthPage() {
  const { lang } = useLanguage();
  const isHi = lang === "hi";

  const [activeId, setActiveId] = useState<string>(GRANTH_CHAPTERS[0].id);
  const [query, setQuery] = useState("");
  const [readIds, setReadIds] = useState<string[]>([]);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const raw = localStorage.getItem(READ_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setReadIds(parsed.filter((x) => typeof x === "string"));
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const filteredChapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GRANTH_CHAPTERS;
    return GRANTH_CHAPTERS.filter((ch) => {
      const text = [
        ch.titleEn,
        ch.titleHi,
        ch.subtitleEn,
        ch.subtitleHi,
        ch.tagEn,
        ...ch.blocks.flatMap((b) => [
          b.headingEn,
          b.headingHi,
          b.bodyEn,
          b.bodyHi,
          ...(b.pointsEn ?? []),
          ...(b.pointsHi ?? []),
        ]),
        ...(ch.patternVisuals?.flatMap((p) => [p.nameEn, p.nameHi, p.meaningEn, p.meaningHi]) ?? []),
        ...(ch.chartVisuals?.flatMap((c) => [c.titleEn, c.titleHi, c.descEn, c.descHi]) ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return text.includes(q);
    });
  }, [query]);

  const currentIdx = useMemo(() => {
    const idx = GRANTH_CHAPTERS.findIndex((c) => c.id === activeId);
    return idx >= 0 ? idx : 0;
  }, [activeId]);

  const chapter = GRANTH_CHAPTERS[currentIdx];
  const prevChapter = currentIdx > 0 ? GRANTH_CHAPTERS[currentIdx - 1] : null;
  const nextChapter =
    currentIdx < GRANTH_CHAPTERS.length - 1 ? GRANTH_CHAPTERS[currentIdx + 1] : null;

  const isCompleted = readIds.includes(chapter.id);

  const toggleCompleted = (id: string) => {
    setReadIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(READ_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleSelectChapter = (id: string) => {
    if (speaking && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }
    setActiveId(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSpeakChapter = async () => {
    if (speaking) {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setSpeaking(false);
      return;
    }
    const text = [
      isHi ? chapter.titleHi : chapter.titleEn,
      isHi ? chapter.subtitleHi : chapter.subtitleEn,
      ...chapter.blocks.map((b) =>
        [
          isHi ? b.headingHi : b.headingEn,
          isHi ? b.bodyHi : b.bodyEn,
          ...((isHi ? b.pointsHi : b.pointsEn) ?? []),
        ].join(". ")
      ),
      isHi ? chapter.quoteHi : chapter.quoteEn,
    ].join(". ");

    setSpeaking(true);
    await speakText(text, isHi ? "hi" : "en", "female");
    setSpeaking(false);
  };

  const progressPct = Math.round((readIds.length / GRANTH_CHAPTERS.length) * 100);

  return (
    <main className="mx-auto w-full max-w-[1320px] overflow-x-clip px-3 sm:px-4 py-5 sm:py-7">
      {/* Granth Header Banner with Custom Open-Book Narad Emblem */}
      <section className="glass-panel rounded-2xl sm:rounded-3xl p-4 sm:p-6 print:hidden">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <NaradGranthLogo size="lg" />
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 sm:text-3xl">
                {isHi
                  ? "नारदमुनि ग्रंथ स्टॉक मार्केट बुक"
                  : "Naradmuni Granth Stock Market Book"}
              </h1>
              <p className="mt-1 max-w-2xl text-xs sm:text-sm text-slate-600">
                {isHi
                  ? "हर नए निवेशक के लिए आसान, सचित्र और नियमबद्ध मार्गदर्शिका — चार्ट्स, कैंडलस्टिक्स, इंडिकेटर्स, ऑप्शंस और जोखिम अनुशासन।"
                  : "Step-by-step illustrated textbook for beginners: NSE/BSE basics, fundamental checklist, chart anatomy, 12 candlesticks, indicators, options, swing vs intraday & discipline."}
              </p>
            </div>
          </div>

          {/* Reading Progress + Print / Voice Actions */}
          <div className="flex flex-col items-start md:items-end gap-2.5 shrink-0">
            <div className="w-full md:w-56 rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-xs">
              <div className="flex items-center justify-between font-bold text-slate-900">
                <span>{isHi ? "पठन प्रगति" : "Book Progress"}</span>
                <span className="text-emerald-700">
                  {readIds.length}/{GRANTH_CHAPTERS.length} ({progressPct}%)
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-700 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSpeakChapter()}
                className={speaking ? "btn-primary" : "btn-secondary"}
              >
                {speaking ? (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                )}
                <span>
                  {speaking
                    ? isHi ? "रोकें" : "Stop Reading"
                    : isHi ? "अध्याय सुनें" : "Listen Chapter"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="btn-secondary"
              >
                <Printer className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>{isHi ? "A4 प्रिंट / PDF" : "Print A4 / PDF"}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main Two-Column Book Layout: Chapter Sidebar + A4 Sheet */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[310px_1fr] lg:items-start [&>*]:min-w-0">
        {/* Left Chapter Table of Contents + Search */}
        <aside className="glass-panel rounded-2xl p-4 lg:sticky lg:top-20 print:hidden">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isHi
                  ? "खोजें: Hammer, RSI, Theta, P/E..."
                  : "Search topic: Hammer, RSI, Theta, PE..."
              }
              aria-label="Search chapters in Naradmuni Granth"
              className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <p className="mt-3 px-1 text-xs font-bold text-slate-600">
            {isHi ? "विषय सूची (8 अध्याय)" : "Table of Contents (8 Chapters)"}
          </p>

          <nav aria-label="Naradmuni Granth Chapters" className="mt-2 space-y-1.5">
            {filteredChapters.length === 0 ? (
              <p className="px-2 py-4 text-xs text-slate-600">
                {isHi ? "कोई मेल खाता अध्याय नहीं मिला।" : "No matching chapter found."}
              </p>
            ) : (
              filteredChapters.map((ch) => {
                const active = ch.id === chapter.id;
                const done = readIds.includes(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleSelectChapter(ch.id)}
                    className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                      active
                        ? "border-emerald-600 bg-emerald-50/90 shadow-xs"
                        : "border-transparent bg-white/80 hover:border-emerald-200"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        active
                          ? "bg-emerald-700 text-white"
                          : done
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {done ? "✓" : ch.num}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900">
                        {isHi ? ch.titleHi : ch.titleEn}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {isHi ? ch.tagHi : ch.tagEn} · {ch.readTimeMin}{" "}
                        {isHi ? "मिनट" : "min"}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </nav>
        </aside>

        {/* Right A4 Book Page Sheet */}
        <article
          aria-label={`Chapter ${chapter.num}`}
          className="granth-a4-page mx-auto w-full max-w-[820px] rounded-2xl border-2 border-amber-300/70 p-5 sm:p-9 shadow-[0_24px_60px_-20px_rgba(180,83,9,0.22)] print:border print:shadow-none"
        >
          {/* Decorative Book Header Bar with Corner Seal Emblem on Every Page */}
          <div className="flex items-center justify-between gap-3 border-b border-amber-200/80 pb-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 font-bold text-white">
                {isHi ? `अध्याय ${chapter.num}` : `Chapter ${chapter.num}`}
              </span>
              <span className="font-semibold text-amber-700">
                {isHi ? chapter.tagHi : chapter.tagEn}
              </span>
              <span className="text-slate-600">
                · {isHi
                  ? `पृष्ठ ${chapter.num} / ${GRANTH_CHAPTERS.length}`
                  : `A4 Page ${chapter.num} of ${GRANTH_CHAPTERS.length}`}
              </span>
            </div>
            <NaradGranthLogo size="sm" />
          </div>

          <h2 className="mt-5 text-2xl font-extrabold leading-snug text-slate-900 sm:text-3xl">
            {isHi ? chapter.titleHi : chapter.titleEn}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
            {isHi ? chapter.subtitleHi : chapter.subtitleEn}
          </p>

          {/* Theory Blocks */}
          <div className="mt-6 space-y-6">
            {chapter.blocks.map((block) => (
              <section
                key={block.headingEn}
                className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 sm:p-5"
              >
                <h3 className="text-base font-bold text-slate-900 sm:text-lg">
                  {isHi ? block.headingHi : block.headingEn}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {isHi ? block.bodyHi : block.bodyEn}
                </p>
                {(isHi ? block.pointsHi : block.pointsEn) && (
                  <ul className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-xs sm:text-sm leading-relaxed text-slate-900">
                    {((isHi ? block.pointsHi : block.pointsEn) ?? []).map((pt, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-700" aria-hidden="true" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          {/* Chapter 3: Chart Types Visual Diagrams */}
          {chapter.chartVisuals && (
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {chapter.chartVisuals.map((cv) => (
                <div
                  key={cv.kind}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                >
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-2">
                    <ChartTypeSvg kind={cv.kind} />
                  </div>
                  <h4 className="mt-3 text-sm font-bold text-slate-900">
                    {isHi ? cv.titleHi : cv.titleEn}
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {isHi ? cv.descHi : cv.descEn}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Chapter 4: 12 Candlestick Patterns Atlas with Real SVGs */}
          {chapter.patternVisuals && (
            <div className="mt-6 grid gap-3.5 sm:grid-cols-2">
              {chapter.patternVisuals.map((pat) => {
                const badgeCls =
                  pat.bias === "Bullish"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : pat.bias === "Bearish"
                    ? "bg-red-50 text-red-700 border-red-200"
                    : "bg-amber-50 text-amber-700 border-amber-200";
                return (
                  <div
                    key={pat.kind}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <div className="flex items-start gap-3">
                      <div className="rounded-xl border border-slate-100 bg-slate-50 p-1.5">
                        <PatternSvg kind={pat.kind} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <h4 className="text-sm font-bold text-slate-900">
                            {isHi ? pat.nameHi : pat.nameEn}
                          </h4>
                          <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${badgeCls}`}>
                            {pat.bias}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                          {isHi ? pat.meaningHi : pat.meaningEn}
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 border-t border-slate-100 pt-2 text-xs font-medium text-emerald-700">
                      <strong>{isHi ? "पुष्टि:" : "Check:"}</strong>{" "}
                      {isHi ? pat.confirmHi : pat.confirmEn}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Practice CTA inside Chapter */}
          {chapter.tryAction && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/75 px-4 py-3.5 print:hidden">
              <p className="text-xs sm:text-sm font-semibold text-slate-900">
                {isHi
                  ? "जो पढ़ा उसे अभी लाइव डेटा पर आज़माकर देखें:"
                  : "See this concept live on real Indian market data:"}
              </p>
              <Link href={chapter.tryAction.href} className="btn-primary">
                <span>{isHi ? chapter.tryAction.labelHi : chapter.tryAction.labelEn}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}

          {/* A4 Page Footer Quote (Present at Bottom of EVERY Chapter Page) */}
          <blockquote className="mt-8 rounded-2xl border border-amber-300/80 bg-amber-50/70 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <Quote className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold italic leading-relaxed text-slate-900">
                  &ldquo;{isHi ? chapter.quoteHi : chapter.quoteEn}&rdquo;
                </p>
                <footer className="mt-1.5 text-xs font-bold text-amber-700">
                  — {isHi ? chapter.quoteAuthorHi : chapter.quoteAuthorEn}
                </footer>
              </div>
            </div>
          </blockquote>

          {/* Bottom Book Pagination Controls */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-amber-200/80 pt-4 print:hidden">
            {prevChapter ? (
              <button
                type="button"
                onClick={() => handleSelectChapter(prevChapter.id)}
                className="btn-secondary"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isHi ? `पिछला (${prevChapter.num})` : `Prev (Ch ${prevChapter.num})`}
                </span>
              </button>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={() => toggleCompleted(chapter.id)}
              className={isCompleted ? "btn-primary" : "btn-secondary"}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isCompleted
                  ? isHi ? "पढ़ लिया ✓" : "Completed ✓"
                  : isHi ? "अध्याय पूरा चिह्नित करें" : "Mark Chapter Read"}
              </span>
            </button>

            {nextChapter ? (
              <button
                type="button"
                onClick={() => handleSelectChapter(nextChapter.id)}
                className="btn-primary"
              >
                <span>
                  {isHi ? `अगला (${nextChapter.num})` : `Next (Ch ${nextChapter.num})`}
                </span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <Link href="/search" className="btn-primary">
                <span>{isHi ? "रिसर्च शुरू करें" : "Start Researching"}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        </article>
      </div>
    </main>
  );
}
