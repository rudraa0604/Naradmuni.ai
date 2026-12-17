"use client";

import { useEffect, useState } from "react";
import Script from "next/script";

const CONSENT_KEY = "naradmuni_cookie_consent";
const ANALYTICS_ID = process.env.NEXT_PUBLIC_ANALYTICS_ID || "";

export function AnalyticsLoader() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    const check = () => {
      try {
        const raw = localStorage.getItem(CONSENT_KEY);
        if (!raw) return setAllowed(false);
        const parsed = JSON.parse(raw);
        setAllowed(Boolean(parsed?.analytics));
      } catch {
        setAllowed(false);
      }
    };
    const id = setTimeout(check, 0);
    window.addEventListener("narad:cookie-consent-updated", check);
    return () => {
      clearTimeout(id);
      window.removeEventListener("narad:cookie-consent-updated", check);
    };
  }, []);

  if (!allowed || !ANALYTICS_ID) return null;

  // Free analytics only: Google Analytics 4 (G-...) or Cloudflare Web Analytics (token)
  if (ANALYTICS_ID.startsWith("G-")) {
    return (
      <>
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${ANALYTICS_ID}`}
          strategy="afterInteractive"
        />
        <Script id="ga4-init" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${ANALYTICS_ID}', { anonymize_ip: true });`}
        </Script>
      </>
    );
  }

  return (
    <Script
      defer
      src="https://static.cloudflareinsights.com/beacon.min.js"
      data-cf-beacon={JSON.stringify({ token: ANALYTICS_ID })}
      strategy="afterInteractive"
    />
  );
}
