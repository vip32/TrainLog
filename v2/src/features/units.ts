import { heightUnits, metresPerUnit } from "../domain/evidence";
import { display } from "../ui/elements";
export const distance = (metres: number | null | undefined, mi = false) =>
  metres == null || metres < 0 ? "—" : display(metres / metresPerUnit(mi), mi ? "mi" : "km", 1);
export const elevation = (metres: number | null | undefined, mi = false) =>
  metres == null || metres < 0 ? "—" : display(heightUnits(metres, mi), mi ? "ft" : "m");
