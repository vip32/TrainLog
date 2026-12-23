import { useState } from "react";
import type { Activity } from "../domain/week";

const colors = [
  "var(--muted)",
  "#0a9c92",
  "#32a948",
  "#e4bc22",
  "#f27a28",
  "#e8395c",
  "#b745bb",
  "#7856d8",
];
export function ProfileChart({
  profile,
  expanded = false,
}: {
  profile: Activity["profile"];
  expanded?: boolean;
}) {
  const [selected, select] = useState(0);
  if (!profile) return expanded ? null : <>—</>;
  const { blocks, total, peak, source } = profile;
  const scale = Math.max(150, peak * 1.04);
  const paths = new Map<string, string>();
  let x = 0;
  for (const { end, intensity, zone } of blocks) {
    const next = ((end / total) * 1000).toFixed(2),
      y = (100 - (intensity / scale) * 100).toFixed(2);
    const color = colors[Math.min(zone, colors.length - 1)] ?? "var(--muted)";
    paths.set(color, `${paths.get(color) ?? ""}M${x} 100V${y}H${next}V100Z`);
    x = Number(next);
  }
  const label = `${source} · ${blocks.length} ${blocks.length === 1 ? "interval" : "intervals"} · Peak ${peak}% of threshold`;
  const focus = blocks[selected];
  const text = `Interval ${selected + 1} · ${focus?.intensity}% of threshold · ${focus?.zone ? `Z${focus.zone}` : "Unclassified"}`;
  return (
    <div className={expanded ? "profile expanded" : "profile"} title={label}>
      {expanded && <h3>{label}</h3>}
      <svg role="img" aria-label={label} viewBox="0 0 1000 100" preserveAspectRatio="none">
        <title>{label}</title>
        {[...paths].map(([color, d]) => (
          <path key={color} fill={color} d={d} />
        ))}
        <path
          d={`M0 ${100 - 10000 / scale}H1000`}
          stroke="var(--muted)"
          strokeOpacity=".7"
          strokeDasharray="3 4"
          vectorEffect="non-scaling-stroke"
        />
        {expanded && blocks.length > 1 && focus && (
          <path
            d={`M${(focus.end / total) * 1000} 0v100`}
            stroke="var(--text)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {expanded && (
        <>
          {blocks.length > 1 && (
            <input
              aria-label="Inspect interval"
              type="range"
              min="0"
              max={blocks.length - 1}
              aria-valuetext={text}
              value={selected}
              onChange={(e) => select(e.currentTarget.valueAsNumber)}
            />
          )}
          <small>{text}</small>
        </>
      )}
    </div>
  );
}
