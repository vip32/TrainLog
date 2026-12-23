import type { History, Policy, Progress } from "../application/connection";
import { earlier, later } from "../domain/calendar";
import { calendarWeek, rollingRange } from "../domain/calendarWeek";
import { shiftDay } from "../domain/fitness";
import {
  AccessDenied,
  type ActivityAuth,
  fetchRange,
  type Range,
  ReadFailure,
  type Summary,
  toWeek,
  Unavailable,
} from "./activities";
import type { ActivityCache } from "./activityCache";
import {
  excludedResources,
  type IndexRow,
  type Kind,
  type Resource,
  readIndex,
  readProfile,
  readResource,
} from "./resources";

type Task = { kind: Kind | "activities"; range: Range; id?: string; label: string };
const recent = (today: string) =>
  new Date(Date.parse(today) - 89 * 86400000).toISOString().slice(0, 10);
function lower(policy: Policy, today: string) {
  if (policy.profile === "Minimal") return recent(today);
  if (policy.profile === "Custom") {
    if (
      !Number.isInteger(policy.year) ||
      policy.year < 1900 ||
      policy.year > Number(today.slice(0, 4))
    )
      throw new ReadFailure("malformed");
    return `${policy.year}-01-01`;
  }
  return "1900-01-01";
}
export function plan(policy: Policy, today: string, index: IndexRow[], cached?: string) {
  const floor = lower(policy, today);
  const earliest = index.reduce(
    (min, a) => (a.start_date_local < min ? a.start_date_local.slice(0, 10) : min),
    cached && cached < today ? cached : today,
  );
  const first = Math.max(+floor.slice(0, 4), +earliest.slice(0, 4)),
    last = +today.slice(0, 4);
  const tasks: Task[] = [];
  for (let year = last; year >= first; year--) {
    const jan = `${year}-01-01`;
    tasks.push({
      kind: "activities",
      range: { oldest: jan < floor ? floor : jan, newest: year === last ? today : `${year}-12-31` },
      label: `Activities · ${year}`,
    });
  }
  const range = { oldest: floor, newest: today };
  for (const kind of [
    "settings",
    "sports",
    "device",
    "wellness",
    "events",
    "seasons",
    "power",
    "pace",
  ] as const) {
    const labels = {
      settings: "Athlete settings",
      sports: "Sport settings",
      device: "Display settings",
      wellness: "Wellness",
      events: "Calendar",
      seasons: "Seasons",
      power: "Power curves",
      pace: "Pace curves",
    };
    const newest =
      kind === "events" ? `${last + 2}-12-31` : kind === "seasons" ? "2100-12-31" : today;
    const oldest = kind === "seasons" ? "1900-01-01" : range.oldest;
    tasks.push({ kind, range: { oldest, newest }, label: labels[kind] });
  }
  for (const a of [...index].sort((a, b) => b.start_date_local.localeCompare(a.start_date_local))) {
    const day = a.start_date_local.slice(0, 10);
    const all = policy.profile === "Complete" || (policy.profile === "Custom" && policy.streams);
    if (!all && (policy.profile !== "Balanced" || day < recent(today))) continue;
    const attrs = { range: { oldest: day, newest: day }, id: a.id };
    if (all) tasks.push({ ...attrs, kind: "detail", label: `Activity details · ${day}` });
    tasks.push({ ...attrs, kind: "streams", label: `Sensor data · ${day}` });
  }
  return tasks;
}

export function matches(index: IndexRow[], range: Range, rows: Summary[]) {
  const expected = new Map(
    index
      .filter((a) => {
        const day = a.start_date_local.slice(0, 10);
        return day >= range.oldest && day <= range.newest;
      })
      .map((a) => [a.id, a]),
  );
  return (
    expected.size === rows.length &&
    rows.every((a) => {
      const r = expected.get(a.id);
      return (
        r &&
        r.start_date_local === a.start &&
        r.type === a.type &&
        r.icu_sync_date === a.metrics?.icu_sync_date
      );
    })
  );
}
function delay(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}
type Execute = <T>(signal: AbortSignal, task: () => Promise<T>) => Promise<T>;
export function createHistory(
  auth: ActivityAuth,
  cache: ActivityCache,
  owner: () => string | undefined,
  stop: AbortSignal,
  execute: Execute,
): History {
  const excluded = excludedResources(auth);
  let controller: AbortController | undefined;
  const listeners = new Set<() => void>();
  cache.onHistory = () => {
    for (const fn of listeners) fn();
  };
  cache.onPause = () => controller?.abort();
  async function windowData<K extends "events" | "seasons" | "power" | "pace" | "sports">(
    kind: K,
    range: Range,
    requestSignal: AbortSignal,
    force: boolean,
  ) {
    const signal = AbortSignal.any([requestSignal, stop]);
    if (excluded.includes(kind)) throw new Unavailable("forbidden");
    const candidates = await Promise.all([
      cache.resource(kind),
      cache.resource(kind, undefined, true),
    ]);
    const saved = candidates
      .filter((r) => r && r.range.oldest <= range.oldest && r.range.newest >= range.newest)
      .sort((a, b) => (b?.checkedAt ?? 0) - (a?.checkedAt ?? 0))[0];
    signal.throwIfAborted();
    if (saved && !force && Date.now() - saved.checkedAt < 60000) return { value: saved.value };
    try {
      const athlete = owner();
      if (!athlete) throw new ReadFailure("offline");
      return await execute(signal, async () => {
        const result = await readResource(auth, athlete, kind, range, signal);
        // Season markers and sport settings cover the same data as history sync.
        const shared = kind === "seasons" || kind === "sports";
        await cache.save(signal, undefined, shared ? result : { ...result, key: kind + ":window" });
        return { value: result.value as Resource<K> };
      });
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof Unavailable && error.reason === "forbidden")
        await cache.restrict([kind], signal);
      if (!saved || error instanceof AccessDenied || error instanceof Unavailable) throw error;
      return { value: saved.value, stale: true };
    }
  }
  async function run(policy?: Policy) {
    const athlete = owner();
    if (!athlete || controller || stop.aborted) return;
    const control = new AbortController();
    controller = control;
    const signal = AbortSignal.any([control.signal, stop]);
    async function work(athlete: string) {
      const saved = await cache.status();
      const today = calendarWeek().today;
      if (!policy && (!saved || (saved.status === "complete" && saved.checkedOn === today))) return;
      const incremental = !policy && saved?.status === "complete";
      const chosen = policy ?? saved?.policy;
      if (!chosen) return;
      let current: Progress =
        !policy && saved && !incremental
          ? { ...saved, status: "running", label: "Checking activity index", retryAt: 0 }
          : {
              id: "history",
              policy: chosen,
              done: 0,
              total: 0,
              status: "running",
              label: "Checking activity index",
              signature: "",
              checkedOn: today,
              incremental,
              unavailable: [],
              skipped: 0,
              retryAt: 0,
            };
      try {
        await cache.save(signal, current);
        const range = { oldest: lower(chosen, today), newest: today };
        const { rows: index, hidden } = await execute(signal, () => readIndex(auth, range, signal));
        const tasks = plan(chosen, today, index, await cache.earliest()).filter(
          (t) => t.kind === "activities" || !excluded.includes(t.kind),
        );
        const digest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(
            JSON.stringify([today, chosen, index, hidden, tasks.length, excluded]),
          ),
        );
        const signature = Array.from(new Uint8Array(digest)).join(".");
        if (signature !== current.signature || current.done > tasks.length)
          current = {
            ...current,
            signature,
            // A new day or a changed index shifts task positions. Reconcile
            // summaries first, then reuse details that survived invalidation.
            incremental: current.incremental || (!policy && current.done > 0),
            done: 0,
            skipped: hidden,
            unavailable: hidden ? ["restricted activities"] : [],
          };
        current = { ...current, total: tasks.length };
        if (chosen.profile === "Minimal" && !current.done) await cache.trim(signal, range.oldest);
        // Daily checks reuse only streams left after all activity invalidations.
        let existing: Set<string> | undefined;
        for (const [i, task] of tasks.entries()) {
          if (i < current.done) continue;
          if (current.incremental) {
            if (task.kind === "activities" && i > 0) {
              const prior = await cache.read(task.range);
              if (
                prior &&
                Date.now() - prior.checkedAt < 7 * 86400000 &&
                matches(index, task.range, prior.rows)
              )
                continue;
            }
            if (task.id) {
              existing ??= await cache.keys();
              if (existing.has(`${task.kind}:${task.id}`)) continue;
            }
          }
          current = { ...current, label: task.label };
          await cache.save(signal, current);
          await delay(task.id ? 350 : 120, signal);
          const next = { ...current, done: i + 1 };
          await execute(signal, async () => {
            if (task.kind === "activities") {
              const batch = await fetchRange(auth, task.range, signal);
              if (
                batch.skipped !== batch.hidden ||
                batch.hidden > hidden ||
                !matches(index, task.range, batch.rows)
              )
                throw new ReadFailure("partial");
              await cache.replace(
                task.range,
                { rows: batch.rows, checkedAt: Date.now(), partial: batch.hidden > 0 },
                signal,
                next,
              );
              return;
            }
            try {
              const item = await readResource(
                auth,
                athlete,
                task.kind,
                task.range,
                signal,
                task.id,
              );
              await cache.save(signal, next, item);
            } catch (error) {
              if (
                !(error instanceof Unavailable) &&
                !(error instanceof ReadFailure && ["partial", "malformed"].includes(error.kind))
              )
                throw error;
              const reason = error instanceof Unavailable ? error.reason : error.kind;
              if (reason === "forbidden" && !task.id) await cache.restrict([task.kind], signal);
              next.unavailable = [...new Set([...next.unavailable, `${task.kind} (${reason})`])];
              next.skipped++;
              await cache.save(signal, next);
            }
          });
          current = next;
        }
        await cache.save(signal, {
          ...current,
          status: "complete",
          done: tasks.length,
          checkedOn: today,
          label: current.skipped ? "Finished with unavailable data" : "Sync complete",
        });
      } catch (error) {
        if (stop.aborted) return;
        if (error instanceof AccessDenied) throw error;
        const failure = error instanceof ReadFailure ? error : undefined;
        const reason =
          failure?.kind === "rate"
            ? "Request limit reached"
            : failure?.kind === "partial"
              ? "Incomplete response. Saved data kept"
              : failure?.kind === "malformed"
                ? "Unverified data"
                : failure
                  ? "Connection interrupted"
                  : "Storage unavailable. Free space to continue";
        await cache.save(stop, {
          ...current,
          status: signal.aborted ? "paused" : "error",
          label: signal.aborted ? "Sync paused" : `${reason} · ${current.label}`,
          retryAt:
            failure && ["offline", "network"].includes(failure.kind)
              ? Date.now() + 60000
              : (failure?.retryAt ?? 0),
        });
      }
    }
    try {
      if (cache.persistent && navigator.locks)
        await navigator.locks.request(
          `trainlog:history:${athlete}`,
          { ifAvailable: true },
          (lock) => (lock ? work(athlete) : undefined),
        );
      else await work(athlete);
    } finally {
      controller = undefined;
    }
  }
  return {
    excluded: [
      ...(excluded.includes("wellness") ? ["wellness"] : []),
      ...(excluded.includes("events") ? ["calendar and seasons"] : []),
      ...(excluded.includes("settings") ? ["athlete and sport settings"] : []),
    ],
    run,
    status: () => cache.status(),
    pause: () => cache.pause(),
    trim: () => cache.trim(stop),
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    async profile(requestSignal) {
      const athlete = owner();
      if (!athlete) throw new ReadFailure("offline");
      const signal = AbortSignal.any([requestSignal, stop]);
      return execute(signal, () => readProfile(auth, athlete, signal));
    },
    sports(signal, force) {
      const { today } = calendarWeek();
      return windowData("sports", { oldest: today, newest: today }, signal, force);
    },
    calendar: windowData,
    efforts: windowData,
    async records(range, requestSignal, force) {
      const signal = AbortSignal.any([requestSignal, stop]);
      const rows = new Map<string, Summary>();
      let checkedAt = Date.now(),
        stale = false,
        partial = false;
      const today = calendarWeek().today;
      let first = range.oldest;
      if (first === "1900-01-01" && range.newest === today) {
        const status = await cache.status();
        if (
          status?.status === "complete" &&
          ["Complete", "Balanced"].includes(status.policy.profile) &&
          status.checkedOn === today &&
          !force
        ) {
          first = (await cache.earliest()) ?? today;
        } else {
          const index = await execute(signal, () => readIndex(auth, range, signal));
          partial = index.hidden > 0;
          first = index.rows.reduce(
            (d, r) => (r.start_date_local < d ? r.start_date_local.slice(0, 10) : d),
            today,
          );
        }
      }
      for (let year = Number(range.newest.slice(0, 4)); year >= Number(first.slice(0, 4)); year--) {
        signal.throwIfAborted();
        const oldest = later(first, year + "-01-01"),
          newest = earlier(range.newest, year + "-12-31");
        if (newest < oldest) continue;
        const bounds = { oldest, newest };
        const saved = await cache.read(bounds);
        let batch = saved;
        if (
          !saved ||
          saved.partial ||
          force ||
          Date.now() - saved.checkedAt >
            (newest < today ? (newest >= shiftDay(today, -35) ? 3600000 : 86400000) : 60000)
        ) {
          try {
            if (!owner()) throw new ReadFailure("offline");
            batch = await execute(signal, async () => {
              const result = await fetchRange(auth, bounds, signal);
              if (result.skipped && saved && !saved.partial) throw new ReadFailure("partial");
              const next = {
                rows: result.rows,
                checkedAt: Date.now(),
                partial: result.skipped > 0,
              };
              if (!next.partial) await cache.replace(bounds, next, signal);
              return next;
            });
          } catch (error) {
            signal.throwIfAborted();
            if (!saved || error instanceof AccessDenied || error instanceof Unavailable)
              throw error;
            stale = true;
          }
        }
        if (!batch) throw new ReadFailure("partial");
        checkedAt = Math.min(checkedAt, batch.checkedAt);
        partial ||= !!batch.partial;
        for (const row of batch.rows) if (!rows.has(row.id)) rows.set(row.id, row);
      }
      const days = rollingRange(
        today,
        range.newest,
        1 + (Date.parse(range.newest) - Date.parse(first)) / 86400000,
      );
      return { value: toWeek([...rows.values()], days), checkedAt, stale, partial };
    },
    async wellness(oldest, newest, requestSignal, force) {
      const athlete = owner();
      const signal = AbortSignal.any([requestSignal, stop]);
      const unavailable = { readings: [], checkedAt: 0, unavailable: true };
      if (excluded.includes("wellness")) return unavailable;
      const saved = (
        await Promise.all([cache.resource("wellness"), cache.resource("wellness", undefined, true)])
      )
        .filter((row) => row && row.range.oldest <= oldest && row.range.newest >= newest)
        .sort((a, b) => (b?.checkedAt ?? 0) - (a?.checkedAt ?? 0))[0];
      const map = (row: NonNullable<typeof saved>) => ({
        readings: row.value
          .filter((r) => r.id >= oldest && r.id <= newest)
          .map((r) => ({
            date: r.id,
            fitness: r.ctl,
            fatigue: r.atl,
            subjective: r.fatigue,
            sleep: r.sleepSecs,
            restingHR: r.restingHR,
            hrv: r.hrv,
          })),
        checkedAt: row.checkedAt,
      });
      signal.throwIfAborted();
      if (saved && !force && Date.now() - saved.checkedAt < 60000) return map(saved);
      try {
        if (!athlete) throw new ReadFailure("offline");
        return await execute(signal, async () => {
          const item = await readResource(auth, athlete, "wellness", { oldest, newest }, signal);
          // A short dashboard refresh must never replace a full history snapshot.
          await cache.save(signal, undefined, { ...item, key: "wellness:window" });
          return map({ ...item, value: item.value as NonNullable<typeof saved>["value"] });
        });
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof AccessDenied) throw error;
        if (error instanceof Unavailable) {
          if (error.reason === "forbidden") await cache.restrict(["wellness"], signal);
          return unavailable;
        }
        if (saved) return { ...map(saved), stale: true };
        throw error;
      }
    },
    async detail(id, date, requestSignal) {
      const athlete = owner();
      if (!athlete && !cache.persistent) throw new ReadFailure("offline");
      const signal = AbortSignal.any([requestSignal, stop]);
      return execute(signal, async () => {
        async function get<K extends "detail" | "streams">(kind: K, athlete?: string) {
          const saved = await cache.resource(kind, id);
          if (saved) return saved;
          if (!athlete) throw new Unavailable("missing");
          const item = await readResource(
            auth,
            athlete,
            kind,
            { oldest: date, newest: date },
            signal,
            id,
          );
          await cache.save(signal, undefined, item);
          return cache.resource(kind, id);
        }
        const result = await get("detail", athlete);
        if (!result) throw new ReadFailure("malformed");
        const data = result.value;
        const streams = await get("streams", athlete).catch((e) => {
          signal.throwIfAborted();
          if (!(e instanceof Unavailable || e instanceof ReadFailure)) throw e;
          return undefined;
        });
        return {
          checkedAt: result.checkedAt,
          elevation: data.total_elevation_gain,
          normalized: data.icu_ignore_power ? null : data.icu_weighted_avg_watts,
          ftp: data.icu_ftp,
          cadence: data.average_cadence,
          powerIgnored: !!data.icu_ignore_power,
          heartIgnored: !!data.icu_ignore_hr,
          zones: data.icu_ignore_power ? null : data.icu_zone_times,
          hrZones: data.icu_ignore_hr ? null : data.icu_hr_zone_times,
          samples: {
            time: streams?.value.find((s) => s.type === "time")?.data,
            power: data.icu_ignore_power
              ? undefined
              : streams?.value.find((s) => s.type === "watts")?.data,
            heart: data.icu_ignore_hr
              ? undefined
              : streams?.value.find((s) => s.type === "heartrate")?.data,
          },
          segments: (data.icu_intervals ?? []).map((s) => ({
            label: s.type ?? "Interval",
            seconds: s.moving_time,
            watts: data.icu_ignore_power ? null : s.average_watts,
            pulse: data.icu_ignore_hr ? null : s.average_heartrate,
          })),
          distance: data.distance,
          watts: data.icu_ignore_power ? null : data.icu_average_watts,
          heartRate: data.icu_ignore_hr ? null : data.average_heartrate,
          intervals: data.icu_intervals?.length,
          sensors:
            streams?.value
              .filter((s) => s.type !== "time" && s.data.some((n) => n !== null))
              .map((s) => s.type) ?? [],
        };
      });
    },
  };
}
