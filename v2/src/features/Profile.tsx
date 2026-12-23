import { display } from "../ui/elements";
import { Notice, type PageProps, useRead } from "./reporting";

export function Profile(props: PageProps) {
  const { history } = props.session;
  const denied = history.excluded.includes("athlete and sport settings");
  const profile = useRead(props, denied ? null : "profile", (signal) => history.profile(signal));
  const sports = useRead(props, denied ? null : "sports", (signal, force) =>
    history.sports(signal, force),
  );
  const athlete = profile.value;
  if (denied) {
    return (
      <section>
        <h2>Athlete profile</h2>
        <p>Reconnect and grant settings read access to view your profile and sport thresholds.</p>
      </section>
    );
  }
  return (
    <div className="report-grid">
      <section>
        <div className="between">
          <h2>{athlete?.name || "Athlete profile"}</h2>
          <span className="pill">Read only</span>
        </div>
        <Notice source={profile} name="athlete profile" />
        {athlete && (
          <>
            <div className="plan-row">
              Athlete ID<b>{athlete.id}</b>
            </div>
            {(athlete.city || athlete.country) && (
              <div className="plan-row">
                Location<b>{[athlete.city, athlete.country].filter(Boolean).join(", ")}</b>
              </div>
            )}
            {athlete.timezone && (
              <div className="plan-row">
                Time zone<b>{athlete.timezone}</b>
              </div>
            )}
            {athlete.measurement_preference && (
              <div className="plan-row">
                Units<b>{athlete.measurement_preference}</b>
              </div>
            )}
            {athlete.fahrenheit != null && (
              <div className="plan-row">
                Temperature<b>{athlete.fahrenheit ? "Fahrenheit" : "Celsius"}</b>
              </div>
            )}
          </>
        )}
      </section>
      <section>
        <h2>Sport thresholds</h2>
        <Notice source={sports} name="sport settings" />
        {sports.value?.map((s) => (
          <div className="sport-profile" key={s.types.join(",")}>
            <h3>{s.types.join(" · ")}</h3>
            {s.ftp != null && (
              <div className="plan-row">
                FTP<b>{display(s.ftp, "W")}</b>
              </div>
            )}
            {s.indoor_ftp != null && (
              <div className="plan-row">
                Indoor FTP<b>{display(s.indoor_ftp, "W")}</b>
              </div>
            )}
            {s.lthr != null && (
              <div className="plan-row">
                Threshold heart rate<b>{display(s.lthr, "bpm")}</b>
              </div>
            )}
            {s.max_hr != null && (
              <div className="plan-row">
                Max heart rate<b>{display(s.max_hr, "bpm")}</b>
              </div>
            )}
          </div>
        ))}
        {!sports.value?.length && !sports.loading && !sports.failed && (
          <p>No sport thresholds available.</p>
        )}
      </section>
    </div>
  );
}
