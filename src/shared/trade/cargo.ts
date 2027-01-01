/**
 * What the hold and the cabins carry, as the save keeps it: a lot of cargo, a group of passengers, a market our sales
 * have filled.
 */

/** A group of passengers who boarded together: the same passage, from and to the same worlds. */
export interface Passenger {
  id: string;
  passage: "high" | "middle" | "basic" | "low";
  count: number;
  from: string;
  to: string;
  /** What they paid, all of them, Cr. */
  fare: number;
  boarded: string;
  /** Basic passengers bedded down in the hold (2 t each) when the staterooms were full. */
  inHold?: number;
  /** Captives held in the brigs (High Guard p52, six to a brig): taking no stateroom. */
  inBrig?: number;
  /** A patron's passenger (patrons.ts): paid by the job. */
  mission?: string;
  /** Held for a mission (missionplay.ts): captives taken off a ship, or a lost ship's crew rescued. */
  captive?: boolean;
  rescued?: boolean;
}

/** A lot in the hold. */
export type Lot =
  | { kind: "goods"; d66: number; name: string; tons: number; /** Cr per ton, broker's cut included. */ paid: number; from: string; bought: string;
      /** The starport it was bought at (trade/market.ts portAt): its system's hex, or that and the body. */
      port?: string;
      /** Looted from a ship we boarded (combat/game.ts), with no letter of marque to make it ours: stolen.ts says who will have it, and a piracy court takes it back (contraband.ts reclaim). */
      stolen?: boolean;
      /** Loot cleaned (trade/stolen.ts): `paid` is what that cost, and it was never bought anywhere. */
      cleaned?: true;
      /** The fight it was taken in (its seed), for hunters looking for what one attack took (combat/inspect.ts). */
      raid?: number;
      /** Stowed out of sight (trade/contraband.ts): in a concealed compartment, or a fuel tank compartment. Not in the hold. */
      hidden?: "compartment" | "fuel";
      /** Taken in an attack a letter of marque covered (marque.ts): whose (an authority id). Ours to sell, not stolen. */
      marque?: string;
      /** A patron's secret cargo (patrons.ts): theirs, not ours to sell; delivered for them. */
      mission?: string;
      /** Mined (prospect.ts), at the belt of this name: paid nothing. */
      mined?: string }
  | { kind: "freight"; id: string; tons: number; from: string; to: string; /** Where it is bound, by name. */ toName?: string; fee: number; due: string;
      /** A patron's cargo (patrons.ts), paid by the job, not the freight rate; dangerous, and what it is (dangers.ts; none on a job from before they were named: it may only damage the ship in jump). */
      mission?: string; dangerous?: boolean; hazard?: Hazard }
  | { kind: "mail"; id: string; tons: number; containers: number; from: string; to: string; fee: number };

/** The dangerous goods a patron may have us carry (dangers.ts). */
export type HazardKind = "explosives" | "radioactives" | "cultures" | "corrosives" | "volatile" | "animals";
/** Dangerous goods aboard: what they are, since when, the weeks they have been looked to, and whether they have done their worst (cultures that got out). */
export interface Hazard { kind: HazardKind; name: string; since: string; weeks: number; spent?: true }

/** A market glutted by our sales of a good (trade/market.ts buyerAt): DM-1 to its offers for each buyer filled, halving every four weeks (dear goods', twelve: glutHalf). */
export interface Glut {
  /** The glut on `day`: buyers' worth, not yet recovered. */
  glut: number;
  /** dayOf the date it was last worked out. */
  day: number;
  /** Buyers filled while it has lasted: the next buyer's number (their own tons and 3D). */
  n: number;
  /** Tons the current buyer has taken already. */
  taken: number;
}

/**
 * Tons to the nearest tenth: every change to the hold goes through this, so sums like 12.4 - 10.6 don't leave
 * 1.8000000000000007 t aboard (the user's, 7 December 2026, after the pirates' take).
 */
export const tenths = (t: number): number => Math.round(t * 10) / 10;

/** The tons in a cargo, or of several ships. */
export const tonsOf = (xs: readonly { tons: number }[]): number => xs.reduce((t, x) => t + x.tons, 0);
