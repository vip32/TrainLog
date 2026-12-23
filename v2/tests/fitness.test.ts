import assert from "node:assert/strict";
import test from "node:test";
import { periodCaption, rollingRange } from "../src/domain/calendarWeek";
import { fitnessDays, formZone } from "../src/domain/fitness";
import { steadyHour, timeline } from "../src/domain/sensors";
import { summarize } from "../src/domain/week";
import { skyline } from "../src/infrastructure/skyline";

test("Fitness uses exact daily measurements and previous day, without carrying forward gaps", () => {
  const dates = rollingRange("2024-03-02", "2024-03-02", 3).days;
  assert.deepEqual(dates, ["2024-02-29", "2024-03-01", "2024-03-02"]);
  const result = fitnessDays(
    dates,
    [
      { date: "2024-02-28", fatigue: 18 },
      { date: "2024-02-29", fitness: 9.6, fatigue: 20.4 },
      { date: "2024-03-02", fitness: 0, fatigue: 0 },
    ],
    [],
  );
  assert.equal(result[0]?.zone?.label, "Optimal");
  assert.equal(result[0]?.form?.toFixed(1), "-10.8");
  assert.equal(result[0]?.change?.toFixed(1), "2.4");
  assert.equal(result[1]?.form, null);
  assert.equal(result[2]?.change, null);
  assert.equal(result[2]?.form, 0);
  assert.deepEqual(
    [21, 20, 5, -10, -30, -31, null].map((v) => formZone(v)?.label),
    ["Transition", "Fresh", "Grey zone", "Optimal", "Optimal", "High risk", undefined],
  );
});
test("Measurements distinguish zero, missing, invalid and partial totals", () => {
  const a = {
    id: "a",
    name: "Ride",
    day: 0,
    sport: "Cycling" as const,
    minutes: 10,
    load: null,
    distanceMetres: 0,
  };
  const report = summarize([
    a,
    { ...a, id: "b", distanceMetres: 500, elevation: -5 },
    { ...a, id: "c", distanceMetres: null },
  ]);
  assert.deepEqual(report.distance, { value: 500, measured: 2 });
  assert.deepEqual(report.elevation, { value: null, measured: 0 });
  assert.equal(report.load, null);
});
test("Middle-hour drift requires complete, steady, paired readings", () => {
  const time = Array.from({ length: 4200 }, (_, i) => i);
  const power = time.map(() => 150);
  const heart = time.map((t) => (t < 2100 ? 120 : 126));
  assert.equal(steadyHour({ time, power, heart })?.drift.toFixed(2), "5.00");
  assert.equal(steadyHour({ time, heart }), null);
  assert.equal(
    steadyHour({ time, power, heart: heart.map((n, i) => (i >= 900 && i < 931 ? 0 : n)) }),
    null,
  );
  assert.equal(
    steadyHour({ time, power: power.map((n, i) => (i >= 900 && i < 1200 ? 180 : n)), heart }),
    null,
  );
  assert.equal(steadyHour({ time: time.map((t) => (t >= 900 ? t + 120 : t)), power, heart }), null);
  // The sample at 299 covers three seconds in the second block, giving exactly 270 s.
  const sparse = time.filter((t) => t < 3600 && (t <= 299 || t === 303 || t >= 333));
  assert.equal(
    steadyHour({ time: sparse, power: sparse.map(() => 150), heart: sparse.map(() => 120) })?.drift,
    0,
  );
  assert.equal(
    steadyHour({ time, power: time.map((t) => (t < 600 ? 165 : t < 900 ? 135 : 150)), heart })
      ?.watts,
    150,
  );
});
test("Downsampling leaves pauses empty and rejects misaligned streams", () => {
  const trace = timeline({ time: [0, 1, 4, 5], power: [0, 0, 180, 200], heart: [140, 150] }, 3);
  assert.deepEqual(trace?.watts, [0, null, 190]);
  assert.equal(trace?.pulse, null);
  assert.equal(timeline({ time: [0, 0], power: [2, 4] }), null);
});
test("Week labels use the year of the fourth day", () => {
  assert.equal(periodCaption("weekly", "2026-12-28", 1), "Week 53 · 2026");
  assert.equal(periodCaption("weekly", "2027-01-03", 0), "Week 01 · 2027");
});
test("An invalid or ignored chart leaves the summary usable", () => {
  const heart = Buffer.from([8, 7, 16, 75, 24, 84, 32, 2, 40, 2]).toString("base64");
  assert.equal(skyline(heart)?.source, "Heart rate");
  assert.equal(skyline(heart)?.peak, 84);
  assert.equal(skyline(heart, { heart: true }), undefined);
  assert.equal(skyline("CAcS/w=="), undefined);
  assert.equal(skyline(42), undefined);
});
