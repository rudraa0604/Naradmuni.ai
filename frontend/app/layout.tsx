import type { Metadata } from "next";
import { Inter, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { VoiceOrbLoader } from "@/components/VoiceOrbLoader";
import { CookieBanner } from "@/components/CookieBanner";
import { AnalyticsLoader } from "@/components/AnalyticsLoader";
import { LanguageProvider } from "@/components/LanguageProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import { WelcomeLandingSplash } from "@/components/WelcomeLandingSplash";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const notoDevanagari = Noto_Sans_Devanagari({
  variable: "--font-devanagari",
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Naradmuni.ai — Indian Stock Research & Signals",
    template: "%s | Naradmuni.ai",
  },
  description:
    "AI-assisted research for NSE & BSE Indian shares: charts, technicals, fundamentals, news, backtests, and educational signals.",
  openGraph: {
    type: "website",
    siteName: "Naradmuni.ai",
    title: "Naradmuni.ai — Research any Indian share in seconds",
    description:
      "Charts, technicals, fundamentals, news, backtests, and educational signals for Indian shares.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Naradmuni.ai — Research any Indian share in seconds",
    description:
      "Charts, technicals, fundamentals, news, backtests, and educational signals for Indian shares.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${notoDevanagari.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full w-full flex flex-col overflow-x-clip">
        <ThemeProvider>
          <LanguageProvider>
            <WelcomeLandingSplash />
            <Navbar />
            <div className="flex-1 w-full min-w-0 overflow-x-clip">{children}</div>
            <VoiceOrbLoader />
            <CookieBanner />
            <AnalyticsLoader />
            <Footer />
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
