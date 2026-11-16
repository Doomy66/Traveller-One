/**
 * Where the ship can take on fuel, and what it costs.
 *
 * At a starport (docked at the highport, or landed): bought by the ton,
 * refined at Cr500, unrefined at Cr100 (Mongoose 2e). Class A and B sell
 * refined, C and D unrefined; of the lesser spaceports, F and G sell
 * unrefined and H none.
 *
 * At a gas giant: skimmed for nothing, if the ship has fuel scoops and a fuel
 * processor to refine what it scoops. Skimming takes a few hours; refining
 * takes a day for every 20 tons per ton of processor.
 *
 * Not yet: water from a world's oceans or ice (on the to-do list).
 */
import { SHIP } from "./ship";
import type { Body } from "./bodies";
import { portOf } from "./bodies";
import type { Location } from "./travel";
import type { GameState } from "./game";

export interface Refuel {
  /** What the button says. */
  label: string;
  tons: number;
  cost: number;
  hours: number;
  /** Why it cannot be done, if it cannot. */
  blocked?: string;
}

const PRICE = { refined: 500, unrefined: 100 } as const;
const SKIM_HOURS = 4;

function portFuel(cls: string): "refined" | "unrefined" | null {
  if (cls === "A" || cls === "B") return "refined";
  if (cls === "C" || cls === "D" || cls === "F" || cls === "G") return "unrefined";
  return null;
}

/** What refuelling here would be, or null where there is no fuel to be had. */
export function refuelHere(g: GameState, loc: Location, at: Body, main: Body | undefined): Refuel | null {
  const tons = Math.max(0, SHIP.fuelCapacity - g.ship.fuel);
  // A starport: the highport sells the main world's port's fuel.
  const port = loc.mode === "docked" ? main && portOf(main) : loc.mode === "landed" ? portOf(at) : null;
  if (port) {
    const kind = portFuel(port);
    if (!kind) return null;
    const cost = Math.round(tons * PRICE[kind]);
    return {
      label: `Buy ${Math.round(tons)} t ${kind} fuel, Cr${cost.toLocaleString()}`, tons, cost, hours: 2,
      ...(cost > g.ship.credits ? { blocked: `Not enough credits: Cr${g.ship.credits.toLocaleString()}` } : {}),
    };
  }
  if (loc.mode === "orbit" && at.kind === "giant") {
    if (!SHIP.fuelScoops) return { label: "Skim fuel", tons, cost: 0, hours: 0, blocked: "No fuel scoops" };
    if (SHIP.processorTons <= 0) return { label: "Skim fuel", tons, cost: 0, hours: 0, blocked: "No fuel processor to refine it" };
    const hours = SKIM_HOURS + (tons / (20 * SHIP.processorTons)) * 24;
    return { label: `Skim and refine ${Math.round(tons)} t fuel`, tons, cost: 0, hours };
  }
  return null;
}
