"use client";

import type { OptionsAnalysisResponse, StockAnalysisResponse } from "@/lib/types";
import { formatAsOf, formatINR, formatMarketCap, formatNumber, formatSignedPct } from "@/lib/format";

function A4Header({
  title,
  symbol,
  asOf,
  lang,
}: {
  title: string;
  symbol: string;
  asOf: string;
  lang: "en" | "hi";
}) {
  const isHi = lang === "hi";
  return (
    <header className="flex items-start justify-between border-b-2 border-emerald-700 pb-3">
      <div>
        <p className="text-xs font-bold text-emerald-700">
          Naradmuni.ai — {isHi ? "शैक्षिक शेयर अनुसंधान शीट (A4)" : "Educational Research Report (A4 Sheet)"}
        </p>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-900">
          {title} <span className="text-lg font-bold text-emerald-700">({symbol})</span>
        </h1>
      </div>
      <div className="text-right text-xs text-slate-600">
        <p className="font-semibold text-slate-900">{isHi ? "डेटा समय:" : "As of:"} {formatAsOf(asOf)}</p>
        <p className="mt-0.5">
          {isHi ? "निर्माता: रुद्र प्रताप चौरसिया" : "Built by: Rudra Pratap Chaurasiya"}
        </p>
      </div>
    </header>
  );
}

function A4SebiFooter({ disclaimer, lang }: { disclaimer: string; lang: "en" | "hi" }) {
  const isHi = lang === "hi";
  return (
    <footer className="mt-5 rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
      <p className="font-bold text-slate-900">
        {isHi
          ? "SEBI बाज़ार जोखिम अस्वीकरण (महत्वपूर्ण सूचना):"
          : "SEBI Market Risk Disclosure & Educational Disclaimer:"}
      </p>
      <p className="mt-1">
        {isHi
          ? "शेयर बाज़ार (इक्विटी और फ्यूचर्स/ऑप्शंस) में निवेश पूरी तरह बाज़ार जोखिमों के अधीन है। Naradmuni.ai एक शैक्षिक अनुसंधान प्लेटफॉर्म है, यह SEBI-पंजीकृत निवेश सलाहकार या ब्रोकर नहीं है। यहाँ दिए गए स्कोर, स्तर और विश्लेषण केवल अध्ययन हेतु हैं — कोई Buy/Sell अनुशंसा नहीं। लाभ या हानि की जिम्मेदारी पूरी तरह निवेशक की स्वयं की है।"
          : `${disclaimer} Investments in securities market are subject to market risks. Naradmuni.ai is strictly an educational research platform and not a SEBI-registered advisor. All decisions are solely at your own risk.`}
      </p>
    </footer>
  );
}

export function StockAnalysisA4Sheet({
  data,
  lang,
}: {
  data: StockAnalysisResponse;
  lang: "en" | "hi";
}) {
  const isHi = lang === "hi";
  const pct = formatSignedPct(data.overview.change_pct);

  return (
    <section
      aria-label="Printable A4 Stock Research Report"
      className="hidden print:block mx-auto max-w-[780px] bg-white text-slate-900 space-y-4 text-xs"
    >
      <A4Header title={data.overview.name} symbol={data.symbol} asOf={data.as_of} lang={lang} />

      {/* Snapshot Strip */}
      <div className="grid grid-cols-4 gap-2">
        <div className="rounded-lg border border-slate-300 p-2.5">
          <p className="text-slate-600">{isHi ? "वर्तमान भाव" : "Current Price"}</p>
          <p className="mt-0.5 text-base font-extrabold">{formatINR(data.overview.price)}</p>
          <p className="font-semibold text-slate-700">{pct.text}</p>
        </div>
        <div className="rounded-lg border border-slate-300 p-2.5">
          <p className="text-slate-600">{isHi ? "नारदमुनि स्कोर" : "Naradmuni Score"}</p>
          <p className="mt-0.5 text-base font-extrabold text-emerald-700">{data.score}/100</p>
          <p className="font-semibold">{data.label} ({data.confidence})</p>
        </div>
        <div className="rounded-lg border border-slate-300 p-2.5">
          <p className="text-slate-600">{isHi ? "मार्केट कैप / सेक्टर" : "Market Cap / Sector"}</p>
          <p className="mt-0.5 font-bold">{formatMarketCap(data.overview.market_cap)}</p>
          <p className="text-slate-600">{data.overview.sector || "NSE Equity"}</p>
        </div>
        <div className="rounded-lg border border-slate-300 p-2.5">
          <p className="text-slate-600">{isHi ? "52-सप्ताह रेंज" : "52-Week Range"}</p>
          <p className="mt-0.5 font-bold">
            {formatINR(data.overview.week52_low)} – {formatINR(data.overview.week52_high)}
          </p>
          <p className="text-slate-600">Data: {data.overview.data_quality || "delayed"}</p>
        </div>
      </div>

      {/* Verdict Summary */}
      <div className="rounded-lg border border-emerald-300 bg-emerald-50/40 p-3">
        <p className="font-bold text-emerald-800">
          {isHi ? "नारद मुनि की राय (सारांश):" : "Narad Muni's Clear View:"}
        </p>
        <p className="mt-1 leading-relaxed text-slate-900">{data.summary}</p>
        <p className="mt-1.5 font-bold text-red-700">
          {isHi ? "अमान्यकरण स्तर:" : "Invalidation:"} {data.invalidation}
        </p>
      </div>

      {/* Reasons For vs Key Risks */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-emerald-200 p-3">
          <p className="font-bold text-emerald-800">{isHi ? "सकारात्मक बिंदु:" : "Reasons For:"}</p>
          <ul className="mt-1.5 space-y-1">
            {data.reasons_for.map((r, i) => (
              <li key={i}>• {r}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-red-200 p-3">
          <p className="font-bold text-red-700">{isHi ? "मुख्य जोखिम:" : "Key Risks:"}</p>
          <ul className="mt-1.5 space-y-1">
            {data.risks.map((r, i) => (
              <li key={i}>• {r}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Technicals & Fundamentals Two-Column Matrix */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-slate-300 p-3 space-y-1.5">
          <p className="font-bold text-slate-900">
            {isHi ? "टेक्निकल व मुख्य स्तर:" : "Technicals & Support/Resistance:"}
          </p>
          <p>Trend: <strong>{data.technicals.latest.trend_state}</strong> · RSI(14): <strong>{formatNumber(data.technicals.latest.rsi14, 1)}</strong></p>
          <p>SMA 50 / 200: <strong>{formatINR(data.technicals.latest.sma50)} / {formatINR(data.technicals.latest.sma200)}</strong></p>
          <p>Support: <strong>{data.levels.support.slice(0, 2).map((s) => formatINR(s)).join(", ") || "N/A"}</strong></p>
          <p>Resistance: <strong>{data.levels.resistance.slice(0, 2).map((r) => formatINR(r)).join(", ") || "N/A"}</strong></p>
        </div>

        <div className="rounded-lg border border-slate-300 p-3 space-y-1.5">
          <p className="font-bold text-slate-900">
            {isHi ? "फंडामेंटल और 5-साल बैकटेस्ट:" : "Fundamentals & 5-Year Backtest:"}
          </p>
          <p>
            P/E: <strong>{formatNumber(data.fundamentals.pe_ratio, 1)}</strong> · ROE: <strong>{formatNumber(data.fundamentals.roe_pct, 1)}%</strong> · ROCE: <strong>{formatNumber(data.fundamentals.roce_pct, 1)}%</strong>
          </p>
          <p>
            Debt/Equity: <strong>{formatNumber(data.fundamentals.debt_to_equity, 2)}</strong> · Rev Growth: <strong>{formatNumber(data.fundamentals.revenue_growth_pct, 1)}%</strong>
          </p>
          <p>
            {data.backtest.strategy_label} (Test): <strong>{data.backtest.test_period.total_return_pct}%</strong> vs Buy &amp; Hold: <strong>{data.backtest.test_period.buy_hold_return_pct}%</strong>
          </p>
          <p>
            Max Drawdown: <strong>{data.backtest.test_period.max_drawdown_pct}%</strong> · Sharpe: <strong>{formatNumber(data.backtest.test_period.sharpe_ratio, 2)}</strong>
          </p>
        </div>
      </div>

      {/* Latest News Summary */}
      {data.news.items.length > 0 && (
        <div className="rounded-lg border border-slate-300 p-3">
          <p className="font-bold text-slate-900">
            {isHi ? "प्रमुख समाचार व प्रभाव:" : "Recent Headlines & Sentiment:"}
          </p>
          <ul className="mt-1.5 space-y-1">
            {data.news.items.slice(0, 4).map((n, i) => (
              <li key={i}>
                • <strong>{n.source}:</strong> {n.title}
              </li>
            ))}
          </ul>
        </div>
      )}

      <A4SebiFooter disclaimer={data.disclaimer} lang={lang} />
    </section>
  );
}

export function OptionsAnalysisA4Sheet({
  data,
  lang,
}: {
  data: OptionsAnalysisResponse;
  lang: "en" | "hi";
}) {
  const isHi = lang === "hi";
  const pct = formatSignedPct(data.overview.change_pct);

  return (
    <section
      aria-label="Printable A4 Options Analysis Report"
      className="hidden print:block mx-auto max-w-[780px] bg-white text-slate-900 space-y-4 text-xs"
    >
      <A4Header
        title={`${data.instrument.name} Options`}
        symbol={data.instrument.symbol}
        asOf={data.as_of}
        lang={lang}
      />

      <div className="grid grid-cols-4 gap-2">
        <div className="rounded-lg border border-slate-300 p-2.5">
          <p className="text-slate-600">{isHi ? "स्पॉट भाव" : "Spot Price"}</p>
          <p className="mt-0.5 text-base font-extrabold">{formatINR(data.overview.price)}</p>
          <p className="font-semibold">{pct.text}</p>
        </div>
        <div className="rounded-lg border border-slate-300 p-2.5">
          <p className="text-slate-600">{isHi ? "सेटअप दिशा" : "Setup Bias"}</p>
          <p className="mt-0.5 text-base font-extrabold text-emerald-700">{data.live_setup.bias}</p>
          <p>{data.live_setup.confidence} ({data.live_setup.score}/100)</p>
        </div>
        <div className="rounded-lg border border-slate-300 p-2.5">
          <p className="text-slate-600">{isHi ? "प्री-मार्केट" : "Pre-Market"}</p>
          <p className="mt-0.5 font-bold">{data.pre_market.expected_open_bias}</p>
          <p>VIX: {formatNumber(data.pre_market.vix_level, 2)}</p>
        </div>
        <div className="rounded-lg border border-slate-300 p-2.5">
          <p className="text-slate-600">PCR / Max Pain</p>
          <p className="mt-0.5 font-bold">
            {formatNumber(data.option_chain.pcr, 2)} / {data.option_chain.max_pain ?? "—"}
          </p>
          <p>Exp: {data.option_chain.expiry || "Weekly"}</p>
        </div>
      </div>

      <div className="rounded-lg border border-emerald-300 bg-emerald-50/40 p-3 space-y-1">
        <p className="font-bold text-emerald-800">
          {isHi ? "नारद मुनि की राय व प्रमुख स्तर:" : "Narad Muni's Clear View & Levels:"}
        </p>
        <p className="leading-relaxed">{data.live_setup.ai_commentary}</p>
        <p>
          VWAP: <strong>{data.live_setup.vwap ?? "—"}</strong> · Pivot: <strong>{data.live_setup.pivot ?? "—"}</strong> · R1/S1: <strong>{data.live_setup.r1 ?? "—"} / {data.live_setup.s1 ?? "—"}</strong>
        </p>
        <p className="font-bold text-red-700">Invalidation: {data.live_setup.invalidation}</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-emerald-200 p-3">
          <p className="font-bold text-emerald-800">Signals &amp; Hints:</p>
          <ul className="mt-1 space-y-1">
            {data.live_setup.trigger_reasons.map((t, i) => (
              <li key={i}>• {t}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-red-200 p-3">
          <p className="font-bold text-red-700">Risks:</p>
          <ul className="mt-1 space-y-1">
            {data.live_setup.key_risks.map((k, i) => (
              <li key={i}>• {k}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Top ATM Option Strikes */}
      {data.option_chain.strikes.length > 0 && (
        <div className="rounded-lg border border-slate-300 p-3">
          <p className="mb-1.5 font-bold text-slate-900">
            {isHi ? "प्रमुख ATM स्ट्राइक चेन:" : "Key ATM Option Strikes:"}
          </p>
          <table className="w-full text-left text-[11px] tabular-nums">
            <thead>
              <tr className="border-b border-slate-300 text-slate-600">
                <th className="py-1">Call OI</th>
                <th className="py-1">Call LTP</th>
                <th className="py-1">Strike</th>
                <th className="py-1">Put LTP</th>
                <th className="py-1">Put OI</th>
              </tr>
            </thead>
            <tbody>
              {data.option_chain.strikes.slice(0, 9).map((s) => (
                <tr key={s.strike} className={s.is_atm ? "bg-amber-50 font-bold" : "border-b border-slate-100"}>
                  <td className="py-1">{s.call_oi?.toLocaleString("en-IN") ?? "—"}</td>
                  <td className="py-1">{formatINR(s.call_ltp)}</td>
                  <td className="py-1">{s.strike} {s.is_atm ? "(ATM)" : ""}</td>
                  <td className="py-1">{formatINR(s.put_ltp)}</td>
                  <td className="py-1">{s.put_oi?.toLocaleString("en-IN") ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <A4SebiFooter disclaimer={data.disclaimer} lang={lang} />
    </section>
  );
}
