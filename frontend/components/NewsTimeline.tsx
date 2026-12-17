import { ExternalLink } from "lucide-react";
import type { NewsData } from "@/lib/types";
import { formatAsOf, formatSignedPct } from "@/lib/format";

interface NewsTimelineProps {
  news: NewsData;
}

export function NewsTimeline({ news }: NewsTimelineProps) {
  return (
    <section
      aria-label="News Timeline"
      className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[#0F172A]">News &amp; Price Reaction</h2>
          <p className="text-xs text-[#475569]">
            {news.has_recent_news
              ? `14-day weighted sentiment: ${news.recent_14d_sentiment ?? 0}`
              : "No recent news in the last 14 days (neutral score applied)"}
          </p>
        </div>
        <span className="text-xs text-[#475569]">As of {formatAsOf(news.as_of)}</span>
      </div>

      {news.items.length === 0 ? (
        <p className="mt-4 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-4 text-sm text-[#475569]">
          {news.data_available
            ? "No recent NSE news headlines found for this share."
            : "News feed temporarily unavailable."}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {news.items.slice(0, 10).map((item, idx) => {
            const dotColor =
              item.sentiment > 0.15
                ? "bg-[#059669]"
                : item.sentiment < -0.15
                ? "bg-[#DC2626]"
                : "bg-[#94A3B8]";
            const moves = [
              { label: "1D", val: formatSignedPct(item.move_1d_pct) },
              { label: "5D", val: formatSignedPct(item.move_5d_pct) },
              { label: "20D", val: formatSignedPct(item.move_20d_pct) },
            ];
            return (
              <article
                key={idx}
                className="rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${dotColor}`}
                      aria-hidden="true"
                    />
                    <div>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sm font-medium text-[#0F172A] hover:text-[#0369A1]"
                      >
                        {item.title}
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                      <p className="mt-1 text-xs text-[#475569]">
                        {item.source} · {formatAsOf(item.published_at)} ·{" "}
                        <span className="capitalize">{item.event_type}</span>
                      </p>
                      <p className="mt-1 text-xs text-[#475569]">{item.one_line}</p>
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2 pl-5">
                  {moves.map((m) => (
                    <span
                      key={m.label}
                      className={`tabular-nums rounded-lg bg-white/85 backdrop-blur-md shadow-sm px-2.5 py-1 text-xs font-medium ${
                        m.val.tone === "up"
                          ? "text-[#059669]"
                          : m.val.tone === "down"
                          ? "text-[#DC2626]"
                          : "text-[#475569]"
                      }`}
                    >
                      {m.label}: {m.val.arrow} {m.val.text}
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
