/**
 * Prepare for Take Off (the user's, 23 December 2026): from a berth or the ground, fuel for the next jump, and the clock
 * run on past whatever keeps the ship there.
 *
 * - Enough fuel for the next jump of the course marked in Astrogation (plotted or only picked), or with none marked, for
 *   the longest jump she can make. Short of it, the tanks are filled with what there is here: unrefined fuel, water
 *   pumped or ice melted. A ship with no fuel processor buys refined where it is sold: unrefined is DM-2 on the jump.
 * - Then a fast-forward to the end of the last thing holding the ship (tasks.ts holds), the fuelling with it.
 */
import type { GameState } from "./game";
import type { CrewMember } from "./crew";
import { parsecs, type Universe, type World } from "./universe";
import type { Body } from "./bodies";
import { SHIP } from "./ship";
import { jumpFuel, jumpRange, nextStopOf } from "./route";
import { fuelComing, takeFuel, type FuelOption } from "./refuel";
import { fuelHere } from "./services";
import { fastForwardTo, holds, tasksLeft } from "./tasks";
import { fastForwarding } from "./fastforward";
import { clockUp, refineRate, setPaused } from "./gameclock";
import { waitBlock } from "./waituntil";
import { COMPLAINT_HOLDS, complaintHolds } from "./course";
import { LONG_JUMP_HOURS } from "./jumping";
import { plural } from "./text";

export interface Preparation {
  /** The fuel she should have, tons, and the jump it is for: to a system marked, or (null) the longest she can make. */
  need: number;
  pc: number;
  to: World | null;
  /** The fuel to take on, or null: enough already, or none to be had. */
  fuel: FuelOption | null;
  /** What is holding her, and the hours until the last of it ends. */
  held: string[];
  hours: number;
  /** Why there is nothing to do, or it can't be done now; null if there is. */
  why: string | null;
}

/** Few days' fuel for the plant once a jump has taken its own and a long week in Jump Space has gone by: how few, to say, or "" (playtest, 29 December 2026: "Ready", and the power failed a day short of port with eleven in the low berths). */
function plantAfter(g: GameState, need: number): string {
  if (!SHIP.plantFuelPerHour) return "";
  // With her tanks full there is no doing better: only said if it is a bare day or two, or it would be said at every jump and never read (playtest, 30 December 2026).
  const left = (fuel: number) => Math.floor(((fuel - need) / SHIP.plantFuelPerHour - LONG_JUMP_HOURS) / 24), days = left(g.ship.fuel + fuelComing(g));
  return days >= Math.min(7, Math.max(3, left(SHIP.fuelCapacity))) ? "" : days < 1 ? ". But the power plant may run dry before she makes port there: aim for somewhere with fuel close by" : `. But the power plant has only about ${plural(days, "day")} of fuel after it: aim for somewhere with fuel close by`;
}

/** What there is to do before she leaves; null when she is neither docked nor landed. `picked`: the system picked in Astrogation (a hex). */
export function preparation(g: GameState, u: Universe, here: World, at: Body, main: Body | undefined, picked: string | null): Preparation | null {
  if (g.ship.trip || g.ship.jump || (g.ship.loc.mode !== "docked" && g.ship.loc.mode !== "landed")) return null;
  const to = nextStopOf(u, g, picked), pc = to ? parsecs(here, to) : jumpRange(g);
  const need = Math.min(SHIP.fuelCapacity, jumpFuel(pc)), short = need - g.ship.fuel - fuelComing(g) > 0.05;
  const offers = short ? fuelHere(g, u, here, at, main) : [], open = offers.filter((o) => !o.blocked);
  const raw = open.find((o) => o.unrefined > 0), refined = open.find((o) => !o.unrefined);
  const fuel = (refineRate() > 0 ? raw ?? refined : refined ?? raw) ?? null;
  const holding = g.ship.busy ? tasksLeft(g.ship.busy).filter((t) => holds(t) && t.left > 1e-3) : [];
  const what = to ? `the jump to ${to.name}` : `a jump-${pc}`;
  const why = waitBlock(g)
    ?? (fuel ? null
    : holding.length ? (fastForwarding(g).busy && (g.ship.busy!.ffUntil ?? 0) >= holding.at(-1)!.end - 1e-3 ? "Getting ready now" : null)
    : complaintHolds(g) ? COMPLAINT_HOLDS
    : !short ? `Ready: enough fuel for ${what}, and nothing holding her${plantAfter(g, jumpFuel(pc))}`
    : `Not enough fuel for ${what} (${Math.floor(g.ship.fuel)} of ${need} t), and ${offers[0]?.blocked ? `none to be had: ${offers[0].blocked}` : "none to be had here"}`);
  return { need, pc, to, fuel, held: holding.map((t) => t.label), hours: holding.at(-1)?.left ?? 0, why };
}

/** Do it: the fuel taken on, and the clock fast-forwarded until nothing holds her. A string if it can't be done. */
export function prepareForTakeOff(g: GameState, crew: readonly CrewMember[], p: Preparation): GameState | string {
  if (p.why) return `${p.why}.`;
  // Resumed if paused, or the clock wouldn't move (as a wait does: waituntil.ts startWait).
  const up = clockUp(setPaused(g, false)), s = p.fuel ? takeFuel(up, crew, p.fuel) : up;
  if (typeof s === "string") return s;
  return fastForwardTo(s, Math.max(0, ...(s.ship.busy?.tasks ?? []).filter(holds).map((t) => t.startH + t.hours)));
}
