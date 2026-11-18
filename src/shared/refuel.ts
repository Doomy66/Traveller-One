/**
 * Where the ship can take on fuel, what it costs and how long it takes
 * (Mongoose 2022: CRB pp154, 156-157, 185, 257).
 *
 * - At a starport (docked at the highport, or landed): refined fuel at
 *   Cr500 a ton at class A and B, and unrefined at Cr100 there and at C and D
 *   (and at the lesser spaceports F and G); none at E, H or X. Refuelling
 *   takes 1D hours (a span: anything up to six).
 * - At a gas giant, with fuel scoops: skimmed for nothing, 1D hours, and
 *   unrefined.
 * - A fuel processor refines 20 tons a day for each ton of processor. It
 *   runs on its own (game.ts, later()): unrefined fuel aboard is refined as
 *   time passes, wherever the ship is.
 * - Unrefined fuel in the tanks is DM-2 on the jump roll (jumping.ts).
 *
 * Each runs as a task (game.ts): the ship is busy until it is done, and the
 * fuel is in the tanks at the end.
 *
 * Not yet: water from a world's oceans or ice (on the to-do list).
 */
import { SHIP } from "./ship";
import type { Body } from "./bodies";
import { portOf } from "./bodies";
import type { Location } from "./travel";
import type { GameState } from "./game";
import { spanD } from "./rules";

export interface FuelOption {
  /** What the button says, and what the HUD calls it while it runs. */
  label: string;
  task: string;
  /** "1D hours", "about 14 hours". */
  timeText: string;
  /** Roll how long it takes, when it starts. */
  hours: () => number;
  cost: number;
  /** What it adds to the tanks: fuel, and how much of it unrefined (negative: refined away). */
  fuel: number;
  unrefined: number;
  /** Why it cannot be done, if it cannot. */
  blocked?: string;
}

const PRICE = { refined: 500, unrefined: 100 } as const;

function portFuel(cls: string): "refined" | "unrefined" | null {
  if (cls === "A" || cls === "B") return "refined";
  if (cls === "C" || cls === "D" || cls === "F" || cls === "G") return "unrefined";
  return null;
}

/** The grades a port sells: A and B both, C, D, F and G unrefined only. */
function gradesAt(cls: string): ("refined" | "unrefined")[] {
  const best = portFuel(cls);
  return best === "refined" ? ["refined", "unrefined"] : best ? ["unrefined"] : [];
}

/** Fuel already on its way into the tanks from tasks under way. */
function pending(g: GameState): number {
  return (g.ship.busy?.tasks ?? []).reduce((s, t) => s + (t.fuel ?? 0), 0);
}

/** What can be done about fuel here and now. */
export function fuelOptions(g: GameState, loc: Location, at: Body, main: Body | undefined, surcharge = 1): FuelOption[] {
  const room = Math.max(0, Math.round((SHIP.fuelCapacity - g.ship.fuel - pending(g)) * 10) / 10);
  const out: FuelOption[] = [];
  const port = loc.mode === "docked" ? main && portOf(main) : loc.mode === "landed" ? portOf(at) : null;
  if (port && room > 0.5) {
    for (const kind of gradesAt(port)) {
      const cost = Math.round(room * PRICE[kind] * surcharge);
      const broke = cost > g.ship.credits ? { blocked: `Not enough credits: Cr${g.ship.credits.toLocaleString()}` } : {};
      out.push({
        label: `Buy ${Math.round(room)} t ${kind} fuel, Cr${cost.toLocaleString()}`, task: "Refuelling", timeText: "up to 6 hours", hours: () => spanD(1),
        cost, fuel: room, unrefined: kind === "unrefined" ? room : 0, ...broke,
      });
    }
  }
  if (loc.mode === "orbit" && at.kind === "giant" && room > 0.5) {
    if (!SHIP.fuelScoops) {
      out.push({ label: "Skim fuel", task: "", timeText: "", hours: () => 0, cost: 0, fuel: 0, unrefined: 0, blocked: "No fuel scoops" });
    } else {
      out.push({ label: `Skim ${Math.round(room)} t unrefined fuel`, task: "Skimming fuel", timeText: "up to 6 hours", hours: () => spanD(1), cost: 0, fuel: room, unrefined: room });
    }
  }
  return out;
}

/** Where the ship can refuel in a system, in a few words (for Astrogation's route). */
export { portFuel };
