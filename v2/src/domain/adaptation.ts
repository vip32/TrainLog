import { adherence, measures } from "./adherence";
import { available } from "./allocation";
import { type CalendarItem, planWeeks, restDay, weekStart } from "./calendar";
import { shiftDay } from "./fitness";
import type { assess } from "./guidance";
import { manageable, weekContext } from "./planChanges";

type Model = ReturnType<typeof assess>;
export type Sport = "Cycling" | "Running";
export function adapt(model: Model, items: CalendarItem[], sport: Sport) {
  const start = shiftDay(weekStart(model.today), 7),
    end = shiftDay(start, 6);
  const stop = (reason: string) => ({ start, end, reason, proposal: null });
  if (model.confidence === "Low" || !model.baseline || !model.recent)
    return stop("No load suggestion while the training evidence is incomplete or stale.");
  const week = items.filter((e) => e.end >= start && e.start <= end);
  const targets = week.filter((e) => e.category === "TARGET" && weekStart(e.start) === start);
  const target = targets.find((e) => e.sport === sport);
  if (
    targets.some((e) => e.sport === "All") ||
    new Set(targets.map((e) => e.sport)).size !== targets.length
  )
    return stop("Review overlapping or all-sport targets first.");
  if (target && (!manageable(target.source) || target.locked))
    return stop("The current target is protected or cannot be verified.");
  if (target && !target.load) return stop("This target only sets volume. Choose a load manually.");
  const capacity = available(start, sport, items);
  if (
    !capacity ||
    items.some(
      (e) => e.end >= model.today && e.start <= end && ["SICK", "INJURED"].includes(e.category),
    ) ||
    (target?.minutes ?? 0) > capacity
  )
    return stop("Review planned rest and available training time first.");
  const history = model.weeks.map((w) =>
    w.rows.filter((a) => a.sport === sport).reduce((n, a) => n + (a.load ?? 0), 0),
  );
  const recent = history[0] ?? 0;
  const prior = history.slice(1).sort((a, b) => a - b);
  const usual = ((prior[1] ?? 0) + (prior[2] ?? 0)) / 2;
  if (!recent || !usual || history.some((n) => n <= 0))
    return stop(`Five complete weeks with recorded ${sport.toLowerCase()} load are needed.`);
  const prev = { oldest: shiftDay(start, -14), newest: shiftDay(start, -8) };
  const activities = model.weeks.flatMap((w) => w.rows);
  const report = adherence(prev, model.today, items, activities, sport);
  const last = planWeeks(prev, items, activities, sport)[0];
  if (last?.duplicates) return stop("Resolve last week’s duplicate targets first.");
  const missed =
    last &&
    measures.some((k) => last[k].total && (last[k].done == null || last[k].done < last[k].total));
  const intensity = report.zones.some(
    (z) =>
      z.conflict ||
      (z.target != null && (z.easyPercent ?? 0) < z.target) ||
      ((z.key === "hr" || z.prescribed) && (z.coverage ?? 0) < 80),
  );
  const hold = [
    missed && "A previous weekly target fell short or lacked measurements.",
    report.unlinked.length > 0 && "Last week has workouts without linked activities.",
    report.recovery.some((d) => d.conflict) && "Training exceeded a rest or availability limit.",
    intensity && "Last week’s easy time was below target or lacked reliable coverage.",
    week.some((e) => e.availability === "LIMITED" || restDay(e) || e.sports?.length || e.limit) &&
      "Next week includes rest or availability limits.",
  ]
    .filter(Boolean)
    .join(" ");
  const recovery =
    model.recovery ||
    week.some(
      (e) => e.category.startsWith("RACE") || /\b(taper|recovery|transition|race)\b/i.test(e.phase),
    );
  const factor = recovery ? 0.8 : model.progress && !hold ? 1.05 : 1;
  const base = Math.min(recent, usual);
  const ceiling = Math.floor(Math.min(model.baseline, model.recent) * factor);
  const sessions = week.filter((e) => e.category === "WORKOUT" || e.category.startsWith("RACE"));
  if (sessions.some((e) => !e.load || e.sport === "All") || targets.some((e) => !e.load))
    return stop(
      "Planned sessions or other targets have no sport-specific load. Review them first.",
    );
  const sports = new Set([...targets, ...sessions].map((e) => e.sport));
  let reserved = 0;
  for (const s of sports) {
    if (s === sport) continue;
    const planned = sessions.filter((e) => e.sport === s).reduce((n, e) => n + e.load, 0);
    reserved += Math.max(planned, targets.find((e) => e.sport === s)?.load ?? 0);
  }
  const load = Math.floor(
    Math.min(
      base * factor,
      ceiling - reserved,
      target ? target.load * (factor > 1 ? 1.05 : 1) : Infinity,
    ),
  );
  if (load <= 0 || load < sessions.filter((e) => e.sport === sport).reduce((n, e) => n + e.load, 0))
    return stop(
      "Existing sessions or other sports already use the proposed load. Review the week manually.",
    );
  if (target?.load === load)
    return stop(`Keep the existing ${load} load target. No revision needed.`);
  const reason = recovery
    ? (model.recovery ? model.reasons[0] : "Next week includes a lighter phase or race.") +
      " Use up to 80% of the lower recent or usual load."
    : hold
      ? `Hold progression. ${hold}`
      : model.progress
        ? "Allow up to 5% more than the lower recent or usual load."
        : "Hold progression based on today’s assessment.";
  return {
    start,
    end,
    reason,
    proposal: {
      sport,
      load,
      target,
      recent,
      usual,
      ceiling,
      reserved,
      context: weekContext(
        start,
        items.map((e) => e.source),
      ),
    },
  };
}
