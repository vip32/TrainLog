import assert from "node:assert/strict";
import test from "node:test";
import { offsetFor, period } from "../src/domain/calendarWeek";
import { classifySport, trainingReport, zoneReport } from "../src/domain/training";

test("Local periods stay stable across week 53, DST and leap months", () => {
  const jan = new Date(2027, 0, 1, 1);
  const pair = period("fortnight", 1, 0, jan);
  assert.equal(pair.days.length, 14);
  assert.ok(pair.days.includes("2026-12-31") && pair.days.includes("2027-01-01"));
  assert.equal(
    period("fortnight", 1, 1, jan).oldest,
    period("fortnight", 1, 0, new Date(2027, 0, 15)).oldest,
  );
  assert.equal(period("weekly", 0, 0, new Date(2026, 2, 30)).oldest, "2026-03-29");
  assert.equal(period("monthly", 1, -1, new Date(2024, 2, 31)).days.length, 29);
  assert.equal(offsetFor("monthly", 1, "2026-12-31", jan), -1);
  assert.equal(offsetFor("fortnight", 1, pair.oldest, jan), 0);
  assert.throws(() => offsetFor("weekly", 1, "2026-02-31", jan));
});
test("Measured zone coverage excludes overlapping sweet spot time and keeps native Z7", () => {
  const data = zoneReport([
    {
      minutes: 180,
      zones: [
        { id: "Z1", secs: 4800 },
        { id: "Z2", secs: 2400 },
        { id: "SS", secs: 200 },
        { id: "Z7", secs: 3600 },
      ],
    },
    { minutes: 300 },
  ]);
  assert.equal(data.coverage, 37.5);
  assert.equal(data.bins[6], 3600);
  assert.equal(data.measured, 10800);
  assert.equal(zoneReport([{ minutes: 100 }]).easyPercent, null);
  const gap = zoneReport(
    [
      {
        minutes: 100,
        zones: [
          { id: "Z1", secs: 4788 },
          { id: "Z3", secs: 1212 },
        ],
      },
    ],
    80,
  );
  assert.equal(gap.easyPercent, 79.8);
  assert.equal(gap.shortfall, 12);
});
test("Discipline and overall load are independent of display filters", () => {
  assert.equal(classifySport("GravelRide").discipline, "Gravel");
  assert.equal(classifySport("VirtualRide").discipline, "Virtual");
  assert.equal(classifySport("Ride").discipline, "Road");
  assert.equal(classifySport("TrailRun").sport, "Running");
  const ride = {
    id: "a",
    name: "Session",
    minutes: 60,
    day: 0,
    load: 20,
    sport: "Cycling" as const,
  };
  const record = trainingReport(
    [
      ride,
      { ...ride, id: "b", sport: "Running", load: 15 },
      { ...ride, id: "c", sport: "Other", load: 10, minutes: 60000 },
    ],
    "Cycling",
    7,
  );
  assert.equal(record.load, 20);
  assert.equal(record.overallLoad, 45);
  assert.equal(record.activities.length, 1);
  assert.equal(trainingReport([{ ...ride, minutes: 60000 }], "All", 7).longDurations, 1);
});
