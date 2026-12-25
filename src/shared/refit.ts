/**
 * Refitting the ship at a shipyard (High Guard 2022, Refitting Ships): the minor refits, which change the ship's
 * fittings without touching what she is built round; and, drawn again in the Ship Designer and brought back, the
 * major ones too (redesign.ts).
 *
 * The book: refits take place at class A or B starports. A major refit (power plant, drives, spinal mounts, launch
 * tubes) costs more and is only planned in the Ship Designer; armour and anything built into the hull can't be changed at all. A minor refit
 * changes anything else: removing a component costs a tenth of what it cost, removing it and installing a new one
 * 1.1 times the new one's price, and the work takes a tenth of the time it would take to build a ship of that size;
 * several jobs run at once, so a refit takes as long as its longest. A component may grow only into free tonnage.
 *
 * What the game offers, because it is what the game models: turrets (their weapons, single to double to triple,
 * pop-up, or a barbette in their place) on the hardpoints, the sensors, the computer, prospecting gear (a mineral detection
 * suite, mining drones), boarding gear (an armoury, a breaching tube), the fuel kit (scoops, processor, extra tankage),
 * the accommodation (staterooms, double occupancy, low berths, barracks, a medical bay, brigs), and hidden compartments (concealed
 * ones, up to 5% of the hull, and fuel tank compartments, which take their tons from the tanks: ship.ts holdAndTanks). House rules on what the book leaves
 * open: the yard's tech level caps anything newly fitted; each kind of work is charged as one job (1.1 times what is
 * fitted, or a tenth of what comes out if nothing goes in); nothing is paid back for parts taken out. A refit's time
 * goes by the job (the user's rulings: 11 December 2026, the book's tenth of the ship's build time gave a Lodestar 28
 * days to swap two turrets' weapons; 14 December 2026, the yard works one job at a time): the book's build rate, a day
 * a MCr, on what each job is charged, cut for a yard of TL12 and up (the book's Construction Time Reduction, upkeep.ts
 * yardDays), whole days, at least one; the jobs one after another, the refit queued behind
 * the yard's other work (tasks.ts addYardTask), alongside the annual overhaul.
 *
 * Double occupancy (High Guard p24, and the Core Rulebook in the same words: bunks in place of beds, two to a stateroom) costs nothing,
 * so it is a free job; the user's choice (10 December 2026): ordered on its own it takes no time in the yard.
 *
 * The refit is a change to the design (Ship-Design), worked out again by its engine: a refit it rejects (too many
 * tons, too many mounts for the hardpoints), or that leaves the power plant short, can't be ordered.
 */
import { cr, plural } from "./text";
import { type GameState } from "./game";
import { sheet, type Sheet } from "@shipdesign/engine/sheet";
import { yardDays } from "./upkeep";
import { holdAndTanks, countermeasuresOf, flatCount, perTonOf } from "./ship";
import { KIT_PART, carries, sensorRank as rank, type Kit } from "./honours";
import { samePower } from "./polity";
import { SERVICE_BY } from "./honoured";
import { shipOfDesign } from "./combat/ships";
import type { Design, WeaponChoice, SystemChoice } from "@shipdesign/engine/design";
import {
    BARBETTES, BARRACKS_TONS_PER_PASSENGER, COMPUTERS, computerRule, FLAT_SYSTEMS, FUEL_SCOOPS, HARDENED_SYSTEMS, JUMP_CONTROL_SPECIALISATION,
    LOW_BERTH, MOUNTS, PER_TON_SYSTEMS, repairDroneTons, POP_UP_MOUNTING, SENSORS, STATEROOM, TURRET_WEAPONS,
    type BarbetteWeapon, type MountKind, type SensorGrade, type TurretWeapon,
} from "@shipdesign/rules/index";
import { addYardTask } from "./tasks";
import { logDate, logged } from "./shiplog";
import { booked } from "./books";
import { servesIn } from "./bases";
import { asDrawn, changesOf, differs, MAJOR, notHer, OTHER_LABEL, type OtherCat } from "./redesign";

export type Cat = "weapons" | "sensors" | "computer" | "drones" | "mining" | "boarding" | "fuel" | "berths" | "hidden" | OtherCat;
export const CAT_LABEL: Record<Cat, string> = { weapons: "Weapons", sensors: "Sensors", computer: "Computer", drones: "Repair drones", mining: "Prospecting", boarding: "Boarding", fuel: "Fuel kit", berths: "Accommodation", hidden: "Hidden compartments", ...OTHER_LABEL };

/** A kind of component aboard: how many (or tons), what one costs (MCr), its tech level. */
interface Part { cat: Cat; id: string; label: string; n: number; cost: number; tl: number; unit?: string }

/** One hardpoint's fitting, as the refit edits it. */
export type Fitting =
  | { kind: "turret"; mount: MountKind; weapons: TurretWeapon[]; popUp: boolean }
  | { kind: "barbette"; weapon: BarbetteWeapon };

/** What a refit can change: the hardpoints' fittings (other weapons stay as they are), and the rest. */
export interface Fit {
  mounts: Fitting[];
  sensors: SensorGrade;
  /** Processing; the computer stays a core or not, and keeps its bis. */
  processing: number;
  fib: boolean;
  scoops: boolean;
  processorTons: number;
  extraFuelTons: number;
  staterooms: number;
  /** Two to a stateroom, bunks in place of beds (High Guard p24): free. */
  doubleOccupancy: boolean;
  lowBerths: number;
  /**
   * Barracks (High Guard p51), in tons: a ton sleeps a marine. The design's marine posts follow them (the user's pick
   * 1a, 16 December 2026): a post for each berth added or taken out, any marines it sleeps in staterooms kept.
   */
  barracksTons: number;
  medicalBays: number;
  /** Hidden compartments: concealed (tons, up to 5% of the hull) and in the fuel tanks (tons). */
  concealedTons: number;
  fuelCompartmentTons: number;
  /** Repair drones (High Guard p55): 1% of the hull; Auto-Repair software needs them. */
  repairDrones: boolean;
  /** For prospecting (prospect.ts): a mineral detection suite (High Guard p57) and mining drones in sets of five (p55). */
  mineralSuite: boolean;
  miningDrones: number;
  /** For boarding (combat/engine.ts): an armoury, in tons (High Guard p59: a design may carry several), and a breaching tube (p58). */
  armoury: number;
  breachingTube: boolean;
  /** Brigs (High Guard p52): six prisoners each; captives taken for a mission go there first (missionplay.ts). */
  brigs: number;
  /** A countermeasures suite (High Guard p54): its DM on jamming and electronic warfare, 4, a military suite's 6, or none. */
  countermeasures: 0 | 4 | 6;
}

const turretOrBarbette = (w: WeaponChoice) => w.kind === "turret" || w.kind === "barbette";

/** A design's fit, each turret and barbette on its own hardpoint. */
export function fitOf(d: Design): Fit {
  const mounts: Fitting[] = [];
  for (const w of d.weapons ?? []) {
    const n = "quantity" in w && w.quantity ? w.quantity : 1;
    for (let k = 0; k < n; k++) {
      if (w.kind === "turret") mounts.push({ kind: "turret", mount: w.mount, weapons: [...(w.weapons ?? [])], popUp: w.popUp === true });
      else if (w.kind === "barbette") mounts.push({ kind: "barbette", weapon: w.weapon });
    }
  }
  const sys = d.systems ?? [];
  return {
    mounts,
    sensors: d.sensors ?? "basic",
    processing: d.computer?.processing ?? 0,
    fib: d.computer?.fib === true,
    scoops: sys.some((x) => "fuelScoops" in x),
    processorTons: perTonOf(d, "fuelProcessor"),
    extraFuelTons: d.extraFuelTons ?? 0,
    staterooms: d.staterooms ?? 0,
    doubleOccupancy: d.doubleOccupancy === true,
    lowBerths: d.lowBerths ?? 0,
    barracksTons: perTonOf(d, "barracks"),
    medicalBays: flatCount(d, "medicalBay"),
    concealedTons: perTonOf(d, "concealedCompartment"),
    fuelCompartmentTons: perTonOf(d, "fuelTankCompartment"),
    repairDrones: sys.some((x) => "perTon" in x && x.perTon === "repairDrones"),
    mineralSuite: sys.some((x) => "flat" in x && x.flat === "mineralDetectionSuite"),
    miningDrones: flatCount(d, "miningDrones"),
    armoury: flatCount(d, "armoury"),
    breachingTube: sys.some((x) => "flat" in x && x.flat === "breachingTube"),
    brigs: flatCount(d, "brig"),
    countermeasures: countermeasuresOf(d),
  };
}

/** The flat systems a refit writes itself (the rest of the design's systems stay as they are). */
const REFIT_FLATS = new Set(["medicalBay", "mineralDetectionSuite", "miningDrones", "armoury", "breachingTube", "brig", "countermeasuresSuite", "militaryCountermeasuresSuite"]);
/** The countermeasures suite for each DM (Fit.countermeasures). */
const SUITE = { 4: "countermeasuresSuite", 6: "militaryCountermeasuresSuite" } as const;

/** A fitting as the design writes it. */
const choiceOf = (m: Fitting): WeaponChoice => m.kind === "turret"
  ? { kind: "turret", mount: m.mount, ...(m.weapons.length ? { weapons: [...m.weapons] } : {}), ...(m.popUp ? { popUp: true } : {}) }
  : { kind: "barbette", weapon: m.weapon };

/** A design's weapons with its turrets and barbettes replaced by these, where the first of them stood (first of all, if it had none). */
function withMounts(weapons: readonly WeaponChoice[], mounts: readonly Fitting[]): WeaponChoice[] {
  const first = Math.max(0, weapons.findIndex(turretOrBarbette)), rest = weapons.filter((w) => !turretOrBarbette(w));
  return [...rest.slice(0, first), ...mounts.map(choiceOf), ...rest.slice(first)];
}

/**
 * Move a hardpoint up or down the ship's list (the user's, 11 December 2026): free and at once, anywhere, as it
 * changes nothing aboard; the gunners take the guns in this order, the best to the first (combat/ships.ts
 * playerCrew). Only the design's weapons change: its turrets and barbettes, in their new order, where the first of
 * them stood. `labels`: the mounts' names that change with it ("Triple turret 3" becoming "Triple turret 4"), for the
 * faults that name them.
 */
export function moveMount(d: Design, from: number, to: number): { design: Design; labels: Map<string, string> } {
  const mounts = fitOf(d).mounts, ids = mounts.map((_, k) => k);
  if (from < 0 || to < 0 || from >= mounts.length || to >= mounts.length || from === to) return { design: d, labels: new Map() };
  [mounts[from], mounts[to]] = [mounts[to]!, mounts[from]!];
  [ids[from], ids[to]] = [ids[to]!, ids[from]!];
  const design: Design = { ...d, weapons: withMounts(d.weapons ?? [], mounts) };
  // Each turret and barbette's name before and after, by the fitting it is (an empty turret is no mount, and no number).
  const named = (x: Design) => shipOfDesign(x, "", false).mounts.map((m) => m.label).filter((l) => /^(\w+ turret|Fixed mount|Barbette) \d+$/.test(l));
  const armed = (m: Fitting) => m.kind === "barbette" || m.weapons.length > 0;
  const was = fitOf(d).mounts, before = named(d), after = named(design);
  const oldIds = was.map((_, k) => k).filter((k) => armed(was[k]!)), newIds = ids.filter((k) => armed(was[k]!));
  const labels = new Map<string, string>();
  if (before.length === oldIds.length && after.length === newIds.length) {
    oldIds.forEach((id, r) => { const now = after[newIds.indexOf(id)]!; if (now !== before[r]) labels.set(before[r]!, now); });
  }
  return { design, labels };
}

/** The design with a fit applied: turrets and barbettes replaced by the fit's (where the first of them stood), the rest kept. */
export function withFit(d: Design, f: Fit): Design {
  const weapons = withMounts(d.weapons ?? [], f.mounts);
  const systems: SystemChoice[] = (d.systems ?? []).filter((x) => !("fuelScoops" in x) && !("perTon" in x && (x.perTon === "fuelProcessor" || x.perTon === "concealedCompartment" || x.perTon === "fuelTankCompartment" || x.perTon === "repairDrones" || x.perTon === "barracks")) && !("flat" in x && REFIT_FLATS.has(x.flat)));
  if (f.scoops) systems.push({ fuelScoops: true });
  if (f.processorTons > 0) systems.push({ perTon: "fuelProcessor", tons: f.processorTons });
  if (f.medicalBays > 0) systems.push({ flat: "medicalBay", ...(f.medicalBays > 1 ? { quantity: f.medicalBays } : {}) });
  // Kept as the design has them, should it carry more than one.
  const kept = (id: string): SystemChoice => (d.systems ?? []).find((x) => "flat" in x && x.flat === id) ?? { flat: id } as SystemChoice;
  if (f.mineralSuite) systems.push(kept("mineralDetectionSuite"));
  if (f.miningDrones > 0) systems.push({ flat: "miningDrones", ...(f.miningDrones > 1 ? { quantity: f.miningDrones } : {}) });
  if (f.armoury > 0) systems.push({ flat: "armoury", ...(f.armoury > 1 ? { quantity: f.armoury } : {}) });
  if (f.breachingTube) systems.push(kept("breachingTube"));
  if (f.brigs > 0) systems.push({ flat: "brig", ...(f.brigs > 1 ? { quantity: f.brigs } : {}) });
  if (f.countermeasures) systems.push(kept(SUITE[f.countermeasures]));
  if (f.barracksTons > 0) systems.push({ perTon: "barracks", tons: f.barracksTons });
  if (f.concealedTons > 0) systems.push({ perTon: "concealedCompartment", tons: f.concealedTons });
  if (f.fuelCompartmentTons > 0) systems.push({ perTon: "fuelTankCompartment", tons: f.fuelCompartmentTons });
  // Sized by the rules (1% of the hull, a ton at least), as the designer leaves them.
  if (f.repairDrones) systems.push((d.systems ?? []).find((x) => "perTon" in x && x.perTon === "repairDrones") ?? { perTon: "repairDrones" });
  const { weapons: _w, systems: _s, extraFuelTons: _e, staterooms: _r, doubleOccupancy: _d, lowBerths: _l, sensors: _n, marines: _m, ...rest } = d;
  const marines = marinesWith(d, f.barracksTons);
  return {
    ...rest,
    ...(weapons.length ? { weapons } : {}),
    ...(f.sensors !== "basic" ? { sensors: f.sensors } : {}),
    ...(d.computer ? { computer: (({ fib: _f, ...c }) => ({ ...c, processing: f.processing, ...(f.fib ? { fib: true } : {}) }))(d.computer) } : {}),
    ...(systems.length ? { systems } : {}),
    ...(f.extraFuelTons > 0 ? { extraFuelTons: f.extraFuelTons } : {}),
    ...(f.staterooms > 0 ? { staterooms: f.staterooms } : {}),
    ...(f.doubleOccupancy ? { doubleOccupancy: true } : {}),
    ...(f.lowBerths > 0 ? { lowBerths: f.lowBerths } : {}),
    ...(marines > 0 ? { marines } : {}),
  };
}

/** A barracks' berths (High Guard p51: a ton each). */
const barracksBerths = (tons: number) => Math.floor(tons / BARRACKS_TONS_PER_PASSENGER);

/** The marine posts with the barracks at `tons` (Fit.barracksTons): one for each berth added or taken out. */
function marinesWith(d: Design, tons: number): number {
  return Math.max(0, (d.marines ?? 0) + barracksBerths(tons) - barracksBerths(fitOf(d).barracksTons));
}

/** Everything a refit can touch, as parts. */
function partsOf(d: Design): Part[] {
  const out = new Map<string, Part>();
  const add = (p: Omit<Part, "n">, n = 1) => { const was = out.get(p.id); if (was) was.n += n; else out.set(p.id, { ...p, n }); };
  for (const m of fitOf(d).mounts) {
    if (m.kind === "turret") {
      const r = MOUNTS[m.mount];
      add({ cat: "weapons", id: `mount:${m.mount}`, label: r.label, cost: r.cost, tl: r.tl ?? 0 });
      if (m.popUp) add({ cat: "weapons", id: "popUp", label: POP_UP_MOUNTING.label, cost: POP_UP_MOUNTING.cost, tl: POP_UP_MOUNTING.tl });
      for (const w of m.weapons) { const r2 = TURRET_WEAPONS[w]; add({ cat: "weapons", id: `w:${w}`, label: r2.label, cost: r2.cost, tl: r2.tl }); }
    } else {
      const r = BARBETTES[m.weapon];
      add({ cat: "weapons", id: `b:${m.weapon}`, label: r.label, cost: r.cost, tl: r.tl });
    }
  }
  const s = SENSORS[d.sensors ?? "basic"];
  if ((d.sensors ?? "basic") !== "basic") add({ cat: "sensors", id: `sensors:${d.sensors}`, label: `${s.label} sensors`, cost: s.cost, tl: s.tl });
  if (d.computer) {
    const r = computerRule(d.computer.processing, d.computer.core === true);
    if (r) {
      const factor = 1 + (d.computer.bis ? JUMP_CONTROL_SPECIALISATION.costFactor : 0) + (d.computer.fib ? HARDENED_SYSTEMS.costFactor : 0);
      add({ cat: "computer", id: `computer:${r.label}:${d.computer.bis ? "bis" : ""}${d.computer.fib ? "fib" : ""}`,
        label: `${r.label}${d.computer.bis ? "bis" : ""}${d.computer.fib ? "fib" : ""}`, cost: r.cost * factor, tl: r.tl });
    }
  }
  const f = fitOf(d), streamlined = d.hull.configuration === "streamlined";
  if (f.scoops) add({ cat: "fuel", id: "scoops", label: FUEL_SCOOPS.label, cost: streamlined ? 0 : FUEL_SCOOPS.cost, tl: 0 });
  if (f.processorTons > 0) add({ cat: "fuel", id: "processor", label: "fuel processor", cost: PER_TON_SYSTEMS.fuelProcessor.costPerTon, tl: PER_TON_SYSTEMS.fuelProcessor.tl ?? 0, unit: "t" }, f.processorTons);
  if (f.extraFuelTons > 0) add({ cat: "fuel", id: "tank", label: "extra fuel tankage", cost: 0, tl: 0, unit: "t" }, f.extraFuelTons);
  if (f.staterooms > 0) add({ cat: "berths", id: "stateroom", label: STATEROOM.label, cost: STATEROOM.cost, tl: 0 }, f.staterooms);
  if (f.doubleOccupancy) add({ cat: "berths", id: "double", label: DOUBLE_OCCUPANCY, cost: 0, tl: 0 });
  if (f.lowBerths > 0) add({ cat: "berths", id: "lowBerth", label: LOW_BERTH.label, cost: LOW_BERTH.cost, tl: 0 }, f.lowBerths);
  if (f.barracksTons > 0) add({ cat: "berths", id: "barracks", label: "barracks", cost: PER_TON_SYSTEMS.barracks.costPerTon, tl: PER_TON_SYSTEMS.barracks.tl ?? 0, unit: "t" }, f.barracksTons);
  if (f.medicalBays > 0) add({ cat: "berths", id: "medicalBay", label: FLAT_SYSTEMS.medicalBay.label, cost: FLAT_SYSTEMS.medicalBay.cost, tl: FLAT_SYSTEMS.medicalBay.tl ?? 0 }, f.medicalBays);
  if (f.repairDrones) {
    const tons = (d.systems ?? []).reduce((t, x) => t + ("perTon" in x && x.perTon === "repairDrones" ? x.tons ?? 0 : 0), 0) || repairDroneTons(d.hull.tons);
    add({ cat: "drones", id: `drones:${tons}`, label: `${tons} t of repair drones`, cost: tons * PER_TON_SYSTEMS.repairDrones.costPerTon, tl: PER_TON_SYSTEMS.repairDrones.tl ?? 0 });
  }
  const flat = (cat: Cat, id: keyof typeof FLAT_SYSTEMS, n: number, label?: string, unit?: string) => {
    if (n > 0) add({ cat, id, label: label ?? FLAT_SYSTEMS[id].label.toLowerCase(), cost: FLAT_SYSTEMS[id].cost, tl: FLAT_SYSTEMS[id].tl ?? 0, ...(unit ? { unit } : {}) }, n);
  };
  flat("mining", "mineralDetectionSuite", f.mineralSuite ? 1 : 0);
  flat("mining", "miningDrones", f.miningDrones, "set of five mining drones");
  flat("boarding", "armoury", f.armoury, "armoury", "t");
  flat("boarding", "breachingTube", f.breachingTube ? 1 : 0);
  flat("berths", "brig", f.brigs);
  if (f.countermeasures) flat("sensors", SUITE[f.countermeasures], 1);
  if (f.concealedTons > 0) add({ cat: "hidden", id: "concealed", label: "concealed compartment", cost: PER_TON_SYSTEMS.concealedCompartment.costPerTon, tl: 0, unit: "t" }, f.concealedTons);
  if (f.fuelCompartmentTons > 0) add({ cat: "hidden", id: "fuelCompartment", label: "fuel tank compartment", cost: PER_TON_SYSTEMS.fuelTankCompartment.costPerTon, tl: 0, unit: "t" }, f.fuelCompartmentTons);
  return [...out.values()];
}

const DOUBLE_OCCUPANCY = "double occupancy";

const partText = (p: Part, n: number) => p.unit ? `${n} ${p.unit} ${p.label}` : `${n > 1 ? `${n} × ` : ""}${p.label}`;

/** The game's side of a refit: what is aboard that has to fit afterwards, and what the yard and the account allow. */
export interface RefitContext {
  /** The yard's tech level. */
  tl: number;
  /** Whether the yard is a class A starport's: only there is a jump drive taken out or fitted (High Guard p72). */
  classA: boolean;
  credits: number;
  /** Services cost more at this starport (a flagged ship: 1.1). */
  surcharge: number;
  /** At a naval base (bases.ts): navy-surplus weapons at this share of the price, and nothing else fitted. */
  surplus?: number;
  /** Parts (partsOf ids) the yard fits free for the kit the services owe us here (freeKit), and who gives each. */
  free?: ReadonlyMap<string, string>;
  /** Tons in the hold now (cargo, spares, luggage, basic passengers bedded there). */
  cargo: number;
  fuel: number;
  /** The crew who sleep in the staterooms (not the marines in barracks), the staterooms the passengers aboard take, and low passengers aboard. */
  crewInRooms: number;
  /** The marines aboard (those beyond the marine posts sleep in the staterooms, as trade/passengers.ts berthsOf has it). */
  marines: number;
  passengerRooms: number;
  low: number;
  /** Weapon faults outstanding (a damaged or destroyed mount). */
  weaponFaults: number;
  /** The drives and plant damaged or destroyed: repaired or replaced before a refit touches them. */
  driveFaults: readonly OtherCat[];
  /** Captives held in the brigs. */
  inBrig?: number;
  /** Tons stowed in the concealed and the fuel tank compartments, and the concealed tons the ship has off its plan (a quirk). */
  inConcealed: number;
  inFuel: number;
  quirkConcealed: number;
}

export interface Job { cat: Cat; fit: string[]; out: string[]; cost: number }

export interface Quote {
  jobs: Job[];
  /** Whether the design changes at all: with no jobs, her crew list or floor plan alone, saved free. */
  changed: boolean;
  /** Cr, all told. */
  cost: number;
  days: number;
  /** Why it can't be ordered (empty: it can). */
  why: string[];
  /** Said, but no bar: fuel pumped out. */
  notes: string[];
  before: Sheet;
  after: Sheet;
  /** The design to save: the fit, at the higher of the ship's tech level and its newest part's. */
  design: Design;
  /** Running power needed (not jumping) before and after. */
  power: [number, number];
  /** The hold and the tanks before and after, with the fuel tank compartments in the tanks (ship.ts holdAndTanks). */
  hold: [number, number];
  tanks: [number, number];
}

const running = (s: Sheet) => s.powerRequirements.filter((p) => !p.whenJumping).reduce((t, p) => t + p.power, 0);

/** A refit's bill, time and checks: from a design to the same design with another fit, or to one drawn again (redesign.ts). */
export function quoteRefit(d: Design, f: Fit, ctx: RefitContext, drawn?: Design): Quote {
  const was = partsOf(d), next0 = withFit(drawn ? asDrawn(d, drawn) : d, f), now = partsOf(next0);
  // fitCr is charged; timeCr, with the kit fitted free, sets the yard's days.
  const jobs = new Map<Cat, { fit: string[]; out: string[]; fitCr: number; timeCr: number; outCr: number }>();
  const job = (c: Cat) => { let j = jobs.get(c); if (!j) jobs.set(c, (j = { fit: [], out: [], fitCr: 0, timeCr: 0, outCr: 0 })); return j; };
  let tl = d.tl;
  const why: string[] = [];
  for (const p of now) {
    const n = p.n - (was.find((x) => x.id === p.id)?.n ?? 0);
    if (n <= 0) continue;
    const j = job(p.cat), by = ctx.free?.get(p.id);
    j.fit.push(by ? `${partText(p, n)}, free from ${by}` : partText(p, n)); j.timeCr += p.cost * n; j.fitCr += by ? 0 : p.cost * n; tl = Math.max(tl, p.tl);
    // The services' kit is theirs, fitted whatever the yard's own tech level (the user's, 18 December 2026).
    if (p.tl > ctx.tl && !by) why.push(`${p.label} is TL${p.tl}; this yard is TL${ctx.tl}.`);
  }
  for (const p of was) {
    const n = p.n - (now.find((x) => x.id === p.id)?.n ?? 0);
    if (n <= 0) continue;
    const j = job(p.cat);
    j.out.push(partText(p, n)); j.outCr += p.cost * n;
  }
  // Another hull or armour: no refit of her at all, so nothing to price.
  const other = drawn ? notHer(d, next0) : [];
  if (other.length) { jobs.clear(); why.splice(0, Infinity, ...other); }
  else if (drawn) {
    // What Engineering's page doesn't fit, from the design sheets; its tech level by what the yard's own would reject.
    const page = withFit(d, f), at = (x: Design, n: number) => sheet({ ...x, tl: n });
    const known = new Set(at(page, ctx.tl).problems.map((p) => p.message));
    for (const p of at(next0, ctx.tl).problems) if (p.severity === "error" && /\bTL ?\d/.test(p.message) && !known.has(p.message)) why.push(`${p.message} This yard is TL${ctx.tl}.`);
    // She is of the tech level her newest part needs, and no higher.
    const least = (n: number) => at(next0, n).problems.filter((p) => p.severity === "error").length;
    const top = Math.max(tl, ctx.tl), fewest = least(top);
    while (tl < top && least(tl) > fewest) tl++;
    for (const c of changesOf(d, next0, [sheet(d), at(next0, tl)])) {
      const j = job(c.cat);
      if (c.fit) j.fit.push(c.fit);
      if (c.out) j.out.push(c.out);
      j.fitCr += c.fitCr; j.timeCr += c.fitCr; j.outCr += c.outCr;
      if (c.why) why.push(c.why);
    }
    if (jobs.has("jump") && !ctx.classA) why.push("A jump drive is only taken out or fitted at a class A starport (High Guard p72).");
    for (const c of ctx.driveFaults) if (jobs.has(c)) why.push(`The ${OTHER_LABEL[c].toLowerCase()} is damaged: repair or replace it before refitting it.`);
  }
  const design: Design = { ...next0, tl };
  const before = sheet(d), after = sheet(design);
  // The tanks sized for another jump or more weeks: tonnage, and no price (the extra tankage is a part of its own).
  const sized = (s: Sheet) => s.fuel.total - s.fuel.extra;
  if (drawn && !other.length && Math.abs(sized(after) - sized(before)) > 1e-6) job("fuel").fit.push(`fuel tanks of ${after.fuel.total} t, for ${after.lines.find((l) => l.key === "fuel")?.label ?? "her drives"}`);
  // Each job's days: a day a MCr of what it is charged, cut for a high-tech yard, at least a day; the jobs one after another.
  let days = 0;
  const list: Job[] = (Object.keys(CAT_LABEL) as Cat[]).filter((c) => jobs.has(c)).map((c) => {
    const j = jobs.get(c)!;
    // Removing and installing: 1.1 times the new; only removing: a tenth of the old. A major refit: 1.5 times, and half;
    // its days by the part's own price, as a replaced jump drive's (upkeep.ts replaceDays).
    const major = MAJOR.has(c), mcr = j.fit.length ? j.fitCr * (major ? 1.5 : 1.1) : j.outCr * (major ? 0.5 : 0.1);
    days += yardDays(j.fit.length ? j.timeCr * (major ? 1 : 1.1) : mcr, ctx.tl);
    return { cat: c, fit: j.fit, out: j.out, cost: Math.round(mcr * 1_000_000 * ctx.surcharge * (ctx.surplus && c === "weapons" ? ctx.surplus : 1)) };
  });
  if (ctx.surplus && list.some((j) => j.cat !== "weapons")) why.push("A naval base fits navy-surplus weapons, turrets and barbettes only: the rest needs a shipyard.");
  const cost = list.reduce((t, j) => t + j.cost, 0);
  // Double occupancy alone is bunks for beds: no time in the yard.
  const bunksOnly = list.length > 0 && list.every((j) => j.cat === "berths" && [...j.fit, ...j.out].every((x) => x === DOUBLE_OCCUPANCY));
  if (bunksOnly) days = 0;
  // The design engine's own checks: anything it now rejects that it didn't before.
  const old = new Set(before.problems.filter((p) => p.severity === "error").map((p) => p.message));
  for (const p of after.problems) if (p.severity === "error" && !old.has(p.message) && !other.length && !why.some((w) => w.startsWith(p.message))) why.push(p.message);
  const power: [number, number] = [running(before), running(after)];
  if (!other.length && power[1] > after.powerAvailable && power[1] > power[0]) why.push(`Everything running would need ${power[1]} power; the plant makes ${after.powerAvailable}.`);
  const capWas = holdAndTanks(d, before), capNow = holdAndTanks(design, after);
  if (ctx.cargo > capNow.cargoCapacity + 1e-9) why.push(`The hold carries ${ctx.cargo} t; the refit leaves room for ${capNow.cargoCapacity} t.`);
  if (ctx.inConcealed > capNow.concealedTons + ctx.quirkConcealed + 1e-9) why.push(`${ctx.inConcealed} t is stowed in the concealed compartments; the refit leaves ${capNow.concealedTons + ctx.quirkConcealed} t of them. Bring some out first.`);
  if (ctx.inFuel > capNow.fuelCompartmentTons + 1e-9) why.push(`${ctx.inFuel} t is stowed in the fuel tank compartments; the refit leaves ${capNow.fuelCompartmentTons} t of them. Bring some out first.`);
  if (capNow.fuelCompartmentTons > capWas.fuelCompartmentTons && capNow.fuelCapacity < 1) why.push("The fuel tank compartments would leave no room for fuel.");
  // Marines put out of the barracks move into the staterooms (berthsOf: the posts are the barracks' places).
  const moved = Math.min(d.marines ?? 0, ctx.marines) - Math.min(design.marines ?? 0, ctx.marines);
  const rooms = Math.ceil((ctx.crewInRooms + moved) / (design.doubleOccupancy ? 2 : 1)) + ctx.passengerRooms;
  if (rooms > (design.staterooms ?? 0)) why.push(`The crew and passengers aboard need ${rooms} staterooms${design.doubleOccupancy ? " with double occupancy" : ""}; the refit leaves ${design.staterooms ?? 0}.`);
  const brigRoom = fitOf(design).brigs * 6;
  if ((ctx.inBrig ?? 0) > brigRoom) why.push(`${ctx.inBrig} captives are held in the brigs; the refit leaves room for ${brigRoom}.`);
  if (ctx.low > (design.lowBerths ?? 0)) why.push(`${ctx.low} low passengers are aboard; the refit leaves ${design.lowBerths ?? 0} low berths.`);
  if (ctx.weaponFaults && (["weapons", "heavy", "spinal"] as Cat[]).some((c) => jobs.has(c))) why.push("A weapon is damaged or destroyed: repair or replace it before refitting the weapons.");
  if (list.length && cost > ctx.credits) why.push(`The account is ${cr(cost - ctx.credits)} short.`);
  const notes: string[] = [];
  if (ctx.fuel > capNow.fuelCapacity + 1e-9) notes.push(`${Math.round(ctx.fuel - capNow.fuelCapacity)} t of fuel will be pumped out: the tanks hold ${capNow.fuelCapacity} t after.`);
  return { jobs: list, changed: list.length > 0 || (!!drawn && !other.length && differs(withFit(d, fitOf(d)), { ...next0, tl: d.tl })), cost, days, why, notes, before, after, design, power, hold: [capWas.cargoCapacity, capNow.cargoCapacity], tanks: [capWas.fuelCapacity, capNow.fuelCapacity] };
}

/** The mounts a hardpoint can take, the weapons a turret can carry, the computers a refit can fit (the same kind as now). */
export const MOUNT_KINDS: readonly MountKind[] = ["fixed", "single", "double", "triple"];
export const TURRET_WEAPON_KINDS = Object.keys(TURRET_WEAPONS) as TurretWeapon[];
export const BARBETTE_KINDS = Object.keys(BARBETTES) as BarbetteWeapon[];
export const SENSOR_GRADES = Object.keys(SENSORS) as SensorGrade[];
export const computersFor = (d: Design) => COMPUTERS.filter((c) => c.core === (d.computer?.core === true));
export { MOUNTS, TURRET_WEAPONS, BARBETTES, SENSORS };

// ---- Kit the services owe us (honours.ts; the user's, 18 December 2026) ----


/** The kit owed (ShipState.kitOwed) a design doesn't carry yet: what is aboard already isn't fitted twice. */
export const kitDue = (g: GameState, d: Design): NonNullable<GameState["ship"]["kitOwed"]> => (g.ship.kitOwed ?? []).filter((k) => !carries(fitOf(d), k.what));

/** Who gives a kit owed: the contact's service, else the service that gives that kit. */
export function kitBy(g: GameState, k: { what: Kit; from: string }): string {
  const by = (g.ship.regulars ?? []).find((r) => r.who === k.from);
  return SERVICE_BY[(by && servesIn(by)) ?? (k.what === "advanced sensors" ? "scout" : "naval")];
}

/**
 * The parts (partsOf ids) a yard in a polity fits free for the kit owed there, and who gives each: a sensor grade
 * owed covers any grade above the ship's up to it (never down); a suite owed, that suite. Book time, no charge.
 */
export function freeKit(g: GameState, d: Design, auth: string): Map<string, string> {
  const out = new Map<string, string>(), now = rank(fitOf(d).sensors);
  for (const k of kitDue(g, d).filter((x) => samePower(x.auth, auth))) {
    const p = KIT_PART[k.what], by = kitBy(g, k);
    if ("cm" in p) out.set(SUITE[p.cm], by);
    else for (const s of SENSOR_GRADES.filter((x) => rank(x) > now && rank(x) <= rank(p.grade))) out.set(`sensors:${s}`, by);
  }
  return out;
}

/** The task while the yard works: the ship stays put until it is done (the bridge HUD can fast-forward it). */
const REFITTING = "Refitting at the shipyard";

/**
 * Order a refit: paid now, the ship in the yard for its days. The mortgage stays on the price the ship was bought
 * at (pinned here if it was the design's); what the refit adds to (or takes off) the ship's worth is kept apart, for
 * the yard's trade-in and a repossession's sale. Fuel the new tanks can't hold is pumped out. The caller then saves
 * the new design (writeShipChoice) and reloads both windows.
 */
export function orderRefit(g: GameState, q: Quote, shipCostMCr: number, where: string): GameState {
  const price = g.ship.price ?? Math.round(shipCostMCr * 1_000_000);
  const refitValue = (g.ship.refitValue ?? 0) + Math.round((q.after.purchaseCost - q.before.purchaseCost) * 1_000_000);
  const fuel = Math.min(g.ship.fuel, q.tanks[1]), unrefined = Math.min(g.ship.unrefined ?? 0, fuel);
  const what = q.jobs.map((j) => `${CAT_LABEL[j.cat].toLowerCase()} (${[j.fit.length ? `fitted ${j.fit.join(", ")}` : "", j.out.length ? `took out ${j.out.join(", ")}` : ""].filter(Boolean).join("; ")})`).join(", ");
  const line = `${q.days ? "Ordered a refit" : "Refitted"} at ${where}: ${what}. ${q.cost ? `${cr(q.cost)}` : "No charge"}, ${q.days ? `${plural(q.days, "day")} in the yard` : "no time in the yard"}.`;
  // Kit owed now aboard is given (honours.ts): off the list, wherever it was owed.
  const kitOwed = kitDue(g, q.design), given = kitOwed.length !== (g.ship.kitOwed ?? []).length;
  const next: GameState = { ...g, ship: { ...g.ship, price, refitValue, fuel, ...(g.ship.unrefined !== undefined ? { unrefined } : {}), ...(given ? { kitOwed } : {}),
    credits: g.ship.credits - q.cost, books: booked(g.ship, "refits", -q.cost), log: logged(g, line) } };
  return q.days ? addYardTask(next, { kind: "refit", label: REFITTING, hours: q.days * 24, log: `${logDate(g)} The refit at ${where} is done.` }) : next;
}
