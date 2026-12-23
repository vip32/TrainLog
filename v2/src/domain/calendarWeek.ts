const DAY = 86400000;

// Treat calendar dates as labels. Only the initial "today" uses the browser clock.
export type PeriodMode = "weekly" | "fortnight" | "monthly";
const iso = (day: number) => new Date(day).toISOString().slice(0, 10);
function bounds(mode: PeriodMode, first: number, offset: number, today: number) {
  if (!Number.isInteger(first) || first < 0 || first > 6 || !Number.isInteger(offset))
    throw Error("Invalid period");
  if (mode === "monthly") {
    const date = new Date(today);
    const start = (n: number) =>
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset + n, 1);
    return { start: start(0), end: start(1) };
  }
  // Match V1's Jan 4 anchor, including when a calendar year has 53 weeks.
  const anchor = Date.UTC(2026, 0, 4) - ((7 - first) % 7) * DAY;
  const length = (mode === "fortnight" ? 14 : 7) * DAY;
  const start = anchor + (Math.floor((today - anchor) / length) + offset) * length;
  return { start, end: start + length };
}
export function offsetFor(mode: PeriodMode, first: number, date: string, now = new Date()) {
  const day = Date.parse(date);
  if (!Number.isFinite(day) || iso(day) !== date || date < "1900-01-01")
    throw Error("Invalid date");
  const target = new Date(day);
  if (mode === "monthly")
    return (
      (target.getUTCFullYear() - now.getFullYear()) * 12 + target.getUTCMonth() - now.getMonth()
    );
  const { start, end } = bounds(
    mode,
    first,
    0,
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()),
  );
  return Math.floor((day - start) / (end - start));
}
export function period(mode: PeriodMode, first: number, offset = 0, now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const { start, end } = bounds(mode, first, offset, today);
  const days = Array.from({ length: (end - start) / DAY }, (_, i) => iso(start + i * DAY));
  const format = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return {
    days,
    today: iso(today),
    oldest: iso(start),
    newest: iso(end - DAY),
    label: format.formatRange(start, end - DAY),
  };
}
export function calendarWeek(offset = 0, now = new Date()) {
  return period("weekly", 1, offset, now);
}
export type CalendarWeek = ReturnType<typeof calendarWeek>;
export function rollingRange(today: string, newest: string, count: number): CalendarWeek {
  const end = Date.parse(newest);
  const days = Array.from({ length: count }, (_, i) => iso(end - (count - 1 - i) * DAY));
  const oldest = days[0] ?? newest;
  const format = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return { oldest, newest, today, days, label: format.formatRange(Date.parse(oldest), end) };
}
export function periodCaption(mode: PeriodMode, start: string, first: number) {
  if (mode !== "weekly")
    return `${mode === "monthly" ? "Month" : "Fortnight"} · ${start.slice(0, 4)}`;
  const year = new Date(Date.parse(start) + 3 * DAY).getUTCFullYear();
  const jan4 = Date.UTC(year, 0, 4);
  const opening = jan4 - ((new Date(jan4).getUTCDay() + 7 - first) % 7) * DAY;
  return `Week ${String(1 + (Date.parse(start) - opening) / (7 * DAY)).padStart(2, "0")} · ${year}`;
}
