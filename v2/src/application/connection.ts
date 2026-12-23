import type { CalendarWeek } from "../domain/calendarWeek";
import type { Activity } from "../domain/week";

export type Snapshot = {
  activities: Activity[];
  skipped: number;
  checkedAt: number;
  persistent: boolean;
  warning?: string;
};
export type Problem = {
  kind: "denied" | "offline" | "network" | "malformed" | "rate" | "server" | "partial";
  retryAt: number;
};
export interface Connection {
  usage(): Promise<{ days: number; activities: number; bytes: number }>;
  subscribe(week: CalendarWeek, signal: AbortSignal, notify: (data: Snapshot) => void): void;
  load(
    week: CalendarWeek,
    signal: AbortSignal,
    cached: (value: Snapshot) => void,
    force: boolean,
  ): Promise<Snapshot>;
  warm(week: CalendarWeek, signal: AbortSignal): Promise<void>;
  disconnect(): Promise<void>;
  classify(error: unknown): Problem;
  release(): void;
}
