import { type ReactNode, useState } from "react";
import type { WeekReport } from "../application/week";

const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const time = (value: number) => {
  const minutes = Math.round(value);
  if (value > 0 && minutes === 0) return "<1m";
  return minutes < 60
    ? `${minutes}m`
    : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
};
export function Header({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <header>
      <div className="wrap">
        <strong>
          <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="9" fill="currentColor" />
            <path
              d="M5 17h6l4-9 4 16 3-9h5"
              fill="none"
              stroke="#09211e"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </svg>
          TrainLog
        </strong>
        {children}
        <span>{label}</span>
      </div>
    </header>
  );
}
export function TrainingWeek({
  report: w,
  open,
  dates,
  listOnly = false,
}: {
  report: WeekReport;
  dates?: string[];
  listOnly?: boolean;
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
  return (
    <>
      <dl>
        {[
          ["Moving time", time(w.minutes)],
          ["Activities", w.activities.length],
          ["Training load", w.load ?? "—"],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {w.measured < w.activities.length && (
        <p>
          Load available for {w.measured} of {w.activities.length} activities.
        </p>
      )}
      <div className={listOnly ? "list-only" : dense ? "panels extended" : "panels"}>
        {!listOnly && (
          <section>
            <h2>Daily duration</h2>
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
        )}
        <section>
          <h2>Activities</h2>
          {!w.activities.length && <p>No activities to show for this period.</p>}
          <ul>
            {w.activities.map((a) => (
              <li key={a.id}>
                <span>{dense ? dayLabel(a.day) : ticks[a.day]}</span>
                <div>
                  {open ? (
                    <button
                      className="cache-toggle activity-link"
                      type="button"
                      onClick={() => open(a.id)}
                    >
                      {a.name}
                    </button>
                  ) : (
                    a.name
                  )}
                  <small>
                    {a.sport}
                    {a.discipline && a.discipline !== a.sport ? ` · ${a.discipline}` : ""}
                  </small>
                </div>
                <b>
                  {time(a.minutes)}
                  {a.distanceMetres != null && (
                    <small>{(a.distanceMetres / 1000).toFixed(1)} km</small>
                  )}
                </b>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
