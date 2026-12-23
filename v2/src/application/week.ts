import { type Activity, summarize } from "../domain/week";

export function weekReport(activities: readonly Activity[]) {
  return { activities, ...summarize(activities) };
}

export type WeekReport = ReturnType<typeof weekReport>;
