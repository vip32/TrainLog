import { useState } from "react";
import { references, sections } from "../application/week";
import { type Dates, dateOf, earlier, later, planWeeks } from "../domain/calendar";
import { fitnessDays, shiftDay } from "../domain/fitness";
import {
  benchmark,
  bestEfforts,
  durability,
  efficiency,
  groups,
  referenceRange,
  type Season,
  signalCoverage,
} from "../domain/performance";
import { easyGap, trainingReport, zoneReport } from "../domain/training";
import type { Activity } from "../domain/week";
import { dayText, display, duration, Icon, Info } from "../ui/elements";
import { scale, Trace } from "../ui/Trace";
import { ZoneStrip } from "./ActivityAnalysis";
import { Guidance } from "./Guidance";
import { TargetProgress, useCalendar } from "./Planning";
import { bounds, Comparison, fullDay, Notice, type PageProps, Switch, useRead } from "./reporting";

const signed = (n: number | null, unit: string, digits = 1) =>
  n == null ? "—" : (n > 0 ? "+" : "") + display(n, unit, digits);
export function Insights(props: PageProps & { native: Season[] }) {
  const { view, week, update } = props;
  const tab = view.section ?? "Review";
  const run = view.sport === "Running" || (!view.sport && view.enabled === "Running");
  const days = view.lookback ?? 42;
  const wellness = useWellness(props, tab === "Review" || tab === "Recovery");
  const endurance = useBenchmark(props, run, days, tab === "Review" || tab === "Endurance");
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
      {tab === "Review" && <Trends props={props} wellness={wellness} model={endurance} run={run} />}
      {(tab === "Review" || tab === "Recovery") && <Guidance props={props} />}
      {tab === "Performance" ? (
        <Performance props={props} run={run} />
      ) : (
        <>
          {(tab === "Review" || tab === "Recovery") && (
            <Recovery props={props} wellness={wellness} />
          )}
          {(tab === "Review" || tab === "Intensity") && <Intensity props={props} />}
          {(tab === "Review" || tab === "Endurance") && (
            <Endurance props={props} run={run} days={days} model={endurance} />
          )}
        </>
      )}
      <small>
        {week.label} · Comparison window {days} days
      </small>
    </>
  );
}
export function Trends({
  props,
  wellness,
  model,
  run,
}: {
  props: PageProps;
  wellness: ReturnType<typeof useWellness>;
  model: ReturnType<typeof useBenchmark>;
  run: boolean;
}) {
  const { week, view, update, activities } = props;
  const { data, output, history, start } = model;
  const { readings } = wellness;
  const last = readings.at(-1),
    first = readings[0];
  const delta = (a: number | null | undefined, b: number | null | undefined) =>
    a == null || b == null ? "No comparison" : signed(b - a, "", 1) + " this period";
  const report = trainingReport(activities, view.sport ?? "All", week.days.length);
  const power = !run && view.sport === "Cycling" && report.power.measured > 0;
  const easy = power ? report.power : report.heartRate;
  const shares = groups(
    { oldest: start, newest: shiftDay(week.oldest, -1) },
    history.value ?? [],
    view.period ?? "weekly",
    view.first ?? 1,
  )
    .slice(-5)
    .map((g) => {
      const r = trainingReport(
        g.items.map((a) => ({ ...a, day: 0 })),
        view.sport ?? "All",
        1,
      );
      return (power ? r.power : r.heartRate).easyPercent;
    });
  const efforts = data
    ? [...data.matches.slice(0, 5).reverse(), data.current].map(data.output)
    : [];
  const card = (
    title: string,
    value: string,
    caption: string,
    values: (number | null)[],
    color: string,
    section: "Endurance" | "Intensity" | "Recovery",
  ) => (
    <button type="button" className="trend-card" onClick={() => update({ section })}>
      <span>
        {title}
        <Icon name="next" />
      </span>
      <span>
        <strong>{value}</strong>
        {values.some((v) => v != null) && (
          <span className="spark" aria-hidden="true">
            <Trace
              values={values}
              color={color}
              range={scale([values])}
              markers={values.map((v, i) => v != null && i === values.length - 1)}
            />
          </span>
        )}
      </span>
      <small>{caption}</small>
    </button>
  );
  return (
    <div className="review-trends">
      {card(
        "Fitness",
        display(last?.fitness),
        delta(first?.fitness, last?.fitness),
        readings.map((d) => d.fitness),
        "var(--blue)",
        "Recovery",
      )}
      {card(
        "Endurance",
        data ? output(data.output(data.current)) : "—",
        data?.change != null
          ? signed(data.change, "%") + " at similar HR"
          : data
            ? "No comparable effort"
            : "No qualifying effort",
        efforts,
        "var(--green)",
        "Endurance",
      )}
      {card(
        power ? "Z1–Z2 · Power" : "Z1–Z2 · HR",
        display(easy.easyPercent, "%"),
        easy.measured ? duration(easy.measured / 60) + " measured" : "No recorded zones",
        [...shares, easy.easyPercent],
        "var(--gold)",
        "Intensity",
      )}
      {card(
        "Fatigue",
        display(last?.fatigue),
        "All sports · Form " + display(last?.form),
        readings.map((d) => d.fatigue),
        "var(--purple)",
        "Recovery",
      )}
    </div>
  );
}
function TrendPlot({
  label,
  values,
  dates,
  format,
  color,
}: {
  label: string;
  values: (number | null)[];
  dates: string[];
  format: (value: number) => string;
  color: string;
}) {
  const [picked, pick] = useState<number>();
  const last = values.length - 1;
  if (values.filter((v) => v != null).length < 2) return null;
  const index = Math.min(picked ?? last, last);
  const value = values[index];
  const text = fullDay(dates[index] ?? "") + " · " + (value == null ? "—" : format(value));
  return (
    <div className="trend-plot">
      <div className="between">
        <b>{label}</b>
        <span>{text}</span>
      </div>
      <div className="pair-lines">
        <Trace
          values={values}
          range={scale([values])}
          color={color}
          markers={values.map((v, i) => v != null && (values.length <= 8 || i === index))}
        />
        <span className="cursor-line" style={{ left: (index * 100) / last + "%" }} />
        <input
          type="range"
          min={0}
          max={last}
          value={index}
          aria-label={"Inspect " + label.toLowerCase()}
          aria-valuetext={text}
          onChange={(e) => pick(e.target.valueAsNumber)}
          onPointerMove={(e) => {
            if (e.pointerType === "mouse") {
              const box = e.currentTarget.getBoundingClientRect();
              pick(Math.max(0, Math.round(((e.clientX - box.left) * last) / box.width)));
            }
          }}
        />
      </div>
      <div className="between">
        <small>{dayText(dates[0] ?? "")}</small>
        <small>{dayText(dates[last] ?? "")}</small>
      </div>
    </div>
  );
}
export function useWellness(props: PageProps, enabled: boolean) {
  const { week, session } = props;
  const end = earlier(week.newest, week.today);
  const start = shiftDay(week.oldest, -1);
  const result = useRead(props, enabled ? start + end : null, async (signal, force) => {
    const data = await session.history.wellness(start, end, signal, force);
    if (data.unavailable) throw Error("Unavailable");
    return { value: data.readings, stale: data.stale };
  });
  const readings = fitnessDays(
    [start, ...week.days.filter((d) => d <= end)],
    result.value ?? [],
    [],
  );

  return { start, end, result, readings };
}
function Recovery({
  props,
  wellness,
}: {
  props: PageProps;
  wellness: ReturnType<typeof useWellness>;
}) {
  const { week, activities } = props;
  const { start, end, result, readings } = wellness;
  const first = readings[0],
    last = readings.at(-1);
  const report = trainingReport(activities, "All", week.days.length);
  const load = report.overallLoad;
  return (
    <div className="report-grid">
      <section>
        <div className="between">
          <h2>
            Fitness & fatigue{" "}
            <Info title="Fitness change">
              Change in recorded fitness from the day before this period to the latest included
              date. All sports contribute.
            </Info>
          </h2>
          <span className="pill">All sports</span>
        </div>
        <Notice source={result} name="wellness readings" />
        {readings.some((d) => d.fitness != null || d.fatigue != null) && (
          <Comparison
            labels={readings.map((d) => dayText(d.date))}
            names={["Fitness", "Fatigue"]}
            current={readings.map((d) => d.fitness)}
            prior={readings.map((d) => d.fatigue)}
            format={(v) => display(v)}
          />
        )}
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
        </small>
        <TrendPlot
          label="Form"
          values={readings.map((d) => d.form)}
          dates={readings.map((d) => d.date)}
          format={(v) => display(v, "", 1)}
          color="var(--green)"
        />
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
      <div className="between report-top">
        <h2>
          Time in zones{" "}
          <Info title="Zone groupings">
            Native uses the zones recorded for each activity. Grouped combines Z1–2, Z3 and Z4 or
            higher without assuming physiological thresholds. A custom easy-time target applies only
            to this link and overrides calendar targets. Missing or ignored measurements never count
            as easy time.
          </Info>
        </h2>
        <div className="report-actions">
          <Switch
            options={["Native", "Grouped"] as const}
            name="Zone grouping"
            value={view.zoneMode ?? "Native"}
            onChange={(zoneMode) => props.update({ zoneMode })}
          />
          <select
            aria-label="Easy time target"
            value={view.easyTarget ?? ""}
            onChange={(e) =>
              props.update({ easyTarget: e.target.value ? Number(e.target.value) : undefined })
            }
          >
            <option value="">Calendar or observe</option>
            <option value="0">Observe only</option>
            {Array.from({ length: 100 }, (_, i) => i + 1).map((target) => (
              <option key={target} value={target}>
                {target}% easy
              </option>
            ))}
          </select>
        </div>
      </div>
      {panels.some(
        ({ key, data }) =>
          key !== "hr" &&
          data.easyPercent != null &&
          report.heartRate.easyPercent != null &&
          Math.abs(data.easyPercent - report.heartRate.easyPercent) >= 10,
      ) && (
        <p>
          Easy shares differ by at least 10 percentage points. Heart rate can lag changes in effort.
          Compare sensor coverage and sport selection before drawing a conclusion.
        </p>
      )}
      <div className="report-grid zone-reports">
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
            const goal = view.easyTarget ?? target?.easy[key];
            const gap = goal ? easyGap(data, goal) : null;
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
                {goal ? (
                  <small>
                    {view.easyTarget ? "Custom" : "Calendar"} target {goal}% ·{" "}
                    {signed(
                      data.easyPercent == null ? null : data.easyPercent - goal,
                      "percentage points",
                    )}
                  </small>
                ) : (
                  <small>
                    {view.easyTarget === 0
                      ? "Observe only"
                      : cal.failed || cal.loading
                        ? "Target unavailable"
                        : candidates.length
                          ? "Targets vary across this period."
                          : "No period target"}
                  </small>
                )}
                {!!goal && gap != null && data.measured > 0 && (
                  <p>
                    {gap > 0
                      ? display(gap, "s", gap < 1 ? 2 : 0) + " below target at fixed measured time"
                      : "Measured share meets the target."}{" "}
                    {(data.coverage ?? 0) < 100 || props.partial
                      ? "Partial coverage limits this comparison."
                      : ""}
                  </p>
                )}
                <ZoneStrip report={data} expanded mode={view.zoneMode} />
              </section>
            );
          })}
      </div>
    </>
  );
}
export function useBenchmark(props: PageProps, run: boolean, days: number, enabled: boolean) {
  const { week, activities, session, view } = props;

  const start = shiftDay(week.oldest, -days);
  const history = useRead(props, enabled ? start + week.oldest : null, (signal, force) =>
    session.history.records({ oldest: start, newest: shiftDay(week.oldest, -1) }, signal, force),
  );
  const data = benchmark([...(history.value ?? []), ...activities], week, days, run);
  const output = (n: number) =>
    run
      ? display(n * (view.units === "mi" ? 0.621371 : 1), view.units === "mi" ? "mph" : "km/h", 1)
      : display(n, "W");
  return { start, history, data, output };
}
function Endurance({
  props,
  run,
  days,
  model,
}: {
  props: PageProps;
  run: boolean;
  days: number;
  model: ReturnType<typeof useBenchmark>;
}) {
  const { activities, view } = props;
  const { data, output, history } = model;
  const efforts = data ? [...data.matches.slice(0, 5).reverse(), data.current] : [];
  const retention = durability(
    [...activities, ...(history.value ?? [])]
      .filter((a) => a.sport === (run ? "Running" : "Cycling"))
      .sort((a, b) => dateOf(b).localeCompare(dateOf(a))),
  );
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
              and heart rate within 5 bpm. Known equipment or route conflicts are excluded. When
              zone times are available, each signal must cover at least half the moving time.
              Unknown coverage or less than 80% limits confidence.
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
            <p>
              {!signalCoverage(data.current)?.complete ||
              data.matches.some((a) => !signalCoverage(a)?.complete)
                ? "Limited or unknown sensor coverage. "
                : ""}
              Efficiency ·{" "}
              {display(efficiency(data.current), run ? "km/h per bpm" : "W/bpm", run ? 3 : 2)} ·
              Recorded decoupling {display(data.current.decoupling, "%", 1)}
            </p>
            <details>
              <summary>
                Matching evidence · {data.matches.length} included, {data.excluded.length} excluded
              </summary>
              <p>
                {data.contextual} with matching equipment and route or indoor context. Unknown
                equipment or routes reduce confidence. Open an activity to inspect steady-hour heart
                rate drift.
              </p>
              {data.matches.map((a) => (
                <p key={a.id}>
                  <button className="text-button" type="button" onClick={() => props.open(a)}>
                    {a.name} · {fullDay(dateOf(a))}
                  </button>{" "}
                  · {output(data.output(a))} · {display(a.heartRate, "bpm")}
                </p>
              ))}
              {data.excluded.map(({ activity: a, reason }) => (
                <p key={a.id}>
                  <button className="text-button" type="button" onClick={() => props.open(a)}>
                    {a.name}
                  </button>{" "}
                  · {reason}
                </p>
              ))}
            </details>
            <TrendPlot
              label={run ? "Speed" : "Power"}
              values={efforts.map(data.output)}
              dates={efforts.map(dateOf)}
              format={output}
              color="var(--green)"
            />
            {efforts
              .slice()
              .reverse()
              .map((a) => (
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
            No eligible {run ? "run" : "ride"} with sufficient heart rate and{" "}
            {run ? "distance" : "power"} data in this period.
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
        <h3>
          Durability{" "}
          <Info title="Durability">
            Output per heartbeat on sessions lasting at least 90 minutes relative to 45–89 minutes.
            Requires two of each on the same equipment and discipline, indoor setting and within 5
            bpm of the latest long effort. Terrain and pacing can differ.
          </Info>
        </h3>
        {retention ? (
          <details>
            <summary>
              {display(retention.retention, "%", 1)} efficiency retained on longer sessions
            </summary>
            {[...retention.long, ...retention.short].map((a) => (
              <p key={a.id}>
                <button className="text-button" type="button" onClick={() => props.open(a)}>
                  {fullDay(dateOf(a))} · {a.name}
                </button>{" "}
                · {duration(a.minutes)}
              </p>
            ))}
          </details>
        ) : (
          <p>Need two comparable long and two shorter sessions with known equipment.</p>
        )}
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
function Performance({ props, run }: { props: PageProps & { native: Season[] }; run: boolean }) {
  const { view, week, session, update } = props;
  const days = view.lookback ?? 42;
  const native = props.native.find((s) => s.oldest <= week.oldest);
  const choice = view.reference === "STD" && !native ? "Prior" : (view.reference ?? "Prior");
  const period =
    view.period === "monthly" ? "month" : view.period === "fortnight" ? "fortnight" : "week";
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
          <small>
            This {period} · {bounds(current.oldest, current.newest)}
            <br />
            {label(choice)} · {bounds(prior.oldest, prior.newest)}
          </small>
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
