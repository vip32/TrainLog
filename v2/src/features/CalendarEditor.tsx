import { useState } from "react";
import { type CalendarEntry, calendarItems } from "../domain/calendar";
import { metresPerUnit } from "../domain/evidence";
import { shiftDay } from "../domain/fitness";
import {
  type Amendment,
  checkPlan,
  manageable,
  type PlanValues,
  planPatch,
  planValues,
  seasonBoundaries,
} from "../domain/planChanges";
import { duration, Modal } from "../ui/elements";
import { type Proposal, Review, type Sharing } from "./CalendarReview";
import { bounds, fullDay } from "./reporting";
import { distance } from "./units";

export function summary(entry: CalendarEntry, value: PlanValues, mi: boolean) {
  const sport = calendarItems([entry])[0]?.sport;
  if (entry.category === "SEASON_START") return `${value.name} · ${fullDay(value.start)}`;
  if (entry.category === "TARGET")
    return [
      sport,
      fullDay(value.start),
      value.seconds ? duration(value.seconds / 60) : "",
      value.metres ? distance(value.metres, mi) : "",
      value.load ? `${value.load} load` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  return [
    value.name,
    sport,
    bounds(value.start, value.end),
    value.objective,
    value.easy ? `${value.easy}% easy HR` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function amendProposal(
  before: CalendarEntry,
  next: PlanValues | null,
  entries: CalendarEntry[],
  mi: boolean,
): Proposal {
  const season = before.category === "SEASON_START";
  const change: Amendment = {
    kind: "amend",
    before,
    next,
    boundaries: season ? seasonBoundaries(entries) : undefined,
  };
  if (next) planPatch(before, next);
  const conflict = checkPlan(change, entries);
  if (conflict) throw Error(conflict);
  const label = season ? "season" : before.category === "NOTE" ? "training phase" : "weekly target";
  let detail =
    summary(before, planValues(before), mi) +
    "\n→ " +
    (next ? summary(before, next, mi) : "Remove this entry only");
  if (season) {
    const others = entries
      .filter((e) => e.id !== before.id)
      .sort((a, b) => a.start_date_local.localeCompare(b.start_date_local));
    const old = before.start_date_local.slice(0, 10);
    detail += "\nAll sports · Activities keep their dates.";
    if (!next || next.start !== old) {
      const ends = (row: CalendarEntry, marker?: string) => {
        const day = row.start_date_local.slice(0, 10);
        const following = others
          .find((e) => e.start_date_local.slice(0, 10) > day)
          ?.start_date_local.slice(0, 10);
        const end =
          marker && marker > day && (!following || marker < following) ? marker : following;
        return end ? fullDay(shiftDay(end, -1)) : "open-ended";
      };
      for (const row of others) {
        const previous = ends(row, old),
          after = ends(row, next?.start);
        if (previous !== after) detail += `\n${row.name || "Season"} · end ${previous} → ${after}`;
      }
      if (next)
        detail += `\n${next.name} · end ${ends({ ...before, start_date_local: next.start })}`;
    }
  } else if (before.category === "NOTE")
    detail += "\nWeekly targets and workouts keep their dates.";
  if (!next && before.description)
    detail += `\nAlso removes the attached text\n${before.description}`;
  return { label: (next ? "Edit " : "Delete ") + label, detail, change };
}

type Options = {
  entry: CalendarEntry;
  entries: CalendarEntry[];
  sharing: Sharing;
  mi?: boolean;
  disabled?: boolean;
};
export function ManageEntry(props: Options) {
  const { entry, sharing, disabled } = props;
  const [draft, set] = useState<{ entry: CalendarEntry; entries: CalendarEntry[] }>();
  const label =
    entry.category === "NOTE" ? "phase" : entry.category === "TARGET" ? "target" : "season";
  if (!sharing.writable) return null;
  return (
    <>
      {manageable(entry) && (
        <button
          className="text-button"
          type="button"
          disabled={disabled}
          aria-label={`Edit ${label} · ${entry.name || ""} ${entry.start_date_local.slice(0, 10)}`}
          onClick={() => set({ entry, entries: props.entries })}
        >
          Edit
        </button>
      )}
      {draft && <EditDialog {...props} {...draft} close={() => set(undefined)} />}
    </>
  );
}
function EditDialog({
  entry,
  entries,
  sharing,
  mi = false,
  disabled,
  close,
}: Options & {
  close: () => void;
}) {
  const [values, set] = useState(() => planValues(entry));
  const [proposal, preview] = useState<Proposal>();
  const [error, fail] = useState("");
  const phase = entry.category === "NOTE",
    target = entry.category === "TARGET";
  const factor = metresPerUnit(mi);
  const update = (patch: Partial<PlanValues>) => {
    set({ ...values, ...patch });
    fail("");
  };
  const review = (next: PlanValues | null) => {
    try {
      const row = amendProposal(entry, next, entries, mi);
      preview(row);
    } catch (e) {
      fail((e as Error).message);
    }
  };
  return (
    <Modal
      title={phase ? "Edit training phase" : target ? "Edit weekly target" : "Edit season"}
      close={close}
      wide
    >
      <p>{summary(entry, planValues(entry), mi)}</p>
      <div className="settings-grid">
        {!target && (
          <label>
            {phase ? "Phase name" : "Season name"}
            <input
              maxLength={phase ? 60 : 100}
              value={values.name}
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
        )}
        <label>
          {target ? "Week starting" : "Start date"}
          <input
            type="date"
            value={values.start}
            onChange={(e) => update({ start: e.target.value })}
          />
        </label>
        {phase && (
          <>
            <label>
              End date
              <input
                type="date"
                value={values.end}
                onChange={(e) => update({ end: e.target.value })}
              />
            </label>
            <label>
              Objective
              <input
                maxLength={160}
                value={values.objective}
                onChange={(e) => update({ objective: e.target.value })}
              />
            </label>
            <label>
              Easy heart rate time (%)
              <input
                type="number"
                min={1}
                max={100}
                value={values.easy || ""}
                onChange={(e) => update({ easy: Number(e.target.value) })}
              />
            </label>
          </>
        )}
        {target && (
          <>
            <label>
              Minutes
              <input
                type="number"
                min={0}
                step="any"
                value={values.seconds / 60 || ""}
                onChange={(e) => update({ seconds: Math.round(Number(e.target.value) * 60) })}
              />
            </label>
            <label>
              Distance ({mi ? "mi" : "km"})
              <input
                type="number"
                min={0}
                step="any"
                value={Number((values.metres / factor).toFixed(3)) || ""}
                onChange={(e) => update({ metres: Math.round(Number(e.target.value) * factor) })}
              />
            </label>
            <label>
              Training load
              <input
                type="number"
                min={0}
                value={values.load || ""}
                onChange={(e) => update({ load: Number(e.target.value) })}
              />
            </label>
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="report-actions">
        <button
          type="button"
          className="primary"
          disabled={disabled}
          onClick={() =>
            review({ ...values, name: values.name.trim(), objective: values.objective.trim() })
          }
        >
          Review changes
        </button>
        <button
          type="button"
          className="danger-text"
          disabled={disabled}
          onClick={() => review(null)}
        >
          Review deletion
        </button>
      </div>
      {proposal && (
        <Review
          rows={[proposal]}
          sharing={sharing}
          close={(saved) => (saved ? close() : preview(undefined))}
        />
      )}
    </Modal>
  );
}
