import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Connection } from "../application/connection";
import { Header } from "../features/TrainingWeek";
import { connection } from "../infrastructure/connection";
import { allowsLocalKey, LocalKey } from "../infrastructure/localKey";
import { PublicClient } from "../infrastructure/oauth";
import { Dashboard } from "./routes";
import "./style.css";
import "./dashboard.css";
import "./reports.css";

declare const __SCENERY__: string;
for (const name of ["day", "night", "run-day", "run-night"]) {
  document.documentElement.style.setProperty(
    `--${name}`,
    `url("data:image/svg+xml;base64,${__SCENERY__}#${name}")`,
  );
}

declare const __OAUTH_ENABLED__: boolean;
const redirect = location.origin + location.pathname;
const registered = [
  "http://localhost:5173/",
  "http://127.0.0.1:8764/",
  "https://vip32.github.io/TrainLog/",
].includes(redirect);
const oauth =
  __OAUTH_ENABLED__ && registered && window.top === window.self
    ? new PublicClient("https://intervals.icu", "2747", redirect)
    : null;
const key = allowsLocalKey() ? new LocalKey() : null;
const keySession = key && connection(key);
const oauthSession = oauth && connection(oauth);

function TrainLog({ initial, error }: { initial: Connection | null; error: string }) {
  const [session, setSession] = useState(initial);
  const [message, setMessage] = useState(error);
  const [starting, setStarting] = useState(false);
  const [cacheHistory, setCacheHistory] = useState(false);
  const [writeCalendar, allowWrites] = useState(false);
  const [remember, setRemember] = useState(false);
  const exit = useCallback(
    (expired: boolean, clearFailed: boolean) => {
      setSession(null);
      setCacheHistory(false);
      setRemember(false);
      allowWrites(false);
      setMessage(
        clearFailed
          ? "Clear this site’s browser data to finish disconnecting."
          : expired
            ? session === keySession
              ? "Access denied. Check your API key and try again."
              : "Your access has expired. Sign in again."
            : "",
      );
    },
    [session],
  );
  useEffect(() => {
    if (oauth && session && session === oauthSession)
      return oauth.watch(() => {
        session.release();
        exit(true, false);
      });
    if (key && session && session === keySession)
      return key.watch(() => {
        session.release();
        exit(false, false);
      });
  }, [exit, session]);

  return (
    <>
      {!session && <Header label="Connect" />}
      {session ? (
        <Dashboard session={session} onExit={exit} />
      ) : (
        <main className="wrap">
          <section className="connect">
            <p className="kicker">Weekly overview</p>
            <h1>Connect your training</h1>
            {oauth && (
              <>
                <p>
                  Sign in to view your week and sync your activity history. Choose which read
                  permissions to grant. Wellness, calendar and settings are optional.
                </p>
                <label className="remember">
                  <input
                    type="checkbox"
                    checked={remember}
                    disabled={starting}
                    onChange={(event) => setRemember(event.target.checked)}
                  />{" "}
                  Remember me on this device
                </label>
                <label className="remember">
                  <input
                    type="checkbox"
                    checked={remember || cacheHistory}
                    disabled={starting || remember}
                    onChange={(event) => setCacheHistory(event.target.checked)}
                  />{" "}
                  Cache training data on this device
                </label>
                <label className="remember">
                  <input
                    type="checkbox"
                    checked={writeCalendar}
                    disabled={starting}
                    onChange={(e) => allowWrites(e.target.checked)}
                  />{" "}
                  Allow calendar saves
                </label>
                <p className="hint">
                  Optional. Save settings, goals and plans after review. Calendar entries can be
                  visible to coaches and people you share with.
                </p>
                <p className="hint">
                  {remember
                    ? "Keep your sign-in, training data and sync progress across browser restarts. Only use this on a trusted device. Other apps on this site can use your sign-in and read the cache. Disconnect to remove both."
                    : cacheHistory
                      ? "Other apps on this site can read cached activities, streams and permitted data. Use a trusted device. Sign in again with this option to resume, or disconnect to clear the cache."
                      : "Reloading ends this session and clears its data. Your sign-in token stays in memory."}
                </p>
                <button
                  type="button"
                  className="primary"
                  disabled={starting}
                  onClick={async () => {
                    setStarting(true);
                    setMessage("");
                    try {
                      await oauth.start(cacheHistory, remember, writeCalendar);
                    } catch {
                      setStarting(false);
                      setMessage("Sign-in could not start. Allow session storage and try again.");
                    }
                  }}
                >
                  Connect with Intervals.icu
                </button>
                <a
                  href="https://github.com/vip32/TrainLog/blob/main/PRIVACY.md"
                  rel="noreferrer"
                  target="_blank"
                >
                  Privacy policy
                </a>
              </>
            )}
            {key && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (starting) return;
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  form.reset();
                  try {
                    key.begin(String(data.get("credential") ?? ""), data.has("remember"));
                    setMessage("");
                    setSession(keySession);
                  } catch {
                    setMessage("Enter a valid API key.");
                  }
                }}
              >
                <p>
                  {oauth
                    ? "Or use your own API key on this computer."
                    : "Use your own Intervals.icu key to view your weekly activities."}
                </p>
                <label htmlFor="credential">API key</label>
                <input
                  id="credential"
                  name="credential"
                  type="password"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  disabled={starting}
                />
                <label className="remember">
                  <input name="remember" type="checkbox" disabled={starting} /> Remember this device
                </label>
                <p className="hint">
                  Save the verified key and activities unencrypted in this browser. History sync
                  also saves selected sensor, wellness, calendar and settings data. Leave unchecked
                  to keep them in this tab only.
                </p>
                <button type="submit" className="primary" disabled={starting}>
                  Connect
                </button>
                <a href="https://intervals.icu/settings" target="_blank" rel="noreferrer">
                  Find your key in Developer Settings ↗
                </a>
              </form>
            )}
            {!key &&
              (window.top !== window.self ? (
                <p>Open TrainLog in its own tab to sign in.</p>
              ) : (
                <>
                  {!oauth && (
                    <p>
                      {__OAUTH_ENABLED__
                        ? "Open the registered application address to sign in."
                        : "Online sign-in will be available after OAuth approval."}
                    </p>
                  )}
                  <p>
                    Prefer a personal API key? Download TrainLog and open the HTML file on your
                    computer.
                  </p>
                  <a href="./TrainLog.html" download="TrainLog.html">
                    Download TrainLog for local use
                  </a>
                </>
              ))}
            {message && <p role="alert">{message}</p>}
          </section>
        </main>
      )}
    </>
  );
}

async function start() {
  const root = document.getElementById("root");
  if (!root) throw Error("Missing root");
  const query = new URLSearchParams(location.search);
  let initial: Connection | null = null;
  let error = "";
  // A callback always belongs to OAuth. Never restore an unrelated key after a failed exchange.
  if (query.has("code") || query.has("error") || query.has("state")) {
    if (oauth) {
      try {
        await oauth.finish();
        initial = oauthSession;
      } catch {
        error = "Sign-in failed or permission was declined. Please try again.";
      }
    } else {
      history.replaceState(null, "", location.pathname);
      error = "Sign-in is unavailable at this address.";
    }
  } else {
    try {
      if (await oauth?.restore()) initial = oauthSession;
      else if (key?.restore()) initial = keySession;
    } catch {
      error = "Could not restore your saved sign-in. Please reconnect.";
    }
  }
  createRoot(root).render(<TrainLog initial={initial} error={error} />);
}
start();
