import { available } from "../domain/allocation";
import { type CalendarEntry, calendarItems, protectedEntry, weekStart } from "../domain/calendar";
import { shiftDay } from "../domain/fitness";
import {
  type Amendment,
  checkPlan,
  manageable,
  owned,
  type Patch,
  planPatch,
  seasonBoundaries,
  unchanged,
  weekContext,
} from "../domain/planChanges";
import { appearances, dayRanges, defaultLayout, layoutOf, themes, type View } from "./week";

export const settings = {
  period: "Training period",
  first: "First day of week",
  enabled: "Enabled sports",
  units: "Distance",
  height: "Elevation",
  fahrenheit: "Temperature",
  lookback: "Comparison days",
  refresh: "Refresh minutes",
  theme: "Theme",
  appearance: "Appearance",
  layout: "Overview cards",
};
export const objectives = [
  "Performance",
  "Endurance",
  "Consistency",
  "Volume",
  "Event",
  "Personal development",
] as const;
export type Fields = Record<string, string>;
export function preferences(view: View): Fields {
  return {
    period: view.period ?? "weekly",
    first: String(view.first ?? 1),
    enabled: view.enabled ?? "Both",
    units: view.units ?? "km",
    height: view.height ?? (view.units === "mi" ? "ft" : "m"),
    fahrenheit: view.fahrenheit ? "F" : "C",
    lookback: String(view.lookback ?? 42),
    refresh: String(view.refresh ?? 5),
    theme: view.theme ?? "Alpine",
    appearance: view.appearance ?? "System",
    layout: layoutOf(view.layout).join("."),
  };
}
export function preferenceView(values: Fields): View {
  const patch: Record<string, string | number | boolean | undefined> = {};
  for (const [k, v] of Object.entries(values)) {
    if (!Object.hasOwn(settings, k)) continue;
    patch[k] = ["first", "refresh", "lookback"].includes(k)
      ? Number(v)
      : k === "fahrenheit"
        ? v === "F"
        : v === "Both"
          ? undefined
          : v;
  }
  return patch as View;
}
const allowed: Record<string, readonly string[]> = {
  period: ["weekly", "fortnight", "monthly"],
  first: ["0", "1", "2", "3", "4", "5", "6"],
  enabled: ["Both", "Cycling", "Running"],
  units: ["km", "mi"],
  height: ["ft", "m"],
  fahrenheit: ["C", "F"],
  lookback: dayRanges.map(String),
  refresh: ["0", "1", "5", "10"],
  theme: themes,
  appearance: appearances,
};
const goalChoices: Record<string, readonly string[]> = {
  kind: objectives,
  sport: ["Cycling", "Running", "All"],
  priority: ["A", "B", "C"],
  archived: ["yes", "no"],
};
export const goalLabels = {
  kind: "Goal type",
  sport: "Sport",
  priority: "Priority",
  objective: "Objective",
  baseline: "Baseline",
  target: "Target",
  unit: "Unit",
  deadline: "Deadline",
  event: "Linked race",
  archived: "Archived",
};
const validDate = (s: string) =>
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  s >= "1900-01-01" &&
  s <= "2100-12-31" &&
  Number.isFinite(Date.parse(s)) &&
  shiftDay(s, 0) === s;
const token = (s: string) => typeof s === "string" && /^[a-f0-9-]{36}$/.test(s);
const safeText = (s: string, n: number) =>
  typeof s === "string" && s.length <= n && [...s].every((c) => c.charCodeAt(0) >= 32);
function validField(goal: boolean, k: string, v: string) {
  if (typeof v !== "string" || !Object.hasOwn(goal ? goalLabels : settings, k)) return false;
  if (!goal)
    return k === "layout"
      ? v.length <= 150 &&
          layoutOf(v).join(".") === v &&
          v.split(".").length <= defaultLayout.length
      : !!allowed[k]?.includes(v);
  if (k === "deadline") return !v || validDate(v);
  if (k === "event") return !v || /^[\w-]{1,70}$/.test(v);
  if (k === "objective") return safeText(v, 120) && !!v.trim();
  if (k === "unit") return safeText(v, 20);
  if (k === "target" || k === "baseline") return !v || /^-?\d{1,9}(\.\d{1,4})?$/.test(v);
  return !!goalChoices[k]?.includes(v);
}
export function validGoal(fields: Fields) {
  return (
    Object.keys(goalLabels).every((k) => validField(true, k, fields[k] ?? "")) &&
    (!(fields.target || fields.baseline) || !!fields.unit?.trim())
  );
}
export type Revision = {
  entity: string;
  op: string;
  values: Fields;
  parents: Record<string, string[]>;
};
export type DocumentState = {
  values: Fields;
  heads: Record<string, string[]>;
  conflicts: Record<string, string[]>;
};
export type Shared = {
  settings: DocumentState;
  goals: Record<string, DocumentState>;
  ids: string[];
};
export const emptyDoc = (): DocumentState => ({ values: {}, heads: {}, conflicts: {} });
export const marker = "[TrainLog/2] ";
export const storageDate = "2000-01-03";
function validPatch(r: Revision) {
  const goal = r.entity !== "settings";
  if (
    !token(r.op) ||
    (goal && !token(r.entity)) ||
    !r.values ||
    !r.parents ||
    Object.keys(r.values).length === 0 ||
    Object.keys(r.parents).length !== Object.keys(r.values).length
  )
    return false;
  return Object.entries(r.values).every(
    ([k, v]) => validField(goal, k, v) && Array.isArray(r.parents[k]) && r.parents[k]?.every(token),
  );
}
export function noteText(r: Revision, owner: string) {
  if (!validPatch(r)) throw Error("Invalid change");
  const text = marker + JSON.stringify({ owner, ...r });
  if (new TextEncoder().encode(text).length > 4096) throw Error("Change too large");
  return text;
}
// Every approved change creates a new note. A field supersedes only versions
// actually seen by its author. No device clocks, insertion order or local IDs.
export function recover(notes: CalendarEntry[], owner: string): Shared {
  const result: Shared = { settings: emptyDoc(), goals: {}, ids: [] };
  const operations = new Map<string, Revision>();
  for (const e of notes) {
    const text = e.description?.trim() ?? "";
    if (
      e.category !== "NOTE" ||
      (!text.includes("[TrainLog/") && !e.name?.startsWith("TrainLog · "))
    )
      continue;
    if (
      !text.startsWith(marker) ||
      text.length > 4096 ||
      e.athlete_id !== owner ||
      protectedEntry(e, owner)
    )
      throw Error("Unrecognized or protected note");
    const r = JSON.parse(text.slice(marker.length));
    if (!r || r.owner !== owner || !validPatch(r) || operations.has(r.op))
      throw Error("Invalid or duplicate note");
    operations.set(r.op, r);
  }
  const removed = new Set<string>();
  const depth = new Map<string, number>();
  const check = (r: Revision, ancestors: Set<string>): number => {
    const known = depth.get(r.op);
    if (known) return known;
    if (ancestors.has(r.op)) throw Error("Circular reference");
    ancestors.add(r.op);
    let level = 1;
    for (const [k, parents] of Object.entries(r.parents))
      for (const id of parents) {
        const prior = operations.get(id);
        if (!prior || prior.entity !== r.entity || !Object.hasOwn(prior.values, k))
          throw Error("Missing revision");
        removed.add(id + ":" + k);
        level = Math.max(level, 1 + check(prior, ancestors));
      }
    ancestors.delete(r.op);
    depth.set(r.op, level);
    return level;
  };
  for (const r of operations.values()) {
    check(r, new Set());
    const doc = r.entity === "settings" ? result.settings : (result.goals[r.entity] ?? emptyDoc());
    if (r.entity !== "settings") result.goals[r.entity] = doc;
    for (const k of Object.keys(r.values)) {
      doc.heads[k] ??= [];
      doc.heads[k].push(r.op);
    }
  }
  result.ids = [...operations.keys()].sort();
  for (const doc of [result.settings, ...Object.values(result.goals)]) {
    for (const [k, ids] of Object.entries(doc.heads)) {
      const heads = ids.filter((id) => !removed.has(id + ":" + k)).sort();
      doc.heads[k] = heads;
      const values = [...new Set(heads.map((id) => operations.get(id)?.values[k] ?? ""))];
      if (values.length > 1) doc.conflicts[k] = values;
      doc.values[k] = values[0] ?? "";
    }
    if (doc !== result.settings && !validGoal(doc.values)) throw Error("Incomplete goal");
  }
  return result;
}
export function revision(entity: string, doc: DocumentState, values: Fields, op: string): Revision {
  return {
    entity,
    values,
    op,
    parents: Object.fromEntries(Object.keys(values).map((k) => [k, doc.heads[k] ?? []])),
  };
}
export type Native =
  | { kind: "season"; date: string; name: string }
  | {
      kind: "target";
      context?: string;
      date: string;
      sport: "Cycling" | "Running";
      minutes: number;
      load: number;
      distance: number;
    }
  | {
      kind: "phase";
      date: string;
      end: string;
      name: string;
      sport: "Cycling" | "Running";
      objective: string;
      easy?: number;
    };
export type Change = Native | Amendment | { kind: "revision"; revision: Revision };
export type Status = "Verified" | "Review changes" | "Unconfirmed" | "Not saved" | "Skipped";
export type CalendarPort = {
  requestAccess?: () => Promise<void>;
  writable: boolean;
  shared: (signal: AbortSignal) => Promise<Shared>;
  approve: (changes: Change[], signal: AbortSignal) => Promise<Status[]>;
};
export type CalendarIO = {
  amend?: (before: CalendarEntry, patch: Patch | null) => Promise<"sent" | "stale">;
  lookup?: (id: string) => Promise<CalendarEntry | null>;
  owner: string;
  list: (oldest: string, newest: string, category?: string) => Promise<CalendarEntry[]>;
  create: (body: CalendarEntry) => Promise<string | undefined>;
};
export async function readShared(io: CalendarIO) {
  return recover(await io.list("1900-01-01", "2100-12-31", "NOTE"), io.owner);
}
export function nativeBody(change: Native, op: string): CalendarEntry {
  const { date } = change;
  if (!validDate(date) || !token(op)) throw Error("Invalid proposal");
  const stamp = date + "T00:00:00";
  const base = { id: "", uid: op, start_date_local: stamp };
  if (change.kind === "season") {
    if (!safeText(change.name, 100) || !change.name.trim()) throw Error("Invalid season");
    return { ...base, category: "SEASON_START", name: change.name };
  }
  if (!["Cycling", "Running"].includes(change.sport)) throw Error("Invalid sport");
  if (change.kind === "phase") {
    if (
      (change.easy !== undefined &&
        (!Number.isInteger(change.easy) || change.easy < 1 || change.easy > 100)) ||
      !validDate(change.end) ||
      change.end < date ||
      !safeText(change.name, 60) ||
      !change.name.trim() ||
      !safeText(change.objective, 160) ||
      change.name.startsWith("TrainLog · ") ||
      change.name.includes("[TrainLog/") ||
      change.objective.includes("[TrainLog/")
    )
      throw Error("Invalid phase");
    return {
      ...base,
      category: "NOTE",
      name: change.name,
      end_date_local: shiftDay(change.end, 1) + "T00:00:00",
      description:
        "Phase: " +
        change.name +
        "\nTrainLog sport: " +
        change.sport +
        (change.objective ? "\nObjective: " + change.objective : "") +
        (change.easy ? "\nHR Z1-Z2: " + change.easy + "%" : ""),
    };
  }
  const { minutes, load, distance } = change;
  if (
    weekStart(date) !== date ||
    ![minutes, load, distance].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e9) ||
    minutes > 10080 ||
    !(minutes || load || distance)
  )
    throw Error("Invalid target");
  return {
    ...base,
    category: "TARGET",
    name: "Weekly",
    type: change.sport === "Cycling" ? "Ride" : "Run",
    time_target: minutes * 60,
    load_target: load,
    distance_target: distance,
  };
}
function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function prepareRevision(r: Revision, snapshot: Shared, owner: string): CalendarEntry | null {
  const doc =
    r.entity === "settings" ? snapshot.settings : (snapshot.goals[r.entity] ?? emptyDoc());
  if (
    snapshot.ids.includes(r.op) ||
    !validPatch(r) ||
    Object.entries(r.parents).some(([k, ids]) => !same(ids, doc.heads[k] ?? []))
  )
    return null;
  const fields = { ...doc.values, ...r.values };
  if (
    r.entity !== "settings" &&
    (!validGoal(fields) ||
      doc.values.archived === "yes" ||
      Object.keys(doc.conflicts).some((k) => !Object.hasOwn(r.values, k)))
  )
    return null;
  return {
    id: "",
    uid: r.op,
    name: r.entity === "settings" ? "TrainLog · Settings" : "TrainLog · Goal",
    category: "NOTE",
    description: noteText(r, owner),
    start_date_local: storageDate + "T00:00:00",
  };
}
function free(change: Native, entries: CalendarEntry[]) {
  const items = calendarItems(entries);
  if (change.kind === "season")
    return !items.some((e) => e.category === "SEASON_START" && e.start === change.date);
  const relevant = items.filter((e) => e.sport === "All" || e.sport === change.sport);
  if (change.kind === "phase")
    return !relevant.some((e) => e.phase && e.start <= change.end && e.end >= change.date);
  const capacity = available(change.date, change.sport, items);
  return (
    capacity > 0 &&
    capacity >= change.minutes &&
    !relevant.some((e) => e.category === "TARGET" && weekStart(e.start) === change.date)
  );
}
function matches(body: CalendarEntry, e: CalendarEntry, owner: string) {
  if (!e.id || e.athlete_id !== owner || protectedEntry(e, owner)) return false;
  return Object.entries(body).every(([k, v]) => {
    if (k === "id" || k === "uid") return true;
    const actual = e[k as keyof CalendarEntry];
    if (k === "description")
      return (
        String(actual ?? "")
          .replaceAll("\r\n", "\n")
          .trim() === v
      );
    if (k.endsWith("_date_local")) return String(actual).slice(0, 19) === v;
    if (k.endsWith("_target")) return (actual ?? 0) === v;
    return v === actual;
  });
}
async function amend(io: CalendarIO, change: Amendment): Promise<Status> {
  const { before, next } = change;
  if (!io.amend || !io.lookup || !manageable(before)) return "Not saved";
  const patch = next ? planPatch(before, next) : null;
  const start = before.start_date_local.slice(0, 10);
  const list = () =>
    before.category === "SEASON_START"
      ? io.list("1900-01-01", "2100-12-31", "SEASON_START")
      : io.list(
          shiftDay(next && next.start < start ? next.start : start, -365),
          [start, next ? (before.category === "NOTE" ? next.end : shiftDay(next.start, 6)) : start]
            .sort()
            .at(-1) ?? start,
        );
  const entries = await list();
  if (change.context && change.context !== weekContext(start, entries)) return "Review changes";
  const original = entries.find((e) => e.id === before.id);
  if (
    !original ||
    !owned(original, io.owner) ||
    !unchanged(before, original) ||
    checkPlan(change, entries)
  )
    return "Review changes";
  let acknowledged = false;
  try {
    if ((await io.amend(original, patch)) === "stale") return "Review changes";
    acknowledged = true;
  } catch {
    /* Read back once. Never replay a destructive request. */
  }
  try {
    const stored = await io.lookup(before.id);
    const after = await list();
    const row = after.find((e) => e.id === before.id);
    if (!patch) {
      if (!acknowledged || stored !== null || row) return "Unconfirmed";
      if (
        before.category === "SEASON_START" &&
        seasonBoundaries(entries.filter((e) => e.id !== before.id)) !== seasonBoundaries(after)
      )
        return "Review changes";
      return "Verified";
    }
    if (
      !stored ||
      !row ||
      ![stored, row].every((e) => owned(e, io.owner) && unchanged(original, e, patch))
    )
      return "Unconfirmed";
    if (before.category === "SEASON_START") {
      const expected = entries.map((e) => (e.id === before.id ? { ...e, ...patch } : e));
      if (seasonBoundaries(expected) !== seasonBoundaries(after)) return "Review changes";
    } else if (checkPlan(change, after)) return "Review changes";
    return "Verified";
  } catch {
    return "Unconfirmed";
  }
}
async function commit(io: CalendarIO, change: Change): Promise<Status> {
  if (change.kind === "amend") return amend(io, change);
  const list = () =>
    change.kind === "revision"
      ? io.list("1900-01-01", "2100-12-31", "NOTE")
      : change.kind === "season"
        ? io.list("1900-01-01", "2100-12-31", "SEASON_START")
        : io.list(
            shiftDay(change.date, -365),
            change.kind === "phase" ? change.end : shiftDay(change.date, 6),
          );
  const before = await list();
  if (
    change.kind === "target" &&
    change.context &&
    change.context !== weekContext(change.date, before)
  )
    return "Review changes";
  const body =
    change.kind === "revision"
      ? prepareRevision(change.revision, recover(before, io.owner), io.owner)
      : free(change, before)
        ? nativeBody(change, crypto.randomUUID())
        : null;
  if (!body) return "Review changes";
  let id: string | undefined;
  try {
    id = await io.create(body);
  } catch {
    /* A lost response can still mean the event exists. */
  }
  try {
    const after = await list();
    const candidates = after.filter(
      (e) =>
        (id && e.id === id) ||
        e.uid === body.uid ||
        (change.kind === "revision" && e.description?.trim() === body.description),
    );
    const stored = candidates[0];
    if (
      candidates.length !== 1 ||
      !stored ||
      (id && stored.id !== id) ||
      !matches(body, stored, io.owner) ||
      before.some((e) => e.id === stored.id)
    )
      return "Unconfirmed";
    if (change.kind !== "revision")
      return free(
        change,
        after.filter((e) => e !== stored),
      )
        ? "Verified"
        : "Review changes";
    const { entity, values, op } = change.revision;
    const data = recover(after, io.owner);
    const doc = entity === "settings" ? data.settings : data.goals[entity];
    return doc && Object.keys(values).every((k) => doc.heads[k]?.includes(op) && !doc.conflicts[k])
      ? "Verified"
      : "Review changes";
  } catch {
    return "Unconfirmed";
  }
}
// Called only with explicitly selected and approved rows. Never retry a POST.
export async function publish(io: CalendarIO, approved: Change[], signal: AbortSignal) {
  const results: Status[] = [];
  for (const item of approved) {
    if (signal.aborted || results.some((r) => r !== "Verified")) {
      results.push("Skipped");
      continue;
    }
    try {
      results.push(await commit(io, item));
    } catch {
      results.push("Not saved");
    }
  }
  return results;
}
