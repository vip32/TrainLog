import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Connection, Problem, Snapshot } from "../application/connection";
import { appearances, dayRanges, periodLabels, themes, type View } from "../application/week";
import {
  calendarWeek,
  offsetFor,
  period,
  periodCaption,
  rollingRange,
} from "../domain/calendarWeek";
import { possibleDuplicates } from "../domain/evidence";
import { trainingReport } from "../domain/training";
import type { Activity } from "../domain/week";
import { Icon, Info, Modal } from "../ui/elements";
import { ZoneStrip } from "./ActivityAnalysis";
import { AnalysisPage } from "./AnalysisPage";
import { SharedSettings, useShared } from "./CalendarReview";
import { DisplayTools } from "./DisplayTools";
import { Fitness } from "./Fitness";
import { ActivityDetail, HistoryPanel } from "./HistoryPanel";
import { Insights } from "./Insights";
import { Overview } from "./Overview";
import { Planning } from "./Planning";
import { Profile } from "./Profile";
import { Season, SeasonSelect, useSeasonMenu } from "./Season";
import { Header, TrainingWeek } from "./TrainingWeek";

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

function DayRange({
  label,
  value,
  choose,
}: {
  label: string;
  value: number;
  choose: (days: number) => void;
}) {
  return (
    <fieldset className="switch" aria-label={label}>
      {dayRanges.map((n) => (
        <button key={n} type="button" aria-pressed={value === n} onClick={() => choose(n)}>
          {n} days
        </button>
      ))}
    </fieldset>
  );
}

export function ConnectedWeek({
  session,
  onExit,
  page,
  navigation,
  accountMenu,
  insights,
  view,
  update,
}: {
  session: Connection;
  page:
    | "Overview"
    | "Activities"
    | "Settings"
    | "Fitness"
    | "Season"
    | "Insights"
    | "Planning"
    | "Profile";
  navigation: ReactNode;
  accountMenu: ReactNode;
  insights: (section: View["section"]) => void;
  view: View;
  update: (patch: View) => void;
  onExit: (expired: boolean, clearFailed: boolean) => void;
}) {
  const { period: mode = "weekly", first = 1, sport = "All", date } = view;
  const unit = mode === "monthly" ? "month" : mode === "fortnight" ? "fortnight" : "week";
  const [clock, setClock] = useState(() => new Date());
  const accountPage = page === "Settings" || page === "Profile";
  const planning = page === "Planning";
  const selectedDate = planning ? (view.planDate ?? date) : date;
  const offset = selectedDate ? offsetFor(mode, first, selectedDate, clock) : 0;
  const feet = view.height ? view.height === "ft" : view.units === "mi";
  const fitness = page === "Fitness",
    span = view.span ?? 42,
    through = view.through;
  const week = useMemo(() => {
    const p = period(mode, first, offset, clock);
    return fitness ? rollingRange(p.today, through ?? p.today, span) : p;
  }, [mode, first, offset, clock, fitness, span, through]);
  const [refreshId, refreshNow] = useState(0);
  const lastRefresh = useRef(0);
  const select = (value: number) =>
    update(
      planning
        ? { planDate: value === 0 ? week.today : period(mode, first, value, clock).oldest }
        : { date: value === 0 ? undefined : period(mode, first, value, clock).oldest },
    );
  const [data, setData] = useState<(Snapshot & { start: string }) | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [background, setBackground] = useState("");
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(true);
  const minutes = view.refresh ?? 5;
  const [leaving, setLeaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [usage, setUsage] = useState("");
  const [warmed, setWarmed] = useState("");
  const [showStamp, toggleStamp] = useState(false);
  const position = useRef<number | null>(null);
  useEffect(() => {
    if (!view.analysis && position.current != null) {
      window.scrollTo(0, position.current);
      position.current = null;
    }
  }, [view.analysis]);
  const [detail, setDetail] = useState<string | Activity>("");
  const rangeKey = `${week.oldest}/${week.newest}`;
  const active = data?.start === rangeKey ? data : null;
  const duplicates = possibleDuplicates(active?.activities ?? []);
  useEffect(() => {
    if (page !== "Overview" || !offset) return;
    const timeout = window.setTimeout(() => setWarmed(rangeKey), 800);
    return () => window.clearTimeout(timeout);
  }, [offset, rangeKey, page]);
  const report = active
    ? trainingReport(active.activities, fitness ? "All" : sport, week.days.length)
    : null;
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

  const focused =
    typeof detail === "object"
      ? (active?.activities.find((a) => a.id === detail.id) ?? detail)
      : report?.activities.find((a) => a.id === detail);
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
        if (!fitness && !offset && !result.skipped)
          warming = window.setTimeout(() => {
            session
              .warm(week, signal)
              .finally(() => {
                if (!signal.aborted) setWarmed(rangeKey);
              })
              .catch((error) => {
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
          if (minutes)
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
      if (minutes && !document.hidden) void refresh(false);
    };
    const online = () => {
      if (minutes) void refresh(true);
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
  }, [week, rangeKey, fitness, offset, session, exit, leaving, minutes, refreshId]);

  const pageProps = {
    session,
    week,
    view,
    update,
    exit,
    checked: active?.checkedAt ?? 0,
    refresh: refreshId,
    activities: active?.activities ?? [],
    open: setDetail,
    partial: !!active?.skipped || !!active?.warning || !!problem,
  };
  const sharing = useShared(pageProps, () => refreshNow((id) => id + 1));
  const menu = useSeasonMenu(pageProps, (fitness ? through : selectedDate) ?? week.today);
  if (leaving)
    return (
      <main className="wrap">
        <p role="status">Disconnecting…</p>
      </main>
    );
  const refreshChoice = (
    <label>
      Auto-refresh{" "}
      <select value={minutes} onChange={(event) => update({ refresh: Number(event.target.value) })}>
        <option value={0}>Off</option>
        {[1, 5, 10].map((n) => (
          <option key={n} value={n}>
            {n} min
          </option>
        ))}
      </select>
    </label>
  );
  const stamp = active ? new Date(active.checkedAt).toLocaleString() : null;
  const heading =
    page === "Overview"
      ? mode === "monthly"
        ? new Date(week.oldest).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })
        : week.oldest.slice(0, 4) !== week.newest.slice(0, 4)
          ? week.label
          : week.label.replace(/ (\d{4})$/, "")
      : page;
  const dark =
    appearance === "Dark" ||
    (appearance === "System" && matchMedia("(prefers-color-scheme: dark)").matches);
  return (
    <>
      <Header label="">
        {navigation}
        <div className="account">
          {fitness ? (
            <span className="scope">All sports</span>
          ) : (
            <select
              aria-label="Sport"
              value={sport}
              onChange={(e) =>
                update({
                  sport: e.target.value === "All" ? undefined : (e.target.value as View["sport"]),
                })
              }
            >
              <option value="All">All sports</option>
              {view.enabled !== "Running" && <option>Cycling</option>}
              {view.enabled !== "Cycling" && <option>Running</option>}
            </select>
          )}
          <SeasonSelect
            menu={menu}
            choose={({ key, newest }) => {
              const anchor = newest === week.today ? undefined : newest;
              update({
                season: key,
                peer: undefined,
                date: anchor,
                planDate: undefined,
                through: anchor,
              });
            }}
          />
          <button
            className="plain"
            type="button"
            aria-label={dark ? "Light mode" : "Dark mode"}
            onClick={() => update({ appearance: dark ? "Light" : "Dark" })}
          >
            <Icon name={dark ? "sun" : "moon"} />
          </button>
          <div className="refresh-status">
            <button
              type="button"
              onFocus={() => toggleStamp(true)}
              onBlur={() => toggleStamp(false)}
              aria-describedby={showStamp ? "last-check" : undefined}
              aria-label="Refresh"
              className="plain refresh"
              title={stamp ? `Last successful refresh · ${stamp}` : "Refresh"}
              onClick={() => {
                toggleStamp(true);
                refreshNow((id) => id + 1);
              }}
              disabled={busy || (problem?.kind === "rate" && problem.retryAt > Date.now())}
            >
              <Icon name="refresh" />
            </button>
            {showStamp && (
              <span role="tooltip" id="last-check">
                Last successful refresh · {stamp ?? "Pending"}
              </span>
            )}
          </div>
          {accountMenu}
        </div>
      </Header>
      <main className="wrap dashboard">
        {view.analysis && <AnalysisPage key={view.analysis} {...pageProps} />}
        <div hidden={!!view.analysis} className="page-body">
          <section className={`hero${!fitness && sport === "Running" ? " runner" : ""}`}>
            <p className="kicker">
              {fitness
                ? "All sports · Daily wellness"
                : page === "Overview"
                  ? periodCaption(mode, week.oldest, first)
                  : accountPage || page === "Season"
                    ? "TrainLog"
                    : week.label}
            </p>
            <h1 aria-label={page === "Overview" ? `Training ${unit}` : page}>{heading}</h1>
            {page === "Season" || accountPage ? null : fitness ? (
              <div className="hero-controls">
                <label className="through">
                  Through{" "}
                  <input
                    type="date"
                    min="1901-01-01"
                    max={week.today}
                    value={week.newest}
                    onChange={(e) => {
                      if (e.target.value && e.target.validity.valid)
                        update({ through: e.target.value });
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={week.newest === week.today}
                  onClick={() => update({ through: undefined })}
                >
                  Today
                </button>
              </div>
            ) : (
              <div className="hero-controls">
                <div className="arrows">
                  <button
                    type="button"
                    aria-label={`Previous ${unit}`}
                    disabled={week.oldest <= "1900-01-01"}
                    onClick={() => select(offset - 1)}
                  >
                    <Icon name="prev" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Next ${unit}`}
                    disabled={planning ? week.newest >= "2099-12-31" : !offset}
                    onClick={() => select(offset + 1)}
                  >
                    <Icon name="next" />
                  </button>
                </div>
                <button
                  type="button"
                  aria-label={`This ${unit}`}
                  title={`This ${unit}`}
                  onClick={() => select(0)}
                  disabled={offset === 0}
                >
                  <Icon name="current" />
                </button>
                <button
                  type="button"
                  title="Jump to date"
                  aria-label="Jump to date"
                  aria-haspopup="dialog"
                  onClick={() => setJumpOpen(true)}
                >
                  <Icon name="calendar" />
                </button>
              </div>
            )}
          </section>
          {jumpOpen && (
            <Modal title="Jump to date" close={() => setJumpOpen(false)}>
              <form
                className="jump-date"
                onSubmit={(event) => {
                  event.preventDefault();
                  const day = String(new FormData(event.currentTarget).get("date"));
                  update(
                    planning ? { planDate: day } : { date: day === week.today ? undefined : day },
                  );
                  setJumpOpen(false);
                }}
              >
                <input
                  data-initial-focus
                  type="date"
                  aria-label="Date"
                  name="date"
                  min="1900-01-01"
                  max={planning ? "2099-12-31" : week.today}
                  defaultValue={selectedDate ?? week.today}
                  required
                />
                <button className="primary" type="submit">
                  Go
                </button>
              </form>
            </Modal>
          )}
          {fitness && (
            <div className="between fitness-range">
              <b>{week.label}</b>
              <DayRange label="Fitness range" value={span} choose={(span) => update({ span })} />
            </div>
          )}
          {page === "Profile" && <Profile {...pageProps} />}
          {page === "Settings" && (
            <section className="preferences">
              <h2>Display and calendar</h2>
              <p>
                Changes apply to this link. Review and save your defaults under Shared settings.
              </p>
              <div className="settings-grid">
                {refreshChoice}
                <label>
                  Training period
                  <select
                    value={mode}
                    onChange={(e) =>
                      update({ period: e.target.value as View["period"], trend: undefined })
                    }
                  >
                    {Object.entries(periodLabels).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Enabled sports
                  <select
                    value={view.enabled ?? "Both"}
                    onChange={(e) => {
                      const enabled =
                        e.target.value === "Both" ? undefined : (e.target.value as View["enabled"]);
                      update({ enabled, sport: enabled ?? view.sport });
                    }}
                  >
                    <option value="Both">Cycling and Running</option>
                    <option>Cycling</option>
                    <option>Running</option>
                  </select>
                </label>
                <label>
                  Elevation
                  <select
                    value={feet ? "ft" : "m"}
                    onChange={(e) => update({ height: e.target.value as View["height"] })}
                  >
                    <option value="m">Metres</option>
                    <option value="ft">Feet</option>
                  </select>
                </label>
                <label>
                  Temperature
                  <select
                    value={view.fahrenheit ? "F" : "C"}
                    onChange={(e) => update({ fahrenheit: e.target.value === "F" || undefined })}
                  >
                    <option value="C">Celsius · °C</option>
                    <option value="F">Fahrenheit · °F</option>
                  </select>
                </label>
                <label>
                  Distance units
                  <select
                    value={view.units ?? "km"}
                    onChange={(e) => update({ units: e.target.value as View["units"] })}
                  >
                    <option value="km">Kilometres</option>
                    <option value="mi">Miles</option>
                  </select>
                </label>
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
                    {[
                      "Sunday",
                      "Monday",
                      "Tuesday",
                      "Wednesday",
                      "Thursday",
                      "Friday",
                      "Saturday",
                    ].map((day, i) => (
                      <option value={i} key={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="comparison-period">
                  <div className="label">
                    Comparison period{" "}
                    <Info title="Comparison period">
                      Choose how far back to look for comparable aerobic efforts and prior best
                      efforts. The default is 42 days. This doesn’t change your fitness model.
                    </Info>
                  </div>
                  <DayRange
                    label="Comparison period"
                    value={view.lookback ?? 42}
                    choose={(lookback) => update({ lookback })}
                  />
                </div>
              </div>
            </section>
          )}
          {page === "Settings" && (
            <DisplayTools
              props={pageProps}
              failed={problem?.kind}
              persistent={active?.persistent}
            />
          )}
          {page === "Settings" && <SharedSettings props={pageProps} sharing={sharing} />}
          {page !== "Settings" &&
            sharing.data &&
            Object.keys(sharing.data.settings.conflicts).length > 0 && (
              <p role="status">
                Two devices changed the same setting. Review Shared settings in your account.
              </p>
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
          {active && report && !accountPage && (
            <>
              {active.skipped > 0 && (
                <p role="status">
                  Incomplete data · {active.skipped} unavailable. Totals include usable activities
                  only.
                </p>
              )}
              {report.longDurations > 0 && (
                <p role="status">
                  {report.longDurations}{" "}
                  {report.longDurations === 1 ? "activity exceeds" : "activities exceed"} 24 hours.
                  Check the original durations. Totals include them as recorded.
                </p>
              )}
              {duplicates.length > 0 && (
                <details className="duplicates">
                  <summary>Possible duplicate recordings · totals include both</summary>
                  {duplicates.map(([a, b]) => (
                    <p key={a.id + "-" + b.id}>
                      {a.name} · {b.name} · {a.start?.slice(0, 10)}. Check the original recordings
                      before using these totals.
                    </p>
                  ))}
                </details>
              )}
              {page === "Season" ? (
                <Season {...pageProps} menu={menu} />
              ) : page === "Insights" ? (
                <Insights {...pageProps} native={menu.native} />
              ) : planning ? (
                <Planning
                  inspect={() => insights("Recovery")}
                  {...pageProps}
                  sharing={sharing}
                  seasons={menu.markers.value
                    ?.map((e) => ({
                      entry: e,
                      key: e.id,
                      oldest: e.start_date_local.slice(0, 10),
                      name: e.name ?? "Season",
                    }))
                    .sort((a, b) => b.oldest.localeCompare(a.oldest))}
                />
              ) : fitness ? (
                <Fitness
                  key={rangeKey}
                  dates={week.days}
                  session={session}
                  exit={exit}
                  checked={active.checkedAt}
                  refresh={refreshId}
                  activities={active.activities}
                  partial={!!active.skipped || !!active.warning}
                  open={setDetail}
                />
              ) : page === "Overview" ? (
                <Overview
                  key={rangeKey}
                  report={report}
                  props={pageProps}
                  insights={insights}
                  ready={warmed === rangeKey || !!active.skipped}
                  coverage={
                    <section className="coverage">
                      <h2>Training coverage</h2>
                      <p>
                        All-sport load <strong>{report.overallLoad ?? "—"}</strong> ·{" "}
                        {report.overallMeasured} of {active.activities.length}{" "}
                        {active.activities.length === 1 ? "activity" : "activities"} with load
                      </p>
                      {(
                        [
                          ["Cycling power", report.power],
                          ["Heart rate", report.heartRate],
                        ] as const
                      ).map(([label, series]) =>
                        series.coverage === null ? null : (
                          <div key={label} className="coverage-row">
                            <span>{label}</span>
                            <meter min={0} max={100} value={series.coverage} aria-label={label} />
                            <b>{series.coverage.toFixed(1)}%</b>
                            <small>
                              {series.easyPercent === null
                                ? "No zone data"
                                : `${series.easyPercent.toFixed(1)}% of measured time in Z1–Z2`}
                            </small>
                            <ZoneStrip report={series} />
                          </div>
                        ),
                      )}
                      <small>
                        Coverage compares recorded zone time with moving time. Power excludes
                        overlapping sweet spot time.
                      </small>
                    </section>
                  }
                />
              ) : (
                <TrainingWeek
                  feet={feet}
                  mi={view.units === "mi"}
                  fahrenheit={view.fahrenheit}
                  key={rangeKey}
                  report={report}
                  dates={week.days}
                  open={setDetail}
                  listOnly
                />
              )}
              {focused && !view.analysis && (
                <ActivityDetail
                  key={JSON.stringify(focused)}
                  session={session}
                  history={session.history}
                  exit={exit}
                  id={focused.id}
                  feet={feet}
                  fahrenheit={view.fahrenheit}
                  date={focused.start?.slice(0, 10) ?? week.days[focused.day] ?? week.oldest}
                  name={focused.name}
                  activity={focused}
                  expand={() => {
                    position.current = window.scrollY;
                    setDetail("");
                    update({
                      analysis:
                        (focused.start?.slice(0, 10) ?? week.days[focused.day] ?? week.oldest) +
                        "~" +
                        focused.id,
                    });
                  }}
                  mi={view.units === "mi"}
                  close={() => setDetail("")}
                />
              )}
            </>
          )}
        </div>
        <footer className="sync-foot">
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
            {page !== "Settings" && refreshChoice}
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
              unit={fitness ? "day" : unit}
              select={(date) => update(fitness ? { through: date } : { date })}
            />
          )}

          <button type="button" className="subtle" onClick={() => void exit(false)}>
            Disconnect
          </button>
        </footer>
      </main>
    </>
  );
}
