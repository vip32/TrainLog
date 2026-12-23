import type { Activity } from "./activity";

export const methods = {
  totals: "recorded-2",
  fitness: "daily-provider-load-v1",
  steady: "middle-hour-v1",
  benchmark: "matched-output-2",
  guidance: "observed-load-1",
  zones: "native-duration-2",
} as const;
export type Unit = "min" | "m" | "points" | "count";
export type Measure = {
  value: number | null;
  unit: Unit;
  observed: number;
  eligible: number;
  sourceIds: string[];
  method: string;
  version: string;
};
export function measure(
  rows: readonly Activity[],
  key: "minutes" | "elevation" | "load" | "distanceMetres",
  unit: Unit,
): Measure {
  const known = rows.filter((a) => {
    const v = a[key];
    return v != null && v >= 0 && Number.isFinite(v);
  });
  return {
    value: known.length ? known.reduce((n, a) => n + (a[key] ?? 0), 0) : null,
    unit,
    observed: known.length,
    eligible: rows.length,
    sourceIds: known.map((a) => a.id),
    method: methods.totals,
    version: rows.map((a) => [a.id, a.recording, a[key]].join(":")).join("|"),
  };
}
export function resolveIdentity(rows: readonly Activity[]) {
  const seen = new Set<string>();
  return rows.filter((a) => {
    if (seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  });
}
export function possibleDuplicates(rows: readonly Activity[]) {
  const unique = resolveIdentity(rows);
  const ordered = unique
    .filter((a) => a.start?.includes("T"))
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const pairs: [Activity, Activity][] = [];
  for (const [i, a] of ordered.entries()) {
    for (let j = i + 1; j < ordered.length; j++) {
      const b = ordered[j];
      if (!b) break;
      const diff = Math.abs(Date.parse(b.start ?? "") - Date.parse(a.start ?? ""));
      if (diff > 60000) break;
      if (
        a.sport === b.sport &&
        a.minutes > 0 &&
        Math.abs(a.minutes - b.minutes) <= Math.max(0.5, a.minutes * 0.02)
      )
        pairs.push([a, b]);
    }
  }
  const recordings = new Map<string, Activity>();
  for (const a of unique) {
    if (!a.source || !a.externalId) continue;
    const key = JSON.stringify([a.source, a.externalId]);
    const prior = recordings.get(key);
    if (!prior) recordings.set(key, a);
    else if (!pairs.some(([x, y]) => (x === prior && y === a) || (x === a && y === prior)))
      pairs.push([prior, a]);
  }
  return pairs;
}
// Used only after a confirmed association. Never automatically combine a candidate pair.
export function combineSources(
  a: Activity,
  b: Activity,
  prefer: Partial<Record<"power" | "heart" | "pace", "primary" | "secondary">>,
): Activity {
  if (a.id === b.id || a.sport !== b.sport) throw Error("Invalid source association");
  const pick = (key: keyof typeof prefer, has: boolean) =>
    prefer[key] === "secondary" || (!prefer[key] && !has) ? b : a;
  const p = pick("power", a.watts != null),
    h = pick("heart", a.heartRate != null),
    v = pick("pace", a.distanceMetres != null);
  const ignorePower = !!(a.ignorePower || p.ignorePower),
    ignoreHeart = !!(a.ignoreHeart || h.ignoreHeart),
    ignorePace = !!(a.ignorePace || v.ignorePace);
  return {
    ...a,
    profile: undefined,
    ignorePower,
    ignoreHeart,
    ignorePace,
    watts: ignorePower ? null : p.watts,
    zones: ignorePower ? null : p.zones,
    ftp: p.ftp,
    heartRate: ignoreHeart ? null : h.heartRate,
    hrZones: ignoreHeart ? null : h.hrZones,
    lthr: h.lthr,
    distanceMetres: v.distanceMetres,
    paceZones: ignorePace ? null : v.paceZones,
    thresholdPace: v.thresholdPace,
    provenance: { power: p.id, heart: h.id, pace: v.id },
  };
}
export function thresholdExperiment(a: Activity, ftp: number) {
  if (a.ignorePower || a.watts == null || a.watts < 0 || !a.ftp || a.ftp < 0 || !(ftp > 0))
    return null;
  return { recorded: (100 * a.watts) / a.ftp, current: (100 * a.watts) / ftp };
}
export const metresPerUnit = (mi: boolean) => (mi ? 1609.344 : 1000);
export const heightUnits = (metres: number, feet: boolean) => (feet ? metres / 0.3048 : metres);
export const temperatureUnits = (c: number, f: boolean) => (f ? c * 1.8 + 32 : c);
export function csv(rows: readonly (readonly unknown[])[]) {
  return rows
    .map((row) =>
      row
        .map((value) => {
          let text = String(value ?? "");
          if (
            typeof value === "string" &&
            /^\s*[=+@-]/.test(text) &&
            !/^-[0-9]+(\.[0-9]+)?$/.test(text)
          )
            text = "'" + text;
          return '"' + text.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
}
export function activityCsv(rows: readonly Activity[], mi: boolean, feet: boolean, f: boolean) {
  const d = mi ? "mi" : "km",
    temp = f ? "f" : "c",
    unit = metresPerUnit(mi);
  const running = rows.some((a) => a.sport === "Running");
  const degrees = (value?: number | null) =>
    value == null ? null : temperatureUnits(value, f).toFixed(1);
  return csv([
    [
      "id",
      "start_time_local",
      "name",
      "type",
      "moving_time_s",
      ...(running ? ["pace_seconds_per_" + d] : []),
      "distance_" + d,
      "elevation_gain_" + (feet ? "ft" : "m"),
      "training_load",
      "average_power_w",
      "average_hr_bpm",
      "temperature_" + temp,
      "weather_temperature_" + temp,
      "sport",
    ],
    ...rows.map((a) => [
      a.id,
      a.start,
      a.name,
      a.discipline,
      Math.round(a.minutes * 60),
      ...(running
        ? [
            a.sport === "Running" && !a.ignorePace && a.distanceMetres
              ? ((a.minutes * 60 * unit) / a.distanceMetres).toFixed(1)
              : null,
          ]
        : []),
      a.distanceMetres == null ? null : (a.distanceMetres / unit).toFixed(3),
      a.elevation == null ? null : heightUnits(a.elevation, feet).toFixed(1),
      a.load,
      a.ignorePower ? null : a.watts,
      a.ignoreHeart ? null : a.heartRate,
      degrees(a.temperature),
      degrees(a.weather),
      a.sport,
    ]),
  ]);
}
