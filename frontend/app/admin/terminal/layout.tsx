import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terminal Admin",
  description: "Admin control panel for Terminal feature flags, user roles, and audit logs.",
  robots: { index: false, follow: false },
};

export default function AdminTerminalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
