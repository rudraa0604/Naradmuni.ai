import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to your Naradmuni.ai account to access your watchlist and voice profile.",
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
