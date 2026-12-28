/**
 * What the starport the ship is at does for her: its stores, its yard and its repairs, for its class (CRB p257), its
 * feature and this period's event (ports.ts).
 */
import { portEffects, type PortEffects } from "./ports";
import type { GameState } from "./game";
import type { Universe, World } from "./universe";
import { atMarket, canTrade, portAt } from "./trade/market";
import { atCorsairBase } from "./corsair";
import { atBaseStation } from "./bases";
import { periodOf } from "./calendar";
import { freeFuelBy, honouredHere } from "./honoured";
import { fuelOptions, type FuelOption } from "./refuel";
import { surchargeAt } from "./mortgage";
import { installationAt } from "./installations";
import { exiledFrom } from "./ports";
import type { Body } from "./bodies";

/** The services where the ship is. */
export interface Services {
  /** At a starport's market; at a corsair base. */
  atPort: boolean; atBase: boolean;
  /** The port's feature and this period's event: dearer or cheaper stores and yard work, a missing service. Null: no port's. */
  fx: PortEffects | null;
  /** A shipyard, for the annual overhaul and the parts it makes. */
  yard: boolean;
  /** A maintenance facility at the port (installations.ts): the overhaul in half the time, and every repair, whatever the port's class. */
  facility: boolean;
  /** Repairs: everything, the hull only, or none. */
  fixes: "full" | "hull" | null;
  /** Spare parts bought and sold: at a port, a corsair base, or docked at a naval or scout base (the user's, 17 December 2026). */
  spares: boolean;
  /** Who gives the fuel here free, and the yard's work (honoured.ts), if anyone: "the Navy". */
  freeFuel: string | null;
  freeYard: string | null;
}

export function servicesHere(g: GameState, u: Universe, here: World): Services {
  const atPort = atMarket(g) && canTrade(here);
  const atBase = atCorsairBase(g);
  // The port's feature and this period's event (ports.ts): dearer or cheaper stores and yard work, a missing service.
  const fx = atPort && !atBase ? portEffects(here, periodOf(g.date), portAt(u, g, here)) : null;
  const yard = atPort && hasShipyard(here.profile.starport) && fx?.lacks !== "shipyard";
  const facility = atPort && !exiledFrom(g, here) && !!installationAt(here, "maintenance") && portAt(u, g, here) === here.at;
  // Repairs (Core p257): A to C everything, D the hull only; a corsair base maintains its ships (corsair.ts): everything.
  // A port short of repairs (ports.ts): the hull only, or at class D none.
  const classFixes = atPort ? repairsAt(here.profile.starport) : null;
  const fixes = atBase || facility ? "full" : fx?.lacks === "repairs" ? (classFixes === "full" ? "hull" : null) : classFixes;
  return { atPort, atBase, fx, yard, facility, fixes, spares: atPort || atBase || (!g.ship.trip && !g.ship.jump && atBaseStation(g.ship.loc)),
    freeFuel: g.ship.trip || g.ship.jump || atBase ? null : freeFuelBy(g, u, here), freeYard: atBase ? null : honouredHere(g) };
}

/**
 * The fuel to be had where the ship is berthed or landed, at the port's prices: bought, pumped or melted (skimming a gas
 * giant is flown, at Piloting). A port short of fuel (ports.ts) sells none, or no refined.
 */
export function fuelHere(g: GameState, u: Universe, here: World, at: Body, main: Body | undefined): FuelOption[] {
  if (g.ship.trip || g.ship.jump) return [];
  const { atBase, fx, freeFuel } = servicesHere(g, u, here);
  return fuelOptions(g, g.ship.loc, at, main, (atBase ? 1 : surchargeAt(g, here)) * (fx?.stores ?? 1), freeFuel).filter((o) => !o.layer && o.task !== "")
    .filter((o) => o.task !== "Refuelling" || !(fx?.lacks === "fuel" || (fx?.lacks === "refined" && o.unrefined < o.fuel)));
}

/** A class A or B starport has a shipyard. */
export function hasShipyard(port: string): boolean {
  return port === "A" || port === "B";
}

/**
 * The repairs a starport can do (Core p257): class A to C everything ("Repair"), class D the hull only ("Limited
 * repair facilities can only fix Hull damage"), E and X none. Replacing destroyed parts, the annual overhaul and
 * refits are a shipyard's (A and B).
 */
export function repairsAt(port: string): "full" | "hull" | null {
  return port === "A" || port === "B" || port === "C" ? "full" : port === "D" ? "hull" : null;
}
