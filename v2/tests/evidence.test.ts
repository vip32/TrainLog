import assert from "node:assert/strict";
import test from "node:test";
import { attainment, calendarItems, planWeeks } from "../src/domain/calendar";
import { period, periodCaption } from "../src/domain/calendarWeek";
import {
  activityCsv,
  combineSources,
  possibleDuplicates,
  resolveIdentity,
  thresholdExperiment,
} from "../src/domain/evidence";
import { benchmark } from "../src/domain/performance";
import { trainingReport, zoneReport } from "../src/domain/training";
import type { Activity } from "../src/domain/week";
import { normalizeWeek } from "../src/infrastructure/activities";

const a: Activity = {
  id: "a",
  name: "Loop",
  start: "2026-12-21T10:00:00",
  sport: "Cycling",
  discipline: "Road",
  minutes: 60,
  day: 0,
  load: 60,
  watts: 130,
  ftp: 200,
  heartRate: null,
  equipment: "one",
  source: "device",
  externalId: "15",
};
test("Separate duplicate candidates from confirmed links and respect ignored signals", () => {
  const b = { ...a, id: "b", source: "phone", heartRate: 140, watts: 150 };
  assert.equal(possibleDuplicates([a, b]).length, 1);
  const shifted = { ...b, start: "2026-12-22T11:00:00" };
  assert.equal(possibleDuplicates([a, shifted]).length, 0);
  assert.equal(possibleDuplicates([a, { ...shifted, source: a.source }]).length, 1);
  assert.equal(resolveIdentity([a, b]).length, 2);
  assert.equal(resolveIdentity([a, a]).length, 1);
  const joined = combineSources(a, b, { power: "secondary" });
  assert.equal(joined.watts, 150);
  assert.equal(joined.heartRate, 140);
  assert.equal(joined.provenance?.heart, "b");
  assert.equal(combineSources({ ...a, ignorePower: true }, b, {}).watts, null);
  assert.equal(combineSources(a, { ...b, ignoreHeart: true }, {}).heartRate, null);
  assert.equal(trainingReport([joined], "All", 1).overallLoad, 60);
});
test("A changed activity title never changes a benchmark. Equipment and route matter", () => {
  const before = {
    ...a,
    id: "prev",
    name: "Renamed",
    start: "2026-12-12",
    heartRate: 121,
    route: "road",
  };
  const now = { ...a, heartRate: 120, route: "road" };
  const match = benchmark(
    [
      now,
      before,
      { ...before, id: "bad", equipment: "two" },
      { ...before, id: "off", route: "trail" },
    ],
    { oldest: "2026-12-20", newest: "2026-12-22" },
    30,
    false,
  );
  assert.equal(match?.matches.length, 1);
  assert.equal(match?.excluded.length, 2);
  assert.deepEqual(thresholdExperiment(a, 260), { recorded: 65, current: 50 });
  assert.equal(a.ftp, 200);
});
test("Coverage, zeros and fixed-duration zone targets", () => {
  const r = trainingReport(
    Array.from({ length: 4 }, (_, i) => ({
      ...a,
      id: String(i),
      minutes: 120,
      zones: [{ id: "Z1", secs: i < 2 ? 5400 : 0 }],
    })),
    "Cycling",
    1,
  );
  assert.equal(r.power.coverage, 37.5);
  const z = zoneReport(
    [
      {
        minutes: 100,
        zones: [
          { id: "Z1", secs: 4788 },
          { id: "Z3", secs: 1212 },
          { id: "SS", secs: 500 },
        ],
      },
    ],
    80,
  );
  assert.equal(z.easyPercent, 79.8);
  assert.equal(z.shortfall, 12);
  assert.equal(zoneReport([{ minutes: 60, zones: null }]).easyPercent, null);
});
test("Only targeted dates count and dated allocations take precedence", () => {
  const items = calendarItems([
    { id: "1", type: "Ride", start_date_local: "2026-12-21", category: "TARGET", load_target: 300 },
  ]);
  const weeks = planWeeks(
    { oldest: "2026-12-21", newest: "2027-01-03" },
    items,
    [
      { ...a, load: 200 },
      { ...a, id: "b", start: "2026-12-30", load: 150 },
    ],
    "Cycling",
  );
  const result = attainment(weeks, "load");
  assert.equal(result.covered, 1);
  assert.equal(result.period, 350);
  assert.equal(result.percent?.toFixed(1), "66.7");
  const range = { oldest: "2026-12-21", newest: "2026-12-22" };
  const full = { ...items[0]!, load: 350 };
  assert.equal(planWeeks(range, [full], [], "All")[0]?.load.estimate, 100);
  const booked = { ...full, category: "WORKOUT", load: 175 };
  assert.equal(planWeeks(range, [full, booked], [], "All")[0]?.load.estimate, 204);
  assert.equal(
    planWeeks(range, [full, booked, { ...booked, id: "3", start: "2026-12-24" }], [], "All")[0]
      ?.load.estimate,
    175,
  );
});
test("Local calendar boundaries, week 53 and daylight changes", () => {
  assert.equal(periodCaption("weekly", "2026-12-28", 1), "Week 53 · 2026");
  for (const month of [2, 9]) {
    const p = period("weekly", 0, 0, new Date(2026, month, 29));
    assert.equal(p.days.length, 7);
    assert.equal(new Date(p.oldest).getUTCDay(), 0);
  }
  const week = period("weekly", 1, 0, new Date(2026, 11, 21));
  const mapped = normalizeWeek(
    [
      {
        id: 1,
        name: "ride",
        type: "Ride",
        moving_time: 60,
        start_date_local: "2026-12-21T01:00:00",
        gear: { id: "bike" },
        route_id: 991,
        source: "GARMIN",
        icu_ftp: 210,
      },
    ],
    week,
  );
  assert.equal(mapped.activities[0]?.equipment, "bike");
  assert.equal(mapped.activities[0]?.route, "991");
});
test("CSV follows row order, escapes formula prefixes and preserves missing values and zero", () => {
  const csv = activityCsv(
    [{ ...a, id: "b", name: '=bad,"x"', distanceMetres: 1609.344, elevation: 0 }, a],
    true,
    true,
    false,
  );
  const lines = csv.split("\r\n");
  assert.match(lines[1]!, /^"b",/);
  assert.ok(lines[1]?.includes("'=bad,"));
  assert.ok(lines[1]?.includes('"1.000","0.0"'));
  assert.ok(lines[2]?.startsWith('"a",'));
});
