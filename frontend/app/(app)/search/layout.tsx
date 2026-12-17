import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Analyze a Share",
  description:
    "Deep research for any NSE/BSE Indian share: interactive chart, indicators, fundamentals, news, backtest, and signal.",
};

export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
