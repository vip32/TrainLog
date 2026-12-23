const DAY = 86400000;

// Treat calendar dates as labels. Only the initial "today" uses the browser clock.
export function calendarWeek(offset = 0, now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = today + DAY * (offset * 7 - ((now.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(monday + i * DAY).toISOString().slice(0, 10),
  );
  const format = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return {
    days,
    today: new Date(today).toISOString().slice(0, 10),
    oldest: days[0] as string,
    newest: days[6] as string,
    label: format.formatRange(monday, monday + 6 * DAY),
  };
}
export type CalendarWeek = ReturnType<typeof calendarWeek>;
