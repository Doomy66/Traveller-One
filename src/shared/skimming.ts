/**
 * Skimming a gas giant for fuel (CRB p157, which leaves the detail to the Traveller Companion; Companion 2024
 * pp163-164, "Gas Giant Operations").
 *
 * The giant's atmosphere is in layers: 1 Wisp (too thin to skim; a ship in orbit is in it), 2 Extreme Shallows (fuel
 * at a tenth of the Deep's rate, no Pilot DM), 3 Shallows (half the rate, Pilot DM-1), 4 Deep (the normal rate, DM-2);
 * deeper still no ordinary ship goes. Each pass of the scoops takes 1% of the hull's tons of fuel and 2D minutes in the
 * Deep, twice that in the Shallows, ten times in the Extreme Shallows.
 *
 * Crossing from one layer to the next, down or up, is an Average (8+) Pilot check with the larger of the two layers'
 * DMs. Failed, the ship is bounced back into the layer it was in, and a Difficult (10+) Pilot check at that layer's DM
 * avoids damage; failing that too, the hull takes as many dice of damage as the number of the layer it was entering
 * (so 4D trying for the Deep).
 *
 * The Companion's crossings stand in for the CRB's single Difficult (10+) skimming check, whose failure the CRB leaves
 * open. House rules, where the books say nothing: crossing takes no time of its own; after a bounce the pilot tries
 * that crossing once more, and if it fails again settles for skimming in the layer reached (from the Wisp the skim is
 * given up, with no fuel, after a quarter of an hour); the climb back to orbit is tried until it is made. A gas giant
 * unusually active (the Companion's extra DM-2 or DM-4) isn't modelled: every giant is ordinary.
 */
import { SHIP } from "./ship";
import type { DM } from "./skills";
import type { PilotResult } from "./piloting";

export type SkimLayer = 2 | 3 | 4;
type Layer = 1 | SkimLayer;

export const LAYER: Record<Layer, { name: string; dm: number; slow: number }> = {
  1: { name: "Wisp", dm: 0, slow: Infinity },
  2: { name: "Extreme Shallows", dm: 0, slow: 10 },
  3: { name: "Shallows", dm: -1, slow: 2 },
  4: { name: "Deep", dm: -2, slow: 1 },
};

/** Tons of fuel a pass of the scoops takes (Companion p164): 1% of the hull's tons. */
export const perPass = (): number => Math.max(0.1, SHIP.tons / 100);

/** Hours skimming `tons` in a layer takes on average (7 minutes a pass in the Deep). */
export function skimHoursTypical(tons: number, layer: SkimLayer): number {
  return (Math.ceil(tons / perPass()) * 7 * LAYER[layer].slow) / 60;
}

export interface SkimRun {
  /** The layer the fuel came from (1: none, the skim was given up). */
  layer: Layer;
  hours: number;
  fuel: number;
  /** Hull points lost. */
  hull: number;
  /** A line for the log and the HUD. */
  text: string;
}

const d6 = () => 1 + Math.floor(Math.random() * 6);
const dice = (n: number) => Array.from({ length: n }, d6).reduce((a, b) => a + b, 0);

/**
 * A skim for `tons` of fuel in a layer, rolled now: the crossings down, the passes, and the climb back to orbit.
 * `pilot` makes a Pilot check (piloting.ts pilotCheck, with the ship's own DMs); `hullLeft` caps the damage.
 */
export function skimRun(want: SkimLayer, tons: number, pilot: (target: number, extra: readonly DM[]) => PilotResult, hullLeft: number): SkimRun {
  let at: Layer = 1, hull = 0;
  const notes: string[] = [];
  let crossings = 0;
  /** One try at crossing from `at` into `to`: whether it was made, and any bounce in the notes. */
  const cross = (to: Layer): boolean => {
    crossings++;
    const from = at;
    const c = pilot(8, [{ label: `crossing into the ${LAYER[to].name}`, dm: Math.min(LAYER[from].dm, LAYER[to].dm) }]);
    if (c.ok) return true;
    const save = pilot(10, [{ label: `the ${LAYER[from].name}`, dm: LAYER[from].dm }]);
    if (save.ok) {
      notes.push(`bounced back out of the ${LAYER[to].name} (${c.text}), held her (${save.text})`);
    } else {
      const dmg = Math.min(dice(to), Math.max(0, hullLeft - hull));
      hull += dmg;
      notes.push(`bounced back out of the ${LAYER[to].name} (${c.text}) and thrown about: ${dmg} hull point${dmg === 1 ? "" : "s"} lost (${save.text})`);
    }
    return false;
  };
  // Down to the layer wanted: each crossing tried twice, then the pilot settles for where she is.
  while (at < want) {
    const to = (at + 1) as Layer;
    if (cross(to) || cross(to)) { at = to; continue; }
    break;
  }
  const reached = at;
  let fuel = 0, minutes = 0, passes = 0;
  if (reached >= 2) {
    passes = Math.ceil(tons / perPass());
    for (let i = 0; i < passes; i++) minutes += dice(2) * LAYER[reached].slow;
    fuel = tons;
  }
  // Back up to orbit (the Wisp), however many tries it takes.
  for (let tries = 0; at > 1 && tries < 30; tries++) if (cross((at - 1) as Layer)) at = (at - 1) as Layer;
  const hours = Math.max(0.25, minutes / 60);
  const where = reached >= 2
    ? `Skimmed ${Math.round(fuel)} t in the ${LAYER[reached].name}${reached < want ? ` (the ${LAYER[want].name} out of reach)` : ""}: ${passes} pass${passes === 1 ? "" : "es"}`
    : `Gave up the skim: she couldn't get below the Wisp`;
  const rough = notes.length ? `; ${notes.join("; ")}` : `; ${crossings} layer crossings made cleanly`;
  return { layer: reached, hours, fuel, hull, text: `${where}${rough}.` };
}
