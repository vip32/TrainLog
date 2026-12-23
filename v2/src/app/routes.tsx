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
import { useEffect, useRef, useState } from "react";
import type { Connection } from "../application/connection";
import {
  appearances,
  dayRanges,
  layoutOf,
  metrics,
  references,
  sections,
  themes,
  type View,
} from "../application/week";
import { calendarWeek } from "../domain/calendarWeek";
import { ConnectedWeek } from "../features/ConnectedWeek";
import { Icon } from "../ui/elements";

type Props = { session: Connection; onExit: (expired: boolean, failed: boolean) => void };
function validateSearch(input: Record<string, unknown>): View {
  const { sport, period, first, date } = input;
  const result: View = {};
  if (typeof input.layout === "string" && input.layout.length < 150)
    result.layout = layoutOf(input.layout).join(".");
  if (typeof input.analysis === "string" && /^\d{4}-\d\d-\d\d~[\w-]{1,80}$/.test(input.analysis)) {
    const d = input.analysis.slice(0, 10);
    if (
      d >= "1900-01-01" &&
      d <= calendarWeek().today &&
      Number.isFinite(Date.parse(d)) &&
      new Date(d).toISOString().slice(0, 10) === d
    )
      result.analysis = input.analysis;
  }
  if (input.zoneMode === "Grouped") result.zoneMode = "Grouped";
  if (input.assessment === true) result.assessment = true;
  if (
    typeof input.easyTarget === "number" &&
    Number.isInteger(input.easyTarget) &&
    input.easyTarget >= 0 &&
    input.easyTarget <= 100
  )
    result.easyTarget = input.easyTarget;
  result.overviewMetric = metrics.find((m) => m === input.overviewMetric);
  if (input.units === "mi") result.units = "mi";
  if (typeof input.span === "number" && dayRanges.includes(input.span)) result.span = input.span;
  const through = input.through;
  if (
    typeof through === "string" &&
    through >= "1901-01-01" &&
    through <= calendarWeek().today &&
    Number.isFinite(Date.parse(through)) &&
    new Date(through).toISOString().slice(0, 10) === through
  )
    result.through = through;
  result.theme = themes.find((v) => v === input.theme);
  result.appearance = appearances.find((v) => v === input.appearance);
  if (sport === "Cycling" || sport === "Running") result.sport = sport;
  if (period === "weekly" || period === "monthly" || period === "fortnight") result.period = period;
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
  if (input.enabled === "Running" || input.enabled === "Cycling") {
    result.enabled = input.enabled;
    if (result.sport && result.sport !== input.enabled) result.sport = input.enabled;
  }
  if (input.height === "ft" || input.height === "m") result.height = input.height;
  if (input.fahrenheit === true) result.fahrenheit = true;
  if (typeof input.refresh === "number" && [0, 1, 5, 10].includes(input.refresh))
    result.refresh = input.refresh;
  if (typeof input.lookback === "number" && dayRanges.includes(input.lookback))
    result.lookback = input.lookback;
  for (const field of ["season", "peer"] as const) {
    const key = input[field];
    if (typeof key === "number" && Number.isInteger(key) && key >= 1900 && key <= 2100)
      result[field] = String(key);
    if (typeof key === "string" && /^(s[\w-]{1,60}|\d{4})$/.test(key)) result[field] = key;
  }
  if (input.trend === "weekly" || input.trend === "fortnight" || input.trend === "monthly")
    result.trend = input.trend;
  result.metric = metrics.find((m) => m === input.metric);
  result.compare = metrics.find((m) => m === input.compare);
  result.section = sections.find((v) => v === input.section);
  result.reference = references.find((v) => v === input.reference);
  const plan = input.planDate;
  if (
    typeof plan === "string" &&
    plan >= "1900-01-01" &&
    plan <= "2099-12-31" &&
    Number.isFinite(Date.parse(plan)) &&
    new Date(plan).toISOString().slice(0, 10) === plan
  )
    result.planDate = plan;
  return result;
}
const root = createRootRouteWithContext<Props>()({ component: Shell, validateSearch });
const overview = createRoute({ getParentRoute: () => root, path: "/" });
const activities = createRoute({ getParentRoute: () => root, path: "/activities" });
const fitness = createRoute({ getParentRoute: () => root, path: "/fitness" });
const settings = createRoute({ getParentRoute: () => root, path: "/settings" });
const season = createRoute({ getParentRoute: () => root, path: "/season" });
const insights = createRoute({ getParentRoute: () => root, path: "/insights" });
const profile = createRoute({ getParentRoute: () => root, path: "/profile" });
const planning = createRoute({ getParentRoute: () => root, path: "/planning" });
const pages = {
  "/": "Overview",
  "/season": "Season",
  "/activities": "Activities",
  "/fitness": "Fitness",
  "/insights": "Insights",
  "/profile": "Profile",
  "/planning": "Planning",
  "/settings": "Settings",
} as const;
function Shell() {
  const props = root.useRouteContext();
  // Route matches can inherit unvalidated fields from the incoming search string.
  const view = root.useSearch({ select: validateSearch });
  const path = useRouterState({ select: (s) => s.location.pathname });
  const to = Object.hasOwn(pages, path) ? (path as keyof typeof pages) : "/";
  const page = pages[to];
  const [open, setOpen] = useState(false);
  const account = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !account.current?.contains(event.target)) setOpen(false);
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);
  const link = (route: keyof typeof pages) => (
    <Link
      key={route}
      to={route}
      onClick={() => setOpen(false)}
      activeOptions={{ exact: true }}
      search={{ ...view, analysis: undefined }}
    >
      {route === "/profile" && <Icon name="person" />}
      {route === "/planning" && <Icon name="calendar" />}
      {route === "/settings" && <Icon name="settings" />}
      {pages[route]}
    </Link>
  );
  const navigate = useNavigate();
  const update = (patch: View) => void navigate({ to, search: { ...view, ...patch } });
  return (
    <ConnectedWeek
      {...props}
      page={page}
      view={view}
      update={update}
      insights={(section) =>
        void navigate({ to: "/insights", search: { ...view, section, analysis: undefined } })
      }
      navigation={
        <nav aria-label="Main">
          {link("/")}
          {link("/season")}
          {link("/activities")}
          {link("/fitness")}
          {link("/insights")}
        </nav>
      }
      accountMenu={
        <div className="account-menu" ref={account}>
          <button
            ref={toggle}
            type="button"
            className="plain"
            aria-label="Account"
            title="Account"
            aria-expanded={open}
            aria-controls="account-links"
            onClick={() => setOpen(!open)}
          >
            <Icon name="person" />
          </button>
          <div id="account-links" hidden={!open}>
            {link("/profile")}
            {link("/planning")}
            {link("/settings")}
          </div>
        </div>
      }
    />
  );
}
const routeTree = root.addChildren([
  overview,
  season,
  activities,
  fitness,
  insights,
  profile,
  planning,
  settings,
]);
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
