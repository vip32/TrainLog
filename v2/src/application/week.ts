import type { PeriodMode } from "../domain/calendarWeek";
import type { SportFilter } from "../domain/training";
import { type Activity, summarize } from "../domain/week";
export const themes = ["Alpine", "Ocean", "Iris", "Ember"] as const;
export const appearances = ["System", "Light", "Dark"] as const;
export type View = {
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
