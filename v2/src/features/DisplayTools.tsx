import { useState } from "react";
import { defaultLayout, layoutOf, widgets } from "../application/week";
import { methods } from "../domain/evidence";
import { Icon } from "../ui/elements";
import type { PageProps } from "./reporting";
export function download(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function ExportCsv({
  name,
  build,
  disabled = false,
}: {
  name: string;
  build: () => string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="export-button"
      disabled={disabled}
      onClick={() => download("TrainLog-" + name + ".csv", build(), "text/csv;charset=utf-8")}
    >
      <Icon name="download" size={16} /> Export CSV
    </button>
  );
}
export function DisplayTools({
  props,
  failed,
  persistent,
}: {
  props: PageProps;
  failed?: string;
  persistent?: boolean;
}) {
  const { view, update, session, activities, partial, checked } = props;
  const [preview, setPreview] = useState(false);
  const layout = layoutOf(view.layout);
  function move(i: number, by: number) {
    const next = layout.slice();
    const item = next.splice(i, 1)[0];
    if (item) next.splice(i + by, 0, item);
    update({ layout: next.join(".") });
  }
  const disabled = session.history.excluded;
  const data = JSON.stringify(
    {
      methods,
      checked: checked ? new Date(checked).toISOString() : null,
      storage: persistent ? "device" : "tab",
      period: view.period ?? "weekly",
      visibleRecords: activities.length,
      partial,
      problem: failed ?? null,
      unavailable: disabled,
    },
    null,
    2,
  );
  return (
    <div className="report-grid">
      <section>
        <div className="between">
          <h2>Overview cards</h2>
          <button
            className="text-button"
            type="button"
            onClick={() => update({ layout: undefined })}
          >
            Reset order
          </button>
        </div>
        <p>Show and reorder cards for this dashboard link.</p>
        {[...layout, ...defaultLayout.filter((x) => !layout.includes(x))].map((key, i) => {
          const shown = layout.includes(key);
          return (
            <div className="widget-row" key={key}>
              <label>
                <input
                  type="checkbox"
                  checked={shown}
                  disabled={shown && layout.length === 1}
                  onChange={() =>
                    update({
                      layout: (shown ? layout.filter((x) => x !== key) : [...layout, key]).join(
                        ".",
                      ),
                    })
                  }
                />
                {widgets[key]}
              </label>
              {shown && (
                <div>
                  <button
                    type="button"
                    className="plain"
                    aria-label={"Move " + widgets[key] + " up"}
                    disabled={!i}
                    onClick={() => move(i, -1)}
                  >
                    <Icon name="ascending" />
                  </button>
                  <button
                    type="button"
                    className="plain"
                    aria-label={"Move " + widgets[key] + " down"}
                    disabled={i === layout.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <Icon name="descending" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </section>
      <section>
        <h2>Access and diagnostics</h2>
        <p>
          {session.calendar.writable ? "Calendar saves enabled" : "Read only"} ·{" "}
          {persistent ? "Device cache enabled" : "Temporary data in this tab"}
        </p>
        <p>
          {disabled.length
            ? "Access not granted for " + disabled.join(", ") + "."
            : "Activity, wellness, calendar and settings access granted."}
        </p>
        <p>
          Reconnect to change access or device consent. Disconnect clears this browser’s training
          cache.
        </p>
        <button
          type="button"
          className="text-button"
          aria-expanded={preview}
          onClick={() => setPreview(!preview)}
        >
          Inspect diagnostics
        </button>
        {preview && (
          <>
            <pre className="diagnostic">{data}</pre>
            <button
              type="button"
              className="export-button"
              onClick={() => download("TrainLog-diagnostics.json", data, "application/json")}
            >
              Download diagnostics
            </button>
          </>
        )}
      </section>
    </div>
  );
}
