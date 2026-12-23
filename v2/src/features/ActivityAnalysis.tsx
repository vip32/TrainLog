import { useMemo } from "react";
import type { Detail } from "../application/connection";
import { steadyHour, timeline } from "../domain/sensors";
import { trainingReport, type zoneReport } from "../domain/training";
import type { Activity } from "../domain/week";
import { display, distance, duration, elevation, Info } from "../ui/elements";
import { scale, Trace } from "../ui/Trace";
import { ProfileChart } from "./ProfileChart";

export function ZoneStrip({
  report,
  expanded,
}: {
  report: ReturnType<typeof zoneReport>;
  expanded?: boolean;
}) {
  if (!report.measured) return null;
  return (
    <details className="zones" open={expanded}>
      <summary>Time in zones</summary>
      {report.bins
        .map((seconds, i) => ({ seconds, label: `Z${i + 1}` }))
        .filter((b) => b.seconds > 0)
        .map((b) => (
          <div key={b.label} data-zone={b.label}>
            <b>{b.label}</b>
            <span>
              <i style={{ width: `${(b.seconds / report.measured) * 100}%` }} />
            </span>
            <span>
              {duration(b.seconds / 60)} · {display((b.seconds / report.measured) * 100, "%", 1)}
            </span>
          </div>
        ))}
    </details>
  );
}
export function ActivityAnalysis({
  activity: a,
  detail: d,
  mi,
  feet = mi,
  fahrenheit,
}: {
  activity: Activity;
  detail?: Detail;
  mi: boolean;
  feet?: boolean;
  fahrenheit?: boolean;
}) {
  const hidePower = a.ignorePower || d?.powerIgnored,
    hideHeart = a.ignoreHeart || d?.heartIgnored;
  const { drift, plot } = useMemo(() => {
    const samples = {
      ...d?.samples,
      power: hidePower ? undefined : d?.samples.power,
      heart: hideHeart ? undefined : d?.samples.heart,
    };
    return { drift: a.sport === "Cycling" ? steadyHour(samples) : null, plot: timeline(samples) };
  }, [a.sport, d, hidePower, hideHeart]);
  const zones = trainingReport(
    [
      {
        ...a,
        day: 0,
        zones: hidePower ? null : (d?.zones ?? a.zones),
        hrZones: hideHeart ? null : (d?.hrZones ?? a.hrZones),
      },
    ],
    "All",
    1,
  );
  const items = [
    ["Distance", distance(d?.distance ?? a.distanceMetres, mi)],
    ["Moving time", duration(a.minutes)],
    ["Elevation", elevation(d?.elevation ?? a.elevation, feet)],
    ["Load", display(a.load)],
    ["Avg power", hidePower ? "Ignored" : display(d?.watts ?? a.watts, "W")],
    ["Avg heart rate", hideHeart ? "Ignored" : display(d?.heartRate ?? a.heartRate, "bpm")],
    ["Weighted power", hidePower ? "Ignored" : display(d?.normalized, "W")],
    ...(a.temperature == null
      ? []
      : [
          [
            "Temperature",
            display(
              fahrenheit ? a.temperature * 1.8 + 32 : a.temperature,
              fahrenheit ? "°F" : "°C",
              1,
            ),
          ],
        ]),
    ["Cadence", display(d?.cadence, a.sport === "Running" ? "spm" : "rpm")],
  ];
  return (
    <>
      <div className="detail-grid">
        {items.map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
      {!(
        (hidePower && a.profile?.source === "Power") ||
        (hideHeart && a.profile?.source === "Heart rate")
      ) && <ProfileChart profile={a.profile} expanded />}
      {plot && (
        <>
          <h3>
            Sensor timeline{" "}
            <Info title="Sensor timeline">
              Each trace uses its own scale and shows averages within equal elapsed-time bins. Gaps
              mean no usable samples. A recorded zero in power is retained.
            </Info>
          </h3>
          {(
            [
              ["Power", plot.watts, "var(--blue)", "W"],
              ["Heart rate", plot.pulse, "var(--red)", "bpm"],
            ] as const
          ).map(([label, series, color, unit]) => {
            if (!series) return null;
            const values = series.filter((v): v is number => v != null);
            return (
              <div key={label}>
                <div className="between">
                  <b style={{ color }}>{label}</b>
                  <small>
                    {display(Math.min(...values))} – {display(Math.max(...values), unit)}
                  </small>
                </div>
                <div className="sensor">
                  <Trace values={series} range={scale([series])} color={color} />
                </div>
              </div>
            );
          })}
          <div className="between">
            <small>Start</small>
            <small>{duration(plot.seconds / 60)} elapsed</small>
          </div>
        </>
      )}
      {!plot && d && <p>No aligned sensor timeline available.</p>}
      {a.sport === "Cycling" && d && (
        <>
          <h3>
            Heart rate drift{" "}
            <Info title="Heart rate drift">
              The middle hour must have at least 270 seconds of paired readings per five-minute
              block. Each block’s mean power must be within 10% of the hour’s average. Sample gaps
              over five seconds are excluded.
            </Info>
          </h3>
          <p>
            {drift
              ? `${display(drift.early)} → ${display(drift.late, "bpm")} · ${display(drift.drift, "%", 1)} at ${display(drift.watts, "W")}`
              : "No qualifying steady hour with paired power and heart rate."}
          </p>
        </>
      )}
      {zones.power.measured > 0 && (
        <>
          <h3>Power {d?.ftp ? `· FTP ${d.ftp} W` : ""}</h3>
          <ZoneStrip report={zones.power} />
        </>
      )}
      {zones.heartRate.measured > 0 && (
        <>
          <h3>Heart rate</h3>
          <ZoneStrip report={zones.heartRate} />
        </>
      )}
      {!!d?.segments.length && (
        <>
          <h3>Intervals</h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Step</th>
                  <th>Duration</th>
                  <th>Power</th>
                  <th>Heart rate</th>
                </tr>
              </thead>
              <tbody>
                {d.segments
                  .map((seg, i) => ({ ...seg, step: i + 1 }))
                  .map((s) => (
                    <tr key={s.step}>
                      <td>
                        {s.step} · {s.label}
                      </td>
                      <td>
                        {s.seconds == null
                          ? "—"
                          : `${Math.floor(s.seconds / 60)}:${String(Math.floor(s.seconds % 60)).padStart(2, "0")}`}
                      </td>
                      <td>{hidePower ? "—" : display(s.watts, "W")}</td>
                      <td>{hideHeart ? "—" : display(s.pulse, "bpm")}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {d && <small>Checked {new Date(d.checkedAt).toLocaleString()}</small>}
    </>
  );
}
