import type { Connection } from "../application/connection";
import { AccessDenied, type ActivityAuth, fetchWeek } from "./activities";

export function connection(
  auth: ActivityAuth,
  verified: () => string | undefined = () => undefined,
): Connection {
  return {
    load: (week, signal) => fetchWeek(auth, week, signal),
    verified,
    disconnect: () => auth.logout(),
    denied: (error) => error instanceof AccessDenied,
  };
}
