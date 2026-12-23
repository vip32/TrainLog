export type Samples = {
  time?: (number | null)[];
  power?: (number | null)[];
  heart?: (number | null)[];
};
type Sample = number | null;
type Block = { seconds: number; watts: number; pulse: number };
export function steadyHour({ time, power, heart }: Samples) {
  if (!time?.length || power?.length !== time.length || heart?.length !== time.length) return null;
  const first = time[0],
    last = time[time.length - 1];
  if (
    first == null ||
    last == null ||
    first < 0 ||
    !Number.isFinite(last - first) ||
    last - first + 1 < 3600
  )
    return null;
  const start = first + Math.floor((last - first + 1 - 3600) / 2);
  const blocks: Block[] = Array.from({ length: 12 }, () => ({ seconds: 0, watts: 0, pulse: 0 }));
  for (let i = 0; i < time.length; i++) {
    const t = time[i],
      w = power[i],
      h = heart[i];
    if (t == null || !Number.isFinite(t)) return null;
    const next = i === time.length - 1 ? t + 1 : time[i + 1];
    if (next == null) continue;
    const delta = next - t;
    if (delta <= 0) return null;
    const offset = t - start;
    if (
      offset + delta <= 0 ||
      offset >= 3600 ||
      delta > 5 ||
      w == null ||
      w < 0 ||
      h == null ||
      h <= 0 ||
      !Number.isFinite(w + h + delta)
    )
      continue;
    // Sparse recordings can straddle a five-minute boundary. Credit both sides.
    const end = Math.min(offset + delta, 3600);
    for (let cursor = Math.max(0, offset); cursor < end; ) {
      const index = Math.floor(cursor / 300);
      const block = blocks[index];
      if (!block) return null;
      const until = Math.min(end, (index + 1) * 300);
      const seconds = until - cursor;
      block.seconds += seconds;
      block.watts += seconds * w;
      block.pulse += seconds * h;
      cursor = until;
    }
  }
  if (blocks.some((b) => b.seconds < 270)) return null;
  const watts = blocks.reduce((sum, b) => sum + b.watts / b.seconds, 0) / 12;
  if (!watts || blocks.some((b) => Math.abs(b.watts / b.seconds - watts) > watts * 0.1))
    return null;
  const mean = (parts: Block[]) =>
    parts.reduce((sum, b) => sum + b.pulse / b.seconds, 0) / parts.length;
  const early = mean(blocks.slice(0, 6)),
    late = mean(blocks.slice(6));
  return { watts, early, late, drift: (late / early - 1) * 100 };
}

// Index by elapsed time so a recording pause stays empty. No interpolation across gaps.
export function timeline({ time, power, heart }: Samples, limit = 240) {
  const first = time?.[0],
    last = time?.at(-1);
  if (
    !time?.length ||
    first == null ||
    last == null ||
    first < 0 ||
    last < first ||
    !Number.isFinite(last - first)
  )
    return null;
  const seconds = last - first + 1;
  const count = Math.max(1, Math.min(limit, Math.ceil(seconds)));
  const compress = (samples: Sample[] | undefined, zeroValid: boolean) => {
    if (!samples || samples.length !== time.length) return null;
    const buckets = Array.from({ length: count }, () => ({ sum: 0, n: 0 }));
    let previous = -Infinity;
    for (let i = 0; i < time.length; i++) {
      const t = time[i],
        value = samples[i];
      if (t == null || !Number.isFinite(t) || t < first || t > last || t <= previous) return null;
      previous = t;
      if (value == null || !Number.isFinite(value) || value < 0 || (!zeroValid && value === 0))
        continue;
      const bucket = buckets[Math.floor(((t - first) / seconds) * count)];
      if (bucket) {
        bucket.n++;
        bucket.sum += value;
      }
    }
    return buckets.some((b) => b.n) ? buckets.map((b) => (b.n ? b.sum / b.n : null)) : null;
  };
  const watts = compress(power, true),
    pulse = compress(heart, false);
  return watts || pulse ? { seconds, watts, pulse } : null;
}
