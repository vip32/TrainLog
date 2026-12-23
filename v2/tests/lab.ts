import { PublicClient } from "../src/infrastructure/oauth";
import { type Calendar, tryPatch } from "../src/infrastructure/settingsNote";

const issuer = "https://provider.test";
const client = new PublicClient(issuer, "fixture-client", location.origin + location.pathname);
async function read() {
  const response = await fetch(`${issuer}/api/v1/athlete/0/activities`, {
    headers: { Authorization: client.authorization() },
  });
  if (!response.ok) throw Error("Read failed");
}
const calendar: Calendar = {
  list: async () => (await fetch(`${issuer}/fixture`)).json(),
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
on("#days", () => tryPatch(calendar, "fixture", { comparisonDays: 21 }));
on("#month", () => tryPatch(calendar, "fixture", { period: "monthly" }));
if (location.search)
  run(async () => {
    await client.finish();
    await read();
    return "Connected";
  });
