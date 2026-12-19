import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Narad Muni Terminal",
  description: "Multi-market research terminal for Indian stocks, global markets, and crypto.",
  robots: { index: false, follow: false },
};

export default function TerminalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
