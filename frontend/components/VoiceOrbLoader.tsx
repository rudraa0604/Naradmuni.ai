"use client";

import dynamic from "next/dynamic";

const VoiceOrb = dynamic(
  () => import("@/components/VoiceOrb").then((m) => m.VoiceOrb),
  { ssr: false }
);

export function VoiceOrbLoader() {
  return <VoiceOrb />;
}
