import { type CalendarIO, type CalendarPort, publish, readShared } from "../application/shared";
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
    return {
      owner: athlete,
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
          const response = await fetch(
            "https://intervals.icu/api/v1/athlete/0/events?upsertOnUid=false",
            {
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
            },
          );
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
        return await publish(transport(signal), changes, signal);
      } finally {
        saving = false;
      }
    },
  };
}
