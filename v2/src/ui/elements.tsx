import { type ReactNode, useEffect, useId, useRef, useState } from "react";

// Original TrainLog icon paths.
const icons = {
  copy: "M9 9h11v11H9zM5 15H3V3h12v2",
  run: "M17 3.5a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 1 1 3.4 0ZM5 11l2-4 5-1 4 5h4M12 6l-3 7 6 3 1 6M9 13l-2 5H2",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-9v.25",
  fitness: "M3 17l6-6 4 4 8-10m-7 0h7v7",
  fatigue: "M12 3C10 8 5 10 5 15a7 7 0 0 0 14 0c0-4-2-7-4-8l-1 5z",
  form: "M2 12h5l3-8 4 16 3-8h5",
  zone: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-5 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z",
  sort: "m8 9 4-4 4 4M8 15l4 4 4-4",
  ascending: "m6 15 6-6 6 6",
  descending: "m6 9 6 6 6-6",
  person: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2",
  key: "M21 7a5 5 0 1 1-9.8 1.5L3 17v4h4v-3h3v-3l3-3A5 5 0 1 1 21 7Z",
  settings:
    "M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",
  moon: "M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4",
  swap: "M3 8h17l-4-4M21 16H4l4 4",
  current:
    "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 1v4m0 14v4M1 12h4m14 0h4M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  calendar:
    "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M7 14h1m4 0h1m4 0h.1M7 17h1m4 0h1",
  refresh: "M20 5v6h-6M4 19v-6h6M5 9a8 8 0 0 1 15 2M4 13a8 8 0 0 0 15 2",
  down: "m6 9 6 6 6-6",
  prev: "m15 6-6 6 6 6",
  next: "m9 6 6 6-6 6",
  close: "M6 6l12 12M6 18 18 6",
  arrow: "M4 12h16M14 6l6 6-6 6",
  up: "M5 18 18 5M6 5h12v12",
  fall: "M5 6l13 13M6 19h12V7",
  distance:
    "M7 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5ZM17 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5ZM9.5 6.5H17a2.8 2.8 0 1 1 0 5.6H7a2.7 2.7 0 1 0 0 5.4h7.5",
  time: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2",
  climb: "M1 20 10 4l5 9 3-5 5 12ZM6 12h3l2 3 2-3",
  load: "M14 2 4 14h7l-1 8 10-12h-7z",
  bike: "M5.5 13a4 4 0 1 0 .01 0M18.5 13a4 4 0 1 0 .01 0M5.5 17l4-8h6l-4 8-3-10H6m12.5 10-4-12H18",
  indoor: "M3 4h18v13H3zM12 17v4m-4 0h8M6 11h3l2-4 2 7 2-4h3",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
};

export type SymbolName = keyof typeof icons;
export function Icon({ name, size = 18 }: { name: SymbolName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const el = ref.current;
    const trigger = document.activeElement;
    el?.showModal();
    el?.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => {
      el?.close();
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={close} className={wide ? "wide" : ""}>
      <div className="between dialog-title">
        <h2 id={id}>{title}</h2>
        <button
          className="plain"
          aria-label={wide ? "Close details" : "Close"}
          type="button"
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Info({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="plain info"
        aria-label={`About ${title}`}
        onClick={() => setOpen(true)}
      >
        <Icon name="info" size={16} />
      </button>
      {open && (
        <Modal title={title} close={() => setOpen(false)}>
          {children}
        </Modal>
      )}
    </>
  );
}
export function Stat({
  icon,
  title,
  value,
  note,
  children,
}: {
  icon: SymbolName;
  title: string;
  value: ReactNode;
  note: string;
  children: ReactNode;
}) {
  return (
    <div className={`stat tone-${icon}`}>
      <dt>
        <span className="badge">
          <Icon name={icon} size={20} />
        </span>
        {title}
        <Info title={title}>{children}</Info>
      </dt>
      <dd>{value}</dd>
      <small>{note}</small>
    </div>
  );
}
export const display = (v: number | null | undefined, unit = "", digits = 0) =>
  v == null || !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits }) +
      (unit ? ` ${unit}` : "");
export const distance = (metres: number | null | undefined, mi = false) =>
  metres == null || metres < 0
    ? "—"
    : display(metres / (mi ? 1609.344 : 1000), mi ? "mi" : "km", 1);
export const elevation = (metres: number | null | undefined, mi = false) =>
  metres == null || metres < 0 ? "—" : display(metres * (mi ? 3.28084 : 1), mi ? "ft" : "m");
export const duration = (value: number) => {
  const minutes = Math.round(value);
  if (value > 0 && minutes === 0) return "<1m";
  return minutes < 60
    ? `${minutes}m`
    : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
};
export const dayText = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
