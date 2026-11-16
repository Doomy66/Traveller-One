/**
 * Where the ship can take on fuel, what it costs and how long it takes
 * (Mongoose 2022: CRB pp154, 156-157, 185, 257).
 *
 * - At a starport (docked at the highport, or landed): refined fuel at
 *   Cr500 a ton at class A and B, and unrefined at Cr100 there and at C and D
 *   (and at the lesser spaceports F and G); none at E, H or X. Refuelling
 *   takes 1D hours.
 * - At a gas giant, with fuel scoops: skimmed for nothing, 1D hours, and
 *   unrefined.
 * - A fuel processor refines 20 tons a day for each ton of processor, so a
 *   ship with one can refine what it skims or buys unrefined as it comes
 *   aboard: as long as the slower of the two.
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
import { d6 } from "./rules";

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

/** Hours for the ship's processor to refine so many tons. */
function refineHours(tons: number): number {
  return (tons / (20 * SHIP.processorTons)) * 24;
}

const about = (h: number) => (h < 1.5 ? "about an hour" : h < 48 ? `about ${Math.round(h)} hours` : `about ${Math.round(h / 24)} days`);

/** Fuel already on its way into the tanks from tasks under way. */
function pending(g: GameState): number {
  return (g.ship.busy?.tasks ?? []).reduce((s, t) => s + (t.fuel ?? 0), 0);
}

/** What can be done about fuel here and now. */
export function fuelOptions(g: GameState, loc: Location, at: Body, main: Body | undefined): FuelOption[] {
  const room = Math.max(0, Math.round((SHIP.fuelCapacity - g.ship.fuel - pending(g)) * 10) / 10);
  const out: FuelOption[] = [];
  const port = loc.mode === "docked" ? main && portOf(main) : loc.mode === "landed" ? portOf(at) : null;
  if (port && room > 0.5) {
    for (const kind of gradesAt(port)) {
      const cost = Math.round(room * PRICE[kind]);
      const broke = cost > g.ship.credits ? { blocked: `Not enough credits: Cr${g.ship.credits.toLocaleString()}` } : {};
      out.push({
        label: `Buy ${Math.round(room)} t ${kind} fuel, Cr${cost.toLocaleString()}`, task: "Refuelling", timeText: "1D hours", hours: d6,
        cost, fuel: room, unrefined: kind === "unrefined" ? room : 0, ...broke,
      });
      // Unrefined, put through the processor as it is pumped aboard.
      if (kind === "unrefined" && SHIP.processorTons > 0) {
        const h = refineHours(room);
        out.push({
          label: `Buy ${Math.round(room)} t unrefined and refine it coming aboard, Cr${cost.toLocaleString()}`, task: "Refuelling and refining",
          timeText: `1D hours or ${about(h)}, whichever is longer`, hours: () => Math.max(d6(), h),
          cost, fuel: room, unrefined: 0, ...broke,
        });
      }
    }
  }
  if (loc.mode === "orbit" && at.kind === "giant" && room > 0.5) {
    if (!SHIP.fuelScoops) {
      out.push({ label: "Skim fuel", task: "", timeText: "", hours: () => 0, cost: 0, fuel: 0, unrefined: 0, blocked: "No fuel scoops" });
    } else {
      out.push({ label: `Skim ${Math.round(room)} t unrefined fuel`, task: "Skimming fuel", timeText: "1D hours", hours: d6, cost: 0, fuel: room, unrefined: room });
      if (SHIP.processorTons > 0) {
        const h = refineHours(room);
        out.push({ label: `Skim ${Math.round(room)} t and refine it coming aboard`, task: "Skimming and refining",
          timeText: `1D hours or ${about(h)}, whichever is longer`, hours: () => Math.max(d6(), h), cost: 0, fuel: room, unrefined: 0 });
      }
    }
  }
  // Refining what is already in the tanks (less what is already being refined).
  const refining = -(g.ship.busy?.tasks ?? []).reduce((s, t) => s + Math.min(0, t.unrefined ?? 0), 0);
  const raw = Math.max(0, (g.ship.unrefined ?? 0) - refining);
  if (SHIP.processorTons > 0 && raw > 0.5) {
    const h = refineHours(raw);
    out.push({ label: `Refine ${Math.round(raw)} t unrefined fuel`, task: "Refining fuel", timeText: about(h), hours: () => h, cost: 0, fuel: 0, unrefined: -raw });
  }
  return out;
}

/** Where the ship can refuel in a system, in a few words (for Astrogation's route). */
export { portFuel };
