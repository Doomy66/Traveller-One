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
import { isShadow } from "./contactid";
import { identified } from "./sensing";
import { bodiesFor } from "./bases";
import { type GameState } from "./game";
import { systemOfWorld, type Universe, type World } from "./universe";
import { dayOf, addDays, clockHours } from "./calendar";
import { type Body } from "./bodies";
import { contactPosition, contactsIn, type Contact } from "./traffic";
import { positionOf, heldInShadow, shipPlace } from "./travel";
import type { CrewMember } from "./crew";
import { hereOf, systemNow } from "./whereabouts";
import { travelLabel } from "@planethex/gen/travel";
import { VERY_LONG_KM, kmText, kmBetween } from "./distance";
import { holdsShip, busyText, carried, addTask, fastForwardTask } from "./tasks";
import { now, later } from "./gameclock";
import { endTaskNow } from "./fastforward";

export const LURK_RANGE_KM = VERY_LONG_KM;
/** The task's label. */
const LURKING = "Lying in wait";

/**
 * The first ship to come within range of where we hold, within `maxHours` of game hour `hours` now (`g`'s clock):
 * how long it takes, and who. Null if nobody comes. `ours` gives our place (AU) among the bodies of the moment.
 */
export function lurk(g: GameState, u: Universe, w: World, maxHours: number,
  ours: (bodies: readonly Body[], system: ReturnType<typeof systemOfWorld>["system"]) => { x: number; y: number }): { hours: number; contact: Contact; km: number } | null {
  const h0 = clockHours(g);
  const at = (dt: number) => {
    const abs = h0 + dt, day = Math.floor(abs / 24) - dayOf(g.date), hour = abs - Math.floor(abs / 24) * 24;
    const date = addDays(g.date, day), gAt: GameState = { ...g, date, hour };
    const { system, names } = systemOfWorld(u, w, date, Math.floor(hour));
    const bodies = bodiesFor(system, names, w), me = ours(bodies, system);
    // (Whoever follows us keeps out of range: shadow.ts.)
    return contactsIn(u, w, bodies, gAt).filter((c) => !isShadow(c.id)).map((c) => {
      const p = contactPosition(c, (l) => positionOf(l, system, bodies), abs);
      return { c, km: kmBetween(p, me) };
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

/** The longest "until one comes" wait: a fortnight. */
const LURK_MAX = 14 * 24;

/** Why the ship can't lie in wait here now, or null. */
export function lurkBlock(g: GameState): string | null {
  const at = g.ship.loc.mode;
  return g.ship.combat ? "In a fight" : g.ship.jump ? "In Jump Space" : carried(g) ?? (g.ship.trip ? "Under way: stop somewhere first"
    : at === "docked" || at === "landed" ? "In a berth: lift off or undock first" : holdsShip(g) ? `Busy: ${busyText(g)}` : null);
}

/**
 * Lie in wait for a ship: worked out now, then passed as a task the bridge fast-forwards. `met`: the ship that comes.
 * `max0`: the longest to wait, hours; 0, until one comes. Null if the ship can't hold here now.
 */
export function waitForShip(g0: GameState, crew: readonly CrewMember[], u: Universe, max0: number): { g: GameState; met?: string } | null {
  let g = g0;
  if (lurkBlock(g)) return null;
  const here = hereOf(u, g), max = max0 || LURK_MAX;
  // Held by the nearest body whose jump shadow we're in, so the arrivals still pass; fixed if in none (travel.ts).
  const loc = heldInShadow(g.ship.loc, systemNow(g, u).bodies);
  if (loc !== g.ship.loc) g = { ...g, ship: { ...g.ship, loc } };
  const gNow = now(g);
  const found = lurk(gNow, u, here, max, (bodies, system) => shipPlace(loc, system, bodies));
  const hours = found ? found.hours : max, end = later(gNow, hours);
  const who = found ? (identified(found.contact, found.km, g, crew) ? `the ${found.contact.kind} ${found.contact.name}` : "an unidentified ship") : "";
  const log = found ? `${end.date} After ${travelLabel(hours)} lying in wait, ${who} came within range, ${kmText(found.km)} off.`
    : `${end.date} Lay in wait ${travelLabel(hours)}: no ship came within range.`;
  const waiting = addTask(g, { kind: "lurk", label: LURKING, hours, log });
  const task = waiting.ship.busy?.tasks.find((k) => k.kind === "lurk");
  return { g: task ? fastForwardTask(waiting, task) : waiting, ...(found ? { met: found.contact.id } : {}) };
}

/** Stop lying in wait (Sensors, or the bridge HUD): the clock stays where it has got to; no ship came. */
export function stopLurking(g: GameState): GameState {
  return endTaskNow(g, "lurk", (ran) => `${now(g).date} Stopped lying in wait${ran < 0.05 ? " at once" : ` after ${travelLabel(ran)}`}: no ship had come within range.`);
}
