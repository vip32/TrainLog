import type { Activity } from "./activity";
import { type CalendarItem, dateOf, within } from "./calendar";
import { possibleDuplicates, resolveIdentity } from "./evidence";
import { type Reading, shiftDay } from "./fitness";
import { trainingReport } from "./training";

type Input = {
  today: string;
  activities: Activity[];
  readings: Reading[];
  calendar: CalendarItem[] | null;
  partial: boolean;
  stale: boolean;
};
function median(values: number[]) {
  const sorted = values.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return (
    ((sorted[Math.floor((sorted.length - 1) / 2)] ?? 0) +
      (sorted[Math.floor(sorted.length / 2)] ?? 0)) /
    2
  );
}
// Training-log heuristics only. No inference of medical fitness or universal safe load.
export function assess({ today, activities, readings, calendar, partial, stale }: Input) {
  const day = (offset: number) => shiftDay(today, offset);
  const all = resolveIdentity(activities).filter((a) =>
    within(a, { oldest: day(-35), newest: today }),
  );
  const weeks = Array.from({ length: 5 }, (_, i) => {
    const bounds = { oldest: day(-7 * (i + 1)), newest: day(-7 * i - 1) };
    const rows = all.filter((a) => within(a, bounds));
    const report = trainingReport(
      rows.map((a) => ({ ...a, day: 0 })),
      "All",
      1,
    );
    return { ...bounds, rows, report, load: report.overallLoad };
  });
  const recent = weeks[0]?.load ?? null,
    baseline = median(weeks.slice(1).map((w) => w.load ?? 0));
  const reading = (offset: number) => readings.find((r) => r.date === day(offset));
  const now = reading(0),
    last = reading(-7),
    month = reading(-28);
  const valid = (n?: number | null): n is number => n != null && Number.isFinite(n) && n >= 0;
  const form = valid(now?.fitness) && valid(now.fatigue) ? now.fitness - now.fatigue : null;
  const change = valid(now?.fitness) && valid(month?.fitness) ? now.fitness - month.fitness : null;
  const reasons: string[] = [];
  const recovery: string[] = [];
  const holds: string[] = [];
  const past = readings.filter((r) => r.date < today && r.date >= day(-28));
  const typical = (key: "sleep" | "restingHR" | "hrv") => {
    const values = past.map((r) => r[key] ?? 0).filter((n) => n > 0);
    return values.length >= 7 ? median(values) : null;
  };
  const sleep = typical("sleep"),
    pulse = typical("restingHR");
  const checkin = now?.subjective;
  if (stale || partial) reasons.push("Some inputs are incomplete or out of date.");
  if (!calendar) reasons.push("Calendar unavailable. Planned recovery cannot be checked.");
  if (
    calendar?.some(
      (e) => e.end >= today && e.start <= day(7) && ["SICK", "INJURED"].includes(e.category),
    )
  )
    reasons.push("Review the illness or injury entry before choosing a training load.");
  if (form == null || !valid(last?.fitness) || !valid(last.fatigue) || change == null)
    reasons.push("Fitness or fatigue is missing today, 7 or 28 days ago.");
  if (!baseline || weeks.some((w) => w.rows.length < 2 || !w.load))
    reasons.push(
      "Each of five complete seven-day blocks needs at least two activities and positive recorded load.",
    );
  if (all.some((a) => !valid(a.load))) reasons.push("At least one activity has no valid load.");
  if (possibleDuplicates(all).length) reasons.push("Resolve possible duplicate recordings first.");
  const cardio = all.filter(
    (a) => a.sport !== "Other" && dateOf(a) >= day(-7) && dateOf(a) < today,
  );
  const zones = trainingReport(
    cardio.map((a) => ({ ...a, day: 0 })),
    "All",
    1,
  ).heartRate;
  if ((zones.coverage ?? 0) < 80 || zones.easyPercent == null)
    reasons.push("Less than 80% heart rate zone coverage for recent rides and runs.");
  else if (zones.easyPercent < 60)
    holds.push("Less than 60% of measured cardio time was in Z1–Z2.");
  const protectedPhase = calendar?.find(
    (e) =>
      e.end >= today &&
      e.start <= day(7) &&
      (/\b(taper|recovery|transition|race)\b/i.test(e.phase) || e.category.startsWith("RACE")),
  );
  if (protectedPhase) recovery.push("A lighter phase or race is on the calendar.");
  if (form != null && form <= -30) recovery.push("Fatigue exceeds fitness by at least 30 points.");
  if (checkin != null && checkin >= 4) recovery.push("Your fatigue check-in is high.");
  if (sleep && now?.sleep != null && now.sleep < sleep * 0.8)
    recovery.push("Sleep was over 20% below your recent median.");
  if (pulse && now?.restingHR && now.restingHR > pulse * 1.1)
    recovery.push("Resting heart rate was over 10% above your recent median.");
  if (checkin == null || checkin < 1 || checkin > 5)
    holds.push("No usable fatigue check-in today.");
  if (form != null && form < 0) holds.push("Short-term load exceeds longer-term load.");
  if (valid(now?.fatigue) && valid(last?.fatigue) && now.fatigue > last.fatigue)
    holds.push("Fatigue has risen since last week.");
  if (change != null && change < 0) holds.push("Fitness is below the 28-day reference.");
  if (recent && baseline && (recent > baseline * 1.1 || recent < baseline * 0.9))
    holds.push("The latest seven days differ from your usual load by over 10%.");
  const todayLoad = all.filter((a) => dateOf(a) === today).reduce((n, a) => n + (a.load ?? 0), 0);
  if (todayLoad > 0)
    holds.push("Today already includes training. Reassess after the day is complete.");
  const progress = !reasons.length && !recovery.length && !holds.length;
  const base = Math.min(recent ?? 0, baseline ?? 0);
  const range =
    !base || reasons.length || recovery.length || holds.length
      ? null
      : [Math.floor(base), Math.floor(base * 1.05)];
  const title = recovery.length
    ? "Prioritise recovery"
    : reasons.length
      ? "Insufficient evidence"
      : holds.length
        ? "Hold progression"
        : "Consider a small increase";
  const readiness =
    stale || partial || form == null
      ? "Unknown"
      : recovery.length
        ? "Recovery signals"
        : checkin == null
          ? "Check how you feel"
          : form < 0
            ? "Fatigue elevated"
            : "Load balanced";
  return {
    today,
    weeks,
    recent,
    baseline,
    form,
    change,
    progress,
    recovery: recovery.length > 0,
    range,
    title,
    readiness,
    now,
    last,
    month,
    pulse,
    sleep,
    checkin,
    protectedPhase,
    zones,
    todayLoad,
    reasons: progress
      ? ["Stable recent load, no rise in fatigue and no conflicting recovery signals."]
      : [...recovery, ...reasons, ...holds],
    confidence: reasons.length ? "Low" : !checkin || !pulse || !sleep ? "Limited" : "Moderate",
  };
}
