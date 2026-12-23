import { useCallback, useEffect, useState } from "react";
import type { Connection, Problem, Snapshot } from "../application/connection";
import { weekReport } from "../application/week";
import { calendarWeek } from "../domain/calendarWeek";
import { ActivityDetail, HistoryPanel } from "./HistoryPanel";
import { TrainingWeek } from "./TrainingWeek";

function problemText(error: Problem) {
  switch (error.kind) {
    case "offline":
      return "You’re offline. TrainLog will check again on reconnect.";
    case "rate":
      return "Request limit reached. Refresh will resume automatically.";
    case "partial":
      return "Incomplete response. Saved activities were kept.";
    case "malformed":
      return "The response could not be verified.";
    case "server":
      return "Training data is temporarily unavailable.";
    default:
      return "Couldn’t load activities. Check your connection.";
  }
}

export function ConnectedWeek({
  session,
  onExit,
}: {
  session: Connection;
  onExit: (expired: boolean, clearFailed: boolean) => void;
}) {
  const [{ offset, week, force }, setRange] = useState(() => ({
    offset: 0,
    week: calendarWeek(),
    force: false,
  }));
  const select = (value: number, refresh = false) =>
    setRange({ offset: value, week: calendarWeek(value), force: refresh });
  const [data, setData] = useState<(Snapshot & { start: string }) | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [background, setBackground] = useState("");
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(true);
  const [minutes, setMinutes] = useState(5);
  const [leaving, setLeaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [usage, setUsage] = useState("");
  const [detail, setDetail] = useState("");
  const active = data?.start === week.oldest ? data : null;

  const focused = active?.activities.find((a) => a.id === detail);
  useEffect(() => {
    if (!expanded || leaving || !active) return;
    let cancelled = false;
    session
      .usage()
      .then((info) => {
        if (!cancelled)
          setUsage(
            `${info.activities} ${info.activities === 1 ? "activity" : "activities"} · ${info.days} days checked · about ${Math.ceil(info.bytes / 1024)} KB`,
          );
      })
      .catch(() => {
        if (!cancelled) setUsage("Storage estimate unavailable.");
      });
    return () => {
      cancelled = true;
    };
  }, [expanded, leaving, active, session]);

  const exit = useCallback(
    async (expired: boolean) => {
      setLeaving(true);
      try {
        await session.disconnect();
        onExit(expired, false);
      } catch {
        onExit(expired, true);
      }
    },
    [session, onExit],
  );

  useEffect(() => {
    if (leaving) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined, warming: number | undefined, toast: number | undefined;
    let loading = false,
      next = 0;
    let displayed: Snapshot | undefined;
    const show = (snapshot: Snapshot) => {
      if (signal.aborted) return;
      if (
        displayed &&
        JSON.stringify(displayed.activities) !== JSON.stringify(snapshot.activities)
      ) {
        setChanged(true);
        window.clearTimeout(toast);
        toast = window.setTimeout(() => setChanged(false), 3000);
      }
      displayed = snapshot;
      setData({ ...snapshot, start: week.oldest });
    };
    session.subscribe(week, signal, show);
    async function refresh(manual: boolean) {
      if (loading || signal.aborted || Date.now() < next) return;
      const current = calendarWeek(offset);
      if (current.today !== week.today) {
        setRange({ offset, week: current, force: true });
        return;
      }
      loading = true;
      window.clearTimeout(timer);
      window.clearTimeout(warming);
      setBusy(true);
      setProblem(null);
      setBackground("");
      try {
        const result = await session.load(week, signal, show, manual);
        if (signal.aborted) return;
        show(result);
        next = 0;
        if (!offset && !result.skipped)
          warming = window.setTimeout(() => {
            session.warm(week, signal).catch((error) => {
              if (signal.aborted) return;
              const issue = session.classify(error);
              if (issue.kind === "denied") {
                controller.abort();
                void exit(true);
                return;
              }
              setBackground(`Recent history refresh paused. ${problemText(issue)}`);
            });
          }, 1500);
      } catch (error) {
        if (signal.aborted) return;
        const issue = session.classify(error);
        if (issue.kind === "denied") {
          controller.abort();
          void exit(true);
          return;
        }
        next = issue.retryAt;
        setProblem(issue);
      } finally {
        loading = false;
        if (!signal.aborted) {
          setBusy(false);
          const wait = next ? Math.max(1000, next - Date.now()) : minutes * 60000;
          timer = window.setTimeout(
            () => {
              if (!document.hidden) void refresh(false);
            },
            Math.min(wait, 2147483647),
          );
        }
      }
    }
    const visible = () => {
      if (!document.hidden) void refresh(false);
    };
    const online = () => {
      void refresh(true);
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", online);
    setChanged(false);
    void refresh(force);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(warming);
      window.clearTimeout(toast);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", online);
    };
  }, [week, offset, session, exit, leaving, minutes, force]);

  if (leaving)
    return (
      <main className="wrap">
        <p role="status">Disconnecting…</p>
      </main>
    );
  const stamp = active ? new Date(active.checkedAt).toLocaleString() : null;
  return (
    <main className="wrap">
      <div className="week-heading">
        <div>
          <p className="kicker">{week.label}</p>
          <h1>Training week</h1>
        </div>
        <button type="button" className="subtle" onClick={() => void exit(false)}>
          Disconnect
        </button>
      </div>
      <div className="controls">
        <button type="button" aria-label="Previous week" onClick={() => select(offset - 1)}>
          ←
        </button>
        <button type="button" onClick={() => select(0)} disabled={offset === 0}>
          This week
        </button>
        <button
          type="button"
          aria-label="Next week"
          onClick={() => select(offset + 1)}
          disabled={offset === 0}
        >
          →
        </button>
        <button
          type="button"
          title={stamp ? `Last successful refresh · ${stamp}` : undefined}
          onClick={() => select(offset, true)}
          disabled={busy || (problem?.kind === "rate" && problem.retryAt > Date.now())}
        >
          Refresh
        </button>
      </div>
      <div className="sync-state">
        <div>
          <button
            type="button"
            className="cache-toggle"
            aria-expanded={expanded}
            disabled={!active}
            onClick={() => setExpanded(!expanded)}
          >
            {active?.persistent ? "Device cache" : "This tab"} {expanded ? "⌃" : "⌄"}
          </button>
          {stamp && ` · Checked ${stamp}`}
        </div>
        <label>
          Auto-refresh{" "}
          <select value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
            {[1, 5, 10].map((n) => (
              <option key={n} value={n}>
                {n} min
              </option>
            ))}
          </select>
        </label>
      </div>
      {expanded && active && (
        <p className="cache-info">
          {usage || "Checking storage…"}
          <small>
            Estimated size of training data and coverage dates. Disconnect to clear this cache.
          </small>
        </p>
      )}
      {session.history && data && (
        <HistoryPanel session={session} history={session.history} exit={exit} select={select} />
      )}
      {active?.warning && <p role="status">{active.warning}</p>}
      {busy && !active && <p role="status">Loading activities…</p>}
      {changed && <p role="status">New activity data loaded.</p>}
      {background && <p role="status">{background}</p>}
      {problem && (
        <p role="alert">
          {problemText(problem)} {active && "Showing the last successful result."}{" "}
          {problem.retryAt > 0 && `Retry at ${new Date(problem.retryAt).toLocaleTimeString()}.`}
        </p>
      )}
      {active && (
        <>
          {active.skipped > 0 && (
            <p role="status">
              Incomplete data · {active.skipped} unavailable. Totals include usable activities only.
            </p>
          )}
          <TrainingWeek
            report={weekReport(active.activities)}
            open={session.history ? setDetail : undefined}
          />
          {session.history && focused && (
            <ActivityDetail
              key={focused.id + active.checkedAt}
              session={session}
              history={session.history}
              exit={exit}
              id={focused.id}
              date={week.days[focused.day] ?? week.oldest}
              name={focused.name}
              close={() => setDetail("")}
            />
          )}
        </>
      )}
    </main>
  );
}
