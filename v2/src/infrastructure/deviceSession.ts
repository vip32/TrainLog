import Dexie, { type Table } from "dexie";

type Saved = {
  target: string;
  version: string;
  key: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
};

const database = "trainlog:v2:oauth";
const encoder = new TextEncoder();

async function sessions<T>(run: (table: Table<Saved, string>) => Promise<T>) {
  const db = new Dexie(database);
  db.version(1).stores({ sessions: "target" });
  try {
    return await run(db.table("sessions"));
  } finally {
    db.close();
  }
}

// Keep credentials out of web storage, activity records and plain text exports.
// The key is usable by same-origin scripts. This requires a trusted browser and host.
export async function saveSession(target: string, value: string) {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const version = crypto.randomUUID();
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(target) },
    key,
    encoder.encode(value),
  );
  await sessions((table) => table.put({ target, version, key, iv, ciphertext }));
  return version;
}

export async function loadSession(target: string) {
  if (!(await Dexie.exists(database))) return;
  const saved = await sessions((table) => table.get(target));
  if (!saved) return;
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: saved.iv, additionalData: encoder.encode(target) },
    saved.key,
    saved.ciphertext,
  );
  return { version: saved.version, value: new TextDecoder().decode(data) };
}

// A late disconnect from an older tab must not erase a newer sign-in.
export async function forgetSession(target: string, version: string) {
  await sessions((table) =>
    table
      .where("target")
      .equals(target)
      .and((row) => row.version === version)
      .delete(),
  );
}
