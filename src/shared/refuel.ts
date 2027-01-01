/**
 * Where the ship can take on fuel, what it costs and how long it takes
 * (Mongoose 2022: CRB pp154, 156-157, 185, 257).
 *
 * - At a starport (docked at the highport, or landed): refined fuel at
 *   Cr500 a ton at class A and B, and unrefined at Cr100 there and at C and D
 *   (and at the lesser spaceports F and G); none at E, H or X. Refuelling
 *   takes 1D hours (a span: half an hour to six and a half, rules.ts spanD).
 * - At a gas giant, with fuel scoops: skimmed for nothing, unrefined, in a
 *   layer of its atmosphere (skimming.ts: Companion pp163-164).
 * - A fuel processor refines 20 tons a day for each ton of processor. It
 *   runs on its own (gameclock.ts, later()): unrefined fuel aboard is refined as
 *   time passes, wherever the ship is.
 * - Unrefined fuel in the tanks is DM-2 on the jump roll (jumping.ts).
 *
 * Each runs as a task (tasks.ts): the ship is busy until it is done, and the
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
import { cr, possessive } from "./text";
import { tenths } from "./trade/cargo";
import { atBaseStation } from "./bases";
import { SHIP, hullAir } from "./ship";
import { starportOf } from "./starport";
import { type Body, portOf } from "./bodies";
import type { Location } from "./travel";
import { type GameState } from "./game";
import { d6, spanD } from "./rules";
import { ehexDigit } from "./skills";
import { LAYER, skimHoursTypical, type SkimLayer, skimRun } from "./skimming";
import { planetDetail } from "@planethex/gen/detail";
import { type Lacks } from "./ports";
import { worldSettings, type StarSystem } from "@planethex/gen/system";
import type { CrewMember } from "./crew";
import { pilotCheck } from "./piloting";
import { addTask, courtFirst } from "./tasks";
import { logDate } from "./shiplog";
import { booked } from "./books";
import { honourText } from "./honoured";

export const digit = (uwp: string, i: number) => ehexDigit(uwp[i]);

/** Fuel Transfer Units (Drinax p75): one for each full 25 tons of fuel tankage, at least one. */
export const ftu = () => Math.max(1, Math.floor(SHIP.fuelCapacity / 25));

export function withLack(sells: "refined" | "unrefined" | null, lacks: Lacks | undefined): "refined" | "unrefined" | null {
  return lacks === "fuel" ? null : lacks === "refined" && sells === "refined" ? "unrefined" : sells;
}

/**
 * Whether this hull can reach a world's port fuel (the playtest: an unstreamlined ship stranded beside a downport it
 * couldn't land at, offered no SOS): from a highport in orbit, or landing where its air lets it.
 */
export const portFuelReachable = (uwp: string, seed: string): boolean => hullAir(digit(uwp, 2)).can || starportOf(uwp, seed).highport;

/**
 * Why a world's law bars landing away from its port, or null: at Law Level 6+ its authorities keep ships to the port, for
 * fuel or anything else (house rule, the user's, 23 December 2026), and on a reserve at any (28 December 2026). A corsair base's field answers to no law (course.ts).
 */
export function lawBarsWild(b: Body): string | null {
  if (b.reserve) return `${b.name} is a reserve: nobody may land there away from its port`;
  const law = b.uwp ? digit(b.uwp, 6) : 0;
  return law >= 6 ? `${possessive(b.name)} Law Level is ${law}: its authorities keep ships to the port` : null;
}

/** Whether a body can be wild-refuelled, and if so from water or ice; or why not. */
export function wildWater(b: Body, system: StarSystem, portSells = true): { kind: "water" | "ice" } | { why: string } | null {
  if (!b.uwp || !b.seed || (b.kind !== "world" && b.kind !== "moon") || digit(b.uwp, 1) === 0) return null;
  if (digit(b.uwp, 3) < 1) return null;
  const port = b.uwp[0]!.toUpperCase(), barred = lawBarsWild(b);
  if (portSells && "ABCF".includes(port)) return { why: `${b.name} has a ${"ABC".includes(port) ? `class ${port} starport` : "good spaceport"}: ships take on fuel there, not in the wilds` };
  if (barred) return { why: barred };
  const air = hullAir(digit(b.uwp, 2));
  if (!air.can) return { why: air.why! };
  const index = b.kind === "moon" && b.parent ? b.parent.orbit.index : b.orbit.index;
  const tempK = planetDetail(b.seed, b.uwp, worldSettings(system, index)).meanTempK;
  return { kind: tempK >= 273 ? "water" : "ice" };
}

/** Down in the wilds where there is water to pump or ice to melt: not just anywhere away from a port. */
export const atWater = (loc: Location): boolean => loc.mode === "landed" && (loc.site === "shore" || loc.site === "ice" || !!loc.spot?.on);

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
  /** Given free, and by whom (honoured.ts freeFuelBy): "the Navy". */
  free?: string;
}

const PRICE = { refined: 500, unrefined: 100 } as const;

export function portFuel(cls: string): "refined" | "unrefined" | null {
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
    : loc.mode === "landed" && loc.site === "spot" && loc.spot?.base && !loc.spot.raid ? "D" : null;
  return port ? gradesAt(port).filter((k) => !atBaseStation(loc) || k === "refined") : [];
}

/** Fuel already on its way into the tanks from tasks under way. */
export function fuelComing(g: GameState): number {
  return (g.ship.busy?.tasks ?? []).reduce((s, t) => s + (t.fuel ?? 0), 0);
}

/**
 * What can be done about fuel here and now: nothing while a court waits to hear us. `free`: who gives the port's fuel
 * free (honoured.ts freeFuelBy; the user's, 18 December 2026), and then only its best grade is offered.
 */
export function fuelOptions(g: GameState, loc: Location, at: Body, main: Body | undefined, surcharge = 1, free?: string | null): FuelOption[] {
  const room = Math.max(0, Math.round((SHIP.fuelCapacity - g.ship.fuel - fuelComing(g)) * 10) / 10);
  // Half a ton short is full, unless that is a day's fuel for the plant (playtest, 30 December 2026: a Type CT stranded again for the half ton no port would sell her).
  const wants = room > Math.min(0.5, Math.max(0.05, SHIP.plantFuelPerHour * 24)), said = (t: number) => (t < 1 ? tenths(t) : Math.round(t));
  const out: FuelOption[] = [];
  const sold = soldAt(loc, at, main).slice(0, free ? 1 : undefined);
  if (sold.length && wants) {
    for (const kind of sold) {
      // As much as the account runs to, if it can't fill her.
      const each = PRICE[kind] * surcharge, afford = free ? room : Math.floor(Math.max(0, g.ship.credits) / each), tons = room < 1 || afford >= 1 ? Math.min(room, afford) : room;
      const cost = free ? 0 : Math.round(tons * each);
      const broke = cost > g.ship.credits ? { blocked: `Not enough credits: ${cr(g.ship.credits)}` } : {};
      out.push({
        label: free ? `Take on ${said(room)} t ${kind} · ${honourText(free)}` : `Buy: ${said(tons)} t ${kind} · ${cr(cost)}${tons < room ? ` (of ${Math.round(room)} t: all we can afford)` : ""}`, task: "Refuelling", timeText: "1D hours", hours: () => spanD(1),
        cost, fuel: tons, unrefined: kind === "unrefined" ? tons : 0, ...broke, port: { kind, at, main }, ...(free ? { free } : {}),
      });
    }
  }
  // Landed in the wilds: water pumped aboard, or ice melted, a few tons an hour (Drinax p75).
  if (atWater(loc) && wants) {
    const ice = loc.site === "ice" || loc.spot?.on === "ice", n = ftu();
    const d3 = () => Math.floor(Math.random() * 3) + 1;
    const typical = (ice ? 3.5 : 6) * n;
    out.push({
      label: `${ice ? "Melt ice" : "Pump water"}: ${said(room)} t unrefined`, task: ice ? "Melting ice for fuel" : "Pumping water for fuel",
      timeText: `about ${Math.max(1, Math.round(room / typical))} hours (${ice ? "1D" : "3D3"} tons an hour${n > 1 ? ` for each of ${n} transfer units` : ""})`,
      hours: () => room / Math.max(1, (ice ? d6() : d3() + d3() + d3()) * n), cost: 0, fuel: room, unrefined: room,
    });
  }
  if (loc.mode === "orbit" && at.kind === "giant" && room > 0.5) {
    if (!SHIP.fuelScoops) {
      out.push({ label: "Skim fuel", task: "", timeText: "", hours: () => 0, cost: 0, fuel: 0, unrefined: 0, blocked: "No fuel scoops" });
    } else if (SHIP.thrust === 0) {
      out.push({ label: "Skim fuel", task: "", timeText: "", hours: () => 0, cost: 0, fuel: 0, unrefined: 0, blocked: "No Thrust: she can't fly down into the giant" });
    } else if (g.ship.condition * SHIP.hullPoints < 0.5) {
      out.push({ label: "Skim fuel", task: "", timeText: "", hours: () => 0, cost: 0, fuel: 0, unrefined: 0, blocked: "No hull points left: patch the hull first, or she would break up in the giant" });
    } else {
      // In the layer of the giant's atmosphere picked (skimming.ts): the deeper, the quicker and the rougher.
      for (const layer of [4, 3, 2] as const) {
        const L = LAYER[layer], h = skimHoursTypical(room, layer);
        out.push({ label: `Skim: ${Math.round(room)} t unrefined in the ${L.name}${L.dm ? ` (Pilot DM${L.dm})` : ""}`, task: "Skimming fuel",
          timeText: `about ${h < 1.5 ? `${Math.max(1, Math.round(h * 60))} minutes` : `${Math.round(h)} hours`}`, hours: () => h, cost: 0, fuel: room, unrefined: room, layer });
      }
    }
  }
  const court = courtFirst(g);
  return court ? out.map((o) => ({ ...o, blocked: court })) : out;
}

/** Where the ship can refuel in a system, in a few words (for Astrogation's route). */

/**
 * What fuel this ship can take on at a body, for Astrogation: Refined or Unrefined from its port, Wild Refuelling
 * (wildWater allows it there), Gas Giant (one to skim, with fuel scoops).
 */
export function fuelAt(b: Body, system: StarSystem, mainLacks?: Lacks): ("Refined" | "Unrefined" | "Wild Refuelling" | "Gas Giant")[] {
  if (b.kind === "giant") return SHIP.fuelScoops ? ["Gas Giant"] : [];
  // The main world's starport short of fuel or of refined fuel (ports.ts, a feature).
  const port = portOf(b), sells = port && (!b.uwp || !b.seed || portFuelReachable(b.uwp, b.seed)) ? withLack(portFuel(port), b.main ? mainLacks : undefined) : null;
  const wild = wildWater(b, system, !(b.main && mainLacks === "fuel"));
  return [...(sells ? [sells === "refined" ? "Refined" as const : "Unrefined" as const] : []), ...(wild && "kind" in wild ? ["Wild Refuelling" as const] : [])];
}

/**
 * Take up a fuel option: paid for now, the fuel in the tanks when the task ends. A string if it can't be done: blocked, or
 * bought fuel where the ship is no longer at a port that sells it.
 */
export function takeFuel(g: GameState, crew: readonly CrewMember[], o: FuelOption): GameState | string {
  if (o.blocked) return `${o.blocked}.`;
  if (o.port && (g.ship.trip || g.ship.jump || !soldAt(g.ship.loc, o.port.at, o.port.main).includes(o.port.kind))) return "That fuel isn't sold where we are now.";
  const g1 = { ...g, ship: { ...g.ship, credits: g.ship.credits - o.cost, books: booked(g.ship, "fuel", -o.cost) } };
  // Skimming a gas giant: down through its layers, the passes, and back up, rolled now (skimming.ts, Companion pp163-164).
  if (o.layer) {
    const s = skimRun(o.layer, o.fuel, (target, extra) => pilotCheck(g1, crew, target, extra), Math.round(g1.ship.condition * SHIP.hullPoints));
    return addTask(g1, { kind: "skim", label: o.task, hours: s.hours, fuel: s.fuel, unrefined: s.fuel, hud: true, ...(s.layer > 1 ? { layer: s.layer as 2 | 3 | 4 } : {}), log: `${logDate(g1)} ${s.text}`,
      ...(s.hull ? { condition: -s.hull / SHIP.hullPoints } : {}) });
  }
  return addTask(g1, { kind: "refuel", label: o.task, hours: o.hours(), fuel: o.fuel, unrefined: o.unrefined,
    ...(o.free ? { log: `${logDate(g1)} Took on ${Math.round(o.fuel)} t of ${o.port?.kind ?? "refined"} fuel, ${honourText(o.free)}.` } : {}) });
}
