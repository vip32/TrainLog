import { calendarWeek } from "../src/domain/calendarWeek";
import { ActivityCache } from "../src/infrastructure/activityCache";
import { PublicClient } from "../src/infrastructure/oauth";
import { type Calendar, discover, tryPatch } from "../src/infrastructure/settingsNote";

const issuer = "https://provider.test";
const client = new PublicClient(issuer, "fixture-client", location.origin + location.pathname);
async function read() {
  const response = await fetch(`${issuer}/api/v1/athlete/0/activities`, {
    headers: { Authorization: client.authorization() },
  });
  if (!response.ok) throw Error("Read failed");
}
const calendar: Calendar = {
  list: async () => {
    const response = await fetch(`${issuer}/fixture`);
    if (!response.ok) throw Error("Read denied");
    return response.json();
  },
  replace: async (id, description) => {
    const response = await fetch(`${issuer}/fixture/${id}`, { method: "PUT", body: description });
    if (!response.ok) throw Error("rejected");
  },
};
const result = document.querySelector("output");
if (!result) throw Error("Missing output");
async function run(action: () => Promise<string>) {
  if (!result) return;
  result.value = "Pending";
  try {
    result.value = await action();
  } catch {
    result.value = "Rejected";
  }
}
const on = (selector: string, action: () => Promise<string>) =>
  document.querySelector(selector)?.addEventListener("click", () => run(action));
on("#login", async () => {
  await client.start();
  return "Redirecting";
});
on("#read", async () => {
  await read();
  return "Read";
});
on("#logout", async () => {
  await client.logout();
  return "Signed out";
});
let account = "fixture";
on("#switch", async () => {
  account = account === "fixture" ? "second" : "fixture";
  return account;
});
on("#days", () => tryPatch(calendar, account, { comparisonDays: 30 }));
on("#reset", () => tryPatch(calendar, account, { comparisonDays: 42 }));
on("#month", () => tryPatch(calendar, account, { period: "monthly" }));
on("#recover", async () => {
  const found = discover(await calendar.list(), account)?.settings;
  return found ? [found.comparisonDays, found.period, found.future].join("/") : "Missing";
});
on("#pressure", async () => {
  const cache = new ActivityCache();
  cache.open("quota-fixture");
  const signal = new AbortController().signal;
  const today = calendarWeek().today;
  try {
    for (const [kind, activity] of [
      ["power", undefined],
      ["streams", "old"],
      ["streams", "new"],
      ["detail", "old"],
      ["settings", undefined],
    ] as const) {
      const date = activity === "new" ? today : "2000-01-01";
      await cache.save(signal, undefined, {
        key: activity ? `${kind}:${activity}` : kind,
        kind,
        activity,
        range: { oldest: date, newest: date },
        checkedAt: 1,
        bytes: kind === "power" ? 100 : 1024 * 1024,
        value: [],
      });
    }
    return [...(await cache.keys())].sort().join("/");
  } finally {
    await cache.clear();
  }
});
if (location.search)
  run(async () => {
    await client.finish();
    await read();
    return "Connected";
  });
