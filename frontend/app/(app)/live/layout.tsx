import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Live NSE Market Scanner",
  description:
    "Track live NSE top gainers, losers, 52-week highs and lows, volume spikes, and bullish scanner signals.",
};

export default function LiveLayout({ children }: { children: React.ReactNode }) {
  return children;
}
