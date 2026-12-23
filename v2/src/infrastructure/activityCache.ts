import Dexie, { type Table } from "dexie";
import { z } from "zod";
import type { Progress } from "../application/connection";
import { calendarWeek } from "../domain/calendarWeek";
import { type Range, type Summary, summarySchema } from "./activities";
import { CacheBudget } from "./quota";
import { type Entry, type Kind, parseResource, type Resource } from "./resources";

const checkpoint = z.object({
  id: z.literal("history"),
  policy: z.object({
    profile: z.enum(["Minimal", "Balanced", "Complete", "Custom"]),
    year: z.number().int().min(1900).max(2100),
    streams: z.boolean(),
  }),
  status: z.enum(["running", "paused", "complete", "error"]),
  done: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  label: z.string(),
  signature: z.string(),
  checkedOn: z.iso.date(),
  incremental: z.boolean(),
  unavailable: z.array(z.string()),
  skipped: z.number().int().nonnegative(),
  retryAt: z.number().nonnegative(),
});
function invalidated(old: Day[], next: Map<string, Day>) {
  // A presentation-only chart appearing after a client upgrade doesn't invalidate sensor data.
  const fingerprint = (row: Summary) =>
    JSON.stringify(row, (key, value) => (key === "skyline_chart_bytes" ? undefined : value));
  const changes = new Map<string, string>();
  for (const day of old) for (const item of day.rows) changes.set(item.id, fingerprint(item));
  for (const day of next.values())
    for (const item of day.rows) {
      if (changes.get(item.id) === fingerprint(item)) changes.delete(item.id);
      else changes.set(item.id, "changed");
    }
  return changes.size
    ? [
        "power",
        "pace",
        "power:window",
        "pace:window",
        ...[...changes.keys()].flatMap((id) => [`detail:${id}`, `streams:${id}`]),
      ]
    : [];
}
const daySchema = z
  .object({
    date: z.iso.date(),
    partial: z.boolean().optional(),
    checkedAt: z.number().int().positive(),
    rows: z.array(summarySchema),
    ids: z.array(z.string()),
  })
  .refine(
    (day) =>
      day.rows.length === day.ids.length &&
      day.rows.every((row, i) => row.date === day.date && row.id === day.ids[i]),
  );
type Day = z.infer<typeof daySchema>;
function withoutMoved(day: Day, ids: Set<string>): Day {
  const rows = day.rows.filter((row) => !ids.has(row.id));
  return { ...day, rows, ids: rows.map((row) => row.id) };
}
export type Batch = { rows: Summary[]; checkedAt: number; partial?: boolean };
// An undated placeholder can belong to any day in a year. Retain prior records
// that aren't in the visible index and never treat that year as verified.
function retainUnconfirmed(old: Day[], next: Map<string, Day>, ids: Set<string>) {
  for (const day of old) {
    const value = next.get(day.date);
    if (!value?.partial) continue;
    const retained = withoutMoved(day, ids);
    value.rows.push(...retained.rows);
    value.ids.push(...retained.ids);
  }
}
const DAY = 86400000;
export function dates(range: Range) {
  const first = Date.parse(range.oldest),
    last = Date.parse(range.newest);
  if (!Number.isFinite(first) || !Number.isFinite(last) || last < first || last - first > 366 * DAY)
    throw Error("Invalid date range");
  return Array.from({ length: 1 + (last - first) / DAY }, (_, i) =>
    new Date(first + i * DAY).toISOString().slice(0, 10),
  );
}
function bucket(range: Range, batch: Batch) {
  const days = new Map<string, Day>();
  for (const date of dates(range)) {
    days.set(date, { date, checkedAt: batch.checkedAt, rows: [], ids: [], partial: batch.partial });
  }
  for (const row of batch.rows) {
    const value = days.get(row.date);
    if (!value) throw Error("Out of range");
    value.rows.push(row);
    value.ids.push(row.id);
  }
  return days;
}

// Store empty days explicitly as verified coverage. An absent day is a cache miss.
// Moves retain unrelated summaries and the previous timestamp on the old day.
export class ActivityCache {
  private budget = new CacheBudget();
  private memory = new Map<string, Day>();
  private db?: Dexie;
  private days?: Table<Day, string>;
  private resources = new Map<string, Entry>();
  private progress?: Progress;
  private owner?: string;
  private channel?: BroadcastChannel;
  onHistory?: () => void;
  onPause?: () => void;
  onCommit?: () => void;
  warning = "";
  get persistent() {
    return Boolean(this.days);
  }
  async usage() {
    const records = this.days ? await this.days.toArray() : [...this.memory.values()];
    const valid = records.map((value) => daySchema.parse(value));
    let extra = 0;
    if (this.persistent)
      await this.entries.orderBy("bytes").eachKey((k) => {
        extra += Number(k);
      });
    else for (const entry of this.resources.values()) extra += entry.bytes;
    const bytes = extra + new TextEncoder().encode(JSON.stringify(valid)).byteLength;
    const curves = await Promise.all(
      (["power", "pace"] as const).map(async (kind) => {
        const data = await this.resource(kind);
        return data?.value.curves.filter((r) =>
          (r.watts ?? r.times ?? r.secs ?? r.values)?.some((v) => v != null && v > 0),
        ).length;
      }),
    );
    return {
      power: curves[0],
      pace: curves[1],
      notice: this.budget.notice,
      days: valid.filter((day) => !day.partial).length,
      activities: valid.reduce((sum, day) => sum + day.rows.length, 0),
      bytes,
    };
  }
  open(owner: string) {
    if (this.owner === owner) return;
    this.owner = owner;
    try {
      const db = new Dexie(`trainlog:v2:intervals:${owner}`);
      db.version(1).stores({ activityDays: "date,*ids" });
      db.version(2).stores({ resources: "key,kind,bytes,checkedAt", jobs: "id" });
      db.version(3).stores({ resources: "key,kind,bytes,checkedAt,[kind+checkedAt]" });
      this.db = db;
      this.days = db.table("activityDays");
      if (typeof BroadcastChannel !== "undefined") {
        this.channel = new BroadcastChannel(db.name);
        this.channel.onmessage = ({ data }) => {
          if (data === "pause") this.onPause?.();
          if (data === "updated") this.onCommit?.();
          this.onHistory?.();
        };
      }
    } catch {
      this.fallback();
    }
  }
  private get entries(): Table<Entry, string> {
    if (!this.db || !this.days) throw Error("Cache closed");
    return this.db.table("resources");
  }
  async restrict(excluded: Kind[], signal: AbortSignal) {
    if (!excluded.length) return;
    signal.throwIfAborted();
    for (const [key, item] of this.resources)
      if (excluded.includes(item.kind)) this.resources.delete(key);
    if (!this.persistent) return;
    try {
      await this.entries.where("kind").anyOf(excluded).delete();
    } catch {
      signal.throwIfAborted();
      this.fallback();
    }
  }
  async keys() {
    return new Set(
      this.persistent ? await this.entries.toCollection().primaryKeys() : this.resources.keys(),
    );
  }
  async earliest() {
    if (this.days) return (await this.days.orderBy("date").first())?.date;
    return [...this.memory.keys()].sort()[0];
  }
  async cooldown(until?: number) {
    if (!this.persistent || !this.db) return 0;
    try {
      const jobs = this.db.table("jobs");
      if (until) await jobs.put({ id: "cooldown", until });
      const time = (await jobs.get("cooldown"))?.until;
      return Number.isFinite(time) ? Number(time) : 0;
    } catch {
      return 0;
    }
  }
  async status() {
    const saved = this.persistent ? await this.db?.table("jobs").get("history") : this.progress;
    return checkpoint.safeParse(saved).data;
  }
  pause() {
    this.channel?.postMessage("pause");
    this.onPause?.();
  }
  private announce() {
    if (this.persistent) this.channel?.postMessage("history");
    this.onHistory?.();
  }
  async resource<K extends Kind>(
    kind: K,
    activity?: string,
    windowOnly = false,
  ): Promise<{ value: Resource<K>; checkedAt: number; range: Range } | undefined> {
    const key = windowOnly ? `${kind}:window` : activity ? `${kind}:${activity}` : kind;
    const item = this.persistent ? await this.entries.get(key) : this.resources.get(key);
    if (
      !item ||
      item.kind !== kind ||
      item.activity !== activity ||
      !Number.isFinite(item.checkedAt)
    )
      return;
    try {
      return {
        value: parseResource(kind, item.value, item.range, activity),
        range: item.range,
        checkedAt: item.checkedAt,
      };
    } catch {
      return;
    }
  }
  async save(signal: AbortSignal, progress?: Progress, entry?: Entry) {
    signal.throwIfAborted();
    if (this.db && this.days) {
      const jobs = this.db.table("jobs");
      const db = this.db;
      await this.budget.write(db, signal, entry?.bytes ?? 0, () =>
        db.transaction("rw", jobs, this.entries, async () => {
          if (entry) await this.entries.put(entry);
          if (progress) await jobs.put(progress);
          signal.throwIfAborted();
        }),
      );
    } else {
      if (entry) this.resources.set(entry.key, entry);
      if (progress) this.progress = progress;
    }
    this.announce();
  }
  async trim(signal: AbortSignal, cutoff?: string) {
    signal.throwIfAborted();
    const discard = (e: Entry) =>
      e.kind === "power" ||
      e.kind === "pace" ||
      e.kind === "streams" ||
      e.kind === "detail" ||
      (cutoff && e.range.oldest < cutoff);
    if (this.db && this.days) {
      const days = this.days;
      const jobs = this.db.table("jobs");
      await this.db.transaction("rw", days, this.entries, jobs, async () => {
        if (!cutoff) {
          const saved = checkpoint.safeParse(await jobs.get("history")).data;
          if (saved && saved.status !== "complete")
            await jobs.put({ ...saved, done: 0, skipped: 0, signature: "", unavailable: [] });
        }
        await this.entries.where("kind").anyOf(["power", "pace"]).delete();
        for (const kind of ["streams", "detail"])
          await this.entries.where("kind").equals(kind).delete();
        if (cutoff) {
          await this.entries.filter((e) => !!discard(e)).delete();
          await days.where("date").below(cutoff).delete();
        }
        signal.throwIfAborted();
      });
    }
    if (!cutoff && this.progress && this.progress.status !== "complete")
      this.progress = { ...this.progress, done: 0, skipped: 0, signature: "", unavailable: [] };
    for (const [key, e] of this.resources) if (discard(e)) this.resources.delete(key);
    if (cutoff) for (const key of this.memory.keys()) if (key < cutoff) this.memory.delete(key);
    this.announce();
  }
  private fallback() {
    this.db?.close();
    this.days = undefined;
    this.warning = "Local cache unavailable. New activity data will stay in this tab.";
  }
  async read(range: Range): Promise<Batch | undefined> {
    const keys = dates(range);
    if (this.days) {
      try {
        const values = await this.days.bulkGet(keys);
        for (const [index, date] of keys.entries()) {
          const parsed = daySchema.safeParse(values[index]);
          if (!parsed.success || parsed.data.date !== date) this.memory.delete(date);
          else this.memory.set(date, parsed.data);
        }
      } catch {
        this.fallback();
      }
    }
    const rows: Summary[] = [];
    let checkedAt = Infinity,
      partial = false;
    for (const date of keys) {
      const day = this.memory.get(date);
      if (!day) return;
      if (day.partial) partial = true;
      rows.push(...day.rows);
      checkedAt = Math.min(checkedAt, day.checkedAt);
    }
    return partial ? { rows, checkedAt, partial } : { rows, checkedAt };
  }
  async replace(range: Range, batch: Batch, signal: AbortSignal, progress?: Progress) {
    signal.throwIfAborted();
    const next = bucket(range, batch);
    const ids = new Set(batch.rows.map((row) => row.id));
    const days = this.days;
    const db = this.db;
    if (days && db) {
      try {
        await this.budget.write(
          db,
          signal,
          JSON.stringify(batch.rows).length,
          () =>
            db.transaction("rw", days, this.entries, db.table("jobs"), async (tx) => {
              const cancel = () => tx.abort();
              signal.throwIfAborted();
              signal.addEventListener("abort", cancel, { once: true });
              try {
                const moved = ids.size
                  ? await days
                      .where("ids")
                      .anyOf([...ids])
                      .distinct()
                      .toArray()
                  : [];
                for (const day of moved) {
                  if (!next.has(day.date))
                    next.set(day.date, withoutMoved(daySchema.parse(day), ids));
                }
                const old = await days.bulkGet([...next.keys()]);
                const prior = old.filter((d): d is Day => !!d);
                if (batch.partial) retainUnconfirmed(prior, next, ids);
                const keys = invalidated(prior, next);
                if (keys.length) await this.entries.bulkDelete(keys);
                if (progress) await db.table("jobs").put(progress);
                await days.bulkPut([...next.values()]);
                signal.throwIfAborted();
              } finally {
                signal.removeEventListener("abort", cancel);
              }
            }),
          !progress && range.newest >= calendarWeek().oldest,
        );
      } catch (error) {
        signal.throwIfAborted();
        if (progress) throw error;
        this.fallback();
      }
    }
    signal.throwIfAborted();
    if (!this.persistent) {
      const old = [...this.memory.values()].filter(
        (d) => next.has(d.date) || d.ids.some((id) => ids.has(id)),
      );
      for (const d of old) if (!next.has(d.date)) next.set(d.date, withoutMoved(d, ids));
      if (batch.partial) retainUnconfirmed(old, next, ids);
      for (const key of invalidated(old, next)) this.resources.delete(key);
      if (progress) this.progress = progress;
    }
    for (const [date, value] of this.memory) {
      if (!next.has(date) && value.ids.some((id) => ids.has(id)))
        this.memory.set(date, withoutMoved(value, ids));
    }
    for (const [date, value] of next) this.memory.set(date, value);
    if (this.persistent) this.channel?.postMessage("updated");
    if (progress) {
      this.onCommit?.();
      this.onHistory?.();
    }
  }
  close() {
    this.channel?.close();
    this.channel = undefined;
    this.onCommit = undefined;
    this.onPause = undefined;
    this.onHistory = undefined;
    this.resources.clear();
    this.progress = undefined;
    this.memory.clear();
    const db = this.db;
    this.db = undefined;
    this.days = undefined;
    this.owner = undefined;
    db?.close();
  }
  async clear() {
    const db = this.db;
    this.close();
    if (db) await Dexie.delete(db.name);
  }
}
