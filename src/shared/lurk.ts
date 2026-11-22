/**
 * Lying in wait (house rule): the ship holds where it is, and the clock runs on until a ship comes within Very
 * Long range (50,000 km: near enough to hail or fight at Sensors), or the wait runs out. Worked out in advance
 * from the traffic (traffic.ts), which is fixed by the clock, so the wait is exactly as long as it needs to be;
 * then the time is passed as a task the bridge can fast-forward. Ships already within range when the wait
 * begins don't count: only new arrivals do.
 *
 * How long a ship takes to come by depends on where: at a busy world's highport, minutes; at a gas giant, its own
 * skimmers and the odd trader topping up, often many hours; in a quiet system's outer reaches, perhaps never.
 */
import { AU_KM } from "@planethex/gen/jump";
import type { GameState } from "./game";
import { systemOfWorld, type Universe, type World } from "./universe";
import { bodiesOf, type Body } from "./bodies";
import { starportOf } from "./starport";
import { contactPosition, contactsIn, type Contact } from "./traffic";
import { addDays } from "./game";
import { positionOf } from "./travel";

export const LURK_RANGE_KM = 50_000;
/** The task's label. */
export const LURKING = "Lying in wait";

/**
 * The first ship to come within range of where we hold, within `maxHours` of game hour `hours` now (`g`'s clock):
 * how long it takes, and who. Null if nobody comes. `ours` gives our place (AU) among the bodies of the moment.
 */
export function lurk(g: GameState, u: Universe, w: World, maxHours: number, dayOf: (d: string) => number,
  ours: (bodies: readonly Body[], system: ReturnType<typeof systemOfWorld>["system"]) => { x: number; y: number }): { hours: number; contact: Contact; km: number } | null {
  const high = starportOf(w.uwp, w.seed).highport, h0 = dayOf(g.date) * 24 + g.hour;
  const at = (dt: number) => {
    const abs = h0 + dt, day = Math.floor(abs / 24) - dayOf(g.date), hour = abs - Math.floor(abs / 24) * 24;
    const date = addDays(g.date, day), gAt: GameState = { ...g, date, hour };
    const { system, names } = systemOfWorld(u, w, date, Math.floor(hour));
    const bodies = bodiesOf(system, names, high), me = ours(bodies, system);
    return contactsIn(u, w, bodies, gAt, dayOf).map((c) => {
      const p = contactPosition(c, (l) => positionOf(l, system, bodies), abs);
      return { c, km: Math.hypot(p.x - me.x, p.y - me.y) * AU_KM };
    });
  };
  const already = new Set(at(0).filter((x) => x.km <= LURK_RANGE_KM).map((x) => x.c.id));
  // Steps of ten minutes over a day, twenty beyond: no ship crosses Very Long range in less.
  const step = maxHours <= 24 ? 1 / 6 : 1 / 3;
  for (let dt = step; dt <= maxHours + 1e-9; dt += step) {
    const near = at(dt).filter((x) => x.km <= LURK_RANGE_KM && !already.has(x.c.id)).sort((a, b) => a.km - b.km)[0];
    if (near) return { hours: dt, contact: near.c, km: near.km };
  }
  return null;
}
