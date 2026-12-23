import { available } from "./allocation";
import { type CalendarEntry, calendarItems, protectedEntry, weekStart } from "./calendar";
import { shiftDay } from "./fitness";

export type PlanValues = {
  start: string;
  end: string;
  name: string;
  objective: string;
  easy: number;
  seconds: number;
  metres: number;
  load: number;
};
export type Amendment = {
  kind: "amend";
  before: CalendarEntry;
  next: PlanValues | null;
  boundaries?: string;
  context?: string;
};
export type Patch = Partial<
  Pick<
    CalendarEntry,
    | "name"
    | "description"
    | "start_date_local"
    | "end_date_local"
    | "time_target"
    | "distance_target"
    | "load_target"
  >
>;
const dateOK = (day: string) =>
  day >= "1900-01-01" &&
  day <= "2099-12-31" &&
  /^\d{4}-\d\d-\d\d$/.test(day) &&
  Number.isFinite(Date.parse(day)) &&
  shiftDay(day, 0) === day;

export function manageable(entry: CalendarEntry) {
  if (
    !/^[1-9]\d{0,9}$/.test(entry.id) ||
    !entry.updated ||
    entry.locked ||
    !dateOK(entry.start_date_local.slice(0, 10)) ||
    entry.description?.includes("[TrainLog/") ||
    entry.name?.startsWith("TrainLog · ") ||
    entry.name?.includes("[TrainLog/") ||
    (entry.training_availability && entry.training_availability !== "NORMAL") ||
    entry.max_training_time ||
    entry.can_train_sports?.length
  )
    return false;
  if (entry.category === "SEASON_START") return true;
  if (entry.category === "TARGET")
    return (
      (entry.type === "Ride" || entry.type === "Run") &&
      weekStart(entry.start_date_local.slice(0, 10)) === entry.start_date_local.slice(0, 10)
    );
  // A note called "Base" alone is insufficient evidence to delete a phase.
  return (
    entry.category === "NOTE" &&
    !!entry.description &&
    /^Phase: [^\r\n]+$/im.test(entry.description) &&
    /^TrainLog sport: (Cycling|Running)$/im.test(entry.description) &&
    ["Phase:", "TrainLog sport:", "Objective:", "HR Z1-Z2:"].every(
      (key) =>
        (entry.description ?? "")
          .split(/\r?\n/)
          .filter((line) => line.toLowerCase().startsWith(key.toLowerCase())).length <= 1,
    )
  );
}
export function planValues(entry: CalendarEntry): PlanValues {
  const item = calendarItems([entry])[0];
  if (!item) throw Error("Unsupported calendar record.");
  return {
    start: item.start,
    end: item.end,
    name: item.phase || entry.name || "",
    objective: item.objective ?? "",
    easy: item.easy.hr ?? 0,
    seconds: entry.time_target ?? 0,
    metres: entry.distance_target ?? 0,
    load: entry.load_target ?? 0,
  };
}
export function seasonBoundaries(entries: CalendarEntry[]) {
  return JSON.stringify(
    entries
      .filter((e) => e.category === "SEASON_START")
      .map((e) => [e.id, e.start_date_local, e.name])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
}
function singleLine(value: string, limit: number) {
  return (
    typeof value === "string" &&
    value.length <= limit &&
    !value.includes("[TrainLog/") &&
    [...value].every((c) => c.charCodeAt(0) >= 32)
  );
}
export function planPatch(entry: CalendarEntry, next: PlanValues): Patch {
  if (!manageable(entry)) throw Error("This entry is unavailable for editing.");
  const old = planValues(entry);
  const fields: Patch = {};
  if (!dateOK(next.start)) throw Error("Choose a valid start date.");
  if (next.start !== old.start) {
    fields.start_date_local = `${next.start}T00:00:00`;
    if (entry.category !== "NOTE" && entry.end_date_local) {
      const span =
        (Date.parse(entry.end_date_local.slice(0, 10)) - Date.parse(old.start)) / 86400000;
      fields.end_date_local = `${shiftDay(next.start, span)}T00:00:00`;
    }
  }
  if (entry.category === "TARGET") {
    if (weekStart(next.start) !== next.start) throw Error("Weekly targets must start on Monday.");
    if (
      ![next.seconds, next.metres, next.load].every(
        (v) => Number.isSafeInteger(v) && v >= 0 && v <= 1e9,
      ) ||
      next.seconds > 604800 ||
      !(next.seconds || next.metres || next.load)
    )
      throw Error("Enter at least one valid weekly target.");
    if (next.seconds !== old.seconds) fields.time_target = next.seconds;
    if (next.metres !== old.metres) fields.distance_target = next.metres;
    if (next.load !== old.load) fields.load_target = next.load;
  } else {
    if (
      !singleLine(next.name, entry.category === "NOTE" ? 60 : 100) ||
      !next.name.trim() ||
      next.name.startsWith("TrainLog · ")
    )
      throw Error("Enter a valid name.");
    if (old.name !== next.name) fields.name = next.name;
    if (entry.category === "NOTE") {
      if (!dateOK(next.end) || next.end < next.start)
        throw Error("Choose an end date on or after the start.");
      if (next.end !== old.end || (!entry.end_date_local && next.start !== old.start))
        fields.end_date_local = `${shiftDay(next.end, 1)}T00:00:00`;
      if (
        !singleLine(next.objective, 160) ||
        !Number.isInteger(next.easy) ||
        next.easy < 0 ||
        next.easy > 100
      )
        throw Error("Check the objective and easy heart rate percentage.");
      const text = entry.description ?? "";
      const lines = text.split(/\r?\n/);
      const replace = (pattern: RegExp, value: string) => {
        const i = lines.findIndex((line) => pattern.test(line));
        if (i >= 0) lines.splice(i, 1, ...(value ? [value] : []));
        else if (value) lines.push(value);
      };
      if (fields.name) replace(/^Phase: /i, `Phase: ${next.name}`);
      if (old.objective !== next.objective)
        replace(/^Objective: /i, next.objective ? `Objective: ${next.objective}` : "");
      if (old.easy !== next.easy)
        replace(/^HR Z1[-–]Z2:/i, next.easy ? `HR Z1-Z2: ${next.easy}%` : "");
      const description = lines.join(text.includes("\r\n") ? "\r\n" : "\n");
      if (description !== text) fields.description = description;
    }
  }
  if (!Object.keys(fields).length) throw Error("Change a value to review an edit.");
  return fields;
}
// A reviewed adjustment depends on the surrounding week, including other sports.
export function weekContext(start: string, entries: CalendarEntry[]) {
  const end = shiftDay(start, 6);
  return JSON.stringify(
    calendarItems(entries)
      .filter((e) => e.start <= end && e.end >= shiftDay(start, -14))
      .map((e) => [
        e.id,
        e.category,
        e.source.updated,
        e.start,
        e.end,
        e.sport,
        e.minutes,
        e.distance,
        e.load,
        e.phase,
        e.name,
        e.easy,
        e.availability,
        e.limit,
        e.sports,
      ])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
}
export function checkPlan(change: Amendment, entries: CalendarEntry[]) {
  const { before, next } = change;
  if (before.category === "SEASON_START" && change.boundaries !== seasonBoundaries(entries))
    return "Season boundaries changed. Refresh and review again.";
  if (!next) return;
  const others = entries.filter((e) => e.id !== before.id);
  if (before.category === "SEASON_START") {
    if (
      others.some(
        (e) => e.category === "SEASON_START" && e.start_date_local.slice(0, 10) === next.start,
      )
    )
      return "Another season already starts on this date.";
    return;
  }
  const sport = calendarItems([before])[0]?.sport;
  if (sport !== "Cycling" && sport !== "Running") return "Select a supported sport.";
  const items = calendarItems(others);
  const relevant = items.filter((e) => e.sport === "All" || e.sport === sport);
  if (before.category === "NOTE") {
    if (relevant.some((e) => e.phase && e.start <= next.end && e.end >= next.start))
      return "Another phase overlaps these dates.";
  } else {
    if (relevant.some((e) => e.category === "TARGET" && weekStart(e.start) === next.start))
      return "A target already exists for this sport and week.";
    const minutes = available(next.start, sport, items);
    if (!minutes || minutes * 60 < next.seconds)
      return "This target exceeds the available training time.";
  }
}
export function owned(entry: CalendarEntry, owner: string) {
  return (
    entry.athlete_id === owner &&
    entry.created_by_id === owner &&
    !protectedEntry(entry, owner) &&
    manageable(entry)
  );
}
// Only compare projected fields. Transient identifiers are stripped from the browser cache.
export function unchanged(before: CalendarEntry, actual: CalendarEntry, patch: Patch = {}) {
  const wanted = { ...before, ...patch };
  return (Object.keys({ ...actual, ...wanted }) as (keyof CalendarEntry)[]).every((k) => {
    if (["uid", "created_by_id", "athlete_id"].includes(k) && !(k in wanted)) return true;
    if (k === "locked" || (k === "updated" && Object.keys(patch).length)) return true;
    const a = actual[k],
      b = wanted[k];
    if (k.endsWith("_target")) return (a ?? 0) === (b ?? 0);
    if (k.endsWith("_date_local"))
      return String(a ?? "").slice(0, 19) === String(b ?? "").slice(0, 19);
    if (k === "description")
      return String(a ?? "").replaceAll("\r\n", "\n") === String(b ?? "").replaceAll("\r\n", "\n");
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  });
}
