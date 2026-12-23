import { useEffect, useState } from "react";
import type { Connection, Snapshot } from "../application/connection";
import { weekReport } from "../application/week";
import { calendarWeek } from "../domain/calendarWeek";
import { TrainingWeek } from "./TrainingWeek";

export function ConnectedWeek({
  session,
  onExit,
}: {
  session: Connection;
  onExit: (expired: boolean, clearFailed: boolean) => void;
}) {
  const [{ offset, week }, setRange] = useState(() => ({ offset: 0, week: calendarWeek() }));
  const select = (value: number) => setRange({ offset: value, week: calendarWeek(value) });
  const [data, setData] = useState<(Snapshot & { start: string }) | null>(null);
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const active = data?.start === week.oldest ? data : null;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus("loading");
    session
      .load(week, signal)
      .then((snapshot) => {
        if (signal.aborted) return;
        const warning = session.verified();
        if (warning) setNotice(warning);
        setData({ ...snapshot, start: week.oldest });
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        if (session.denied(error)) {
          controller.abort();
          try {
            session.disconnect();
            onExit(true, false);
          } catch {
            onExit(true, true);
          }
        } else setStatus("failed");
      });
    return () => controller.abort();
  }, [week, session, onExit]);
  return (
    <main className="wrap">
      <div className="week-heading">
        <div>
          <p className="kicker">{week.label}</p>
          <h1>Training week</h1>
        </div>
        <button
          type="button"
          className="subtle"
          onClick={() => {
            try {
              session.disconnect();
              onExit(false, false);
            } catch {
              onExit(false, true);
            }
          }}
        >
          Disconnect
        </button>
      </div>
      <div className="controls">
        <button type="button" aria-label="Previous week" onClick={() => select(offset - 1)}>
          ←
        </button>
        <button type="button" onClick={() => select(0)} disabled={offset === 0}>
          This week
        </button>
        <button
          type="button"
          aria-label="Next week"
          onClick={() => select(offset + 1)}
          disabled={offset === 0}
        >
          →
        </button>
        <button type="button" onClick={() => select(offset)} disabled={status === "loading"}>
          Refresh
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {status === "loading" && <p role="status">Loading activities…</p>}
      {status === "failed" && (
        <p role="alert">
          Couldn’t load activities. {active ? "Showing the last successful result. " : ""}Check your
          connection and refresh.
        </p>
      )}
      {active && (
        <>
          {active.skipped > 0 && (
            <p role="status">
              Incomplete data · {active.skipped} unavailable. Totals include usable activities only.
            </p>
          )}
          <TrainingWeek report={weekReport(active.activities)} />
        </>
      )}
    </main>
  );
}
