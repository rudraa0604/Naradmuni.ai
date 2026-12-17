import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create Account",
  description: "Register on Naradmuni.ai to save shares to your watchlist.",
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return children;
}
