import { z } from "zod";
import type { Resource } from "./resources";

// Transport-independent mapping for the approval and read-back boundary.
// Test contract for in-place operations. The live adapter only creates new entries.
const stamp = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T00:00:00$/)
  .refine((v) => z.iso.date().safeParse(v.slice(0, 10)).success);
const fields = z
  .strictObject({
    name: z.string().trim().min(1).max(120),
    description: z.string(),
    start_date_local: stamp,
    end_date_local: stamp,
    type: z.enum(["Ride", "Run"]),
    distance_target: z.number().nonnegative(),
    load_target: z.number().int().nonnegative(),
    time_target: z.number().int().nonnegative(),
  })
  .partial();
const proposal = z.strictObject({
  category: z.enum(["NOTE", "TARGET", "SEASON_START"]),
  id: z
    .string()
    .regex(/^[1-9]\d*$/)
    .optional(),
  remove: z.boolean().optional(),
  fields,
});
type Event = Resource<"events">[number];
export function mapCalendarChange(
  input: z.input<typeof proposal>,
  preview: Event | undefined,
  fresh: Event | undefined,
) {
  const { category, id, remove, fields: values } = proposal.parse(input);
  if (id) {
    if (
      !preview ||
      !fresh ||
      preview.id !== id ||
      fresh.id !== id ||
      fresh.category !== category ||
      fresh.athlete_cannot_edit ||
      fresh.structure_read_only ||
      JSON.stringify(preview) !== JSON.stringify(fresh)
    )
      throw Error("Review calendar changes");
  } else if (preview || fresh || !values.start_date_local || !values.name)
    throw Error("Invalid new event");
  if (remove) {
    if (!id || category !== "SEASON_START" || Object.keys(values).length)
      throw Error("Only seasons support removal");
    return {
      method: "DELETE",
      path: `events/${id}`,
      verified: (rows: Event[]) => !rows.some((r) => r.id === id),
    };
  }
  const hasTarget = Object.keys(values).some((key) => key.endsWith("_target"));
  if (
    !Object.keys(values).length ||
    hasTarget !== (category === "TARGET") ||
    (!id && category === "TARGET" && !values.type)
  )
    throw Error("Invalid fields");
  const body = id ? values : { category, ...values };
  return {
    method: id ? "PUT" : "POST",
    path: id ? `events/${id}` : "events?upsertOnUid=false",
    body,
    verified: (rows: Event[], created?: string) => {
      const key = id ?? created;
      if (!key || !/^[1-9]\d*$/.test(key)) return false;
      const matches = rows.filter((r) => r.id === key);
      const stored = matches[0];
      return (
        matches.length === 1 &&
        stored?.category === category &&
        Object.entries(values).every(([field, expected]) => {
          const actual = stored[field as keyof typeof values];
          if (field.endsWith("_date_local")) return String(actual).slice(0, 19) === expected;
          if (field === "description")
            return (
              String(actual ?? "")
                .replaceAll("\r\n", "\n")
                .trim() === String(expected).trim()
            );
          if (field.endsWith("_target"))
            return (
              Math.abs(Number(actual ?? 0) - Number(expected)) <
              (field === "distance_target" ? 0.51 : 0.001)
            );
          return actual === expected;
        })
      );
    },
  };
}
