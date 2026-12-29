/**
 * The player's ship, from Traveller-Ship-Design: a design from its catalogue
 * (the Far Trader to start with) or a .ship file saved from the designer,
 * read and worked out by that repository's own engine. Thrust, jump, fuel and
 * cargo all come from the design's sheet, so another design gives another
 * ship. Chosen on the terminal's Settings tab; kept in localStorage, and both
 * windows reload when it changes.
 */
import { CONCEALED_MANOEUVRE_DRIVE } from "@shipdesign/rules/drives";
import farTrader from "@shipdesign/catalogue/Far-Trader.ship?raw";
import fuelSkimmer from "./designs/Fuel-Skimmer.ship?raw";
import { parse, serialise } from "@shipdesign/io/save";
import { CATALOGUE } from "@shipdesign/catalogue/index";
import { FREE_TRADER } from "@shipdesign/fixtures/freeTrader";
import { SCOUT_COURIER } from "@shipdesign/fixtures/scoutCourier";
import { PATROL_CORVETTE } from "@shipdesign/fixtures/patrolCorvette";
import { DESTROYER_ESCORT } from "@shipdesign/fixtures/destroyerEscort";
import { sheet } from "@shipdesign/engine/sheet";
import type { Design } from "@shipdesign/engine/design";
import { HULL_CONFIGURATIONS, type Streamlined } from "@shipdesign/rules/hull";
import { SHIP_KEY } from "./keys";

export interface Ship {
  /** The ship's own name. */
  name: string;
  /** The design it was built to. */
  type: string;
  tons: number;
  /** Jump rating, parsecs. */
  jump: number;
  /** Manoeuvre drive Thrust, in G, as it works now (less for a damaged drive: upkeep.ts). */
  thrust: number;
  /** Thrust as designed. */
  baseThrust: number;
  /** Hull points. */
  hullPoints: number;
  /** MCr, as bought. */
  cost: number;
  /** Cr every four-week Maintenance Period. */
  maintenance: number;
  /** Tech level. */
  tl: number;
  /** Power the plant puts out. */
  power: number;
  fuelCapacity: number;
  /** Tons an hour the power plant burns, running (its fuel lasts the weeks the design says). */
  plantFuelPerHour: number;
  cargoCapacity: number;
  /** Tons of concealed compartments (High Guard p62: up to 5% of the hull, DM-4 to search for them), and of fuel tank
   * compartments (p50: floating in the fuel tanks, DM-6, reached only with the tanks three-quarters empty). */
  concealedTons: number;
  fuelCompartmentTons: number;
  /** Can skim a gas giant. */
  fuelScoops: boolean;
  /** Tons of fuel processor: each refines 20 tons of skimmed fuel a day. */
  processorTons: number;
  /** Carries weapons (a DM on being trusted with mail). */
  armed: boolean;
  /** How many weapon mounts (turrets with weapons, barbettes, bays): poor maintenance breaks only one still there. */
  mounts: number;
  /** A streamlined hull (a needle, wedge, lifting body…): flies in any atmosphere as an aircraft does. */
  streamlined: boolean;
  /**
   * How streamlined the hull is (Core p152, High Guard's Hull Configuration table): "yes"; "partial" (a standard hull, a
   * sphere, a close structure), which may enter any atmosphere, as a streamlined ship in Atmosphere 0-3 and ponderously
   * (Pilot DM-2) in thicker air; "no" (a dispersed structure, a planetoid), which stays out of air (hullAir).
   */
  streamline: Streamlined;
  /** Built as a warship (the design's own military crewing). */
  military: boolean;
  /** Crewed by the Military column of the Crew Requirements table (High Guard p23), or the Commercial: the design's own unless
   * the owner chose otherwise (ShipChoice.military). */
  militaryCrew: boolean;
  /**
   * The crew the design calls for, by Ship-Design role, in that column. `roles`: one person doing several jobs, as a
   * design that sets its own crew may merge them ("Pilot/Astrogator"); `role` is the first of them.
   */
  crew: { role: string; roles?: string[]; label: string; count: number; salary: number }[];
  /** Staterooms, whether they are fitted for two, and low berths: for the crew and passengers. */
  staterooms: number;
  doubleOccupancy: boolean;
  lowBerths: number;
  /** The passengers the design was drawn up for (Ship-Design: they size its stewards); a guide, not a limit. */
  designedFor: { high: number; middle: number; low: number };
  /** Repair drones aboard (High Guard p55): Auto-Repair software needs them (software.ts). */
  repairDrones: boolean;
  /** Medical bays aboard (Ship-Design's flat system): with a medic, three of the wounded a bay get medical care in flight. */
  medicalBays: number;
  /** Brigs (High Guard p52): six prisoners each; captives go there first (missionplay.ts captivesAboard). */
  brigs: number;
  /** The sensor suite, and the DM it gives every sensor check (Core p181). */
  sensors: string;
  sensorDM: number;
  /** A countermeasures suite's DM on all jamming and electronic warfare (High Guard p54): 4, a military suite's 6, or 0 (countermeasuresOf). */
  countermeasures: number;
  /** Mining drones (Core p158): sets of five; a mineral detection suite (High Guard p57). For prospecting (prospect.ts). */
  miningDrones: number;
  /** Tons of armoury. */
  armoury: number;
  mineralSuite: boolean;
  /** The computer's Processing (bandwidth it can run, Jump Control apart), and the software the design carries. */
  processing: number;
  software: { software: string; level: number }[];
  /** Why the design looks built for piracy (a standing Advisory on the watch lists: law.ts), or null. */
  piratical: string | null;
}

/**
 * The DM a design's countermeasures give all its jamming and electronic warfare (High Guard p54): a military
 * countermeasures suite +6, a countermeasures suite +4, else 0. The best of them, not added.
 */
export function countermeasuresOf(d: Pick<Design, "systems">): 0 | 4 | 6 {
  const has = (id: string) => (d.systems ?? []).some((x) => "flat" in x && x.flat === id);
  return has("militaryCountermeasuresSuite") ? 6 : has("countermeasuresSuite") ? 4 : 0;
}

/** The DM a sensor suite gives every check made with it (Core p181). */
export const SENSOR_DM: Readonly<Record<string, number>> = { basic: -4, civilian: -2, military: 0, improved: 1, advanced: 2 };

/** A design's Thrust: its manoeuvre drive's, halved (rounded down) if it is concealed (High Guard), and a high-burn thruster's. */
export function thrustOf(d: Design): number {
  const m = d.manoeuvre;
  const drive = m === undefined ? 0 : typeof m === "number" ? m : m.concealed ? Math.floor(m.thrust * CONCEALED_MANOEUVRE_DRIVE.thrustFactor) : m.thrust;
  return drive + (d.highBurnThruster?.thrust ?? 0);
}

export function jumpOf(d: Design): number {
  const j = d.jump;
  return j === undefined ? 0 : typeof j === "number" ? j : j.rating;
}

/** Tons of a per-ton system in a design. */
export const perTonOf = (d: Pick<Design, "systems">, k: string): number => (d.systems ?? []).reduce((t, x) => t + ("perTon" in x && x.perTon === k ? x.tons ?? 0 : 0), 0);

/** How many of a system that comes by the piece. */
export const flatCount = (d: Pick<Design, "systems">, id: string): number => (d.systems ?? []).reduce((t, x) => t + ("flat" in x && x.flat === id ? x.quantity ?? 1 : 0), 0);

/** The hold, the fuel tanks and the hidden compartments of a design, the fuel tank compartments in the tanks (above). */
export function holdAndTanks(d: Design, s: ReturnType<typeof sheet>): { cargoCapacity: number; fuelCapacity: number; concealedTons: number; fuelCompartmentTons: number } {
  const fuelCompartmentTons = perTonOf(d, "fuelTankCompartment");
  return { cargoCapacity: s.cargoTons + fuelCompartmentTons, fuelCapacity: s.fuel.total - fuelCompartmentTons, concealedTons: perTonOf(d, "concealedCompartment"), fuelCompartmentTons };
}

/**
 * A design's summary (throws if the text is not a design), crewed military or commercial as asked, else as the design
 * says.
 */
export function shipOf(text: string, name: string, military?: boolean): Ship {
  return shipFrom(text, name, military);
}

/** Whether a design is crewed military as drawn up (throws if the text is not a design). */
export function designMilitary(text: string): boolean {
  const design = parse(text);
  if (!design) throw new Error("The ship design could not be read.");
  return design.military === true;
}

/**
 * The ship's crew posts, from Ship-Design's sheet. A design that sets its own crew has it in place of the Crew
 * Requirements table, in either column; crewed Military when she was not built so (`topUp`), each job gets the larger
 * of the design's own number and the Military column's (the user's choice, 10 December 2026), so the column's
 * captain, extra pilots, gunners and officers are posts to fill while the design's own extras (a sensor operator the
 * table doesn't ask for) stay. Gunners are topped up so in either column (`gunners`): one to each turret and barbette
 * (the user's, 10 December 2026: a gun added at a refit to a design with its own crew list had nobody to man it).
 */
function crewOf(s: ReturnType<typeof sheet>, topUp: boolean, gunners = false): Ship["crew"] {
  const crew: Ship["crew"] = s.crew.map((c) => ({ role: c.role, ...(c.roles && c.roles.length > 1 ? { roles: [...c.roles] } : {}), label: c.label, count: c.count, salary: c.salary }));
  if (!topUp && !gunners) return crew;
  const covered = (role: string) => crew.reduce((t, c) => t + ((c.roles ?? [c.role]).includes(role) ? c.count : 0), 0);
  const wanted = new Map<string, (typeof s.tableCrew)[number]>();
  for (const c of s.tableCrew) { const was = wanted.get(c.role); wanted.set(c.role, was ? { ...was, count: was.count + c.count } : c); }
  for (const [role, t] of wanted) {
    if (!topUp && role !== "gunner") continue;
    const more = t.count - covered(role);
    if (more <= 0) continue;
    const own = crew.find((c) => c.role === role && !c.roles);
    if (own) own.count += more;
    else crew.push({ role, label: t.label, count: more, salary: t.salary });
  }
  return crew;
}

/** A turret with nothing in it: no weapon. */
const emptyTurret = (w: NonNullable<Design["weapons"]>[number]): boolean => w.kind === "turret" && !("weapons" in w && w.weapons?.length);

function shipFrom(text: string, name: string, military?: boolean): Ship {
  const design = parse(text);
  if (!design) throw new Error("The ship design could not be read.");
  // The crew table's column is the only thing a design's military flag changes in Ship-Design's sheet (its crew,
  // their wages, medics and officers): the owner's choice of crewing goes in there.
  const militaryCrew = military ?? design.military === true;
  const s = sheet({ ...design, military: militaryCrew });
  return {
    name,
    type: s.name,
    tons: s.hullTons,
    jump: jumpOf(design),
    thrust: thrustOf(design),
    baseThrust: thrustOf(design),
    hullPoints: s.hullPoints,
    cost: s.purchaseCost,
    maintenance: s.maintenanceCost,
    tl: s.tl,
    power: s.powerAvailable,
    // Fuel tank compartments float in the tanks (High Guard p50: their tonnage comes from the fuel, not the hull);
    // Ship-Design takes them from the hull like any system, so they are given back to the hold and taken from the tanks.
    ...holdAndTanks(design, s),
    plantFuelPerHour: design.powerPlant.weeks > 0 ? s.fuel.powerPlant / (design.powerPlant.weeks * 7 * 24) : 0,
    // Streamlined ships have fuel scoops built in (Core p185); others only if the design fits them.
    fuelScoops: design.hull.configuration === "streamlined" || (design.systems ?? []).some((x) => "fuelScoops" in x),
    processorTons: perTonOf(design, "fuelProcessor"),
    streamlined: design.hull.configuration === "streamlined",
    streamline: HULL_CONFIGURATIONS[design.hull.configuration]?.streamlined ?? "partial",
    // Screens (meson, nuclear damper) are no weapon: combat/ships.ts mountsOf leaves them out too.
    armed: (design.weapons ?? []).some((w) => w.kind !== "screen" && !emptyTurret(w)),
    mounts: (design.weapons ?? []).reduce((t, w) => t + (emptyTurret(w) || w.kind === "pointDefence" || w.kind === "screen" ? 0 : "quantity" in w && w.quantity ? w.quantity : 1), 0),
    military: design.military === true,
    militaryCrew,
    // The marines or ship's troops the design carries (in barracks), as crew posts to hire at the Core Rulebook's Cr1,000
    // (p154): Ship-Design counts them as passengers, with no wage.
    crew: [...crewOf(s, militaryCrew && design.crew !== undefined && design.military !== true, design.crew !== undefined),
      ...(s.marines > 0 ? [{ role: "marine", label: "Marine", count: s.marines, salary: 1_000 }] : [])],
    staterooms: design.staterooms ?? 0,
    doubleOccupancy: design.doubleOccupancy === true,
    lowBerths: design.lowBerths ?? 0,
    designedFor: { high: s.passengers.high, middle: s.passengers.middle, low: s.passengers.low },
    medicalBays: flatCount(design, "medicalBay"),
    brigs: flatCount(design, "brig"),
    repairDrones: (design.systems ?? []).some((x) => "perTon" in x && x.perTon === "repairDrones"),
    sensors: design.sensors ?? "basic",
    sensorDM: SENSOR_DM[design.sensors ?? "basic"] ?? -4,
    countermeasures: countermeasuresOf(design),
    miningDrones: flatCount(design, "miningDrones"),
    armoury: flatCount(design, "armoury"),
    mineralSuite: (design.systems ?? []).some((x) => "flat" in x && x.flat === "mineralDetectionSuite"),
    processing: s.software.processing,
    software: (design.software ?? []).map((x) => ({ software: x.software, level: x.level ?? 0 })),
    piratical: piraticalWhy(design),
  };
}

/**
 * Why a design looks built for piracy, if it does (the Drinaxian Companion p76: "designs well suited to piracy such
 * as the corsair or mercenary cruiser" stand on an Advisory of their own). House rule on which: a Corsair, or a
 * civilian ship with a breaching tube, a grappling arm, or barbettes or bays.
 */
function piraticalWhy(design: NonNullable<ReturnType<typeof parse>>): string | null {
  if (/corsair/i.test(design.name)) return "a Corsair";
  if (/mercenary cruiser/i.test(design.name) && !design.military) return "a Mercenary Cruiser";
  if (design.military) return null;
  const systems = design.systems ?? [];
  const has = (k: string) => systems.some((x) => "flat" in x && x.flat === k);
  const heavy = (design.weapons ?? []).some((w) => w.kind === "barbette" || w.kind === "bay");
  const why = [has("breachingTube") ? "a breaching tube" : "", has("grapplingArm") ? "a grappling arm" : "", heavy ? "warship guns (barbettes or bays)" : ""].filter(Boolean);
  return why.length ? `a civilian ship with ${why.join(", ").replace(/, ([^,]*)$/, " and $1")}` : null;
}

/** A design's text as read back and saved again, so two copies of one design compare equal. */
function normal(text: string): string {
  const d = parse(text);
  return d ? serialise(d) : text;
}

/** The game's own designs, saved from the designer (src/shared/designs): the Fuel Skimmer. */
const OWN_DESIGNS: readonly string[] = [fuelSkimmer];

/**
 * Every design: the designer's four High Guard fixtures and its catalogue, and the game's own, smallest first. One of a
 * name: the designer's where it has the design too.
 */
const DESIGNER: readonly { name: string; tons: number; text: string }[] = [
  ...[FREE_TRADER, SCOUT_COURIER, PATROL_CORVETTE, DESTROYER_ESCORT].map((d) => ({ name: d.name, tons: d.hull.tons, text: normal(serialise(d)) })),
  ...CATALOGUE.map((e) => ({ name: e.design.name, tons: e.design.hull.tons, text: normal(serialise(e.design)) })),
];
export const DESIGNS: readonly { name: string; tons: number; text: string }[] = [
  ...OWN_DESIGNS.map((t) => { const d = parse(t); if (!d) throw new Error("A design in src/shared/designs could not be read."); return { name: d.name, tons: d.hull.tons, text: normal(t) }; })
    .filter((o) => !DESIGNER.some((d) => d.name === o.name)),
  ...DESIGNER,
].sort((a, b) => a.tons - b.tons || a.name.localeCompare(b.name));

const DEFAULT_NAME = "Kestrel's Margin";

/** The ship as chosen: its name, its design (a .ship file's text), and how she is crewed. */
export interface ShipChoice {
  name: string;
  design: string;
  /** Crewed by the Military column (true) or the Commercial (false); absent, as the design says. */
  military?: boolean;
}
/** The choice as it was last read, for as long as what is stored is the same: working it out means reading the whole design. */
let lastRead: { raw: string; choice: ShipChoice } | null = null;

export function readShipChoice(): ShipChoice {
  try {
    const raw = localStorage.getItem(SHIP_KEY);
    if (raw && raw === lastRead?.raw) return { ...lastRead.choice };
    if (raw) {
      const c = JSON.parse(raw) as Partial<ShipChoice>;
      if (typeof c.design === "string" && parse(c.design)) {
        lastRead = { raw, choice: { name: c.name?.trim() || DEFAULT_NAME, design: normal(c.design), ...(typeof c.military === "boolean" ? { military: c.military } : {}) } };
        return { ...lastRead.choice };
      }
    }
  } catch { /* fall through */ }
  // As the designer saves it, so it matches its entry in DESIGNS.
  return { name: DEFAULT_NAME, design: normal(farTrader) };
}

/**
 * Choose the ship: a new design (a .ship file's text, checked here; throws if
 * it is not one), a new name, and/or her crewing (military undefined for the
 * design's own). The crewing chosen stays through a new design unless another
 * is given. The pages reload to build it.
 */
export function writeShipChoice(c: Partial<ShipChoice>): void {
  const next = { ...readShipChoice(), ...c };
  if (typeof next.military !== "boolean" || next.military === designMilitary(next.design)) delete next.military;
  shipFrom(next.design, next.name, next.military);
  localStorage.setItem(SHIP_KEY, JSON.stringify(next));
}

/** The ship, built once per page from the choice. */
const chosen = JSON.stringify(readShipChoice());
/** Whether another has been chosen since the page was built: SHIP is the old one until it loads again. */
export const shipChanged = (): boolean => JSON.stringify(readShipChoice()) !== chosen;
export const SHIP: Ship = (() => {
  const c = readShipChoice();
  try { return shipFrom(c.design, c.name, c.military); } catch { return shipFrom(farTrader, c.name); }
})();

/**
 * Whether the ship can land in an atmosphere of this code, and the DM on its Pilot checks there (Core p152): a
 * streamlined hull anywhere; a partially streamlined one (a standard hull, a sphere, a close structure) as streamlined
 * in Atmosphere 0-3 and at DM-2 in thicker air (the user's, 9 December 2026: it was barred, as if unstreamlined); an
 * unstreamlined one only where there is no air. The book lets an unstreamlined ship try, at DM-4 and a check each minute
 * of flight costing a hull point each time it fails: not offered.
 */
export function hullAir(atm: number, s: Pick<Ship, "streamline"> = SHIP): { can: boolean; dm: number; why?: string } {
  if (atm <= 0 || s.streamline === "yes") return { can: true, dm: 0 };
  if (s.streamline === "partial") return { can: true, dm: atm <= 3 ? 0 : -2 };
  return { can: false, dm: 0, why: "An unstreamlined hull can't land where there is air" };
}

/** hullAir's DM as a Pilot check's DM, or none. */
export function hullAirDMs(atm: number): { label: string; dm: number }[] {
  const h = hullAir(atm);
  return h.dm ? [{ label: "partially streamlined, in Atmosphere 4+", dm: h.dm }] : [];
}
