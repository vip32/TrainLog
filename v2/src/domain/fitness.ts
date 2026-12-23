import type { Activity } from "./week";

export const methods = {
  fitness: "daily-provider-load-v1",
  zones: "native-moving-coverage-v1",
  steady: "middle-hour-v1",
} as const;
export type Reading = { date: string; fitness?: number | null; fatigue?: number | null };
export const bands = [
  { label: "Transition", min: 20, description: "Above +20", color: "var(--gold)" },
  { label: "Fresh", min: 5, description: "Above +5 to +20", color: "var(--blue)" },
  { label: "Grey zone", min: -10, description: "Above −10 to +5", color: "var(--muted)" },
  { label: "Optimal", min: -30, description: "−30 to −10", color: "var(--green)" },
  { label: "High risk", min: -Infinity, description: "Below −30", color: "var(--red)" },
] as const;
export const formZone = (form: number | null) =>
  form == null
    ? null
    : (bands.find((b) => form > b.min || (form === -30 && b.min === -30)) ?? null);
const usable = (v?: number | null) => (v != null && Number.isFinite(v) && v >= 0 ? v : null);
export const shiftDay = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);

export function fitnessDays(dates: string[], readings: Reading[], activities: Activity[]) {
  const byDay = new Map(readings.map((row) => [row.date, row]));
  const groups = dates.map(() => [] as Activity[]);
  for (const a of activities) groups[a.day]?.push(a);
  return dates.map((date, i) => {
    const sample = byDay.get(date);
    const fitness = usable(sample?.fitness),
      fatigue = usable(sample?.fatigue);
    const previous = usable(byDay.get(shiftDay(date, -1))?.fatigue);
    const form = fitness !== null && fatigue !== null ? fitness - fatigue : null;
    return {
      date,
      fitness,
      fatigue,
      form,
      zone: formZone(form),
      activities: groups[i] ?? [],
      change: previous !== null && fatigue !== null ? fatigue - previous : null,
    };
  });
}
export type FitnessDay = ReturnType<typeof fitnessDays>[number];
