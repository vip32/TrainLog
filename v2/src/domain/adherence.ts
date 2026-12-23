import type { Activity } from "./activity";
import {
  type CalendarItem,
  type Dates,
  dateOf,
  daysBetween,
  restDay,
  weekStart,
  within,
} from "./calendar";
import { shiftDay } from "./fitness";
import { classifySport, type SportFilter, zoneReport } from "./training";

export const measures = ["minutes", "distance", "load"] as const;
const matches = (item: CalendarItem, a: Activity) => item.sport === "All" || item.sport === a.sport;
function intensity(key: "hr" | "power" | "pace", rows: Activity[], items: CalendarItem[]) {
  const relevant = rows.filter((a) =>
    key === "power"
      ? a.sport === "Cycling"
      : key === "pace"
        ? a.sport === "Running"
        : a.sport !== "Other",
  );
  let conflict = false;
  const samples = relevant.map((a) => {
    const day = dateOf(a);
    const candidates = items.filter(
      (e) =>
        matches(e, a) &&
        e.easy[key] &&
        (e.phase
          ? e.start <= day && e.end >= day
          : e.category === "WORKOUT"
            ? e.id === a.paired
            : (e.category === "NOTE" || e.category === "TARGET") && e.start === weekStart(day)),
    );
    const direct = candidates.filter((e) => e.category === "WORKOUT");
    const weekly = candidates.filter((e) => !e.phase && e.category !== "WORKOUT");
    const targets = new Set(
      (direct.length ? direct : weekly.length ? weekly : candidates).map((e) => e.easy[key]),
    );
    if (targets.size > 1) conflict = true;
    const target = targets.size === 1 ? [...targets][0] : undefined;
    const zones =
      key === "power"
        ? a.ignorePower
          ? null
          : a.zones
        : (key === "pace"
            ? a.ignorePace
              ? null
              : a.paceZones
            : a.ignoreHeart
              ? null
              : a.hrZones
          )?.map((secs, i) => ({ id: `Z${i + 1}`, secs: secs ?? 0 }));
    return { minutes: a.minutes, zones, target };
  });
  const planned = samples.filter((a) => a.target);
  const scope = planned.length ? planned : samples;
  const report = zoneReport(scope);
  const expected = scope.reduce((n, a) => n + (a.target ?? 0) * zoneReport([a]).measured, 0);
  return {
    ...report,
    key,
    conflict,
    rows: scope.length,
    prescribed: planned.length > 0,
    total: samples.length,
    target: !conflict && planned.length && report.measured ? expected / report.measured : null,
  };
}
export function adherence(
  range: Dates,
  today: string,
  items: CalendarItem[],
  activities: Activity[],
  sport: SportFilter,
) {
  const actual = activities.filter((a) => within(a, range) && dateOf(a) <= today);
  const rows = actual.filter((a) => sport === "All" || a.sport === sport);
  const workouts = items.filter(
    (e) =>
      e.category === "WORKOUT" &&
      e.start >= range.oldest &&
      e.start <= range.newest &&
      (sport === "All" || e.sport === "All" || e.sport === sport),
  );
  const linked = (e: CalendarItem) => rows.some((a) => a.paired === e.id && matches(e, a));
  const due = workouts.filter((e) => e.start < today || linked(e));
  const unlinked = due.filter((e) => !linked(e));
  const other = rows.filter((a) => !due.some((e) => a.paired === e.id && matches(e, a)));
  const volume = measures.map((key) => {
    const expected = due.map((e) => e[key]);
    const measured = rows.map((a) => (key === "distance" ? a.distanceMetres : a[key]));
    return {
      key,
      planned:
        expected.length && expected.every((n) => n > 0)
          ? expected.reduce((n, v) => n + v, 0)
          : null,
      actual: measured.every((v) => v != null && v >= 0)
        ? measured.reduce<number>((n, v) => n + (v ?? 0), 0)
        : null,
    };
  });
  const recovery = [];
  for (let i = 0; i <= daysBetween(range.oldest, range.newest); i++) {
    const date = shiftDay(range.oldest, i);
    const rules = items.filter((e) => e.start <= date && e.end >= date);
    const rest = rules.some(restDay);
    const limit = Math.min(
      ...rules.map((e) =>
        e.limit != null && (e.limit > 0 || e.availability === "LIMITED") ? e.limit : Infinity,
      ),
    );
    const restricted = rules.filter((e) => e.sports?.length);
    if (!rest && limit === Infinity && !restricted.length) continue;
    const onDay = actual.filter((a) => dateOf(a) === date);
    const seconds = onDay.reduce((n, a) => n + a.minutes * 60, 0);
    const conflict = rest
      ? !!onDay.length
      : seconds > limit ||
        onDay.some((a) =>
          restricted.some(
            (e) =>
              !e.sports?.some(
                (t) =>
                  t === a.activityType ||
                  (a.sport !== "Other" && classifySport(t).sport === a.sport),
              ),
          ),
        );
    recovery.push({
      date,
      rest: rest || limit === 0,
      limit,
      restricted,
      seconds,
      conflict,
      activities: onDay,
      complete: date < today,
    });
  }
  return {
    volume,
    unlinked,
    other,
    upcoming: workouts.length - due.length,
    linked: due.length - unlinked.length,
    zones: (["hr", "power", "pace"] as const)
      .map((key) => intensity(key, rows, items))
      .filter((z) => z.total),
    recovery,
  };
}
