import { useEffect, useMemo, useRef, useState } from "react";
import type { Connection, Wellness } from "../application/connection";
import { bands, fitnessDays, shiftDay } from "../domain/fitness";
import type { Activity } from "../domain/week";
import { dayText, display, duration, Icon, Info, Stat } from "../ui/elements";
import { scale, Trace } from "../ui/Trace";

export function Fitness({
  dates,
  activities,
  session,
  exit,
  checked,
  refresh,
  open,
  partial,
}: {
  dates: string[];
  activities: Activity[];
  session: Connection;
  exit: (expired: boolean) => Promise<void>;
  checked: number;
  refresh: number;
  open: (id: string) => void;
  partial: boolean;
}) {
  const [result, setResult] = useState<Wellness>();
  const [failed, setFailed] = useState(false);
  const [index, select] = useState(dates.length - 1);
  const first = dates[0] ?? "",
    last = dates.at(-1) ?? "";
  const previous = useRef(refresh);
  useEffect(() => {
    if (!checked) return;
    const controller = new AbortController();
    const force = previous.current !== refresh;
    previous.current = refresh;
    session.history
      .wellness(shiftDay(first, -1), last, controller.signal, force)
      .then((snapshot) => {
        if (controller.signal.aborted) return;
        setResult(snapshot);
        setFailed(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (session.classify(error).kind === "denied") void exit(true);
        else setFailed(true);
      });
    return () => controller.abort();
  }, [first, last, checked, session, exit, refresh]);
  const days = useMemo(
    () => fitnessDays(dates, result?.readings ?? [], activities),
    [dates, result, activities],
  );
  const day = days[index] ?? days.at(-1);
  if (!day) return null;
  const ctl = days.map((d) => d.fitness),
    atl = days.map((d) => d.fatigue),
    forms = days.map((d) => d.form);
  const loadScale = scale([ctl, atl], [0, 40]);
  const formScale = scale([forms, [-33, 23]]);
  const pos = (n: number) => ((formScale.high - n) / (formScale.high - formScale.low)) * 100;
  const current = `${(index / (days.length - 1)) * 100}%`;
  const readings = days.filter((d) => d.form != null).length;
  const explanation = (
    <>
      <p>
        Form is fitness minus fatigue. We use both readings before rounding, so subtracting the
        displayed numbers can give a slightly different result. The bands describe training load
        across all sports. A score alone cannot tell you how recovered you feel.
      </p>
      {bands.map((b) => (
        <p key={b.label}>
          <b style={{ color: b.color }}>{b.label}</b> · {b.description}
        </p>
      ))}
    </>
  );
  return (
    <>
      {result?.unavailable ? (
        <p role="status">Wellness access unavailable. You can still inspect daily activities.</p>
      ) : failed || result?.stale ? (
        <p role="status">
          Couldn’t refresh wellness.
          {result && ` Showing readings checked ${new Date(result.checkedAt).toLocaleString()}.`}
        </p>
      ) : !result ? (
        <p role="status">Loading fitness…</p>
      ) : null}
      <dl className="stats">
        <Stat icon="fitness" title="Fitness" value={display(day.fitness)} note="42-day load · CTL">
          Long-term training load reported for {dayText(day.date)} across all sports. Your reporting
          period does not change this calculation.
        </Stat>
        <Stat icon="fatigue" title="Fatigue" value={display(day.fatigue)} note="7-day load · ATL">
          Short-term training load reported for {dayText(day.date)}. It responds more quickly to
          recent activities than fitness.
        </Stat>
        <Stat icon="form" title="Form" value={display(day.form)} note="Fitness − fatigue">
          {explanation}
        </Stat>
        <Stat
          icon="zone"
          title="Form zone"
          value={<span style={{ color: day.zone?.color }}>{day.zone?.label ?? "—"}</span>}
          note={day.zone?.description ?? "No form reading"}
        >
          {explanation}
        </Stat>
      </dl>
      <section className="fitness-panel">
        <div className="between">
          <h2>
            Training load{" "}
            <Info title="Training load chart">
              <p>
                The solid blue line shows fitness and the dashed purple line shows fatigue. Dots
                mark activity days. Hollow dots mark activities without a fatigue reading. Gaps are
                missing readings.
              </p>
              {explanation}
            </Info>
          </h2>
          <small>
            {readings} of {days.length} days with both readings
          </small>
        </div>
        <div className="legend">
          <span>Fitness</span>
          <span>Fatigue</span>
          <span>Form</span>
        </div>
        <div className="plot-area">
          <div className="load-plot">
            {[0, 1, 2, 3, 4].map((t) => (
              <small key={t} style={{ top: `${t * 25}%` }}>
                {display(loadScale.high - ((loadScale.high - loadScale.low) * t) / 4, "", 1)}
              </small>
            ))}
            <Trace values={ctl} range={loadScale} color="var(--blue)" />
            <Trace
              values={atl}
              range={loadScale}
              color="var(--purple)"
              dash
              markers={days.map((d) => !!d.activities.length)}
            />
          </div>
          <div className="form-plot">
            {bands.map((band, i) => {
              const start = i ? pos(bands[i - 1]?.min ?? 20) : 0;
              const end = i === bands.length - 1 ? 100 : pos(band.min);
              return (
                <div
                  key={band.label}
                  className="band"
                  style={{ top: `${start}%`, height: `${end - start}%`, color: band.color }}
                >
                  <span>{band.label}</span>
                </div>
              );
            })}
            <Trace values={forms} range={formScale} color="var(--green)" />
          </div>
          <div className="cursor-line" style={{ left: current }} />
          <input
            aria-label="Inspect fitness day"
            type="range"
            min="0"
            max={days.length - 1}
            value={index}
            aria-valuetext={`${day.date}, fitness ${display(day.fitness)}, fatigue ${display(day.fatigue)}, form ${display(day.form)}`}
            onChange={(event) => select(event.currentTarget.valueAsNumber)}
            onPointerMove={(event) => {
              if (event.pointerType === "mouse") {
                const bounds = event.currentTarget.getBoundingClientRect();
                select(
                  Math.max(
                    0,
                    Math.min(
                      days.length - 1,
                      Math.round(
                        ((event.clientX - bounds.left) / bounds.width) * (days.length - 1),
                      ),
                    ),
                  ),
                );
              }
            }}
          />
        </div>
        <div className="between axis">
          {[0, 0.25, 0.5, 0.75, 1].map((n) => (
            <small key={n}>{dayText(dates[Math.round(n * (dates.length - 1))] ?? first)}</small>
          ))}
        </div>
        <div className="between inspection">
          <div className="day-step">
            <button
              type="button"
              className="plain"
              aria-label="Previous day"
              disabled={!index}
              onClick={() => select(index - 1)}
            >
              <Icon name="prev" />
            </button>
            <b>
              {dayText(day.date)} {day.date.slice(0, 4)}
            </b>
            <button
              type="button"
              className="plain"
              aria-label="Next day"
              disabled={index >= days.length - 1}
              onClick={() => select(index + 1)}
            >
              <Icon name="next" />
            </button>
          </div>
          <span>
            Fatigue change · {day.change != null && day.change > 0 ? "+" : ""}
            {display(day.change, "", 1)}
          </span>
        </div>
        {day.activities.map((a) => (
          <button type="button" key={a.id} onClick={() => open(a.id)} className="contributor">
            <b>{a.name}</b>{" "}
            <span>
              {a.sport} · {duration(a.minutes)} · Load {display(a.load)}
            </span>
            <Icon name="next" />
          </button>
        ))}
        {!day.activities.length && (
          <small>
            {partial ? "Activity coverage is incomplete." : "No activities recorded for this day."}
          </small>
        )}
        <small>
          Inspect a day by hovering, tapping or using the arrow keys. Fatigue change includes the
          effect of prior days.
        </small>
      </section>
    </>
  );
}
