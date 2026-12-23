import type { PeriodMode } from "../domain/calendarWeek";
import type { SportFilter } from "../domain/training";
import { type Activity, summarize } from "../domain/week";
export const periodLabels: Record<PeriodMode, string> = {
  weekly: "Weekly",
  fortnight: "Fortnight",
  monthly: "Monthly",
};
export const dayRanges = [7, 30, 42, 90, 180, 365];
export const themes = ["Alpine", "Ocean", "Iris", "Ember"] as const;
export const appearances = ["System", "Light", "Dark"] as const;
export const metrics = ["Distance", "Moving time", "Activities", "Elevation", "Load"] as const;
export const sections = ["Review", "Endurance", "Intensity", "Recovery", "Performance"] as const;
export const references = ["Prior", "Last", "YTD", "STD", "All time"] as const;
export type View = {
  enabled?: "Cycling" | "Running";
  height?: "ft" | "m";
  fahrenheit?: boolean;
  refresh?: number;
  lookback?: number;
  season?: string;
  peer?: string;
  trend?: PeriodMode;
  metric?: (typeof metrics)[number];
  compare?: (typeof metrics)[number];
  section?: (typeof sections)[number];
  reference?: (typeof references)[number];
  planDate?: string;
  span?: number;
  through?: string;
  units?: "mi" | "km";
  sport?: SportFilter;
  period?: PeriodMode;
  first?: number;
  date?: string;
  theme?: (typeof themes)[number];
  appearance?: (typeof appearances)[number];
};

export function weekReport(activities: readonly Activity[]) {
  return { activities, ...summarize(activities) };
}

export type WeekReport = ReturnType<typeof weekReport>;
