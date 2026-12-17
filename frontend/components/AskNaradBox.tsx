"use client";

import { useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { askStockQuestion } from "@/lib/api";

interface AskNaradBoxProps {
  symbol: string;
  simpleMode: boolean;
  lang: "en" | "hi" | "hinglish";
}

interface QaItem {
  question: string;
  answer: string;
  provider: string;
}

const SUGGESTIONS = [
  "What are the main risks here?",
  "Is valuation cheap or expensive?",
  "Where are the key support and resistance levels?",
];

export function AskNaradBox({ symbol, simpleMode, lang }: AskNaradBoxProps) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<QaItem[]>([]);
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submitQuestion = async (qText: string) => {
    const trimmed = qText.trim();
    if (trimmed.length < 2 || asking) return;
    setAsking(true);
    setErr(null);
    try {
      const res = await askStockQuestion(symbol, trimmed, simpleMode, lang);
      setHistory((prev) => [
        ...prev,
        { question: res.question, answer: res.answer, provider: res.provider_used },
      ]);
      setQuestion("");
    } catch (e) {
      setErr(
        e instanceof Error
          ? e.message
          : "Could not answer right now. Max 10 questions per hour."
      );
    } finally {
      setAsking(false);
    }
  };

  return (
    <section
      aria-label="Ask Naradmuni follow-up questions"
      className="w-full max-w-full overflow-hidden rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-[#0F172A]">
          <MessageSquare className="h-5 w-5 text-[#047857]" aria-hidden="true" />
          Ask Naradmuni
        </h2>
        <span className="text-xs text-[#475569]">Max 10 questions / hour</span>
      </div>
      <p className="mt-1 text-xs text-[#475569]">
        Answers are strictly grounded in this share&apos;s computed analysis numbers.
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={asking}
            onClick={() => submitQuestion(s)}
            className="min-h-[34px] rounded-lg border border-[#DCE5EF] bg-[#F8FAFC] px-2.5 text-xs text-[#475569] hover:border-[#047857] hover:text-[#0F172A]"
          >
            {s}
          </button>
        ))}
      </div>

      {history.length > 0 && (
        <div className="mt-4 space-y-3">
          {history.map((item, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3.5 text-sm"
            >
              <p className="text-xs font-semibold text-[#047857]">Q: {item.question}</p>
              <p className="mt-1.5 leading-relaxed text-[#0F172A]">{item.answer}</p>
              <p className="mt-1 text-[11px] text-[#475569]">
                Source: {item.provider} · Educational signal only
              </p>
            </div>
          ))}
        </div>
      )}

      {err && (
        <p role="alert" className="mt-3 text-xs text-[#DC2626]">
          {err}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="mt-4 flex gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about risks, P/E, support, or trend..."
          aria-label="Ask a follow-up question about this share"
          className="h-11 min-w-0 flex-1 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-3 sm:px-3.5 text-sm text-[#0F172A] placeholder-[#475569]"
        />
        <button
          type="submit"
          disabled={asking || question.trim().length < 2}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#047857] px-3.5 sm:px-4 text-sm font-semibold text-white hover:bg-[#065F46] disabled:opacity-40"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {asking ? "..." : "Ask"}
        </button>
      </form>
    </section>
  );
}
