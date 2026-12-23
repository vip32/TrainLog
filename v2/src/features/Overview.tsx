import type { ReactNode } from "react";
import { layoutOf, metrics, type View, type WeekReport } from "../application/week";
import { groups } from "../domain/performance";
import { dayText, display, duration, Info } from "../ui/elements";
import { Guidance } from "./Guidance";
import { Trends, useBenchmark, useWellness } from "./Insights";
import { bounds, Notice, type PageProps } from "./reporting";
import { TrainingWeek } from "./TrainingWeek";
import { distance, elevation } from "./units";
export function Overview({
  props,
  report,
  ready,
  coverage,
  insights,
}: {
  props: PageProps;
  report: WeekReport;
  ready: boolean;
  coverage: ReactNode;
  insights: (section: View["section"]) => void;
}) {
  const { view, week, update } = props;
  const layout = layoutOf(view.layout);
  const run = view.sport === "Running" || (!view.sport && view.enabled === "Running");
  const mi = view.units === "mi",
    feet = view.height ? view.height === "ft" : mi;
  const wellness = useWellness(props, ready && layout.includes("review"));
  const model = useBenchmark(
    props,
    run,
    view.lookback ?? 42,
    ready && (layout.includes("review") || layout.includes("trend")),
  );
  const { history } = model;
  const rows = [...(history.value ?? []), ...props.activities].filter(
    (a) => !view.sport || a.sport === view.sport,
  );
  const data = groups(
    { oldest: model.start, newest: week.newest },
    rows,
    view.period ?? "weekly",
    view.first ?? 1,
  ).slice(-12);
  const metric = view.overviewMetric ?? "Load";
  const bars = data.map((g) => {
    const r = g.report;
    const v =
      metric === "Distance"
        ? r.distance.value
        : metric === "Moving time"
          ? r.minutes
          : metric === "Elevation"
            ? r.elevation.value
            : metric === "Activities"
              ? g.items.length
              : r.load;
    const value = v == null && !g.items.length ? 0 : v;
    const label =
      metric === "Distance"
        ? distance(value, mi)
        : metric === "Moving time"
          ? duration(r.minutes)
          : metric === "Elevation"
            ? elevation(value, feet)
            : display(value);
    return { ...g, value, label };
  });
  const max = Math.max(1, ...bars.map((g) => g.value ?? 0));
  const review = (
    <>
      <div className="between report-top">
        <h2>Training insights</h2>
        <button className="text-button" type="button" onClick={() => insights("Review")}>
          View Insights →
        </button>
      </div>
      {ready ? (
        <>
          <Guidance props={props} inspect={() => insights("Recovery")} />
          <Notice source={wellness.result} name="wellness" />
          <Trends
            props={{ ...props, update: ({ section }) => insights(section) }}
            wellness={wellness}
            model={model}
            run={run}
          />
        </>
      ) : (
        <p role="status">
          {props.partial
            ? "Recent trends unavailable during refresh recovery."
            : "Checking recent trends…"}
        </p>
      )}
    </>
  );
  const trend = (
    <section>
      <div className="between report-top">
        <h2>
          Trend{" "}
          <Info title="Period trend">
            Up to twelve periods within the comparison window. The first and current periods may be
            partial. Select a bar to open that period. Missing measurements are marked with a dash.
          </Info>
        </h2>
        <select
          aria-label="Overview trend metric"
          value={metric}
          onChange={(e) => update({ overviewMetric: e.target.value as View["overviewMetric"] })}
        >
          {metrics.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </div>
      <Notice source={history} name="earlier periods" />
      {history.value && (
        <div className="season-bars overview-bars">
          {bars.map((g, i) => {
            const text = bounds(g.oldest, g.newest) + " · " + g.label;
            return (
              <button
                type="button"
                key={g.oldest}
                title={text}
                aria-label={text}
                aria-pressed={g.newest === week.newest}
                onClick={() => update({ date: g.oldest })}
              >
                <span
                  style={{ height: g.value ? Math.max(3, (100 * g.value) / max) + "%" : "2px" }}
                />
                <small className={i % Math.ceil(bars.length / 5) ? "minor-tick" : undefined}>
                  {dayText(g.oldest)}
                </small>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
  return (
    <TrainingWeek
      report={report}
      dates={week.days}
      open={(id) => {
        const a = report.activities.find((a) => a.id === id);
        if (a) props.open(a);
      }}
      mi={mi}
      feet={feet}
      layout={view.layout}
      slots={{ coverage, review, trend }}
    />
  );
}
