import { useCallback, useEffect, useState } from "react";
import type { Connection, Detail, History, Policy, Progress } from "../application/connection";
import { calendarWeek } from "../domain/calendarWeek";

const descriptions = {
  Minimal:
    "Keep the latest 90 days. Starting this sync clears older cached activities and sensor data.",
  Balanced: "All activity summaries and the last 90 days of power and heart rate streams.",
  Complete:
    "All summaries, details and available sensor streams. Large histories can take hours and use significant space.",
  Custom: "Choose the first year and whether to include details and streams.",
};
type Props = { session: Connection; history: History; exit: (expired: boolean) => Promise<void> };
export function HistoryPanel({
  session,
  history,
  exit,
  select,
}: { select: (offset: number) => void } & Props) {
  const [expanded, setExpanded] = useState(false);
  const [progress, setProgress] = useState<Progress>();
  const [policy, setPolicy] = useState<Policy>({
    profile: "Balanced",
    year: new Date().getFullYear(),
    streams: false,
  });
  const [message, setMessage] = useState("");
  const [size, setSize] = useState("");
  const [dirty, setDirty] = useState(false);
  const failure = useCallback(
    (error: unknown) => {
      if (session.classify(error).kind === "denied") void exit(true);
      else setMessage("Sync unavailable. Check storage and try again.");
    },
    [exit, session],
  );
  useEffect(() => {
    let stopped = false;
    async function check(recover = false) {
      const saved = await history.status();
      if (stopped) return;
      setProgress(saved);
      if (saved && !dirty) setPolicy(saved.policy);
      if (
        recover &&
        navigator.onLine &&
        (saved?.status === "running" ||
          (saved?.status === "complete" && saved.checkedOn !== calendarWeek().today) ||
          (saved?.status === "error" && saved.retryAt > 0 && saved.retryAt <= Date.now()))
      )
        await history.run();
    }
    const observe = () => void check().catch(failure);
    const recover = () => void check(true).catch(failure);
    const unsubscribe = history.subscribe(observe);
    recover();
    const timer = window.setInterval(recover, 5000);
    window.addEventListener("online", recover);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("online", recover);
      unsubscribe();
    };
  }, [history, dirty, failure]);
  const running = progress?.status === "running";
  useEffect(() => {
    if (!expanded || running) return;
    let cancelled = false;
    const measure = () =>
      session
        .usage()
        .then((stats) => {
          if (!cancelled)
            setSize(
              stats.activities +
                " activities · " +
                stats.days +
                " days checked · about " +
                Math.ceil(stats.bytes / 1024).toLocaleString() +
                " KB" +
                (stats.power != null ? ` · Power curves: ${stats.power}` : "") +
                (stats.pace != null ? ` · Pace curves: ${stats.pace}` : "") +
                (stats.notice ? ` · ${stats.notice}` : ""),
            );
        })
        .catch(() => {
          if (!cancelled) setSize("Storage estimate unavailable.");
        });
    void measure();
    const unsubscribe = history.subscribe(() => {
      void measure();
    });
    return () => {
      unsubscribe();
      cancelled = true;
    };
  }, [expanded, running, session, history]);
  const start = (chosen?: Policy) => {
    setMessage("");
    setDirty(false);
    void history.run(chosen).catch(failure);
  };
  const current = calendarWeek();
  return (
    <div className="history">
      <div className="sync-state">
        <button
          className="cache-toggle"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          History sync {expanded ? "⌃" : "⌄"}
        </button>
        {progress && (
          <span role="status">
            {progress.label} {progress.total > 0 && ` · ${progress.done} / ${progress.total}`}
            {progress.skipped > 0 && ` · ${progress.skipped} unavailable`}
          </span>
        )}
        {running && (
          <button type="button" onClick={() => history.pause()}>
            Pause
          </button>
        )}
      </div>
      {running && (
        <progress
          aria-label="History progress"
          max={progress.total || 1}
          value={progress.total ? progress.done : undefined}
        />
      )}
      {expanded && (
        <section>
          <div className="sync-state">
            <label>
              Cache profile{" "}
              <select
                disabled={running}
                value={policy.profile}
                onChange={(e) => {
                  setDirty(true);
                  setPolicy({ ...policy, profile: e.target.value as Policy["profile"] });
                }}
              >
                {Object.keys(descriptions).map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              Go to week{" "}
              <input
                type="date"
                min="1900-01-01"
                max={current.today}
                onChange={(e) => {
                  if (e.target.value && e.target.validity.valid)
                    select(
                      Math.floor(
                        (Date.parse(e.target.value) - Date.parse(current.oldest)) / 604800000,
                      ),
                    );
                }}
              />
            </label>
          </div>
          {policy.profile === "Custom" && (
            <div className="sync-state">
              <label>
                First year{" "}
                <input
                  type="number"
                  min={1900}
                  max={new Date().getFullYear()}
                  value={policy.year || ""}
                  disabled={running}
                  onChange={(e) => {
                    setDirty(true);
                    setPolicy({ ...policy, year: Number(e.target.value) });
                  }}
                />
              </label>
              <label>
                <input
                  disabled={running}
                  type="checkbox"
                  checked={policy.streams}
                  onChange={(e) => {
                    setDirty(true);
                    setPolicy({ ...policy, streams: e.target.checked });
                  }}
                />{" "}
                Include details and streams
              </label>
            </div>
          )}
          <p>{descriptions[policy.profile]}</p>
          <small>
            {history.excluded.length
              ? `Access not granted for ${history.excluded.join(", ")}. Sync skips these data.`
              : "Includes wellness, calendar, settings and effort curves."}{" "}
            Remote data stays unchanged.
          </small>
          <div className="controls">
            {progress && ["paused", "error"].includes(progress.status) && (
              <button type="button" onClick={() => start()}>
                Resume
              </button>
            )}
            <button
              type="button"
              disabled={
                running ||
                (policy.profile === "Custom" &&
                  (!Number.isInteger(policy.year) ||
                    policy.year < 1900 ||
                    policy.year > new Date().getFullYear()))
              }
              onClick={() => start(policy)}
            >
              {progress ? "Resync all" : "Sync all"}
            </button>
            <button
              type="button"
              disabled={running}
              onClick={() =>
                void history
                  .trim()
                  .then(() => setMessage("Cleared cached details, streams and curves."))
                  .catch(failure)
              }
            >
              Free space
            </button>
          </div>
          <small>{running ? "Sync in progress…" : size}</small>
          {progress?.status === "error" && progress.retryAt > 0 && (
            <small>Retry after {new Date(progress.retryAt).toLocaleTimeString()}</small>
          )}
          {!!progress?.unavailable.length && (
            <small>Unavailable · {progress.unavailable.join(", ")}</small>
          )}
          {message && <p role="status">{message}</p>}
        </section>
      )}
    </div>
  );
}
export function ActivityDetail({
  session,
  history,
  exit,
  id,
  date,
  name,
  close,
}: Props & { id: string; date: string; name: string; close: () => void }) {
  const [result, setResult] = useState<Detail>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    history
      .detail(id, date, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (session.classify(e).kind === "denied") void exit(true);
        else setError(true);
      });
    return () => controller.abort();
  }, [id, date, history, session, exit]);
  return (
    <section className="detail">
      <div className="week-heading">
        <h2>{name}</h2>
        <button type="button" onClick={close}>
          Close details
        </button>
      </div>
      {result ? (
        <>
          <p>
            {date} ·{" "}
            {result.distance != null
              ? `${(result.distance / 1000).toFixed(1)} km`
              : "Distance unavailable"}{" "}
            · {result.watts ?? "—"} W · {result.heartRate ?? "—"} bpm
          </p>
          <small>
            {result.intervals ?? "—"} intervals ·{" "}
            {result.sensors.map((s) => (s === "watts" ? "Power" : "Heart rate")).join(" + ") ||
              "No sensor streams available"}{" "}
            · Checked {new Date(result.checkedAt).toLocaleString()}
          </small>
        </>
      ) : (
        <p>{error ? "Activity details unavailable." : "Loading activity details…"}</p>
      )}
    </section>
  );
}
