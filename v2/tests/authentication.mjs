import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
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
async function setup(browser, folder, base) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  context.setDefaultTimeout(7500);
  context.on("weberror", (e) => errors.push(e.error().name));
  const mock = { method: "key", status: 200, reads: [], exchanges: 0 };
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
        assert.equal(q.get("scope"), "ACTIVITY:READ");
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
            scope: "ACTIVITY:READ",
            athlete: { id: "test" },
          },
        });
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
  await page.getByRole("checkbox").setChecked(remember);
  await click(page, "Connect");
}
const loaded = (page) => page.getByText("Morning spin").waitFor();
async function keySignIn(browser, base, folder = "dist") {
  const { page, mock } = await setup(browser, folder, base);
  await page.locator("#credential").waitFor();
  assert.equal(await page.getByRole("checkbox").isChecked(), false);
  if (base === loopback) {
    await page.evaluate(() => localStorage.setItem("velolog-api-key", "synthetic-legacy"));
    await page.reload();
    await page.locator("#credential").waitFor();
    assert.equal(mock.reads.length, 0);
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
  assert.deepEqual(await page.locator("dd").allTextContents(), ["1h 10m", "1", "47"]);
  assert.ok(!(await page.content()).includes(fixtureKey));
  await click(page, "Previous week");
  await page.getByText(/No activities/).waitFor();
  assert.deepEqual(mock.reads.at(-1), ["2026-12-14", "2026-12-20T23:59:59"]);
  await click(page, "This week");
  await loaded(page);
  await page.reload();
  await page.locator("#credential").waitFor();
  assert.equal(await page.locator("#credential").inputValue(), "");
  if (base === loopback) {
    await connect(page, true);
    await loaded(page);
    assert.ok((await saved(page)) === fixtureKey);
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

async function hosting(browser, folder) {
  const { page, mock } = await setup(browser, folder, hosted);
  await page.evaluate((slot) => localStorage.setItem(slot, "synthetic"), personalSlot);
  await page.goto(`${hosted}?personal=true&auth=key`);
  const expected = folder === enabled ? /Connect with Intervals/ : /after OAuth approval/;
  await page.getByText(expected).waitFor();
  assert.equal(await page.locator("input").count(), 0);
  assert.equal(mock.reads.length, 0);
  if (folder === pending) {
    const link = page.getByRole("link", { name: /Download TrainLog/ });
    assert.equal(await link.getAttribute("href"), "./TrainLog.html");
    assert.equal(await link.getAttribute("download"), "TrainLog.html");
    await page.goto(`${hosted}TrainLog.html`);
    await page.getByText(expected).waitFor();
    assert.equal(await page.locator("input").count(), 0);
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
    assert.equal(await page.locator("input").count(), 0);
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

for (const folder of [pending, enabled]) {
  const script = await readFile(`${folder}/app.js`, "utf8");
  assert.doesNotMatch(
    script,
    /Personal edition|Public edition|velolog-api-key|sample-1|provider\.test/,
  );
  assert.match(script, /API_KEY:/);
}
for (const engine of [chromium, firefox]) {
  const browser = await engine.launch();
  try {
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
