import type { Activity } from "./activity";
import { measure } from "./evidence";

export type { Activity } from "./activity";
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
  const metric = measure(rows, key, "m");
  return { value: metric.value, measured: metric.observed };
}
