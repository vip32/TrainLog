import assert from "node:assert/strict";
import test from "node:test";
import { normalizeRange, retryAt, type Summary } from "../src/infrastructure/activities";
import { ActivityCache } from "../src/infrastructure/activityCache";

const day = (date: string) => ({ oldest: date, newest: date });
const dec = day("2026-12-31"),
  jan = day("2027-01-01");
const sample: Summary = {
  id: "ride",
  date: dec.oldest,
  name: "Spin",
  sport: "Cycling",
  load: 35,
  minutes: 41,
};
const live = new AbortController().signal;
test("a move into January preserves the other December activity and deletes only on a complete read", async () => {
  const cache = new ActivityCache();
  assert.equal(await cache.read(dec), undefined);
  await cache.replace(dec, { rows: [sample, { ...sample, id: "two" }], checkedAt: 1 }, live);
  await cache.replace(
    jan,
    { rows: [{ ...sample, date: jan.oldest, name: "Updated" }], checkedAt: 2 },
    live,
  );
  const both = await cache.read({ ...dec, newest: jan.oldest });
  assert.deepEqual(
    both?.rows.map((r) => r.id),
    ["two", "ride"],
  );
  assert.equal(both?.checkedAt, 1);
  await assert.rejects(cache.replace(jan, { rows: [], checkedAt: 3 }, AbortSignal.abort()));
  assert.equal((await cache.read(jan))?.rows[0]?.name, "Updated");
  await cache.replace(jan, { rows: [], checkedAt: 4 }, live);
  assert.deepEqual(await cache.read(jan), { rows: [], checkedAt: 4 });
  cache.close();
  assert.equal(await cache.read(dec), undefined);
});
test("conflicting duplicate IDs and invalid dates cannot establish coverage", () => {
  const a = { id: "a", type: "Ride", start_date_local: jan.oldest, moving_time: 900 };
  const result = normalizeRange(
    [a, { ...a, moving_time: 600 }, {}, { ...a, start_date_local: "2027-02-31" }],
    jan,
  );
  assert.equal(result.skipped, 3);
  assert.equal(result.rows.length, 1);
});
test("rate limits accept Retry-After seconds or dates and default to one minute", () => {
  assert.equal(retryAt("15", 100), 15100);
  assert.equal(retryAt("Thu, 01 Jan 1970 00:01:00 GMT", 100), 60000);
  assert.equal(retryAt(null, 100), 60100);
});
test("restricted year refresh keeps unconfirmed records without claiming full coverage", async () => {
  const cache = new ActivityCache();
  await cache.replace(dec, { rows: [sample], checkedAt: 1 }, live);
  await cache.replace(dec, { rows: [{ ...sample, id: "new" }], checkedAt: 2, partial: true }, live);
  const saved = await cache.read(dec);
  assert.equal(saved?.partial, true);
  assert.deepEqual(saved?.rows.map((r) => r.id).sort(), ["new", "ride"]);
  assert.equal((await cache.usage()).days, 0);
  await cache.replace(dec, { rows: [sample], checkedAt: 3 }, live);
  assert.deepEqual(await cache.read(dec), { rows: [sample], checkedAt: 3 });
});
