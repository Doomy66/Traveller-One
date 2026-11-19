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
import { type Universe, type World } from "./universe";
import type { Body } from "./bodies";
import { portOf } from "./bodies";
import { starportOf } from "./starport";
import { clearOf, along, LOCAL_KM, type Location } from "./travel";
import { systemOfWorld } from "./universe";
import { bodiesOf, bodyByKey } from "./bodies";
import { lanesOf, otherEnd, shipsForBtn, type Lane } from "./lanes";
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

export { shipsForBtn };

export interface Traffic {
  /** Starships arriving a day, from the trade routes. */
  arrivals: number;
  /** The routes that bring them, busiest first. */
  routes: { world: World; btn: number; ships: number }[];
  /** Local craft: shuttles, patrols, miners, the world's own; of them, the patrols kept for its lanes. */
  local: number;
  patrols: number;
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
  // The trade lanes (lanes.ts): the same ones the star map draws and the markets feel, held to what each port can
  // turn round (fan sanity checks: tens a day at a busy A port, about one a month at an E).
  const routes = lanesOf(u, w).map((l) => ({ world: otherEnd(l, w), btn: l.btn, ships: l.ships }))
    .sort((a, b) => b.ships - a.ships || a.world.name.localeCompare(b.world.name));
  const arrivals = Math.round(routes.reduce((s, r) => s + r.ships, 0) * 10) / 10;
  const pop = w.profile.population;
  // Patrols watch busy lanes: one more for every ten ships a day, where there is a port to send them (house rule).
  const patrols = "ABC".includes(w.profile.starport) ? Math.round(arrivals / 10) : 0;
  const local = Math.max(0, pop - 4) * 2 + ("AB".includes(w.profile.starport) ? 2 : 0) + (/N/.test(w.bases) ? 3 : 0) + (/S/.test(w.bases) ? 1 : 0) + patrols;
  const t = { arrivals, routes, local, patrols, space: spaceOf(w) };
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
  /** A trader working a lane (lanes.ts): the same ship from system to system, the lane's two worlds (hexes), where she is bound. */
  fleet?: { lane: string; bound: string; from: string };
  /** G of thrust in use now (0 coasting, in orbit or docked). */
  thrust: number;
  /** Where: around a body (with an offset, km, and a bearing), or between two places, part-way. */
  place: { body: string; mode: Location["mode"] | "skim"; km: number; bearing: number; rel?: { x: number; y: number } }
    | { from: { body: string; mode: Location["mode"]; rel?: { x: number; y: number } }; to: { body: string; mode: Location["mode"]; rel?: { x: number; y: number } }; along: number;
      /** Her run happens once (a trader on her schedule: phase is then unwrapped, the run's start in units of its length), not over and over. */
      once?: boolean;
      /** Hours a run along the way takes, and where in it the ship was at hour 0: so it moves as game time passes. */
      period?: number; phase?: number };
}

/** The game hour, counted from the epoch, for the watch and transit progress. */
function absHours(g: GameState, dayOf: (d: string) => number): number {
  return dayOf(g.date) * 24 + g.hour;
}

/** The system as it was at the start of the last watch asked for (contactsIn): its jump limits. */
let watchSystem: { key: string; ws: import("@planethex/gen/system").StarSystem; wb: Body[] } | null = null;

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
  // At random this watch: the world's own craft, and visitors off the lanes (scouts, yachts, a lab ship, now and
  // then something running dark). The traders are the lanes' own (fleetAt below), the same ships from system to system.
  const visitors = Math.round(t.arrivals * 1.5 * 0.34);
  const traders = fleetAt(u, w, hours);
  const keepLocal = Math.min(t.local, Math.max(6, Math.round(max / 3)));
  const keepVisitors = Math.min(visitors, Math.max(2, Math.round(max / 6)));
  const n = Math.min(max, keepLocal + keepVisitors);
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
  const names = new Set<string>();
  // A jump limit, for ships keeping station at one or running to or from it: where it was at the watch's start,
  // kept as an offset from its body. (Where the limit is the star's shadow it swings round with the world's orbit,
  // hundreds of thousands of km an hour; ships waiting there don't.)
  const wkey = `${w.at}|${g.date}|${Math.floor(g.hour / 6) * 6}`;
  if (watchSystem?.key !== wkey) {
    const s = systemOfWorld(u, w, g.date, Math.floor(g.hour / 6) * 6);
    watchSystem = { key: wkey, ws: s.system, wb: bodiesOf(s.system, s.names, hasHigh) };
  }
  const { ws, wb } = watchSystem;
  const limits = new Map<string, { x: number; y: number }>();
  const limitOf = (key: string) => {
    if (!limits.has(key)) {
      const b = bodyByKey(wb, key) ?? wb.find((x) => x.main) ?? wb[0]!, c = clearOf(ws, wb, b);
      limits.set(key, { x: c.x - b.x, y: c.y - b.y });
    }
    return limits.get(key)!;
  };
  const kept = <L extends { body: string; mode: string }>(l: L): L => (l.mode === "clear" ? { ...l, rel: limitOf(l.body) } : l);
  for (let i = 0; i < n; i++) {
    // What it is: the patrols the lanes call for, the world's own craft, then visitors.
    const local = i < keepLocal;
    let kind: ContactKind;
    const k0 = r(), k = local ? k0 : 0.66 + k0 * 0.34;
    if (local && i < Math.min(t.patrols, keepLocal)) {
      kind = naval ? (k0 < 0.4 ? "Patrol Corvette" : k0 < 0.6 ? "System Defence Boat" : "Police Cutter") : "Police Cutter";
    } else if (local) {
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
    // No two ships in the system with one name: a clash takes the next second word along (no extra dice, so the rest stay as they were).
    let name = shipName(r);
    for (let k = 0; names.has(name) && k < NAME_B.length; k++) {
      const [first, second] = name.split(" ");
      name = `${first} ${NAME_B[(NAME_B.indexOf(second!) + 1) % NAME_B.length]}`;
    }
    names.add(name);
    const transponder = r() >= spec.dark;
    // A ship we fought is gone (the dice still rolled for her, so the others stay as they were).
    if ((g.ship.gone ?? []).includes(`${w.at}|${watch}|${i}`)) continue;
    place = "from" in place ? { ...place, from: kept(place.from), to: kept(place.to) } : kept(place);
    out.push({ id: `${w.at}|${watch}|${i}`, name, kind, tons: spec.tons, mission, thrust, transponder, place });
  }
  // The lanes' traders here now, as many as there's room for (the same ones each time: those first by their lane and number).
  const gone = new Set(g.ship.gone ?? []);
  for (const f of traders) {
    if (out.length >= max) break;
    if (gone.has(f.id)) continue;
    let name = f.name;
    for (let k = 2; names.has(name) && k < 9; k++) name = `${f.name} ${["", "", "II", "III", "IV", "V", "VI", "VII", "VIII"][k]}`;
    names.add(name);
    const place = "from" in f.place ? { ...f.place, from: kept(f.place.from), to: kept(f.place.to) } : kept(f.place);
    // Her run timed from her schedule: phase unwrapped so the run is played once, from where she is now.
    if ("from" in place && place.once && f.runFrom !== undefined) {
      const a = limitOf(main.key), km = Math.hypot(a.x, a.y) * AU_KM, run = runHours(km, f.thrust, place.to.mode === "clear");
      place.phase = f.runFrom / run - hours / run;
    }
    out.push({ id: f.id, name, kind: f.kind, tons: KINDS[f.kind].tons, mission: f.mission, thrust: f.thrust, transponder: f.transponder, place, fleet: f.fleet });
  }
  // A ship we're chasing stays in the traffic past her watch (chase.ts), until she's fought.
  const ch = g.ship.chase?.contact;
  // (A chase saved before jump limits were kept gets hers now.)
  if (ch && ch.id.startsWith(`${w.at}|`) && !out.some((c) => c.id === ch.id) && !(g.ship.gone ?? []).includes(ch.id)) {
    const p = ch.place;
    out.push({ ...ch, place: "from" in p ? { ...p, from: p.from.rel ? p.from : kept(p.from), to: p.to.rel ? p.to : kept(p.to) } : p.rel ? p : kept(p) });
  }
  return out;
}

/** km/h² for each G of Thrust. */
const KMH2_PER_G = 9.81e-3 * 3600 * 3600;

/** How long a run of `km` takes at a Thrust: from rest to rest, or burning all the way out to jump. */
function runHours(km: number, thrust: number, out: boolean): number {
  const acc = Math.max(0.5, thrust || 1) * KMH2_PER_G;
  return out ? Math.sqrt((2 * km) / acc) : 2 * Math.sqrt(km / acc);
}

// ---- The lanes' own traders ----------------------------------------------------------

/** A trader's round trip on her lane, days: a day and a half in each system, a week in jump each way (house rule). */
const STAY = 1.5, JUMP = 7, CYCLE = 2 * (STAY + JUMP);
/** Her kind, by how busy the lane is: big ships on the big lanes. */
function traderKind(l: Lane, r: () => number): ContactKind {
  const k = r();
  return l.btn >= 11 ? (k < 0.3 ? "Subsidised Merchant" : k < 0.6 ? "Cargo Hauler" : k < 0.8 ? "Passenger Liner" : k < 0.9 ? "Far Trader" : "Free Trader")
    : l.btn >= 10 ? (k < 0.3 ? "Free Trader" : k < 0.55 ? "Far Trader" : k < 0.8 ? "Subsidised Merchant" : k < 0.9 ? "Cargo Hauler" : "Passenger Liner")
    : (k < 0.45 ? "Free Trader" : k < 0.8 ? "Far Trader" : k < 0.93 ? "Subsidised Merchant" : "Safari Ship");
}

interface Trader { id: string; name: string; kind: ContactKind; thrust: number; transponder: boolean; mission: string; place: Contact["place"]; runFrom?: number; fleet: Contact["fleet"] }

/**
 * The lanes' traders in this system now (house rule on GURPS Far Trader's numbers): each lane keeps enough ships
 * shuttling between its two worlds to carry its traffic (ships a day x the round trip), each on a schedule of her
 * own, so the one seen leaving here for the next world is there a week later, the same ship. In the system she is
 * inbound from the jump limit, docked (or in orbit where there is no highport), then outbound to jump. Busiest lanes
 * first; within a lane, by her number, so the same ones are shown while they're here.
 */
function fleetAt(u: Universe, w: World, hours: number): Trader[] {
  const out: Trader[] = [];
  const high = starportOf(w.uwp, w.seed).highport;
  for (const l of lanesOf(u, w)) {
    const lane = `${l.a.at}-${l.b.at}`, n = Math.max(1, Math.round(l.ships * CYCLE));
    const here = l.a === w ? 0 : STAY + JUMP, other = otherEnd(l, w);
    for (let k = 0; k < n; k++) {
      const r = rng(lane, k, "trader");
      const at = ((hours / 24 + r() * CYCLE) % CYCLE + CYCLE) % CYCLE - here;
      if (at < 0 || at >= STAY) { r(); continue; }
      const kind = traderKind(l, r), spec = KINDS[kind], hoursIn = at * 24;
      const name = shipName(r), transponder = r() >= spec.dark;
      // In: from the jump limit to the port; out: from the port to the jump limit (her own Thrust: about six hours at 1 G).
      const inEnd = 8, outStart = STAY * 24 - 7;
      const berth = { body: "main", mode: (high ? "docked" : "orbit") as Location["mode"] };
      let place: Contact["place"], mission: string, runFrom: number | undefined;
      if (hoursIn < inEnd) { place = { from: { body: "main", mode: "clear" }, to: berth, along: 0, period: 30, phase: 0, once: true }; mission = `inbound from ${other.name}`; runFrom = hoursIn; }
      else if (hoursIn >= outStart) { place = { from: berth, to: { body: "main", mode: "clear" }, along: 0, period: 30, phase: 0, once: true }; mission = `outbound for ${other.name}`; runFrom = hoursIn - outStart; }
      else { place = { body: "main", mode: berth.mode, km: high ? 5 + r() * 200 : 500 + r() * 30_000, bearing: r() * Math.PI * 2 }; mission = high ? `docked at the highport, bound for ${other.name}` : `in orbit, bound for ${other.name}`; }
      out.push({ id: `fleet|${lane}|${k}`, name, kind, thrust: hoursIn < inEnd || hoursIn >= outStart ? spec.thrust : 0, transponder, mission, place, ...(runFrom !== undefined ? { runFrom } : {}),
        fleet: { lane, bound: other.at, from: w.at } });
    }
  }
  return out;
}

/**
 * A ship's run between two places, as ships fly (as ours does: travel.ts): from rest at her own Thrust, turning
 * over halfway to arrive at rest, or out to the jump limit burning all the way. How long it takes (hours), and
 * how far along it she is (0-1) for a share of that time. A short hop (a shuttle to the downport) keeps its own time.
 */
function runOf(c: Contact, a: { x: number; y: number }, b: { x: number; y: number }): { hours: number; out: boolean; s: (f: number) => number } {
  const p = c.place as Extract<Contact["place"], { from: unknown }>;
  const km = Math.hypot(a.x - b.x, a.y - b.y) * AU_KM, out = p.to.mode === "clear";
  const acc = Math.max(0.5, c.thrust || 1) * KMH2_PER_G;
  const hours = km < LOCAL_KM ? p.period ?? 3 : out ? Math.sqrt((2 * km) / acc) : 2 * Math.sqrt(km / acc);
  return { hours, out, s: (f) => (out ? f * f : along(f)) };
}

/**
 * Where a contact is. Given the game hour (from the epoch, as the game clock has it now, fast-forwards included),
 * ships under way move along their runs, speeding up and slowing down, and ships in orbit go round; without it,
 * where it was placed for the watch. (A run starts over once done: the traffic keeps coming.)
 */
export function contactPosition(c: Contact, positionOf: (l: Location) => { x: number; y: number }, hours?: number): { x: number; y: number } {
  if ("from" in c.place) {
    const p = c.place;
    const a = positionOf(p.from as Location), b = positionOf(p.to as Location);
    const run = runOf(c, a, b);
    const f = p.once ? Math.max(0, Math.min(1, (hours ?? 0) / run.hours + (p.phase ?? 0))) : (((((hours ?? 0) / run.hours + (p.phase ?? 0)) % 1) + 1) % 1);
    const s = hours !== undefined && p.period ? run.s(f) : p.along;
    return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
  }
  const base = positionOf({ mode: c.place.mode === "skim" ? "orbit" : c.place.mode, body: c.place.body, ...(c.place.rel ? { rel: c.place.rel } : {}) } as Location);
  const au = c.place.km / AU_KM;
  // In orbit (not docked or keeping station at the jump limit), round about once in a few hours, slower further out.
  const turning = hours !== undefined && (c.place.mode === "orbit" || c.place.mode === "skim");
  const bearing = c.place.bearing + (turning ? (hours! / Math.max(1.5, c.place.km / 4000)) * Math.PI * 2 : 0);
  return { x: base.x + Math.cos(bearing) * au, y: base.y + Math.sin(bearing) * au };
}

/**
 * Where a contact will be from the hour `now` on (chase.ts): her run played forward without starting over. One
 * coming in stays where she stops; one going out to jump is gone (null) once she reaches the jump limit.
 */
export function contactTrack(c: Contact, positionOf: (l: Location) => { x: number; y: number }, now: number): (hours: number) => { x: number; y: number } | null {
  if (!("from" in c.place) || !c.place.period) return (h) => contactPosition(c, positionOf, h);
  const p = c.place;
  const a = positionOf(p.from as Location), b = positionOf(p.to as Location);
  const run = runOf(c, a, b);
  const f0 = p.once ? Math.max(0, Math.min(1, now / run.hours + (p.phase ?? 0))) : (((now / run.hours + (p.phase ?? 0)) % 1) + 1) % 1;
  return (h) => {
    const f = f0 + (h - now) / run.hours;
    if (f >= 1) return run.out ? null : b;
    const s = run.s(Math.max(0, f));
    return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
  };
}

/**
 * Her run now, for keeping alongside her (chase.ts): where it starts and ends, whether it's out to jump, how far
 * through it she is (0-1 of its time), and how long it takes. Null if she isn't under way.
 */
export function runNow(c: Contact, positionOf: (l: Location) => { x: number; y: number }, now: number):
  { from: Location; to: Location; out: boolean; f0: number; hours: number } | null {
  if (!("from" in c.place) || !c.place.period) return null;
  const p = c.place, a = positionOf(p.from as Location), b = positionOf(p.to as Location);
  const run = runOf(c, a, b);
  const f0 = p.once ? Math.max(0, Math.min(1, now / run.hours + (p.phase ?? 0))) : (((now / run.hours + (p.phase ?? 0)) % 1) + 1) % 1;
  return { from: p.from as Location, to: p.to as Location, out: run.out, f0, hours: run.hours };
}

/** The body a contact moves with: where she is going, or where she is (a highport's world, not the highport). */
export function contactFrame(c: Contact): Location {
  const at = "from" in c.place ? c.place.to : c.place;
  const mode = at.mode === "skim" ? "orbit" : at.mode;
  return { mode: mode === "docked" ? "orbit" : mode, body: mode === "docked" ? "main" : at.body } as Location;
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
