/**
 * The kinds of ship on the sensors, and what each one is: one table, so a new kind (or a change to one) is made in
 * one place. Traffic (traffic.ts) uses the tons, Thrust and how often she runs dark; a fight (combat/targets.ts) uses
 * her role, design, purse and whether she may carry a gun; the bridge (ui/shipmodels.ts) uses her models.
 */

export type ContactKind =
  | "Free Trader" | "Far Trader" | "Subsidised Merchant" | "Cargo Hauler" | "Passenger Liner" | "Scout"
  | "X-boat" | "Mining Ship" | "Lab Ship" | "Safari Ship" | "Yacht" | "Police Cutter" | "System Defence Boat"
  | "Patrol Corvette" | "Shuttle" | "Fuel Tanker" | "Fleet Tanker" | "Swan" | "Mithgiladan Trader" | "Unknown";

/**
 * Who a ship fights as. A merchant can be called on to heave to; a patrol is the law's (an attack on her is one on the
 * Navy, and she never heaves to); a ship running dark with no kind is a pirate.
 */
export type Role = "merchant" | "patrol" | "pirate";

export interface KindFacts {
  /** Her hull, t, and typical Thrust, as traffic flies her. */
  tons: number;
  thrust: number;
  /** How often she runs with her transponder off. */
  dark: number;
  role: Role;
  /** The design she flies: a word or two of its name in the catalogue. */
  design: string;
  /** Hulls that stand in for her on the bridge (ui/shipmodels.ts), one picked by her seed. */
  models: readonly string[];
  /** A working ship: her safe holds petty cash, not a merchant's takings (the user's pick 2c, 14 December 2026). */
  working?: boolean;
  /** Sometimes carries a gun in an empty turret. */
  mayBeArmed?: boolean;
  /** Bigger (or smaller) ships of the kind fly another design and hull: the first whose test her tons pass. */
  sizes?: readonly { when: (tons: number) => boolean; design: string; model: string }[];
}

export const KIND: Readonly<Record<ContactKind, KindFacts>> = {
  "Free Trader": { tons: 200, thrust: 1, dark: 0.03, role: "merchant", design: "Free Trader", models: ["FreeTrader"], mayBeArmed: true },
  "Far Trader": { tons: 200, thrust: 1, dark: 0.03, role: "merchant", design: "Far Trader", models: ["FarTrader"], mayBeArmed: true },
  "Subsidised Merchant": { tons: 400, thrust: 1, dark: 0.02, role: "merchant", design: "Subsidised Merchant", models: ["SubsidisedMerchant"], mayBeArmed: true },
  "Cargo Hauler": { tons: 1000, thrust: 1, dark: 0, role: "merchant", design: "Type CT Cargo Carrier", models: ["CargoHauler"], mayBeArmed: true },
  "Passenger Liner": { tons: 600, thrust: 2, dark: 0, role: "merchant", design: "Subsidised Liner", models: ["PassengerLiner"] },
  Scout: { tons: 100, thrust: 2, dark: 0.1, role: "merchant", design: "Scout", models: ["Scout"] },
  "X-boat": { tons: 100, thrust: 0, dark: 0, role: "merchant", design: "Express Boat", models: ["XBoat"] },
  // Miners come in three sizes (traffic.ts): the Seeker, the Rockhound Prospector at 200 tons, the Lodestar at 1,000.
  "Mining Ship": { tons: 100, thrust: 1, dark: 0.15, role: "merchant", design: "Mining Ship", models: ["MiningShip"], working: true, mayBeArmed: true,
    sizes: [{ when: (t) => t >= 1_000, design: "Lodestar", model: "Lodestar" }, { when: (t) => t >= 200, design: "Rockhound", model: "Rockhound" }] },
  "Lab Ship": { tons: 400, thrust: 2, dark: 0, role: "merchant", design: "Laboratory", models: ["LabShip"] },
  "Safari Ship": { tons: 200, thrust: 1, dark: 0, role: "merchant", design: "Safari", models: ["SafariShip"], mayBeArmed: true },
  // A yacht under 100 tons is a Roam Pod.
  Yacht: { tons: 200, thrust: 1, dark: 0, role: "merchant", design: "Yacht", models: ["Yacht"], sizes: [{ when: (t) => t > 0 && t < 100, design: "Roam Pod", model: "RoamPod" }] },
  "Police Cutter": { tons: 50, thrust: 4, dark: 0, role: "patrol", design: "Modular Cutter", models: ["PoliceCutter"] },
  // As her design is (High Guard's, 400 tons), so the traffic and a fight agree.
  "System Defence Boat": { tons: 400, thrust: 6, dark: 0.3, role: "patrol", design: "System Defence Boat", models: ["SystemDefenceBoat"] },
  "Patrol Corvette": { tons: 400, thrust: 4, dark: 0, role: "patrol", design: "Patrol Corvette", models: ["PatrolCorvette"] },
  // Her design is the Pinnace, at 40 tons: the fight is with that.
  Shuttle: { tons: 40, thrust: 3, dark: 0, role: "merchant", design: "Pinnace", models: ["Shuttle", "Pinnace"], working: true },
  "Fuel Tanker": { tons: 300, thrust: 1, dark: 0, role: "merchant", design: "Fuel Skimmer", models: ["FuelTanker"], working: true },
  // A Navy tanker (the user's): she answers as the Navy's, and an attack on her is one on the Navy.
  "Fleet Tanker": { tons: 4000, thrust: 1, dark: 0, role: "patrol", design: "Fleet Tanker", models: ["FuelTanker"], working: true },
  Swan: { tons: 800, thrust: 3, dark: 0, role: "merchant", design: "Swan", models: ["Swan"] },
  // A Far Trader in all but her hull, which her floor plan makes (ui/planhull.ts); the Far Trader's stands in if it can't be.
  "Mithgiladan Trader": { tons: 200, thrust: 1, dark: 0.03, role: "merchant", design: "Mithgiladan Trader", models: ["FarTrader"], mayBeArmed: true },
  Unknown: { tons: 100, thrust: 1, dark: 1, role: "pirate", design: "Free Trader", models: ["Striker", "Spitfire"] },
};

/** How often a Subsidised Merchant calling at a world is the Swan (the user's 800-ton jump-3 merchant), and a yacht the 50-ton Roam Pod. */
export const SWAN_SHARE = 0.2, ROAM_POD_SHARE = 0.35, ROAM_POD_TONS = 50;
/** How often a Far Trader, at a world, on a lane or on a pad, is a Mithgiladan Trader (the user's, 24 December 2026). */
export const MITHGILADAN_SHARE = 0.2;

/** The kinds a ship can be known as on the sensors: every kind but Unknown. */
export const KNOWN_KINDS: ReadonlySet<string> = new Set(Object.keys(KIND).filter((k) => k !== "Unknown"));

/** The design and hull a ship of this kind flies at her size (tons 0: unknown, the kind's usual). */
export function kindAt(kind: ContactKind, tons = 0): { design: string; model?: string } {
  const k = KIND[kind], s = k.sizes?.find((x) => x.when(tons));
  return s ? { design: s.design, model: s.model } : { design: k.design };
}
