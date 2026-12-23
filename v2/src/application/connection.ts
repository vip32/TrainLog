import type { CalendarEntry, Dates } from "../domain/calendar";
import type { CalendarWeek } from "../domain/calendarWeek";
import type { Reading } from "../domain/fitness";
import type { Curves } from "../domain/performance";
import type { Samples } from "../domain/sensors";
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
export type Policy = {
  profile: "Minimal" | "Balanced" | "Complete" | "Custom";
  year: number;
  streams: boolean;
};
export type Progress = {
  id: "history";
  policy: Policy;
  status: "running" | "paused" | "complete" | "error";
  done: number;
  total: number;
  label: string;
  signature: string;
  checkedOn: string;
  incremental: boolean;
  unavailable: string[];
  skipped: number;
  retryAt: number;
};
export type Detail = {
  samples: Samples;
  powerIgnored: boolean;
  heartIgnored: boolean;
  segments: {
    label: string;
    seconds?: number | null;
    watts?: number | null;
    pulse?: number | null;
  }[];
  elevation?: number | null;
  normalized?: number | null;
  ftp?: number | null;
  cadence?: number | null;
  zones?: Activity["zones"];
  hrZones?: Activity["hrZones"];
  distance?: number | null;
  watts?: number | null;
  heartRate?: number | null;
  intervals?: number;
  sensors: string[];
  checkedAt: number;
};
export type Wellness = {
  readings: Reading[];
  checkedAt: number;
  stale?: boolean;
  unavailable?: boolean;
};
export type Data<T> = { value: T; stale?: boolean; partial?: boolean };
export interface History {
  records(range: Dates, signal: AbortSignal, force: boolean): Promise<Data<Activity[]>>;
  calendar(
    kind: "events" | "seasons",
    range: Dates,
    signal: AbortSignal,
    force: boolean,
  ): Promise<Data<CalendarEntry[]>>;
  efforts(
    kind: "power" | "pace",
    range: Dates,
    signal: AbortSignal,
    force: boolean,
  ): Promise<Data<Curves>>;
  wellness(start: string, end: string, signal: AbortSignal, force: boolean): Promise<Wellness>;
  readonly excluded: string[];
  status(): Promise<Progress | undefined>;
  run(policy?: Policy): Promise<void>;
  pause(): void;
  trim(): Promise<void>;
  detail(id: string, date: string, signal: AbortSignal): Promise<Detail>;
  subscribe(fn: () => void): () => void;
}
export interface Connection {
  readonly history: History;
  usage(): Promise<{
    days: number;
    activities: number;
    bytes: number;
    power?: number;
    pace?: number;
    notice?: string;
  }>;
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
