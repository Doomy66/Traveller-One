/**
 * The player's ship, from Traveller-Ship-Design: the catalogue's Far Trader,
 * read and worked out by that repository's own engine. Thrust, jump, fuel and
 * cargo all come from the design's sheet, so another design gives another
 * ship.
 */
import farTrader from "@shipdesign/catalogue/Far-Trader.ship?raw";
import { parse } from "@shipdesign/io/save";
import { sheet } from "@shipdesign/engine/sheet";
import type { Design } from "@shipdesign/engine/design";

export interface Ship {
  /** The ship's own name. */
  name: string;
  /** The design it was built to. */
  type: string;
  tons: number;
  /** Jump rating, parsecs. */
  jump: number;
  /** Manoeuvre drive Thrust, in G. */
  thrust: number;
  fuelCapacity: number;
  cargoCapacity: number;
  /** Can skim a gas giant. */
  fuelScoops: boolean;
  /** Tons of fuel processor: each refines 20 tons of skimmed fuel a day. */
  processorTons: number;
  /** Streamlined hulls can land on worlds with an atmosphere. */
  streamlined: boolean;
  /** The crew the design calls for, by Ship-Design role. */
  crew: { role: string; label: string; count: number }[];
}

function thrustOf(d: Design): number {
  const m = d.manoeuvre;
  const drive = m === undefined ? 0 : typeof m === "number" ? m : m.thrust * (m.concealed ? 0.5 : 1);
  return drive + (d.highBurnThruster?.thrust ?? 0);
}

function jumpOf(d: Design): number {
  const j = d.jump;
  return j === undefined ? 0 : typeof j === "number" ? j : j.rating;
}

function shipFrom(text: string, name: string): Ship {
  const design = parse(text);
  if (!design) throw new Error("The ship design could not be read.");
  const s = sheet(design);
  return {
    name,
    type: s.name,
    tons: s.hullTons,
    jump: jumpOf(design),
    thrust: thrustOf(design),
    fuelCapacity: s.fuel.total,
    cargoCapacity: s.cargoTons,
    fuelScoops: (design.systems ?? []).some((x) => "fuelScoops" in x),
    processorTons: (design.systems ?? []).reduce(
      (t, x) => t + ("perTon" in x && x.perTon === "fuelProcessor" ? x.tons ?? 0 : 0), 0),
    streamlined: design.hull.configuration === "streamlined",
    crew: s.crew.map((c) => ({ role: c.role, label: c.label, count: c.count })),
  };
}

export const SHIP: Ship = shipFrom(farTrader, "Kestrel's Margin");
