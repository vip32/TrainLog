import { useState } from "react";
import { metrics, periodLabels, weekReport } from "../application/week";
import { dateOf } from "../domain/calendar";
import { csv, heightUnits, metresPerUnit } from "../domain/evidence";
import { groups, type Season as Span, seasons } from "../domain/performance";
import { dayText, display, duration, Info } from "../ui/elements";
import { ExportCsv } from "./DisplayTools";
import { bounds, Comparison, Notice, type PageProps, Switch, useRead } from "./reporting";
import { ActivityTable, TotalCards, Types } from "./TrainingWeek";
import { distance, elevation } from "./units";

type Metric = (typeof metrics)[number];
type Group = ReturnType<typeof groups>[number];
function amount(g: Group, k: Metric) {
  if (!g.items.length) return 0;
  return k === "Activities"
    ? g.items.length
    : k === "Moving time"
      ? g.report.minutes
      : k === "Load"
        ? g.report.load
        : k === "Elevation"
          ? g.report.elevation.value
          : g.report.distance.value;
}
function cumulative(rows: Group[], k: Metric, n: number) {
  let sum = 0;
  return Array.from({ length: n }, (_, i) => {
    const group = rows[i];
    if (!group) return null;
    const v = amount(group, k);
    if (v == null) return null;
    sum += v;
    return sum;
  });
}
export function useSeasonMenu(props: PageProps, day: string) {
  const { session, week, view } = props;
  const markers = useRead(props, "seasons", (signal, force) =>
    session.history.calendar(
      "seasons",
      { oldest: "1900-01-01", newest: "2100-12-31" },
      signal,
      force,
    ),
  );
  const { native, years, conflict } = seasons(markers.value ?? [], week.today);
  const requested = view.season;
  const active =
    native.find((s) => s.key === requested && day >= s.oldest && day <= s.newest) ??
    years.find((s) => s.key === day.slice(0, 4)) ??
    years[0];
  return { markers, native, years, conflict, active };
}

type Menu = ReturnType<typeof useSeasonMenu>;

export function SeasonSelect({
  menu,
  compare,
  choose,
}: {
  menu: Menu;
  compare?: Span;
  choose: (value: Span) => void;
}) {
  const { native, years, active } = menu;
  const selected = compare ?? active;
  if (!selected) return null;
  const groups = [
    ["Calendar years", years],
    ["Training seasons", native],
  ] as const;
  const title = selected.name + (selected.key.startsWith("s") ? " · " + selected.oldest : "");
  return (
    <select
      className={compare ? undefined : "season-select"}
      data-native={selected.key.startsWith("s")}
      title={title}
      aria-label={compare ? "Compare season" : "Calendar year or training season"}
      value={selected.key}
      onChange={(e) => {
        const next = [...years, ...native].find((s) => s.key === e.target.value);
        if (next) choose(next);
      }}
    >
      {groups.map(([label, list]) => {
        const options = compare ? list.filter((s) => s.key !== active?.key) : list;
        return (
          options.length > 0 && (
            <optgroup key={label} label={label}>
              {options.map((s) => (
                <option key={s.key} value={s.key}>
                  {compare ? "vs " : ""}
                  {s.name}
                  {s.key.startsWith("s") ? " · " + s.oldest : ""}
                </option>
              ))}
            </optgroup>
          )
        );
      })}
    </select>
  );
}

export function Season({ menu, ...props }: PageProps & { menu: Menu }) {
  const { view, update } = props;
  const { markers, native, years, conflict, active } = menu;
  if (!active) return null;
  const options = [...native, ...years];
  const family = active.key.startsWith("s") ? native : years;
  const other =
    options.find((s) => s.key === view.peer && s.key !== active.key) ??
    family[family.indexOf(active) + 1] ??
    years.find((s) => s.newest < active.oldest) ??
    years.find((s) => s.key !== active.key);
  return (
    <>
      <div className="between report-top">
        <strong>{bounds(active.oldest, active.newest)}</strong>
        <span>{active.name}</span>
      </div>
      {markers.failed || conflict ? (
        <p role="status">
          {conflict ? "Two seasons share a start date." : "Season markers unavailable."} Calendar
          years remain available.
        </p>
      ) : (
        <Notice name="training seasons" source={markers} />
      )}
      {(!markers.loading || !view.season?.startsWith("s")) && other && (
        <SeasonReports
          key={active.key}
          props={props}
          active={active}
          peer={other}
          choices={
            <SeasonSelect menu={menu} compare={other} choose={(s) => update({ peer: s.key })} />
          }
        />
      )}
    </>
  );
}
function SeasonReports({
  props,
  active,
  peer,
  choices,
}: {
  props: PageProps;
  active: Span;
  peer: Span;
  choices: React.ReactNode;
}) {
  const { view, update, session, open } = props;
  const [chosen, select] = useState("");
  const sport = view.sport ?? "All",
    mode = view.trend ?? view.period ?? "weekly",
    first = view.first ?? 1,
    metric = view.metric ?? "Distance",
    compare = view.compare ?? "Distance";
  const mi = view.units === "mi",
    feet = view.height ? view.height === "ft" : mi;
  const query = (s: Span) => s.oldest + s.newest;
  const source = useRead(props, query(active), (signal, force) =>
    session.history.records(active, signal, force),
  );
  const reference = useRead(props, query(peer), (signal, force) =>
    session.history.records(peer, signal, force),
  );
  const current = (source.value ?? []).filter((a) => sport === "All" || a.sport === sport);
  const previous = (reference.value ?? []).filter((a) => sport === "All" || a.sport === sport);
  if (!source.value) return <Notice name="season activities" source={source} />;
  const w = weekReport(current.map((a) => ({ ...a, day: 0 })));
  const items = groups(active, current, mode, first);
  const compareRows = groups(peer, previous, mode, first);
  const count = Math.max(items.length, compareRows.length);
  const metricSwitch = (value: Metric, field: "metric" | "compare") => (
    <select
      value={value}
      aria-label={field === "metric" ? "Trend metric" : "Comparison metric"}
      onChange={(e) => update({ [field]: e.target.value })}
    >
      {metrics.map((m) => (
        <option key={m}>{m}</option>
      ))}
    </select>
  );
  const human = (v: number | null, k: Metric) =>
    v == null
      ? "—"
      : k === "Distance"
        ? distance(v, mi)
        : k === "Elevation"
          ? elevation(v, feet)
          : k === "Moving time"
            ? duration(v)
            : display(v);
  const max = Math.max(1, ...items.map((g) => amount(g, metric) ?? 0));
  const selected = items.find((g) => g.oldest === chosen);
  const unit = mode === "monthly" ? "Month" : mode === "weekly" ? "Week" : "Fortnight";
  const label = (g: Group) =>
    mode === "monthly"
      ? new Date(g.oldest).toLocaleDateString("en-GB", {
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })
      : dayText(g.oldest) + " – " + dayText(g.newest);
  const convert = (v: number | null) =>
    v == null
      ? null
      : compare === "Moving time"
        ? v / 60
        : compare === "Distance"
          ? v / (mi ? 1609.344 : 1000)
          : compare === "Elevation" && feet
            ? v * 3.28084
            : v;
  const choose = (g: Group) => select(g.oldest === chosen ? "" : g.oldest);
  return (
    <>
      <Notice source={source} name="season activities" />
      <TotalCards w={w} mi={mi} feet={feet} />
      <section>
        <div className="between report-top">
          <h2>
            Trend{" "}
            <Info title="Trend">
              Totals follow the selected sport and season boundaries. Select a bar or table row to
              inspect the activities. A dash means no recorded value.
            </Info>
          </h2>
          <div className="report-actions">
            <Switch
              options={["weekly", "fortnight", "monthly"] as const}
              value={mode}
              name="Trend period"
              label={(s) => periodLabels[s]}
              onChange={(trend) => {
                select("");
                update({ trend });
              }}
            />
            {metricSwitch(metric, "metric")}
          </div>
        </div>
        <div className="season-bars">
          {items.map((g, i) => {
            const v = amount(g, metric);
            const title = label(g) + " · " + human(v, metric);
            return (
              <button
                key={g.oldest}
                type="button"
                aria-pressed={g === selected}
                title={title}
                aria-label={title}
                onClick={() => choose(g)}
              >
                <span style={{ height: v ? Math.max(3, (100 * v) / max) + "%" : "2px" }} />
                {i % Math.ceil(items.length / 10) === 0 && (
                  <small className={i % Math.ceil(items.length / 5) ? "minor-tick" : undefined}>
                    {mode === "monthly" ? label(g).slice(0, 3) : dayText(g.oldest)}
                  </small>
                )}
              </button>
            );
          })}
        </div>
        <p className="report-caption">
          {selected
            ? label(selected) + " · " + human(amount(selected, metric), metric)
            : "Select a bar to see its activities."}
        </p>
      </section>
      {selected && (
        <ActivityTable
          key={selected.oldest}
          rows={selected.items.map((a, day) => ({ ...a, day }))}
          dates={selected.items.map(dateOf)}
          open={(id) => {
            const a = selected.items.find((a) => a.id === id);
            if (a) open(a);
          }}
          mi={mi}
          feet={feet}
          search={false}
        />
      )}
      <div className="panels season-panels">
        <section>
          <div className="between report-top">
            <h2>
              Comparison{" "}
              <Info title="Comparison">
                Cumulative totals compare the same number of reporting periods from each start. The
                current season stops today. Missing values are excluded from totals.
              </Info>
            </h2>
            <div className="report-actions">
              {metricSwitch(compare, "compare")}
              {choices}
            </div>
          </div>
          <Notice source={reference} name="comparison data" />
          {reference.value && (
            <Comparison
              labels={Array.from({ length: count }, (_, i) => unit[0] + String(i + 1))}
              current={cumulative(items, compare, count).map(convert)}
              prior={cumulative(compareRows, compare, count).map(convert)}
              names={[active.name, peer.name]}
              format={(v) =>
                display(
                  v,
                  compare === "Moving time"
                    ? "h"
                    : compare === "Distance"
                      ? mi
                        ? "mi"
                        : "km"
                      : compare === "Elevation"
                        ? feet
                          ? "ft"
                          : "m"
                        : "",
                  ["Distance", "Moving time"].includes(compare) ? 1 : 0,
                )
              }
            />
          )}
        </section>
        <Types rows={current} mi={mi} />
      </div>
      <section>
        <div className="between report-top">
          <h2>
            {unit}s <span className="count">{items.length}</span>
          </h2>
          <ExportCsv
            name={"season-" + active.key}
            build={() =>
              csv([
                [
                  "label",
                  "start",
                  "end",
                  "count",
                  "distance_" + (mi ? "mi" : "km"),
                  "moving_seconds",
                  "climb_" + (feet ? "ft" : "m"),
                  "load",
                  "activities_with_load",
                ],
                ...items
                  .slice()
                  .reverse()
                  .map((g) => [
                    label(g),
                    g.oldest,
                    g.newest,
                    g.items.length,
                    g.report.distance.value == null
                      ? null
                      : (g.report.distance.value / metresPerUnit(mi)).toFixed(3),
                    Math.round(g.report.minutes * 60),
                    g.report.elevation.value == null
                      ? null
                      : heightUnits(g.report.elevation.value, feet).toFixed(1),
                    g.report.load,
                    g.report.measured,
                  ]),
              ])
            }
          />
        </div>
        <div className="table-scroll report-table">
          <table>
            <thead>
              <tr>
                <th>{unit}</th>
                <th>Activities</th>
                <th>Distance</th>
                <th>Moving</th>
                <th>Elevation</th>
                <th>Load</th>
              </tr>
            </thead>
            <tbody>
              {items
                .slice()
                .reverse()
                .map((g) => (
                  <tr key={g.oldest}>
                    <td>
                      <button
                        className="text-button"
                        type="button"
                        onClick={() => choose(g)}
                        aria-pressed={g === selected}
                      >
                        {label(g)}
                      </button>
                    </td>
                    <td>{g.items.length}</td>
                    <td>{distance(g.report.distance.value, mi)}</td>
                    <td>{duration(g.report.minutes)}</td>
                    <td>{elevation(g.report.elevation.value, feet)}</td>
                    <td>{display(g.report.load)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
