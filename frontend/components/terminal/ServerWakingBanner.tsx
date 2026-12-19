"use client";

import { useEffect, useRef, useState } from "react";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

export function ServerWakingBanner({ onReady }: { onReady?: () => void }) {
  const [status, setStatus] = useState<"checking" | "waking" | "ready">("checking");
  const [attempt, setAttempt] = useState(0);
  const onReadyRef = useRef(onReady);
  const wasWakingRef = useRef(false);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const ping = async (n: number) => {
      try {
        const res = await fetch(`${API_BASE}/health`, {
          method: "GET",
          cache: "no-store",
        });
        if (!cancelled && res.ok) {
          setStatus("ready");
          // Only trigger reload callback if the server actually woke up from sleep
          if (wasWakingRef.current) {
            wasWakingRef.current = false;
            onReadyRef.current?.();
          }
          return;
        }
      } catch {
        // Server may be waking up from free-tier sleep
      }
      if (cancelled) return;
      wasWakingRef.current = true;
      setStatus("waking");
      setAttempt(n + 1);
      const delayMs = Math.min(15000, 1500 * Math.pow(1.5, Math.min(n, 6)));
      timer = setTimeout(() => {
        void ping(n + 1);
      }, delayMs);
    };

    void ping(0);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (status === "ready" || status === "checking") {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-amber-400/50 bg-[#131C2E] px-3 py-2 text-xs text-amber-300"
    >
      <p className="font-semibold">
        Server is waking up, please wait... (attempt {attempt})
      </p>
    </div>
  );
}
