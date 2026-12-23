import { z } from "zod";
import { protectedEntry } from "../domain/calendar";
import {
  AccessDenied,
  type ActivityAuth,
  isPlaceholder,
  type Range,
  ReadFailure,
  request,
  row,
  scopeFor,
} from "./activities";

const num = z.number().nullish(),
  text = z.string().nullish(),
  flag = z.boolean().nullish();
const numbers = z.array(z.number().nullable()),
  names = z.array(z.string()).nullish();
const id = z.union([z.string().regex(/^[\w-]+$/), z.number().int()]).transform(String);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T|$)/)
  .refine((x) => z.iso.date().safeParse(x.slice(0, 10)).success);
const indexed = z.object({
  id,
  start_date_local: date,
  type: z.string().min(1),
  icu_sync_date: text,
});
const sport = z.object({
  id,
  types: z.array(z.string()),
  ftp: num,
  indoor_ftp: num,
  w_prime: num,
  lthr: num,
  max_hr: num,
  threshold_pace: num,
  power_zones: numbers.nullish(),
  hr_zones: numbers.nullish(),
  pace_zones: numbers.nullish(),
  power_zone_names: names,
  hr_zone_names: names,
  pace_zone_names: names,
});
const wellness = z.object({
  id: z.iso.date(),
  ctl: num,
  atl: num,
  restingHR: num,
  hrv: num,
  sleepSecs: num,
  fatigue: num,
});
export const event = z.object({
  uid: text,
  athlete_id: text,
  created_by_id: text,
  calendar_id: num,
  shared_event_id: num,
  plan_folder_id: num,
  plan_workout_id: num,
  plan_athlete_id: text,
  plan_applied: text,
  hide_from_athlete: flag,
  training_availability: text,
  max_training_time: num,
  can_train_sports: names,
  id,
  category: z.string().min(1),
  type: text,
  name: text,
  description: text,
  start_date_local: date,
  end_date_local: date.nullish(),
  for_week: flag,
  load_target: num,
  time_target: num,
  distance_target: num,
  icu_training_load: num,
  moving_time: num,
  distance: num,
  updated: text,
  athlete_cannot_edit: flag,
  structure_read_only: flag,
});
const settings = z.object({
  measurement_preference: text,
  fahrenheit: flag,
  timezone: text,
  icu_form_as_percent: flag,
});
const detail = row.extend({
  id,
  start_date_local: date,
  icu_intervals: z
    .array(
      z.object({
        type: text,
        start_index: num,
        end_index: num,
        moving_time: num,
        average_watts: num,
        average_heartrate: num,
      }),
    )
    .nullish(),
});
const stream = z.object({ type: z.enum(["time", "watts", "heartrate"]), data: numbers });
const curve = z.object({
  id,
  watts: numbers.nullish(),
  times: numbers.nullish(),
  secs: numbers.nullish(),
  values: numbers.nullish(),
});
const axis = { power: [1, 5, 30, 60, 300, 1200, 3600], pace: [400, 1000, 1609, 3000, 5000, 10000] };
const curves = z.object({
  curves: z.array(curve),
  secs: numbers.optional(),
  distances: numbers.optional(),
});
const schemas = {
  sports: z.array(sport),
  wellness: z.array(wellness),
  events: z.array(event.extend({ locked: z.boolean().optional() })),
  seasons: z.array(event),
  settings,
  device: settings,
  detail,
  streams: z.array(stream),
  power: curves,
  pace: curves,
};
export type Kind = keyof typeof schemas;
export type Resource<K extends Kind = Kind> = z.infer<(typeof schemas)[K]>;
export type Entry = {
  key: string;
  kind: Kind;
  range: Range;
  activity?: string;
  checkedAt: number;
  bytes: number;
  value: Resource;
};
export function parseResource<K extends Kind>(
  kind: K,
  input: unknown,
  range: Range,
  activity?: string,
): Resource<K> {
  const raw =
    (kind === "pace" || kind === "power") && Array.isArray(input) ? { curves: input } : input;
  const result = schemas[kind].safeParse(raw);
  if (!result.success) throw new ReadFailure("malformed");
  const data = result.data;
  if (Array.isArray(data)) {
    const keys = data.map((v) => ("id" in v ? v.id : v.type));
    if (new Set(keys).size !== keys.length) throw new ReadFailure("partial");
  }
  if (kind === "detail" && (data as Resource<"detail">).id !== activity)
    throw new ReadFailure("malformed");
  if (
    kind === "wellness" &&
    (data as Resource<"wellness">).some((r) => r.id < range.oldest || r.id > range.newest)
  )
    throw new ReadFailure("partial");
  if (
    kind === "seasons" &&
    (data as Resource<"seasons">).some((r) => r.category !== "SEASON_START")
  )
    throw new ReadFailure("partial");
  if (kind === "power" || kind === "pace") {
    const set = data as Resource<"power">;
    const x = kind === "power" ? "secs" : "distances";
    const supplied = set[x];
    const steps = supplied ?? axis[kind as "power" | "pace"];
    set[x] = steps;
    if (
      !steps.length ||
      steps.some((n, i) => n === null || n <= (steps[i - 1] ?? 0)) ||
      new Set(set.curves.map((c) => c.id)).size !== set.curves.length
    )
      throw new ReadFailure("partial");
    for (const curve of set.curves) {
      const values = kind === "power" ? curve.watts : (curve.times ?? curve.secs ?? curve.values);
      if (!values || values.length > steps.length || (!supplied && values.length !== steps.length))
        throw new ReadFailure("partial");
      // Short activities may end before the final duration or distance. Keep
      // positional holes intact and never invent a zero for an absent effort.
      while (values.length < steps.length) values.push(null);
    }
  }
  return data as Resource<K>;
}
export type IndexRow = z.infer<typeof indexed>;
export async function readIndex(auth: ActivityAuth, range: Range, signal: AbortSignal) {
  const raw = await request(
    auth,
    "/activities",
    {
      oldest: range.oldest,
      newest: `${range.newest}T23:59:59`,
      fields: Object.keys(indexed.shape).join(","),
    },
    signal,
  );
  if (!Array.isArray(raw)) throw new ReadFailure("malformed");
  const visible = raw.filter((item) => !isPlaceholder(item));
  const result = z.array(indexed).safeParse(visible);
  if (!result.success) throw new ReadFailure("partial");
  const rows = result.data.sort((a, b) => a.id.localeCompare(b.id));
  if (
    rows.some(
      (r, i) =>
        rows[i - 1]?.id === r.id ||
        r.start_date_local.slice(0, 10) < range.oldest ||
        r.start_date_local.slice(0, 10) > range.newest,
    )
  )
    throw new ReadFailure("partial");
  return { rows, hidden: raw.length - rows.length };
}
const route = {
  settings: "",
  device: "/settings/desktop",
  sports: "/sport-settings",
  wellness: "/wellness",
  events: "/events",
  seasons: "/events",
  power: "/activity-power-curves",
  pace: "/activity-pace-curves",
  detail: "/detail",
  streams: "/streams",
} as const;

// Profile identity is only needed while the page is open. Never cache the full response.
const athleteProfile = z.object({
  id: z.string().min(1),
  name: text,
  city: text,
  country: text,
  timezone: text,
  measurement_preference: text,
  fahrenheit: flag,
});
export async function readProfile(auth: ActivityAuth, owner: string, signal: AbortSignal) {
  const raw = await request(auth, "", {}, signal);
  const profile = athleteProfile.safeParse(raw);
  if (!profile.success) throw new ReadFailure("malformed");
  if (profile.data.id !== owner) throw new AccessDenied();
  return { value: profile.data };
}

export function excludedResources(auth: ActivityAuth) {
  const kinds = Object.keys(route) as Kind[];
  return kinds.filter((kind) => auth.reads && !auth.reads.has(scopeFor(route[kind])));
}
export async function readResource(
  auth: ActivityAuth,
  owner: string,
  kind: Kind,
  range: Range,
  signal: AbortSignal,
  activity?: string,
): Promise<Entry> {
  let params: Record<string, string> = {};
  switch (kind) {
    case "events":
    case "seasons":
      params = {
        ...range,
        fields: Object.keys(event.shape)
          .filter(
            (k) =>
              k !== "uid" && (kind === "events" || !["athlete_id", "created_by_id"].includes(k)),
          )
          .join(","),
      };
      if (kind === "seasons") params.category = "SEASON_START";
      break;
    case "wellness":
      params = { ...range, fields: Object.keys(wellness.shape).join(",") };
      break;
    case "power":
    case "pace":
      params = {
        oldest: range.oldest,
        newest: `${range.newest}T23:59:59`,
        ...(kind === "pace"
          ? { distances: axis.pace.join(","), gap: "false" }
          : { secs: axis.power.join(",") }),
      };
      break;
    case "detail":
      params = { intervals: "true" };
      break;
    case "streams":
      params = { types: "time,watts,heartrate", includeDefaults: "false" };
      break;
  }
  const raw = await request(auth, route[kind], params, signal, activity);
  if (kind === "settings") {
    const profile = z.object({ id: z.string().min(1) }).safeParse(raw);
    if (!profile.success) throw new ReadFailure("malformed");
    if (profile.data.id !== owner) throw new AccessDenied();
  }
  // Keep the display decision in the cache, never the creator or athlete IDs.
  // Calendar writes verify ownership independently from a fresh provider read.
  const value =
    kind === "events"
      ? parseResource("events", raw, range).map((entry) => {
          const { athlete_id, created_by_id, uid, ...fields } = entry;
          return { ...fields, locked: protectedEntry(entry, owner) };
        })
      : parseResource(kind, raw, range, activity);
  const key = activity ? `${kind}:${activity}` : kind;
  return {
    key,
    kind,
    activity,
    range,
    checkedAt: Date.now(),
    value,
    bytes: new TextEncoder().encode(JSON.stringify(value)).length,
  };
}
