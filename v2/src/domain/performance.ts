import { type CalendarEntry, type Dates, dateOf, daysBetween, weekStart, within } from "./calendar";
import type { PeriodMode } from "./calendarWeek";
import { shiftDay } from "./fitness";
import { type Activity, summarize } from "./week";

type Axis = (number | null)[];
export type Curves = {
  secs?: Axis;
  distances?: Axis;
  curves: {
    id: string;
    watts?: Axis | null;
    times?: Axis | null;
    secs?: Axis | null;
    values?: Axis | null;
  }[];
};
export type Season = Dates & { key: string; name: string };
export function seasons(events: CalendarEntry[], today: string) {
  const markers = events
    .filter((e) => e.category === "SEASON_START")
    .sort((a, b) => a.start_date_local.localeCompare(b.start_date_local));
  const starts = markers.map((m) => m.start_date_local.slice(0, 10));
  const conflict = new Set(starts).size !== markers.length;
  const native = conflict
    ? []
    : markers
        .map((m, i) => {
          const oldest = m.start_date_local.slice(0, 10),
            next = starts[i + 1];
          return {
            oldest,
            newest: next && next <= today ? shiftDay(next, -1) : today,
            key: "s" + m.id,
            name: m.name || "Season " + oldest,
          };
        })
        .filter((s) => s.oldest <= today && s.oldest >= "1900-01-01")
        .reverse();
  const y = Number(today.slice(0, 4));
  const years = Array.from({ length: y - 1899 }, (_, i) => ({
    key: String(y - i),
    name: String(y - i),
    oldest: y - i + "-01-01",
    newest: i ? y - i + "-12-31" : today,
  }));
  return { native, years, conflict };
}
export function groups(range: Dates, rows: Activity[], mode: PeriodMode, first: number) {
  const result = [];
  let oldest = range.oldest;
  const anchor = weekStart("2026-01-04", first);
  const length = mode === "fortnight" ? 14 : 7;
  while (oldest <= range.newest) {
    const next =
      mode === "monthly"
        ? new Date(Date.UTC(+oldest.slice(0, 4), +oldest.slice(5, 7), 1)).toISOString().slice(0, 10)
        : shiftDay(anchor, (Math.floor(daysBetween(anchor, oldest) / length) + 1) * length);
    const newest = next > range.newest ? range.newest : shiftDay(next, -1);
    const items = rows.filter((a) => within(a, { oldest, newest }));
    const report = summarize(
      items.map((a) => ({ ...a, day: 0 })),
      1,
    );
    result.push({ oldest, newest, items, report });
    oldest = next;
  }
  return result;
}
export function referenceRange(
  period: Dates,
  choice: string,
  days: number,
  today: string,
  season?: string,
) {
  const end = shiftDay(period.oldest, -1);
  const monthly = period.oldest.endsWith("-01") && daysBetween(period.oldest, period.newest) > 26;
  let start = shiftDay(period.oldest, -days);
  if (choice === "Last")
    start = monthly
      ? end.slice(0, 8) + "01"
      : shiftDay(end, -daysBetween(period.oldest, period.newest));
  if (choice === "YTD") start = period.oldest.slice(0, 4) + "-01-01";
  if (choice === "STD") start = season ?? period.oldest;
  if (choice === "All time") return { oldest: "1900-01-01", newest: today };
  return { oldest: start, newest: end };
}
export function bestEfforts(
  curves: Curves,
  rows: Activity[],
  current: Dates,
  prior: Dates,
  run: boolean,
) {
  const lookup = new Map(
    rows
      .filter((a) =>
        run ? a.sport === "Running" && !a.ignorePace : a.sport === "Cycling" && !a.ignorePower,
      )
      .map((a) => [a.id, a]),
  );
  const axis = (run ? curves.distances : curves.secs) ?? [];
  return axis.flatMap((step, i) => {
    if (step == null || step <= 0) return [];
    const winners: {
      current?: { value: number; activity: Activity };
      prior?: { value: number; activity: Activity };
    } = {};
    for (const c of curves.curves) {
      const a = lookup.get(c.id);
      const v = (run ? (c.times ?? c.secs ?? c.values) : c.watts)?.[i];
      if (!a || !v || v <= 0 || !Number.isFinite(v)) continue;
      const value = run ? (3.6 * step) / v : v;
      for (const key of ["current", "prior"] as const) {
        const existing = winners[key];
        if (
          within(a, key === "current" ? current : prior) &&
          (!existing ||
            value > existing.value ||
            (value === existing.value && dateOf(a) < dateOf(existing.activity)))
        )
          winners[key] = { activity: a, value };
      }
    }
    return [{ step, ...winners }];
  });
}
export function benchmark(rows: Activity[], range: Dates, lookback: number, run: boolean) {
  const output = (a: Activity) =>
    run
      ? !a.ignorePace && a.distanceMetres
        ? (a.distanceMetres * 0.06) / a.minutes
        : 0
      : a.ignorePower
        ? 0
        : (a.watts ?? 0);
  const valid = rows
    .filter(
      (a) =>
        a.sport === (run ? "Running" : "Cycling") &&
        a.minutes >= 30 &&
        !a.ignoreHeart &&
        (a.heartRate ?? 0) > 0 &&
        output(a) > 0,
    )
    .sort((a, b) => (b.start ?? "").localeCompare(a.start ?? ""));
  const current = valid.find((a) => within(a, range));
  if (!current) return null;
  const matches = valid.filter(
    (a) =>
      a.discipline === current.discipline &&
      a.indoor === current.indoor &&
      dateOf(a) < dateOf(current) &&
      dateOf(a) >= shiftDay(dateOf(current), -lookback) &&
      Math.abs((a.heartRate ?? 0) - (current.heartRate ?? 0)) <= 5 &&
      Math.abs(a.minutes - current.minutes) <= current.minutes * 0.25,
  );
  const mean = matches.length ? matches.reduce((n, a) => n + output(a), 0) / matches.length : null;
  return {
    current,
    matches,
    output,
    mean,
    change: mean ? (output(current) / mean - 1) * 100 : null,
  };
}
