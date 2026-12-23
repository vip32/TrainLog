import { useEffect, useState } from "react";
import { calendarItems, dateOf, earlier, later } from "../domain/calendar";
import { methods } from "../domain/evidence";
import { shiftDay } from "../domain/fitness";
import { assess } from "../domain/guidance";
import { display, Info } from "../ui/elements";
import type { Sharing } from "./CalendarReview";
import { Adaptive } from "./PlanReview";
import { bounds, fullDay, Notice, type PageProps, useRead } from "./reporting";
export function Guidance({
  props,
  inspect,
  sharing,
}: {
  props: PageProps;
  inspect?: () => void;
  sharing?: Sharing;
}) {
  const { session, view, update } = props;
  const { today } = props.week;
  const start = shiftDay(today, -35);
  const { oldest, newest } = props.week;
  const result = useRead(props, today + oldest + newest, async (signal, force) => {
    const history = session.history;
    // The visible range already has an authoritative snapshot. Never overwrite it
    // with an overlapping history request, especially during stale-cache recovery.
    const extra = [
      { oldest: start, newest: earlier(today, shiftDay(oldest, -1)) },
      { oldest: later(start, shiftDay(newest, 1)), newest: today },
    ].filter((r) => r.oldest <= r.newest);
    const records = await Promise.all(extra.map((range) => history.records(range, signal, force)));
    const daily = await history.wellness(start, today, signal, force);
    const calendar = await history
      .calendar(
        "events",
        { oldest: shiftDay(today, -365), newest: shiftDay(today, sharing ? 14 : 7) },
        signal,
        force,
      )
      .catch((error) => {
        if (signal.aborted || session.classify(error).kind === "denied") throw error;
        return null;
      });
    return {
      value: {
        activities: records.flatMap((r) => r.value),
        readings: daily.readings,
        calendar: calendar ? calendarItems(calendar.value) : null,
        checkedAt: Math.min(
          props.checked,
          daily.checkedAt,
          ...records.map((r) => r.checkedAt ?? 0),
        ),
      },
      partial: records.some((r) => r.partial) || !!daily.unavailable || !!calendar?.partial,
      stale: records.some((r) => r.stale) || !!daily.stale || !!calendar?.stale,
    };
  });
  const expiry = (result.value?.checkedAt ?? 0) + 3600000;
  const [expired, setExpired] = useState(0);
  useEffect(() => {
    if (expiry <= Date.now()) return;
    const timer = window.setTimeout(() => setExpired(expiry), expiry - Date.now());
    return () => window.clearTimeout(timer);
  }, [expiry]);
  if (!result.value) return <Notice source={result} name="training guidance" />;
  const stale =
    result.stale || result.failed || result.pending || expired === expiry || Date.now() >= expiry;
  const model = assess({
    ...result.value,
    activities: [...result.value.activities, ...props.activities],
    today,
    partial: !!result.partial || props.partial,
    stale: !!stale,
  });
  const guidance = (
    <section className="guidance">
      <div className="between">
        <h2>
          Today · {model.readiness}{" "}
          <Info title="Training guidance">
            These training log rules summarize recent patterns. They consider all sports, today’s
            form and fatigue check-in, recent sleep and resting heart rate when recorded, calendar
            phases and zone coverage. The reference is the median of the four seven-day blocks
            before the latest seven complete days. A suggested increase is capped at 5% above the
            lower of recent and usual load. This is a planning limit.
          </Info>
        </h2>
        <span className="pill">All sports · {fullDay(today)}</span>
      </div>
      <div className="guidance-lead">
        <div>
          <strong>{model.title}</strong>
          <p>{model.reasons[0]}</p>
        </div>
        {!sharing && model.range && (
          <div>
            <strong>{model.range.join("–")}</strong>
            <small>Next 7 days · load</small>
          </div>
        )}
      </div>
      <div className="between">
        <small>
          Last 7 days · {display(model.recent)} load　 Usual · {display(model.baseline)}　 Form ·{" "}
          {display(model.form, "", 1)}　 Confidence · {model.confidence}
        </small>
        {inspect && (
          <button type="button" className="text-button" onClick={inspect}>
            See evidence →
          </button>
        )}
      </div>
      {!inspect && (
        <>
          {model.reasons.length > 1 && (
            <ul>
              {model.reasons.slice(1).map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}
          <div className="between">
            <h3>Progression</h3>
            <button
              className="text-button"
              type="button"
              aria-pressed={!!view.assessment}
              onClick={() => update({ assessment: !view.assessment })}
            >
              {view.assessment ? "Show classic metrics" : "Show combined assessment"}
            </button>
          </div>
          <p>
            Fitness {display(model.now?.fitness)} · Fatigue {display(model.now?.fatigue)} · 28-day
            fitness change {display(model.change, "", 1)}
          </p>
          {view.assessment && (
            <div className="plan-row">
              <span>
                Fatigue check-in <b>{display(model.checkin)} / 5</b>
              </span>
              <span>
                Resting HR{" "}
                <b>
                  {display(model.now?.restingHR)} vs {display(model.pulse, "bpm")}
                </b>
              </span>
              <span>
                Sleep{" "}
                <b>
                  {display(model.now?.sleep ? model.now.sleep / 3600 : null, "h", 1)} vs{" "}
                  {display(model.sleep ? model.sleep / 3600 : null, "h", 1)}
                </b>
              </span>
              <span>
                HR Z1–Z2 <b>{display(model.zones.easyPercent, "%", 1)}</b> ·{" "}
                {display(model.zones.coverage, "%", 1)} coverage
              </span>
            </div>
          )}
          <p>
            7 days ago · Fitness {display(model.last?.fitness)} · Fatigue{" "}
            {display(model.last?.fatigue)}. 28 days ago · Fitness {display(model.month?.fitness)}.
          </p>
          {model.protectedPhase && (
            <p>
              {model.protectedPhase.name} ·{" "}
              {bounds(model.protectedPhase.start, model.protectedPhase.end)}
            </p>
          )}
          <details>
            <summary>Load evidence · 5 complete blocks</summary>
            {model.weeks.map((w) => (
              <div key={w.oldest} className="plan-row">
                <div>
                  <b>{bounds(w.oldest, w.newest)}</b>
                  {w.rows.map((a) => (
                    <div key={a.id}>
                      <button className="text-button" type="button" onClick={() => props.open(a)}>
                        {fullDay(dateOf(a))} · {a.name}
                      </button>{" "}
                      · {display(a.load)}
                    </div>
                  ))}
                </div>
                <b>{display(w.load)} load</b>
              </div>
            ))}
            <small>
              Today’s {display(model.todayLoad)} load is outside the completed blocks. Resting HR
              and sleep use up to 28 previous days with at least seven observations. Method{" "}
              {methods.guidance}.
            </small>
          </details>
        </>
      )}
    </section>
  );
  return (
    <>
      {guidance}
      {sharing && (
        <Adaptive
          model={model}
          items={result.value.calendar ?? []}
          props={props}
          sharing={sharing}
        />
      )}
    </>
  );
}
