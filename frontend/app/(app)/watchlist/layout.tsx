import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Watchlist",
  description: "Manage your saved NSE and BSE Indian shares on Naradmuni.ai.",
};

export default function WatchlistLayout({ children }: { children: React.ReactNode }) {
  return children;
}
