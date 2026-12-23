import assert from "node:assert/strict";
import test from "node:test";
import { type Calendar, discover, tryPatch } from "../src/infrastructure/settingsNote";

function fixture() {
  const note = {
    id: 1,
    owner: "fixture",
    protected: false,
    description:
      'Préface 🚴\r\n[trainlog:settings:v1]\r\n{"version":1,"comparisonDays":42,"future":true}\r\n[/trainlog:settings]\r\nFooter',
  };
  const notes = [
    note,
    { ...note, id: 2, description: "[trainlog:goal:v1] one" },
    { ...note, id: 3, description: "[trainlog:goal:v1] two" },
  ];
  const calendar: Calendar = {
    list: async () => structuredClone({ notes, complete: true }),
    replace: async (id, body) => {
      assert.equal(id, 1);
      note.description = body;
    },
  };
  return { notes, note, calendar };
}

test("fixture lifecycle: discover without a cached ID and clean up only the marked note", async () => {
  const { note, notes, calendar } = fixture();
  const baseline = structuredClone(notes.slice(1));
  notes.shift();
  assert.equal(discover(await calendar.list(), "fixture"), null);
  const created = { ...note, id: 4 };
  notes.push(created);
  calendar.replace = async (id, value) => {
    if (id !== created.id) throw Error("wrong record");
    created.description = value;
  };
  assert.equal(await tryPatch(calendar, "fixture", { weekStart: 1 }), "observed");
  assert.equal(discover(await calendar.list(), "fixture")?.id, 4);
  const owned = discover(await calendar.list(), "fixture");
  assert.ok(owned);
  assert.equal(owned.settings.weekStart, 1);
  const index = notes.findIndex((n) => n.id === owned.id && n.id === created.id);
  assert.ok(index >= 0);
  notes.splice(index, 1);
  assert.deepEqual(notes, baseline);
});
test("two cold reads, unrelated fields, last explicit save, intact goals and prose", async () => {
  const { calendar, notes, note } = fixture();
  const goals = structuredClone(notes.slice(1));
  for (const patch of [
    { period: "monthly" },
    { comparisonDays: 30 },
    { comparisonDays: 90 },
  ] as const)
    assert.equal(await tryPatch(calendar, "fixture", patch), "observed");
  assert.deepEqual(discover(await calendar.list(), "fixture")?.settings, {
    version: 1,
    comparisonDays: 90,
    future: true,
    period: "monthly",
  });
  assert.ok(note.description.startsWith("Préface 🚴\r\n"));
  assert.ok(note.description.endsWith("\r\nFooter"));
  assert.deepEqual(notes.slice(1), goals);
});
test("absent, incomplete, duplicate, malformed, incompatible, wrong-owner and protected records", () => {
  const { note } = fixture();
  const read = (notes: (typeof note)[], complete = true) =>
    discover({ notes, complete }, "fixture");
  assert.equal(read([]), null);
  assert.throws(() => read([], false));
  assert.throws(() => read([note, note]));
  for (const description of [
    "[trainlog:settings:v1]",
    "[trainlog:settings:v2]",
    "[/trainlog:settings]",
    note.description.repeat(2),
    note.description.replace('"version":1', '"version":2'),
    note.description.replace("42", "999"),
    note.description + "é".repeat(2100),
  ])
    assert.throws(() => read([{ ...note, description }]));
  assert.throws(() => read([{ ...note, protected: true }]));
  assert.throws(() => read([{ ...note, owner: "other" }]));
  const record = read([note]);
  assert.ok(record);
  assert.throws(() => record.replace({ comparisonDays: 0 }));
  assert.throws(() => record.replace({ comparisonDays: 35 }));
  assert.throws(() => record.replace(JSON.parse('{"unauthorized":1}')));
});
test("uncertain response is read back exactly once without a blind retry", async () => {
  for (const persisted of [false, true]) {
    const { calendar } = fixture();
    const write = calendar.replace;
    let attempts = 0;
    calendar.replace = async (id, value) => {
      attempts++;
      if (persisted) await write(id, value);
      throw Error("lost response");
    };
    assert.equal(
      await tryPatch(calendar, "fixture", { weekStart: 2 }),
      persisted ? "observed" : "review",
    );
    assert.equal(attempts, 1);
  }
});
test("counterexample: simultaneous check-then-create without uniqueness duplicates notes", async () => {
  const { note } = fixture();
  const notes: (typeof note)[] = [];
  const create = async () => {
    const found = discover({ notes, complete: true }, "fixture");
    await Promise.resolve();
    if (!found) notes.push({ ...note, id: notes.length + 1 });
  };
  await Promise.all([create(), create()]);
  assert.equal(notes.length, 2);
  assert.throws(() => discover({ notes, complete: true }, "fixture"));
});
