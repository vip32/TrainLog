export type Activity = {
  profile?: {
    source: "Power" | "Heart rate" | "Pace" | "Intensity";
    total: number;
    peak: number;
    blocks: { end: number; intensity: number; zone: number }[];
  };
  id: string;
  day: number;
  sport: "Cycling" | "Running" | "Other";
  discipline?: string;
  distanceMetres?: number | null;
  start?: string;
  paceZones?: readonly (number | null)[] | null;
  ignorePace?: boolean;
  temperature?: number | null;
  indoor?: boolean;
  decoupling?: number | null;
  paired?: string;
  elevation?: number | null;
  watts?: number | null;
  heartRate?: number | null;
  ignorePower?: boolean;
  ignoreHeart?: boolean;
  zones?: readonly { id: string; secs: number }[] | null;
  hrZones?: readonly (number | null)[] | null;
  name: string;
  minutes: number;
  load: number | null;
};
export function summarize(activities: readonly Activity[], length = 7) {
  const days = Array<number>(length).fill(0);
  let load = 0,
    measured = 0;
  for (const a of activities) {
    if (
      !Number.isInteger(a.day) ||
      a.day < 0 ||
      a.day >= length ||
      !Number.isFinite(a.minutes) ||
      a.minutes < 0
    )
      throw Error("Invalid activity");
    days[a.day] = (days[a.day] ?? 0) + a.minutes;
    if (a.load !== null) {
      if (!Number.isFinite(a.load) || a.load < 0) throw Error("Invalid load");
      load += a.load;
      measured++;
    }
  }
  return {
    days,
    distance: totalOf(activities, "distanceMetres"),
    elevation: totalOf(activities, "elevation"),
    minutes: days.reduce((a, b) => a + b, 0),
    measured,
    load: measured > 0 ? load : null,
  };
}
function totalOf(rows: readonly Activity[], key: "distanceMetres" | "elevation") {
  let total = 0,
    measured = 0;
  for (const a of rows) {
    const value = a[key];
    if (value == null || !Number.isFinite(value) || value < 0) continue;
    measured++;
    total += value;
  }
  return { value: measured > 0 ? total : null, measured };
}
