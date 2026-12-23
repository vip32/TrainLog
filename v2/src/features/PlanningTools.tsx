import { useState } from "react";
import {
  type DocumentState,
  emptyDoc,
  type Fields,
  goalLabels,
  objectives,
  revision,
  validGoal,
} from "../application/shared";
import type { CalendarEntry, CalendarItem } from "../domain/calendar";
import type { Season } from "../domain/performance";
import { Modal } from "../ui/elements";
import { ManageEntry } from "./CalendarEditor";
import { type Proposal, Review, type Sharing } from "./CalendarReview";
import { fullDay } from "./reporting";

export function Goals({
  sharing,
  races,
  run,
}: {
  sharing: Sharing;
  races: CalendarItem[];
  run: boolean;
}) {
  const [edit, open] = useState<{ id: string; doc: DocumentState }>();
  const visible = Object.entries(sharing.data?.goals ?? {}).filter(
    ([, doc]) => doc.values.archived !== "yes" || Object.keys(doc.conflicts).length,
  );
  return (
    <section>
      <div className="between report-top">
        <h2>
          Goals <span className="count">{visible.length}</span>
        </h2>
        <button
          type="button"
          disabled={!sharing.ready || !sharing.writable}
          onClick={() => open({ id: crypto.randomUUID(), doc: emptyDoc() })}
        >
          Add goal
        </button>
      </div>
      {sharing.problem ? (
        <p role="status">{sharing.problem}</p>
      ) : !visible.length ? (
        <p>No active goals. A deadline and training phase are optional.</p>
      ) : (
        visible.map(([id, doc]) => {
          const g = doc.values;
          const race = races.find((r) => r.id === g.event);
          return (
            <div key={id} className="plan-row">
              <div>
                <b>{g.objective}</b>
                <small>
                  {g.sport} · {g.kind} · Priority {g.priority}
                  {g.deadline && " · " + fullDay(g.deadline)}
                  {g.event && " · " + (race?.name ?? "Event " + g.event)}
                </small>
                {(g.target || g.baseline) && (
                  <small>
                    {g.baseline || "—"} → {g.target || "—"} {g.unit}
                  </small>
                )}
                {Object.keys(doc.conflicts).length > 0 && (
                  <small>Conflicting revisions · Review before saving</small>
                )}
              </div>
              <button
                type="button"
                disabled={!sharing.ready || !sharing.writable}
                onClick={() => open({ id, doc })}
              >
                Edit goal
              </button>
            </div>
          );
        })
      )}
      {edit && (
        <GoalDialog
          {...edit}
          run={run}
          races={races}
          sharing={sharing}
          close={() => open(undefined)}
        />
      )}
    </section>
  );
}
function GoalDialog({
  doc,
  id,
  run,
  races,
  sharing,
  close,
}: {
  doc: DocumentState;
  run: boolean;
  id: string;
  races: CalendarItem[];
  sharing: Sharing;
  close: () => void;
}) {
  const existing = !!doc.values.objective;
  const [values, set] = useState<Fields>({
    kind: "Performance",
    sport: run ? "Running" : "Cycling",
    priority: "B",
    objective: "",
    baseline: "",
    target: "",
    unit: "",
    deadline: "",
    event: "",
    archived: "no",
    ...doc.values,
  });
  const [proposal, preview] = useState<Proposal[]>();
  const changes = Object.entries(values).filter(
    ([key, v]) => v !== doc.values[key] || doc.conflicts[key],
  );
  function review() {
    const detail = changes
      .map(
        ([key, v]) =>
          goalLabels[key as keyof typeof goalLabels] +
          " · " +
          (doc.conflicts[key]?.join(" / ") ?? doc.values[key] ?? "—") +
          " → " +
          (v || "—"),
      )
      .join("\n");
    preview([
      {
        label: values.archived === "yes" ? "Archive goal" : (values.objective ?? "Goal"),
        detail,
        change: {
          kind: "revision",
          revision: revision(id, doc, Object.fromEntries(changes), crypto.randomUUID()),
        },
      },
    ]);
  }
  const field = (k: string) => ({
    value: values[k] ?? "",
    onChange: (e: { target: { value: string } }) => set({ ...values, [k]: e.target.value }),
  });
  return (
    <Modal title={existing ? "Edit goal" : "New goal"} wide close={close}>
      <div className="settings-grid">
        <label>
          Objective
          <input
            {...field("objective")}
            maxLength={120}
            placeholder="Sustain power for 20 minutes"
          />
        </label>
        <label>
          Goal type
          <select {...field("kind")}>
            {objectives.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
        <label>
          Sport
          <select {...field("sport")}>
            <option>Cycling</option>
            <option>Running</option>
            <option>All</option>
          </select>
        </label>
        <label>
          Priority
          <select {...field("priority")}>
            <option>A</option>
            <option>B</option>
            <option>C</option>
          </select>
        </label>
        <label>
          Baseline
          <input type="number" step="any" {...field("baseline")} />
        </label>
        <label>
          Target
          <input type="number" step="any" {...field("target")} />
        </label>
        <label>
          Unit
          <input maxLength={20} placeholder="W, km, hours" {...field("unit")} />
        </label>
        <label>
          Deadline
          <input type="date" {...field("deadline")} />
        </label>
        <label>
          Linked race
          <select {...field("event")}>
            <option value="">None</option>
            {values.event && !races.some((r) => r.id === values.event) && (
              <option value={values.event}>Event {values.event}</option>
            )}
            {races.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} · {r.category.replace("RACE_", "")} · {r.start}
              </option>
            ))}
          </select>
        </label>
        {existing && (
          <label>
            Goal status
            <select {...field("archived")}>
              <option value="no">Active</option>
              <option value="yes">Archive</option>
            </select>
          </label>
        )}
      </div>
      {Object.entries(doc.conflicts).map(([k, v]) => (
        <p role="alert" key={k}>
          Choose which {k} to keep above · {v.join(" / ")}
        </p>
      ))}
      <p>
        Races come from the planning window. Archiving hides a goal and keeps its history. Calendar
        notes can be shared. Leave private information out.
      </p>
      {!validGoal(values) && <p>Enter an objective and include a unit for numeric values.</p>}
      <button
        type="button"
        disabled={!changes.length || !validGoal(values) || !sharing.ready}
        onClick={review}
      >
        Review goal
      </button>
      {proposal && (
        <Review
          rows={proposal}
          sharing={sharing}
          close={(saved) => (saved ? close() : preview(undefined))}
        />
      )}
    </Modal>
  );
}
export function Seasons({
  seasons,
  sharing,
  initial,
}: {
  seasons: (Pick<Season, "key" | "oldest" | "name"> & { entry: CalendarEntry })[];
  sharing: Sharing;
  initial: string;
}) {
  const [name, label] = useState(""),
    [date, setDate] = useState(initial);
  const [proposal, preview] = useState<Proposal[]>();
  const occupied = seasons.some((s) => s.oldest === date);
  return (
    <section>
      <div className="between report-top">
        <h2>Seasons</h2>
        <span className="pill">All sports</span>
      </div>
      <details>
        <summary>Season starts · {seasons.length}</summary>
        {seasons.map((s) => (
          <div key={s.key} className="plan-row">
            <strong>{s.name}</strong>
            <span>{fullDay(s.oldest)}</span>
            {s.entry.locked ? (
              <small>Protected</small>
            ) : (
              <ManageEntry
                entry={s.entry}
                entries={seasons.map((row) => row.entry)}
                sharing={sharing}
              />
            )}
          </div>
        ))}
      </details>
      <p>The next start ends the preceding season. Activities and targets keep their dates.</p>
      <div className="settings-grid">
        <label>
          Season name
          <input value={name} onChange={(e) => label(e.target.value)} maxLength={100} />
        </label>
        <label>
          Season start
          <input
            type="date"
            min="1900-01-01"
            max="2099-12-31"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
      </div>
      {occupied && <p>A season already starts on this date.</p>}
      <button
        type="button"
        disabled={
          !sharing.writable ||
          !name.trim() ||
          occupied ||
          !date ||
          date < "1900-01-01" ||
          date > "2099-12-31"
        }
        onClick={() =>
          preview([
            {
              label: "New season · " + name.trim(),
              detail: fullDay(date) + " · Changes season boundaries for all sports.",
              change: { kind: "season", name: name.trim(), date },
            },
          ])
        }
      >
        Review season
      </button>
      {proposal && (
        <Review
          rows={proposal}
          sharing={sharing}
          close={(saved) => {
            preview(undefined);
            if (saved) label("");
          }}
        />
      )}
    </section>
  );
}
