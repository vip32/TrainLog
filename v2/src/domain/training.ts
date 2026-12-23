import { type Activity, summarize } from "./week";

const cycling = new Map([
  ["Ride", "Road"],
  ["VirtualRide", "Virtual"],
  ["GravelRide", "Gravel"],
  ["MountainBikeRide", "Mountain bike"],
  ["TrackRide", "Track"],
  ["Cyclocross", "Cyclocross"],
]);
const running = new Map([
  ["Run", "Road"],
  ["TrailRun", "Trail"],
  ["VirtualRun", "Virtual"],
]);
export function classifySport(type: string): { sport: Activity["sport"]; discipline: string } {
  const ride = cycling.get(type),
    run = running.get(type);
  return ride
    ? { sport: "Cycling", discipline: ride }
    : run
      ? { sport: "Running", discipline: run }
      : { sport: "Other", discipline: type };
}
export type SportFilter = "All" | "Cycling" | "Running";
type Samples = Pick<Activity, "minutes" | "zones">;
export function zoneReport(rows: readonly Samples[], target?: number) {
  const bins = Array<number>(7).fill(0);
  let seconds = 0,
    covered = 0;
  for (const row of rows) {
    const duration = row.minutes * 60;
    seconds += duration;
    let known = 0;
    for (const { id, secs } of row.zones ?? []) {
      const zone = Number(/^Z([1-9])$/i.exec(id)?.[1]);
      if (!zone || !Number.isFinite(secs) || secs <= 0) continue;
      while (bins.length < zone) bins.push(0);
      bins[zone - 1] = (bins[zone - 1] ?? 0) + secs;
      known += secs;
    }
    covered += Math.min(duration, known);
  }
  const measured = bins.reduce((sum, n) => sum + n, 0),
    easy = (bins[0] ?? 0) + (bins[1] ?? 0);
  return {
    bins,
    measured,
    coverage: seconds ? (100 * covered) / seconds : null,
    easyPercent: measured ? (100 * easy) / measured : null,
    shortfall: measured && target != null ? Math.max(0, (measured * target) / 100 - easy) : null,
  };
}
export function trainingReport(rows: readonly Activity[], sport: SportFilter, length: number) {
  const activities = rows.filter((a) => sport === "All" || a.sport === sport);
  const totals = summarize(activities, length);
  const overall = sport === "All" ? totals : summarize(rows, length);
  return {
    ...totals,
    activities,
    overallLoad: overall.load,
    overallMeasured: overall.measured,
    longDurations: activities.filter((a) => a.minutes > 1440).length,
    power: zoneReport(
      activities
        .filter((a) => a.sport === "Cycling")
        .map((a) => (a.ignorePower ? { ...a, zones: null } : a)),
    ),
    heartRate: zoneReport(
      activities.map((a) => ({
        minutes: a.minutes,
        zones: a.ignoreHeart
          ? null
          : a.hrZones?.map((secs, i) => ({ id: `Z${i + 1}`, secs: secs ?? 0 })),
      })),
    ),
  };
}
export function distribution(bins: number[], mode: "Grouped" | "Native") {
  if (mode === "Native") return bins.map((seconds, i) => ({ label: "Z" + (i + 1), seconds }));
  return [
    { label: "Z1–2", seconds: (bins[0] ?? 0) + (bins[1] ?? 0) },
    { label: "Z3", seconds: bins[2] ?? 0 },
    { label: "Z4+", seconds: bins.slice(3).reduce((a, b) => a + b, 0) },
  ];
}
export function easyGap(data: ReturnType<typeof zoneReport>, target: number) {
  return Math.max(0, (data.measured * target) / 100 - (data.bins[0] ?? 0) - (data.bins[1] ?? 0));
}
