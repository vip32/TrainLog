import assert from "node:assert/strict";
import test from "node:test";
import { type CalendarEntry, calendarItems, draftWeeks, planWeeks } from "../src/domain/calendar";
import { benchmark, bestEfforts, groups, referenceRange, seasons } from "../src/domain/performance";
import type { Activity } from "../src/domain/week";

const ride: Activity = {
  name: "Ride",
  id: "a",
  day: 0,
  sport: "Cycling",
  start: "2026-12-21T11:00:00",
  minutes: 60,
  load: 47,
  watts: 140,
  heartRate: 130,
  discipline: "Road",
};
const week = { oldest: "2026-12-21", newest: "2026-12-27" };
const target: CalendarEntry = {
  id: "1",
  category: "TARGET",
  start_date_local: "2026-12-21",
  type: "Ride",
  load_target: 85,
  distance_target: 50000,
  time_target: 10800,
};
test("Adjacent season starts clip weeks and months without duplicate days", () => {
  const m = { ...target, category: "SEASON_START", start_date_local: "2026-12-18" };
  const list = seasons([m, { ...m, id: "2", start_date_local: "2027-01-03" }], "2027-01-05");
  assert.equal(list.native[1]?.newest, "2027-01-02");
  assert.equal(list.native[0]?.newest, "2027-01-05");
  assert.equal(seasons([m, { ...m, id: "2" }], "2027-01-05").conflict, true);
  for (const mode of ["weekly", "monthly", "fortnight"] as const) {
    const rows = groups(
      { oldest: "2026-12-18", newest: "2027-01-02" },
      [ride, { ...ride, start: "2027-01-02" }, { ...ride, start: "2027-01-03" }],
      mode,
      0,
    );
    assert.equal(
      rows.reduce((n, r) => n + r.items.length, 0),
      2,
    );
    assert.equal(rows[0]?.oldest, "2026-12-18");
    assert.equal(rows.at(-1)?.newest, "2027-01-02");
    if (mode === "weekly") assert.equal(rows[0]?.newest, "2026-12-19");
  }
});
test("Weekly targets retain native boundaries, exclude other sports and reconcile split totals", () => {
  const items = calendarItems([target]);
  const activities = [ride, { ...ride, sport: "Running" as const, minutes: 120 }];
  const first = planWeeks({ ...week, newest: "2026-12-23" }, items, activities, "All")[0];
  const second = planWeeks({ ...week, oldest: "2026-12-24" }, items, activities, "All")[0];
  assert.equal(first?.minutes.done, 60);
  assert.equal(first?.distance.done, null);
  assert.equal(first?.minutes.total, 180);
  assert.equal((first?.load.estimate ?? 0) + (second?.load.estimate ?? 0), 85);
  assert.equal(second?.load.done, 0);
  assert.equal(planWeeks(week, items, activities, "Running")[0]?.load.total, 0);
  assert.equal(planWeeks(week, [...items, ...items], activities, "All")[0]?.duplicates, true);
});
test("V1 phase descriptions, optional sports and protected targets survive draft previews", () => {
  const phase = {
    ...target,
    category: "NOTE",
    type: null,
    description: "Phase: Winter base\nTrainLog sport: running\nWeekly seconds: 3600\nHR Z1-Z2: 75%",
    end_date_local: "2026-12-28",
  };
  const item = calendarItems([phase])[0];
  assert.equal(item?.phase, "Winter base");
  assert.equal(item?.sport, "Running");
  assert.equal(item?.minutes, 60);
  assert.equal(item?.easy.hr, 75);
  assert.equal(item?.end, "2026-12-27");
  const values = { minutes: 120, distance: 0, load: 100 };
  const weeks = draftWeeks(
    week.oldest,
    2,
    values,
    calendarItems([{ ...target, structure_read_only: true }]),
    "Cycling",
  );
  assert.deepEqual(
    weeks.map((w) => w.action),
    ["Protected", "Proposed"],
  );
  assert.throws(() => draftWeeks("2026-12-22", 2, values, [], "Cycling"));
  assert.throws(() => draftWeeks(week.oldest, 2, { ...values, minutes: 10081 }, [], "Cycling"));
});
test("Reference windows handle leap years, custom lookbacks and all-time overlap", () => {
  const month = { oldest: "2024-03-01", newest: "2024-03-31" };
  assert.deepEqual(referenceRange(month, "Last", 42, month.newest), {
    oldest: "2024-02-01",
    newest: "2024-02-29",
  });
  assert.equal(referenceRange(week, "Prior", 35, week.newest).oldest, "2026-11-16");
  assert.equal(referenceRange(week, "YTD", 42, week.newest).newest, "2026-12-20");
  assert.equal(referenceRange(week, "STD", 42, week.newest, "2026-11-01").oldest, "2026-11-01");
  const all = referenceRange(week, "All time", 42, week.newest);
  const efforts = bestEfforts(
    {
      secs: [1, 5],
      curves: [
        { id: "a", watts: [675, null] },
        { id: "bad", watts: [995, 700] },
      ],
    },
    [ride, { ...ride, id: "bad", ignorePower: true }],
    week,
    all,
    false,
  );
  assert.equal(efforts[0]?.current?.value, 675);
  assert.equal(efforts[0]?.prior?.activity.id, "a");
  assert.equal(efforts[1]?.current, undefined);
  const run = { ...ride, sport: "Running" as const };
  assert.equal(
    bestEfforts(
      { distances: [1000], curves: [{ id: "a", times: [300] }] },
      [run],
      week,
      all,
      true,
    )[0]?.current?.value,
    12,
  );
});
test("Benchmarks require the same discipline, setting, comparable duration and HR", () => {
  const earlier = { ...ride, id: "b", start: "2026-12-01", watts: 125 };
  const rows = [
    ride,
    earlier,
    { ...earlier, indoor: true },
    { ...earlier, discipline: "Gravel" },
    { ...earlier, heartRate: 140 },
    { ...earlier, minutes: 90 },
    { ...earlier, ignorePower: true },
  ];
  const data = benchmark(rows, week, 42, false);
  assert.equal(data?.matches.length, 1);
  assert.equal(data?.mean, 125);
  assert.equal(benchmark(rows, week, 7, false)?.mean, null);
});
