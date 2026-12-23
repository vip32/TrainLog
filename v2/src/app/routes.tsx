import {
  createHashHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Link,
  RouterProvider,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { Connection } from "../application/connection";
import { appearances, themes, type View } from "../application/week";
import { calendarWeek } from "../domain/calendarWeek";
import { ConnectedWeek } from "../features/ConnectedWeek";
import { Header } from "../features/TrainingWeek";

type Props = { session: Connection; onExit: (expired: boolean, failed: boolean) => void };
function validateSearch(input: Record<string, unknown>): View {
  const { sport, period, first, date } = input;
  const result: View = {};
  result.theme = themes.find((v) => v === input.theme);
  result.appearance = appearances.find((v) => v === input.appearance);
  if (sport === "Cycling" || sport === "Running") result.sport = sport;
  if (period === "monthly" || period === "biweekly") result.period = period;
  if (typeof first === "number" && Number.isInteger(first) && first >= 0 && first <= 6)
    result.first = first;
  if (
    typeof date === "string" &&
    date >= "1900-01-01" &&
    date <= calendarWeek().today &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  )
    result.date = date;
  return result;
}
const root = createRootRouteWithContext<Props>()({ component: Shell, validateSearch });
const overview = createRoute({ getParentRoute: () => root, path: "/" });
const activities = createRoute({ getParentRoute: () => root, path: "/activities" });
const settings = createRoute({ getParentRoute: () => root, path: "/settings" });
function Shell() {
  const props = root.useRouteContext();
  // Route matches can inherit unvalidated fields from the incoming search string.
  const view = root.useSearch({ select: validateSearch });
  const path = useRouterState({ select: (s) => s.location.pathname });
  const page =
    path === "/activities" ? "Activities" : path === "/settings" ? "Settings" : "Overview";
  const navigate = useNavigate();
  const update = (patch: View) =>
    void navigate({
      to: page === "Overview" ? "/" : page === "Activities" ? "/activities" : "/settings",
      search: { ...view, ...patch },
    });
  return (
    <>
      <Header label="Read only">
        <nav aria-label="Main">
          <Link to="/" activeOptions={{ exact: true }} search={view}>
            Overview
          </Link>
          <Link to="/activities" search={view}>
            Activities
          </Link>
          <Link to="/settings" search={view}>
            Settings
          </Link>
        </nav>
        <select
          aria-label="Sport"
          value={view.sport ?? "All"}
          onChange={(e) =>
            update({
              sport: e.target.value === "All" ? undefined : (e.target.value as View["sport"]),
            })
          }
        >
          <option value="All">All sports</option>
          <option>Cycling</option>
          <option>Running</option>
        </select>
      </Header>
      <ConnectedWeek {...props} page={page} view={view} update={update} />
    </>
  );
}
const routeTree = root.addChildren([overview, activities, settings]);
function dashboardRouter(context: Props) {
  return createRouter({
    history: createHashHistory(),
    routeTree,
    context,
    defaultNotFoundComponent: () => <Link to="/">Return to Overview</Link>,
  });
}
declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof dashboardRouter>;
  }
}
export function Dashboard(props: Props) {
  // Only install hash history after callback cleanup. Never reuse a previous login’s route context.
  const [router] = useState(() => dashboardRouter(props));
  useEffect(() => () => router.history.destroy(), [router]);
  return <RouterProvider router={router} />;
}
