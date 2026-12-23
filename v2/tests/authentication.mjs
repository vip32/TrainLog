import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, firefox } from "playwright";

const hosted = "https://vip32.github.io/TrainLog/";
const loopback = "http://127.0.0.1:8765/";
const approved = process.env.TRAINLOG_OAUTH_APPROVED === "true";
const enabled = approved ? "dist" : "test-results/auth-test";
const pending = approved ? "test-results/auth-test" : "dist";
const registeredLocal = "http://localhost:5173/";
const personalSlot = "trainlog:v2:personal:key";
const fixtureKey = "synthetic-personal";
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const saved = (page) => page.evaluate((slot) => localStorage.getItem(slot), personalSlot);
const errors = [];
const allReads = "ACTIVITY:READ,WELLNESS:READ,CALENDAR:READ,SETTINGS:READ";
async function setup(browser, folder, base, profile) {
  const context = profile
    ? await browser.launchPersistentContext(profile, { serviceWorkers: "block" })
    : await browser.newContext({ serviceWorkers: "block" });
  context.setDefaultTimeout(7500);
  context.on("weberror", (e) => errors.push(e.error().name));
  const mock = {
    method: profile ? "oauth" : "key",
    status: 200,
    reads: [],
    exchanges: 0,
    owner: "test",
  };
  let challenge;
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.protocol === "file:") return route.continue();
    if (url.href.startsWith(base)) {
      const file = url.pathname.slice(new URL(base).pathname.length) || "index.html";
      if (["index.html", "app.css", "app.js", "TrainLog.html"].includes(file))
        return route.fulfill({ path: resolve(folder, file) });
    }
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,OPTIONS",
    };
    if (url.origin === "https://intervals.icu") {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (folder === enabled && url.pathname === "/oauth/authorize") {
        const q = url.searchParams;
        assert.equal(q.get("client_id"), "2747");
        assert.equal(q.get("redirect_uri"), base);
        assert.equal(
          q.get("scope"),
          mock.askWrite ? allReads.replace("CALENDAR:READ", "CALENDAR:WRITE") : allReads,
        );
        assert.equal(q.get("code_challenge_method"), "S256");
        challenge = q.get("code_challenge");
        const dest = `${base}?code=test&state=${q.get("state")}`;
        return route.fulfill({
          contentType: "text/html",
          body: `<script>location.replace(${JSON.stringify(dest)})</script>`,
        });
      }
      if (folder === enabled && url.pathname === "/api/oauth/token") {
        const form = new URLSearchParams(req.postData());
        assert.equal(req.method(), "POST");
        assert.equal(form.get("client_id"), "2747");
        assert.equal(form.get("redirect_uri"), base);
        assert.equal(form.has("client_secret"), false);
        assert.equal(
          createHash("sha256").update(form.get("code_verifier")).digest("base64url"),
          challenge,
        );
        mock.exchanges++;
        return route.fulfill({
          headers,
          json: {
            token_type: "Bearer",
            access_token: "synthetic",
            scope: mock.grant ?? "ACTIVITY:READ",
            athlete: { id: "test" },
          },
        });
      }
      if (url.pathname === "/api/v1/athlete/0") {
        assert.equal(mock.method, "key");
        assert.equal(req.method(), "GET");
        assert.ok(
          req.headers().authorization ===
            `Basic ${Buffer.from(`API_KEY:${fixtureKey}`).toString("base64")}`,
        );
        return route.fulfill({
          headers,
          status: mock.status,
          json: { id: mock.owner, name: "Ignored profile data" },
        });
      }
      if (url.pathname === "/api/v1/athlete/0/events" && url.searchParams.has("category")) {
        assert.equal(req.method(), "GET");
        return route.fulfill({
          headers,
          json: url.searchParams.get("category") === "SEASON_START" ? (mock.markers ?? []) : [],
        });
      }
      if (["/api/v1/athlete/0/wellness", "/api/v1/athlete/0/events"].includes(url.pathname)) {
        assert.equal(req.method(), "GET");
        return route.fulfill({ headers, json: [] });
      }
      if (url.pathname === "/api/v1/athlete/0/activities") {
        assert.equal(req.method(), "GET");
        const auth =
          mock.method === "key"
            ? `Basic ${Buffer.from(`API_KEY:${fixtureKey}`).toString("base64")}`
            : "Bearer synthetic";
        assert.ok(req.headers().authorization === auth);
        assert.ok(!url.href.includes(fixtureKey));
        const day = url.searchParams.get("oldest");
        mock.reads.push([day, url.searchParams.get("newest")]);
        const ride = {
          id: "test-ride",
          name: "Morning spin",
          type: "GravelRide",
          moving_time: 4200,
          start_date_local: `${day}T08:30:00`,
          icu_training_load: 47,
        };
        if (mock.range && day <= "2026-12-21" && url.searchParams.get("newest") >= "2026-12-23")
          return mock.range(route, headers, { ...ride, start_date_local: "2026-12-21T08:30:00" });
        if (mock.respond && day === "2026-12-21") return mock.respond(route, headers, ride);
        return route.fulfill({
          headers,
          status: mock.status,
          json: mock.status !== 200 ? {} : day === "2026-12-21" ? [ride] : [],
        });
      }
    }
    errors.push(url.origin + url.pathname);
    return route.abort();
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(2026, 11, 23, 12));
  await page.goto(base);
  return { page, mock };
}
async function connect(page, remember) {
  await page.locator("#credential").fill(fixtureKey);
  await page.getByLabel("Remember this device").setChecked(remember);
  await click(page, "Connect");
}
const loaded = (page) => page.getByText("Morning spin").waitFor();

async function calendarSaves(browser) {
  const entries = [];
  const mutations = [];
  let raceOnNextRead = false;
  let version = 0;
  const dayAgo = (i) => new Date(Date.UTC(2026, 11, 23 - i)).toISOString().slice(0, 10);
  let fatigue = 2;
  let nextId = 0;
  const writes = [];
  const grants = new Map();
  async function device(write) {
    const { page, mock } = await setup(browser, enabled, hosted);
    mock.method = "oauth";
    grants.set(page, mock);
    mock.askWrite = write;
    mock.grant = write ? allReads.replace("CALENDAR:READ", "CALENDAR:WRITE") : allReads;
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
    };
    await page.context().route("https://intervals.icu/api/v1/athlete/0/events**", async (route) => {
      const req = route.request(),
        q = new URL(req.url()).searchParams;
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      assert.equal(req.headers().authorization, "Bearer synthetic");
      const id = /events\/(\d+)$/.exec(new URL(req.url()).pathname)?.[1];
      if (id) {
        const index = entries.findIndex((e) => String(e.id) === id);
        if (index < 0) return route.fulfill({ status: 404, headers });
        const entry = entries[index];
        if (raceOnNextRead && req.method() === "GET") {
          raceOnNextRead = false;
          entry.updated = String(++version);
        }
        if (req.method() !== "GET") {
          assert.ok(mock.askWrite && mock.grant.includes("CALENDAR:WRITE"));
          mutations.push(req.method());
          if (req.method() === "DELETE") {
            assert.equal(q.get("others"), "false");
            entries.splice(index, 1);
            return route.fulfill({ status: 204, headers });
          }
          assert.equal(req.method(), "PUT");
          const patch = req.postDataJSON();
          assert.deepEqual(
            Object.keys(patch).sort(),
            entry.category === "NOTE"
              ? ["description", "name"]
              : entry.category === "TARGET"
                ? ["load_target"]
                : ["name"],
          );
          Object.assign(entry, patch, { updated: String(++version) });
        }
        return route.fulfill({ headers, json: entry });
      }
      if (req.method() === "POST") {
        assert.ok(mock.askWrite && mock.grant.includes("CALENDAR:WRITE"));
        assert.equal(q.get("upsertOnUid"), "false");
        const body = req.postDataJSON();
        assert.equal(body.id, undefined);
        const event = {
          ...body,
          id: ++nextId,
          updated: String(++version),
          calendar_id: 1,
          uid: crypto.randomUUID(),
          athlete_id: "test",
          created_by_id: "test",
        };
        entries.push(event);
        writes.push(body.category);
        return route.fulfill({ headers, json: event });
      }
      assert.equal(req.method(), "GET");
      const fields = q.get("fields").split(",");
      const json = entries
        .filter(
          (e) =>
            (!q.get("category") || e.category === q.get("category")) &&
            e.start_date_local >= q.get("oldest") &&
            e.start_date_local.slice(0, 10) <= q.get("newest").slice(0, 10),
        )
        .map((entry) =>
          Object.fromEntries(Object.entries(entry).filter(([k]) => fields.includes(k))),
        );
      return route.fulfill({ headers, json });
    });
    for (const kind of ["activities", "wellness"]) {
      await page
        .context()
        .route("https://intervals.icu/api/v1/athlete/0/" + kind + "**", async (route) => {
          const req = route.request();
          if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
          assert.equal(req.method(), "GET");
          const q = new URL(req.url()).searchParams;
          const json = [];
          for (let i = 35; i >= 0; i--) {
            const date = dayAgo(i);
            if (date < q.get("oldest") || date > q.get("newest")) continue;
            if (kind === "wellness")
              json.push({ id: date, ctl: 45, atl: 30, fatigue, sleepSecs: 28800, restingHR: 50 });
            else if ([2, 5].includes(i % 7))
              json.push({
                id: "ride-" + i,
                name: i === 2 ? "Morning spin" : "Training ride",
                type: "Ride",
                start_date_local: date + "T09:00:00",
                moving_time: 3600,
                icu_training_load: 50,
                icu_hr_zone_times: [1800, 1200, 600],
              });
          }
          return route.fulfill({ headers, json });
        });
    }
    await page.getByLabel("Allow calendar saves").setChecked(write);
    await click(page, "Connect with Intervals.icu");
    if (write) await loaded(page);
    else await page.getByRole("button", { name: "Account", exact: true }).waitFor();
    return page;
  }
  async function account(page, name) {
    await click(page, "Account");
    await page.getByRole("link", { name, exact: true }).click();
  }
  async function approve(page) {
    await click(page, "Approve and save");
    await page.getByText("Saved and verified in your calendar.").waitFor();
    await click(page, "Done");
  }
  const pc = await device(true);
  await account(pc, "Settings");
  await pc
    .getByRole("combobox", { name: "Training period", exact: true })
    .selectOption("fortnight");
  await click(pc, "Review settings");
  await click(pc, "Cancel");
  assert.equal(writes.length, 0);
  await click(pc, "Review settings");
  await approve(pc);
  assert.equal(writes.length, 1);
  await account(pc, "Planning");
  await click(pc, "Add goal");
  await pc.getByLabel("Objective", { exact: true }).fill("Ride 200 km");
  await click(pc, "Review goal");
  assert.equal(writes.length, 1);
  await approve(pc);
  await pc.getByText("Ride 200 km", { exact: true }).waitFor();
  await pc.getByLabel("Season name").fill("Test season");
  await pc.getByLabel("Season start", { exact: true }).fill("2026-10-01");
  await click(pc, "Review season");
  await approve(pc);
  await click(pc, "Preview a plan");
  await pc.getByLabel("First Monday").fill("2027-01-04");
  await pc.getByLabel("Phase name (optional)").fill("Build");
  await pc.getByLabel("Minutes per week").fill("180");
  await pc.getByLabel("Weeks", { exact: true }).fill("3");
  await pc.getByRole("combobox", { name: "Distribution", exact: true }).selectOption("Progressive");
  await click(pc, "Review plan");
  await pc.locator(".review-choice input").last().uncheck();
  await approve(pc);
  assert.deepEqual(writes, ["NOTE", "NOTE", "SEASON_START", "NOTE", "TARGET", "TARGET"]);
  assert.equal(entries[3].end_date_local, "2027-01-25T00:00:00");
  assert.ok(entries[4].time_target < entries[5].time_target);
  const phone = await device(false);
  await phone.setViewportSize({ width: 360, height: 800 });
  await account(phone, "Settings");
  await phone.waitForFunction(() => location.hash.includes("period=fortnight"));
  await account(phone, "Planning");
  await phone.getByText("Ride 200 km", { exact: true }).waitFor();
  await click(phone, "Jump to date");
  const date = phone.getByLabel("Date", { exact: true });
  await date.fill("2027-01-04");
  await date.press("Enter");
  const phase = phone.locator(".plan-row").filter({ hasText: "Build" });
  const target = phone.getByRole("row").filter({ hasText: "Cycling" }).first();
  await phase.waitFor();
  await target.waitFor();
  assert.doesNotMatch(await phase.innerText(), /Protected/);
  assert.doesNotMatch(await target.innerText(), /Protected/);
  assert.ok(await phone.getByRole("button", { name: "Add goal" }).isDisabled());
  await phone.getByText(/Season starts · 1/).waitFor();
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await phone.screenshot({ path: "test-results/dashboard-planning7.png", fullPage: true });
  await account(phone, "Settings");
  const upgrade = grants.get(phone);
  upgrade.askWrite = true;
  upgrade.grant = allReads.replace("CALENDAR:READ", "CALENDAR:WRITE");
  await click(phone, "Allow calendar saves");
  await phone.getByText("Calendar saves enabled", { exact: false }).waitFor();
  assert.ok(phone.url().includes("#/settings"));
  assert.equal(entries.length, 6);
  await account(pc, "Settings");
  const theme = (p) => p.getByRole("combobox", { name: "Theme", exact: true });
  const first = (p) => p.getByRole("combobox", { name: "First day of week", exact: true });
  await theme(pc).selectOption("Ocean");
  await first(phone).selectOption("0");
  await click(pc, "Review settings");
  await click(phone, "Review settings");
  await approve(pc);
  await approve(phone);
  assert.equal(entries.length, 8);
  await click(pc, "Refresh");
  await click(phone, "Refresh");
  await pc.waitForFunction(() => location.hash.includes("first=0"));
  await phone.waitForFunction(() => location.hash.includes("theme=Ocean"));
  await theme(pc).selectOption("Iris");
  await theme(phone).selectOption("Ember");
  await click(pc, "Review settings");
  await click(phone, "Review settings");
  await approve(pc);
  await click(phone, "Approve and save");
  await phone.getByText(/Calendar changes overlap/).waitFor();
  assert.equal(entries.length, 9);
  await click(phone, "Done");
  await account(pc, "Planning");
  await click(pc, "Jump to date");
  const when = pc.getByLabel("Date", { exact: true });
  await when.fill("2027-01-04");
  await when.press("Enter");
  for (const [kind, field, value] of [
    ["phase", "Phase name", "Endurance"],
    ["target", "Training load", "120"],
    ["season", "Season name", "Road season"],
  ]) {
    const edit = pc.getByRole("button", { name: new RegExp("^Edit " + kind + " ·") }).first();
    const open = async () => {
      if (kind === "season") {
        const toggle = pc.getByText(/Season starts · 1/);
        await toggle.waitFor();
        if (!(await toggle.evaluate((el) => el.parentElement.open))) await toggle.click();
      }
      await edit.click();
    };
    await open();
    await click(pc, "Review deletion");
    if (kind === "phase") {
      raceOnNextRead = true;
      await click(pc, "Approve and delete");
      await pc.getByText(/Calendar changes overlap/).waitFor();
      assert.deepEqual(mutations, []);
      await click(pc, "Done");
      await open();
      await click(pc, "Review deletion");
    }
    await click(pc, "Cancel");
    assert.equal(mutations.length % 2, 0);
    await pc.getByRole("dialog").getByLabel(field, { exact: true }).fill(value);
    await click(pc, "Review changes");
    await approve(pc);
    await open();
    await pc
      .getByRole("dialog")
      .getByLabel(field, { exact: true })
      .evaluate((el, v) => {
        if (el.value !== v) throw Error("Updated value missing");
      }, value);
    await click(pc, "Review deletion");
    await click(pc, "Approve and delete");
    await pc.getByText("Deleted and verified in your calendar.").waitFor();
    await click(pc, "Done");
  }
  assert.deepEqual(mutations, ["PUT", "DELETE", "PUT", "DELETE", "PUT", "DELETE"]);
  assert.equal(entries.length, 6);
  assert.ok(
    entries.some((e) => e.category === "TARGET" && e.start_date_local.startsWith("2027-01-11")),
  );
  await click(pc, "Jump to date");
  await when.fill(dayAgo(0));
  await when.press("Enter");
  await pc.getByRole("heading", { name: /Training adherence/ }).waitFor();
  await click(pc, "Review suggested target");
  await click(pc, "Cancel");
  assert.equal(entries.length, 6);
  await click(pc, "Review suggested target");
  await approve(pc);
  const suggested = entries.find(
    (e) => e.category === "TARGET" && e.start_date_local.startsWith("2026-12-28"),
  );
  assert.equal(suggested.load_target, 105);
  fatigue = 4;
  await account(phone, "Planning");
  await click(phone, "Refresh");
  await click(phone, "Review adjustment");
  await phone
    .getByRole("dialog")
    .getByText(/80 load/)
    .waitFor();
  await phone.screenshot({ path: "test-results/review-load-mobile.png" });
  await approve(phone);
  assert.equal(suggested.load_target, 80);
  assert.equal(entries.length, 7);
  await phone.context().close();
  await pc.context().close();
  console.log(
    "Calendar approval, cancelled draft, settings, goals, seasons, selective batch and fresh read-only phone passed",
  );
}
async function rememberedOAuth(engine) {
  const profile = await mkdtemp(resolve(tmpdir(), "trainlog-restart-"));
  let context;
  const launch = async () => {
    const app = await setup(engine, enabled, hosted, profile);
    context = app.page.context();
    return app;
  };
  const option = (page) => page.getByLabel("Remember me on this device");
  const signIn = async (page) => {
    await option(page).check();
    assert.ok(await page.getByLabel("Cache training data on this device").isChecked());
    await click(page, "Connect with Intervals.icu");
    await loaded(page);
    await page.getByRole("button", { name: /Device cache/ }).waitFor();
  };
  try {
    const first = await launch();
    await signIn(first.page);
    assert.equal(first.mock.exchanges, 1);
    const old = {
      id: "older",
      name: "Previous season",
      type: "Ride",
      moving_time: 600,
      start_date_local: "2025-03-04T10:00:00",
    };
    const historyRoutes = async (page, hold) => {
      let details = 0;
      await page.context().route("https://intervals.icu/api/v1/**", async (route) => {
        const request = route.request();
        if (request.method() === "OPTIONS") return route.fallback();
        const url = new URL(request.url());
        const path = url.pathname.split("/").at(-1);
        const day = url.searchParams.get("oldest");
        const ok = (json) =>
          route.fulfill({ headers: { "access-control-allow-origin": "*" }, json });
        if (path === "activities" && day !== "2026-12-21")
          return ok(day === "1900-01-01" || day === "2025-01-01" ? [old] : []);
        if (path === "older") {
          details++;
          return ok(old);
        }
        if (path === "streams") {
          if (hold) await hold;
          return ok([]);
        }
        if (path.endsWith("-curves")) return ok([]);
        return route.fallback();
      });
      return () => details;
    };
    let release;
    const hold = new Promise((resolve) => {
      release = resolve;
    });
    const firstDetails = await historyRoutes(first.page, hold);
    await first.page.getByRole("button", { name: /History sync/ }).click();
    await first.page.getByLabel("Cache profile").selectOption("Complete");
    const pending = first.page.waitForRequest(/older\/streams/);
    await click(first.page, "Sync all");
    await pending;
    await click(first.page, "Pause");
    const checkpoint = await first.page.getByText(/Sync paused/).innerText();
    release();
    assert.equal(firstDetails(), 1);
    await context.close();
    const { page, mock } = await launch();
    await loaded(page);
    await page.getByText(checkpoint).waitFor();
    assert.equal(mock.exchanges, 0);
    assert.equal(mock.reads.length, 1);
    await page.getByRole("button", { name: /History sync/ }).click();
    await page.getByText(/2 activities ·/).waitFor();
    assert.equal(await page.getByLabel("Cache profile").inputValue(), "Complete");
    assert.deepEqual(
      await page.evaluate(() => [localStorage.length, sessionStorage.length]),
      [0, 0],
    );
    await page.reload();
    await loaded(page);
    await page.getByText(checkpoint).waitFor();
    const secondDetails = await historyRoutes(page);
    await page.clock.setFixedTime(new Date(2026, 11, 24, 12));
    await page.getByRole("button", { name: /History sync/ }).click();
    await click(page, "Resume");
    await page.getByText(/Sync complete/).waitFor();
    assert.equal(secondDetails(), 0, "reuse the previously completed detail after midnight");
    await click(page, "Disconnect");
    await option(page).waitFor();
    await page.reload();
    await option(page).waitFor();
    assert.equal(mock.exchanges, 0);
    await signIn(page);
    mock.status = 401;
    await page.reload();
    await page.getByText(/access has expired/).waitFor();
    await page.reload();
    await option(page).waitFor();
    assert.equal(mock.exchanges, 1);
    assert.ok(
      !(await page.evaluate(() => indexedDB.databases())).some((db) =>
        db.name.includes("intervals:oauth:"),
      ),
    );
    console.log(
      engine.name(),
      "Remembered OAuth, cached history and paused checkpoint survived a browser restart. Disconnect and denial cleared access.",
    );
  } finally {
    await context?.close();
    await rm(profile, { recursive: true, force: true });
  }
}
async function keySignIn(browser, base, folder = "dist") {
  const { page, mock } = await setup(browser, folder, base);
  await page.locator("#credential").waitFor();
  assert.equal(await page.getByRole("checkbox").isChecked(), false);
  if (base === loopback) {
    await page.evaluate(() => localStorage.setItem("velolog-api-key", "synthetic-legacy"));
    await page.evaluate((slot) => localStorage.setItem(slot, "unsupported-key-only"), personalSlot);
    await page.reload();
    await page.locator("#credential").waitFor();
    assert.equal(mock.reads.length, 0);
    await page.evaluate((slot) => localStorage.removeItem(slot), personalSlot);
    mock.status = 401;
    await connect(page, true);
    await page.getByText(/Access denied/).waitFor();
    assert.equal(await saved(page), null);
    mock.status = 200;
  }
  await page.setViewportSize({ width: 390, height: 844 });
  if (browser.browserType().name() === "chromium" && base === loopback)
    await page.screenshot({ path: "test-results/key-mobile.png", fullPage: true });
  await connect(page, false);
  await loaded(page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(mock.reads.at(-1), ["2026-12-21", "2026-12-27T23:59:59"]);
  assert.deepEqual(await page.locator("dd").allTextContents(), ["—", "1h 10m", "—", "47"]);
  assert.ok(!(await page.content()).includes(fixtureKey));
  await click(page, "Previous week");
  await page.getByText(/No activities/).waitFor();
  assert.deepEqual(mock.reads.at(-1), ["2026-12-14", "2026-12-20T23:59:59"]);
  await click(page, "Jump to date");
  const dateInput = page.getByLabel("Date", { exact: true });
  await dateInput.fill("2026-12-03");
  await click(page, "Go");
  await page.getByRole("heading", { name: "Training week" }).waitFor();
  await page.getByText("Week 49 · 2026").waitFor();
  await click(page, "This week");
  await loaded(page);
  await page.reload();
  await page.locator("#credential").waitFor();
  assert.equal(await page.locator("#credential").inputValue(), "");
  if (base === loopback) {
    await connect(page, true);
    await loaded(page);
    assert.deepEqual(JSON.parse(await saved(page)), { key: fixtureKey, owner: "test" });
    await page.reload();
    await loaded(page);
    await page.setViewportSize({ width: 1280, height: 840 });
    if (browser.browserType().name() === "chromium")
      await page.screenshot({ path: "test-results/key-week.png", fullPage: true });
    mock.status = 503;
    await click(page, "Refresh");
    await page.getByText(/last successful result/).waitFor();
    await loaded(page);
    mock.status = 403;
    await click(page, "Refresh");
    await page.getByText(/Access denied/).waitFor();
    assert.equal(await saved(page), null);
    mock.status = 200;
    await connect(page, true);
    await loaded(page);
    const second = await page.context().newPage();
    await second.clock.setFixedTime(new Date(2026, 11, 23, 12));
    await second.goto(loopback);
    await loaded(second);
    await click(page, "Disconnect");
    await page.locator("#credential").waitFor();
    await second.locator("#credential").waitFor();
    await second.close();
    assert.equal(await saved(page), null);
    assert.equal(
      await page.evaluate(() => localStorage.getItem("velolog-api-key")),
      "synthetic-legacy",
    );
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw Error("unavailable");
      };
    });
    await connect(page, true);
    await loaded(page);
    await page.getByText(/storage is unavailable/).waitFor();
    assert.equal(await saved(page), null);
  }
  await page.context().close();
}

async function dashboard(browser) {
  const { page, mock } = await setup(browser, enabled, hosted);
  mock.method = "oauth";
  mock.grant = allReads;
  mock.markers = [
    { id: 100, name: "Winter base", category: "SEASON_START", start_date_local: "2026-11-01" },
  ];
  mock.range = (route, headers, ride) =>
    route.fulfill({
      headers,
      json: [
        {
          ...ride,
          distance: 32640,
          skyline_chart_bytes: Buffer.from([
            8, 7, 18, 9, 180, 1, 80, 40, 90, 25, 70, 30, 85, 26, 9, 48, 70, 105, 73, 137, 1, 85,
            110, 52, 34, 8, 1, 2, 4, 2, 6, 3, 5, 1, 40, 1,
          ]).toString("base64"),
          icu_average_watts: 145,
          average_heartrate: 126,
          icu_zone_times: [
            { id: "Z2", secs: 2100 },
            { id: "SS", secs: 120 },
          ],
          icu_hr_zone_times: [1050, 1050, 2100],
        },
        {
          ...ride,
          id: "run",
          name: "River trail",
          type: "TrailRun",
          skyline_chart_bytes: Buffer.from([8, 7, 16, 75, 24, 84, 32, 2, 40, 2]).toString("base64"),
          distance: 5400,
          moving_time: 1800,
          icu_training_load: 21,
          start_date_local: "2026-12-22T13:00:00",
        },
        {
          ...ride,
          id: "other",
          name: "Pool session",
          type: "Swim",
          moving_time: 600,
          icu_training_load: 9,
          start_date_local: "2026-12-23T09:00:00",
        },
      ],
    });
  const link = async (name) => {
    const a = page.getByRole("link", { name, exact: true });
    if (!(await a.isVisible())) await click(page, "Account");
    await a.click();
  };
  const choose = (label, value) =>
    page.getByRole("combobox", { name: label, exact: true }).selectOption(value);
  const fits = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByLabel("Remember me on this device").check();
  await click(page, "Connect with Intervals.icu");
  await loaded(page);
  const totals = () => page.locator("dd").allTextContents();
  assert.deepEqual(await totals(), ["38.0 km", "1h 50m", "—", "77"]);
  await page.getByText("50.0%", { exact: true }).waitFor();
  await choose("Sport", "Cycling");
  await page.getByText(/All-sport load 77/).waitFor();
  await page.getByText("River trail").waitFor({ state: "hidden" });
  assert.deepEqual(await totals(), ["32.6 km", "1h 10m", "—", "47"]);
  await choose("Sport", "Running");
  await page.getByText("River trail").waitFor();
  assert.deepEqual(await totals(), ["5.4 km", "30m", "—", "21"]);
  await link("Activities");
  await page.getByRole("heading", { level: 1, name: "Activities" }).waitFor();
  await page.reload();
  await page.getByText("River trail").waitFor();
  assert.equal(await page.getByLabel("Sport").inputValue(), "Running");
  await link("Settings");
  await choose("Theme", "Ocean");
  await choose("Appearance", "Dark");
  await choose("Sport", "All");
  await link("Overview");
  await loaded(page);
  const snap = async (name) => {
    await fits();
    if (browser.browserType().name() === "chromium")
      await page.screenshot({ path: `test-results/dashboard-${name}.png`, fullPage: true });
  };
  await page.getByRole("img", { name: /Power · 8 intervals/ }).waitFor();
  await snap("desktop");
  const season = page
    .locator("header")
    .getByRole("combobox", { name: "Calendar year or training season" });
  assert.equal(await season.inputValue(), "2026");
  await season.selectOption("2025");
  await page.locator(".hero h1").filter({ hasText: "2025" }).waitFor();
  await link("Activities");
  assert.equal(await season.inputValue(), "2025");
  await season.selectOption("s100");
  await loaded(page);
  await link("Overview");
  assert.equal(await season.inputValue(), "s100");
  await season.selectOption("2026");
  await loaded(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await snap("phone");
  await click(page, "About Distance");
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(":focus").getAttribute("aria-label"), "About Distance");
  await link("Activities");
  await page.getByLabel("Search activities").fill("gravel");
  await loaded(page);
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.getByLabel("Search activities").fill("");
  await page.getByLabel("Activity type").selectOption("Gravel");
  assert.equal(await page.locator("tbody tr").count(), 1);
  const csv = page.waitForEvent("download");
  await click(page, "Export CSV");
  const file = await csv;
  assert.match(file.suggestedFilename(), /activities.*\.csv/);
  await page.getByLabel("Activity type").selectOption("");
  await click(page, "Distance");
  assert.match(await page.locator("tbody tr").first().innerText(), /Morning spin/);
  await choose("Sport", "Running");
  await page.getByText("Morning spin").waitFor({ state: "hidden" });
  await snap("run");
  await page.context().route("**/activity/run?**", (route) =>
    route.fulfill({
      status: 404,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "authorization",
      },
      json: {},
    }),
  );
  await page.getByText("River trail").click();
  const popup = page.getByRole("dialog");
  await popup.getByText("Activity details unavailable.").waitFor();
  await popup
    .getByRole("heading", { name: "Heart rate · 1 interval · Peak 84% of threshold" })
    .waitFor();
  assert.equal(await popup.getByRole("slider", { name: "Inspect interval" }).count(), 0);
  await click(page, "Close details");
  await page.context().route("**/athlete/0/wellness?**", (route) => {
    const oldest = new URL(route.request().url()).searchParams.get("oldest");
    const readings = Array.from({ length: 43 }, (_, i) => ({
      id: new Date(Date.UTC(2026, 10, 11 + i)).toISOString().slice(0, 10),
      ctl: 16 + i / 5,
      atl: 25 + i / 4 + 5 * Math.sin(i / 2),
    })).filter((r) => r.id >= oldest && r.id !== "2026-12-10");
    return route.fulfill({
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "authorization",
      },
      json: readings,
    });
  });
  const reply = (route, json) =>
    route.fulfill({
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "authorization",
      },
      json,
    });
  await page.context().route("**/activity/test-ride?**", (route) =>
    reply(route, {
      id: "test-ride",
      start_date_local: "2026-12-21T08:30:00",
      type: "GravelRide",
      moving_time: 4200,
      icu_average_watts: 145,
      icu_intervals: [{ type: "WORK", moving_time: 1200, average_watts: 145 }],
    }),
  );
  await page.context().route("**/activity/test-ride/streams?**", (route) =>
    reply(
      route,
      ["time", "watts", "heartrate"].map((type, n) => ({
        type,
        data: Array.from({ length: 4200 }, (_, i) =>
          n === 0
            ? i
            : n === 1
              ? 150 + Math.round(20 * Math.sin(i / 30))
              : 120 + (i >= 2100 ? 6 : 0),
        ),
      })),
    ),
  );
  await link("Fitness");
  await page.getByText("41 of 42 days with both readings").waitFor();
  await page.getByText("Pool session").waitFor();
  await snap("fitness-mobile");
  await page.setViewportSize({ width: 1280, height: 920 });
  const fitness = page.getByRole("slider", { name: "Inspect fitness day" });
  await fitness.press("ArrowLeft");
  await fitness.press("ArrowLeft");
  await page.getByText("Morning spin").waitFor();
  await snap("fitness");
  const timelineStart = performance.now();
  await page.getByText("Morning spin").click();
  await popup.getByRole("slider", { name: "Inspect interval" }).waitFor();
  await page.getByText(/5.0 % at 150 W/).waitFor();
  console.log("ms to dense timeline", Math.round(performance.now() - timelineStart));
  await snap("analysis");
  await popup.getByRole("slider", { name: "Inspect power timeline" }).press("ArrowRight");
  await click(page, "Open full analysis →");
  await page.locator(".full-analysis").getByRole("heading", { name: "Morning spin" }).waitFor();
  assert.ok(page.url().includes("analysis="));
  await page.reload();
  await page
    .locator(".full-analysis")
    .getByRole("slider", { name: "Inspect heart rate timeline" })
    .waitFor();
  const power = page
    .locator(".full-analysis")
    .getByRole("slider", { name: "Inspect power timeline" });
  const heart = page
    .locator(".full-analysis")
    .getByRole("slider", { name: "Inspect heart rate timeline" });
  await power.press("Home");
  const firstSample = await heart.getAttribute("aria-valuetext");
  await power.press("End");
  assert.notEqual(await heart.getAttribute("aria-valuetext"), firstSample);
  assert.equal(await heart.inputValue(), "239");
  await snap("full");
  await page.getByRole("button", { name: /Back to dashboard/ }).click();
  await click(page, "7 days");
  await page.getByText("7 of 7 days with both readings").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await link("Settings");
  await choose("Sport", "All");
  await link("Overview");
  await loaded(page);
  await link("Settings");
  await choose("First day of week", "0");
  await choose("Training period", { label: "Fortnight" });
  await choose("Auto-refresh", "10");
  assert.equal(new URLSearchParams(page.url().split("?").at(-1)).get("period"), "fortnight");
  await click(page, "Move Activities up");
  await page.getByRole("checkbox", { name: "Period trend" }).uncheck();
  await click(page, "Inspect diagnostics");
  assert.doesNotMatch(
    await page.locator(".diagnostic").innerText(),
    /synthetic|Morning spin|Bearer/,
  );
  await snap("settings-mobile");
  await click(page, "Reset order");
  await fits();
  await link("Overview");
  await page.locator(".bars li").nth(13).waitFor();
  assert.deepEqual(await totals(), ["38.0 km", "1h 50m", "—", "77"]);
  assert.equal(await page.locator(".hero-controls select").count(), 0);
  assert.equal(await page.locator(".hero-controls input").count(), 0);
  await click(page, "Jump to date");
  const jump = page.getByRole("dialog", { name: "Jump to date" });
  await jump.waitFor();
  const day = jump.getByLabel("Date", { exact: true });
  assert.equal(await page.locator(":focus").getAttribute("name"), "date");
  await day.fill("2026-12-30");
  await click(page, "Go");
  assert.ok(await jump.isVisible());
  await page.keyboard.press("Escape");
  await jump.waitFor({ state: "hidden" });
  assert.equal(await page.locator(":focus").getAttribute("aria-label"), "Jump to date");
  await link("Settings");
  await choose("Training period", "monthly");
  await link("Overview");
  await page.locator(".bars li").nth(30).waitFor();
  assert.deepEqual(await totals(), ["38.0 km", "1h 50m", "—", "77"]);
  const slider = page.getByRole("slider", { name: "Inspect daily duration" });
  assert.match(await slider.getAttribute("aria-valuetext"), /23 Dec · 10m/);
  await snap("monthly");
  await slider.press("End");
  assert.match(await slider.getAttribute("aria-valuetext"), /31 Dec/);
  await fits();
  await page.goBack();
  await page.getByLabel("Training period").waitFor();
  await page.goBack();
  await page.getByRole("combobox", { name: "Training period" }).waitFor();
  await link("Overview");
  await page.getByRole("button", { name: "This fortnight" }).waitFor();
  await page.reload();
  await page.locator(".bars li").nth(13).waitFor();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "Ocean");
  assert.equal(await page.locator("html").getAttribute("data-appearance"), "Dark");
  assert.ok(page.url().includes("first=0"));
  await page.goto(`${hosted}#/?first=8&date=2026-02-31&sport=invalid&period=other`);
  await page.getByRole("heading", { name: "Training week" }).waitFor();
  assert.equal(await page.getByLabel("Sport").inputValue(), "All");
  await loaded(page);
  page.setDefaultTimeout(5000);
  const events = [
    {
      id: 101,
      name: "Base",
      category: "NOTE",
      description: "TrainLog sport: cycling\nPower Z1-Z2: 80%",
      start_date_local: "2026-11-01",
      end_date_local: "2027-01-15",
    },
    {
      id: 102,
      name: "Weekly",
      category: "TARGET",
      type: "Ride",
      start_date_local: "2026-12-21",
      time_target: 7200,
      load_target: 120,
      distance_target: 50000,
    },
  ];
  await page.context().route("**/athlete/0/events?**", (route) => {
    assert.equal(route.request().method(), "GET");
    const category = new URL(route.request().url()).searchParams.get("category");
    return reply(
      route,
      category === "SEASON_START"
        ? mock.markers
        : events.filter((e) => !category || category === e.category),
    );
  });
  await page.context().route("**/athlete/0/activity-power-curves?**", (route) =>
    reply(route, {
      secs: [1, 5, 30, 60, 300, 1200, 3600],
      curves: [
        { id: "test-ride", watts: [680, 577, 310, 235, 184, 166, 150] },
        { id: "previous", watts: [755, 666, 310, 242, 202, 189, 177] },
      ],
    }),
  );
  await page.context().route("**/athlete/0/activities?**", (route) => {
    const url = new URL(route.request().url());
    const rows = [
      {
        id: "previous",
        name: "Reference ride",
        type: "GravelRide",
        start_date_local: "2026-12-18T08:30:00",
        distance: 33500,
        moving_time: 4250,
        icu_average_watts: 140,
        average_heartrate: 128,
        icu_training_load: 45,
      },
      {
        id: "test-ride",
        name: "Morning spin",
        type: "GravelRide",
        start_date_local: "2026-12-21T08:30:00",
        distance: 32640,
        moving_time: 4200,
        icu_average_watts: 145,
        average_heartrate: 126,
        icu_training_load: 47,
        icu_zone_times: [{ id: "Z2", secs: 2100 }],
      },
    ];
    return reply(
      route,
      rows.filter(
        (a) =>
          a.start_date_local >= url.searchParams.get("oldest") &&
          a.start_date_local <= url.searchParams.get("newest"),
      ),
    );
  });
  await link("Settings");
  await choose("Theme", "Ocean");
  await choose("Appearance", "Dark");
  await choose("Sport", "Cycling");
  const periods = page.getByRole("group", { name: "Comparison period" });
  assert.deepEqual(await periods.getByRole("button").allTextContents(), [
    "7 days",
    "30 days",
    "42 days",
    "90 days",
    "180 days",
    "365 days",
  ]);
  assert.equal(await periods.locator('[aria-pressed="true"]').innerText(), "42 days");
  await click(page, "30 days");
  await page.reload();
  await periods.getByRole("button", { name: "30 days", pressed: true }).waitFor();
  await link("Season");
  await page
    .getByRole("option", { name: /Winter base/ })
    .first()
    .waitFor({ state: "attached" });
  // The earlier monthly fixture has no reference ride. Finish the yearly
  // reconciliation before changing to a season inside its cached date range.
  await page.getByText("66.1 km", { exact: true }).first().waitFor();
  await choose("Calendar year or training season", "s100");
  await click(page, "Fortnight");
  await page.getByRole("heading", { name: /Fortnights/ }).waitFor();
  await click(page, "Monthly");
  await page.getByRole("heading", { name: /Months/ }).waitFor();
  await page.getByText("66.1 km", { exact: true }).first().waitFor();
  await snap("season-mobile");
  await page.setViewportSize({ width: 1280, height: 940 });
  await snap("season");
  await link("Insights");
  await page.getByText(/1 comparable/).waitFor();
  await page.locator(".review-trends .spark").nth(3).waitFor();
  await page.getByRole("slider", { name: "Inspect form" }).press("ArrowLeft");
  await page.getByRole("slider", { name: "Inspect power" }).waitFor();
  await page.locator(".zone-reports details[open]").first().waitFor();
  await page.getByText("Insufficient evidence", { exact: true }).waitFor();
  await click(page, "Show combined assessment");
  await click(page, "Grouped");
  await page.getByLabel("Easy time target").selectOption("80");
  await page
    .getByText(/Custom target 80%/)
    .first()
    .waitFor();
  await snap("insights");
  await page.getByLabel("Easy time target").selectOption("0");
  await page.locator(".zone-reports small").filter({ hasText: "Observe only" }).first().waitFor();
  await page.getByRole("button", { name: /^Endurance .*similar HR/ }).click();
  await page.getByRole("heading", { name: /Aerobic benchmark/ }).waitFor();
  await click(page, "Review");
  await click(page, "Performance");
  await page.getByRole("button", { name: "30 days" }).waitFor();
  await page.getByRole("button", { name: /755 W/ }).waitFor();
  await snap("performance");
  await click(page, "Last week");
  await page.context().route("**/activity/previous?**", (route) =>
    reply(route, {
      id: "previous",
      type: "GravelRide",
      moving_time: 4250,
      start_date_local: "2026-12-18T08:30:00",
      icu_average_watts: 140,
    }),
  );
  await page.context().route("**/activity/previous/streams?**", (route) => reply(route, []));
  await page.getByRole("button", { name: /755 W/ }).click();
  await page
    .getByRole("dialog", { name: "Reference ride" })
    .getByText("140 W", { exact: true })
    .waitFor();
  await click(page, "Close details");
  await page.setViewportSize({ width: 390, height: 844 });
  await snap("performance-mobile");
  await click(page, "Review");
  await page.getByText(/1 comparable/).waitFor();
  await snap("insights-mobile");
  await click(page, "Performance");
  await click(page, "Account");
  await page.getByRole("link", { name: "Profile" }).waitFor();
  await snap("account");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(":focus").getAttribute("aria-label"), "Account");
  await page.context().route("**/athlete/0", (route) =>
    reply(route, {
      id: "test",
      name: "Test Rider",
      city: "Utrecht",
      country: "Netherlands",
      timezone: "Europe/Amsterdam",
      measurement_preference: "meters",
      fahrenheit: false,
      privateField: "private profile field",
    }),
  );
  await page
    .context()
    .route("**/athlete/0/sport-settings**", (route) =>
      reply(route, [{ id: 12, types: ["Ride", "VirtualRide"], ftp: 238, lthr: 162 }]),
    );
  await link("Profile");
  await page.getByText("Test Rider").waitFor();
  await page.getByText("238 W").waitFor();
  assert.ok(!(await page.locator("body").innerText()).includes("private profile field"));
  await snap("profile");
  await link("Planning");
  await page.getByText("Base", { exact: true }).waitFor();
  await snap("planning-mobile");
  await page.setViewportSize({ width: 1280, height: 940 });
  await snap("planning");
  await click(page, "Jump to date");
  await day.fill("2027-01-04");
  await day.press("Enter");
  await page.getByText("4 – 10 January 2027", { exact: true }).first().waitFor();
  await click(page, "This week");
  await page.getByText("Base", { exact: true }).waitFor();
  await click(page, "Preview a plan");
  await page.getByLabel("Minutes per week").fill("90");
  await page.getByText("Already planned").waitFor();
  await page.keyboard.press("Escape");
  await link("Settings");
  await snap("settings");
  await choose("Training period", "monthly");
  await link("Planning");
  await page.getByRole("button", { name: "This month" }).waitFor();
  await page.getByText("Base", { exact: true }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: "This month" }).waitFor();
  await link("Insights");
  await page.getByRole("button", { name: "Last month" }).waitFor();
  await link("Overview");
  await page.getByRole("button", { name: "See evidence →" }).waitFor();
  await snap("overview-ready");
  await click(page, "See evidence →");
  await page.getByRole("button", { name: "Recovery", exact: true, pressed: true }).waitFor();
  await page.context().close();
  console.log("Dashboard passed sport filters, periods, navigation, reload and mobile layout");
}

async function hosting(browser, folder) {
  const { page, mock } = await setup(browser, folder, hosted);
  await page.evaluate((slot) => localStorage.setItem(slot, "synthetic"), personalSlot);
  await page.goto(`${hosted}?personal=true&auth=key`);
  const expected = folder === enabled ? /Connect with Intervals/ : /after OAuth approval/;
  await page.getByText(expected).waitFor();
  assert.equal(await page.locator("input:not([type=checkbox])").count(), 0);
  assert.equal(mock.reads.length, 0);
  const link = page.getByRole("link", { name: /Download TrainLog/ });
  assert.equal(await link.getAttribute("href"), "./TrainLog.html");
  assert.equal(await link.getAttribute("download"), "TrainLog.html");
  if (folder === pending) {
    await page.goto(`${hosted}TrainLog.html`);
    await page.getByText(expected).waitFor();
    assert.equal(await page.locator("input:not([type=checkbox])").count(), 0);
  } else {
    mock.method = "oauth";
    await click(page, "Connect with Intervals.icu");
    await loaded(page);
    assert.equal(page.url(), hosted);
    assert.equal(mock.exchanges, 1);
    assert.equal(mock.reads.length, 1);
    await click(page, "Disconnect");
    await page.getByText(expected).waitFor();
    assert.equal(await page.evaluate(() => sessionStorage.length), 0);
    assert.equal(await page.locator("input:not([type=checkbox])").count(), 0);
  }
  assert.equal(await saved(page), "synthetic");
  await page.context().close();
}

async function bothMethods(browser) {
  const { page, mock } = await setup(browser, enabled, registeredLocal);
  await page.getByText("Connect with Intervals.icu").waitFor();
  await page.locator("#credential").waitFor();
  await page.evaluate((slot) => localStorage.setItem(slot, "synthetic"), personalSlot);
  await page.goto(`${registeredLocal}?error=access_denied&state=bad`);
  await page.getByText(/Sign-in failed/).waitFor();
  assert.equal(page.url(), registeredLocal);
  assert.equal(mock.reads.length, 0);
  assert.equal(mock.exchanges, 0);
  await page.evaluate((slot) => localStorage.removeItem(slot), personalSlot);
  await connect(page, false);
  await loaded(page);
  const summary = await page.locator("dd").allTextContents();
  await click(page, "Disconnect");
  mock.method = "oauth";
  await click(page, "Connect with Intervals.icu");
  await loaded(page);
  assert.deepEqual(await page.locator("dd").allTextContents(), summary);
  assert.equal(mock.exchanges, 1);
  await click(page, "Disconnect");
  mock.method = "key";
  await connect(page, false);
  await loaded(page);
  assert.equal(mock.reads.length, 3);
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  await page.context().close();
}

async function recovery(browser) {
  const { page, mock } = await setup(browser, "dist", loopback);
  const context = page.context();
  const databases = () =>
    page.evaluate(async () =>
      (await indexedDB.databases())
        .map((db) => db.name)
        .filter((name) => name?.startsWith("trainlog:v2:")),
    );
  const login = page.locator("#credential");
  await connect(page, false);
  await loaded(page);
  assert.deepEqual(await databases(), []);
  await click(page, "Disconnect");
  await connect(page, true);
  await loaded(page);
  await page.getByText(/Device cache/).waitFor();
  assert.deepEqual(await databases(), ["trainlog:v2:intervals:test"]);
  mock.status = 503;
  await page.reload();
  await page.getByText(/last successful result/).waitFor();
  await loaded(page);
  mock.status = 200;
  mock.respond = (route, headers) => route.fulfill({ headers, json: [{}] });
  await click(page, "Refresh");
  await page.getByText(/Incomplete response/).waitFor();
  await loaded(page);
  const other = await context.newPage();
  await other.clock.setFixedTime(new Date(2026, 11, 23, 12));
  const prior = mock.reads.filter((r) => r[0] === "2026-12-21").length;
  await other.goto(loopback);
  await loaded(other);
  assert.equal(mock.reads.filter((r) => r[0] === "2026-12-21").length, prior);
  mock.respond = (route, headers, ride) =>
    route.fulfill({ headers, json: [{ ...ride, name: "Edited ride", icu_training_load: 71 }] });
  await click(page, "Refresh");
  for (const tab of [page, other]) {
    await tab.getByText("Edited ride").waitFor();
    assert.equal(await tab.locator("dd").last().innerText(), "71");
  }
  await other.close();
  await page.getByText(/New activity data/).waitFor();
  mock.respond = (route, headers) => route.fulfill({ headers, json: [] });
  await click(page, "Refresh");
  await page.getByText(/No activities/).waitFor();
  await page.reload();
  await page.getByText(/No activities/).waitFor();
  mock.owner = "different";
  await page.reload();
  await page.getByText(/Access denied/).waitFor();
  assert.equal(await saved(page), null);
  assert.deepEqual(await databases(), []);
  const response = Promise.withResolvers(),
    released = Promise.withResolvers();
  mock.respond = async (route, headers, ride) => {
    await response.promise;
    try {
      await route.fulfill({ headers, json: [{ ...ride, name: "Late result" }] });
    } finally {
      released.resolve();
    }
  };
  const started = page.waitForRequest(/\/activities\?/);
  await connect(page, true);
  await started;
  await click(page, "Disconnect");
  await login.waitFor();
  mock.owner = "third";
  mock.respond = null;
  await connect(page, false);
  await loaded(page);
  response.resolve();
  await released.promise;
  assert.equal(await saved(page), null);
  assert.equal(await page.getByText("Late result").count(), 0);
  assert.deepEqual(await databases(), []);
  mock.respond = (route, headers) =>
    route.fulfill({ status: 429, headers: { ...headers, "Retry-After": "120" }, json: {} });
  await click(page, "Refresh");
  await page.getByText(/Request limit reached/).waitFor();
  assert.equal(await page.getByRole("button", { name: "Refresh", exact: true }).isDisabled(), true);
  await context.close();
}

async function recentHistory(browser) {
  const { page, mock } = await setup(browser, "dist", loopback);
  const history = page.waitForResponse((r) => r.url().includes("newest=2026-12-20"));
  await connect(page, true);
  await loaded(page);
  await page.getByRole("button", { name: /Device cache/ }).click();
  await history;
  await page.getByText(/94 days checked/).waitFor();
  assert.equal(mock.reads.length, 2);
  assert.deepEqual(mock.reads[0], ["2026-12-21", "2026-12-27T23:59:59"]);
  assert.equal(Date.parse("2026-12-23") - Date.parse(mock.reads[1][0]), 89 * 86400000);
  await click(page, "Previous week");
  await page.getByText(/No activities/).waitFor();
  assert.equal(mock.reads.length, 2);
  await page.getByLabel("Auto-refresh").selectOption("1");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.getByRole("button", { name: "Refresh", exact: true, disabled: false }).waitFor();
  await click(page, "Disconnect");
  await page.locator("#credential").waitFor();
  await page.context().close();
}

async function allHistory(browser, oauth = false) {
  const { page, mock } = await setup(browser, oauth ? enabled : "dist", oauth ? hosted : loopback);
  if (oauth) {
    mock.method = "oauth";
    mock.grant = allReads;
  }
  const sample = (id, day, name) => ({
    id,
    start_date_local: `${day}T09:30:00`,
    type: "Ride",
    moving_time: 1800,
    name,
    icu_average_watts: 182,
    average_heartrate: 130,
    distance: 12600,
  });
  let rides = [
    sample("today", "2026-12-22", "Today ride"),
    sample("old", "2025-03-04", "Early ride"),
    sample("gone", "2025-03-05", "Deleted ride"),
  ];
  const calls = [];
  let incomplete = false;
  let restricted = false;
  let blocked = true;
  let denied = false;
  const headers = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization",
  };
  await page.context().route("https://intervals.icu/api/v1/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    assert.equal(req.method(), "GET");
    if (oauth) assert.equal(req.headers().authorization, "Bearer synthetic");
    else assert.ok(req.headers().authorization?.startsWith("Basic "));
    const path = url.pathname.split("/").at(-1),
      q = url.searchParams;
    const oldest = q.get("oldest"),
      newest = q.get("newest")?.slice(0, 10);
    calls.push([path, oldest]);
    const ok = (json) => route.fulfill({ headers, json });
    switch (path) {
      case "0":
        return ok({ id: "test", timezone: "UTC", privateValue: "discard-me" });
      case "activities": {
        if (blocked && oldest === "2025-01-01") return route.abort();
        if (incomplete && oldest === "2025-01-01") return ok([]);
        const result = rides.filter(
          (a) =>
            a.start_date_local.slice(0, 10) >= oldest && a.start_date_local.slice(0, 10) <= newest,
        );
        if (restricted && oldest <= "2025-02-01" && newest >= "2025-02-01") result.push({});
        return ok(result);
      }
      case "wellness":
        return denied
          ? route.fulfill({ headers, status: 403, json: {} })
          : ok([{ id: "2026-02-01", ctl: 21, atl: 17 }]);
      case "sport-settings":
        return ok([{ id: 1, types: ["Ride"], ftp: 200 }]);
      case "desktop":
        return ok({ other: "discard-me" });
      case "events":
        return ok([{ id: 3, category: "SEASON_START", start_date_local: "2026-01-01" }]);
      case "activity-power-curves":
        return ok({
          secs: [1, 5, 30, 60, 300, 1200, 3600],
          curves: [{ id: "old", watts: [300, 290, 280, 230, 200, 192] }],
        });
      case "activity-pace-curves":
        return ok({ distances: [400, 1000, 5000], curves: [{ id: "today", times: [120, 340] }] });
      case "streams":
        return ok([
          { type: "time", data: [0, 1] },
          { type: "watts", data: [182, 182] },
        ]);
      default: {
        const ride = rides.find((r) => r.id === path);
        assert.ok(ride);
        return ok({ ...ride, icu_intervals: [{ type: "WORK" }] });
      }
    }
  });
  const signIn = async (persist = true) => {
    if (oauth) {
      const option = page.getByLabel("Cache training data on this device");
      assert.equal(await option.isChecked(), false);
      await option.setChecked(persist);
      await click(page, "Connect with Intervals.icu");
    } else await connect(page, true);
    await page.getByText("Today ride").waitFor();
  };
  await signIn();
  const open = () => page.getByRole("button", { name: /History sync/ }).click();
  await open();
  await page.getByLabel("Cache profile").selectOption("Complete");
  await click(page, "Sync all");
  await page.getByText(/Connection interrupted/).waitFor();
  await page.reload();
  if (oauth) await signIn();
  await page.getByText(/Connection interrupted/).waitFor();
  await open();
  blocked = false;
  await click(page, "Resume");
  await page
    .getByText(/Activities · 2025|Athlete settings/)
    .first()
    .waitFor();
  await click(page, "Pause");
  await page.getByText(/Sync paused/).waitFor();
  await page.reload();
  if (oauth) await signIn();
  await page.getByText(/Sync paused/).waitFor();
  await open();
  await click(page, "Resume");
  await page.getByText(/Sync complete/).waitFor({ timeout: 18000 });
  assert.equal(calls.filter((r) => r[1] === "2026-01-01").length, 1);
  assert.equal(calls.filter((r) => r[0] === "streams").length, 3);
  await page.getByText(/3 activities ·/).waitFor();
  await page.getByText(/Power curves: 1 · Pace curves: 1/).waitFor();
  const inspect = () =>
    page.evaluate(async (hostedSync) => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(
          hostedSync ? "trainlog:v2:intervals:oauth:test" : "trainlog:v2:intervals:test",
        );
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      try {
        const all = (name) =>
          new Promise((resolve) => {
            const req = db.transaction(name).objectStore(name).getAll();
            req.onsuccess = () => resolve(req.result);
          });
        return {
          entries: await all("resources"),
          rows: (await all("activityDays")).flatMap((d) => d.rows),
        };
      } finally {
        db.close();
      }
    }, oauth);
  const saved = await inspect();
  const scoped = saved.entries.filter((e) => e.key.endsWith(":window"));
  assert.ok(scoped.every((e) => ["wellness", "events"].includes(e.kind)));
  assert.equal(saved.entries.length - scoped.length, 14);
  assert.doesNotMatch(JSON.stringify(saved), /discard-me|synthetic-personal/);
  if (oauth) {
    assert.doesNotMatch(JSON.stringify(saved), /synthetic|Bearer|access_token/);
    assert.deepEqual(
      await page.evaluate(() => [localStorage.length, sessionStorage.length]),
      [0, 0],
    );
    await page.getByLabel("Go to week").fill("2025-03-04");
    await click(page, "Early ride");
    await page.getByRole("dialog").getByText("182 W", { exact: true }).waitFor();
    await page
      .getByRole("dialog")
      .getByText(/Checked /)
      .waitFor();
    assert.equal(calls.filter((r) => r[0] === "old").length, 1);
    await page.reload();
    mock.grant = "ACTIVITY:READ";
    calls.length = 0;
    await signIn();
    await open();
    await page.getByText(/Access not granted for wellness/).waitFor();
    assert.ok(
      !(await inspect()).entries.some((e) =>
        ["wellness", "seasons", "sports", "settings", "device", "events"].includes(e.kind),
      ),
    );
    await click(page, "Resync all");
    await page.getByRole("progressbar", { name: "History progress" }).waitFor();
    await page.getByText(/Sync complete/).waitFor({ timeout: 18000 });
    assert.ok(
      !calls.some(([path]) =>
        ["0", "sport-settings", "desktop", "wellness", "events"].includes(path),
      ),
    );
    assert.equal(calls.filter((r) => r[0] === "streams").length, 3);
    await click(page, "Disconnect");
    await page.getByLabel("Cache training data on this device").waitFor();
    const databases = () =>
      page.evaluate(async () =>
        (await indexedDB.databases()).filter((db) => db.name.startsWith("trainlog:v2:")),
      );
    assert.deepEqual(await databases(), []);
    restricted = true;
    await signIn(false);
    await open();
    await click(page, "Sync all");
    await page.getByText(/Finished with unavailable data/).waitFor({ timeout: 18000 });
    await page.getByText(/restricted activities/).waitFor();
    await page.getByText(/3 activities ·/).waitFor();
    assert.deepEqual(await databases(), []);
    await page.reload();
    await page.getByRole("button", { name: "Connect with Intervals.icu" }).waitFor();
    mock.grant = "SETTINGS:READ";
    const count = calls.length;
    await click(page, "Connect with Intervals.icu");
    await page.getByText(/Sign-in failed/).waitFor();
    assert.equal(calls.length, count);
    assert.deepEqual(
      await page.evaluate(() => [localStorage.length, sessionStorage.length]),
      [0, 0],
    );
    await page.context().close();
    console.log(
      "Hosted OAuth history passed full and reduced grants, sign-in recovery, storage isolation and cleanup",
    );
    return;
  }
  // Next day, two tabs share one index check and reuse unchanged streams.
  const day = new Date(2026, 11, 24, 12);
  await page.clock.setFixedTime(day);
  const partner = await page.context().newPage();
  await partner.clock.setFixedTime(day);
  const priorIndex = calls.filter((r) => r[0] === "activities" && r[1] === "1900-01-01").length;
  const check = page
    .context()
    .waitForEvent("response", (r) => r.url().includes("activity-pace-curves"));
  await Promise.all([partner.goto(loopback), page.reload()]);
  await check;
  for (const tab of [partner, page]) await tab.getByText(/Sync complete/).waitFor();
  assert.equal(
    calls.filter((r) => r[0] === "activities" && r[1] === "1900-01-01").length,
    priorIndex + 1,
  );
  assert.equal(calls.filter((r) => r[0] === "streams").length, 3);
  await open();
  await page.getByLabel("Go to week").fill("2025-03-04");
  await click(page, "Early ride");
  await page.getByRole("dialog").getByText("182 W", { exact: true }).waitFor();
  await page
    .getByRole("dialog")
    .getByText(/Checked /)
    .waitFor();
  assert.equal(calls.filter((r) => r[0] === "old").length, 1);
  await click(page, "Close details");
  // Interrupt a real Web Lock owner after its first annual transaction.
  const countCurrentYear = () => calls.filter(([, start]) => start === "2026-01-01").length;
  const before = countCurrentYear();
  const blockedRead = Promise.withResolvers();
  await partner.route(/activities\?.*oldest=2025-01-01/, async (route) => {
    blockedRead.resolve();
    await partner.waitForEvent("close");
    await route.abort().catch(() => {});
  });
  await partner.getByRole("button", { name: /History sync/ }).click();
  await click(partner, "Resync all");
  await page.getByRole("progressbar").waitFor();
  await blockedRead.promise;
  await partner.close();
  await page.getByText(/Sync complete/).waitFor({ timeout: 20000 });
  assert.equal(countCurrentYear(), before + 1);
  assert.equal(calls.filter(([kind]) => kind === "streams").length, 6);
  incomplete = true;
  await click(page, "Resync all");
  await page.getByText(/Incomplete response.*2025/).waitFor();
  assert.equal((await inspect()).rows.length, 3);
  incomplete = false;
  denied = true;
  rides = [rides[0], sample("old", "2026-05-04", "Moved and edited")];
  await click(page, "Resync all");
  await page.getByText(/Finished with unavailable data/).waitFor({ timeout: 18000 });
  const latest = await inspect();
  assert.ok(!latest.entries.some((e) => e.kind === "wellness"));
  assert.equal(latest.rows.length, 2);
  assert.ok(latest.rows.some((r) => r.name === "Moved and edited" && r.date === "2026-05-04"));
  assert.ok(!latest.entries.some((e) => e.activity === "gone"));
  await page.getByText(/No activities/).waitFor();
  await page.setViewportSize({ width: 390, height: 900 });
  await page.screenshot({ path: "test-results/history.png", fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await click(page, "Free space");
  await page.getByText(/Cleared cached details/).waitFor();
  assert.ok(!(await inspect()).entries.some((e) => e.activity));
  await click(page, "Disconnect");
  await page.locator("#credential").waitFor();
  await page.context().close();
  console.log(
    "Historical sync passed checkpoint recovery, moves, deletion, partial results and cache cleanup",
  );
}
for (const folder of [pending, enabled]) {
  const script = await readFile(`${folder}/app.js`, "utf8");
  const index = await readFile(`${folder}/index.html`, "utf8");
  for (const name of ["app.js", "app.css"]) {
    const bytes = await readFile(`${folder}/${name}`);
    const version = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
    assert.ok(index.includes(`"./${name}?v=${version}"`));
  }
  assert.doesNotMatch(
    script,
    /Personal edition|Public edition|velolog-api-key|sample-1|provider\.test/,
  );
  assert.match(script, /API_KEY:/);
}
for (const engine of [chromium, firefox]) {
  await rememberedOAuth(engine);
  const browser = await engine.launch();
  try {
    await calendarSaves(browser);
    await dashboard(browser);
    await allHistory(browser, true);
    await allHistory(browser);
    await recovery(browser);
    await recentHistory(browser);
    await keySignIn(browser, loopback);
    await keySignIn(browser, pathToFileURL(resolve("dist/index.html")).href);
    for (const folder of [pending, enabled]) {
      await keySignIn(browser, pathToFileURL(resolve(folder, "TrainLog.html")).href, folder);
      await hosting(browser, folder);
    }
    await bothMethods(browser);
    console.log(
      engine.name(),
      "One app passed local keys, hosted restrictions, OAuth, method switching and callback isolation",
    );
  } finally {
    await browser.close();
  }
}
assert.deepEqual(errors, []);
