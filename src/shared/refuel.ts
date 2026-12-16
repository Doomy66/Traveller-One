/**
 * Where the ship can take on fuel, what it costs and how long it takes
 * (Mongoose 2022: CRB pp154, 156-157, 185, 257).
 *
 * - At a starport (docked at the highport, or landed): refined fuel at
 *   Cr500 a ton at class A and B, and unrefined at Cr100 there and at C and D
 *   (and at the lesser spaceports F and G); none at E, H or X. Refuelling
 *   takes 1D hours (a span: anything up to six).
 * - At a gas giant, with fuel scoops: skimmed for nothing, unrefined, in a
 *   layer of its atmosphere (skimming.ts: Companion pp163-164).
 * - A fuel processor refines 20 tons a day for each ton of processor. It
 *   runs on its own (game.ts, later()): unrefined fuel aboard is refined as
 *   time passes, wherever the ship is.
 * - Unrefined fuel in the tanks is DM-2 on the jump roll (jumping.ts).
 *
 * Each runs as a task (game.ts): the ship is busy until it is done, and the
 * fuel is in the tanks at the end.
 *
 * - Wild Refuel: landed in the wilds on a world or moon with water, pumping it aboard through the ship's scoops
 *   to crack into hydrogen (CRB p156: "from bodies of water using hoses"). Rates from the Drinaxian Companion
 *   (p75), per Fuel Transfer Unit (each full 25 tons of fuel tankage, at least one): liquid water 3D3 tons an
 *   hour, a large ice deposit 1D. House rules (the user's): hydrographics 1+; water if the world's mean
 *   temperature is above freezing, else ice, landing out on the frozen sea; on dry ground right at the
 *   shoreline otherwise; not where the world has a good port (starport A to C, or a good spaceport, F) or
 *   Law Level 6+, where the authorities keep ships to the port; a hull that can land in its air (ship.ts hullAir); and an Average (8+)
 *   Pilot check to set down on unprepared ground (piloting.ts), a failure costing 1D hull points.
 */
import { atBaseStation } from "./bases";
import { SHIP, hullAir } from "./ship";
import type { Body } from "./bodies";
import { portOf } from "./bodies";
import type { Location } from "./travel";
import { booked, addTask, logDate, type GameState } from "./game";
import { spanD } from "./rules";
import { ehexDigit } from "./skills";
import { LAYER, skimHoursTypical, type SkimLayer, skimRun } from "./skimming";
import { planetDetail } from "@planethex/gen/detail";
import type { World } from "./universe";
import { portFeature, type Lacks } from "./ports";
import { worldSettings, type StarSystem } from "@planethex/gen/system";
import type { CrewMember } from "./crew";
import { pilotCheck } from "./piloting";

const digit = (uwp: string, i: number) => ehexDigit(uwp[i]);

/** Fuel Transfer Units (Drinax p75): one for each full 25 tons of fuel tankage, at least one. */
export const ftu = () => Math.max(1, Math.floor(SHIP.fuelCapacity / 25));

/**
 * Whether a main world can be wild-refuelled, from its UWP alone (for the course planner, which can't generate every
 * system it looks at): as wildWater, a world with water or ice and no good port, Law Level under 6, a hull that can land
 * in its air (ship.ts hullAir).
 */
export function wildAtUwp(uwp: string, portSells = true): boolean {
  return digit(uwp, 1) > 0 && digit(uwp, 3) >= 1 && !(portSells && "ABCF".includes(uwp[0]!.toUpperCase())) && digit(uwp, 6) < 6 && hullAir(digit(uwp, 2)).can;
}

/**
 * The fuel a world's main starport sells, for its class (portFuel) and its feature (ports.ts): a port short of fuel
 * sells none, one short of refined fuel only unrefined. A feature is for good, so courses and Astrogation count it.
 */
export function portFuelOf(w: World): "refined" | "unrefined" | null {
  return withLack(portFuel(w.profile.starport), portFeature(w)?.lacks);
}

function withLack(sells: "refined" | "unrefined" | null, lacks: Lacks | undefined): "refined" | "unrefined" | null {
  return lacks === "fuel" ? null : lacks === "refined" && sells === "refined" ? "unrefined" : sells;
}

/** Whether a body can be wild-refuelled, and if so from water or ice; or why not. */
export function wildWater(b: Body, system: StarSystem, portSells = true): { kind: "water" | "ice" } | { why: string } | null {
  if (!b.uwp || !b.seed || (b.kind !== "world" && b.kind !== "moon") || digit(b.uwp, 1) === 0) return null;
  if (digit(b.uwp, 3) < 1) return null;
  const port = b.uwp[0]!.toUpperCase(), law = digit(b.uwp, 6);
  if (portSells && "ABCF".includes(port)) return { why: `${b.name} has a ${"ABC".includes(port) ? `class ${port} starport` : "good spaceport"}: ships take on fuel there, not in the wilds` };
  if (law >= 6) return { why: `${b.name}'s Law Level is ${law}: its authorities keep ships to the port` };
  const air = hullAir(digit(b.uwp, 2));
  if (!air.can) return { why: air.why! };
  const index = b.kind === "moon" && b.parent ? b.parent.orbit.index : b.orbit.index;
  const tempK = planetDetail(b.seed, b.uwp, worldSettings(system, index)).meanTempK;
  return { kind: tempK >= 273 ? "water" : "ice" };
}

export interface FuelOption {
  /** What the button says, and what the HUD calls it while it runs. */
  label: string;
  task: string;
  /** "1D hours", "about 14 hours". */
  timeText: string;
  /** Roll how long it takes, when it starts. */
  hours: () => number;
  cost: number;
  /** What it adds to the tanks: fuel, and how much of it unrefined (negative: refined away). */
  fuel: number;
  unrefined: number;
  /** Bought at a port: the grade, and the bodies it was offered at (takeFuel looks again before it is paid for). */
  port?: { kind: "refined" | "unrefined"; at: Body; main: Body | undefined };
  /** Why it cannot be done, if it cannot. */
  blocked?: string;
  /** A skim: the layer of the gas giant's atmosphere it is made in (skimming.ts skimRun rolls it). */
  layer?: SkimLayer;
}

const PRICE = { refined: 500, unrefined: 100 } as const;

function portFuel(cls: string): "refined" | "unrefined" | null {
  if (cls === "A" || cls === "B") return "refined";
  if (cls === "C" || cls === "D" || cls === "F" || cls === "G") return "unrefined";
  return null;
}

/** The grades a port sells: A and B both, C, D, F and G unrefined only. */
function gradesAt(cls: string): ("refined" | "unrefined")[] {
  const best = portFuel(cls);
  return best === "refined" ? ["refined", "unrefined"] : best ? ["unrefined"] : [];
}

/**
 * The grades sold where the ship is. A corsair base's landing field (corsair.ts): unrefined fuel, as at a class D port.
 * Docked at a base's station (bases.ts): refined fuel only (CRB pp259-260), as the base gives its own ships (house rule:
 * to any ship it lets dock), at the starport's price.
 */
function soldAt(loc: Location, at: Body, main: Body | undefined): ("refined" | "unrefined")[] {
  const port = loc.mode === "docked" ? (atBaseStation(loc) ? "A" : main && portOf(main)) : loc.mode === "landed" && !loc.site ? portOf(at)
    : loc.mode === "landed" && loc.site === "spot" && loc.spot?.base ? "D" : null;
  return port ? gradesAt(port).filter((k) => !atBaseStation(loc) || k === "refined") : [];
}

/** Fuel already on its way into the tanks from tasks under way. */
function pending(g: GameState): number {
  return (g.ship.busy?.tasks ?? []).reduce((s, t) => s + (t.fuel ?? 0), 0);
}

/** What can be done about fuel here and now. */
export function fuelOptions(g: GameState, loc: Location, at: Body, main: Body | undefined, surcharge = 1): FuelOption[] {
  const room = Math.max(0, Math.round((SHIP.fuelCapacity - g.ship.fuel - pending(g)) * 10) / 10);
  const out: FuelOption[] = [];
  const sold = soldAt(loc, at, main);
  if (sold.length && room > 0.5) {
    for (const kind of sold) {
      const cost = Math.round(room * PRICE[kind] * surcharge);
      const broke = cost > g.ship.credits ? { blocked: `Not enough credits: Cr${g.ship.credits.toLocaleString()}` } : {};
      out.push({
        label: `Buy: ${Math.round(room)} t ${kind} · Cr${cost.toLocaleString()}`, task: "Refuelling", timeText: "up to 6 hours", hours: () => spanD(1),
        cost, fuel: room, unrefined: kind === "unrefined" ? room : 0, ...broke, port: { kind, at, main },
      });
    }
  }
  // Landed in the wilds: water pumped aboard, or ice melted, a few tons an hour (Drinax p75).
  if (loc.mode === "landed" && (loc.site === "shore" || loc.site === "ice") && room > 0.5) {
    const ice = loc.site === "ice", n = ftu();
    const d3 = () => Math.floor(Math.random() * 3) + 1, d6 = () => Math.floor(Math.random() * 6) + 1;
    const typical = (ice ? 3.5 : 6) * n;
    out.push({
      label: `${ice ? "Melt ice" : "Pump water"}: ${Math.round(room)} t unrefined`, task: ice ? "Melting ice for fuel" : "Pumping water for fuel",
      timeText: `about ${Math.max(1, Math.round(room / typical))} hours (${ice ? "1D" : "3D3"} tons an hour${n > 1 ? ` for each of ${n} transfer units` : ""})`,
      hours: () => room / Math.max(1, (ice ? d6() : d3() + d3() + d3()) * n), cost: 0, fuel: room, unrefined: room,
    });
  }
  if (loc.mode === "orbit" && at.kind === "giant" && room > 0.5) {
    if (!SHIP.fuelScoops) {
      out.push({ label: "Skim fuel", task: "", timeText: "", hours: () => 0, cost: 0, fuel: 0, unrefined: 0, blocked: "No fuel scoops" });
    } else {
      // In the layer of the giant's atmosphere picked (skimming.ts): the deeper, the quicker and the rougher.
      for (const layer of [4, 3, 2] as const) {
        const L = LAYER[layer], h = skimHoursTypical(room, layer);
        out.push({ label: `Skim: ${Math.round(room)} t unrefined in the ${L.name}${L.dm ? ` (Pilot DM${L.dm})` : ""}`, task: "Skimming fuel",
          timeText: `about ${h < 1.5 ? `${Math.max(1, Math.round(h * 60))} minutes` : `${Math.round(h)} hours`}`, hours: () => h, cost: 0, fuel: room, unrefined: room, layer });
      }
    }
  }
  return out;
}

/** Where the ship can refuel in a system, in a few words (for Astrogation's route). */
export { portFuel };

/**
 * What fuel this ship can take on at a body, for Astrogation: Refined or Unrefined from its port, Wild Refuelling
 * (wildWater allows it there), Gas Giant (one to skim, with fuel scoops).
 */
export function fuelAt(b: Body, system: StarSystem, mainLacks?: Lacks): ("Refined" | "Unrefined" | "Wild Refuelling" | "Gas Giant")[] {
  if (b.kind === "giant") return SHIP.fuelScoops ? ["Gas Giant"] : [];
  // The main world's starport short of fuel or of refined fuel (ports.ts, a feature).
  const port = portOf(b), sells = port ? withLack(portFuel(port), b.main ? mainLacks : undefined) : null;
  const wild = wildWater(b, system, !(b.main && mainLacks === "fuel"));
  return [...(sells ? [sells === "refined" ? "Refined" as const : "Unrefined" as const] : []), ...(wild && "kind" in wild ? ["Wild Refuelling" as const] : [])];
}

/**
 * Take up a fuel option: paid for now, the fuel in the tanks when the task ends. Null if it can't be done: blocked, or
 * bought fuel where the ship is no longer at a port that sells it.
 */
export function takeFuel(g: GameState, crew: readonly CrewMember[], o: FuelOption): GameState | null {
  if (o.blocked || (o.port && (g.ship.trip || g.ship.jump || !soldAt(g.ship.loc, o.port.at, o.port.main).includes(o.port.kind)))) return null;
  const g1 = { ...g, ship: { ...g.ship, credits: g.ship.credits - o.cost, books: booked(g.ship, "fuel", -o.cost) } };
  // Skimming a gas giant: down through its layers, the passes, and back up, rolled now (skimming.ts, Companion pp163-164).
  if (o.layer) {
    const s = skimRun(o.layer, o.fuel, (target, extra) => pilotCheck(g1, crew, target, extra), Math.round(g1.ship.condition * SHIP.hullPoints));
    return addTask(g1, { kind: "skim", label: o.task, hours: s.hours, fuel: s.fuel, unrefined: s.fuel, hud: true, ...(s.layer > 1 ? { layer: s.layer as 2 | 3 | 4 } : {}), log: `${logDate(g1)} ${s.text}`,
      ...(s.hull ? { condition: -s.hull / SHIP.hullPoints } : {}) });
  }
  return addTask(g1, { kind: "refuel", label: o.task, hours: o.hours(), fuel: o.fuel, unrefined: o.unrefined });
}
