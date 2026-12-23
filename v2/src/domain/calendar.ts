import { shiftDay } from "./fitness";
import { classifySport, type SportFilter } from "./training";
import type { Activity } from "./week";

export const earlier = (a: string, b: string) => (a.localeCompare(b) <= 0 ? a : b);
export const later = (a: string, b: string) => (a.localeCompare(b) >= 0 ? a : b);
export type Dates = { oldest: string; newest: string };
export type CalendarEntry = {
  updated?: string | null;
  locked?: boolean;
  uid?: string | null;
  athlete_id?: string | null;
  created_by_id?: string | null;
  calendar_id?: number | null;
  shared_event_id?: number | null;
  plan_folder_id?: number | null;
  plan_workout_id?: number | null;
  plan_athlete_id?: string | null;
  plan_applied?: string | null;
  hide_from_athlete?: boolean | null;
  training_availability?: string | null;
  max_training_time?: number | null;
  can_train_sports?: string[] | null;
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
// Calendar 1 is personal only when the creator and athlete match the signed-in owner.
export function protectedEntry(e: CalendarEntry, owner = e.athlete_id) {
  return !!(
    e.athlete_cannot_edit ||
    e.structure_read_only ||
    e.shared_event_id != null ||
    e.plan_applied ||
    e.plan_folder_id != null ||
    e.plan_workout_id != null ||
    e.plan_athlete_id ||
    e.hide_from_athlete ||
    (e.created_by_id != null && e.created_by_id !== owner) ||
    (e.athlete_id != null && e.athlete_id !== owner) ||
    (e.calendar_id != null &&
      (e.calendar_id !== 1 || !owner || e.athlete_id !== owner || e.created_by_id !== owner))
  );
}
export const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;
export const weekStart = (date: string, first = 1) =>
  shiftDay(date, -((new Date(date).getUTCDay() + 7 - first) % 7));
export const dateOf = (a: Activity) => a.start?.slice(0, 10) ?? "";
export const within = (a: Activity, r: Dates) => dateOf(a) >= r.oldest && dateOf(a) <= r.newest;
export function calendarItems(events: CalendarEntry[]) {
  return events
    .filter((e) => e.category !== "NOTE" || !e.description?.includes("[TrainLog/"))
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
        source: e,
        id: e.id,
        category: e.category,
        name: name || e.category,
        start,
        end: end && end > start ? shiftDay(end, -1) : e.for_week ? shiftDay(start, 6) : start,
        sport,
        phase,
        objective: phase ? /^Objective: (.+)$/im.exec(text)?.[1] : undefined,
        easy,
        availability: e.training_availability,
        limit: e.max_training_time,
        sports: e.can_train_sports,
        locked: e.locked ?? protectedEntry(e),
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
export const restDay = (e: CalendarItem) =>
  e.availability === "UNAVAILABLE" ||
  (e.category === "NOTE" && !e.phase && /^(rest|rest day)$/i.test(e.name));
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
    const duplicates =
      new Set(targets.map((e) => e.sport)).size !== targets.length ||
      (targets.length > 1 && targets.some((t) => t.sport === "All"));
    const goals = duplicates ? [] : targets;
    const actual = activities.filter(
      (a) => within(a, { oldest, newest }) && (sport === "All" || sport === a.sport),
    );
    const matched = actual.filter((a) =>
      goals.some((t) => t.sport === "All" || t.sport === a.sport),
    );
    const days = daysBetween(oldest, newest) + 1;
    const measures = (key: "minutes" | "distance" | "load") => {
      const applicable = goals.filter((t) => t[key] > 0);
      const total = applicable.reduce((n, t) => n + t[key], 0);
      const values = matched
        .filter((a) => applicable.some((t) => t.sport === "All" || t.sport === a.sport))
        .map((a) => (key === "distance" ? a.distanceMetres : a[key]));
      const done = values.every((v) => v != null && v >= 0)
        ? values.reduce<number>((n, v) => n + (v ?? 0), 0)
        : null;
      const full = actual.map((a) => (key === "distance" ? a.distanceMetres : a[key]));
      const period = full.every((v) => v != null && v >= 0)
        ? full.reduce<number>((n, v) => n + (v ?? 0), 0)
        : null;
      // Reserve dated allocations first. Apportion only the remainder among
      // unallocated days. Cumulative rounding preserves the weekly total.
      let dated = 0;
      const estimate = applicable.reduce((sum, t) => {
        const allocations = Array<number>(7).fill(0);
        const plan = items.filter(
          (e) =>
            e.category === "WORKOUT" &&
            e.start >= start &&
            e.start <= end &&
            (t.sport === "All" || t.sport === e.sport) &&
            e[key] > 0,
        );
        for (const e of plan) {
          const i = daysBetween(start, e.start);
          allocations[i] = (allocations[i] ?? 0) + e[key];
        }
        const planned = allocations.reduce((a, b) => a + b, 0);
        if (planned > t[key] || (planned < t[key] && allocations.every((n) => n > 0)))
          allocations.fill(0);
        const remainder = t[key] - allocations.reduce((a, b) => a + b, 0);
        if (!remainder) dated++;
        const free = allocations.filter((n) => !n).length;
        const cumulative = (count: number) => {
          const slice = allocations.slice(0, count);
          const n = slice.filter((v) => !v).length;
          return (
            slice.reduce((a, b) => a + b, 0) +
            (n === free ? remainder : Math.min(remainder, Math.round((remainder * n) / free)))
          );
        };
        const before = daysBetween(start, oldest);
        return sum + cumulative(before + days) - cumulative(before);
      }, 0);
      return {
        total,
        estimate: days === 7 ? total : estimate,
        done,
        period,
        estimated: days < 7 && dated < applicable.length,
      };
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
      (e) =>
        (e.sport === sport || e.sport === "All") &&
        e.category === "TARGET" &&
        weekStart(e.start) === date,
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
export function attainment(
  weeks: ReturnType<typeof planWeeks>,
  key: "minutes" | "distance" | "load",
) {
  const targets = weeks.filter((w) => w[key].total > 0);
  const total = targets.reduce((n, w) => n + w[key].estimate, 0);
  const done = targets.every((w) => w[key].done != null)
    ? targets.reduce((n, w) => n + (w[key].done ?? 0), 0)
    : null;
  const period = weeks.every((w) => w[key].period != null)
    ? weeks.reduce((n, w) => n + (w[key].period ?? 0), 0)
    : null;
  return {
    covered: targets.length,
    total,
    done,
    period,
    percent: done != null && total ? (100 * done) / total : null,
    estimated: targets.some((w) => w[key].estimated),
  };
}
