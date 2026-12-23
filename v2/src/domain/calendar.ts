import { shiftDay } from "./fitness";
import { classifySport, type SportFilter } from "./training";
import type { Activity } from "./week";

export const earlier = (a: string, b: string) => (a.localeCompare(b) <= 0 ? a : b);
export const later = (a: string, b: string) => (a.localeCompare(b) >= 0 ? a : b);
export type Dates = { oldest: string; newest: string };
export type CalendarEntry = {
  id: string;
  category: string;
  type?: string | null;
  name?: string | null;
  description?: string | null;
  start_date_local: string;
  end_date_local?: string | null;
  for_week?: boolean | null;
  time_target?: number | null;
  distance_target?: number | null;
  load_target?: number | null;
  moving_time?: number | null;
  distance?: number | null;
  icu_training_load?: number | null;
  athlete_cannot_edit?: boolean | null;
  structure_read_only?: boolean | null;
};
export const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;
export const weekStart = (date: string, first = 1) =>
  shiftDay(date, -((new Date(date).getUTCDay() + 7 - first) % 7));
export const dateOf = (a: Activity) => a.start?.slice(0, 10) ?? "";
export const within = (a: Activity, r: Dates) => dateOf(a) >= r.oldest && dateOf(a) <= r.newest;
export function calendarItems(events: CalendarEntry[]) {
  return events
    .map((e) => {
      const start = e.start_date_local.slice(0, 10),
        end = e.end_date_local?.slice(0, 10);
      const name = e.name?.trim() || "",
        text = name + "\n" + (e.description ?? "");
      const explicit = /^(?:training )?phase\s*[:=]\s*([^\n]{1,60})/im.exec(text)?.[1]?.trim();
      const simple =
        /^(?:base|build|peak|taper|maintenance|recovery|transition|race|preparation)(?:\s*(?:\d+|[iv]+|week\s*\d+))?(?:\s*[-–·:|(].*)?$/i.test(
          name,
        );
      const phase = ["NOTE", "PLAN"].includes(e.category) ? explicit || (simple ? name : "") : "";
      const tag =
        e.category === "NOTE" &&
        /^TrainLog sport: (cycling|running)\s*$/im.exec(text)?.[1]?.toLowerCase();
      const sport: SportFilter | "Other" =
        tag === "cycling"
          ? "Cycling"
          : tag === "running"
            ? "Running"
            : e.type && e.type !== "Other"
              ? classifySport(e.type).sport
              : "All";
      const easy: Record<string, number> = {};
      for (const m of text.matchAll(
        /\b(HR|power|pace)\s+Z1\s*[-–+]\s*Z2\s*[:=]\s*(\d{1,3})\s*%/gi,
      )) {
        const n = Number(m[2]);
        if (m[1] && n > 0 && n <= 100) easy[m[1].toLowerCase()] = n;
      }
      const suggested = (unit: string) =>
        Number(new RegExp("^Weekly " + unit + ": (\\d+(?:\\.\\d+)?)\\s*$", "im").exec(text)?.[1]) ||
        null;
      return {
        id: e.id,
        category: e.category,
        name: name || e.category,
        start,
        end: end && end > start ? shiftDay(end, -1) : e.for_week ? shiftDay(start, 6) : start,
        sport,
        phase,
        easy,
        locked: !!(e.athlete_cannot_edit || e.structure_read_only),
        minutes:
          (phase
            ? suggested("seconds")
            : e.category === "TARGET"
              ? e.time_target
              : e.moving_time) || 0,
        load:
          (phase
            ? suggested("load")
            : e.category === "TARGET"
              ? e.load_target
              : e.icu_training_load) || 0,
        distance:
          (phase
            ? suggested("metres")
            : e.category === "TARGET"
              ? e.distance_target
              : e.distance) || 0,
      };
    })
    .map((item) => ({ ...item, minutes: item.minutes / 60 }))
    .sort((a, b) => a.start.localeCompare(b.start));
}
export type CalendarItem = ReturnType<typeof calendarItems>[number];
export function planWeeks(
  range: Dates,
  items: CalendarItem[],
  activities: Activity[],
  sport: SportFilter,
) {
  const rows = [];
  for (let start = weekStart(range.oldest); start <= range.newest; start = shiftDay(start, 7)) {
    const end = shiftDay(start, 6),
      oldest = later(start, range.oldest),
      newest = earlier(end, range.newest);
    const targets = items.filter(
      (e) =>
        e.category === "TARGET" &&
        weekStart(e.start) === start &&
        (sport === "All" || e.sport === sport),
    );
    const duplicates = new Set(targets.map((e) => e.sport)).size !== targets.length;
    const goals = duplicates ? [] : targets;
    const actual = activities.filter(
      (a) => within(a, { oldest, newest }) && (sport === "All" || sport === a.sport),
    );
    const matched = actual.filter((a) => goals.some((t) => t.sport === a.sport));
    const days = daysBetween(oldest, newest) + 1;
    const measures = (key: "minutes" | "distance" | "load") => {
      const applicable = goals.filter((t) => t[key] > 0);
      const total = applicable.reduce((n, t) => n + t[key], 0);
      const values = matched
        .filter((a) => applicable.some((t) => t.sport === a.sport))
        .map((a) => (key === "distance" ? a.distanceMetres : a[key]));
      const done = values.every((v) => v != null && v >= 0)
        ? values.reduce<number>((n, v) => n + (v ?? 0), 0)
        : null;
      // Allocate the difference between rounded cumulative shares, so adjacent slices reconcile.
      const before = daysBetween(start, oldest);
      const estimate = applicable.reduce(
        (n, t) =>
          n + Math.round((t[key] * (before + days)) / 7) - Math.round((t[key] * before) / 7),
        0,
      );
      return { total, estimate: days === 7 ? total : estimate, done };
    };
    rows.push({
      start,
      end,
      oldest,
      newest,
      partial: days < 7,
      targets,
      duplicates,
      minutes: measures("minutes"),
      distance: measures("distance"),
      load: measures("load"),
    });
  }
  return rows;
}
export function draftWeeks(
  start: string,
  count: number,
  values: { minutes: number; distance: number; load: number },
  items: CalendarItem[],
  sport: SportFilter,
  phaseOnly = false,
) {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(start) ||
    !Number.isFinite(Date.parse(start)) ||
    shiftDay(start, 0) !== start ||
    weekStart(start) !== start ||
    start < "1900-01-01" ||
    start > "2099-12-31"
  )
    throw Error("Choose a Monday between 1900 and 2099.");
  if (!Number.isInteger(count) || count < 1 || count > 52 || sport === "All")
    throw Error("Choose a sport and 1 to 52 weeks.");
  const numbers = Object.values(values);
  if (
    (!phaseOnly && !numbers.some((n) => n > 0)) ||
    numbers.some((n) => !Number.isSafeInteger(n) || n < 0) ||
    values.minutes > 10080 ||
    values.distance > 1e9 ||
    values.load > 2147483647
  )
    throw Error("Enter a valid weekly target. Time cannot exceed 168 hours.");
  return Array.from({ length: count }, (_, i) => {
    const date = shiftDay(start, i * 7);
    const existing = items.filter(
      (e) => e.sport === sport && e.category === "TARGET" && weekStart(e.start) === date,
    );
    return {
      date,
      ...values,
      action:
        existing.length > 1
          ? "Conflict"
          : existing.some((e) => e.locked)
            ? "Protected"
            : existing.length
              ? "Already planned"
              : "Proposed",
    };
  });
}
