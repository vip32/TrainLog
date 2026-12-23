import { z } from "zod";
import type { CalendarWeek } from "../domain/calendarWeek";
import type { Activity } from "../domain/week";

// Only the provider transport sees credentials. Callers cannot supply a URL.
export interface ActivityAuth {
  authorization(): string;
  logout(): void;
}
export class AccessDenied extends Error {}
const row = z.object({
  id: z.union([z.string().min(1), z.number().int()]),
  start_date_local: z.string().regex(/^\d{4}-\d{2}-\d{2}(T|$)/),
  type: z.string().min(1),
  name: z.string().nullish(),
  moving_time: z.number().nonnegative(),
  icu_training_load: z.number().nonnegative().nullish(),
});
const cycling = new Set([
  "Ride",
  "VirtualRide",
  "GravelRide",
  "MountainBikeRide",
  "TrackRide",
  "Cyclocross",
]);
const running = new Set(["Run", "TrailRun", "VirtualRun"]);
export function normalizeWeek(input: unknown, week: CalendarWeek) {
  const activities: Activity[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const raw of z.array(z.unknown()).parse(input)) {
    const result = row.safeParse(raw);
    if (!result.success) {
      skipped++;
      continue;
    }
    const a = result.data,
      id = String(a.id);
    const day = week.days.indexOf(a.start_date_local.slice(0, 10));
    if (day < 0 || seen.has(id)) continue;
    seen.add(id);
    const sport = cycling.has(a.type) ? "Cycling" : running.has(a.type) ? "Running" : "Other";
    activities.push({
      id,
      day,
      sport,
      name: a.name?.trim() || a.type,
      minutes: a.moving_time / 60,
      load: a.icu_training_load ?? null,
    });
  }
  activities.sort((a, b) => a.day - b.day);
  return { activities, skipped };
}

export async function fetchWeek(auth: ActivityAuth, week: CalendarWeek, signal: AbortSignal) {
  const url = new URL("https://intervals.icu/api/v1/athlete/0/activities");
  url.search = new URLSearchParams({
    oldest: week.oldest,
    newest: `${week.newest}T23:59:59`,
    fields: "id,start_date_local,name,type,moving_time,icu_training_load",
  }).toString();
  const response = await fetch(url, {
    headers: { Authorization: auth.authorization(), Accept: "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
  });
  if (response.status === 401 || response.status === 403) throw new AccessDenied();
  if (!response.ok) throw Error("Request failed");
  return normalizeWeek(await response.json(), week);
}
