import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type CalendarIO,
  type Change,
  emptyDoc,
  type Fields,
  noteText,
  preferences,
  preferenceView,
  publish,
  readShared,
  recover,
  revision,
} from "../src/application/shared";
import { available, spread } from "../src/domain/allocation";
import { type CalendarEntry, calendarItems, draftWeeks } from "../src/domain/calendar";
import {
  type Amendment,
  manageable,
  planPatch,
  planValues,
  seasonBoundaries,
  weekContext,
} from "../src/domain/planChanges";
import { parseResource, readResource } from "../src/infrastructure/resources";

const owner = "i700";
const marker: CalendarEntry = {
  id: "12",
  category: "NOTE",
  name: "Base",
  updated: "v1",
  athlete_id: owner,
  created_by_id: owner,
  calendar_id: 1,
  start_date_local: "2027-01-04T00:00:00",
  end_date_local: "2027-01-11T00:00:00",
  description: "Phase: Base\nTrainLog sport: Cycling\nKeep this text",
};
test("Phase changes preserve other text, reject ambiguous notes and convert the inclusive end", () => {
  assert.deepEqual(planPatch(marker, { ...planValues(marker), name: "Build", end: "2027-01-31" }), {
    name: "Build",
    end_date_local: "2027-02-01T00:00:00",
    description: "Phase: Build\nTrainLog sport: Cycling\nKeep this text",
  });
  for (const description of [
    "Base",
    "Phase: Base",
    marker.description + "\nPhase: Recovery",
    marker.description + "\n[TrainLog/settings]",
  ])
    assert.equal(manageable({ ...marker, description }), false);
  assert.throws(() => planPatch(marker, { ...planValues(marker), start: "2027-02-29" }));
});
test("No native mutation for changed revisions, ownership, permissions, phase conflicts or missing records", async () => {
  for (const patch of [
    { updated: "v2" },
    { created_by_id: "coach" },
    { shared_event_id: 1 },
    { plan_folder_id: 4 },
    { structure_read_only: true },
    { name: "Changed" },
    { id: "13" },
  ]) {
    const { io, data } = store();
    data.push({ ...marker, ...patch });
    let calls = 0;
    io.amend = async () => {
      calls++;
      return "sent";
    };
    io.lookup = async () => null;
    const change: Amendment = { kind: "amend", before: marker, next: null };
    assert.deepEqual(await publish(io, [change], signal), ["Review changes"]);
    assert.equal(calls, 0);
  }
});
test("A stale adjacent season or changed training week invalidates approval", async () => {
  const { io, data } = store();
  const season = { ...marker, category: "SEASON_START", description: null };
  data.push(season, { ...season, id: "43", start_date_local: "2027-02-01" });
  let calls = 0;
  io.amend = async () => {
    calls++;
    return "sent";
  };
  io.lookup = async () => null;
  assert.deepEqual(
    await publish(
      io,
      [{ kind: "amend", before: season, next: null, boundaries: seasonBoundaries([season]) }],
      signal,
    ),
    ["Review changes"],
  );
  const start = "2027-01-04";
  assert.deepEqual(
    await publish(
      io,
      [
        {
          kind: "target",
          sport: "Cycling",
          load: 90,
          minutes: 0,
          distance: 0,
          date: start,
          context: weekContext(start, []),
        },
      ],
      signal,
    ),
    ["Review changes"],
  );
  data.splice(0, 2, marker, { ...marker, id: "45" });
  assert.deepEqual(
    await publish(
      io,
      [{ kind: "amend", before: marker, next: { ...planValues(marker), name: "Peak" } }],
      signal,
    ),
    ["Review changes"],
  );
  assert.equal(calls, 0);
});
test("A lost delete response is never replayed and prevents later changes", async () => {
  const { io, data } = store();
  data.push(marker);
  let calls = 0;
  io.amend = async () => {
    calls++;
    data.pop();
    throw Error("Lost");
  };
  io.lookup = async () => null;
  const change: Amendment = { kind: "amend", before: marker, next: null };
  const result = await publish(io, [change, change], signal);
  assert.equal(result[0], "Unconfirmed");
  assert.equal(calls, 1);
});
const signal = new AbortController().signal;
function store() {
  const data: CalendarEntry[] = [];
  let writes = 0;
  const io: CalendarIO = {
    owner,
    list: async () => data.slice(),
    create: async (body) => {
      const id = String(++writes);
      data.push({ ...body, id, athlete_id: owner, created_by_id: owner });
      return id;
    },
  };
  return { data, io };
}
const change = (values: Fields, doc = emptyDoc(), entity = "settings"): Change => ({
  kind: "revision",
  revision: revision(entity, doc, values, crypto.randomUUID()),
});
test("Planning distinguishes personal phases and targets from protected entries after caching", async (t) => {
  const range = { oldest: "2027-01-04", newest: "2027-01-10" };
  const base = {
    athlete_id: owner,
    created_by_id: owner,
    calendar_id: 1,
    start_date_local: range.oldest,
  };
  const phase = { ...base, category: "NOTE", description: "Phase: Base" };
  const target = { ...base, category: "TARGET", type: "Ride", time_target: 3600 };
  const entries = [
    phase,
    target,
    { ...phase, created_by_id: "coach" },
    { ...target, created_by_id: null },
    { ...phase, calendar_id: 2 },
    { ...target, shared_event_id: 5 },
    { ...phase, plan_folder_id: 7 },
    { ...target, structure_read_only: true },
    { ...phase, athlete_cannot_edit: true },
    { ...target, hide_from_athlete: true },
  ].map((e, i) => ({ ...e, id: String(i + 1) }));
  let fields: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    fields = url.searchParams.get("fields")?.split(",") ?? [];
    return Response.json(
      entries.map((e) => Object.fromEntries(Object.entries(e).filter(([k]) => fields.includes(k)))),
    );
  });
  const auth = { authorization: () => "synthetic", logout() {} };
  const result = await readResource(auth, owner, "events", range, signal);
  const cached = parseResource("events", result.value, range);
  const items = calendarItems(cached);
  assert.deepEqual(
    items.map((e) => e.locked),
    entries.map((_, i) => i >= 2),
  );
  assert.ok(cached.every((e) => !("athlete_id" in e) && !("created_by_id" in e)));
  const values = { minutes: 60, distance: 0, load: 0 };
  const preview = (i: number) =>
    draftWeeks(range.oldest, 1, values, items.slice(i, i + 1), "Cycling")[0]?.action;
  assert.equal(preview(1), "Already planned");
  assert.equal(preview(3), "Protected");
  const other = await readResource(auth, "other", "events", range, signal);
  assert.ok(calendarItems(parseResource("events", other.value, range)).every((e) => e.locked));
});
test("A personal calendar note with a provider-assigned UID verifies and restores all settings", async () => {
  const { data, io } = store();
  const create = io.create;
  io.create = (entry) => create({ ...entry, calendar_id: 1, uid: crypto.randomUUID() });
  const values = preferences({ appearance: "Dark" });
  assert.deepEqual(await publish(io, [change(values)], signal), ["Verified"]);
  const saved = (await readShared(io)).settings;
  assert.deepEqual(saved.values, values);
  assert.equal(preferenceView(saved.values).appearance, "Dark");
  const note = data[0];
  assert.ok(note);
  assert.throws(() => recover([note], "other"));
  for (const patch of [
    { calendar_id: 2 },
    { created_by_id: null },
    { created_by_id: "coach" },
    { shared_event_id: 123 },
    { athlete_cannot_edit: true },
  ]) {
    assert.throws(() => recover([{ ...note, ...patch }], owner));
  }
});
test("Two offline previews, independent fields, simultaneous creates, then clean device recovery", async () => {
  const { data, io } = store();
  const a = change({ first: "0" }),
    b = change({ period: "fortnight" });
  assert.equal(data.length, 0);
  assert.deepEqual(await Promise.all([publish(io, [a], signal), publish(io, [b], signal)]), [
    ["Verified"],
    ["Verified"],
  ]);
  const snapshot = await readShared(io);
  assert.deepEqual(recover([...data].reverse(), owner), snapshot);
  assert.deepEqual(snapshot.settings.values, { first: "0", period: "fortnight" });
  assert.equal(calendarItems(data).length, 0);
  assert.deepEqual(await publish(io, [a], signal), ["Review changes"]);
  assert.equal(data.length, 2);
});
test("A simultaneous edit to the same field stays visible, stale confirmation fails, explicit resolution converges", async () => {
  const { data, io } = store();
  await Promise.all(
    ["weekly", "monthly"].map((period) => publish(io, [change({ period })], signal)),
  );
  const snapshot = (await readShared(io)).settings;
  assert.deepEqual(snapshot.conflicts.period?.slice().sort(), ["monthly", "weekly"]);
  assert.deepEqual(await publish(io, [change({ period: "weekly" })], signal), ["Review changes"]);
  assert.equal(data.length, 2);
  assert.deepEqual(await publish(io, [change({ period: "fortnight" }, snapshot)], signal), [
    "Verified",
  ]);
  assert.deepEqual((await readShared(io)).settings.values, { period: "fortnight" });
  assert.deepEqual((await readShared(io)).settings.conflicts, {});
  assert.throws(() => recover(data.slice(1), owner));
});
test("Deleted, moved, malformed, protected and foreign notes cannot be silently replaced", async () => {
  const { data, io } = store();
  await publish(io, [change({ theme: "Ocean" })], signal);
  const snapshot = (await readShared(io)).settings;
  const edit = change({ theme: "Iris" }, snapshot);
  const note = data.pop();
  if (!note) throw Error();
  assert.deepEqual(await publish(io, [edit], signal), ["Review changes"]);
  assert.deepEqual(
    recover([{ ...note, start_date_local: "2027-01-02" }], owner).settings,
    snapshot,
  );
  for (const patch of [
    { created_by_id: "other" },
    { created_by_id: "coach" },
    { calendar_id: 12 },
    { shared_event_id: 7 },
    { description: "[TrainLog/3] {}" },
    { structure_read_only: true },
    { description: "[TrainLog/2] {" },
    { plan_workout_id: 2 },
  ]) {
    assert.throws(() => recover([{ ...note, ...patch }], owner));
  }
  assert.throws(() => recover([note], "wrong-owner"));
  assert.throws(() => recover([note, note], owner));
  assert.throws(() =>
    noteText(revision("settings", emptyDoc(), { apiKey: "no" }, crypto.randomUUID()), owner),
  );
  const p = preferences({ period: "fortnight", enabled: "Running", theme: "Ocean", refresh: 0 });
  assert.deepEqual(preferences(preferenceView(p)), p);
});
test("Goal changes preserve independent fields and support reviewed archival", async () => {
  const { io } = store(),
    key = crypto.randomUUID();
  const goal = {
    kind: "Performance",
    priority: "A",
    objective: "Sprint",
    sport: "Cycling",
    baseline: "500",
    target: "650",
    unit: "W",
    deadline: "2027-05-01",
    event: "",
    archived: "no",
  };
  assert.deepEqual(await publish(io, [change(goal, emptyDoc(), key)], signal), ["Verified"]);
  const doc = (await readShared(io)).goals[key];
  await publish(io, [change({ priority: "B" }, doc, key)], signal);
  await publish(io, [change({ target: "680" }, doc, key)], signal);
  const next = (await readShared(io)).goals[key];
  assert.deepEqual(next?.values, { ...goal, priority: "B", target: "680" });
  assert.deepEqual(await publish(io, [change({ archived: "yes" }, next, key)], signal), [
    "Verified",
  ]);
  assert.deepEqual(await publish(io, [change({ target: "700" }, next, key)], signal), [
    "Review changes",
  ]);
});
test("Lost response is read back exactly once. An interrupted batch stops without replay.", async () => {
  const { io, data } = store(),
    create = io.create;
  io.create = async (b) => {
    await create(b);
    throw Error();
  };
  const season: Change = { kind: "season", name: "Base", date: "2027-01-01" };
  const target: Change = {
    kind: "target",
    sport: "Cycling",
    minutes: 60,
    distance: 0,
    load: 50,
    date: "2027-01-04",
  };
  const phase: Change = {
    kind: "phase",
    name: "Build",
    objective: "Tempo",
    sport: "Cycling",
    date: "2027-01-04",
    end: "2027-01-24",
  };
  assert.deepEqual(await publish(io, [season, target, phase], signal), [
    "Verified",
    "Verified",
    "Verified",
  ]);
  assert.deepEqual(await publish(io, [season, target], signal), ["Review changes", "Skipped"]);
  assert.equal(data.length, 3);
  assert.equal(data[1]?.time_target, 3600);
  assert.equal(calendarItems(data).find((i) => i.phase)?.end, phase.end);
  const uncertain = {
    ...io,
    create: async () => {
      throw Error();
    },
  };
  assert.deepEqual(
    await publish(uncertain, [change({ first: "1" }), change({ refresh: "1" })], signal),
    ["Unconfirmed", "Skipped"],
  );
  assert.deepEqual(
    await publish(
      {
        ...io,
        list: async () => {
          throw Error();
        },
      },
      [change({ first: "1" })],
      signal,
    ),
    ["Not saved"],
  );
});
test("Availability and period totals survive rounding and constrain new targets", async () => {
  for (const mode of ["Even", "Progressive", "Build and recover", "Manual"] as const) {
    const v = spread(353, 4, mode, 4, "2,3,4,1");
    assert.equal(
      v.reduce((a, b) => a + b),
      353,
    );
    if (mode === "Build and recover") assert.ok(Number(v[3]) < Number(v[2]));
  }
  assert.throws(() => spread(100, 4, "Manual", 4, "1,1"));
  const { io, data } = store();
  data.push({
    category: "NOTE",
    start_date_local: "2027-01-04",
    end_date_local: "2027-01-11",
    id: "a",
    can_train_sports: ["Run"],
    max_training_time: 3600,
    training_availability: "LIMITED",
  });
  assert.equal(available("2027-01-04", "Running", calendarItems(data)), 420);
  assert.deepEqual(
    await publish(
      io,
      [
        {
          kind: "target",
          sport: "Cycling",
          minutes: 60,
          distance: 0,
          load: 50,
          date: "2027-01-04",
        },
      ],
      signal,
    ),
    ["Review changes"],
  );
});
test("Delayed native duplicates and protected records cannot be reported as a clean batch", async () => {
  const { data, io } = store();
  const season: Change = { kind: "season", name: "Base", date: "2027-01-01" };
  const create = io.create;
  io.create = async (b) => {
    const id = await create(b);
    data.push({
      ...b,
      id: "100",
      uid: "remote",
      athlete_id: owner,
      created_by_id: "coach",
      athlete_cannot_edit: true,
    });
    return id;
  };
  assert.deepEqual(await publish(io, [season, change({ period: "weekly" })], signal), [
    "Review changes",
    "Skipped",
  ]);
  assert.equal(data.length, 2);
  assert.deepEqual(await publish(io, [season], signal), ["Review changes"]);
  assert.equal(data.length, 2);
});
test("A proposal with intensity uses native dates and preserves the goal for the whole phase", async () => {
  const { data, io } = store();
  const phase: Change = {
    kind: "phase",
    sport: "Running",
    date: "2027-01-04",
    end: "2027-01-31",
    easy: 80,
    name: "Build",
    objective: "Consistency",
  };
  assert.deepEqual(await publish(io, [phase], signal), ["Verified"]);
  const result = calendarItems(data)[0];
  assert.equal(result?.objective, "Consistency");
  assert.equal(result?.easy.hr, 80);
  assert.equal(result?.end, "2027-01-31");
  assert.equal(result?.sport, "Running");
});
