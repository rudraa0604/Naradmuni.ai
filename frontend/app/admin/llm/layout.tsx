import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "LLM Router Admin",
  description: "Owner-only free LLM provider health, usage counters, and circuit breaker status.",
};

export default function AdminLlmLayout({ children }: { children: React.ReactNode }) {
  return children;
}
