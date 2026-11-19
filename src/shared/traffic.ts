/**
 * Ship traffic in a system (docs/traffic-research.md).
 *
 * - How much: Far Trader's route classes (the Traveller wiki's Trade Map Key):
 *   each route from this world to one within two jumps brings ships by its
 *   Bilateral Trade Number (BTN 8 about one a day, 9 three, 10 ten, 11
 *   twenty, 12+ fifty), the total capped by what the starport can turn
 *   round (A 40 a day, B 15, C 5, D 2, E one every two days; doubled for a
 *   world of billions), plus the world's own craft by population, starport
 *   and bases. Ships spend a day or two in the system, so that many arrivals
 *   a day keeps about half as many again in it at once.
 * - Where (Core Rulebook p155): ships gather at the main world and its
 *   highport, at the 100-diameter limits (inbound and outbound), at gas giants
 *   (skimming) and belts (mining), and in transit between them; hardly
 *   anywhere else.
 * - What: the ordinary shipping of the Space Encounters table (p155), shifted
 *   by the kind of space as its DM shifts it: busy space has liners, haulers,
 *   patrols and stations' traffic, wild space prospectors, scouts and ships
 *   running without transponders.
 * - Seen how (Core p160, High Guard pp76-77): a contact's range band says how
 *   much the sensors can make of it; ships with transponders on name
 *   themselves (DM+6); others need an Average (8+) Electronics (sensors) check
 *   by the sensor operator (or whoever is best), DM+1 per G of thrust in use,
 *   +1 for a running power plant, -1 for the Damaged sensors quirk.
 *
 * Everything is seeded by the system and the six-hour watch, so a contact is
 * the same from both windows and from one look to the next.
 */
import { AU_KM } from "@planethex/gen/jump";
import { parsecs, type Universe, type World } from "./universe";
import type { Body } from "./bodies";
import { portOf } from "./bodies";
import { starportOf } from "./starport";
import { clearOf, type Location } from "./travel";
import { btnOf } from "./trade/fartrader";
import { SHIP } from "./ship";
import { bestFor, skillOf, type CrewMember } from "./crew";
import type { GameState } from "./game";
import { moraleDM } from "./payroll";

// ---- Dice -------------------------------------------------------------------

function rng(...parts: (string | number)[]): () => number {
  let h = 2166136261;
  for (const c of parts.join("|")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

// ---- How busy ------------------------------------------------------------------

/** Ships a day a route brings, by its BTN (Trade Map Key). */
export function shipsForBtn(btn: number): number {
  return btn >= 12 ? 50 : btn === 11 ? 20 : btn === 10 ? 10 : btn === 9 ? 3 : btn === 8 ? 1 : 0;
}

export interface Traffic {
  /** Starships arriving a day, from the trade routes. */
  arrivals: number;
  /** The routes that bring them, busiest first. */
  routes: { world: World; btn: number; ships: number }[];
  /** Local craft: shuttles, patrols, miners, the world's own. */
  local: number;
  /** The kind of space, as the Space Encounters table's DM has it (Core p155). */
  space: { label: string; dm: number };
}

/** The kind of space away from the highport (the Spinward Marches are border systems). */
export function spaceOf(w: World): { label: string; dm: number } {
  const port = w.profile.starport, pop = w.profile.population;
  if (port === "X" || pop === 0) return { label: "Empty space", dm: -4 };
  if (w.zone === "A" || w.zone === "R") return { label: "Wild space (travel zone)", dm: -1 };
  if ("AB".includes(port) && w.trade.some((t) => t.code === "In")) return { label: "High-traffic space", dm: 2 };
  return { label: "Border system", dm: 0 };
}

const cache = new Map<string, Traffic>();

export function trafficOf(u: Universe, w: World): Traffic {
  const hit = cache.get(w.at);
  if (hit) return hit;
  const reach = Math.max(1, SHIP.jump) * 2;
  const routes = u.worlds
    .filter((x) => x !== w)
    .map((x) => ({ x, pc: parsecs(w, x) }))
    .filter(({ pc }) => pc <= Math.max(reach, 4))
    .map(({ x, pc }) => { const btn = btnOf(w, x, pc); return { world: x, btn, ships: shipsForBtn(btn) }; })
    .filter((r) => r.ships > 0)
    .sort((a, b) => b.ships - a.ships || a.world.name.localeCompare(b.world.name));
  // A port can only turn round so many ships (fan sanity checks: tens a day at a busy A port, about one a month at an E):
  // the routes' total is capped by the starport, doubled for a world of billions.
  const cap = ({ A: 40, B: 15, C: 5, D: 2, E: 0.5 } as Record<string, number>)[w.profile.starport] ?? 0;
  const arrivals = Math.round(Math.min(routes.reduce((s, r) => s + r.ships, 0), cap * (w.profile.population >= 9 ? 2 : 1)) * 10) / 10;
  const pop = w.profile.population;
  const local = Math.max(0, pop - 4) * 2 + ("AB".includes(w.profile.starport) ? 2 : 0) + (/N/.test(w.bases) ? 3 : 0) + (/S/.test(w.bases) ? 1 : 0);
  const t = { arrivals, routes, local, space: spaceOf(w) };
  cache.set(w.at, t);
  return t;
}

// ---- The ships themselves -------------------------------------------------------

export type ContactKind =
  | "Free Trader" | "Far Trader" | "Subsidised Merchant" | "Cargo Hauler" | "Passenger Liner" | "Scout"
  | "X-boat" | "Mining Ship" | "Lab Ship" | "Safari Ship" | "Yacht" | "Police Cutter" | "System Defence Boat"
  | "Patrol Corvette" | "Shuttle" | "Fuel Tanker" | "Unknown";

/** Tons, typical Thrust and how often each runs with its transponder off. */
const KINDS: Record<ContactKind, { tons: number; thrust: number; dark: number }> = {
  "Free Trader": { tons: 200, thrust: 1, dark: 0.03 }, "Far Trader": { tons: 200, thrust: 1, dark: 0.03 },
  "Subsidised Merchant": { tons: 400, thrust: 1, dark: 0.02 }, "Cargo Hauler": { tons: 1000, thrust: 1, dark: 0 },
  "Passenger Liner": { tons: 600, thrust: 2, dark: 0 }, Scout: { tons: 100, thrust: 2, dark: 0.1 },
  "X-boat": { tons: 100, thrust: 0, dark: 0 }, "Mining Ship": { tons: 100, thrust: 1, dark: 0.15 },
  "Lab Ship": { tons: 400, thrust: 2, dark: 0 }, "Safari Ship": { tons: 200, thrust: 1, dark: 0 },
  Yacht: { tons: 200, thrust: 1, dark: 0 }, "Police Cutter": { tons: 50, thrust: 4, dark: 0 },
  "System Defence Boat": { tons: 200, thrust: 6, dark: 0.3 }, "Patrol Corvette": { tons: 400, thrust: 4, dark: 0 },
  Shuttle: { tons: 95, thrust: 3, dark: 0 }, "Fuel Tanker": { tons: 300, thrust: 1, dark: 0 }, Unknown: { tons: 100, thrust: 1, dark: 1 },
};

const NAME_A = ["Kestrel", "Bright", "Far", "Silver", "Iron", "Long", "Quiet", "Amber", "Swift", "Lucky", "Red", "Star", "Old", "Free", "High", "Cold", "Rimward", "Spinward", "Golden", "Deep"];
const NAME_B = ["Wing", "Promise", "Venture", "Lady", "Fortune", "Wanderer", "Hope", "Margin", "Courier", "Runner", "Harvest", "Dawn", "Reach", "Errand", "Gambit", "Lantern", "Horizon", "Shadow", "Bargain", "Drifter"];

/** A ship's name, from a random source: "Silver Promise", "Rimward Lantern". Traffic's ships, and ships at the yard. */
export function shipName(r: () => number): string {
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  return `${pick(NAME_A)} ${pick(NAME_B)}`;
}

/** Where a contact is, and what it is doing. */
export interface Contact {
  id: string;
  name: string;
  kind: ContactKind;
  tons: number;
  /** "inbound from Jenghe", "in orbit", "skimming", "on patrol"... */
  mission: string;
  transponder: boolean;
  /** G of thrust in use now (0 coasting, in orbit or docked). */
  thrust: number;
  /** Where: around a body (with an offset, km, and a bearing), or between two places, part-way. */
  place: { body: string; mode: Location["mode"] | "skim"; km: number; bearing: number }
    | { from: { body: string; mode: Location["mode"] }; to: { body: string; mode: Location["mode"] }; along: number;
      /** Hours a run along the way takes, and where in it the ship was at hour 0: so it moves as game time passes. */
      period?: number; phase?: number };
}

/** The game hour, counted from the epoch, for the watch and transit progress. */
function absHours(g: GameState, dayOf: (d: string) => number): number {
  return dayOf(g.date) * 24 + g.hour;
}

/**
 * The ships in the system this watch (six game hours): as many as the traffic
 * keeps there, up to `max`, each placed where ships gather and doing what
 * ships there do. Seeded by the system and the watch.
 */
export function contactsIn(u: Universe, w: World, bodies: readonly Body[], g: GameState, dayOf: (d: string) => number, max = 36): Contact[] {
  const t = trafficOf(u, w);
  const hours = absHours(g, dayOf);
  const watch = Math.floor(hours / 6);
  const r = rng(w.at, watch, "traffic");
  const inSystem = Math.round(t.arrivals * 1.5 + t.local);
  const n = Math.min(max, inSystem);
  const main = bodies.find((b) => b.main) ?? bodies[0]!;
  const giants = bodies.filter((b) => b.kind === "giant");
  const belts = bodies.filter((b) => b.kind === "belt");
  const hasHigh = starportOf(w.uwp, w.seed).highport;
  const ports = bodies.filter((b) => portOf(b) && b.kind !== "highport");
  const routes = t.routes.length ? t.routes : [];
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const naval = /N/.test(w.bases), scout = /S/.test(w.bases);
  const space = t.space.dm;
  const out: Contact[] = [];
  for (let i = 0; i < n; i++) {
    // What it is: the routes' shipping first, local craft for the rest.
    const local = i >= Math.round(t.arrivals * 1.5);
    let kind: ContactKind;
    const k = r();
    if (local) {
      kind = naval && k < 0.25 ? "System Defence Boat" : k < 0.45 ? "Shuttle" : k < 0.6 && belts.length ? "Mining Ship"
        : k < 0.72 && giants.length ? "Fuel Tanker" : k < 0.85 ? "Police Cutter" : scout && k < 0.95 ? "Scout" : "Shuttle";
    } else {
      const busy = space >= 2 || t.arrivals >= 20;
      kind = k < 0.22 ? "Free Trader" : k < 0.38 ? "Far Trader" : k < 0.5 ? "Subsidised Merchant"
        : k < (busy ? 0.68 : 0.58) ? "Cargo Hauler" : k < (busy ? 0.8 : 0.66) ? "Passenger Liner"
        : k < 0.78 ? "Scout" : k < 0.83 ? (u.routes.some((x) => (x as { kind?: string }).kind === "xboat" && (x.from === w.at || x.to === w.at)) ? "X-boat" : "Free Trader")
        : k < 0.87 ? "Yacht" : k < 0.9 ? "Lab Ship" : k < 0.93 ? "Safari Ship"
        : k < 0.97 ? (naval ? "Patrol Corvette" : "Police Cutter") : space <= -1 ? "Unknown" : "Mining Ship";
    }
    const spec = KINDS[kind];
    // Where, and doing what.
    const p = r();
    let place: Contact["place"], mission: string, thrust = 0;
    const offset = () => 2_000 + r() * 40_000, bearing = () => r() * Math.PI * 2;
    if (kind === "Mining Ship" && belts.length) {
      place = { body: pick(belts).key, mode: "orbit", km: 500 + r() * 20_000, bearing: bearing() }; mission = "prospecting";
    } else if (kind === "Fuel Tanker" && giants.length) {
      place = { body: pick(giants).key, mode: "skim", km: 1_000 + r() * 5_000, bearing: bearing() }; mission = "skimming fuel";
    } else if (kind === "System Defence Boat" || kind === "Police Cutter" || kind === "Patrol Corvette") {
      // Patrols watch the main world and the jump limit beyond it.
      const out = r() < 0.5;
      place = { body: main.key, mode: out ? "clear" : "orbit", km: offset(), bearing: bearing() };
      mission = out ? "patrolling the jump limit" : "on patrol"; thrust = Math.min(spec.thrust, 2);
    } else if (kind === "Shuttle") {
      const port = ports.length ? pick(ports) : main;
      const ph = r();
      place = { from: { body: main.key, mode: hasHigh ? "docked" : "orbit" }, to: { body: port.key, mode: "orbit" }, along: (hours / 3 + ph) % 1, period: 3, phase: ph };
      mission = "ferrying to the downport"; thrust = spec.thrust;
    } else if (p < 0.3) {
      // Inbound from the jump limit, from somewhere on a route.
      const from = routes.length ? pick(routes).world.name : "deep space";
      const ph = r();
      place = { from: { body: main.key, mode: "clear" }, to: { body: main.key, mode: hasHigh ? "docked" : "orbit" }, along: (hours / 30 + ph) % 1, period: 30, phase: ph };
      mission = `inbound from ${from}`; thrust = spec.thrust;
    } else if (p < 0.55) {
      const to = routes.length ? pick(routes).world.name : "deep space";
      const ph = r();
      place = { from: { body: main.key, mode: hasHigh ? "docked" : "orbit" }, to: { body: main.key, mode: "clear" }, along: (hours / 30 + ph) % 1, period: 30, phase: ph };
      mission = `outbound for ${to}`; thrust = spec.thrust;
    } else if (p < 0.8) {
      place = { body: main.key, mode: hasHigh && r() < 0.6 ? "docked" : "orbit", km: hasHigh ? 5 + r() * 200 : 500 + r() * 30_000, bearing: bearing() };
      mission = (place as { mode: string }).mode === "docked" ? "docked at the highport" : "in orbit";
    } else if (p < 0.9 && giants.length) {
      place = { body: pick(giants).key, mode: "skim", km: 1_000 + r() * 8_000, bearing: bearing() }; mission = "skimming fuel";
    } else {
      place = { body: main.key, mode: "clear", km: offset(), bearing: bearing() };
      mission = r() < 0.5 ? "waiting at the jump limit" : "just out of jump"; thrust = r() < 0.5 ? 1 : 0;
    }
    const name = shipName(r);
    const transponder = r() >= spec.dark;
    // A ship we fought is gone (the dice still rolled for her, so the others stay as they were).
    if ((g.ship.gone ?? []).includes(`${w.at}|${watch}|${i}`)) continue;
    out.push({ id: `${w.at}|${watch}|${i}`, name, kind, tons: spec.tons, mission, thrust, transponder, place });
  }
  return out;
}

/** Where a contact is, AU, given where bodies are now (positionOf from travel.ts). */
/**
 * Where a contact is. Given the game hour (from the epoch, as the game clock has it now, fast-forwards included),
 * ships under way move along their runs and ships in orbit go round; without it, where it was placed for the watch.
 */
export function contactPosition(c: Contact, positionOf: (l: Location) => { x: number; y: number }, hours?: number): { x: number; y: number } {
  if ("from" in c.place) {
    const p = c.place;
    const along = hours !== undefined && p.period ? (((hours / p.period + (p.phase ?? 0)) % 1) + 1) % 1 : p.along;
    const a = positionOf(p.from as Location), b = positionOf(p.to as Location);
    return { x: a.x + (b.x - a.x) * along, y: a.y + (b.y - a.y) * along };
  }
  const base = positionOf({ mode: c.place.mode === "skim" ? "orbit" : c.place.mode, body: c.place.body } as Location);
  const au = c.place.km / AU_KM;
  // In orbit (not docked or keeping station at the jump limit), round about once in a few hours, slower further out.
  const turning = hours !== undefined && (c.place.mode === "orbit" || c.place.mode === "skim");
  const bearing = c.place.bearing + (turning ? (hours! / Math.max(1.5, c.place.km / 4000)) * Math.PI * 2 : 0);
  return { x: base.x + Math.cos(bearing) * au, y: base.y + Math.sin(bearing) * au };
}

/** The game hour from the epoch, for contactPosition: the clock as it is now. */
export function trafficHour(g: GameState, dayOf: (d: string) => number): number {
  return absHours(g, dayOf);
}

// ---- Seeing them --------------------------------------------------------------------

export type RangeBand = "Adjacent" | "Close" | "Short" | "Medium" | "Long" | "Very Long" | "Distant";

/** Core Rulebook p160. */
export function rangeBand(km: number): RangeBand {
  return km <= 1 ? "Adjacent" : km <= 10 ? "Close" : km <= 1_250 ? "Short" : km <= 10_000 ? "Medium"
    : km <= 25_000 ? "Long" : km <= 50_000 ? "Very Long" : "Distant";
}

/** What a civilian sensor suite (visual, thermal, EM, radar) can make of a contact at a range band (after Core p160). */
export function detailAt(band: RangeBand): string {
  switch (band) {
    case "Adjacent": case "Close": return "fine detail";
    case "Short": return "shape and structure, heat sources";
    case "Medium": case "Long": return "shape, hot and cold spots";
    case "Very Long": return "basic outline";
    default: return "a blip";
  }
}

/** Who reads the sensors: the sensor operator, else whoever is best at Electronics (sensors). */
export function sensorOperator(crew: readonly CrewMember[]): CrewMember | undefined {
  return bestFor(crew, ["sensor-operator"], "Electronics", "sensors", "EDU");
}

/**
 * Whether a contact is identified: its transponder names it (DM+6 to the
 * check, which then always succeeds by the numbers here), else an Average
 * (8+) Electronics (sensors) check, seeded by the contact (High Guard p77).
 */
export function identified(c: Contact, g: GameState, crew: readonly CrewMember[]): boolean {
  if (c.transponder || (g.ship.hailed ?? []).includes(c.id)) return true;
  const op = sensorOperator(crew);
  // The sensor suite's DM counts on every sensor check (Core p181: Civilian -2, Military 0...).
  const dm = skillOf(op, "Electronics", "sensors") + (op?.dm.EDU ?? 0) + c.thrust + 1 + SHIP.sensorDM
    + ((g.ship.quirks ?? []).includes("sensors") ? -1 : 0) + moraleDM(g);
  const r = rng(c.id, "identify");
  return Math.floor(r() * 6) + Math.floor(r() * 6) + 2 + dm >= 8;
}

/** km between two points, AU. */
export function kmBetween(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y) * AU_KM;
}

export { clearOf };
