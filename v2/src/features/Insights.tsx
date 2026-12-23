import { references, sections } from "../application/week";
import { type Dates, dateOf, earlier, later, planWeeks } from "../domain/calendar";
import { fitnessDays, shiftDay } from "../domain/fitness";
import { benchmark, bestEfforts, referenceRange, seasons } from "../domain/performance";
import { trainingReport, zoneReport } from "../domain/training";
import type { Activity } from "../domain/week";
import { display, duration, Info } from "../ui/elements";
import { ZoneStrip } from "./ActivityAnalysis";
import { TargetProgress, useCalendar } from "./Planning";
import { bounds, Comparison, fullDay, Notice, type PageProps, Switch, useRead } from "./reporting";

const signed = (n: number | null, unit: string, digits = 1) =>
  n == null ? "—" : (n > 0 ? "+" : "") + display(n, unit, digits);
export function Insights(props: PageProps) {
  const { view, week, update } = props;
  const tab = view.section ?? "Review";
  const run = view.sport === "Running" || (!view.sport && view.enabled === "Running");
  const days = view.lookback ?? 42;
  return (
    <>
      <div className="review-tabs">
        <Switch
          name="Insights section"
          options={sections}
          value={tab}
          onChange={(section) => update({ section })}
        />
      </div>
      {props.partial && (
        <p role="status">Period coverage is incomplete. Comparisons may omit activities.</p>
      )}
      {tab === "Performance" ? (
        <Performance props={props} run={run} />
      ) : (
        <>
          {(tab === "Review" || tab === "Recovery") && <Recovery props={props} />}
          {(tab === "Review" || tab === "Intensity") && <Intensity props={props} />}
          {(tab === "Review" || tab === "Endurance") && (
            <Endurance props={props} run={run} days={days} />
          )}
        </>
      )}
      <small>
        {week.label} · Comparison window {days} days
      </small>
    </>
  );
}
function Recovery({ props }: { props: PageProps }) {
  const { week, session, activities } = props;
  const end = earlier(week.newest, week.today);
  const start = shiftDay(week.oldest, -1);
  const result = useRead(props, start + end, async (signal, force) => {
    const data = await session.history.wellness(start, end, signal, force);
    if (data.unavailable) throw Error("Unavailable");
    return { value: data.readings, stale: data.stale };
  });
  const readings = fitnessDays(
    [start, ...week.days.filter((d) => d <= end)],
    result.value ?? [],
    [],
  );
  const first = readings[0],
    last = readings.at(-1);
  const report = trainingReport(activities, "All", week.days.length);
  const load = report.overallLoad;
  return (
    <div className="report-grid">
      <section>
        <div className="between">
          <h2>
            Fitness{" "}
            <Info title="Fitness change">
              Change in recorded fitness from the day before this period to the latest included
              date. All sports contribute.
            </Info>
          </h2>
          <span className="pill">All sports</span>
        </div>
        <Notice source={result} name="wellness readings" />
        <p className="figure">
          {display(last?.fitness)} <small>CTL</small>
        </p>
        <p>
          {first?.fitness != null && last?.fitness != null
            ? signed(last.fitness - first.fitness, "") + " since " + fullDay(start)
            : "Change needs readings at both boundaries."}
        </p>
        <small>
          {fullDay(end)} · Fatigue {display(last?.fatigue)} · Form {display(last?.form)} ·{" "}
          {last?.zone?.label ?? "No form reading"}
        </small>
      </section>
      <section>
        <div className="between">
          <h2>Recovery</h2>
          <span className="pill">All sports</span>
        </div>
        <p className="figure">
          {display(load)} <small>load</small>
        </p>
        <p>
          {report.measured} of {activities.length} with load · {duration(report.minutes)} moving
        </p>
        <small>
          {last?.form == null ||
          result.stale ||
          props.partial ||
          report.measured !== activities.length ||
          load === null
            ? "Incomplete evidence for a load decision."
            : last.form < 0
              ? "Short-term load exceeds longer-term load."
              : "Short-term load is at or below longer-term load."}{" "}
          These are observations only.
        </small>
      </section>
      {props.view.section === "Recovery" && (
        <section className="wide-report">
          <h2>Daily load and form</h2>
          <div className="table-scroll report-table">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Activities</th>
                  <th>Load</th>
                  <th>Fitness</th>
                  <th>Fatigue</th>
                  <th>Form</th>
                  <th>Zone</th>
                </tr>
              </thead>
              <tbody>
                {readings
                  .slice(1)
                  .reverse()
                  .map((d) => {
                    const rows = activities.filter((a) => dateOf(a) === d.date);
                    const total =
                      rows.length && rows.every((a) => a.load != null)
                        ? rows.reduce((n, a) => n + (a.load ?? 0), 0)
                        : null;
                    return (
                      <tr key={d.date}>
                        <td>{fullDay(d.date)}</td>
                        <td>
                          {rows.length
                            ? rows.map((a) => (
                                <div key={a.id}>
                                  <button
                                    type="button"
                                    className="text-button"
                                    onClick={() => props.open(a)}
                                  >
                                    {a.name}
                                  </button>
                                </div>
                              ))
                            : "—"}
                        </td>
                        <td>{display(total)}</td>
                        <td>{display(d.fitness)}</td>
                        <td>{display(d.fatigue)}</td>
                        <td>{display(d.form)}</td>
                        <td style={{ color: d.zone?.color }}>{d.zone?.label ?? "—"}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
function Intensity({ props }: { props: PageProps }) {
  const { activities, view, week } = props;
  const cal = useCalendar(props);
  const report = trainingReport(activities, view.sport ?? "All", week.days.length);
  const pace = zoneReport(
    report.activities
      .filter((a) => a.sport === "Running")
      .map((a) => ({
        minutes: a.minutes,
        zones: a.ignorePace
          ? null
          : a.paceZones?.map((secs, i) => ({ secs: secs ?? 0, id: "Z" + (i + 1) })),
      })),
  );
  const panels = [
    { title: "Cycling power", key: "power", data: report.power },
    { title: "Running pace", key: "pace", data: pace },
    { title: "Heart rate", key: "hr", data: report.heartRate },
  ];
  return (
    <>
      <Notice name="zone targets" source={cal} />
      <div className="report-grid">
        {!props.view.section || props.view.section === "Review"
          ? cal.value && (
              <TargetProgress
                weeks={planWeeks(week, cal.items, activities, view.sport ?? "All")}
                partial={props.partial || cal.stale}
                mi={view.units === "mi"}
              />
            )
          : null}
        {panels
          .filter(
            (p) =>
              p.key === "hr" ||
              (p.key === "pace"
                ? view.sport === "Running" ||
                  (!view.sport && report.activities.some((a) => a.sport === "Running"))
                : view.sport !== "Running"),
          )
          .map(({ title, key, data }) => {
            const candidates = cal.items.filter(
              (e) =>
                e.easy[key] &&
                e.start <= week.newest &&
                e.end >= week.oldest &&
                (view.sport ||
                  e.sport === "All" ||
                  (key === "power" && e.sport === "Cycling") ||
                  (key === "pace" && e.sport === "Running")),
            );
            const target =
              candidates.find((e) => e.start <= week.oldest && e.end >= week.newest && !e.phase) ??
              (candidates.length === 1 &&
              candidates[0] &&
              candidates[0].start <= week.oldest &&
              candidates[0].end >= week.newest
                ? candidates[0]
                : undefined);
            return (
              <section key={key}>
                <h2>
                  {title}{" "}
                  <Info title={title}>
                    Easy share is measured time in native zones 1 and 2. Coverage uses moving time.
                    Missing measurements are excluded. Overlapping sweet spot time is excluded.
                  </Info>
                </h2>
                <p className="figure">
                  {display(data.easyPercent, "%", 1)} <small>in Z1–Z2</small>
                </p>
                <p>
                  {display(data.coverage, "%", 1)} coverage · {duration(data.measured / 60)}{" "}
                  measured
                </p>
                {target ? (
                  <small>
                    Target {target.easy[key]}% ·{" "}
                    {signed(
                      data.easyPercent == null ? null : data.easyPercent - (target.easy[key] ?? 0),
                      "percentage points",
                    )}
                  </small>
                ) : (
                  <small>
                    {cal.failed || cal.loading
                      ? "Target unavailable"
                      : candidates.length
                        ? "Targets vary across this period."
                        : "No period target"}
                  </small>
                )}
                <ZoneStrip report={data} />
              </section>
            );
          })}
      </div>
    </>
  );
}
function Endurance({ props, run, days }: { props: PageProps; run: boolean; days: number }) {
  const { week, activities, session, view } = props;
  const start = shiftDay(week.oldest, -days);
  const history = useRead(props, start + week.oldest, (signal, force) =>
    session.history.records({ oldest: start, newest: shiftDay(week.oldest, -1) }, signal, force),
  );
  const data = benchmark([...(history.value ?? []), ...activities], week, days, run);
  const output = (n: number) =>
    run
      ? display(n * (view.units === "mi" ? 0.621371 : 1), view.units === "mi" ? "mph" : "km/h", 1)
      : display(n, "W");
  const rows = activities.filter((a) => !view.sport || a.sport === view.sport);
  return (
    <div className="report-grid">
      <section>
        <div className="between">
          <h2>
            Aerobic benchmark{" "}
            <Info title="Aerobic benchmark">
              Latest eligible {run ? "run" : "ride"} of at least 30 minutes. Matches in the
              preceding {days} days use the same discipline and indoor status, duration within 25%
              and heart rate within 5 bpm. Equipment, route and conditions can still differ.
            </Info>
          </h2>
          <span className="pill">{run ? "Running" : "Cycling"}</span>
        </div>
        <Notice source={history} name="prior activities" />
        {data ? (
          <>
            <p className="figure">
              {output(data.output(data.current))}{" "}
              <small>at {display(data.current.heartRate, "bpm")}</small>
            </p>
            <p>
              {data.mean
                ? signed(data.change, "%") +
                  " vs " +
                  output(data.mean) +
                  " across " +
                  data.matches.length +
                  (data.matches.length === 1 ? " comparable activity" : " comparable activities")
                : history.value
                  ? "No comparable activities in the previous " + days + " days."
                  : "Prior comparison unavailable."}
            </p>
            {[data.current, ...data.matches.slice(0, 5)].map((a) => (
              <div className="plan-row" key={a.id}>
                <button className="text-button" type="button" onClick={() => props.open(a)}>
                  {fullDay(dateOf(a))} · {a.name}
                </button>
                <b>{output(data.output(a))}</b>
              </div>
            ))}
          </>
        ) : (
          <p>
            No eligible {run ? "run" : "ride"} with both heart rate and {run ? "distance" : "power"}{" "}
            in this period.
          </p>
        )}
      </section>
      <section>
        <h2>
          Endurance{" "}
          <Info title="Endurance">
            The longest moving times in this period. Open an activity to inspect zone coverage and
            available sensor timelines.
          </Info>
        </h2>
        <p className="figure">
          {duration(rows.reduce((n, a) => n + a.minutes, 0))} <small>moving</small>
        </p>
        {rows
          .slice()
          .sort((a, b) => b.minutes - a.minutes)
          .slice(0, 5)
          .map((a) => (
            <div key={a.id} className="plan-row">
              <button type="button" className="text-button" onClick={() => props.open(a)}>
                {a.name}
              </button>
              <b>{duration(a.minutes)}</b>
            </div>
          ))}
      </section>
    </div>
  );
}
function Performance({ props, run }: { props: PageProps; run: boolean }) {
  const { view, week, session, update } = props;
  const days = view.lookback ?? 42;
  const markers = useRead(props, "seasons", (signal, force) =>
    session.history.calendar(
      "seasons",
      { oldest: "1900-01-01", newest: "2100-12-31" },
      signal,
      force,
    ),
  );
  const native = seasons(markers.value ?? [], week.today).native.find(
    (s) => s.oldest <= week.oldest,
  );
  const choice = view.reference === "STD" && !native ? "Prior" : (view.reference ?? "Prior");
  const period =
    view.period === "monthly" ? "month" : view.period === "biweekly" ? "fortnight" : "week";
  const label = (c: string) =>
    c === "Prior" ? days + " days" : c === "Last" ? "Last " + period : c;
  const prior = referenceRange(week, choice, days, week.today, native?.oldest);
  const current = {
    oldest: week.oldest,
    newest: earlier(week.newest, week.today),
  };
  const range: Dates = {
    oldest: earlier(prior.oldest, current.oldest),
    newest: later(prior.newest, current.newest),
  };
  const result = useRead(props, range.oldest + range.newest + run, async (signal, force) => {
    const rows = await session.history.records(range, signal, force);
    const curves = await session.history.efforts(run ? "pace" : "power", range, signal, force);
    return {
      value: { rows: rows.value, curves: curves.value },
      partial: rows.partial,
      stale: rows.stale || curves.stale,
    };
  });
  const rows = result.value
    ? bestEfforts(result.value.curves, result.value.rows, current, prior, run)
    : [];
  const step = (v: number) =>
    run
      ? v === 1609
        ? "1 mi"
        : v >= 1000
          ? v / 1000 + " km"
          : v + " m"
      : v < 60
        ? v + " s"
        : v / 60 + " min";
  const speed = (v: number) => (run && view.units === "mi" ? v * 0.621371 : v);
  const unit = run ? (view.units === "mi" ? "mph" : "km/h") : "W";
  const fmt = (v: number | null) => display(v, unit, run ? 1 : 0);
  const cell = (v?: { value: number; activity: Activity }) =>
    v ? (
      <button
        type="button"
        title={fullDay(dateOf(v.activity)) + " · " + v.activity.name}
        className="text-button effort-link"
        onClick={() => props.open(v.activity)}
      >
        {fmt(speed(v.value))}
        <span>{fullDay(dateOf(v.activity))}</span>
      </button>
    ) : (
      "—"
    );
  return (
    <>
      <div className="report-grid effort-grid">
        <section>
          <div className="between report-top">
            <h2>{run ? "Speed by distance" : "Power by duration"}</h2>
            <Switch
              name="Compare best efforts with"
              value={choice}
              options={references.filter((c) => c !== "STD" || native)}
              label={label}
              onChange={(reference) => update({ reference })}
            />
          </div>
          <Notice name="effort records" source={result} />
          {rows.length > 0 && (
            <div className="table-scroll report-table">
              <table>
                <thead>
                  <tr>
                    <th>Effort</th>
                    <th>This {period}</th>
                    <th>{label(choice)}</th>
                    <th>Change</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.step}>
                      <td>{step(r.step)}</td>
                      <td>{cell(r.current)}</td>
                      <td>{cell(r.prior)}</td>
                      <td
                        className={
                          r.current && r.prior && r.current.value < r.prior.value ? "down" : ""
                        }
                      >
                        {signed(
                          r.current && r.prior ? speed(r.current.value - r.prior.value) : null,
                          unit,
                          run ? 1 : 0,
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="report-caption">
            This {period} · {bounds(current.oldest, current.newest)}
            <br />
            {label(choice)} ·{" "}
            {choice === "All time"
              ? "All available records through " + fullDay(week.today)
              : bounds(prior.oldest, prior.newest)}
          </p>
        </section>
        <section>
          <h2>
            Best efforts{" "}
            <Info title="Best efforts">
              Recorded {run ? "speeds" : "power values"} depend on which efforts you attempted. Gaps
              mean no recorded effort. All time includes this period. Other comparisons stop before
              this period starts. Select any value in the table to open its activity.
            </Info>
          </h2>
          {rows.some((r) => r.current || r.prior) ? (
            <Comparison
              labels={rows.map((r) => step(r.step))}
              current={rows.map((r) => (r.current ? speed(r.current.value) : null))}
              prior={rows.map((r) => (r.prior ? speed(r.prior.value) : null))}
              format={fmt}
              names={["This " + period, label(choice)]}
              points
            />
          ) : (
            <p>
              {result.loading
                ? "Reading efforts…"
                : "No recorded efforts available for this sport."}
            </p>
          )}
        </section>
      </div>
    </>
  );
}
