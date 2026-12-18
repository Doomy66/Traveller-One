/**
 * The services' honours at a port (honours.ts; the user's, 18 December 2026): who gives us berthing, fuel and yard work
 * free where the ship is. At a starport of a polity where our Navy or Scout contacts stand at 20 jobs or more
 * (honours.ts freeBerthing), berthing, fuel, maintenance, the overhaul, yard repairs and parts replaced at the yard cost
 * nothing; at a service's base station where it honours us (honours.ts freeFuelAtBase), the fuel.
 *
 * market.ts berth() keeps who honours us at the starport we are berthed at (ShipState.honouredAt), so what is paid
 * without the charts at hand (maintenance paid automatically, from the bridge) knows it too.
 */
import { type GameState } from "./game";
import { type Universe, type World } from "./universe";
import { atBaseStation, atStarport } from "./bases";
import { freeBerthing, freeFuelAtBase, levelAt, type Service } from "./honours";
import { cr } from "./text";
import { POWERS } from "./law";

/** What a service is called in the log and on the page. */
export const SERVICE_BY: Readonly<Record<Service, string>> = { naval: "the Navy", scout: "the Scouts" };

/** Who honours us at a world's starports, if anyone: the Navy or the Scouts, whichever we stand higher with. */
export function honouredBy(g: GameState, u: Universe, w: World): string | null {
  return freeBerthing(g, u, w) ? SERVICE_BY[levelAt(g, u, w, "naval") >= levelAt(g, u, w, "scout") ? "naval" : "scout"] : null;
}

/** Who honours us at the starport the ship is docked or landed at now (as market.ts berth() last saw it), if anyone. */
export function honouredHere(g: GameState): string | null {
  const h = g.ship.honouredAt;
  return h && h.at === g.at && !g.ship.trip && !g.ship.jump && atStarport(g.ship.loc) ? h.by : null;
}

/** Who gives us fuel free where the ship is: a service at its base station, or the polity at its starport. */
export function freeFuelBy(g: GameState, u: Universe, here: World): string | null {
  const l = g.ship.loc;
  if (!atBaseStation(l)) return honouredHere(g);
  return levelAt(g, u, here, l.body) >= 1 ? SERVICE_BY[l.body] : freeFuelAtBase(g, u, here, l.body) ? honouredBy(g, u, here) : null;
}

/** A polity's name by its authority's id (law.ts authorityOf): a great power's, a world's own, or its allegiance's. */
export const polityName = (auth: string, u?: Universe | null): string => POWERS.find(([p]) => p === auth)?.[1]
  ?? (auth.startsWith("@") ? u?.byHex.get(auth.slice(1))?.name : u?.allegianceNames.get(auth)) ?? auth;

/** What is free says why: "free, as honoured by the Navy". */
export const honourText = (by: string): string => `free, as honoured by ${by}`;

/** A charge as the log and the page give it: its price, or free and why when the services pay it. */
export const paidText = (cost: number, by: string | null): string => (!cost && by ? honourText(by) : cr(cost));
