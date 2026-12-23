import { z } from "zod";
import type { CalendarWeek } from "../domain/calendarWeek";
import { classifySport } from "../domain/training";
import type { Activity } from "../domain/week";
import { skyline } from "./skyline";

export const readScopes = ["ACTIVITY", "WELLNESS", "CALENDAR", "SETTINGS"] as const;
export type ReadScope = (typeof readScopes)[number];
export interface ActivityAuth {
  requestCalendar?(): Promise<void>;
  readonly calendarWrite?: boolean;
  readonly reads?: ReadonlySet<ReadScope>;
  readonly cacheHistory?: boolean;
  authorization(): string;
  logout(): void | Promise<void>;
  readonly athleteId?: string;
  readonly savedOwner?: string;
  remember?(owner: string): string | undefined;
}

export const athleteId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,100}$/)
  .refine((id) => id !== "0");
export class AccessDenied extends Error {}
export class ReadFailure extends Error {
  constructor(
    readonly kind: "network" | "offline" | "malformed" | "rate" | "server" | "partial",
    readonly retryAt = 0,
  ) {
    super(kind);
  }
}

export function retryAt(header: string | null, now = Date.now()) {
  const value = header?.trim();
  const time = value && /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value ?? "");
  return Number.isFinite(time) && time > now ? time : now + 60000;
}

export class Unavailable extends Error {
  constructor(readonly reason: "missing" | "forbidden") {
    super(reason);
  }
}
export function scopeFor(resource: string): ReadScope {
  return resource === "/wellness"
    ? "WELLNESS"
    : resource === "/events"
      ? "CALENDAR"
      : resource === "" || resource === "/sport-settings" || resource === "/settings/desktop"
        ? "SETTINGS"
        : "ACTIVITY";
}
export async function request(
  auth: ActivityAuth,
  resource:
    | ""
    | "/activities"
    | "/wellness"
    | "/events"
    | "/sport-settings"
    | "/activity-pace-curves"
    | "/activity-power-curves"
    | "/settings/desktop"
    | "/detail"
    | "/streams",
  params: Record<string, string>,
  signal: AbortSignal,
  activity?: string,
) {
  const scope = scopeFor(resource);
  if (auth.reads && !auth.reads.has(scope)) throw new Unavailable("forbidden");
  const individual = resource === "/detail" || resource === "/streams";
  if (individual && (!activity || !/^[\w-]+$/.test(activity))) throw new ReadFailure("malformed");
  const path = individual
    ? `/activity/${activity}${resource === "/streams" ? resource : ""}`
    : `/athlete/0${resource}`;
  const url = new URL(`https://intervals.icu/api/v1${path}`);
  url.search = new URLSearchParams(params).toString();
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(20000)]);
  const response = await fetch(url, {
    headers: { Authorization: auth.authorization(), Accept: "application/json" },
    signal: timeout,
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
  }).catch(() => {
    signal.throwIfAborted();
    throw new ReadFailure(navigator.onLine ? "network" : "offline");
  });
  signal.throwIfAborted();
  if (
    (resource || auth.athleteId) &&
    resource !== "/activities" &&
    [403, 404].includes(response.status)
  )
    throw new Unavailable(response.status === 403 ? "forbidden" : "missing");
  if (response.status === 401 || response.status === 403) throw new AccessDenied();
  if (response.status === 429 || (response.status === 503 && response.headers.has("Retry-After")))
    throw new ReadFailure("rate", retryAt(response.headers.get("Retry-After")));
  if (response.status === 206) throw new ReadFailure("partial");
  if (!response.ok) throw new ReadFailure("server");
  const body: unknown = await response.json().catch(() => {
    throw new ReadFailure("malformed");
  });
  signal.throwIfAborted();
  return body;
}

export async function identity(auth: ActivityAuth, signal: AbortSignal) {
  // OAuth supplies the athlete in its grant. For a key discard all unneeded profile fields.
  const result = z
    .object({ id: athleteId })
    .safeParse(auth.athleteId ? { id: auth.athleteId } : await request(auth, "", {}, signal));
  if (!result.success) throw new ReadFailure("malformed");
  return result.data.id;
}

const number = z.number().nullish(),
  flag = z.boolean().nullish(),
  list = z.array(z.number().nullable()).nullish();
export const metrics = z.object({
  skyline_chart_bytes: z.string().max(524288).nullish().catch(undefined),
  distance: number,
  elapsed_time: number,
  total_elevation_gain: number,
  icu_average_watts: number,
  icu_weighted_avg_watts: number,
  average_heartrate: number,
  max_heartrate: number,
  average_cadence: number,
  average_speed: number,
  average_temp: number,
  average_weather_temp: number,
  power_load: number,
  hr_load: number,
  icu_zone_times: z.array(z.object({ id: z.string(), secs: z.number() })).nullish(),
  icu_hr_zone_times: list,
  pace_zone_times: list,
  decoupling: number,
  paired_event_id: number,
  icu_ignore_power: flag,
  icu_ignore_hr: flag,
  ignore_pace: flag,
  ignore_velocity: flag,
  trainer: flag,
  gear: z
    .object({ id: z.union([z.string(), z.number()]).nullish() })
    .nullish()
    .catch(undefined),
  route_id: number,
  source: z.string().nullish(),
  external_id: z.string().nullish(),
  lthr: number,
  device_name: z.string().nullish(),
  icu_ftp: number,
  icu_w_prime: number,
  icu_power_zones: list,
  icu_hr_zones: list,
  threshold_pace: number,
  icu_sync_date: z.string().nullish(),
});
export const row = z.object({
  id: z.union([z.string().min(1), z.number().int()]),
  start_date_local: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}(T|$)/)
    .transform((value) => value.slice(0, 10))
    .pipe(z.iso.date()),
  type: z.string().min(1),
  name: z.string().nullish(),
  moving_time: z.number().nonnegative(),
  icu_training_load: z.number().nonnegative().nullish(),
  ...metrics.shape,
});

export const summarySchema = z.object({
  id: z.string().min(1),
  date: z.iso.date(),
  type: z.string().optional(),
  metrics: metrics.optional(),
  start: z.string().optional(),
  sport: z.enum(["Cycling", "Running", "Other"]),
  name: z.string(),
  minutes: z.number().nonnegative(),
  load: z.number().nonnegative().nullable(),
});
export type Summary = z.infer<typeof summarySchema>;
export type Range = Pick<CalendarWeek, "oldest" | "newest">;
// The provider represents restricted activities with exactly {}.
export function isPlaceholder(value: unknown) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === 0
  );
}
export function normalizeRange(input: unknown, range: Range) {
  if (!Array.isArray(input)) throw new ReadFailure("malformed");
  const seen = new Map<string, Summary>();
  let skipped = 0,
    hidden = 0;
  for (const raw of input) {
    const parsed = row.safeParse(raw);
    if (!parsed.success) {
      if (isPlaceholder(raw)) hidden++;
      skipped++;
      continue;
    }
    const a = parsed.data;
    const date = a.start_date_local;
    if (date < range.oldest || date > range.newest) {
      skipped++;
      continue;
    }
    const id = String(a.id);
    const item: Summary = {
      id,
      date,
      start: raw.start_date_local,
      type: a.type,
      metrics: metrics.parse(a),
      sport: classifySport(a.type).sport,
      name: a.name?.trim() || a.type,
      minutes: a.moving_time / 60,
      load: a.icu_training_load ?? null,
    };
    const old = seen.get(id);
    if (old && JSON.stringify(old) !== JSON.stringify(item)) skipped++;
    else seen.set(id, item);
  }
  return { rows: [...seen.values()], skipped, hidden };
}
export function toWeek(rows: Summary[], week: CalendarWeek): Activity[] {
  const indexes = new Map(week.days.map((d, i) => [d, i]));
  return rows
    .map(({ date, id, name, sport, minutes, load, type, metrics, start }) => ({
      id,
      name,
      sport,
      minutes,
      load,
      day: indexes.get(date) ?? -1,
      activityType: type,
      discipline: type ? classifySport(type).discipline : undefined,
      distanceMetres: metrics?.distance,
      start,
      source: metrics?.source ?? undefined,
      externalId: metrics?.external_id ?? undefined,
      recording: metrics?.icu_sync_date ?? undefined,
      equipment: metrics?.gear?.id != null ? String(metrics.gear.id) : undefined,
      route: metrics?.route_id != null ? String(metrics.route_id) : undefined,
      ftp: metrics?.icu_ftp,
      lthr: metrics?.lthr,
      thresholdPace: metrics?.threshold_pace,
      weather: metrics?.average_weather_temp,
      temperature: metrics?.average_temp ?? metrics?.average_weather_temp,
      indoor: !!metrics?.trainer || type === "VirtualRide" || type === "VirtualRun",
      paired: metrics?.paired_event_id ? String(metrics.paired_event_id) : undefined,
      decoupling: metrics?.decoupling,
      ignorePace: !!(metrics?.ignore_pace || metrics?.ignore_velocity),
      paceZones: metrics?.ignore_pace || metrics?.ignore_velocity ? null : metrics?.pace_zone_times,
      elevation: metrics?.total_elevation_gain,
      profile: skyline(metrics?.skyline_chart_bytes, {
        power: metrics?.icu_ignore_power,
        heart: metrics?.icu_ignore_hr,
        pace: metrics?.ignore_pace || metrics?.ignore_velocity,
      }),
      watts: metrics?.icu_ignore_power ? null : metrics?.icu_average_watts,
      heartRate: metrics?.icu_ignore_hr ? null : metrics?.average_heartrate,
      ignorePower: !!metrics?.icu_ignore_power,
      ignoreHeart: !!metrics?.icu_ignore_hr,
      zones: metrics?.icu_ignore_power ? null : metrics?.icu_zone_times,
      hrZones: metrics?.icu_ignore_hr ? null : metrics?.icu_hr_zone_times,
    }))
    .filter((a) => a.day >= 0)
    .sort((a, b) => a.day - b.day || a.id.localeCompare(b.id));
}
export function normalizeWeek(input: unknown, week: CalendarWeek) {
  const { rows, skipped } = normalizeRange(input, week);
  return { activities: toWeek(rows, week), skipped };
}
export async function fetchRange(auth: ActivityAuth, range: Range, signal: AbortSignal) {
  const data = await request(
    auth,
    "/activities",
    {
      oldest: range.oldest,
      newest: `${range.newest}T23:59:59`,
      fields: Object.keys(row.shape).join(","),
    },
    signal,
  );
  return normalizeRange(data, range);
}
