import { useState } from "react";
import { adapt, type Sport } from "../domain/adaptation";
import { adherence, measures } from "../domain/adherence";
import { type CalendarItem, planWeeks } from "../domain/calendar";
import type { assess } from "../domain/guidance";
import { planValues } from "../domain/planChanges";
import { display, duration, Info } from "../ui/elements";
import { amendProposal } from "./CalendarEditor";
import { type Proposal, Review, type Sharing } from "./CalendarReview";
import { bounds, fullDay, type PageProps } from "./reporting";
import { distance } from "./units";

const labels = { minutes: "Moving time", distance: "Distance", load: "Training load" };
export function PlanReview({
  props,
  items,
  partial,
}: {
  props: PageProps;
  items: CalendarItem[];
  partial: boolean;
}) {
  const { week, activities, view } = props;
  const sport = view.sport ?? "All";
  const report = adherence(week, week.today, items, activities, sport);
  const fmt = (n: number | null, key: (typeof measures)[number]) =>
    n == null
      ? "—"
      : key === "minutes"
        ? duration(n)
        : key === "distance"
          ? distance(n, view.units === "mi")
          : display(n);
  const missed = planWeeks(week, items, activities, sport).flatMap((w) =>
    w.partial || w.end >= week.today || w.duplicates
      ? []
      : w.targets.flatMap((e) => {
          const row = planWeeks(w, [e], activities, sport)[0];
          if (!row) return [];
          return measures
            .filter((k) => row[k].total && row[k].done != null && row[k].done < row[k].total)
            .map((k) => ({ id: e.id + k, start: w.start, sport: e.sport, key: k, ...row[k] }));
        }),
  );
  const limited = report.recovery.filter((d) => d.complete);
  return (
    <div className="report-grid">
      <section>
        <h2>
          Training adherence{" "}
          <Info title="Training adherence">
            Planned totals include past workouts and any already linked today. Recorded totals
            include all activities in the selected sport and period so far. Only explicit links
            count as completed. A missing link alone cannot prove a missed session. Gaps indicate
            missing metrics. Individual workout steps are unavailable.
          </Info>
        </h2>
        {partial ? (
          <p>Refresh to finish the review. Some records are missing or out of date.</p>
        ) : (
          <>
            <div className="figure">
              {report.linked} linked{" "}
              <small>
                · {report.unlinked.length} unlinked · {report.upcoming} pending
              </small>
            </div>
            <div className="plan-row">
              <small>Volume</small>
              <small>Recorded / planned</small>
            </div>
            {report.volume.map((v) => (
              <div key={v.key} className="plan-row">
                <strong>{labels[v.key]}</strong>
                <span>
                  {fmt(v.actual, v.key)} / {fmt(v.planned, v.key)}
                </span>
              </div>
            ))}
            <small>
              {report.other.length} {report.other.length === 1 ? "activity" : "activities"} outside
              linked workouts
            </small>
            {report.unlinked.length > 0 && (
              <details>
                <summary>Past workouts without a link</summary>
                {report.unlinked.map((e) => (
                  <div key={e.id} className="plan-row">
                    <strong>{e.name}</strong>
                    <small>{fullDay(e.start)}</small>
                  </div>
                ))}
              </details>
            )}
            {!!missed.length && (
              <details open>
                <summary>Below target · completed weeks</summary>
                {missed.map((m) => (
                  <div className="plan-row" key={m.id}>
                    <div>
                      {m.sport} · {labels[m.key]}
                      <small>{fullDay(m.start)}</small>
                    </div>
                    <b>
                      {fmt(m.done, m.key)} / {fmt(m.total, m.key)}
                    </b>
                  </div>
                ))}
              </details>
            )}
          </>
        )}
      </section>
      <section>
        <h2>
          Intensity &amp; recovery{" "}
          <Info title="Intensity and recovery">
            Easy time is Z1–Z2 as a share of measured time. Workout targets take priority over
            weekly targets, then phases. Where targets exist, only covered activities count and the
            reference is weighted by measured seconds. Below 80% sensor coverage no conclusion is
            drawn. Rest and availability apply across sports. Blank days carry no rest prescription.
          </Info>
        </h2>
        {partial ? (
          <p>Waiting for complete data.</p>
        ) : (
          <>
            {!report.zones.length && <p>No cycling or running activity in this period yet.</p>}
            {report.zones.map((z) => {
              const gap =
                z.target != null && z.easyPercent != null && (z.coverage ?? 0) >= 80
                  ? z.easyPercent - z.target
                  : null;
              return (
                <div key={z.key} className="goal-line">
                  <div className="between">
                    <strong>
                      {{ hr: "Heart rate", power: "Power", pace: "Pace" }[z.key]} Z1–Z2
                    </strong>
                    <span>
                      {display(z.easyPercent, "%", 1)}
                      {z.target != null && ` / ${display(z.target, "%", 1)}`}
                    </span>
                  </div>
                  {z.easyPercent != null && (
                    <progress value={z.easyPercent} max={100} aria-label={`${z.key} easy time`} />
                  )}
                  <small>
                    {display(z.coverage, "%", 1)} coverage · {z.rows}/{z.total} activities ·{" "}
                    {z.conflict
                      ? "Conflicting goals"
                      : gap != null
                        ? Math.abs(gap) < 0.05
                          ? "On target"
                          : display(Math.abs(gap), "", 1) +
                            " pp " +
                            (gap < 0 ? "below" : "above") +
                            " target"
                        : z.prescribed
                          ? "Low coverage"
                          : "No measured comparison"}
                  </small>
                </div>
              );
            })}
            <div className="plan-row">
              <strong>Rest &amp; limits</strong>
              <small>All sports</small>
            </div>
            {limited.length ? (
              <small>
                {limited.filter((d) => !d.conflict).length} of {limited.length} completed days
                within limits
              </small>
            ) : (
              <small>No completed days with rest or availability limits.</small>
            )}
            {report.recovery.map((d) => (
              <div className="plan-row" key={d.date}>
                <div>
                  <b>{fullDay(d.date)}</b>
                  <small>
                    {d.rest
                      ? "Rest"
                      : [
                          Number.isFinite(d.limit) ? `${duration(d.limit / 60)} maximum` : "",
                          ...d.restricted.map((e) => e.sports?.join(", ")),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                  </small>
                  {d.conflict &&
                    d.activities.map((a) => (
                      <button
                        type="button"
                        className="text-button"
                        key={a.id}
                        onClick={() => props.open(a)}
                      >
                        {a.name}
                      </button>
                    ))}
                </div>
                <span className="pill">
                  {d.conflict ? "Outside plan" : d.complete ? "Within plan" : "Pending"}
                </span>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
}

export function Adaptive({
  model,
  items,
  props,
  sharing,
}: {
  model: ReturnType<typeof assess>;
  items: CalendarItem[];
  props: PageProps;
  sharing: Sharing;
}) {
  const [choice, choose] = useState<Sport>("Cycling");
  const [draft, set] = useState<{ row: Proposal; basis: string }>();
  const { view } = props;
  const sport = view.sport && view.sport !== "All" ? view.sport : (view.enabled ?? choice);
  const { start, end, reason, proposal: p } = adapt(model, items, sport);
  const basis = JSON.stringify([p, reason, start, model.today]);
  const [error, fail] = useState("");
  const review = () => {
    if (!p) return;
    try {
      const before = p.target?.source;
      const row: Proposal = before
        ? amendProposal(
            before,
            { ...planValues(before), load: p.load },
            items.map((e) => e.source),
            view.units === "mi",
          )
        : {
            label: `${sport} weekly load`,
            detail: `${bounds(start, end)} · ${p.load} load`,
            change: { kind: "target", date: start, sport, minutes: 0, distance: 0, load: p.load },
          };
      if (row.change.kind === "amend" || row.change.kind === "target")
        row.change.context = p.context;
      row.detail +=
        "\n" +
        reason +
        "\nOnly load changes. Review time, distance and scheduled workouts separately.";
      set({ row, basis });
    } catch (e) {
      fail((e as Error).message);
    }
  };
  return (
    <section>
      <div className="between report-top">
        <h2>
          Next week{" "}
          <Info title="Adaptive planning">
            Next Monday follows today, independent of the displayed report. The proposal uses the
            lower of the latest seven complete days and the median of four previous blocks. Recovery
            or race weeks use 80% of that reference. A missed target, missing workout link or
            intensity concern holds increases. Growth is capped at 5% for both the sport and overall
            load. Existing training in other sports is reserved first. These are adjustable training
            estimates. Nothing is scheduled automatically.
          </Info>
        </h2>
        {!view.enabled && (!view.sport || view.sport === "All") ? (
          <select
            aria-label="Next week sport"
            value={sport}
            onChange={(e) => choose(e.target.value as Sport)}
          >
            <option>Cycling</option>
            <option>Running</option>
          </select>
        ) : (
          <span className="pill">{sport}</span>
        )}
      </div>
      <strong>{bounds(start, end)}</strong>
      <p>{reason}</p>
      {p && (
        <>
          <div className="plan-row">
            <div>
              <strong>
                {sport} load · {p.target ? `${p.target.load} → ` : ""}
                {p.load}
              </strong>
              <small>
                Last 7 days {display(p.recent)} · Usual {display(p.usual)} · All sports limit{" "}
                {p.ceiling} · Reserved {p.reserved}
              </small>
            </div>
            {sharing.writable ? (
              <button type="button" className="primary" onClick={review}>
                Review {p.target ? "adjustment" : "suggested target"}
              </button>
            ) : (
              <span className="pill">Read only</span>
            )}
          </div>
          <small>Time, distance and scheduled workouts stay unchanged.</small>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {draft && (
        <Review
          rows={[draft.row]}
          sharing={sharing}
          invalid={basis !== draft.basis}
          close={() => set(undefined)}
        />
      )}
    </section>
  );
}
