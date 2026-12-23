import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, firefox } from "playwright";

const app = "https://preview.test/TrainLog/";
const issuer = "https://provider.test";
const callback = `${app}index.html`;
const wait = (page, label) => page.getByText(label, { exact: true }).waitFor({ timeout: 6000 });
const unexpected = [];
const staticFiles = new Set(["index.html", "app.js", "app.css"]);
async function profile(browser, folder, handler) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  context.on("weberror", (error) => unexpected.push(error.error().name));
  context.setDefaultTimeout(7500);
  await context.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.protocol === "file:") return route.continue();
    const file = url.pathname.slice("/TrainLog/".length);
    if (
      url.origin === "https://preview.test" &&
      url.pathname.startsWith("/TrainLog/") &&
      staticFiles.has(file)
    ) {
      return route.fulfill({ path: join(folder, file) });
    }
    if (url.origin === issuer && handler) {
      const headers = {
        "access-control-allow-origin": "https://preview.test",
        "access-control-allow-methods": "GET,PUT,POST",
        "access-control-allow-headers": "authorization,content-type",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const response = await handler(request, url);
      if (response) return route.fulfill({ headers, ...response });
    }
    unexpected.push(url.origin + url.pathname);
    return route.abort();
  });
  const page = await context.newPage();
  return page;
}

async function oauth(browser) {
  let scenario = "success",
    challenge = "",
    lastState = "",
    exchanges = 0,
    reads = 0;
  const page = await profile(browser, "test-results/lab", async (req, url) => {
    if (url.pathname === "/oauth/authorize") {
      const q = url.searchParams;
      assert.equal(q.get("redirect_uri"), callback);
      assert.equal(q.get("client_id"), "fixture-client");
      assert.equal(q.get("scope"), "ACTIVITY:READ,WELLNESS:READ,CALENDAR:READ,SETTINGS:READ");
      assert.equal(q.get("code_challenge_method"), "S256");
      challenge = q.get("code_challenge");
      assert.notEqual(q.get("state"), lastState);
      lastState = q.get("state");
      const state = scenario === "wrong" ? "wrong" : lastState;
      const args = scenario === "cancel" ? "error=access_denied" : "code=test";
      return {
        contentType: "text/html",
        body:
          "<script>location.replace(" +
          JSON.stringify(`${callback}?${args}&state=${state}`) +
          ")</script>",
      };
    }
    if (url.pathname === "/api/oauth/token") {
      exchanges++;
      const form = new URLSearchParams(req.postData());
      assert.equal(req.method(), "POST");
      assert.equal(form.get("code"), "test");
      assert.equal(form.get("redirect_uri"), callback);
      assert.equal(form.has("client_secret"), false);
      assert.equal(
        createHash("sha256").update(form.get("code_verifier")).digest("base64url"),
        challenge,
      );
      if (scenario === "expired") return { status: 400, json: { error: "invalid_grant" } };
      return {
        json: {
          access_token: "synthetic",
          token_type: "Bearer",
          scope: scenario === "denied" ? "CALENDAR:READ" : "ACTIVITY:READ",
          athlete: { id: "fixture" },
        },
      };
    }
    if (url.pathname === "/api/v1/athlete/0/activities") {
      assert.equal(req.headers().authorization, "Bearer synthetic");
      reads++;
      return { json: [] };
    }
  });
  await page.goto(callback);
  for (scenario of ["wrong", "cancel", "expired", "denied", "success"]) {
    await page.click("#login");
    await wait(page, scenario === "success" ? "Connected" : "Rejected");
    assert.equal(page.url(), callback);
    assert.deepEqual(
      await page.evaluate(() => [localStorage.length, sessionStorage.length]),
      [0, 0],
    );
  }
  assert.equal(exchanges, 3);
  assert.equal(reads, 1);
  await page.click("#logout");
  await wait(page, "Signed out");
  await page.click("#read");
  await wait(page, "Rejected");
  await page.goto(`${callback}?code=test&state=${lastState}`);
  await wait(page, "Rejected");
  assert.equal(exchanges, 3);
  await page.click("#login");
  await wait(page, "Connected");
  await page.reload();
  await page.click("#read");
  await wait(page, "Rejected");
  assert.equal(reads, 2);
  await page.context().close();
  console.log(
    "Mock HTTPS: S256 exchange, callback cleanup, cancellation, bad state, expired code, scopes, replay, logout, reload passed",
  );
}

// Hold the second write until the first client has *already* read back success.
async function race(browser, conditional = false) {
  let body =
    '[trainlog:settings:v1]\n{"version":1,"comparisonDays":42,"period":"weekly"}\n[/trainlog:settings]';
  let writes = 0,
    revision = 0;
  const first = Promise.withResolvers(),
    second = Promise.withResolvers();
  // Simulate a provider that can atomically compare the last revision this
  // client read. This is a hypothetical control, not a provider capability.
  const handler = () => {
    let observed;
    return async (req, url) => {
      if (url.pathname === "/fixture" && req.method() === "GET") {
        observed = revision;
        return {
          json: {
            complete: true,
            notes: [{ id: 1, owner: "fixture", protected: false, description: body }],
          },
        };
      }
      if (url.pathname === "/fixture/1" && req.method() === "PUT") {
        const data = req.postData();
        writes++;
        if (writes === 1) await first.promise;
        else {
          first.resolve();
          await second.promise;
        }
        if (conditional && observed !== revision) return { status: 412, body: "" };
        body = data;
        revision++;
        return { status: 200, body: "" };
      }
    };
  };
  const pages = await Promise.all([
    profile(browser, "test-results/lab", handler()),
    profile(browser, "test-results/lab", handler()),
  ]);
  await Promise.all(pages.map((page) => page.goto(callback)));
  await Promise.all(pages.map((page, i) => page.click(i ? "#month" : "#days")));
  await Promise.race(pages.map((page) => wait(page, "observed")));
  second.resolve();
  if (conditional) {
    await Promise.race(pages.map((page) => wait(page, "review")));
    const stale = (await pages[0].getByText("review", { exact: true }).isVisible()) ? 0 : 1;
    assert.equal(writes, 2);
    await pages[stale].click(stale ? "#month" : "#days");
  }
  await Promise.all(pages.map((page) => wait(page, "observed")));
  const settings = JSON.parse(body.split("\n")[1]);
  assert.equal(writes, conditional ? 3 : 2);
  if (conditional)
    assert.deepEqual(settings, { version: 1, comparisonDays: 30, period: "monthly" });
  else assert.notEqual(settings.comparisonDays === 30, settings.period === "monthly");
  await Promise.all(pages.map((page) => page.context().close()));
  console.log(
    conditional
      ? "Hypothetical conditional update rejected stale write, both fields preserved after review"
      : "Gate B counterexample reproduced: both read-backs succeeded, one field lost with unconditional PUT",
  );
}

async function recovery(browser) {
  let description =
    '[trainlog:settings:v1]\n{"version":1,"comparisonDays":42,"period":"weekly","future":true}\n[/trainlog:settings]';
  let online = true,
    owner = "fixture",
    writes = 0,
    access = "full";
  const handler = async (req, url) => {
    if (!online) return { status: 503, body: "" };
    if (access === "revoked" || (access === "read" && req.method() === "PUT"))
      return { status: access === "revoked" ? 401 : 403, body: "" };
    if (url.pathname === "/fixture" && req.method() === "GET")
      return { json: { complete: true, notes: [{ id: 1, description, owner, protected: false }] } };
    if (url.pathname === "/fixture/1" && req.method() === "PUT") {
      writes++;
      description = req.postData();
      return { body: "" };
    }
  };
  const start = async () => {
    const page = await profile(browser, "test-results/lab", handler);
    await page.goto(callback);
    return page;
  };
  const a = await start(),
    b = await start();
  for (const p of [a, b]) {
    await p.click("#recover");
    await wait(p, "42/weekly/true");
  }
  await a.click("#days");
  await wait(a, "observed");
  await b.click("#month");
  await wait(b, "observed");
  const c = await start();
  for (const p of [a, b, c]) {
    await p.click("#recover");
    await wait(p, "30/monthly/true");
  }
  online = false;
  await a.click("#days");
  await wait(a, "Rejected");
  online = true;
  access = "read";
  await b.click("#recover");
  await wait(b, "30/monthly/true");
  // A denied write may be ambiguous. Verify the unchanged snapshot before continuing.
  await b.click("#reset");
  await wait(b, "review");
  await b.click("#recover");
  await wait(b, "30/monthly/true");
  access = "revoked";
  await b.click("#month");
  await wait(b, "Rejected");
  await c.click("#recover");
  await wait(c, "Rejected");
  access = "full";
  const original = description;
  owner = "second";
  description = original.replace("30", "90").replace("monthly", "fortnight");
  await c.click("#recover");
  await wait(c, "Rejected");
  await c.click("#switch");
  await wait(c, "second");
  await c.click("#recover");
  await wait(c, "90/fortnight/true");
  await c.click("#switch");
  await wait(c, "fixture");
  assert.equal(writes, 2);
  owner = "fixture";
  description = original;
  await c.click("#recover");
  await wait(c, "30/monthly/true");
  await a.click("#recover");
  await wait(a, "30/monthly/true");
  await c.evaluate(() => {
    let checks = 0;
    Object.defineProperty(navigator.storage, "estimate", {
      value: async () => ({ quota: 100, usage: ++checks > 1 ? 96 : 10 }),
    });
  });
  await c.click("#pressure");
  await wait(c, "detail:old/settings/streams:new");
  await Promise.all([a, b, c].map((p) => p.context().close()));
  console.log(
    "Three isolated profiles recovered settings. Outage, permission, ownership and cache pressure checks passed",
  );
}

async function archive(browser) {
  const directory = await mkdtemp(join(tmpdir(), "TrainLog relocated "));
  try {
    for (const [folder, lab] of [
      ["test-results/lab", true],
      ["test-results/preview-test", false],
    ]) {
      const dest = join(directory, folder);
      await cp(resolve(folder), dest, { recursive: true });
      const page = await profile(browser, folder);
      await page.goto(`${pathToFileURL(join(dest, "index.html")).href}#/week`);
      if (lab) {
        await page.click("#login");
        await wait(page, "Rejected");
        // Independently exercise a real browser navigation from simulated
        // HTTPS to an extracted file. No authorization parameters are sent.
        const target = page.url();
        const control = await profile(browser, folder, async () => ({
          contentType: "text/html",
          body: "<button>Return</button>",
        }));
        await control.goto(`${issuer}/return`);
        const outcome = await control.evaluate((url) => {
          try {
            location.assign(url);
            return "attempted";
          } catch {
            return "refused";
          }
        }, target);
        const reached = await control.waitForURL(target, { timeout: 1500 }).then(
          () => true,
          () => false,
        );
        console.log(
          "HTTPS to file navigation:",
          outcome,
          reached ? "reached extracted file" : "did not reach extracted file",
        );
        await control.context().close();
      } else {
        await wait(page, "Training week");
        await page.reload();
        await wait(page, "Training week");
      }
      await page.context().close();
    }
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
  console.log(
    "Relocated archive: direct-file shell and reload passed, OAuth refused on file origin",
  );
}
async function smoke(browser) {
  const page = await profile(browser, "test-results/preview-test");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto(`${callback}#/week`);
    await page.reload();
    await wait(page, "Training week");
    await wait(page, "5h 15m");
    await wait(page, "241");
    assert.equal(await page.locator("ul li").count(), 4);
    assert.equal(await page.locator("ol li").count(), 7);
    assert.equal(page.url(), `${callback}#/week`);
    assert.deepEqual(
      await page.evaluate(() => [localStorage.length, sessionStorage.length]),
      [0, 0],
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (browser.browserType().name() === "chromium")
      await page.screenshot({ path: `test-results/week-${width}.png`, fullPage: true });
  }
  await page.context().close();
}

for (const engine of [chromium, firefox]) {
  const browser = await engine.launch();
  try {
    console.log(engine.name(), browser.version());
    await oauth(browser);
    await race(browser);
    await race(browser, true);
    await recovery(browser);
    if (!process.argv.includes("--gates-only")) {
      await archive(browser);
      await smoke(browser);
    }
  } finally {
    await browser.close();
  }
}
assert.deepEqual(unexpected, []);
if (!process.argv.includes("--gates-only"))
  assert.doesNotMatch(
    await readFile("test-results/preview-test/app.js", "utf8"),
    /provider\.test|api\/oauth\/token|trainlog:v2:pkce|intervals\.icu|API_KEY:/,
  );
