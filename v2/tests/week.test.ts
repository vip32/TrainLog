import assert from "node:assert/strict";
import test from "node:test";
import { weekReport } from "../src/application/week";

test("load coverage distinguishes missing readings from zero", () => {
  const ride = {
    id: "a",
    sport: "Cycling",
    day: 1,
    minutes: 30,
    name: "Example",
    load: null,
  } as const;
  assert.equal(weekReport([ride]).load, null);
  const w = weekReport([ride, { ...ride, id: "b", load: 0 }]);
  assert.equal(w.minutes, 60);
  assert.equal(w.days[1], 60);
  assert.equal(w.load, 0);
  assert.equal(w.measured, 1);
  assert.throws(() => weekReport([{ ...ride, day: 7 }]));
});
