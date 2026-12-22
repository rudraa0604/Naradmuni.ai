import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description:
    "Educational research terms for Naradmuni.ai. Not a SEBI-registered investment advisor.",
};

export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-[720px] px-4 py-10">
      <h1 className="text-3xl font-bold text-[#0F172A]">Terms &amp; Conditions</h1>
      <p className="mt-2 text-xs text-[#475569]">Last updated: December 17, 2026</p>

      <nav
        aria-label="Table of Contents"
        className="mt-6 rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-4 text-sm"
      >
        <p className="font-semibold text-[#0F172A]">Contents</p>
        <ul className="mt-2 space-y-1 text-[#0369A1]">
          <li><a href="#educational" className="hover:underline">1. Educational Research Only (Not SEBI Advice)</a></li>
          <li><a href="#risk" className="hover:underline">2. No Guarantees &amp; Market Risk</a></li>
          <li><a href="#data" className="hover:underline">3. Data Accuracy &amp; Delays</a></li>
          <li><a href="#liability" className="hover:underline">4. Limitation of Liability</a></li>
        </ul>
      </nav>

      <div className="mt-8 space-y-8 text-sm leading-relaxed text-[#475569]">
        <section id="educational">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            1. Educational Research Only (Not SEBI Advice)
          </h2>
          <p className="mt-2">
            Naradmuni.ai is an educational stock research and data aggregation tool for Indian,
            global, and crypto markets. Naradmuni.ai is NOT a SEBI-registered investment advisor,
            broker, or research analyst. It never places real orders. It offers virtual-money
            paper trading inside <code>/terminal</code> for education only, and nothing on this
            site or spoken by the voice assistant is a recommendation to buy, sell, or hold any
            security.
          </p>
        </section>

        <section id="risk">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            2. No Guarantees &amp; Market Risk
          </h2>
          <p className="mt-2">
            Bullish, Neutral, and Bearish signals are automated educational summaries of past
            prices, ratios, news headlines, and backtests. Past performance and backtest
            simulations do not predict future results. Stock market investments carry risk of
            capital loss. You make all investment decisions at your own risk.
          </p>
        </section>

        <section id="data">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            3. Data Accuracy &amp; Delays
          </h2>
          <p className="mt-2">
            Free market quotes and fundamentals may be delayed (typically ~15 minutes), incomplete,
            or temporarily unavailable. Always verify numbers with official exchange filings
            (NSE/BSE) before making financial decisions.
          </p>
        </section>

        <section id="liability">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            4. Limitation of Liability
          </h2>
          <p className="mt-2">
            Naradmuni.ai and its creators are not liable for any financial loss, trading loss,
            or damages resulting from the use of this tool or reliance on any signal, chart,
            or backtest displayed on this platform.
          </p>
        </section>
      </div>
    </main>
  );
}
