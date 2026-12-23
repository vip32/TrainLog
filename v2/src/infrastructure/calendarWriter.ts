import { type CalendarIO, type CalendarPort, publish, readShared } from "../application/shared";
import { owned, unchanged } from "../domain/planChanges";
import {
  AccessDenied,
  type ActivityAuth,
  ReadFailure,
  request,
  retryAt,
  Unavailable,
} from "./activities";
import { event, parseResource } from "./resources";
export function calendarWriter(
  auth: ActivityAuth,
  owner: () => string | undefined,
  stop: AbortSignal,
  run: <T>(signal: AbortSignal, action: () => Promise<T>) => Promise<T>,
): CalendarPort {
  function transport(userSignal: AbortSignal): CalendarIO {
    const athlete = owner();
    if (!athlete || (auth.reads && !auth.reads.has("CALENDAR"))) throw new Unavailable("forbidden");
    const signal = AbortSignal.any([userSignal, stop]);
    function guard() {
      signal.throwIfAborted();
      if (athlete !== owner()) throw new AccessDenied();
    }
    const root = "https://intervals.icu/api/v1/athlete/0/events";
    async function single(
      id: string,
      method: "GET" | "PUT" | "DELETE",
      body?: unknown,
      tag?: string | null,
    ) {
      guard();
      if (!/^[1-9]\d{0,9}$/.test(id) || !auth.calendarWrite) throw new Unavailable("forbidden");
      const url = new URL(root + "/" + id);
      if (method === "GET")
        url.searchParams.set(
          "fields",
          [...Object.keys(event.shape), "attachments", "filename", "external_id"].join(","),
        );
      if (method === "DELETE") url.searchParams.set("others", "false");
      const response = await fetch(url, {
        method,
        headers: {
          Authorization: auth.authorization(),
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(tag?.startsWith('"') ? { "If-Match": tag } : {}),
        },
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        body: body ? JSON.stringify(body) : undefined,
      });
      guard();
      if (response.status === 429)
        throw new ReadFailure("rate", retryAt(response.headers.get("Retry-After")));
      return response;
    }
    async function inspect(id: string) {
      const response = await single(id, "GET");
      if (response.status === 404) return null;
      if (response.status !== 200) throw new ReadFailure("server");
      const raw = await response.json();
      const entry = event.parse(raw);
      const locked = !!(raw.attachments?.length || raw.filename || raw.external_id);
      if (entry.id !== id) throw new ReadFailure("partial");
      guard();
      return { entry: { ...entry, locked }, tag: response.headers.get("ETag") };
    }
    return {
      owner: athlete,
      lookup: (id) => run(signal, async () => (await inspect(id))?.entry ?? null),
      amend: (before, patch) =>
        run(signal, async () => {
          const fresh = await inspect(before.id);
          if (!fresh || !owned(fresh.entry, athlete) || !unchanged(before, fresh.entry))
            return "stale" as const;
          const response = await single(before.id, patch ? "PUT" : "DELETE", patch, fresh.tag);
          if ([404, 409, 412].includes(response.status)) return "stale" as const;
          if (!response.ok) throw new ReadFailure("server");
          return "sent" as const;
        }),
      list: async (oldest, newest, category) =>
        run(signal, async () => {
          guard();
          const raw = await request(
            auth,
            "/events",
            {
              oldest,
              newest,
              fields: Object.keys(event.shape)
                .filter(
                  (key) =>
                    category !== "NOTE" ||
                    ![
                      "type",
                      "moving_time",
                      "icu_training_load",
                      "time_target",
                      "distance_target",
                      "load_target",
                      "distance",
                      "training_availability",
                      "max_training_time",
                      "can_train_sports",
                    ].includes(key),
                )
                .join(","),
              ...(category ? { category } : {}),
            },
            signal,
          );
          guard();
          const rows = parseResource("events", raw, { oldest, newest });
          if (category && rows.some((r) => r.category !== category))
            throw new ReadFailure("partial");
          return rows;
        }),
      create: async ({ id: _id, ...body }) =>
        run(signal, async () => {
          guard();
          if (!auth.calendarWrite) throw new Unavailable("forbidden");
          const response = await fetch(root + "?upsertOnUid=false", {
            method: "POST",
            headers: {
              Authorization: auth.authorization(),
              Accept: "application/json",
              "Content-Type": "application/json",
            },
            signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
            cache: "no-store",
            credentials: "omit",
            referrerPolicy: "no-referrer",
            redirect: "error",
            body: JSON.stringify(body),
          });
          if (response.status === 429)
            throw new ReadFailure("rate", retryAt(response.headers.get("Retry-After")));
          if (!response.ok) throw new Unavailable("forbidden");
          const saved = await response.json();
          guard();
          return saved?.id != null ? String(saved.id) : undefined;
        }),
    };
  }
  let saving = false;
  return {
    requestAccess: auth.requestCalendar?.bind(auth),
    get writable() {
      return !!auth.calendarWrite && !!owner() && !stop.aborted;
    },
    async shared(signal) {
      return readShared(transport(signal));
    },
    async approve(changes, signal) {
      if (!this.writable || saving || changes.length > 53 || !changes.length)
        throw Error("Calendar unavailable");
      saving = true;
      try {
        const io = transport(signal);
        const save = () => publish(io, changes, signal);
        return await (navigator.locks
          ? navigator.locks.request("trainlog-calendar-write", { signal }, save)
          : save());
      } finally {
        saving = false;
      }
    },
  };
}
