import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terminal Data Health",
  description: "Live provider status, failover logs, and request budgets for Narad Muni Terminal.",
  robots: { index: false, follow: false },
};

export default function DataHealthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
