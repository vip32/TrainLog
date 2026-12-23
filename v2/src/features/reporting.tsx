import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Connection, Data } from "../application/connection";
import type { View } from "../application/week";
import type { CalendarWeek } from "../domain/calendarWeek";
import type { Activity } from "../domain/week";
import { dayText, display } from "../ui/elements";
import { scale, Trace } from "../ui/Trace";
export type PageProps = {
  session: Connection;
  week: CalendarWeek;
  view: View;
  update: (patch: View) => void;
  exit: (expired: boolean) => Promise<void>;
  checked: number;
  refresh: number;
  activities: Activity[];
  open: (a: Activity) => void;
  partial: boolean;
};
export function useRead<T>(
  props: PageProps,
  key: string | null,
  read: (signal: AbortSignal, force: boolean) => Promise<Data<T>>,
) {
  const { checked, refresh } = props;
  const last = useRef(refresh);
  const [state, set] = useState<{
    key: string;
    checked: number;
    refresh: number;
    result?: Data<T>;
    failed?: boolean;
  }>();
  const load = useEffectEvent(read);
  const denied = useEffectEvent((error: unknown) => {
    if (props.session.classify(error).kind === "denied") void props.exit(true);
  });
  useEffect(() => {
    if (!key || !checked) return;
    const ctrl = new AbortController();
    const force = last.current !== refresh;
    last.current = refresh;
    load(ctrl.signal, force)
      .then((result) => {
        if (!ctrl.signal.aborted) set({ key, checked, refresh, result });
      })
      .catch((error) => {
        if (ctrl.signal.aborted) return;
        denied(error);
        set((old) => ({
          key,
          checked,
          refresh,
          failed: true,
          result: old?.key === key ? old.result : undefined,
        }));
      });
    return () => ctrl.abort();
  }, [key, checked, refresh]);
  const same = state?.key === key ? state : undefined;
  return {
    value: same?.result?.value,
    failed: same?.failed,
    partial: same?.result?.partial,
    stale: same?.result?.stale || !!(same?.failed && same.result),
    loading: !!key && !same,
    pending: !!key && (same?.checked !== checked || same?.refresh !== refresh),
  };
}
export function Notice({
  source,
  name,
}: {
  source: { stale?: boolean; partial?: boolean; failed?: boolean; loading?: boolean };
  name: string;
}) {
  const text = source.loading
    ? "Loading " + name + "…"
    : source.stale
      ? "Showing saved " + name + ". Refresh failed."
      : source.failed
        ? "Could not load " + name + ". Check access and refresh."
        : source.partial
          ? "Some " + name + " are unavailable. Totals are partial."
          : "";
  return text ? <p role="status">{text}</p> : null;
}
export function Switch<T extends string>({
  name,
  options,
  value,
  onChange,
  label,
}: {
  name: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label?: (v: T) => string;
}) {
  return (
    <fieldset aria-label={name} className="switch">
      {options.map((item) => (
        <button
          type="button"
          aria-pressed={item === value}
          key={item}
          onClick={() => onChange(item)}
        >
          {label ? label(item) : item}
        </button>
      ))}
    </fieldset>
  );
}
export const fullDay = (s: string) => dayText(s) + " " + s.slice(0, 4);
export const bounds = (a: string, b: string) =>
  a > b ? "No earlier dates" : fullDay(a) + " – " + fullDay(b);
export function Comparison({
  labels,
  current,
  prior,
  names,
  format,
  points = false,
}: {
  labels: string[];
  current: (number | null)[];
  prior: (number | null)[];
  names: string[];
  format: (v: number | null) => ReactNode;
  points?: boolean;
}) {
  const [picked, pick] = useState<number>();
  const count = labels.length;
  const index = Math.min(
    count - 1,
    picked ??
      Math.max(
        0,
        current.reduce<number>((last, n, i) => (n == null ? last : i), 0),
      ),
  );
  const range = { ...scale([current, prior, [0]]), low: 0 };
  const left = current[index] ?? null,
    right = prior[index] ?? null;
  return (
    <div className="comparison">
      <div className="series-label">
        <span>{names[0]}</span>
        <span>{names[1]}</span>
      </div>
      <div className="plot-pair">
        <div className="numbers">
          {[0, 1, 2, 3, 4].map((n) => (
            <span key={n}>
              {display(
                range.high - ((range.high - range.low) * n) / 4,
                "",
                range.high < 20 ? 1 : 0,
              )}
            </span>
          ))}
        </div>
        <div className="pair-lines">
          <Trace
            values={current}
            color="var(--accent)"
            range={range}
            markers={current.map((v, i) => v != null && (points || i === index))}
          />
          <Trace
            values={prior}
            color="var(--orange)"
            range={range}
            dash
            markers={prior.map((v, i) => v != null && (points || i === index))}
          />
          <input
            type="range"
            min={0}
            max={count - 1}
            aria-label="Inspect comparison"
            aria-valuetext={labels[index]}
            value={index}
            onChange={(e) => pick(e.target.valueAsNumber)}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse") {
                const b = e.currentTarget.getBoundingClientRect();
                pick(Math.max(0, Math.round(((e.clientX - b.left) / b.width) * (count - 1))));
              }
            }}
          />
        </div>
      </div>
      <div className="pair-ticks">
        {labels.map((v, i) =>
          i === 0 || i === count - 1 || i % Math.ceil(count / 7) === 0 ? (
            <span key={v}>{v}</span>
          ) : null,
        )}
      </div>
      <p className="pair-values">
        {labels[index]} · <b>{format(left)}</b> vs <strong>{format(right)}</strong>
      </p>
    </div>
  );
}
