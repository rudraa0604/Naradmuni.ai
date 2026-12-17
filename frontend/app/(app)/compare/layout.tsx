import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Compare Two Shares",
  description:
    "Side-by-side comparison of two Indian NSE/BSE shares across score, technicals, fundamentals, and backtests.",
};

export default function CompareLayout({ children }: { children: React.ReactNode }) {
  return children;
}
