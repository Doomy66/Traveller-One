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
 * Everything is seeded by the system and the clock, so a contact is the same
 * from both windows and from one look to the next. Each ship stays its own
 * while (half a day to two days, ships coming and going one at a time), and the
 * lanes' traders keep their schedules: the traffic never changes all at once.
 */
import { kmBetween } from "./distance";
import { areaPirateId, findContactId, findOf, isShadow, missionShipId, missionShipOf } from "./contactid";
import { pirateName, shipName, uniqueName } from "./shipnames";
import { bodiesFor, hasNavalBase, hasScoutBase } from "./bases";
import { AU_KM } from "@planethex/gen/jump";
import { starShadowAu, type StarSystem } from "@planethex/gen/system";
import { type Universe, type World, systemOfWorld } from "./universe";
import { type Body, portOf, bodyByKey } from "./bodies";
import { starportOf } from "./starport";
import { bodyAt, clearOf, along, LOCAL_KM, ORBIT_KM, placeRunHours, placeRunShare, positionOf, runHours, type Location } from "./travel";
import { lanesOf, otherEnd, shipsForBtn, type Lane } from "./lanes";
import { sensorPost, type CrewMember } from "./crew";
import { canAct, handOf } from "./skills";
import type { GameState } from "./game";
import { trackEnd, trackState, type Track } from "./track";
import { targetContact } from "./chase";
import { shadowId, shadowPlace } from "./shadow";
import { hiddenBaseBody, hiddenBasesNear, pirateDanger } from "./corsair";
import { contactShipOf } from "./combat/targets";
import { KIND, MITHGILADAN_SHARE, ROAM_POD_SHARE, ROAM_POD_TONS, SWAN_SHARE, type ContactKind } from "./kinds";
import { targetAt, stillAbout, areaRel, onSensors, herWreck } from "./missions";
import { rng, dice } from "./seeded";
import { clockHours, dayOf, dateAtHour } from "./calendar";
import { spanD, hoursText } from "./rules";
import { priorityDocking, renownAt } from "./honours";
import { authorityOf, independent } from "./polity";

// ---- Dice -------------------------------------------------------------------


// ---- How busy ------------------------------------------------------------------

export { shipsForBtn };

export interface Traffic {
  /** Starships arriving a day, from the trade routes. */
  arrivals: number;
  /** The routes that bring them, busiest first. */
  routes: { world: World; btn: number; ships: number; label: string }[];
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

/** A Red Zone a power holds, and so watches. */
const closedOff = (w: World): boolean => w.zone === "R" && !independent(authorityOf(w).id);

const cache = new Map<string, Traffic>();

export function trafficOf(u: Universe, w: World): Traffic {
  // Kept by world, and by how many worlds there are: the whole galaxy grows in place, and a border world's lanes with it.
  const key = `${u.worlds.length}|${w.at}`, hit = cache.get(key);
  if (hit) return hit;
  // The trade lanes (lanes.ts): the same ones the star map draws and the markets feel, held to what each port can
  // turn round (fan sanity checks: tens a day at a busy A port, about one a month at an E).
  const routes = lanesOf(u, w).map((l) => ({ world: otherEnd(l, w), btn: l.btn, ships: l.ships, label: l.label }))
    .sort((a, b) => b.ships - a.ships || a.world.name.localeCompare(b.world.name));
  const arrivals = Math.round(routes.reduce((s, r) => s + r.ships, 0) * 10) / 10;
  const pop = w.profile.population;
  // Patrols watch busy lanes: one more for every ten ships a day, where there is a port to send them (house rule).
  // A Red Zone has no lanes (lanes.ts), but the power that closed it keeps one there.
  const patrols = closedOff(w) ? 1 : "ABC".includes(w.profile.starport) ? Math.round(arrivals / 10) : 0;
  const local = Math.max(0, pop - 4) * 2 + ("AB".includes(w.profile.starport) ? 2 : 0) + (hasNavalBase(w) ? 3 : 0) + (hasScoutBase(w) ? 1 : 0) + patrols;
  const t = { arrivals, routes, local, patrols, space: spaceOf(w) };
  cache.set(key, t);
  return t;
}

// ---- The ships themselves -------------------------------------------------------

export type { ContactKind } from "./kinds";
export { KNOWN_KINDS } from "./kinds";
/** Tons, typical Thrust and how often each runs with its transponder off (kinds.ts). */
const KINDS = KIND;

/** A ship's name (shipnames.ts): traffic's, and ships at the yard. */
export { shipName } from "./shipnames";

/** Dark ships a Red Zone has at the most, each there half the time. */
const RED_ZONE_DARK = 2;

/** Where a contact is, and what it is doing. */
export interface Contact {
  id: string;
  name: string;
  kind: ContactKind;
  tons: number;
  /** A ship running dark: the design she really is (shipBehind), for her hull outside the windows. */
  design?: string;
  /** "inbound from Jenghe", "in orbit", "skimming", "on patrol"... */
  mission: string;
  transponder: boolean;
  /** Her TL, for the sensors (High Guard p76): the system's own (house rule: the book gives traffic no TL). */
  tl?: number;
  /** A trader working a lane (lanes.ts): the same ship from system to system, the lane's two worlds (hexes), where she is bound. */
  fleet?: { lane: string; bound: string; from: string; /** Her home world: the lane's first, wherever she is met (her name is of its people). */ home?: string };
  /** G of thrust in use now (0 coasting, in orbit or docked). */
  thrust: number;
  /** A targeted ship (chase.ts): her course, fixed, which every screen reads in place of `place`. */
  track?: import("./track").Track;
  /** A mission's own contact (missionplay.ts): its patron's id. Coloured as a mission target everywhere. */
  job?: string;
  /** A ship running dark: how dangerous a pirate she is (combat/foes.ts), her mission's word or her system's. */
  danger?: import("./combat/foes").PirateDanger;
  /** A find to salvage (encounters.ts Derelict): its id. Nobody aboard. */
  derelict?: string;
  /** Where: around a body (with an offset, km, and a bearing), or between two places, part-way. */
  place: { body: string; mode: Location["mode"] | "skim"; km: number; bearing: number; rel?: { x: number; y: number } }
    | { from: { body: string; mode: Location["mode"]; rel?: { x: number; y: number } }; to: { body: string; mode: Location["mode"]; rel?: { x: number; y: number } }; along: number;
      /** Her run happens once (a trader on her schedule: phase is then unwrapped, the run's start in units of its length), not over and over. */
      once?: boolean;
      /** Hours a run along the way takes, and where in it the ship was at hour 0: so it moves as game time passes. */
      period?: number; phase?: number;
      /** A run made once: the game hour it starts. Timed from this, not from the phase (a phase is in units of a run
       * tens of thousands of runs from hour 0, so the least difference in the run's length moved her a long way). */
      t0?: number };
}

/** The system as it was at the start of a six-hour watch (contactsIn): its jump limits, kept by watch. */
const watchSystems = new Map<string, { ws: import("@planethex/gen/system").StarSystem; wb: Body[] }>();

/** How far out a point is, km. */
const outKm = (a: { x: number; y: number }): number => Math.hypot(a.x, a.y) * AU_KM;

/**
 * The ships in the system now: as many as the traffic keeps there, up to `max`, each placed where ships gather and
 * doing what ships there do. Each of the world's own craft and visitors holds a place in the traffic for a stay of
 * her own (12 to 48 hours, every place on its own clock), then another ship takes it: arriving ships fly in once,
 * departing ones leave at the end of their stay. Seeded by the system, the place and which stay it is.
 */
export function contactsIn(u: Universe, w: World, bodies: readonly Body[], g: GameState, max = 36): Contact[] {
  const t = trafficOf(u, w);
  const hours = clockHours(g);
  // At random this watch: the world's own craft, and visitors off the lanes (scouts, yachts, a lab ship, now and
  // then something running dark). The traders are the lanes' own (fleetAt below), the same ships from system to system.
  // A Red Zone's are ships with something to hide, one or two and often none (house rule; the user's pick 1a, 23 December 2026).
  const red = w.zone === "R", visitors = red ? RED_ZONE_DARK : Math.round(t.arrivals * 1.5 * 0.34);
  const traders: Trader[] = [];
  const keepLocal = Math.min(t.local, Math.max(6, Math.round(max / 3)));
  const keepVisitors = Math.min(visitors, Math.max(2, Math.round(max / 6)));
  const n = Math.min(max, keepLocal + keepVisitors);
  const main = bodies.find((b) => b.main) ?? bodies[0]!;
  const giants = bodies.filter((b) => b.kind === "giant");
  const belts = bodies.filter((b) => b.kind === "belt");
  const hasHigh = starportOf(w.uwp, w.seed).highport;
  const ports = bodies.filter((b) => portOf(b) && b.kind !== "highport");
  const routes = t.routes.length ? t.routes : [];
  // Each place's dice (set for its stay in the loop below).
  let r = rng(w.at, "traffic");
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const naval = hasNavalBase(w), scout = hasScoutBase(w);
  const space = t.space.dm;
  const out: Contact[] = [];
  // The missions' target ships have their names first: nobody else here shares one.
  const names = new Set((g.ship.patrons ?? []).flatMap((p) => (p.taken && !p.done && p.mission.target ? [p.mission.target.name] : [])));
  // A jump limit, for ships keeping station at one or running to or from it: where it was at the start of the watch
  // the ship's stay began in, kept as an offset from its body for the whole stay. (Where the limit is the star's
  // shadow it swings round with the world's orbit, hundreds of thousands of km an hour; ships waiting there don't.)
  const limitOf = (key: string, at: number) => {
    const watchStart = Math.floor(at / 6) * 6, wkey = `${w.at}|${watchStart}`;
    let held = watchSystems.get(wkey);
    if (!held) {
      const when = dateAtHour(g, watchStart), s = systemOfWorld(u, w, when.date, when.hour);
      held = { ws: s.system, wb: bodiesFor(s.system, s.names, w) };
      if (watchSystems.size > 24) watchSystems.delete(watchSystems.keys().next().value!);
      watchSystems.set(wkey, held);
    }
    const b = bodyByKey(held.wb, key) ?? held.wb.find((x) => x.main) ?? held.wb[0]!, c = clearOf(held.ws, held.wb, b);
    return { x: c.x - b.x, y: c.y - b.y };
  };
  // Each ship there 2,000 to 20,000 km further out along the way out, and to one side, by her own dice (`who`): all at
  // the one point, a ship came out of jump a metre from us (the corners run, 18 December 2026).
  const kept = <L extends { body: string; mode: string }>(l: L, at: number, who: string): L => {
    if (l.mode !== "clear") return l;
    const c = limitOf(l.body, at), n = Math.hypot(c.x, c.y), d = rng(who, "at the limit"), out = (2_000 + d() * 18_000) / AU_KM, side = (d() - 0.5) * out;
    const ux = n ? c.x / n : 1, uy = n ? c.y / n : 0;
    return { ...l, rel: { x: c.x + ux * out - uy * side, y: c.y + uy * out + ux * side } };
  };
  // A ship placed round a body is that far above it, not from its centre: above the surface in orbit or skimming (a
  // gas giant is tens of thousands of km across). Docked, she is at the highport itself, her few km off it as given
  // (positionOf puts "docked" at the station); she used to be spread round its whole orbit, far from the station.
  // A run in to orbit or out from it ends there too, as our own does (travel.ts shipPlace; playtest, 16 December 2026: it
  // ended at the world's centre, and beside her we were inside the planet).
  const over = <L extends { body: string; mode: string }>(l: L): L => {
    const b = l.mode === "orbit" ? bodyByKey(bodies, l.body) : undefined;
    return b?.diameterKm ? { ...l, rel: { x: (b.diameterKm / 2 + ORBIT_KM) / AU_KM, y: 0 } } : l;
  };
  const lifted = (pl: Contact["place"]): Contact["place"] => {
    if ("from" in pl) return { ...pl, from: over(pl.from), to: over(pl.to) };
    if ( pl.mode === "clear" || pl.mode === "docked") return pl;
    const b = bodyByKey(bodies, pl.body) ?? (pl.body === "main" ? main : undefined);
    return b ? { ...pl, km: b.diameterKm / 2 + pl.km } : pl;
  };
  for (let i = 0; i < n; i++) {
    // This place's stay now: its length and clock are the place's own, so ships come and go one at a time.
    const sr = rng(w.at, i, "stay"), life = 12 + sr() * 36, start0 = sr() * life;
    const stay = Math.floor((hours + start0) / life), start = stay * life - start0, end = start + life;
    r = rng(w.at, i, stay, "traffic");
    // What it is: the patrols the lanes call for, the world's own craft, then visitors.
    const local = i < keepLocal, lurks = red && !local;
    if (lurks && rng(w.at, i, stay, "red zone")() < 0.5) continue;
    let kind: ContactKind;
    const k0 = r(), k = local ? k0 : 0.66 + k0 * 0.34;
    if (local && i < Math.min(t.patrols, keepLocal)) {
      kind = red ? "Patrol Corvette" : naval ? (k0 < 0.4 ? "Patrol Corvette" : k0 < 0.6 ? "System Defence Boat" : "Police Cutter") : "Police Cutter";
    } else if (local) {
      kind = naval && k < 0.25 ? "System Defence Boat" : k < 0.45 ? "Shuttle" : k < 0.6 && belts.length ? "Mining Ship"
        : k < 0.72 && giants.length ? "Fuel Tanker" : k < 0.85 ? "Police Cutter" : scout && k < 0.95 ? "Scout" : "Shuttle";
    } else if (lurks) {
      kind = "Unknown";
    } else {
      const busy = space >= 2 || t.arrivals >= 20;
      kind = k < 0.22 ? "Free Trader" : k < 0.38 ? "Far Trader" : k < 0.5 ? "Subsidised Merchant"
        : k < (busy ? 0.68 : 0.58) ? "Cargo Hauler" : k < (busy ? 0.8 : 0.66) ? "Passenger Liner"
        : k < 0.78 ? "Scout" : k < 0.83 ? (u.routes.some((x) => (x as { kind?: string }).kind === "xboat" && (x.from === w.at || x.to === w.at)) ? "X-boat" : "Free Trader")
        : k < 0.87 ? "Yacht" : k < 0.9 ? "Lab Ship" : k < 0.93 ? "Safari Ship"
        : k < 0.97 ? (naval ? "Patrol Corvette" : "Police Cutter") : space <= -1 ? "Unknown" : belts.length ? "Mining Ship" : "Free Trader";
    }
    // A merchant is now and then the Swan, the user's 800-ton jump-3 merchant (12 December 2026): her own dice, so
    // the rest of the rolls stay as they were.
    if (kind === "Subsidised Merchant" && rng(w.at, i, stay, "swan")() < SWAN_SHARE) kind = "Swan";
    // And a Far Trader a Mithgiladan Trader (the user's, 24 December 2026): her own dice too.
    if (kind === "Far Trader" && rng(w.at, i, stay, "mithgiladan")() < MITHGILADAN_SHARE) kind = "Mithgiladan Trader";
    // A tanker skimming the gas giant is a 300-ton Fuel Skimmer; now and then, where the Navy has a base, a fleet
    // tanker fills her tanks there (the user's pick 1c, 14 December 2026). Her own dice, so the rest stay as they were.
    if (kind === "Fuel Tanker" && naval && rng(w.at, i, stay, "fleet")() < 0.15) kind = "Fleet Tanker";
    const spec = KINDS[kind];
    let tons = spec.tons;
    // A yacht is now and then the smaller Roam Pod, 50 tons (the user's, 12 December 2026): its own dice, so the
    // rest of her rolls stay as they were.
    if (kind === "Yacht" && rng(w.at, i, stay, "design")() < ROAM_POD_SHARE) tons = ROAM_POD_TONS;
    // Where, and doing what.
    // A Red Zone's dark ships keep to a gas giant or the jump limit.
    const p = lurks ? 0.8 + r() * 0.2 : r();
    let place: Contact["place"], mission: string, thrust = 0, runAt: number | undefined;
    const offset = () => 2_000 + r() * 40_000, bearing = () => r() * Math.PI * 2;
    if (kind === "Mining Ship" && belts.length) {
      // Miners work the belts (the user's, 12 December 2026): a Seeker most often, a Rockhound Prospector, now and
      // then a Lodestar. About a third are on their way between the belt and the main world, hauling ore in or going
      // back out; the rest are at the belt, prospecting.
      const d = r(), belt = pick(belts);
      tons = d < 0.55 ? 100 : d < 0.88 ? 200 : 1_000;
      if (r() < 0.35) {
        const there = { body: belt.key, mode: "orbit" as Location["mode"] }, home = { body: main.key, mode: (hasHigh ? "docked" : "orbit") as Location["mode"] };
        const km = kmBetween(main, belt), trip = km < LOCAL_KM ? 3 : runHours(km, spec.thrust, false);
        const leaves = trip > life ? end - trip : start + r() * (life - trip), inward = r() < 0.5;
        place = { from: inward ? there : home, to: inward ? home : there, along: 0, period: trip, phase: -leaves / trip, t0: leaves, once: true };
        mission = inward ? `hauling ore in to ${main.name}` : `heading out to ${belt.name}`; thrust = spec.thrust;
      } else {
        place = { body: belt.key, mode: "orbit", km: 500 + r() * 20_000, bearing: bearing() }; mission = tons >= 1_000 ? "mining" : "prospecting";
      }
    } else if ((kind === "Fuel Tanker" || kind === "Fleet Tanker") && giants.length) {
      place = { body: pick(giants).key, mode: "skim", km: 1_000 + r() * 5_000, bearing: bearing() }; mission = "skimming fuel";
    } else if (kind === "System Defence Boat" || kind === "Police Cutter" || kind === "Patrol Corvette") {
      // Patrols watch the main world and the jump limit beyond it.
      const out = r() < 0.5;
      place = { body: main.key, mode: out ? "clear" : "orbit", km: offset(), bearing: bearing() };
      mission = out ? "patrolling the jump limit" : "on patrol"; thrust = Math.min(spec.thrust, 2);
    } else if (kind === "Shuttle") {
      // Back and forth between the highport (or orbit) and the downport, a trip at a time, her stay shared out among
      // them: each trip ends where it was going, and she is gone only once the last has landed.
      // A port near by: a 40 t shuttle crosses no system (playtest, 17 December 2026: 20 AU).
      const near = ports.filter((b) => kmBetween(main, b) < SHUTTLE_KM), port = near.length ? pick(near) : main;
      r();
      const up = { body: main.key, mode: (hasHigh ? "docked" : "orbit") as Location["mode"] }, down = { body: port.key, mode: "orbit" as Location["mode"] };
      const km = kmBetween(main, port), trip = km < LOCAL_KM ? 3 : runHours(km, spec.thrust, false);
      const trips = Math.max(1, Math.floor(life / trip)), slot = life / trips, k = Math.min(trips - 1, Math.floor((hours - start) / slot));
      // (A trip longer than her whole stay: already on her way, landing as it ends.)
      const leaves = trip > life ? end - trip : start + k * slot;
      place = { from: k % 2 ? down : up, to: k % 2 ? up : down, along: 0, period: trip, phase: -leaves / trip, t0: leaves, once: true };
      mission = k % 2 ? "ferrying up from the downport" : "ferrying to the downport"; thrust = spec.thrust;
    } else if (p < 0.3) {
      // Inbound from the jump limit, from somewhere on a route: in at the start of her stay, then at the port.
      const from = routes.length ? pick(routes).world.name : "deep space";
      r();
      place = { from: { body: main.key, mode: "clear" }, to: { body: main.key, mode: hasHigh ? "docked" : "orbit" }, along: 0, period: 30, phase: 0, once: true };
      mission = `inbound from ${from}`; thrust = spec.thrust;
      runAt = start;
    } else if (p < 0.55) {
      // Outbound: at the port, leaving so as to reach the jump limit as her stay ends.
      const to = routes.length ? pick(routes).world.name : "deep space";
      r();
      place = { from: { body: main.key, mode: hasHigh ? "docked" : "orbit" }, to: { body: main.key, mode: "clear" }, along: 0, period: 30, phase: 0, once: true };
      mission = `outbound for ${to}`; thrust = spec.thrust;
      runAt = -1;
    } else if (p < 0.8) {
      place = { body: main.key, mode: hasHigh && r() < 0.6 ? "docked" : "orbit", km: hasHigh ? 5 + r() * 200 : 500 + r() * 30_000, bearing: bearing() };
      mission = (place as { mode: string }).mode === "docked" ? "docked at the highport" : "in orbit";
    } else if (p < 0.9 && giants.length) {
      place = { body: pick(giants).key, mode: "skim", km: 1_000 + r() * 8_000, bearing: bearing() }; mission = "skimming fuel";
    } else {
      place = { body: main.key, mode: "clear", km: offset(), bearing: bearing() };
      mission = r() < 0.5 ? "waiting at the jump limit" : "just out of jump"; thrust = r() < 0.5 ? 1 : 0;
    }
    // No two ships in the system with one name: a clash is the second of the name, II (no extra dice, so the rest stay as they were).
    const name = uniqueName(shipName(r, w.allegiance), names);
    names.add(name);
    const transponder = r() >= spec.dark;
    // A ship we fought is gone (the dice still rolled for her, so the others stay as they were).
    const id = `${w.at}|${i}|${stay}`;
    if (isGone(g, id)) continue;
    place = "from" in place ? { ...place, from: kept(place.from, start, id), to: kept(place.to, start, id) } : kept(place, start, id);
    // A run made once in her stay, which always ends where it was going: an arrival comes in as her stay begins (or,
    // a run longer than her stay, already on her way, arriving as it ends); a departure reaches the jump limit as her
    // stay ends, when she jumps. Only ships waiting somewhere go without getting anywhere.
    let done: number | undefined;
    if ("from" in place && runAt !== undefined) {
      const a = limitOf(main.key, start), km = outKm(a), run = runHours(km, thrust, place.to.mode === "clear");
      const from = runAt >= 0 && run <= life ? runAt : end - run;
      place.phase = -from / run; place.t0 = from; done = from + run;
    }
    // Her run over, she's where it took her for the rest of her stay (playtest, 16 December 2026: docked, yet still
    // "inbound", and robbed at her berth).
    if ("from" in place && place.t0 !== undefined && hours >= (done ?? place.t0 + (place.period ?? Infinity)) && (place.to.mode === "docked" || (place.to.mode === "orbit" && runAt !== undefined))) {
      const docked = place.to.mode === "docked";
      place = { ...place.to, km: docked ? 5 + r() * 200 : 500 + r() * 30_000, bearing: bearing() };
      mission = docked ? "docked at the highport" : "in orbit";
    }
    out.push({ id, name, kind, tons, mission, thrust, transponder, place: lifted(place), tl: w.profile.tech });
  }
  // The lanes' traders here now, as many as there's room for (the same ones each time: those here longest first).
  // Their runs to and from the jump limit take as long as it is far, at their own Thrust.
  // (Each with one jump limit for her whole visit: where it was as she arrived.)
  const limitKm = (at: number) => outKm(limitOf(main.key, at));
  traders.push(...fleetAt(u, w, hours, (th, out, at) => runHours(limitKm(at), th, out)));
  for (const f of traders) {
    if (out.length >= max) break;
    if (isGone(g, f.id)) continue;
    let name = f.name;
    for (let k = 2; names.has(name) && k < 9; k++) name = `${f.name} ${["", "", "II", "III", "IV", "V", "VI", "VII", "VIII"][k]}`;
    names.add(name);
    // Her jump limit where it was as she arrived, for her whole visit.
    const began = hours - f.hoursIn;
    const place = "from" in f.place ? { ...f.place, from: kept(f.place.from, began, f.id), to: kept(f.place.to, began, f.id) } : kept(f.place, began, f.id);
    // Her run timed from her schedule: phase unwrapped so the run is played once, from where she is now.
    if ("from" in place && place.once && f.runFrom !== undefined) {
      const a = limitOf(main.key, began), km = outKm(a), run = runHours(km, f.thrust, place.to.mode === "clear");
      place.phase = f.runFrom / run - hours / run; place.t0 = hours - f.runFrom;
    }
    out.push({ id: f.id, name, kind: f.kind, tons: KINDS[f.kind].tons, mission: f.mission, thrust: f.thrust, transponder: f.transponder, place: lifted(place), fleet: f.fleet, tl: w.profile.tech });
  }
  // The missions' own ships (missionplay.ts): a target ship on her route, an anti-piracy area's pirates, a lost ship
  // found and a rival searching for her. Not held to `max`: a mission's ship is always there to be found.
  out.push(...missionShips(u, g, w, bodies, hours, main, !!hasHigh, limitOf, kept, lifted).filter((c) => !isGone(g, c.id)));
  // A corsair base's own ships, unfound and with no job about it: now and then (baseShips).
  out.push(...baseShips(u, g, w, bodies, hours, main, limitOf, kept, lifted).filter((c) => !isGone(g, c.id)));
  // Whoever follows us for what we took out of a ruin (shadow.ts); where she is goes by where we are (contactAt).
  const tail = g.at === w.at ? shadowId(g) : null;
  if (tail && !isGone(g, tail)) out.push({ id: tail, name: pirateName(rng(tail, "name"), w.allegiance), kind: "Unknown", tons: 300, mission: "holding off", thrust: 0, transponder: false, place: { body: main.key, mode: "clear", km: 0, bearing: 0 } });
  // The targeted ship (chase.ts): on her own fixed course, in place of the traffic's, until it ends (she docks, lands
  // or jumps) or she's fought; nothing in the traffic moves her or takes her away.
  const tg = g.ship.target;
  if (tg && tg.at === w.at) {
    const mine = out.filter((c) => c.id !== tg.id);
    // A mission's ship keeps her mission (the traffic's own contact had it), and a find on the sensors stays a find: a
    // prize targeted to intercept her lost her prize's actions and could be fired on (the user's, 13 December 2026).
    const was = out.find((c) => c.id === tg.id);
    const job = was?.job ?? missionShipOf(tg.id)?.job;
    // A find no longer on the sensors (salvaged, taken, left) isn't shown at all.
    const derelict = was?.derelict, lostFind = findOf(tg.id) !== null && !derelict;
    if (!lostFind && !isGone(g, tg.id) && trackState(tg.track, hours)) mine.push({ ...targetContact(tg, hours), ...(job ? { job } : {}), ...(derelict ? { derelict, mission: was?.mission ?? "adrift" } : {}) });
    return trueSize(mine, pirateDanger(u, w));
  }
  return trueSize(out, pirateDanger(u, w));
}

/** The mark in ship.gone of a contact that jumped out on game day `day`: gone for a week, as a mission's ship keeps her id and may come back. */
export const jumpedOut = (id: string, day: number): string => `${id}@${day}`;
/** The ships gone from the traffic, with one more: enough of them kept for years of fights (the play-tests, 29 December 2026: past the fortieth, ships taken came back). */
export const goneWith = (gone: readonly string[] | undefined, id: string): string[] => [id, ...(gone ?? []).filter((x) => x !== id)].slice(0, 1_000);

const read = new WeakMap<readonly string[], { taken: ReadonlySet<string>; jumped: ReadonlyMap<string, number> }>();
/** ship.gone read once, as it is asked of every ship there is, over and over: those gone for good, and the last day each of the rest jumped out. */
function goneIn(gone: readonly string[]): { taken: ReadonlySet<string>; jumped: ReadonlyMap<string, number> } {
  let r = read.get(gone);
  if (!r) {
    const jumped = new Map<string, number>(), taken = new Set<string>();
    for (const x of gone) { const m = /^(.*)@(\d+)$/.exec(x); if (m) jumped.set(m[1]!, Math.max(jumped.get(m[1]!) ?? 0, Number(m[2]))); taken.add(x); }
    read.set(gone, (r = { taken, jumped }));
  }
  return r;
}

/**
 * A ship we fought is gone from the traffic (combat/game.ts). But a mission's target that struck to us and is still
 * wanted destroyed stays, to be found and finished (the user's, 8 December 2026). A search's lost ship is gone once
 * she is no longer out there (missions.ts onSensors): a target on her is dropped with her.
 */
export function isGone(g: GameState, id: string): boolean {
  const hers = missionShipOf(id), lost = hers?.part === "lost" ? (g.ship.patrons ?? []).find((p) => p.id === hers.job)?.mission.rescue : undefined;
  if (lost && !onSensors(lost)) return true;
  if (!g.ship.gone?.length) return false;
  const { taken, jumped } = goneIn(g.ship.gone), day = jumped.get(id);
  if (day !== undefined && dayOf(g.date) - day < 7) return true;
  if (!taken.has(id)) return false;
  return hers?.part !== "target" || !(g.ship.patrons ?? []).some((p) => p.id === hers.job && p.taken && !p.done && p.mission.target?.taken && stillAbout(p.mission));
}

/**
 * A ship running dark's true tonnage and design: the pirate design a fight with her would find (combat/game.ts
 * startAttack, and the Sensors' scan, roll her from her id the same way). Every one was listed as 100 t, whatever she
 * proved to be (the user's, 6 December 2026); her hull outside the windows is her real ship too (13 December 2026).
 * Kept, as working her out means building the ship.
 */
const darkShips = new Map<string, { tons: number; design: string }>();
function shipBehind(c: Contact): { tons: number; design: string } {
  let t = darkShips.get(c.id);
  if (t === undefined) {
    const sh = contactShipOf(c).ship;
    t = { tons: sh.tons, design: sh.type };
    if (darkShips.size > 500) darkShips.delete(darkShips.keys().next().value!);
    darkShips.set(c.id, t);
  }
  return t;
}
/**
 * Pirate ships' stays in a system, each rolled from her slot's own dice: how long, which one it is, and when it began. In
 * her base's own system (`base`: the body it is on) she is coming or going between there and the jump limit at 1 G
 * (`ship`), and her stay is always longer than the run (playtest, 17 December 2026: far out, she vanished on her way). Her
 * run in over, she is in orbit there.
 */
const staysIn = (u: Universe, w: World, main: Body, hours: number) => (d: () => number, base: Body | null) => {
  const furthest = base ? starShadowAu(systemOfWorld(u, w, "001-1105").system) + 2 * main.orbit.au + base.orbit.au : 0;
  const life = 12 + d() * 36 + (base ? runHours(furthest * AU_KM, 1, false) : 0), start0 = d() * life;
  const stay = Math.floor((hours + start0) / life), start = stay * life - start0;
  const ship = base ? (inbound: boolean, limit: { body: string; mode: Location["mode"] }, km: number): { place: Contact["place"]; mission: string; thrust: number } => {
    const orbit = { body: base.key, mode: "orbit" as Location["mode"] }, run = runHours(km, 1, !inbound), t0 = inbound ? start : start + life - run;
    if (inbound && hours >= start + run) return { place: { ...orbit, km: 2_000, bearing: 1 }, mission: "in orbit", thrust: 0 };
    return { place: { from: inbound ? limit : orbit, to: inbound ? orbit : limit, along: 0, period: 30, phase: -t0 / run, once: true, t0 }, mission: inbound ? `inbound to ${base.name}` : "outbound", thrust: 1 };
  } : null;
  return { life, stay, start, ship };
};

/**
 * Where a corsair is in her stay (staysIn): in her base's own system, to or from the body it is on; elsewhere waiting at
 * the jump limit, or going home out to it, bound for her base's system (follow her, and her destination shows). `r`:
 * her own dice, rolled only where she waits.
 */
function corsairPlace(r: () => number, main: Body, stay: ReturnType<ReturnType<typeof staysIn>>, o: { toBase: boolean; waits: boolean; limit: { body: string; mode: Location["mode"] }; limitKm: number; baseKm: number; home: string }): { place: Contact["place"]; mission: string; thrust: number } {
  if (stay.ship) return stay.ship(o.toBase, o.limit, o.limitKm + o.baseKm);
  if (o.waits) return { place: { body: main.key, mode: "clear", km: 3_000 + r() * 20_000, bearing: r() * Math.PI * 2 }, mission: "waiting at the jump limit", thrust: 0 };
  const run = runHours(o.limitKm, 1, true), t0 = stay.start + stay.life - run;
  return { place: { from: { body: main.key, mode: "orbit" }, to: o.limit, along: 0, period: 30, phase: -t0 / run, once: true, t0 }, mission: `outbound for ${o.home}`, thrust: 1 };
}

const trueSize = (cs: Contact[], here: 0 | 1): Contact[] => cs.map((c) => { if (c.kind !== "Unknown" || c.derelict) return c; const x = { ...c, danger: c.danger ?? here }; return { ...x, ...shipBehind(x) }; });

/**
 * A corsair base's own comings and goings, with no mission (house rule, the user's, 6 December 2026): while the base
 * is unfound, now and then one of its ships in its own system, between the jump limit and the body it is on, and more
 * rarely one in a system within two parsecs, waiting at the jump limit or going home (follow her, and the base's
 * system shows). Far fewer than an anti-piracy job's (missionShips): a slot per base, mostly empty. None for a base
 * found, or one a job of ours is about, whose pirates are the job's.
 */
function baseShips(u: Universe, g: GameState, w: World, bodies: readonly Body[], hours: number, main: Body,
  limitOf: (key: string, at: number) => { x: number; y: number },
  kept: <L extends { body: string; mode: string }>(l: L, at: number, who: string) => L, lifted: (p: Contact["place"]) => Contact["place"]): Contact[] {
  const known = new Set((g.ship.corsairs ?? []).map((c) => c.at));
  for (const p of g.ship.patrons ?? []) if (p.taken && !p.done && p.mission.anti) known.add(p.mission.anti.base);
  const limitKm = (at: number) => outKm(limitOf(main.key, at));
  const stayOf = staysIn(u, w, main, hours);
  const out: Contact[] = [];
  for (const base of hiddenBasesNear(u, w)) {
    if (known.has(base.at)) continue;
    const home = base.at === w.at;
    const baseBody = home ? hiddenBaseBody(w, bodies) : null;
    if (home && !baseBody) continue;
    const whole = stayOf(rng("corsair", base.at, w.at, "stay"), baseBody), { stay, start } = whole;
    const r = rng("corsair", base.at, w.at, stay), phase = r();
    // Mostly nobody: a ship about a third of the time in the base's own system, a tenth in one near it.
    if (phase >= (home ? 0.3 : 0.1)) continue;
    const name = pirateName(r, w.allegiance), limit = kept({ body: main.key, mode: "clear" as Location["mode"] }, start, `${base.at}|${stay}`);
    // The base may be on a body far from the main world: the way there as well (the second naval run: AUs in hours).
    const { place, mission, thrust } = corsairPlace(r, main, whole, { toBase: phase < 0.15, waits: phase < 0.05, limit, limitKm: limitKm(start), baseKm: baseBody ? kmBetween(main, baseBody) : 0, home: base.name });
    out.push({ id: `cb|${base.at}|${w.at}|${stay}`, name, kind: "Unknown", tons: 100, mission, thrust, transponder: false, place: lifted(place), tl: w.profile.tech });
  }
  return out;
}

/**
 * The missions' ships in this system now (missionplay.ts; house rules, the user's, 4 December 2026):
 * - A target ship at a stop on her route: in from the jump limit, docked (or in orbit), out to the limit for the next.
 * - Anti-piracy: a pirate at a time in each system of the area (coming in from the base's system, waiting at the
 *   limit, or going back to it), three in the base's own, coming and going from the body the base is on.
 * - Search and rescue: the lost ship once found, where she lies; a rival searching the area, once she has come.
 */
function missionShips(u: Universe, g: GameState, w: World, bodies: readonly Body[], hours: number, main: Body, high: boolean,
  limitOf: (key: string, at: number) => { x: number; y: number },
  kept: <L extends { body: string; mode: string }>(l: L, at: number, who: string) => L, lifted: (p: Contact["place"]) => Contact["place"]): Contact[] {
  const out: Contact[] = [];
  const limitKm = (at: number) => outKm(limitOf(main.key, at));
  const still = (frame: string, p: [number, number]): Track => ({ frame, legs: [{ t0: 0, t1: Infinity, p0: p, v0: [0, 0], a: [0, 0] }], end: { kind: "stay", at: Infinity } });
  for (const p of g.ship.patrons ?? []) {
    if (!p.taken || p.done || !p.mission.goals) continue;
    const m = p.mission;
    // A target ship at a stop of her route.
    const t = m.target;
    // Taken (she struck to us) but still wanted destroyed: she is still about, to be finished (the user's, 8 December 2026).
    // Not while she lies by us as she struck, on the sensors as a find (combat/game.ts).
    if (t && stillAbout(m) && !(g.ship.derelicts ?? []).some((d) => d.at === w.at && d.beaten?.prizeOffer?.name === t.name)) {
      const at = targetAt(t, hours), s = at && !at.inJump ? t.route[at.stop] : undefined;
      if (s && s.at === w.at) {
        const spec = KINDS[t.kind], prev = t.route[at!.stop - 1]?.name ?? "deep space", next = t.route[at!.stop + 1]?.name ?? "deep space";
        const hoursIn = hours - s.arrive, stay = s.leave - s.arrive;
        const runIn = runHours(limitKm(s.arrive), spec.thrust, false), runOut = runHours(limitKm(s.arrive), spec.thrust, true) * 1.05;
        const outStart = stay - runOut, inEnd = runIn;
        // A ship running dark is given no berth: she keeps to orbit.
        const berthed = high && t.kind !== "Unknown", berth = { body: main.key, mode: (berthed ? "docked" : "orbit") as Location["mode"] };
        let place: Contact["place"], mission: string, thrust = 0;
        // No time to run in, make port and run out again before she jumps: she keeps to the jump limit for her stay (the
        // naval run, 18 December 2026: she was berthed the minute she arrived, to be caught only on her way out).
        if (runIn + runOut + 4 > stay) { place = { ...kept({ body: main.key, mode: "clear" as Location["mode"] }, s.arrive, p.id), km: 2_000, bearing: 1 }; mission = `at the jump limit, bound for ${next}`; }
        else if (hoursIn < inEnd) { place = { from: kept({ body: main.key, mode: "clear" as Location["mode"] }, s.arrive, p.id), to: berth, along: 0, period: 30, phase: 0, once: true }; mission = `inbound from ${prev}`; thrust = spec.thrust; }
        else if (hoursIn >= outStart) { place = { from: berth, to: kept({ body: main.key, mode: "clear" as Location["mode"] }, s.arrive, p.id), along: 0, period: 30, phase: 0, once: true }; mission = `outbound for ${next}`; thrust = spec.thrust; }
        else { place = { body: main.key, mode: berth.mode, km: berthed ? 40 : 2_000, bearing: 1 }; mission = berthed ? `docked at the highport, bound for ${next}` : `in orbit, bound for ${next}`; }
        if ("from" in place) {
          const run = hoursIn < inEnd ? runIn : runOut, from = hoursIn < inEnd ? s.arrive : s.arrive + outStart;
          place.phase = -from / run; place.t0 = from;
        }
        // Her escort, as the patron told it (N2's playtest: not on Sensors before the fight); a trap's other ship stays hidden.
        out.push({ id: missionShipId(p.id, "target"), name: t.name, kind: t.kind, tons: t.tons, mission: `${mission}${t.claimed && t.escort > 0 && t.guard ? `, escorted by a ${t.guard}` : ""}`, thrust, transponder: t.kind !== "Unknown", ...(t.kind === "Unknown" ? { danger: t.heavy ? 2 as const : 0 as const } : {}), place: lifted(place), tl: w.profile.tech, job: p.id });
      }
    }
    // Anti-piracy's pirates.
    const a = m.anti;
    if (a && (a.area.includes(w.at) || a.base === w.at)) {
      const home = a.base === w.at, n = home ? 3 : 1;
      const baseBody = home ? hiddenBaseBody(w, bodies) ?? main : main;
      for (let k = 0; k < n; k++) {
        const whole = staysIn(u, w, main, hours)(rng(p.id, w.at, k, "pirate stay"), home ? baseBody : null), { stay, start } = whole;
        const r = rng(p.id, w.at, k, stay, "pirate"), phase = r();
        // Some stays the place is empty: a low number in the area (the user's), more in the base's own system.
        if (!home && phase < 0.35) continue;
        const name = pirateName(r, w.allegiance);
        const limit = kept({ body: main.key, mode: "clear" as Location["mode"] }, start, `${p.id}|${k}|${stay}`);
        const { place, mission, thrust } = corsairPlace(r, main, whole, { toBase: phase < 0.5, waits: phase < 0.6, limit, limitKm: limitKm(start), baseKm: kmBetween(main, baseBody), home: a.baseName });
        out.push({ id: areaPirateId(p.id, k, stay), name, kind: "Unknown", tons: 100, mission, thrust, transponder: false, ...(home && k === 0 && a.flagship ? { danger: 2 as const } : {}), place: lifted(place), tl: w.profile.tech, job: p.id });
      }
    }
    // Search and rescue: the lost ship found, and a rival searching.
    const sr = m.rescue;
    if (sr && sr.at === w.at) {
      // Where the area was the day she was lost, kept beside its body (missions.ts areaRel), as the search sees it.
      const frame = sr.mode === "clear" ? main.key : sr.body, o = areaRel(u, w, sr);
      const centre: [number, number] = [o.x * AU_KM, o.y * AU_KM];
      const R = 25_000 * Math.sqrt(sr.patches / 4) * 0.6;
      const at = (k: number): [number, number] => { const ang = ((k + 0.5) / sr.patches) * Math.PI * 2; return [centre[0] + Math.cos(ang) * R, centre[1] + Math.sin(ang) * R]; };
      if (onSensors(sr)) {
        out.push({ id: missionShipId(p.id, "lost"), name: sr.ship.name, kind: sr.ship.kind, tons: sr.ship.tons, mission: herWreck(sr) ? "a wreck, adrift" : "crippled, adrift", thrust: 0, transponder: true,
          place: { body: frame, mode: "space", km: 0, bearing: 0 }, track: still(frame, at(sr.her)), tl: w.profile.tech, job: p.id });
      }
      const rv = sr.rival;
      if (rv && sr.sweeps > rv.after && !rv.gone && !(sr.found && sr.found.by === "us" && rv.kind !== "pirate")) {
        const k = rv.covered[rv.covered.length - 1] ?? (sr.her + 1) % sr.patches;
        out.push({ id: missionShipId(p.id, "rival"), name: rv.name, kind: rv.ship, tons: KINDS[rv.ship].tons, mission: sr.found?.by === "rival" ? `alongside the ${sr.ship.name}` : `searching for the ${sr.ship.name} too`, thrust: 0, transponder: rv.kind !== "pirate",
          place: { body: frame, mode: "space", km: 0, bearing: 0 }, track: still(frame, sr.found?.by === "rival" ? [at(sr.her)[0] + 2, at(sr.her)[1]] : at(k)), tl: w.profile.tech, job: p.id });
      }
    }
  }
  // Finds to salvage on the sensors (encounters.ts Derelict), where they were met: nobody aboard.
  for (const d of g.ship.derelicts ?? []) {
    if (d.at !== w.at || !d.place) continue;
    out.push({ id: findContactId(d.id), name: d.name, kind: d.kind, tons: d.tons, ...(d.design ? { design: d.design } : {}), mission: d.beaten ? (d.beaten.prizeOffer ? "struck to us" : "a wreck, adrift") : d.repairable ? "adrift, repairable" : "adrift", thrust: 0, transponder: false,
      place: { body: d.place.frame, mode: "space", km: 0, bearing: 0 }, track: still(d.place.frame, d.place.p), tl: w.profile.tech, derelict: d.id });
  }
  return out;
}

/** The farthest a shuttle works from the main world, km. */
const SHUTTLE_KM = 5_000_000;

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

interface Trader { id: string; name: string; kind: ContactKind; thrust: number; transponder: boolean; mission: string; place: Contact["place"]; runFrom?: number; fleet: Contact["fleet"]; hoursIn: number }

const namesOf = new WeakMap<Universe, Map<string, string[]>>();
/** The names of a lane's traders, no two alike: one that comes up again is rolled again apart (the play-tests, 29 December 2026). */
function laneNames(u: Universe, l: Lane, lane: string, n: number): string[] {
  let all = namesOf.get(u);
  if (!all) namesOf.set(u, all = new Map());
  const had = all.get(lane);
  if (had?.length === n) return had;
  const used = new Set<string>(), out: string[] = [];
  for (let k = 0; k < n; k++) {
    // Her own dice, as fleetAt throws them: when she sails, her kind, her name.
    const r = rng(lane, k, "trader");
    r(); traderKind(l, r);
    let name = shipName(r, l.a.allegiance);
    for (let i = 0; i < 20 && used.has(name); i++) name = shipName(rng(lane, k, "another name", i), l.a.allegiance);
    used.add(name); out.push(name);
  }
  all.set(lane, out);
  return out;
}

/**
 * The lanes' traders in this system now (house rule on GURPS Far Trader's numbers): each lane keeps enough ships
 * shuttling between its two worlds to carry its traffic (ships a day x the round trip), each on a schedule of her
 * own, so the one seen leaving here for the next world is there a week later, the same ship. In the system she is
 * inbound from the jump limit, docked (or in orbit where there is no highport), then outbound to jump. Those here
 * longest first, so the same ones are shown while they're here.
 */
function fleetAt(u: Universe, w: World, hours: number, runFor: (thrust: number, out: boolean, at: number) => number): Trader[] {
  const out: Trader[] = [];
  const high = starportOf(w.uwp, w.seed).highport;
  for (const l of lanesOf(u, w)) {
    const lane = `${l.a.at}-${l.b.at}`, n = Math.max(1, Math.round(l.ships * CYCLE));
    const here = l.a === w ? 0 : STAY + JUMP, other = otherEnd(l, w), names = laneNames(u, l, lane, n);
    for (let k = 0; k < n; k++) {
      const r = rng(lane, k, "trader");
      const at = ((hours / 24 + r() * CYCLE) % CYCLE + CYCLE) % CYCLE - here;
      if (at < 0 || at >= STAY) { r(); continue; }
      // On the busy lanes a merchant is now and then the Swan, built for jump-3 runs between busy worlds (her own
      // dice), and on any lane a Far Trader is now and then a Mithgiladan Trader.
      const k0 = traderKind(l, r), kind: ContactKind = k0 === "Far Trader" && rng(lane, k, "mithgiladan")() < MITHGILADAN_SHARE ? "Mithgiladan Trader"
        : k0 === "Subsidised Merchant" && l.btn >= 10 && rng(lane, k, "swan")() < 0.25 ? "Swan" : k0;
      const spec = KINDS[kind], hoursIn = at * 24;
      shipName(r, l.a.allegiance);
      const name = names[k]!, transponder = r() >= spec.dark;
      // In: from the jump limit to the port; out: from the port to the jump limit, leaving in time to reach it as her
      // stay ends (her own Thrust, as far as the limit is): no trader vanishes before she gets where she is going.
      // Where the limit is so far out that both runs and a few hours at the port won't fit her stay, she is already
      // on her way in when her stay begins (seen part-way in), or, further still, already on her way out.
      const arrived = hours - hoursIn, runIn = runFor(spec.thrust, false, arrived), runOut = runFor(spec.thrust, true, arrived) * 1.05;
      const outStart = STAY * 24 - runOut, inEnd = Math.max(0, Math.min(runIn, outStart - 4));
      const berth = { body: "main", mode: (high ? "docked" : "orbit") as Location["mode"] };
      let place: Contact["place"], mission: string, runFrom: number | undefined;
      if (hoursIn < inEnd) { place = { from: { body: "main", mode: "clear" }, to: berth, along: 0, period: 30, phase: 0, once: true }; mission = `inbound from ${other.name}`; runFrom = hoursIn + (runIn - inEnd); }
      else if (hoursIn >= outStart) { place = { from: berth, to: { body: "main", mode: "clear" }, along: 0, period: 30, phase: 0, once: true }; mission = `outbound for ${other.name}`; runFrom = hoursIn - outStart; }
      else { place = { body: "main", mode: berth.mode, km: high ? 5 + r() * 200 : 500 + r() * 30_000, bearing: r() * Math.PI * 2 }; mission = high ? `docked at the highport, bound for ${other.name}` : `in orbit, bound for ${other.name}`; }
      out.push({ id: `fleet|${lane}|${k}`, name, kind, thrust: hoursIn < inEnd || hoursIn >= outStart ? spec.thrust : 0, transponder, mission, place, ...(runFrom !== undefined ? { runFrom } : {}),
        fleet: { lane, bound: other.at, from: w.at, home: l.a.at }, hoursIn });
    }
  }
  // Those here longest first: where there's only room for so many, it's a newcomer who waits to be shown, never one
  // already in sight who vanishes on her way in or out.
  return out.sort((a, b) => b.hoursIn - a.hoursIn);
}

/**
 * Where a contact is. Given the game hour (from the epoch, as the game clock has it now, fast-forwards included),
 * ships under way move along their runs, speeding up and slowing down, and ships in orbit go round; without it,
 * where it was placed for the watch. (A run starts over once done: the traffic keeps coming.)
 */
function contactPosition(c: Contact, positionOf: (l: Location) => { x: number; y: number }, hours?: number): { x: number; y: number } {
  // A targeted ship: her fixed course, from her frame body.
  if (c.track) {
    const F = positionOf({ mode: "orbit", body: c.track.frame } as Location), s = trackState(c.track, hours ?? 0) ?? trackState(c.track, trackEnd(c.track));
    return s ? { x: F.x + s.p[0] / AU_KM, y: F.y + s.p[1] / AU_KM } : F;
  }
  if ("from" in c.place) {
    const p = c.place;
    const a = positionOf(p.from as Location), b = positionOf(p.to as Location);
    const R = placeRunHours(p, kmBetween(a, b), c.thrust), f = placeRunShare(p, hours ?? 0, R);
    const s = hours !== undefined && p.period ? (p.to.mode === "clear" ? f * f : along(f)) : p.along;
    return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
  }
  const base = positionOf({ mode: c.place.mode === "skim" ? "orbit" : c.place.mode, body: c.place.body, ...(c.place.rel ? { rel: c.place.rel } : {}) } as Location);
  const au = c.place.km / AU_KM;
  // In orbit (not docked or keeping station at the jump limit), round about once in a few hours, slower further out.
  const turning = hours !== undefined && (c.place.mode === "orbit" || c.place.mode === "skim");
  const bearing = c.place.bearing + (turning ? (hours! / Math.max(1.5, c.place.km / 4000)) * Math.PI * 2 : 0);
  return { x: base.x + Math.cos(bearing) * au, y: base.y + Math.sin(bearing) * au };
}

/** Where a contact is now, AU, at game hour `hour`: as contactPosition has it, but for the ship that follows us, who is where we are and off a way. */
export const contactAt = (g: GameState, c: Contact, system: StarSystem, bodies: readonly Body[], hour: number): { x: number; y: number } =>
  (isShadow(c.id) && !c.track ? shadowPlace(g, system, bodies, hour) : contactPosition(c, (l) => positionOf(l, system, bodies), hour));

// ---- Seeing them --------------------------------------------------------------------

/**
 * Who makes the sensor checks: whoever aboard is best at Electronics (sensors), wherever they sit (Help: Sensors; the
 * user's, 11 December 2026: it was the best of the sensor operators, passing over an engineer better at it). Of those as
 * good, whose post it is (crew.ts sensorPost). `stats`: the characteristics the check goes by.
 */
export function sensorOperator(crew: readonly CrewMember[], stats: readonly ("INT" | "EDU")[] = ["EDU"]): CrewMember | undefined {
  const byPost = [...crew].sort((a, b) => sensorPost(a) - sensorPost(b)), way = { skill: "Electronics", spec: "sensors", stats };
  const dm = Math.max(...byPost.filter(canAct).map((m) => handOf(m, way).dm));
  return byPost.find((m) => canAct(m) && handOf(m, way).dm === dm);
}

export { clearOf };

/**
 * Traffic control, hailed on setting off to dock at or land at a class A to D
 * starport (house rule, after Freelance Traveller's starport traffic
 * control): 2D, +1 at a port with 20 or more arrivals a day, +2 at 50 or more,
 * +2 for a black-listed ship. 9 or less, cleared straight in; 10+, hold off
 * the port for a berth (half of 1D hours, added to the trip). Seeded by the
 * port and the moment of asking. Inspections are High Guard's, rolled on arriving (trade/inspection.ts).
 * Honours with the polity (honours.ts, the user's, 18 December 2026): our renown in our favour on the roll, and
 * priority docking never holds us off the port. A port on another world or moon of the system answers for itself, by its
 * own class; the lanes' ships go to the main world's (the user's, 26 December 2026).
 */
export function trafficControl(g: GameState, u: Universe, to: Location, bodies: readonly Body[]): { log: string; hold: number } | null {
  const here = u.byHex.get(g.at), body = bodyAt(to, bodies), own = to.mode === "landed" && !body.main ? body : null;
  // A spaceport's F and G are as a starport's C and D.
  if (!here || !"ABCDFG".includes((own ? portOf(own) ?? "X" : here.uwp).charAt(0).toUpperCase())) return null;
  const { name } = own ?? here, arrivals = own ? 0 : trafficOf(u, here).arrivals;
  const d = dice(g.at, g.date, g.hour.toFixed(3), "traffic control");
  const tc = d.roll(2) + (arrivals >= 50 ? 2 : arrivals >= 20 ? 1 : 0) + ((g.ship.quirks ?? []).includes("blacklisted") ? 2 : 0) - renownAt(g, u, here);
  if (tc < 10) return { log: `${name} traffic control cleared us straight in.`, hold: 0 };
  if (priorityDocking(g, u, here)) return { log: `${name} traffic control cleared us straight in, ahead of the ships waiting for a berth: priority docking, for our honours with ${authorityOf(here).name}.`, hold: 0 };
  // 1D half-hours, as a span (rules.ts spanD).
  const hold = spanD(1, d.random) / 2;
  return { log: `${name} traffic control had us hold off the port for a berth, ${hoursText(hold)}.`, hold };
}
