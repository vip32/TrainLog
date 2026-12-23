import type { CalendarWeek } from "../domain/calendarWeek";
import type { Activity } from "../domain/week";

export type Snapshot = { activities: Activity[]; skipped: number };
export interface Connection {
  load: (week: CalendarWeek, signal: AbortSignal) => Promise<Snapshot>;
  verified: () => string | undefined;
  disconnect: () => void;
  denied: (error: unknown) => boolean;
}
