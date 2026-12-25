/** A ship as ground to fight on: her design's floor plan, where it has one. */
import { readPlan } from "@shipdesign/floorplan/plan";
import { fieldFromPlan, type Field } from "./field";
export { readPlan };

/** The ground of a design saved by the designer (its text), or null for one with no floor plan. */
export function shipField(name: string, plan: unknown, where?: { gravity?: number; air?: boolean }): Field | null {
  const p = readPlan(plan);
  return p && p.decks.some((d) => Object.keys(d.cells).length) ? fieldFromPlan(name, p, where) : null;
}
