import type { Connection, History, Snapshot } from "../application/connection";
import type { CalendarWeek } from "../domain/calendarWeek";
import {
  AccessDenied,
  type ActivityAuth,
  fetchRange,
  identity,
  type Range,
  ReadFailure,
  toWeek,
} from "./activities";
import { ActivityCache, type Batch } from "./activityCache";
import { calendarWriter } from "./calendarWriter";
import { createHistory } from "./history";
import { excludedResources } from "./resources";

const MINUTE = 60000;
type State = {
  cache: ActivityCache;
  calendar?: Connection["calendar"];
  history?: History;
  owner?: string;
  stop: AbortController;
  warning?: string;
  retry: number;
  failures: number;
};

function fresh(): State {
  return { cache: new ActivityCache(), stop: new AbortController(), retry: 0, failures: 0 };
}

function report(state: State, data: Batch, week: CalendarWeek, skipped = 0): Snapshot {
  return {
    activities: toWeek(data.rows, week),
    skipped,
    checkedAt: data.checkedAt,
    persistent: state.cache.persistent,
    warning:
      state.warning ||
      state.cache.warning ||
      (data.partial
        ? "Some activities were restricted. Showing saved records until verified."
        : undefined),
  };
}

async function synchronized<T>(state: State, signal: AbortSignal, task: () => Promise<T>) {
  signal.throwIfAborted();
  if (!state.cache.persistent || !navigator.locks) return task();
  return navigator.locks.request(`trainlog:activities:${state.owner}`, { signal }, task);
}

export function connection(auth: ActivityAuth): Connection {
  let current = fresh();
  function retire() {
    const state = current;
    state.stop.abort();
    current = fresh();
    return state;
  }
  async function attempt<T>(state: State, signal: AbortSignal, fn: () => Promise<T>) {
    signal.throwIfAborted();
    if (state.cache.persistent) state.retry = Math.max(state.retry, await state.cache.cooldown());
    if (state.retry > Date.now()) throw new ReadFailure("rate", state.retry);
    try {
      const data = await fn();
      signal.throwIfAborted();
      state.failures = 0;
      return data;
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof ReadFailure && error.kind === "rate") {
        state.retry = error.retryAt;
        await state.cache.cooldown(state.retry);
      }
      if (error instanceof ReadFailure && error.kind === "server") {
        state.failures++;
        const backoff = Date.now() + Math.min(300000, 5000 * 2 ** Math.min(6, state.failures - 1));
        throw new ReadFailure("server", backoff);
      }
      throw error;
    }
  }
  return {
    get calendar() {
      const state = current;
      state.calendar ??= calendarWriter(
        auth,
        () => state.owner,
        state.stop.signal,
        (signal, fn) => synchronized(state, signal, () => attempt(state, signal, fn)),
      );
      return state.calendar;
    },
    get history() {
      const state = current;
      state.history ??= createHistory(
        auth,
        state.cache,
        () => state.owner,
        state.stop.signal,
        (signal, fn) => synchronized(state, signal, () => attempt(state, signal, fn)),
      );
      return state.history;
    },
    usage: () => current.cache.usage(),
    subscribe(week, signal, notify) {
      const state = current;
      state.cache.onCommit = async () => {
        if (!state.owner || signal.aborted) return;
        const saved = await state.cache.read(week);
        if (saved && !signal.aborted && current === state) notify(report(state, saved, week));
      };
      signal.addEventListener(
        "abort",
        () => {
          state.cache.onCommit = undefined;
        },
        { once: true },
      );
    },
    async load(week, requestSignal, cached, force) {
      const state = current;
      const signal = AbortSignal.any([state.stop.signal, requestSignal]);
      const cache = state.cache;
      if (auth.savedOwner) cache.open(auth.savedOwner);
      if (!state.owner) {
        try {
          const id = await attempt(state, signal, () => identity(auth, signal));
          signal.throwIfAborted();
          if (auth.savedOwner && id !== auth.savedOwner) throw new AccessDenied();
          state.owner = id;
        } catch (error) {
          if (
            auth.savedOwner &&
            error instanceof ReadFailure &&
            ["offline", "network", "server", "rate"].includes(error.kind)
          ) {
            const saved = await cache.read(week);
            signal.throwIfAborted();
            if (saved) cached(report(state, saved, week));
          }
          throw error;
        }
      }
      const owner = state.owner;
      const previous = await cache.read(week);
      signal.throwIfAborted();
      if (previous) cached(report(state, previous, week));
      return synchronized(state, signal, async () => {
        const saved = cache.persistent ? await cache.read(week) : previous;
        signal.throwIfAborted();
        if (
          saved &&
          !saved.partial &&
          (!force || saved.checkedAt !== previous?.checkedAt) &&
          Date.now() - saved.checkedAt < MINUTE
        )
          return report(state, saved, week);
        const result = await attempt(state, signal, () => fetchRange(auth, week, signal));
        signal.throwIfAborted();
        const batch = { rows: result.rows, checkedAt: Date.now() };
        // OAuth only reopens a device cache after a fresh authorized activity response.
        if (auth.cacheHistory && !cache.persistent && result.skipped === result.hidden) {
          cache.open(`oauth:${owner}`);
          await cache.restrict(excludedResources(auth), signal);
          signal.throwIfAborted();
        }
        // A placeholder, truncated row or conflicting duplicate cannot prove absence.
        if (result.skipped) {
          if (saved && !saved.partial) throw new ReadFailure("partial");
          return report(state, batch, week, result.skipped);
        }
        state.warning ??= auth.remember?.(owner);
        if (auth.savedOwner) cache.open(auth.savedOwner);
        await cache.replace(week, batch, signal);
        return report(state, batch, week);
      });
    },
    async warm(week, requestSignal) {
      const state = current;
      if (!state.owner) return;
      const signal = AbortSignal.any([state.stop.signal, requestSignal]);
      // Fill the last 90 calendar days without requesting the visible week twice.
      const before = (day: string, count: number) =>
        new Date(Date.parse(day) - count * 86400000).toISOString().slice(0, 10);
      const range: Range = { oldest: before(week.today, 89), newest: before(week.oldest, 1) };
      if (range.oldest > range.newest) return;
      await synchronized(state, signal, async () => {
        const saved = await state.cache.read(range);
        if (saved && !saved.partial && Date.now() - saved.checkedAt < 60 * MINUTE) return;
        const result = await attempt(state, signal, () => fetchRange(auth, range, signal));
        if (result.skipped) throw new ReadFailure("partial");
        await state.cache.replace(range, { rows: result.rows, checkedAt: Date.now() }, signal);
        state.cache.onCommit?.();
      });
    },
    classify(error) {
      if (error instanceof AccessDenied) return { kind: "denied", retryAt: 0 };
      if (error instanceof ReadFailure) return { kind: error.kind, retryAt: error.retryAt };
      return { kind: "network", retryAt: 0 };
    },
    async disconnect() {
      const state = retire();
      if (auth.savedOwner) state.cache.open(auth.savedOwner);
      if (auth.cacheHistory && auth.athleteId) state.cache.open(`oauth:${auth.athleteId}`);
      try {
        await auth.logout();
      } finally {
        await state.cache.clear();
      }
    },
    release() {
      retire().cache.close();
    },
  };
}
