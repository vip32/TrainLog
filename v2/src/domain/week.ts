export type Activity = {
  id: string;
  day: number;
  sport: "Cycling" | "Running" | "Other";
  name: string;
  minutes: number;
  load: number | null;
};
export function summarize(activities: readonly Activity[]) {
  const days = Array<number>(7).fill(0);
  let load = 0,
    measured = 0;
  for (const a of activities) {
    if (
      !Number.isInteger(a.day) ||
      a.day < 0 ||
      a.day > 6 ||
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
    minutes: days.reduce((a, b) => a + b, 0),
    measured,
    load: measured > 0 ? load : null,
  };
}
