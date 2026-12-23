export type Values = readonly (number | null)[];
export function scale(series: Values[], fallback = [0, 1]) {
  const points = series.flat().filter((v): v is number => v != null);
  const low = points.length ? Math.min(...points) : (fallback[0] ?? 0);
  const high = points.length ? Math.max(...points) : (fallback[1] ?? 1);
  const pad = Math.max(1, (high - low) * 0.12);
  return { low: low - pad, high: high + pad };
}
export function Trace({
  values,
  color,
  range,
  dash = false,
  markers = [],
}: {
  values: Values;
  color: string;
  range: ReturnType<typeof scale>;
  dash?: boolean;
  markers?: boolean[];
}) {
  let path = "";
  const dots = [];
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    const x = (1000 * i) / Math.max(1, values.length - 1);
    const y = value == null ? 95 : ((range.high - value) / (range.high - range.low)) * 100;
    if (value != null)
      path += `${values[i - 1] == null ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    if (markers[i] || (value != null && values[i - 1] == null && values[i + 1] == null))
      dots.push(
        <span
          key={x}
          className="dot"
          style={{
            left: `${x / 10}%`,
            top: `${y}%`,
            color,
            background: dash ? "transparent" : value == null ? "var(--surface)" : color,
          }}
        />,
      );
  }
  return (
    <>
      <svg aria-hidden="true" className="trace" viewBox="0 0 1000 100" preserveAspectRatio="none">
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth="2.25"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          strokeDasharray={dash ? "7 5" : undefined}
        />
      </svg>
      {dots}
    </>
  );
}
