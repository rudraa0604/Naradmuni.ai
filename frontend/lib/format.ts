export function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatMarketCap(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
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
