export function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPrice(value: number | null | undefined, currency?: string | null): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const cur = (currency || "INR").toUpperCase();
  if (cur === "PTS" || cur === "INDEX") {
    return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
  }
  if (cur === "USD") {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: value < 1 ? 4 : 2,
    }).format(value);
  }
  if (cur !== "INR") {
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: cur,
        maximumFractionDigits: 2,
      }).format(value);
    } catch {
      return `${value.toFixed(2)} ${cur}`;
    }
  }
  return formatINR(value);
}

export function formatMarketCap(value: number | null | undefined, currency?: string | null): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const cur = (currency || "INR").toUpperCase();
  if (cur === "USD") {
    if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
    if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
    if (value >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
    return `$${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)}`;
  }
  const crore = value / 1e7;
  if (crore >= 100000) {
    return `₹${(crore / 100000).toFixed(2)} Lakh Cr`;
  }
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(crore)} Cr`;
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatSignedPct(value: number | null | undefined): {
  text: string;
  arrow: string;
  tone: "up" | "down" | "neutral";
} {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return { text: "—", arrow: "", tone: "neutral" };
  }
  if (value > 0) {
    return { text: `+${value.toFixed(2)}%`, arrow: "▲", tone: "up" };
  }
  if (value < 0) {
    return { text: `${value.toFixed(2)}%`, arrow: "▼", tone: "down" };
  }
  return { text: "0.00%", arrow: "•", tone: "neutral" };
}

export function formatAsOf(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return iso;
  }
}
