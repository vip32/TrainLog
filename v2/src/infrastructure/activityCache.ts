import Dexie, { type Table } from "dexie";
import { z } from "zod";
import { type Range, type Summary, summarySchema } from "./activities";

const daySchema = z
  .object({
    date: z.iso.date(),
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
export type Batch = { rows: Summary[]; checkedAt: number };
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
    days.set(date, { date, checkedAt: batch.checkedAt, rows: [], ids: [] });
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
  private memory = new Map<string, Day>();
  private db?: Dexie;
  private days?: Table<Day, string>;
  private owner?: string;
  private channel?: BroadcastChannel;
  onCommit?: () => void;
  warning = "";
  get persistent() {
    return Boolean(this.days);
  }
  async usage() {
    const records = this.days ? await this.days.toArray() : [...this.memory.values()];
    const valid = records.map((value) => daySchema.parse(value));
    const bytes = new TextEncoder().encode(JSON.stringify(valid)).byteLength;
    return {
      days: valid.length,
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
      this.db = db;
      this.days = db.table("activityDays");
      if (typeof BroadcastChannel !== "undefined") {
        this.channel = new BroadcastChannel(db.name);
        this.channel.onmessage = () => this.onCommit?.();
      }
    } catch {
      this.fallback();
    }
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
    let checkedAt = Infinity;
    for (const date of keys) {
      const day = this.memory.get(date);
      if (!day) return;
      rows.push(...day.rows);
      checkedAt = Math.min(checkedAt, day.checkedAt);
    }
    return { rows, checkedAt };
  }
  async replace(range: Range, batch: Batch, signal: AbortSignal) {
    signal.throwIfAborted();
    const next = bucket(range, batch);
    const ids = new Set(batch.rows.map((row) => row.id));
    const days = this.days;
    const db = this.db;
    if (days && db) {
      try {
        await db.transaction("rw", days, async (tx) => {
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
              if (!next.has(day.date)) next.set(day.date, withoutMoved(daySchema.parse(day), ids));
            }
            await days.bulkPut([...next.values()]);
            signal.throwIfAborted();
          } finally {
            signal.removeEventListener("abort", cancel);
          }
        });
      } catch {
        signal.throwIfAborted();
        this.fallback();
      }
    }
    signal.throwIfAborted();
    for (const [date, value] of this.memory) {
      if (!next.has(date) && value.ids.some((id) => ids.has(id)))
        this.memory.set(date, withoutMoved(value, ids));
    }
    for (const [date, value] of next) this.memory.set(date, value);
    if (this.persistent) this.channel?.postMessage("updated");
  }
  close() {
    this.channel?.close();
    this.channel = undefined;
    this.onCommit = undefined;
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
