import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Connection, Problem, Snapshot } from "../application/connection";
import { appearances, themes, type View } from "../application/week";
import { calendarWeek, offsetFor, period } from "../domain/calendarWeek";
import { trainingReport } from "../domain/training";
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
  page,
  view,
  update,
}: {
  session: Connection;
  page: "Overview" | "Activities" | "Settings";
  view: View;
  update: (patch: View) => void;
  onExit: (expired: boolean, clearFailed: boolean) => void;
}) {
  const { period: mode = "weekly", first = 1, sport = "All", date } = view;
  const unit = mode === "monthly" ? "month" : mode === "biweekly" ? "fortnight" : "week";
  const [clock, setClock] = useState(() => new Date());
  const offset = date ? offsetFor(mode, first, date, clock) : 0;
  const week = useMemo(() => period(mode, first, offset, clock), [mode, first, offset, clock]);
  const [refreshId, refreshNow] = useState(0);
  const lastRefresh = useRef(0);
  const select = (value: number) =>
    update({ date: value === 0 ? undefined : period(mode, first, value, clock).oldest });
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
  const rangeKey = `${week.oldest}/${week.newest}`;
  const active = data?.start === rangeKey ? data : null;
  const report = active ? trainingReport(active.activities, sport, week.days.length) : null;
  const { theme = "Alpine", appearance = "System" } = view;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.appearance = appearance;
    return () => {
      delete root.dataset.theme;
      delete root.dataset.appearance;
    };
  }, [theme, appearance]);

  const focused = report?.activities.find((a) => a.id === detail);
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
      setData({ ...snapshot, start: rangeKey });
    };
    session.subscribe(week, signal, show);
    async function refresh(manual: boolean) {
      if (loading || signal.aborted || Date.now() < next) return;
      const current = calendarWeek();
      if (current.today !== week.today) {
        setClock(new Date());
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
    void refresh(refreshId !== lastRefresh.current);
    lastRefresh.current = refreshId;
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(warming);
      window.clearTimeout(toast);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", online);
    };
  }, [week, rangeKey, offset, session, exit, leaving, minutes, refreshId]);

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
          <h1>{page === "Overview" ? `Training ${unit}` : page}</h1>
        </div>
        <button type="button" className="subtle" onClick={() => void exit(false)}>
          Disconnect
        </button>
      </div>
      {page === "Settings" && (
        <section className="preferences">
          <h2>Display and calendar</h2>
          <p>
            This link keeps your display and calendar choices. They don’t sync to other devices yet.
          </p>
          <div className="settings-grid">
            <label>
              Theme
              <select
                value={theme}
                onChange={(e) => update({ theme: e.target.value as View["theme"] })}
              >
                {themes.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Appearance
              <select
                value={appearance}
                onChange={(e) => update({ appearance: e.target.value as View["appearance"] })}
              >
                {appearances.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              First day of week
              <select value={first} onChange={(e) => update({ first: Number(e.target.value) })}>
                {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(
                  (day, i) => (
                    <option value={i} key={day}>
                      {day}
                    </option>
                  ),
                )}
              </select>
            </label>
          </div>
        </section>
      )}
      <div className="controls">
        <button
          type="button"
          aria-label={`Previous ${unit}`}
          disabled={week.oldest <= "1900-01-01"}
          onClick={() => select(offset - 1)}
        >
          ←
        </button>
        <button type="button" onClick={() => select(0)} disabled={offset === 0}>
          This {unit}
        </button>
        <button
          type="button"
          aria-label={`Next ${unit}`}
          onClick={() => select(offset + 1)}
          disabled={offset === 0}
        >
          →
        </button>
        <select
          aria-label="Reporting period"
          value={mode}
          onChange={(e) => update({ period: e.target.value as View["period"] })}
        >
          <option value="weekly">Weekly</option>
          <option value="biweekly">Biweekly</option>
          <option value="monthly">Monthly</option>
        </select>
        <button
          type="button"
          title={stamp ? `Last successful refresh · ${stamp}` : undefined}
          onClick={() => refreshNow((id) => id + 1)}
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
      {data && (
        <HistoryPanel
          session={session}
          history={session.history}
          exit={exit}
          unit={unit}
          select={(date) => update({ date })}
        />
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
      {active && report && page !== "Settings" && (
        <>
          {active.skipped > 0 && (
            <p role="status">
              Incomplete data · {active.skipped} unavailable. Totals include usable activities only.
            </p>
          )}
          {report.longDurations > 0 && (
            <p role="status">
              {report.longDurations}{" "}
              {report.longDurations === 1 ? "activity exceeds" : "activities exceed"} 24 hours.
              Check the original durations. Totals include them as recorded.
            </p>
          )}
          <TrainingWeek
            key={rangeKey}
            report={report}
            dates={week.days}
            open={setDetail}
            listOnly={page === "Activities"}
          />
          {page === "Overview" && (
            <section className="coverage">
              <h2>Training coverage</h2>
              <p>
                All-sport load <strong>{report.overallLoad ?? "—"}</strong> ·{" "}
                {report.overallMeasured} of {active.activities.length} activities with load
              </p>
              {(
                [
                  ["Cycling power", report.power],
                  ["Heart rate", report.heartRate],
                ] as const
              ).map(([label, series]) =>
                series.coverage === null ? null : (
                  <div key={label}>
                    <span>{label}</span>
                    <meter min={0} max={100} value={series.coverage} aria-label={label} />
                    <b>{series.coverage.toFixed(1)}%</b>
                    <small>
                      {series.easyPercent === null
                        ? "No zone data"
                        : `${series.easyPercent.toFixed(1)}% of measured time in Z1–Z2`}
                    </small>
                  </div>
                ),
              )}
              <small>
                Coverage compares recorded zone time with moving time. Power excludes overlapping
                sweet spot time.
              </small>
            </section>
          )}
          {focused && (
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
