"use client";

import { usePathname } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { VoiceOrbLoader } from "@/components/VoiceOrbLoader";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isFullscreenTerminal = pathname === "/terminal";
  const isFullscreenPaper = pathname === "/paper" || pathname === "/admin/dashboard";

  if (isFullscreenTerminal) {
    return <main className="h-[100dvh] w-screen overflow-hidden bg-[#0B1220]">{children}</main>;
  }

  if (isFullscreenPaper) {
    return <div className="min-h-[100dvh] w-full">{children}</div>;
  }

  return (
    <>
      <Navbar />
      <div className="flex-1 w-full min-w-0 overflow-x-clip">{children}</div>
      <VoiceOrbLoader />
      <Footer />
    </>
  );
}
