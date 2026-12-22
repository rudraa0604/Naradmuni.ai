import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Naradmuni.ai handles your account, watchlist, cookies, analytics, and voiceprint embedding data.",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-[720px] px-4 py-10">
      <h1 className="text-3xl font-bold text-[#0F172A]">Privacy Policy</h1>
      <p className="mt-2 text-xs text-[#475569]">Last updated: December 17, 2026</p>

      <nav
        aria-label="Table of Contents"
        className="mt-6 rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-4 text-sm"
      >
        <p className="font-semibold text-[#0F172A]">Contents</p>
        <ul className="mt-2 space-y-1 text-[#0369A1]">
          <li><a href="#account" className="hover:underline">1. Account &amp; Watchlist Data</a></li>
          <li><a href="#voice" className="hover:underline">2. Voice Data &amp; Voiceprint Embeddings</a></li>
          <li><a href="#cookies" className="hover:underline">3. Cookies &amp; Analytics</a></li>
          <li><a href="#third-parties" className="hover:underline">4. Third-Party Services</a></li>
          <li><a href="#rights" className="hover:underline">5. Your Rights &amp; Contact</a></li>
        </ul>
      </nav>

      <div className="mt-8 space-y-8 text-sm leading-relaxed text-[#475569]">
        <section id="account">
          <h2 className="text-lg font-semibold text-[#0F172A]">1. Account &amp; Watchlist Data</h2>
          <p className="mt-2">
            When you create an account, we store your email address, an argon2id one-way
            password hash (we never store plain passwords), the stock symbols you save
            to your watchlist, and any virtual-money paper trading wallets, orders, trades,
            and journal notes you create inside <code>/terminal</code>. Paper trading uses
            virtual balances only — we never collect brokerage passwords, real funds, PAN,
            DP ID, or IPO application numbers. Login sessions use an HTTP-only cookie.
          </p>
        </section>

        <section id="voice">
          <h2 className="text-lg font-semibold text-[#0F172A]">2. Voice Data &amp; Voiceprint Embeddings</h2>
          <p className="mt-2">
            Microphone listening starts only when you activate the Voice Orb and grant browser
            permission, and stops automatically if you switch tabs or close the page. Wake-word
            detection (&ldquo;Hello Narad&rdquo;) runs locally in your browser.
          </p>
          <p className="mt-2">
            If you enroll your voice with explicit consent, we store ONLY a numerical speaker
            voiceprint embedding vector to recognize your voice. Raw audio recordings are
            deleted immediately after processing and are never stored on our servers. You can
            delete your voiceprint at any time from Voice Settings or by deleting your account.
          </p>
        </section>

        <section id="cookies">
          <h2 className="text-lg font-semibold text-[#0F172A]">3. Cookies &amp; Analytics</h2>
          <p className="mt-2">
            Essential session cookies are used only when you sign in. Optional analytics
            load only after you click &ldquo;Accept&rdquo; on the cookie consent banner. You
            can change or withdraw your choice anytime via &ldquo;Cookie settings&rdquo; in
            the footer.
          </p>
        </section>

        <section id="third-parties">
          <h2 className="text-lg font-semibold text-[#0F172A]">4. Third-Party Services</h2>
          <p className="mt-2">
            Market quotes, financial ratios, and news headlines are fetched by our backend
            from public market data providers (Yahoo Finance / NSE India) and Google News RSS.
            To write explanations we send public market data to third-party AI providers on free
            plans: Google AI Studio (Gemini), Groq, Cerebras, OpenRouter (`:free` models only),
            Cloudflare Workers AI, NVIDIA NIM, Hugging Face Inference Router, and (only when
            explicitly opted in for public market data via <code>MISTRAL_ALLOWED=true</code>)
            Mistral. We never send your email, password, user ID, watchlist, voice audio, or
            voiceprint embedding to any AI provider.
          </p>
        </section>

        <section id="rights">
          <h2 className="text-lg font-semibold text-[#0F172A]">5. Your Rights &amp; Contact</h2>
          <p className="mt-2">
            You can permanently delete your account, watchlist, and voiceprint directly from
            the Account page. For privacy questions or data requests, email{" "}
            <a href="mailto:rudraa0604@gmail.com" className="text-[#0369A1] hover:underline">
              rudraa0604@gmail.com
            </a>.
          </p>
        </section>
      </div>
    </main>
  );
}
