import type { WeekReport } from "../application/week";

const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const time = (value: number) => {
  const minutes = Math.round(value);
  if (value > 0 && minutes === 0) return "<1m";
  return minutes < 60
    ? `${minutes}m`
    : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
};
export function Header({ label }: { label: string }) {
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
        <span>{label}</span>
      </div>
    </header>
  );
}
export function TrainingWeek({
  report: w,
  open,
}: {
  report: WeekReport;
  open?: (id: string) => void;
}) {
  const max = Math.max(1, ...w.days);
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
      <div className="panels">
        <section>
          <h2>Daily duration</h2>
          <ol className="bars">
            {labels.map((label, i) => {
              const minutes = w.days[i] ?? 0;
              return (
                <li key={label}>
                  <div className="bar" style={{ height: (minutes / max) * 150 }}>
                    <span>{minutes ? time(minutes) : "—"}</span>
                  </div>
                  {label}
                </li>
              );
            })}
          </ol>
        </section>
        <section>
          <h2>Activities</h2>
          {!w.activities.length && <p>No activities to show for this week.</p>}
          <ul>
            {w.activities.map((a) => (
              <li key={a.id}>
                <span>{labels[a.day]}</span>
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
                  <small>{a.sport}</small>
                </div>
                <b>{time(a.minutes)}</b>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
