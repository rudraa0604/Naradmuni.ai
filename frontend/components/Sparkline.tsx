interface SparklineProps {
  values: number[];
  positive: boolean;
}

export function Sparkline({ values, positive }: SparklineProps) {
  if (!values || values.length < 2) {
    return <span className="text-xs text-[#475569]">—</span>;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 84;
  const h = 28;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
      className="overflow-visible"
    >
      <polyline
        fill="none"
        stroke={positive ? "#059669" : "#DC2626"}
        strokeWidth="1.75"
        points={pts}
      />
    </svg>
  );
}
