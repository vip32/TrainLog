import assert from "node:assert/strict";
import { test } from "node:test";
import { adapt } from "../src/domain/adaptation";
import { adherence } from "../src/domain/adherence";
import { calendarItems } from "../src/domain/calendar";
import { shiftDay } from "../src/domain/fitness";
import { assess } from "../src/domain/guidance";
import { durability, efficiency } from "../src/domain/performance";
import { distribution } from "../src/domain/training";
import type { Activity } from "../src/domain/week";

const today = "2026-12-23";
const make = (ago: number): Activity => ({
  name: "A",
  start: shiftDay(today, -ago) + "T12:00:00",
  id: String(ago),
  day: 0,
  minutes: 60,
  load: 50,
  heartRate: 125,
  watts: 150,
  sport: "Cycling",
  hrZones: [1800, 1200, 600],
});
const activities = Array.from({ length: 5 }, (_, i) => [make(i * 7 + 1), make(i * 7 + 4)]).flat();
const readings = Array.from({ length: 36 }, (_, i) => ({
  date: shiftDay(today, -i),
  fitness: 42 - i / 6,
  fatigue: 30 + i / 5,
  subjective: 2,
  sleep: 28800,
  restingHR: 50,
}));
const sample = { today, activities, readings, calendar: [], partial: false, stale: false };
test("A rest note is explicit, a blank day is not. Illness blocks suggested load.", () => {
  const start_date_local = "2026-12-22";
  const plan = calendarItems([{ id: "1", category: "NOTE", name: "Rest day", start_date_local }]);
  const result = adherence({ oldest: "2026-12-21", newest: today }, today, plan, [make(1)], "All");
  assert.equal(result.recovery.length, 1);
  assert.equal(result.recovery[0]?.conflict, true);
  const calendar = calendarItems([{ id: "2", category: "SICK", start_date_local: today }]);
  assert.equal(adapt(assess({ ...sample, calendar }), calendar, "Cycling").proposal, null);
});
test("Review compares planned and actual volume, separates pending sessions and respects gaps and sport filters", () => {
  const range = { oldest: "2026-12-21", newest: "2026-12-27" };
  const workout = {
    category: "WORKOUT",
    type: "Ride",
    start_date_local: range.oldest,
    moving_time: 3600,
    distance: 25000,
  };
  const plan = calendarItems([
    { ...workout, id: "1" },
    { ...workout, id: "2" },
    { ...workout, id: "3", start_date_local: range.newest },
    { ...workout, id: "4", category: "NOTE", description: "HR Z1-Z2: 90%" },
    { ...workout, id: "5", category: "NOTE", training_availability: "UNAVAILABLE" },
  ]);
  const review = adherence(
    range,
    today,
    plan,
    [
      { ...make(2), paired: "1", load: null },
      { ...make(1), sport: "Running" },
    ],
    "Cycling",
  );
  assert.equal(review.linked, 1);
  assert.equal(review.unlinked.length, 1);
  assert.equal(review.upcoming, 1);
  assert.equal(review.other.length, 0);
  assert.deepEqual(
    review.volume.map((v) => [v.planned, v.actual]),
    [
      [120, 60],
      [50000, null],
      [null, null],
    ],
  );
  assert.equal(review.zones[0]?.target, 90);
  assert.equal(review.zones[0]?.coverage, 100);
  assert.equal(review.recovery[0]?.conflict, true);
});
test("Easy references follow dated phases and measured time. Limits include other sports.", () => {
  const range = { oldest: "2026-12-21", newest: "2026-12-27" };
  const event = { category: "NOTE", start_date_local: range.oldest };
  const items = calendarItems([
    { ...event, id: "1", description: "Phase: Base\nHR Z1-Z2: 90%" },
    {
      ...event,
      id: "2",
      start_date_local: "2026-12-22",
      description: "Phase: Build\nHR Z1-Z2: 60%",
    },
    { ...event, id: "3", max_training_time: 5400 },
  ]);
  const review = adherence(
    range,
    today,
    items,
    [make(2), { ...make(1), hrZones: [1200, 600] }, { ...make(2), sport: "Running" }],
    "Cycling",
  );
  assert.equal(review.zones[0]?.target, 80);
  assert.equal(review.zones[0]?.coverage, 75);
  assert.equal(review.recovery[0]?.conflict, true);
});
test("Next Monday reserves other sport commitments and never makes up missed load", () => {
  const model = assess(sample);
  const e = {
    id: "12",
    category: "TARGET",
    start_date_local: "2026-12-28",
    type: "Ride",
    load_target: 200,
    updated: "v1",
  };
  const propose = (rows: Parameters<typeof calendarItems>[0]) =>
    adapt(model, calendarItems(rows), "Cycling").proposal?.load;
  assert.equal(propose([]), 105);
  assert.equal(propose([{ ...e, type: "Run", load_target: 35 }]), 70);
  assert.equal(propose([{ ...e, start_date_local: "2026-12-14" }]), 100);
  assert.equal(propose([{ ...e, load_target: 50 }]), 52);
  assert.equal(propose([{ ...e, locked: true }]), undefined);
  assert.equal(propose([e, { ...e, id: "33" }]), undefined);
  assert.equal(
    propose([
      { ...e, category: "NOTE", description: "Phase: Taper", start_date_local: "2027-01-03" },
    ]),
    80,
  );
  assert.equal(propose([{ ...e, category: "WORKOUT", icu_training_load: 150 }]), undefined);
  assert.equal(adapt(model, [], "Running").proposal, null);
  assert.equal(adapt(assess({ ...sample, stale: true }), [], "Cycling").proposal, null);
  assert.equal(
    adapt(
      assess({ ...sample, readings: readings.map((r) => ({ ...r, subjective: 4 })) }),
      [],
      "Cycling",
    ).proposal?.load,
    80,
  );
});
test("Independent rolling windows use complete dates and unrounded values", () => {
  const a = assess(sample);
  assert.equal(a.recent, 100);
  assert.equal(a.baseline, 100);
  assert.equal(a.progress, true);
  assert.deepEqual(a.range, [100, 105]);
  const lift = { ...make(2), sport: "Other" as const, load: 80 };
  const b = assess({ ...sample, activities: [...activities, lift, lift] });
  assert.equal(b.recent, 180);
  assert.equal(b.progress, false);
  assert.equal(
    assess({ ...sample, activities: [...activities, { ...lift, start: today }] }).recent,
    100,
  );
});
test("Missing, stale, sparse, ignored or conflicting evidence cannot support progression", () => {
  for (const patch of [
    { partial: true },
    { stale: true },
    { calendar: null },
    { readings: readings.slice(1) },
    { activities: activities.slice(0, 4) },
    { activities: activities.map((a) => ({ ...a, load: null })) },
    { activities: activities.map((a) => ({ ...a, ignoreHeart: true })) },
    { activities: [...activities, { ...make(1), id: "another" }] },
  ]) {
    const result = assess({ ...sample, ...patch });
    assert.equal(result.progress, false);
    assert.equal(result.range, null);
    assert.ok(result.reasons.length);
  }
});
test("Respect fatigue, reported recovery and taper regardless of fitness", () => {
  for (const patch of [{ subjective: 4 }, { fatigue: 73 }, { sleep: 15000 }, { restingHR: 70 }]) {
    const result = assess({
      ...sample,
      readings: readings.map((d, i) => (i ? d : { ...d, ...patch })),
    });
    assert.equal(result.progress, false);
    assert.equal(result.range, null);
  }
  assert.equal(
    assess({
      ...sample,
      calendar: calendarItems([
        { id: "1", category: "NOTE", name: "Taper", start_date_local: today },
      ]),
    }).progress,
    false,
  );
});
test("Physiological boundaries cannot be inferred. Power, heart rate and pace stay separate", () => {
  const grouped = distribution([5, 10, 20, 5, 0, 9, 1], "Grouped");
  assert.deepEqual(
    grouped.map((b) => b.seconds),
    [15, 20, 15],
  );
  assert.equal(distribution([5, 10, 20], "Native").length, 3);
  assert.equal(efficiency(make(1)), 1.2);
  assert.equal(efficiency({ ...make(1), ignoreHeart: true }), null);
  assert.equal(durability(activities), null);
});
test("Durability requires comparable short and long sessions with usable signals", () => {
  const efforts = [90, 95, 60, 55].map((minutes, i) => ({
    ...make(i + 1),
    equipment: "road",
    minutes,
    watts: i < 2 ? 135 : 150,
    hrZones: [minutes * 60],
    zones: [{ id: "Z2", secs: minutes * 60 }],
  }));
  assert.equal(Math.round(durability(efforts)?.retention ?? 0), 90);
  assert.equal(durability(efforts.map((a, i) => (i ? a : { ...a, equipment: "gravel" }))), null);
  assert.equal(durability(efforts.map((a, i) => (i ? a : { ...a, hrZones: [100] }))), null);
  assert.equal(
    efficiency({
      ...make(1),
      zones: [
        { id: "SS", secs: 3600 },
        { id: "Z2", secs: 60 },
      ],
    }),
    null,
  );
  assert.equal(distribution([1, 1, 1, 1, 1, 1, 1, 0, 10], "Grouped")[2]?.seconds, 14);
});
