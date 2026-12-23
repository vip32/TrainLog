import type { CalendarItem } from "./calendar";
import { shiftDay } from "./fitness";
import { classifySport } from "./training";
export const patterns = ["Even", "Progressive", "Build and recover", "Manual"] as const;
export type Pattern = (typeof patterns)[number];
export function spread(total: number, count: number, mode: Pattern, cycle: number, manual: string) {
  if (
    !Number.isSafeInteger(total) ||
    total < 0 ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 52 ||
    !Number.isInteger(cycle) ||
    cycle < 2 ||
    cycle > 8
  )
    throw Error("Check totals, weeks and cycle length.");
  const weights =
    mode === "Manual"
      ? manual
          .trim()
          .split(/[,\s]+/)
          .map(Number)
      : Array.from({ length: count }, (_, i) =>
          mode === "Even"
            ? 1
            : mode === "Progressive"
              ? 100 + 5 * i
              : (i + 1) % cycle === 0
                ? 70
                : 100 + 5 * (i % cycle),
        );
  const sum = weights.reduce((a, b) => a + b, 0);
  if (
    weights.length !== count ||
    weights.some((w) => !Number.isFinite(w) || w < 0 || w > 100000) ||
    !(sum > 0)
  )
    throw Error("Enter one non-negative weight per week, with at least one above zero.");
  let progress = 0,
    allocated = 0;
  return weights.map((w, i) => {
    progress += w;
    const next = i === count - 1 ? total : Math.round((total * progress) / sum);
    const portion = next - allocated;
    allocated = next;
    return portion;
  });
}
export function available(start: string, sport: "Cycling" | "Running", items: CalendarItem[]) {
  let seconds = 0;
  for (let i = 0; i < 7; i++) {
    const day = shiftDay(start, i);
    let cap = 86400;
    for (const item of items) {
      if (day < item.start || day > item.end) continue;
      if (
        item.availability === "UNAVAILABLE" ||
        (item.sports?.length && !item.sports.some((t) => classifySport(t).sport === sport))
      )
        cap = 0;
      if (
        item.limit != null &&
        item.limit >= 0 &&
        (item.limit > 0 || item.availability === "LIMITED")
      )
        cap = Math.min(cap, item.limit);
    }
    seconds += cap;
  }
  return Math.floor(seconds / 60);
}
