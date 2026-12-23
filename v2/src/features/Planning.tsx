import { useState } from "react";
import {
  attainment,
  type CalendarItem,
  calendarItems,
  draftWeeks,
  planWeeks,
  weekStart,
} from "../domain/calendar";
import { shiftDay } from "../domain/fitness";
import { display, duration, Info, Modal } from "../ui/elements";
import { bounds, fullDay, Notice, type PageProps, useRead } from "./reporting";
import { distance } from "./units";
export function useCalendar(props: PageProps) {
  const { week, session } = props;
  const oldest = shiftDay(weekStart(week.oldest), -365),
    newest = shiftDay(week.newest, 90);
  const result = useRead(props, oldest + newest, (signal, force) =>
    session.history.calendar("events", { oldest, newest }, signal, force),
  );
  const items = calendarItems(result.value ?? []).filter(
    (e) =>
      e.sport === "All" ||
      !props.view.sport ||
      props.view.sport === "All" ||
      e.sport === props.view.sport,
  );
  return { ...result, items };
}
export function Planning(props: PageProps) {
  const { week, view, activities, partial } = props;
  const cal = useCalendar(props);
  const mi = view.units === "mi";
  const [draft, setDraft] = useState(false);
  const weeks = planWeeks(week, cal.items, activities, view.sport ?? "All");
  const active = cal.items.filter((e) => e.start <= week.newest && e.end >= week.oldest);
  const phases = cal.items.filter((e) => e.phase && e.end >= week.oldest);
  const events = active.filter(
    (e) =>
      ["WORKOUT", "RACE_A", "RACE_B", "RACE_C", "PLAN", "RACE"].includes(e.category) && !e.phase,
  );
  const targets = weeks.flatMap((w) => w.targets);
  const goals = (e: CalendarItem) =>
    [
      e.minutes ? duration(e.minutes) : "",
      e.distance ? distance(e.distance, mi) : "",
      e.load ? display(e.load) + " load" : "",
      ...Object.entries(e.easy).map(([k, v]) => k.toUpperCase() + " Z1–Z2 " + v + "%"),
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <>
      <div className="between report-top">
        <strong>{week.label}</strong>
        <span className="pill">Read only</span>
      </div>
      <Notice source={cal} name="calendar entries" />
      {cal.value && (
        <>
          <section>
            <div className="between report-top">
              <h2>
                Training phases{" "}
                <Info title="Training phases">
                  Optional calendar phases overlapping this period or starting in the next 90 days.
                  Weekly values on a phase are guidance and do not create targets.
                </Info>
              </h2>
              <button type="button" onClick={() => setDraft(true)}>
                Preview a plan
              </button>
            </div>
            {phases.length ? (
              phases.map((e) => (
                <div className="plan-row" key={e.id}>
                  <div>
                    <strong>{e.phase}</strong>
                    <small>
                      {bounds(e.start, e.end)} · {e.sport === "All" ? "All sports" : e.sport}
                    </small>
                  </div>
                  <div>
                    {goals(e)}
                    {e.locked && " · Protected"}
                  </div>
                  <span className="pill">{e.start > week.newest ? "Upcoming" : "In period"}</span>
                </div>
              ))
            ) : (
              <p>
                No phases in this period or the following 90 days. Weekly targets work
                independently.
              </p>
            )}
          </section>
          <section>
            <div className="between report-top">
              <h2>
                Weekly targets{" "}
                <Info title="Weekly targets">
                  Calendar targets cover Monday to Sunday. The table shows each full target. A
                  partial period uses an estimate based on overlapping days. Only activities in the
                  targeted sport and dates count toward progress. Duplicate targets are excluded.
                </Info>
              </h2>
              <span className="count">{targets.length}</span>
            </div>
            <div className="table-scroll report-table">
              <table>
                <thead>
                  <tr>
                    <th>Week starting</th>
                    <th>Sport</th>
                    <th>Moving time</th>
                    <th>Distance</th>
                    <th>Load</th>
                    <th>Easy time</th>
                  </tr>
                </thead>
                <tbody>
                  {weeks.flatMap((w) =>
                    w.targets.length
                      ? w.targets.map((e) => {
                          const note = cal.items.find(
                            (n) =>
                              n.category === "NOTE" &&
                              n.sport === e.sport &&
                              n.start === w.start &&
                              !n.phase &&
                              Object.keys(n.easy).length,
                          );
                          const phase = phases.find(
                            (n) =>
                              n.start <= w.start &&
                              n.end >= w.start &&
                              (n.sport === e.sport || n.sport === "All"),
                          );
                          const easy = { ...phase?.easy, ...note?.easy };
                          return (
                            <tr key={e.id}>
                              <td>
                                {fullDay(w.start)}
                                {w.partial ? " *" : ""}
                                {w.duplicates ? " · Conflict" : ""}
                                {e.locked ? " · Protected" : ""}
                              </td>
                              <td>{e.sport}</td>
                              <td>{e.minutes ? duration(e.minutes) : "—"}</td>
                              <td>{e.distance ? distance(e.distance, mi) : "—"}</td>
                              <td>{display(e.load || null)}</td>
                              <td>
                                {Object.entries(easy)
                                  .map(([k, v]) => k.toUpperCase() + " " + v + "%")
                                  .join(" · ") || "—"}
                              </td>
                            </tr>
                          );
                        })
                      : [
                          <tr key={w.start}>
                            <td>{fullDay(w.start)}</td>
                            <td colSpan={5}>No weekly target</td>
                          </tr>,
                        ],
                  )}
                </tbody>
              </table>
            </div>
            {weeks.some((w) => w.partial) && (
              <p className="report-caption">
                * Only part of this calendar week falls in the selected period.
              </p>
            )}
            {weeks.some((w) => w.duplicates) && (
              <p role="status">
                Multiple targets for the same sport and week. Conflicting weeks are excluded from
                progress.
              </p>
            )}
          </section>
          <div className="report-grid">
            <TargetProgress weeks={weeks} mi={mi} partial={partial || cal.stale} />
            <section>
              <h2>
                Calendar <span className="count">{events.length}</span>
              </h2>
              {events.length ? (
                events.map((e) => {
                  const done = activities.find((a) => a.paired === e.id);
                  return (
                    <div className="plan-row" key={e.id}>
                      <div>
                        <strong>{e.name}</strong>
                        <small>
                          {fullDay(e.start)} · {e.sport} · {goals(e)}
                        </small>
                      </div>
                      {done ? (
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => props.open(done)}
                        >
                          Completed
                        </button>
                      ) : (
                        <span className="pill">{e.category.replaceAll("_", " ")}</span>
                      )}
                    </div>
                  );
                })
              ) : (
                <p>No workouts or events scheduled in this period.</p>
              )}
            </section>
          </div>
          {draft && <Preview props={props} close={() => setDraft(false)} />}
        </>
      )}
    </>
  );
}
function Preview({ props, close }: { props: PageProps; close: () => void }) {
  const mi = props.view.units === "mi";
  const [sport, choose] = useState<"Cycling" | "Running">(
    props.view.sport === "Running" ? "Running" : (props.view.enabled ?? "Cycling"),
  );
  const [start, date] = useState(weekStart(props.week.oldest));
  const [count, weeks] = useState(1);
  const [phase, label] = useState("");
  const [minutes, time] = useState(0),
    [distanceValue, km] = useState(0),
    [load, points] = useState(0);
  let error = "",
    dates: string[] = [];
  const values = { minutes, load, distance: Math.round(distanceValue * (mi ? 1609.344 : 1000)) };
  const phaseOnly = !!phase.trim() && !minutes && !load && !distanceValue;
  try {
    dates = draftWeeks(start, count, values, [], sport, phaseOnly).map((r) => r.date);
  } catch (e) {
    error = (e as Error).message;
  }
  const end = dates.length ? shiftDay(dates.at(-1) ?? start, 6) : start;
  const live = useRead(props, error ? null : start + end, (signal) =>
    props.session.history.calendar(
      "events",
      { oldest: shiftDay(start, -365), newest: end },
      signal,
      true,
    ),
  );
  const events = calendarItems(live.value ?? []);
  const rows = error || phaseOnly ? [] : draftWeeks(start, count, values, events, sport);
  return (
    <Modal title="Preview a plan" close={close} wide>
      <p>This draft stays in this dialog. Nothing will be saved or sent to your calendar.</p>
      <div className="settings-grid">
        <label>
          Sport
          <select value={sport} onChange={(e) => choose(e.target.value as typeof sport)}>
            {["Cycling", "Running"]
              .filter((s) => !props.view.enabled || s === props.view.enabled)
              .map((s) => (
                <option key={s}>{s}</option>
              ))}
          </select>
        </label>
        <label>
          Phase name (optional)
          <input maxLength={60} value={phase} onChange={(e) => label(e.target.value)} />
        </label>
        <label>
          First Monday
          <input type="date" value={start} onChange={(e) => date(e.target.value)} />
        </label>
        <label>
          Weeks
          <input
            type="number"
            min={1}
            max={52}
            value={count || ""}
            onChange={(e) => weeks(Number(e.target.value))}
          />
        </label>
        <label>
          Minutes per week
          <input
            type="number"
            min={0}
            value={minutes || ""}
            onChange={(e) => time(Number(e.target.value))}
          />
        </label>
        <label>
          Distance per week ({mi ? "mi" : "km"})
          <input
            type="number"
            min={0}
            value={distanceValue || ""}
            onChange={(e) => km(Number(e.target.value))}
          />
        </label>
        <label>
          Load per week
          <input
            type="number"
            min={0}
            value={load || ""}
            onChange={(e) => points(Number(e.target.value))}
          />
        </label>
      </div>
      {error ? (
        <p role="status">{error}</p>
      ) : (
        <>
          <h3>
            {phase.trim() || "Weekly targets"} · {bounds(start, end)}
          </h3>
          <Notice name="existing targets" source={live} />
          {live.value && (
            <>
              {phase.trim() &&
                events.some(
                  (e) =>
                    e.phase &&
                    e.end >= start &&
                    e.start <= end &&
                    (e.sport === "All" || e.sport === sport),
                ) && <p role="status">Another phase overlaps these dates.</p>}
              {rows.map((r) => (
                <div className="plan-row" key={r.date}>
                  <b>{fullDay(r.date)}</b>
                  <span>
                    {[
                      r.minutes ? duration(r.minutes) : "",
                      r.distance ? distance(r.distance, mi) : "",
                      r.load ? r.load + " load" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="pill">{r.action}</span>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </Modal>
  );
}
export function TargetProgress({
  weeks,
  mi,
  partial,
}: {
  weeks: ReturnType<typeof planWeeks>;
  mi: boolean;
  partial: boolean;
}) {
  return (
    <section>
      <h2>Target progress</h2>
      {(["minutes", "distance", "load"] as const).map((key, i) => {
        const {
          total,
          done: observed,
          covered,
          period,
          percent,
          estimated,
        } = attainment(weeks, key);
        const done = partial ? null : observed;
        const fmt = (n: number | null) =>
          n == null
            ? "—"
            : key === "minutes"
              ? duration(n)
              : key === "distance"
                ? distance(n, mi)
                : display(n);
        return (
          <div key={key} className="goal-line">
            <div className="between">
              <strong>{["Moving time", "Distance", "Training load"][i]}</strong>
              <span>
                {total ? fmt(done) + " / " + fmt(total) + (estimated ? " est." : "") : "No target"}
              </span>
            </div>
            {total > 0 && done != null && (
              <progress aria-label={key + " progress"} value={Math.min(done, total)} max={total} />
            )}
            {total > 0 && (
              <small>
                {done != null ? display(percent, "%", 1) + " · " : ""}
                {covered}/{weeks.length} weeks targeted · Period {fmt(period)}
              </small>
            )}
          </div>
        );
      })}
      <small>
        Only targeted sports and dates count. Dated workouts are counted first. Estimates spread the
        balance over unallocated days.
      </small>
    </section>
  );
}
