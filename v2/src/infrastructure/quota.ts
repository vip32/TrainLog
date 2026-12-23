import type Dexie from "dexie";
import { calendarWeek } from "../domain/calendarWeek";
import type { Entry } from "./resources";

const MiB = 1024 * 1024;
export function quotaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, inner, failures } = error as {
    name?: string;
    inner?: unknown;
    failures?: unknown[];
  };
  return (
    name === "QuotaExceededError" ||
    (name === "AbortError" && quotaError(inner)) ||
    (name === "BulkError" && !!failures?.some(quotaError))
  );
}

// The estimate covers the entire origin, including other applications. Limit
// cleanup to a small batch in this athlete's database. Never remove login or jobs.
export class CacheBudget {
  private nextCheck = 0;
  private pending = 0;
  notice = "";
  async write(
    db: Dexie,
    signal: AbortSignal,
    bytes: number,
    commit: () => Promise<void>,
    recentSummary = false,
  ) {
    this.pending += bytes;
    if (bytes && (this.pending >= 4 * MiB || Date.now() >= this.nextCheck)) {
      this.nextCheck = Date.now() + 60000;
      this.pending = 0;
      const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
      if (
        estimate?.quota &&
        estimate.usage != null &&
        estimate.usage + bytes > estimate.quota * 0.9
      )
        await this.reclaim(db, signal, bytes, false);
    }
    signal.throwIfAborted();
    try {
      await commit();
    } catch (error) {
      signal.throwIfAborted();
      if (!quotaError(error) || !(await this.reclaim(db, signal, bytes, recentSummary)))
        throw error;
      signal.throwIfAborted();
      await commit();
    }
  }
  private async reclaim(db: Dexie, signal: AbortSignal, bytes: number, allowDays: boolean) {
    const cutoff = new Date(Date.parse(calendarWeek().today) - 89 * 86400000)
      .toISOString()
      .slice(0, 10);
    const entries = db.table<Entry, string>("resources"),
      days = db.table("activityDays");
    const target = Math.max(bytes, MiB);
    let freed = 0;
    await db.transaction("rw", entries, days, async () => {
      const keys: string[] = [];
      for (const kind of ["power", "pace", "streams", "detail"]) {
        if (freed >= target) break;
        // Walk one resource at a time, never materialize all sensor streams.
        await entries
          .where("[kind+checkedAt]")
          .between([kind, 0], [kind, Infinity])
          .until(() => freed >= target)
          .each((item) => {
            signal.throwIfAborted();
            if (item.activity && item.range.newest >= cutoff) return;
            keys.push(item.key);
            freed += item.bytes;
          });
      }
      if (keys.length) await entries.bulkDelete(keys);
      if (allowDays && freed < target) {
        const oldest = await days.where("date").below(cutoff).limit(365).primaryKeys();
        if (oldest.length) {
          await days.bulkDelete(oldest);
          freed += oldest.length;
        }
      }
      signal.throwIfAborted();
    });
    if (freed)
      this.notice =
        "Browser storage is low. Some cached history was removed. Remote records are unchanged.";
    return freed > 0;
  }
}
