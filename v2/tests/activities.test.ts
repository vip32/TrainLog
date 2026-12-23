import assert from "node:assert/strict";
import test from "node:test";
import { weekReport } from "../src/application/week";
import { calendarWeek } from "../src/domain/calendarWeek";
import { normalizeWeek } from "../src/infrastructure/activities";

test("local Monday through Sunday includes year and daylight saving boundaries", () => {
  const jan = calendarWeek(0, new Date(2027, 0, 3, 23, 59));
  assert.equal(jan.oldest, "2026-12-28");
  assert.equal(jan.newest, "2027-01-03");
  const march = calendarWeek(-1, new Date(2026, 2, 30, 0, 1));
  assert.equal(march.oldest, "2026-03-23");
  assert.equal(march.newest, "2026-03-29");
});

test("weekly read deduplicates IDs, filters dates and flags incomplete records", () => {
  const week = calendarWeek(0, new Date(2026, 11, 23));
  const sample = {
    id: 1,
    start_date_local: "2026-12-27T23:59:59",
    type: "VirtualRide",
    moving_time: 31,
  };
  const data = normalizeWeek(
    [
      sample,
      { ...sample, id: "1" },
      { ...sample, id: "off", start_date_local: "2026-12-28" },
      { ...sample, id: 2, moving_time: -1 },
      {
        ...sample,
        id: 3,
        start_date_local: "2026-12-21T00:00:00",
        type: "TrailRun",
        icu_training_load: 0,
      },
      { ...sample, id: 4, type: "Swim" },
    ],
    week,
  );
  assert.equal(data.skipped, 1);
  assert.deepEqual(
    data.activities.map((a) => [a.sport, a.day, a.load]),
    [
      ["Running", 0, 0],
      ["Cycling", 6, null],
      ["Other", 6, null],
    ],
  );
  assert.equal(weekReport(data.activities).measured, 1);
  assert.throws(() => normalizeWeek({ error: "offline" }, week));
});
