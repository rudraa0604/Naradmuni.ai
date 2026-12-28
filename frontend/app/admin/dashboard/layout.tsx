import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Command Center",
  description: "Owner-only private research workspace.",
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminDashboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
