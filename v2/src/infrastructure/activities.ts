import { z } from "zod";
import type { CalendarWeek } from "../domain/calendarWeek";
import type { Activity } from "../domain/week";

export interface ActivityAuth {
  authorization(): string;
  logout(): void;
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

async function request(
  auth: ActivityAuth,
  resource: "" | "/activities",
  params: Record<string, string>,
  signal: AbortSignal,
) {
  const url = new URL(`https://intervals.icu/api/v1/athlete/0${resource}`);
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

const row = z.object({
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

export const summarySchema = z.object({
  id: z.string().min(1),
  date: z.iso.date(),
  sport: z.enum(["Cycling", "Running", "Other"]),
  name: z.string(),
  minutes: z.number().nonnegative(),
  load: z.number().nonnegative().nullable(),
});
export type Summary = z.infer<typeof summarySchema>;
export type Range = Pick<CalendarWeek, "oldest" | "newest">;
export function normalizeRange(input: unknown, range: Range) {
  if (!Array.isArray(input)) throw new ReadFailure("malformed");
  const seen = new Map<string, Summary>();
  let skipped = 0;
  for (const raw of input) {
    const parsed = row.safeParse(raw);
    if (!parsed.success) {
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
      sport: cycling.has(a.type) ? "Cycling" : running.has(a.type) ? "Running" : "Other",
      name: a.name?.trim() || a.type,
      minutes: a.moving_time / 60,
      load: a.icu_training_load ?? null,
    };
    const old = seen.get(id);
    if (old && JSON.stringify(old) !== JSON.stringify(item)) skipped++;
    else seen.set(id, item);
  }
  return { rows: [...seen.values()], skipped };
}
export function toWeek(rows: Summary[], week: CalendarWeek): Activity[] {
  return rows
    .map(({ date, ...detail }) => ({ ...detail, day: week.days.indexOf(date) }))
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
      fields: "id,start_date_local,name,type,moving_time,icu_training_load",
    },
    signal,
  );
  return normalizeRange(data, range);
}
