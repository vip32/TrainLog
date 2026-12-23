import type { Activity } from "../domain/week";

// V1's SkylineChart wire format. Repeated uint32 fields can be packed or unpacked.
export function skyline(
  encoded: unknown,
  ignore: { power?: boolean | null; heart?: boolean | null; pace?: boolean | null } = {},
): Activity["profile"] {
  if (typeof encoded !== "string" || !encoded || encoded.length > 524288) return;
  try {
    const bytes = atob(encoded),
      widths: number[] = [],
      intensities: number[] = [],
      zones: number[] = [];
    const fields: Record<number, number[]> = { 2: widths, 3: intensities, 4: zones };
    let pos = 0,
      type = 0;
    function uint(end = bytes.length) {
      let value = 0;
      for (let shift = 0; shift <= 28 && pos < end; shift += 7) {
        const byte = bytes.charCodeAt(pos++);
        value += (byte & 127) * 2 ** shift;
        if (byte < 128 && value <= 0xffffffff) return value;
      }
      throw Error("Invalid chart integer");
    }
    while (pos < bytes.length) {
      const tag = uint(),
        field = tag >>> 3,
        wire = tag & 7,
        values = fields[field];
      if (!field) return;
      if (wire === 0) {
        const n = uint();
        if (field === 5) type = n;
        else values?.push(n);
      } else if (wire === 2) {
        const size = uint(),
          end = pos + size;
        if (end > bytes.length) return;
        if (values) while (pos < end) values.push(uint(end));
        else pos = end;
      } else return;
    }
    if (
      widths.length > 8192 ||
      widths.length !== intensities.length ||
      widths.length !== zones.length
    )
      return;
    const source =
      type === 1 ? "Power" : type === 2 ? "Heart rate" : type === 3 ? "Pace" : "Intensity";
    if (
      (type === 1 && ignore.power) ||
      (type === 2 && ignore.heart) ||
      (type === 3 && ignore.pace) ||
      (source === "Intensity" && (ignore.power || ignore.heart || ignore.pace))
    )
      return;
    const blocks = [];
    let total = 0,
      peak = 0;
    for (const [i, width] of widths.entries()) {
      if (!width) continue;
      const intensity = intensities[i] ?? 0;
      total += width;
      peak = Math.max(peak, intensity);
      blocks.push({ end: total, intensity, zone: zones[i] ?? 0 });
    }
    if (total) return { blocks, total, peak, source };
  } catch {
    // Reject only the optional chart. Keep the rest of the activity.
    return;
  }
}
