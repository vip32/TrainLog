import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  type Change,
  type Fields,
  preferences,
  preferenceView,
  revision,
  type Shared,
  type Status,
  settings,
} from "../application/shared";
import { Modal } from "../ui/elements";
import { type PageProps, useRead } from "./reporting";
export function useShared(props: PageProps, reload: () => void) {
  const { session, view, update } = props;
  const blocked = session.history.excluded.includes("events");
  const result = useRead(props, blocked ? null : "shared", async (signal) => ({
    value: await session.calendar.shared(signal),
  }));
  const previous = useRef<Shared | null>(null);
  const missing = previous.current?.ids.some(
    (id) => result.value && !result.value.ids.includes(id),
  );
  const apply = useEffectEvent((next: Shared) => {
    // Do not change the period and unmount a proposal while the athlete reviews it.
    if (document.querySelector("dialog[open]")) return;
    const applied: Fields = {};
    const current = preferences(view);
    for (const [k, v] of Object.entries(next.settings.values)) {
      const old = previous.current?.settings.values[k];
      if (
        !next.settings.conflicts[k] &&
        current[k] !== v &&
        (old === undefined ? view[k as keyof typeof view] === undefined : current[k] === old)
      )
        applied[k] = v;
    }
    previous.current = next;
    if (Object.keys(applied).length) update(preferenceView(applied));
  });
  useEffect(() => {
    if (result.value && !result.failed && !missing) apply(result.value);
  }, [result.value, result.failed, missing]);
  const problem = blocked
    ? "Calendar access is off. Reconnect to load shared settings and goals."
    : missing
      ? "A previously saved note is missing. Check the calendar before saving again."
      : result.failed
        ? "Shared notes could not be verified. Check calendar access, missing revisions or protected notes."
        : !result.value
          ? "Checking shared settings and goals…"
          : "";
  return {
    reload,
    problem,
    data: result.value,
    ready: !problem && !result.pending,
    writable: session.calendar.writable,
    calendar: session.calendar,
  };
}
export type Sharing = ReturnType<typeof useShared>;
export type Proposal = { label: string; detail: string; change: Change };
export function Review({
  rows,
  sharing,
  close,
  invalid,
}: {
  invalid?: boolean;
  rows: Proposal[];
  sharing: Sharing;
  close: (saved: boolean) => void;
}) {
  const [selected, select] = useState(rows.map(() => true));
  const [busy, working] = useState(false);
  const [outcomes, finish] = useState<Status[]>();
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  const picked = rows.filter((_, i) => selected[i]);
  const deleting = picked.some((r) => r.change.kind === "amend" && !r.change.next);
  const save = async () => {
    if (invalid || !picked.length || busy || outcomes || abort.current || !sharing.writable) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    working(true);
    try {
      const status = await sharing.calendar.approve(
        picked.map((row) => row.change),
        ctrl.signal,
      );
      let i = 0;
      finish(rows.map((_, j) => (selected[j] ? (status[i++] ?? "Unconfirmed") : "Skipped")));
    } catch {
      finish(rows.map((_, j) => (selected[j] ? "Unconfirmed" : "Skipped")));
    } finally {
      working(false);
    }
  };
  const dismiss = () => {
    if (busy) return;
    close(!!outcomes);
    if (outcomes) sharing.reload();
  };
  return (
    <Modal title="Review calendar changes" close={dismiss} wide>
      <p>
        Only selected changes will be applied. Entries can be seen by people with calendar access
        and may appear in exports.
      </p>
      {rows.some((r) => r.change.kind === "amend") && (
        <p>
          {deleting && "Deletion is permanent. "}
          We check for changes before and after saving. Avoid editing this entry simultaneously on
          another device.
        </p>
      )}
      {rows.some((r) => r.change.kind === "revision") && (
        <p>
          Each save adds a visible revision note on 3 January 2000. Earlier values remain in the
          calendar. Keep these notes together so other devices can read them.
        </p>
      )}
      {rows.map((r, i) => (
        <div className="plan-row" key={r.label}>
          <label className="review-choice">
            <input
              type="checkbox"
              checked={!!selected[i]}
              disabled={busy || !!outcomes}
              onChange={() => select((current) => current.map((v, j) => (j === i ? !v : v)))}
            />
            <span>
              <strong>{r.label}</strong>
              <small>{r.detail}</small>
            </span>
          </label>
          {outcomes && <span className="pill">{outcomes[i]}</span>}
        </div>
      ))}
      {invalid && !outcomes && !busy && (
        <p role="alert">The evidence changed. Cancel and review the current suggestion.</p>
      )}
      {outcomes ? (
        <p role="status">
          {outcomes.includes("Unconfirmed")
            ? "The result is uncertain. Check your calendar before making another change. Nothing was retried."
            : outcomes.includes("Review changes")
              ? "Calendar changes overlap this proposal. Check the latest entries before making another change."
              : outcomes.includes("Not saved")
                ? "The live calendar check failed. Remaining changes were skipped."
                : deleting
                  ? "Deleted and verified in your calendar."
                  : "Saved and verified in your calendar."}
        </p>
      ) : (
        <p>
          {picked.length} selected · Each entry is checked before and after saving. A partial save
          stops the batch.
        </p>
      )}
      <div className="report-actions">
        <button type="button" disabled={busy} onClick={dismiss}>
          {outcomes ? "Done" : "Cancel"}
        </button>
        {!outcomes && (
          <button
            type="button"
            className={deleting ? "primary delete-action" : "primary"}
            onClick={save}
            disabled={invalid || !picked.length || busy || !sharing.writable}
          >
            {busy ? "Checking and saving…" : deleting ? "Approve and delete" : "Approve and save"}
          </button>
        )}
      </div>
    </Modal>
  );
}
export function SharedSettings({ props, sharing }: { props: PageProps; sharing: Sharing }) {
  const [proposal, preview] = useState<Proposal[]>([]);
  const [accessError, failed] = useState(false);
  const doc = sharing.data?.settings;
  const current = preferences(props.view);
  const changes = Object.entries(settings).filter(
    ([k]) => doc?.conflicts[k] || current[k] !== doc?.values[k],
  );
  const [omitted, omit] = useState<string[]>([]);
  const fields = changes.filter(([k]) => !omitted.includes(k));
  function review() {
    if (!doc || !fields.length) return;
    const values = Object.fromEntries(fields.map(([k]) => [k, current[k] ?? ""]));
    preview([
      {
        label: "Shared settings",
        detail: fields
          .map(
            ([k, label]) =>
              label +
              " · " +
              (doc.conflicts[k]?.join(" / ") ?? doc.values[k] ?? "Unset") +
              " → " +
              current[k],
          )
          .join("\n"),
        change: {
          kind: "revision",
          revision: revision("settings", doc, values, crypto.randomUUID()),
        },
      },
    ]);
  }
  return (
    <section>
      <div className="between report-top">
        <h2>Shared settings</h2>
        <span className="pill">{sharing.writable ? "Calendar" : "Read only"}</span>
      </div>
      <p>
        Save defaults for your other devices. Your open page, date, sign-in and cache stay separate.
      </p>
      {!sharing.writable && sharing.calendar.requestAccess && (
        <>
          <p>
            Reconnect to approve calendar changes. Keep your current cache and sign-in preferences.
            This may change access on your other devices.
          </p>
          <button
            type="button"
            onClick={() => sharing.calendar.requestAccess?.().catch(() => failed(true))}
          >
            Allow calendar saves
          </button>
          {accessError && (
            <p role="alert">Could not start sign-in. Check browser storage and try again.</p>
          )}
        </>
      )}
      {sharing.problem ? (
        <p role="status">{sharing.problem}</p>
      ) : (
        doc && (
          <>
            {Object.keys(doc.conflicts).length > 0 && (
              <p role="alert">
                Two devices changed the same setting. Choose the value to keep in the controls above
                and review it below.
              </p>
            )}
            {changes.length ? (
              sharing.writable ? (
                <details open={Object.keys(doc.conflicts).length > 0}>
                  <summary>{changes.length} settings available to save</summary>
                  {changes.map(([k, label]) => (
                    <label key={k} className="review-choice">
                      <input
                        type="checkbox"
                        checked={!omitted.includes(k)}
                        onChange={() =>
                          omit((items) =>
                            items.includes(k) ? items.filter((v) => v !== k) : [...items, k],
                          )
                        }
                      />
                      <span>
                        {label} · {doc.conflicts[k]?.join(" / ") ?? doc.values[k] ?? "Unset"} →{" "}
                        {current[k]}
                      </span>
                    </label>
                  ))}
                </details>
              ) : null
            ) : (
              <p>These settings match the latest calendar notes.</p>
            )}
            <div className="report-actions">
              {Object.keys(doc.values).length > 0 && (
                <button
                  type="button"
                  disabled={!!Object.keys(doc.conflicts).length}
                  onClick={() => props.update(preferenceView(doc.values))}
                >
                  Use saved settings
                </button>
              )}
              {sharing.writable ? (
                <button type="button" disabled={!fields.length || !sharing.ready} onClick={review}>
                  Review settings
                </button>
              ) : null}
            </div>
          </>
        )
      )}
      {proposal.length > 0 && (
        <Review rows={proposal} sharing={sharing} close={() => preview([])} />
      )}
    </section>
  );
}
