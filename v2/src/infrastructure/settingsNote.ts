import { z } from "zod";
import { dayRanges } from "../application/week";

const fields = {
  comparisonDays: z.number().refine((value) => dayRanges.includes(value)),
  period: z.enum(["weekly", "fortnight", "monthly"]),
  refreshMinutes: z.literal([1, 5, 10]),
  weekStart: z.number().int().min(0).max(6),
  sports: z
    .array(z.enum(["cycling", "running"]))
    .min(1)
    .max(2),
  layout: z.array(z.string().regex(/^[a-z][a-z0-9-]{0,40}$/)).max(32),
};
const patchSchema = z.strictObject(fields).partial();
const envelope = z.looseObject({ version: z.literal(1), ...patchSchema.shape });
const open = "[trainlog:settings:v1]",
  close = "[/trainlog:settings]";
const marker = "[trainlog:settings:";
export type Patch = z.infer<typeof patchSchema>;
export type Note = { id: number; owner: string; description: string; protected: boolean };
const snapshotSchema = z.object({
  complete: z.literal(true),
  notes: z.array(
    z.object({
      id: z.number().int().positive(),
      owner: z.string().min(1),
      description: z.string(),
      protected: z.boolean(),
    }),
  ),
});
export type Snapshot = { notes: Note[]; complete: boolean };
function validateSize(text: string) {
  if (new TextEncoder().encode(text).length > 4096) throw Error("Prototype size limit");
}
export function discover(snapshot: Snapshot, owner: string) {
  const { notes } = snapshotSchema.parse(snapshot);
  if (new Set(notes.map((note) => note.id)).size !== notes.length)
    throw Error("Ambiguous identity");
  const matches = notes.filter(
    (n) => n.description.includes(marker) || n.description.includes(close),
  );
  if (!matches.length) return null;
  const n = matches[0];
  if (!n || matches.length !== 1 || n.owner !== owner || n.protected)
    throw Error("Ambiguous or protected note");
  const body = n.description;
  validateSize(body);
  if (body.split(marker).length !== 2 || body.split(close).length !== 2)
    throw Error("Ambiguous markers");
  const index = body.indexOf(open),
    end = body.indexOf(close);
  if (index < 0 || end <= index) throw Error("Unsupported or invalid note");
  const start = index + open.length;
  const settings = envelope.parse(JSON.parse(body.slice(start, end)));
  return {
    id: n.id,
    settings,
    replace: (values: Patch) => {
      const patch = patchSchema.parse(values);
      if (!Object.keys(patch).length || Object.values(patch).some((value) => value === undefined))
        throw Error("Empty patch");
      const eol = body.includes("\r\n") ? "\r\n" : "\n";
      const next =
        body.slice(0, start) +
        eol +
        JSON.stringify({ ...settings, ...patch }) +
        eol +
        body.slice(end);
      validateSize(next);
      return next;
    },
  };
}

export interface Calendar {
  list: () => Promise<Snapshot>;
  replace: (id: number, description: string) => Promise<void>;
}

// Read-back establishes an observation at one instant only. No live writer
// may use this prototype until the provider offers safe concurrent updates.
export async function tryPatch(calendar: Calendar, owner: string, approved: Patch) {
  const original = discover(await calendar.list(), owner);
  if (!original) throw Error("No existing settings");
  const next = original.replace(approved);
  try {
    await calendar.replace(original.id, next);
  } catch {
    // Ambiguous outcome. Reconcile without repeating a possibly accepted write.
  }
  const current = await calendar.list();
  const read = discover(current, owner);
  return read?.id === original.id &&
    current.notes.some((n) => n.id === original.id && n.description === next)
    ? "observed"
    : "review";
}
