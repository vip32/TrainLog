// The original app is a test reference only. Neither its code nor its state ships in V2.
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const rows = ["Ride", "GravelRide", "Run", "TrailRun"].map((type, i) => ({
  id: "sample" + i,
  name: "Session " + i,
  type,
  start_date_local: "2026-12-" + (21 + (i % 2)) + "T0" + (5 + i) + ":00:00",
  moving_time: 1800,
  elapsed_time: 1800,
  total_elevation_gain: 50,
  distance: 5000,
  average_heartrate: 130,
  icu_training_load: 30,
  icu_average_watts: i < 2 ? 150 : null,
}));
const browser = await chromium.launch();
const url = (p) => pathToFileURL(resolve(p)).href;
async function capture(old, dark) {
  const context = await browser.newContext({
    hasTouch: true,
    colorScheme: dark ? "dark" : "light",
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 910 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.clock.setFixedTime(new Date(2026, 11, 23, 12));
  await context.route("**/*", async (route) => {
    const r = route.request(),
      u = new URL(r.url());
    if (u.protocol === "file:") return route.continue();
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization",
    };
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    assert.equal(r.method(), "GET");
    assert.equal(u.origin, "https://intervals.icu");
    const path = u.pathname.split("/").at(-1);
    const from = u.searchParams.get("oldest"),
      to = u.searchParams.get("newest")?.slice(0, 10);
    return route.fulfill({
      headers,
      json:
        path === "0"
          ? { id: "fixture" }
          : path === "activities"
            ? rows.filter(
                (x) => x.start_date_local >= from && x.start_date_local.slice(0, 10) <= to,
              )
            : [],
    });
  });
  const started = performance.now();
  await page.goto(old ? url("../index.html") + "?year=2026#season" : url("dist/TrainLog.html"));
  await page.locator(old ? "#apiKey" : "#credential").fill("synthetic-browser-only");

  if (old) {
    await page.locator("#appearance").selectOption(dark ? "dark" : "light");
    await page.locator(".primary").click();
  } else {
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await page.locator(".stats dd").first().waitFor();
    await page.getByRole("link", { name: "Season", exact: true }).click();
  }
  const data = {};
  for (const sport of ["Cycling", "Running"]) {
    const key = sport === "Cycling" ? "sample1" : "sample3";
    await page
      .locator(old ? "#sport" : '[aria-label="Sport"]')
      .selectOption(old ? sport.toLowerCase() : sport);
    if (!old) await page.getByRole("link", { name: "Season", exact: true }).click();
    else await page.locator('nav [href="#season"]').click();
    const stats = page.locator(old ? ".stat .value" : ".stats dd");
    await stats
      .first()
      .waitFor()
      .catch(async (e) => {
        console.log(page.url(), (await page.locator("body").innerText()).slice(0, 690));
        throw e;
      });
    await page
      .locator(old ? '[data-period="monthly"]' : 'button:has-text("Monthly")')
      .first()
      .click();
    const bar = page.locator(old ? '.col[data-month="2026-12"]' : ".season-bars button").last();
    await bar.waitFor();
    const tooltip = await bar.getAttribute("aria-label");
    assert.match(tooltip, /10[.,]0\s*km/);
    const totals = await stats.allTextContents();
    assert.match(totals[0], /10[.,]0/);
    assert.match(totals[1], /1[:h]/);
    assert.match(totals[2], /100/);
    assert.match(totals[3], /60/);
    if (sport === "Cycling") {
      console.log(
        old ? "V1" : "V2",
        dark ? "dark" : "light",
        "ms to first season chart",
        Math.round(performance.now() - started),
      );
      await bar.tap();
      if (!old) {
        await page.getByRole("slider", { name: "Inspect comparison" }).press("ArrowLeft");
        const redraw = await page.evaluate(async () => {
          const area = document.querySelector(".comparison");
          let changes = 0;
          const observer = new MutationObserver((list) => {
            changes += list.length;
          });
          observer.observe(area, { childList: true, attributes: true, subtree: true });
          Object.defineProperty(document, "hidden", { value: true, configurable: true });
          document.dispatchEvent(new Event("visibilitychange"));
          await new Promise((r) => setTimeout(r, 150));
          observer.disconnect();
          delete document.hidden;
          return changes;
        });
        assert.equal(redraw, 0);
        const ratios = await page.evaluate(() => {
          const root = document.documentElement;
          const original = root.dataset.theme;
          const probe = document.createElement("span");
          document.body.append(probe);
          const lightness = (token) => {
            probe.style.color = "var(--" + token + ")";
            const [r, g, b] = getComputedStyle(probe)
              .color.match(/[0-9]+/g)
              .map((s) => {
                const v = Number(s) / 255;
                return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
              });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const result = {};
          for (const theme of ["Alpine", "Ocean", "Iris", "Ember"]) {
            root.dataset.theme = theme;
            const bg = lightness("surface");
            for (const token of ["text", "muted", "accent"]) {
              const value = lightness(token);
              result[theme + " " + token] =
                (Math.max(bg, value) + 0.05) / (Math.min(bg, value) + 0.05);
            }
          }
          root.dataset.theme = original;
          probe.remove();
          return result;
        });
        for (const [name, ratio] of Object.entries(ratios))
          assert.ok(ratio >= 4.5, name + " " + ratio);
      }
    }
    if (old) await page.locator('nav [href="#rides"]').click();
    else await page.getByRole("link", { name: "Activities", exact: true }).click();
    await page
      .locator(old ? "#csv" : ".export-button")
      .first()
      .waitFor();
    await page.waitForFunction(
      (t) =>
        document.body.innerText.includes(t) && document.body.innerText.includes("All activities"),
      "Session " + key.at(-1),
    );
    const download = page.waitForEvent("download");
    await page
      .locator(old ? "#csv" : ".export-button")
      .first()
      .click();
    const file = await download;
    const lines = (await readFile(await file.path(), "utf8")).trim().split(/\r?\n/).slice(1);
    const ids = lines.map((line) => line.split(",")[0].replaceAll('"', ""));
    assert.equal(ids.length, 2);
    data[sport] = {
      ids,
      totals: totals.map((t) => parseFloat(t)),
      point: tooltip.match(/10[.,]0/)?.[0],
    };
  }
  await context.close();
  return data;
}
try {
  for (const dark of [true, false])
    assert.deepEqual(await capture(false, dark), await capture(true, dark));
  console.log(
    "Both sports and appearances agree on totals, monthly point and CSV order. V2 hidden comparison redraws 0. JS bytes",
    (await stat("dist/app.js")).size,
  );
} finally {
  await browser.close();
}
