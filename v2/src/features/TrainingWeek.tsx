import { Fragment, type ReactNode, useState } from "react";
import { layoutOf, type WeekReport, type Widget } from "../application/week";
import { activityCsv } from "../domain/evidence";
import type { Activity } from "../domain/week";
import { dayText, display, Icon, Info, Stat, duration as time } from "../ui/elements";
import { ExportCsv } from "./DisplayTools";
import { ProfileChart } from "./ProfileChart";
import { distance, elevation } from "./units";

const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function Header({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <header>
      <div className="wrap">
        <strong>
          <svg width="40" height="32" viewBox="0 0 42 32" fill="none" aria-hidden="true">
            <path
              d="M1 27 15 4h7L8 27zm12 0L27 4h3l12 23H24l3.5-6h5L28 13l-8 14z"
              fill="currentColor"
            />
          </svg>
          TrainLog
        </strong>
        {children}
        {label && <span>{label}</span>}
      </div>
    </header>
  );
}
export function Types({ rows, mi }: { rows: readonly Activity[]; mi: boolean }) {
  const totals = new Map<string, number>();
  const recorded = new Set<string>();
  const byDistance = rows.some((a) => (a.distanceMetres ?? 0) > 0);
  for (const a of rows) {
    const type = a.sport === "Running" ? a.sport : (a.discipline ?? a.sport);
    if (!byDistance || (a.distanceMetres != null && a.distanceMetres >= 0)) recorded.add(type);
    totals.set(
      type,
      (totals.get(type) ?? 0) + (byDistance ? Math.max(0, a.distanceMetres ?? 0) : a.minutes),
    );
  }
  const total = [...totals.values()].reduce((a, b) => a + b, 0);
  const colors = ["#0b8669", "#ff9558", "#608dd2", "var(--purple)", "var(--gold)", "var(--red)"];
  let offset = 0;
  const parts = [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, n], i) => {
      const start = offset;
      offset += total ? (n / total) * 100 : 0;
      const color = colors[i % colors.length];
      return { label, n, color, slice: `${color} ${start}% ${offset}%` };
    });
  return (
    <section>
      <div className="between">
        <h2>
          Types{" "}
          <Info title="Activity types">
            Activities are grouped by discipline. Shares use recorded distance when available,
            otherwise moving time. The centre counts all activities.
          </Info>
        </h2>
        <small>By {byDistance ? "distance" : "time"}</small>
      </div>
      <div className="types">
        <div
          className="donut"
          style={{
            background: total
              ? `conic-gradient(${parts.map((p) => p.slice).join(",")})`
              : "var(--border)",
          }}
        >
          <b>
            {rows.length}
            <small>{rows.length === 1 ? "activity" : "activities"}</small>
          </b>
        </div>
        <div>
          {parts.map((p) => (
            <div key={p.label} className="mix">
              <i style={{ background: p.color }} />
              {p.label}
              <b>{byDistance ? distance(recorded.has(p.label) ? p.n : null, mi) : time(p.n)}</b>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
type SortKey =
  | "start"
  | "name"
  | "profile"
  | "distanceMetres"
  | "minutes"
  | "elevation"
  | "watts"
  | "heartRate"
  | "load";
const columns: [SortKey, string][] = [
  ["start", "Date"],
  ["name", "Activity"],
  ["profile", "Chart"],
  ["distanceMetres", "Distance"],
  ["minutes", "Moving"],
  ["elevation", "Elevation"],
  ["watts", "Power"],
  ["heartRate", "Heart rate"],
  ["load", "Load"],
];
export function ActivityTable({
  rows,
  dates,
  mi,
  feet = mi,
  open,
  search,
  fahrenheit = false,
}: {
  fahrenheit?: boolean;
  rows: readonly Activity[];
  dates: string[];
  mi: boolean;
  feet?: boolean;
  open?: (id: string) => void;
  search: boolean;
}) {
  const [type, setType] = useState("");
  const [signal, setSignal] = useState("");
  const types = [...new Set(rows.map((a) => a.discipline ?? a.sport))].sort();
  const [query, filter] = useState("");
  const [{ key, desc }, sort] = useState<{ key: SortKey; desc: boolean }>({
    key: "start",
    desc: true,
  });
  const visible = rows
    .filter(
      (a) =>
        !search ||
        ((!type || (a.discipline ?? a.sport) === type) &&
          (!signal ||
            (signal === "power"
              ? a.watts != null
              : signal === "hr"
                ? a.heartRate != null
                : signal === "missing"
                  ? a.load == null
                  : a.indoor)) &&
          [a.name, a.sport, a.discipline]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase())),
    )
    .sort((a, b) => {
      const field = (a: Activity) =>
        key === "start" ? (a.start ?? dates[a.day]) : key === "profile" ? a.profile?.peak : a[key];
      const x = field(a),
        y = field(b);
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      return (
        (desc ? -1 : 1) *
        (typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y)))
      );
    });
  return (
    <section className="records">
      <div className="between">
        <h2>
          {search ? "All activities" : "Activities"} <span className="count">{visible.length}</span>
        </h2>
        {search && (
          <div className="activity-filters">
            <input
              type="search"
              aria-label="Search activities"
              placeholder="Search activities"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
            <select
              aria-label="Activity type"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">All types</option>
              {types.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <select
              aria-label="Activity filter"
              value={signal}
              onChange={(e) => setSignal(e.target.value)}
            >
              <option value="">All activities</option>
              <option value="power">With power</option>
              <option value="hr">With heart rate</option>
              <option value="missing">Missing load</option>
              <option value="indoor">Indoor</option>
            </select>
            <ExportCsv
              name={"activities-" + dates[0]}
              disabled={!visible.length}
              build={() => activityCsv(visible, mi, feet, fahrenheit)}
            />
          </div>
        )}
      </div>
      {!visible.length ? (
        <p>No activities to show for this {query ? "search" : "period"}.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {columns.map(([field, label]) => (
                  <th
                    key={field}
                    aria-sort={key !== field ? "none" : desc ? "descending" : "ascending"}
                  >
                    <button
                      type="button"
                      className="plain"
                      onClick={() =>
                        sort({ key: field, desc: key === field ? !desc : field !== "name" })
                      }
                    >
                      {label}
                      <Icon
                        size={14}
                        name={key === field ? (desc ? "descending" : "ascending") : "sort"}
                      />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((a) => (
                <tr key={a.id}>
                  <td>
                    {dayText(dates[a.day] ?? "")}
                    <small>{a.start?.slice(11, 16)}</small>
                  </td>
                  <td>
                    <div className="identity">
                      <span className="badge">
                        <Icon
                          name={
                            a.sport === "Running"
                              ? "run"
                              : a.discipline === "Virtual"
                                ? "indoor"
                                : a.sport === "Cycling"
                                  ? "bike"
                                  : "form"
                          }
                        />
                      </span>
                      <div>
                        <button
                          type="button"
                          className="cache-toggle activity-link"
                          onClick={() => open?.(a.id)}
                        >
                          {a.name}
                        </button>
                        <small>
                          {a.sport}
                          {a.discipline ? ` · ${a.discipline}` : ""}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <ProfileChart profile={a.profile} />
                  </td>
                  <td>{distance(a.distanceMetres, mi)}</td>
                  <td>{time(a.minutes)}</td>
                  <td>{elevation(a.elevation, feet)}</td>
                  <td>{display(a.watts, "W")}</td>
                  <td>{display(a.heartRate, "bpm")}</td>
                  <td>{display(a.load)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
export function TrainingWeek({
  report: w,
  open,
  dates,
  listOnly = false,
  layout,
  slots,
  fahrenheit,
  mi = false,
  feet = mi,
}: {
  report: WeekReport;
  dates?: string[];
  listOnly?: boolean;
  layout?: string;
  fahrenheit?: boolean;
  slots?: Partial<Record<Widget, ReactNode>>;
  mi?: boolean;
  feet?: boolean;
  open?: (id: string) => void;
}) {
  const max = Math.max(1, ...w.days);
  const [picked, pick] = useState<number | null>(null);
  const dense = w.days.length > 7;
  const selected = picked ?? w.days.reduce((last, duration, i) => (duration > 0 ? i : last), 0);
  const day = selected < 0 || selected >= w.days.length ? 0 : selected;
  const dayLabel = (index: number) => {
    const date = dates?.[index];
    return date
      ? new Date(date).toLocaleDateString("en-GB", {
          timeZone: "UTC",
          weekday: "short",
          day: "numeric",
          month: "short",
        })
      : labels[index];
  };
  const dateFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" });
  const ticks =
    dates?.map((date) =>
      dates.length === 7 ? dateFormat.format(new Date(date)) : date.slice(8),
    ) ?? labels;
  const cards: Partial<Record<Widget, ReactNode>> = {
    ...slots,
    totals: <TotalCards w={w} mi={mi} feet={feet} />,
    daily: (
      <div className={dense ? "panels extended" : "panels"}>
        <section>
          <h2>
            Daily duration{" "}
            <Info title="Daily duration">
              Moving time per calendar day for the selected sport. Longer periods include a day
              selector.
            </Info>
          </h2>
          {dense && (
            <p className="picked-day">
              {dayLabel(day)} · {time(w.days[day] ?? 0)}
            </p>
          )}
          <div className="chart-scroll">
            <ol className="bars">
              {ticks.map((label, i) => {
                const minutes = w.days[i] ?? 0;
                return (
                  <li
                    key={label}
                    className={dense && i === day ? "picked" : undefined}
                    aria-label={`${dayLabel(i)} · ${time(minutes)}`}
                  >
                    <div className="bar" style={{ height: (minutes / max) * 150 }}>
                      {!dense && <span>{minutes ? time(minutes) : "—"}</span>}
                    </div>
                    <span className="tick">{label}</span>
                  </li>
                );
              })}
            </ol>
            {dense && (
              <input
                type="range"
                min="0"
                max={ticks.length - 1}
                value={day}
                aria-label="Inspect daily duration"
                aria-valuetext={`${dayLabel(day)} · ${time(w.days[day] ?? 0)}`}
                onChange={(e) => pick(e.currentTarget.valueAsNumber)}
              />
            )}
          </div>
        </section>
        <Types rows={w.activities} mi={mi} />
      </div>
    ),
    activities: dates ? (
      <ActivityTable
        dates={dates}
        rows={w.activities}
        open={open}
        search={listOnly}
        fahrenheit={fahrenheit}
        mi={mi}
        feet={feet}
      />
    ) : (
      <ul>
        {w.activities.map((a) => (
          <li key={a.id}>{a.name}</li>
        ))}
      </ul>
    ),
  };
  const order: Widget[] = listOnly ? ["totals", "activities"] : layoutOf(layout);
  return (
    <>
      {order.map((key) => (
        <Fragment key={key}>{cards[key]}</Fragment>
      ))}
    </>
  );
}
export function TotalCards({ w, mi, feet }: { w: WeekReport; mi: boolean; feet: boolean }) {
  const count = w.activities.length;
  const coverage = (n: number) => (count ? `${n} of ${count} recorded` : "No records");
  return (
    <dl className="stats">
      <Stat
        icon="distance"
        title="Distance"
        value={distance(w.distance.value, mi)}
        note={coverage(w.distance.measured)}
      >
        Sum of recorded activity distances. Missing distances are excluded.
      </Stat>
      <Stat
        icon="time"
        title="Moving time"
        value={time(w.minutes)}
        note={`${count} ${count === 1 ? "activity" : "activities"}`}
      >
        Total moving time in the selected sport and reporting period. Paused time is excluded.
      </Stat>
      <Stat
        icon="climb"
        title="Elevation gain"
        value={elevation(w.elevation.value, feet)}
        note={coverage(w.elevation.measured)}
      >
        Sum of recorded ascent. Activities without elevation do not add to the total.
      </Stat>
      <Stat icon="load" title="Training load" value={display(w.load)} note={coverage(w.measured)}>
        Sum of reported loads for this selection. An activity without a load is left out. A measured
        zero counts.
      </Stat>
    </dl>
  );
}
