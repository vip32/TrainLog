import { useEffect, useRef } from "react";
import { dateOf } from "../domain/calendar";
import { thresholdExperiment } from "../domain/evidence";
import { display } from "../ui/elements";
import { ActivityDetail } from "./HistoryPanel";
import { Notice, type PageProps, useRead } from "./reporting";
export function AnalysisPage(props: PageProps) {
  const { session, view, update, exit } = props;
  const date = view.analysis?.slice(0, 10) ?? "";
  const id = view.analysis?.slice(11);
  const local = props.activities.find((a) => a.id === id && dateOf(a) === date);
  const rows = useRead(props, local ? null : date, (signal, force) =>
    session.history.records({ oldest: date, newest: date }, signal, force),
  );
  const activity = local ?? rows.value?.find((a) => a.id === id);
  const compare =
    activity?.sport === "Cycling" &&
    activity.ftp &&
    !activity.ignorePower &&
    activity.watts != null;
  const sports = useRead(props, compare ? "threshold" : null, (signal, force) =>
    session.history.sports(signal, force),
  );
  const type = activity?.activityType;
  const profile = type ? sports.value?.find((s) => s.types.includes(type)) : undefined;
  const ftp = activity?.indoor ? (profile?.indoor_ftp ?? profile?.ftp) : profile?.ftp;
  const experiment = activity && ftp ? thresholdExperiment(activity, ftp) : null;
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    back.current?.focus();
    back.current?.scrollIntoView({ block: "start" });
  }, []);
  const close = () => update({ analysis: undefined });
  return (
    <>
      <button className="text-button" type="button" ref={back} onClick={close}>
        ← Back to {props.view.section ? "report" : "dashboard"}
      </button>
      <Notice source={rows} name="activity" />
      {activity ? (
        <>
          <ActivityDetail
            key={JSON.stringify([activity, props.refresh])}
            session={session}
            history={session.history}
            exit={exit}
            id={activity.id}
            date={date}
            name={activity.name}
            activity={activity}
            mi={view.units === "mi"}
            feet={view.height ? view.height === "ft" : view.units === "mi"}
            fahrenheit={view.fahrenheit}
            close={close}
          />
          <section>
            <h2>Recording context</h2>
            <p>
              {activity.source ?? "Source unknown"} · {activity.indoor ? "Indoor" : "Outdoor"} ·{" "}
              {activity.equipment ? "Equipment " + activity.equipment : "Equipment unknown"} ·{" "}
              {activity.route ? "Route " + activity.route : "Route unknown"}
            </p>
            {compare && (
              <details>
                <summary>Compare with current FTP</summary>
                <Notice source={sports} name="current thresholds" />
                {experiment ? (
                  <p>
                    Average power was {display(experiment.recorded, "%", 1)} of the recorded FTP (
                    {activity.ftp} W). At the current FTP ({ftp} W) it would be{" "}
                    {display(experiment.current, "%", 1)}. Recorded zones stay unchanged.
                  </p>
                ) : (
                  <p>No comparable threshold is available.</p>
                )}
              </details>
            )}
          </section>
        </>
      ) : (
        !rows.loading && !rows.failed && <p>No activity found for this date and account.</p>
      )}
    </>
  );
}
