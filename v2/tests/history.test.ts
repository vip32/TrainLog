import assert from "node:assert/strict";
import test from "node:test";
import { normalizeRange, ReadFailure } from "../src/infrastructure/activities";
import { ActivityCache } from "../src/infrastructure/activityCache";
import { mapCalendarChange } from "../src/infrastructure/calendarChanges";
import { matches, plan } from "../src/infrastructure/history";
import { quotaError } from "../src/infrastructure/quota";
import { parseResource } from "../src/infrastructure/resources";

test("Only storage quota failures trigger cleanup and retry", () => {
  const error = new DOMException("full", "QuotaExceededError");
  assert.ok(quotaError(error));
  assert.ok(quotaError({ name: "AbortError", inner: error }));
  assert.ok(quotaError({ name: "BulkError", failures: [error] }));
  assert.ok(!quotaError(new DOMException("cancelled", "AbortError")));
});

const today = "2026-02-01";
const range = { oldest: "2026-01-01", newest: today };
const item = {
  id: "test",
  type: "Ride",
  start_date_local: today,
  moving_time: 60,
  icu_sync_date: "v1",
  icu_average_watts: 120,
};
const rows = normalizeRange([item], range).rows;
test("Profiles cross January and include previously cached empty years for deletion checks", () => {
  const policy = { profile: "Minimal", year: 2024, streams: false } as const;
  const index = [item, { ...item, id: "old", start_date_local: "2023-01-01" }];
  const tasks = plan(policy, today, [item], "2022-01-01");
  assert.equal(tasks[1]?.range.oldest, "2025-11-04");
  assert.ok(!tasks.some((t) => t.id));
  const balanced = plan({ ...policy, profile: "Balanced" }, today, index, "2022-01-01");
  assert.equal(balanced.filter((t) => t.kind === "activities").length, 5);
  assert.equal(balanced.filter((t) => t.id).length, 1);
  assert.equal(
    plan({ ...policy, profile: "Complete" }, today, index).filter((t) => t.id).length,
    4,
  );
  assert.equal(
    plan({ ...policy, profile: "Custom" }, today, [], "2023-01-01")[2]?.range.oldest,
    "2024-01-01",
  );
  assert.ok(matches(index, range, rows));
  assert.ok(!matches([{ ...item, icu_sync_date: "new" }], range, rows));
  assert.ok(!matches(index, range, []));
});
test("Resource projections reject ambiguous data and strip private fields", () => {
  assert.deepEqual(parseResource("settings", { timezone: "UTC", privateField: "discard" }, range), {
    timezone: "UTC",
  });
  assert.throws(() => parseResource("streams", [{ type: "latlng", data: [] }], range), ReadFailure);
  assert.throws(
    () => parseResource("wellness", [{ id: today }, { id: today }], range),
    ReadFailure,
  );
  assert.throws(() => parseResource("detail", item, range, "different"), ReadFailure);
  assert.throws(() => parseResource("power", [{ id: "test", watts: [300] }], range), ReadFailure);
  assert.deepEqual(
    parseResource("pace", [{ id: "test", times: [80, 200, null, null, null, null] }], range)
      .distances,
    [400, 1000, 1609, 3000, 5000, 10000],
  );
});
test("Short efforts retain their measured prefix and never shift gaps on a shared axis", () => {
  const power = parseResource(
    "power",
    {
      secs: [1, 5, 30],
      curves: [
        { id: "a", watts: [620, null, 380] },
        { id: "b", watts: [430] },
        { id: "c", watts: [] },
      ],
    },
    range,
  );
  assert.deepEqual(
    power.curves.map((c) => c.watts),
    [
      [620, null, 380],
      [430, null, null],
      [null, null, null],
    ],
  );
  const pace = parseResource(
    "pace",
    { distances: [400, 1000], curves: [{ id: "a", secs: [92] }] },
    range,
  );
  assert.deepEqual(pace.curves[0]?.secs, [92, null]);
  assert.throws(
    () =>
      parseResource("pace", { distances: [400], curves: [{ id: "a", times: [100, 240] }] }, range),
    ReadFailure,
  );
  assert.throws(() => parseResource("power", { secs: [5, 5], curves: [] }, range), ReadFailure);
});
test("Changing an old summary invalidates curves and that activity's sensors only", async () => {
  const cache = new ActivityCache(),
    signal = new AbortController().signal;
  await cache.replace(range, { rows, checkedAt: 1 }, signal);
  for (const activity of ["test", "other"]) {
    await cache.save(signal, undefined, {
      key: `streams:${activity}`,
      activity,
      kind: "streams",
      value: [],
      checkedAt: 1,
      bytes: 2,
      range,
    });
  }
  await cache.save(signal, undefined, {
    key: "power",
    kind: "power",
    value: { curves: [] },
    checkedAt: 1,
    bytes: 2,
    range,
  });
  await cache.replace(range, { rows, checkedAt: 2 }, signal);
  assert.ok(await cache.resource("power"));
  const edit = normalizeRange([{ ...item, icu_average_watts: 130 }], range);
  await cache.replace(range, { rows: edit.rows, checkedAt: 3 }, signal);
  assert.ok(!(await cache.resource("power")));
  assert.ok(!(await cache.resource("streams", "test")));
  assert.ok(await cache.resource("streams", "other"));
});
test("Synthetic calendar adapter maps reviewed fields and verifies the returned identity", () => {
  const start_date_local = "2026-01-01T00:00:00";
  const event = { id: "1", name: "Base", category: "SEASON_START", start_date_local };
  const create = mapCalendarChange(
    {
      category: "TARGET",
      fields: { start_date_local, name: "Weekly", type: "Ride", time_target: 60 },
    },
    undefined,
    undefined,
  );
  assert.equal(create.method, "POST");
  assert.ok(!create.verified([event], "1"));
  const change = { category: "SEASON_START", id: "1", fields: { name: "New" } } as const;
  assert.throws(() => mapCalendarChange(change, event, { ...event, name: "Concurrent" }));
  const edit = mapCalendarChange(change, event, event);
  assert.deepEqual(edit.body, { name: "New" });
  assert.ok(edit.verified([{ ...event, name: "New" }]));
  const remove = mapCalendarChange({ ...change, fields: {}, remove: true }, event, event);
  assert.ok(!remove.verified([event]));
  assert.ok(remove.verified([]));
});
