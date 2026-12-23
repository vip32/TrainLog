import { createRoot } from "react-dom/client";
import { weekReport } from "../src/application/week";
import { Header, TrainingWeek } from "../src/features/TrainingWeek";
import "../src/app/style.css";

// Only synthetic observations are compiled into the Phase 1 preview.
const report = weekReport([
  { id: "sample-1", sport: "Cycling", name: "Endurance ride", day: 1, minutes: 75, load: 52 },
  { id: "sample-2", sport: "Running", name: "Easy run", day: 2, minutes: 35, load: 29 },
  { id: "sample-3", sport: "Cycling", name: "Tempo intervals", day: 4, minutes: 60, load: 64 },
  { id: "sample-4", sport: "Cycling", name: "Long ride", day: 6, minutes: 145, load: 96 },
]);
const root = document.getElementById("root");
if (!root) throw Error("Missing root");
createRoot(root).render(
  <>
    <Header label="V2 preview · Sample data" />
    <main className="wrap">
      <p className="kicker">14 – 20 December 2026</p>
      <h1>Training week</h1>
      <TrainingWeek report={report} />
    </main>
  </>,
);
