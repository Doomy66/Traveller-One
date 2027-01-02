import { easeBetween, ease } from "../shared/easing";
import * as B from "@babylonjs/core";
import { BODY_BEARING, type LandingTo, type Space } from "./space";
import { buildHighport, type Highport } from "./highport";
import { buildBaseStation } from "./basestation";
import { buildOutStation, type OutStation } from "./outstation";
import { chartedPlaces, stationRound } from "../shared/sitejobs";
import { buildShips, type Ships } from "./ships";
import { buildPirate, type PirateOut } from "./pirate";
import { buildBelt, type Belt } from "./belt";
import { buildMining, type Mining } from "./mining";
import { buildSkim, type Skim } from "./skim";
import { buildStreaks, type Streaks } from "./streaks";
import { buildCargo, type Cargo } from "./cargo";
import { buildEntry, airShake, type Entry } from "./entry";
import { lookOf, wildLookOf, portSeedOf, type WorldLook } from "./world";
import { bodyAt, clearOf, progress, tripAlong, speedKms, roundRing, LOCAL_KM, LANDING_HOURS, type Location, type Trip, shipAt, isBerthed } from "../shared/travel";
import { centreOf, portOf, type Body } from "../shared/bodies";
import { netDirection } from "../shared/landing";
import { contactAt, contactsIn, type Contact } from "../shared/traffic";
import { systemOfWorld, type Universe } from "../shared/universe";
import { dayOf, clockHours } from "../shared/calendar";
import { starportOf } from "../shared/starport";
import { nearStars, skySeed } from "../shared/sky";
import { type GameState } from "../shared/game";
import { parseUwp } from "@planethex/planet";
import { sunAt } from "./daylight";
import { handoverKm } from "../ui/portground";
import { heldClear } from "./landed";
import { VERY_LONG_KM, kmBetween } from "../shared/distance";
import { tasksLeft, busyHours } from "../shared/tasks";
import { now } from "../shared/gameclock";
import { contactsKey } from "../shared/missionplay";
import { holdOutside, outsideMs } from "./heldclock";
import { systemAtStart } from "../shared/whereabouts";

/**
 * Everything outside the ship as the game has it, frame by frame: which body is out there and how far off, which way
 * the ship faces, the stations, the traffic, a belt's rocks, a gas giant's clouds, landing and lifting off, the ground
 * when landed. Shared by the bridge (main.ts) and the observation port at Sensors (port.ts), so both see the same.
 */

/** The things outside the ship besides space.ts's sky and world, built into a scene. */
export interface OutsideParts {
  space: Space;
  highport: Highport;
  baseStations: Record<"naval" | "scout", Highport>;
  /** A small station in orbit: one a job of ours is at, or one on the charts. */
  outStation: OutStation;
  streaks: Streaks;
  skim: Skim;
  belt: Belt;
  /** At a belt site: its rock, and mining there, the drill's beam and the drones (mining.ts). */
  mining: Mining;
  shipsOut: Ships;
  /** In a fight: the pirate ship outside at its true size for the range (set by whoever watches the game). */
  pirateOut: PirateOut;
  /** Grav pallets plying between the ship and the port while cargo is loaded or sold, landed at a starport (cargo.ts). */
  cargo: Cargo;
  /** Coming down into a world's air: the buffeting (entry.ts). */
  entry: Entry;
}

/** Build the outside's parts: `skimPitch` is where the window's middle is, for a gas giant's horizon (skim.ts). */
export function buildOutside(scene: B.Scene, space: Space, camera: B.Camera, skimPitch: number): OutsideParts {
  return {
    space,
    highport: buildHighport(scene, space.addOutside),
    // The bases' stations (bases.ts, basestation.ts), built when first seen.
    baseStations: {
      naval: buildBaseStation(scene, "naval", space.addOutside),
      scout: buildBaseStation(scene, "scout", space.addOutside),
    },
    outStation: buildOutStation(scene, space.addOutside),
    streaks: buildStreaks(scene),
    skim: buildSkim(scene, space, camera, skimPitch),
    belt: buildBelt(scene, space.addOutside),
    mining: buildMining(scene, space.addOutside),
    // Other ships outside the windows: the traffic within short range (shared/traffic.ts).
    shipsOut: buildShips(scene, space.addOutside),
    pirateOut: buildPirate(scene, space.addOutside),
    cargo: buildCargo(scene, space.addOutside),
    entry: buildEntry(scene, camera),
  };
}

type System = ReturnType<typeof systemOfWorld>["system"];
export interface SystemNow { key: string; system: System; bodies: Body[] }
/** Which body is outside the window, and how far off it is (km). */
export interface ViewNow { body: Body; km: number; s: SystemNow }

export interface Outside {
  parts: OutsideParts;
  /** The system as it was when the state last changed (a trip is played against the system as it was when it set out). */
  systemFor(g: GameState): SystemNow;
  /** Each body's look, by "<hex>|<body key>" (and its wild grounds by "...|<place>"); and those finished, built or failed. */
  looks: Map<string, Promise<WorldLook>>;
  lookBuilt: Set<string>;
  buildLook(key: string, system: System, body: Body): void;
  /** The key of the body's look shown, once it is ready ("" until then). */
  shownBody(): string;
  /** Each frame first: a new system gets its own sky, and the last one's looks go (all but any built ahead for this one). */
  atSystem(g: GameState): void;
  /** In jump space: draw the sky of the system she will come out in now, while nothing outside is seen, so arriving does not wait for it. */
  skyAhead(hex: string): void;
  /** Each frame in jump space: nothing outside. */
  inJump(): void;
  /** Each frame otherwise: everything outside, from the game. What is outside, and how far down a landing is (fallOf). */
  frame(g: GameState): { v: ViewNow; fall: number | null };
  /** Show the traffic near enough to see; how many ships are within `sensorKm`. */
  traffic(g: GameState, sensorKm?: number): number;
  /** Stop: looks still being built are not put up. */
  dispose(): void;
}

/** As the bridge's: each station seen from afar, on its own bearing off the bow (inside the window, clear of the HUD), and how far off it looks (m): nearer than it really is, so each can be made out (house rule on looks). */
const FAR_OF: Record<string, { dir: B.Vector3; metres: number }> = {
  highport: { dir: new B.Vector3(-0.12, 0.26, 1), metres: 12_000 },
  scout: { dir: new B.Vector3(-0.45, 0.16, 1), metres: 8_000 },
  naval: { dir: new B.Vector3(0.25, 0.3, 1), metres: 10_000 },
};

/** A job's station: clear of the others' bearings, and how far off we lie from it (m). */
const OUT_AT = { dir: new B.Vector3(0.05, 0.05, 1), metres: 310 };
/** Under way, it is seen to this far off (km). */
const OUT_KM = 60;

/**
 * Landing or lifting off: a short trip (travel.ts LOCAL_KM) with the ground at one end and not the other. How far
 * down she is, 0 in orbit (or docked) to 1 on the ground; else null. Through it: turning to face the world (to
 * FALL_FACE), closing on it (to FALL_GROUND), then the ground, coming down a glide path DESCENT_AHEAD metres long
 * from DESCENT_ALT up.
 */
export function fallOf(tr: GameState["ship"]["trip"]): number | null {
  if (!tr) return null;
  const up = tr.from.mode === "landed", down = tr.to.mode === "landed";
  if (!up && !down) return null;
  if (tr.km < LOCAL_KM) {
    const p = progress(tr);
    // A hop between two places on the same world's ground (the starport to a corsair base's field, say: the user's,
    // 5 December 2026): up off it for the first half, then down again.
    if (up && down) return p < 0.5 ? 1 - 2 * p : 2 * p - 1;
    return down ? p : 1 - p;
  }
  // From beyond orbit (or another world's ground) down to the ground (the user's, 5 December 2026): the trip's last
  // hour, its landing, is the same turn, approach and descent (a fast-forward slows for it: travel.ts landingPaced).
  // Up off the ground, the takeoff (takeoffOf).
  if (!down) return null;
  const h = progress(tr) * tr.hours - (tr.hours - fallHours(tr));
  return h >= 0 ? Math.min(1, h / fallHours(tr)) : null;
}
/** How many game hours the fall (fallOf) takes: a short trip all of it (a hop, half each way), a longer one its landing hour. */
const fallHours = (tr: NonNullable<GameState["ship"]["trip"]>): number =>
  tr.km >= LOCAL_KM ? Math.min(tr.hours, LANDING_HOURS) : tr.from.mode === "landed" && tr.to.mode === "landed" ? tr.hours / 2 : tr.hours;
/** Whether the fall (fallOf) is coming down to the ground now, not going up off it (a hop: in its second half). */
const fallsDown = (tr: NonNullable<GameState["ship"]["trip"]>): boolean =>
  tr.to.mode === "landed" && (tr.from.mode !== "landed" || tr.km >= LOCAL_KM || progress(tr) >= 0.5);
const FALL_FACE = 0.2, FALL_GROUND = 0.62, DESCENT_ALT = 1800, DESCENT_AHEAD = 5000;
/**
 * Coming down (the user's design, 13 December 2026: head for the place she is landing at, the detail coming as she
 * nears): the turn to face the world to LAND_FACE, closing on it from space to LAND_GROUND, where the ground's own
 * view takes over from the handover height (portground.ts handoverKm), down to the glide path's start by LAND_LOW,
 * and the glide path from there. Lifting off has its own shares (LIFT_FACE, LIFT_GROUND).
 */
const LAND_FACE = 0.15, LAND_GROUND = 0.4, LAND_LOW = 0.7;
/**
 * Lifting off to orbit, from the ground's end (fallOf counts down): the climb on the ground's own view to LIFT_GROUND,
 * the world falling away astern to LIFT_FACE, then swinging round to where it sits in orbit. On the old shares (the
 * climb only to FALL_GROUND) nearly two thirds of it was empty space, the world out of sight behind (the user's,
 * 13 December 2026).
 */
const LIFT_FACE = 0.12, LIFT_GROUND = 0.3;
/** The glide path's slope, held from the handover height down to its start, the place she is landing at on the nose. */
const GLIDE = Math.atan2(DESCENT_ALT, DESCENT_AHEAD + 150);
/** How high the glide path has her `ahead` metres out (the descent below, with alt and ahead each from how far down). */
const glideAlt = (ahead: number) => DESCENT_ALT * Math.pow(Math.max(0, ahead) / DESCENT_AHEAD, 1.6 / 1.3);
/**
 * Hovering down onto a wild site (landed.ts hoverOf): the last HOVER_SHARE of the descent is the drop straight down,
 * the glide path played in the rest; she comes level at the hover height HOVER_SLOPE metres up for every metre out.
 */
const HOVER_SHARE = 0.2, HOVER_SLOPE = 0.35;
/**
 * Where the turn ends and the ground takes over (fallOf). At a belt's port rock there is no world to close on, so
 * the descent follows the turn at once (travel.ts beltPort, played in half the time).
 */
const fallPhases = (tr: GameState["ship"]["trip"], onPlace: boolean): { face: number; ground: number; low: number } =>
  tr?.beltPort ? { face: 0.2, ground: 0.2, low: 0.2 }
  : tr && fallsDown(tr) && onPlace ? { face: LAND_FACE, ground: LAND_GROUND, low: LAND_LOW }
  // Coming down the old way, the same turn as the new (LAND_FACE): the way down is chosen as the turn ends (landWay).
  : tr && fallsDown(tr) ? { face: LAND_FACE, ground: FALL_GROUND, low: FALL_GROUND }
  : tr && tr.from.mode === "landed" ? { face: LIFT_FACE, ground: LIFT_GROUND, low: LIFT_GROUND }
  : { face: FALL_FACE, ground: FALL_GROUND, low: FALL_GROUND };
/**
 * Lifting off (the user's design, 23 November 2026), `u` 0 on the ground to 1 where space takes over: straight up
 * LIFT_HOVER metres, then forward and up, gathering speed, the nose coming up; the sky clearing to the stars.
 */
const LIFT_RISE = 0.3, LIFT_HOVER = 100, LIFT_CLIMB = 3000, LIFT_FORWARD = 6000, LIFT_PITCH = 0.42;
/**
 * Setting off from the ground for anywhere beyond orbit (the user's word, 1 December 2026): a takeoff seen from the
 * ground, straight up LIFT_HOVER metres and the nose coming up a little, then a climb away with the sky fading to
 * the stars (the user's word, 1 December 2026: the change from air to space was too quick), then the trip in space.
 * It plays for TAKEOFF_MS (or TAKEOFF_SHARE of a trip played faster, a fast-forward), only while she is still in the
 * trip's lift-off hour.
 */
const TAKEOFF_MS = 14000, TAKEOFF_SHARE = 0.5, TAKEOFF_PITCH = 0.22;
const TURN_MS = 3000;

export function driveOutside(scene: B.Scene, u: Universe, parts: OutsideParts, log: (text: string) => void = () => {}): Outside {
  const { space, highport, baseStations, outStation, streaks, skim, belt, mining, shipsOut, pirateOut, cargo, entry } = parts;
  let disposed = false;

  let sys: SystemNow | null = null;
  const systemFor = (g: GameState) => {
    const key = `${g.at}|${g.date}|${g.hour}`;
    if (sys?.key === key) return sys;
    const { system, bodies } = systemAtStart(g, u);
    sys = { key, system, bodies };
    clearKm.clear();
    return sys;
  };
  // How far out "clear of the shadows" is from each body, worked out once.
  const clearKm = new Map<string, number>();
  // The highport is in orbit round the main world: that is what is seen.
  const round = (b: Body) => centreOf(b);
  const offsetOf = (loc: Location, s: SystemNow) => {
    // In open space (after an inaccurate jump): as far off as the ship really is.
    // At a belt's field, or a site of one (prospect.ts): from the belt's own place round the ring, and on.
    if (loc.mode === "space" && loc.rel) {
      const b = loc.field ? round(bodyAt(loc, s.bodies)) : null, f = b && loc.field ? roundRing(b, loc.field.arc) : null;
      return (f && b ? Math.hypot(f.x + loc.rel.x - b.x, f.y + loc.rel.y - b.y) : Math.hypot(loc.rel.x, loc.rel.y)) * 149_597_870.7;
    }
    if (loc.mode === "space" && loc.x !== undefined && loc.y !== undefined) {
      const b = round(bodyAt(loc, s.bodies));
      return Math.hypot(loc.x - b.x, loc.y - b.y) * 149_597_870.7;
    }
    // Docked at a base's station (bases.ts): out on its own orbit, the world that far off.
    if (loc.mode === "docked" && (loc.body === "naval" || loc.body === "scout")) return bodyAt(loc, s.bodies).orbitKm ?? 0;
    if (loc.mode !== "clear") return 0;
    const b = round(bodyAt(loc, s.bodies));
    if (!clearKm.has(b.key)) clearKm.set(b.key, clearOf(s.system, s.bodies, b).km);
    return clearKm.get(b.key)!;
  };
  const viewOf = (g: GameState): ViewNow => {
    const s = systemFor(g);
    const t = g.ship.trip;
    if (t) {
      const f = tripAlong(t, progress(t));
      // Her landing begun, it is the world she lands on, even where a short hop has the landing hour start before half way.
      const landing = fallsDown(t) && fallOf(t) !== null;
      // Heading out to deep space there is nothing ahead: the world stays astern, shrinking.
      return (f < 0.5 && !landing) || t.to.mode === "clear"
        ? { body: round(bodyAt(t.from, s.bodies)), km: Math.abs(f) * t.km + offsetOf(t.from, s), s }
        : { body: round(bodyAt(t.to, s.bodies)), km: Math.abs(1 - f) * t.km + offsetOf(t.to, s), s };
    }
    return { body: round(bodyAt(g.ship.loc, s.bodies)), km: offsetOf(g.ship.loc, s), s };
  };

  // Looks are built once per body and kept while in the system (the bridge builds them ahead of need, so a body is
  // ready to see by the time the ship gets there).
  const looks = new Map<string, Promise<WorldLook>>();
  const lookBuilt = new Set<string>();
  /** The looks built so far, by key, to read at once (where a landing is headed: landingGround). */
  const lookReady = new Map<string, WorldLook>();
  const buildLook = (key: string, system: System, body: Body) => {
    if (looks.has(key)) return;
    const p = lookOf(scene, system, body);
    looks.set(key, p);
    void p.then((l) => { lookBuilt.add(key); if (looks.get(key) === p) lookReady.set(key, l); }, () => lookBuilt.add(key));
  };
  // Landed in the wilds (Wild Refuel, or a spot marked on the Planet map): the body's own look with the ground there
  // instead of the port's, kept as "<hex>|<body>|shore", "|ice" or "|spot:<x>,<y>" (wildPlace), built when the ship
  // sets down there. It shares the body's surface, which goes with the body's own look.
  const buildWildLook = (base: string, place: string, system: System, body: Body) => {
    const key = `${base}|${place}`;
    if (looks.has(key)) return key;
    buildLook(base, system, body);
    // ";base": a corsair base's landing field there (world.ts WorldLook.corsair).
    const [where, flag] = place.split(";"), corsair = flag === "base";
    const [x, y, people, km] = where!.startsWith("spot:") ? where!.slice(5).split(",").map(Number) : [NaN, NaN, NaN, NaN];
    const dir = Number.isFinite(x) ? netDirection(x!, y!) ?? undefined : undefined;
    const site = place.startsWith("spot:") ? "spot" as const : place as "shore" | "ice";
    const town = Number.isFinite(people) && Number.isFinite(km) ? { people: people!, km: km! } : undefined;
    const p = looks.get(base)!.then((look) => wildLookOf(system, body, look, site, dir, town, corsair));
    looks.set(key, p);
    void p.then((l) => { lookBuilt.add(key); if (looks.get(key) === p) lookReady.set(key, l); }, () => lookBuilt.add(key));
    return key;
  };
  const wildKey = (k: string) => /\|(shore|ice|spot:[^|]*)$/.test(k);
  /** Where in the wilds a place is, as buildWildLook keys it: "shore", "ice", "spot:<x>,<y>" (",<people>,<km>" by a town); or undefined at a port. */
  const wildPlace = (l: Location | undefined): string | undefined =>
    !l?.site ? undefined : l.site === "spot" ? (l.spot ? `spot:${l.spot.x.toFixed(5)},${l.spot.y.toFixed(5)}${l.spot.town ? `,${l.spot.town.people},${l.spot.town.km}` : ""}${l.spot.base ? ";base" : ""}` : undefined) : l.site;
  /** The ground a landing under way is headed for (its port's, or the wild place's), once its look is built; built
   * now if it is not, so it is ready before she closes on it. */
  const landingLook = (g: GameState, system: System, body: Body) => {
    const t = g.ship.trip;
    if (!t || t.to.mode !== "landed" || t.beltPort || !body.seed || !body.uwp) return undefined;
    const site = wildPlace(t.to), base = `${g.at}|${body.key}`;
    const key = site ? buildWildLook(base, site, system, body) : (buildLook(base, system, body), base);
    return lookReady.get(key);
  };
  const landingGround = (g: GameState, system: System, body: Body) => landingLook(g, system, body)?.port ?? undefined;
  let lookFor = "", shownBody = "";
  /** The surface of a look from the system just left that is still on the planet (atSystem), disposed once another is shown. */
  let retired: WorldLook["surface"] | null = null;
  const showBody = (g: GameState, body: Body, s: SystemNow) => {
    const key = `${g.at}|${body.key}`;
    if (key === lookFor) return;
    lookFor = key;
    buildLook(key, s.system, body);
    void looks.get(key)!.then((look) => {
      if (disposed || lookFor !== key) return;
      space.setWorld(look);
      shownBody = key;
      // The last system's world, kept on the planet until now (atSystem): gone, now another is up.
      if (retired && retired !== look.surface) retired.dispose();
      retired = null;
      log(`showing ${body.name} ${body.uwp ?? ""}`);
    }).catch((err) => console.warn("[outside] look", err));
  };

  let giantOver: string | null = null;
  /** The giant the world shown goes round, put in its sky (space.ts setGiant); none for a world with a sky of its own. */
  const showGiant = (b: Body) => {
    const p = b.kind === "moon" && b.parent?.kind === "giant" ? b.parent : null, key = p ? `${p.key}|${b.key}|${shownAt}` : null;
    if (key === giantOver) return;
    giantOver = key;
    const c = p?.orbit.content;
    space.setGiant(p && c?.kind === "giant" ? { name: p.name, large: c.large, across: 2 * Math.atan(p.diameterKm / 2 / (b.orbitKm ?? p.diameterKm * 5)) } : null);
  };
  let shownAt = "";
  let landedShown = false, landedKey = "";
  /** The look the landed view shows (its ground's place on the world, for the sun). */
  let landedLook: WorldLook | null = null;
  // Which way the ship faces. Setting out, it turns to face where it is going
  // (the world it leaves swings away behind); under way it keeps facing
  // forward, speeding up and slowing down; through the second half, as it slows,
  // it curves gently round to put the body where it sits in orbit (a short turn
  // at the very end looked like a manoeuvre of its own, worst on a fast-forward).
  // The sky and sun turn with it.
  let heading = 0, tripStartHeading = 0, tripKey = "", tripFalls = false;
  /**
   * Whether a landing closes on the place she lands at (LAND_ phases) or swells in place as before (FALL_ phases): the
   * first if the ground there is ready by the end of the turn to face the world, the same turn either way (fallPhases).
   * Decided then, once a landing, so the path never switches part way. Decided as the fall began, a wild site's ground
   * (a corsair base's field) had only just started building, and she came down the old way (the user's, 13 December 2026).
   */
  let landWay: { key: string; on: boolean; set: boolean } | null = null;
  /** The world from space hidden last frame (the ground's own view shown instead): set once a frame, not shown then hidden. */
  let worldHidden = false;
  let descentWas = "";
  const setDescent = (alt: number, ahead: number, pitch: number, haze: number, clear = 0) => {
    const k = `${alt.toFixed(1)}|${ahead.toFixed(1)}|${pitch.toFixed(4)}|${haze.toFixed(3)}|${clear.toFixed(3)}`;
    if (k !== descentWas) { descentWas = k; space.setDescent(alt, ahead, pitch, haze, clear); }
  };
  /** How high she rises straight up before climbing away: higher off a wild site with high ground ahead (landed.ts hoverOf). */
  let liftHover = LIFT_HOVER;
  const liftOff = (v0: number) => {
    if (v0 < LIFT_RISE) { setDescent(liftHover * ease(v0 / LIFT_RISE), 0, 0, 0); return; }
    const v = (v0 - LIFT_RISE) / (1 - LIFT_RISE);
    setDescent(liftHover + LIFT_CLIMB * v * v, -LIFT_FORWARD * v * v, -LIFT_PITCH * ease(Math.min(1, v * 2.5)), 0, ease(Math.max(0, (v - 0.25) / 0.75)));
  };
  /**
   * Straight up off the ground, `u` 0 to 1, the nose coming up a little, then climbing away, gathering speed, as the
   * sky fades to black and the stars, so space takes over from a sky already gone.
   */
  const takeoffAt = (u: number) => {
    const part = (a: number, b: number) => Math.min(1, Math.max(0, (u - a) / (b - a)));
    const up = ease(part(0, 0.25)), nose = ease(part(0.18, 0.4)), v = part(0.35, 1);
    setDescent(liftHover * up + 200 * nose * nose + LIFT_CLIMB * v * v, -500 * nose * nose - LIFT_FORWARD * v * v,
      -TAKEOFF_PITCH * nose, 0, ease(part(0.45, 0.95)));
  };
  /** The takeoff of a trip from the ground beyond orbit: how far through it (0 to 1), or null once it is over (or none). */
  let takeoff: { key: string; start: number; ms: number; real: number } | null = null;
  const takeoffOf = (t: GameState["ship"]["trip"]): number | null => {
    if (!t || t.from.mode !== "landed" || t.km < LOCAL_KM) { takeoff = null; return null; }
    const key = `${JSON.stringify(t.from)}>${JSON.stringify(t.to)}`;
    if (takeoff?.key !== key) {
      // Set off now, not part-way through (a reload, the other window): only in the trip's lift-off hour.
      const p = progress(t), early = p * t.hours < LANDING_HOURS;
      takeoff = { key, start: outsideMs(), ms: early ? Math.min(TAKEOFF_MS, TAKEOFF_SHARE * t.realMs * (1 - p)) : 0, real: t.realMs };
    } else if (takeoff.real !== t.realMs && takeoff.ms > 0) {
      // Fast-forwarded, or back to real time, part-way up: on from where she is, in her share of the time there is now.
      const u = (outsideMs() - takeoff.start) / takeoff.ms, ms = Math.max(1, Math.min(TAKEOFF_MS, TAKEOFF_SHARE * t.realMs));
      takeoff = { key, start: outsideMs() - u * ms, ms, real: t.realMs };
    }
    const u = takeoff.ms > 0 ? (outsideMs() - takeoff.start) / takeoff.ms : 1;
    return u < 1 ? Math.max(0, u) : null;
  };
  // How far through the turn out and the turn in (0 to 1). They only go forward: fast-forward
  // squeezes the trip's real time, and worked out afresh from that the turn would start again.
  let turnInT = 0, turnOutT = 0, lastTurnMs = performance.now();

  // A system's own sky, drawn once and kept while there (or drawn ahead, in the jump to it: skyAhead).
  let skyOf = "";
  const paintSky = (hex: string) => {
    const here = hex === skyOf ? undefined : u.byHex.get(hex);
    if (!here) return;
    skyOf = hex;
    space.setSky(skySeed(u, here), nearStars(u, here));
  };
  const atSystem = (g: GameState) => {
    if (g.at === shownAt) return;
    shownAt = g.at;
    paintSky(g.at);
    // The last system's looks go, all but any built ahead for this one (during the jump). The one still on the planet
    // stays until showBody puts this system's up (disposed now, the planet drew a dead texture until then).
    for (const [k, l] of looks) {
      if (k.startsWith(`${g.at}|`)) continue;
      if (!wildKey(k)) void l.then((x) => { if (k === shownBody) { retired?.dispose(); retired = x.surface; } else x.surface.dispose(); }).catch(() => {});
      looks.delete(k);
      lookBuilt.delete(k);
      lookReady.delete(k);
    }
  };

  /** Jump Space is what is seen now (a preview of it too): the traffic is put away, and stays so. */
  let jumping = false;
  /** A trip's two ends as text, worked out once for each trip: asked for several times a frame. */
  const ends = new WeakMap<Trip, string>();
  const endsOf = (tr: Trip): string => {
    let k = ends.get(tr);
    if (k === undefined) ends.set(tr, (k = `${JSON.stringify(tr.from)}>${JSON.stringify(tr.to)}`));
    return k;
  };
  const inJump = () => {
    if (!jumping) shipsOut.set([]);
    jumping = true;
    space.setInJump(true);
    space.setNear(0);
    space.setPort(false);
    space.setLanded(null);
    landedShown = false;
    highport.setVisible(false);
    baseStations.naval.setVisible(false);
    baseStations.scout.setVisible(false);
    outStation.setVisible(false);
    streaks.setSpeed(0);
    entry.set(0);
    belt.set(0, false);
    mining.set(false, null);
    cargo.set(null);
  };

  const frame = (g: GameState) => {
    holdOutside(g.ship.pausedAt !== undefined);
    jumping = false;
    space.setInJump(false);
    const v = viewOf(g);
    showBody(g, v.body, v.s);
    // Landing or lifting off (a short trip with the ground at one end): how far down, 0 in orbit to 1 on the ground.
    // Down: turning to face the world, closing on it, then coming down out of the haze onto the pad; up, the same
    // backwards. Docking, undocking and trips elsewhere are as they were.
    // Developing: __landAt = 0..1 holds a landing under way at that point of its fall (undefined lets it run).
    const held = import.meta.env.DEV ? (window as unknown as { __landAt?: number }).__landAt : undefined;
    const fall = held !== undefined && g.ship.trip && fallOf(g.ship.trip) !== null ? held : fallOf(g.ship.trip);
    // Off the ground for somewhere beyond orbit: the takeoff first, on the ground's view (takeoffOf).
    const rising = fall === null ? takeoffOf(g.ship.trip) : null;
    let onPlace = false;
    {
      const tr = g.ship.trip;
      // A trip to the ground: its ground built from the start, ready by the time she comes down to it. A longer one's
      // was built only as its landing hour began, and a wild site's was seldom ready by the end of the turn to face
      // the world, so she came straight down the old way (the user's, 13 December 2026).
      if (tr && tr.to.mode === "landed") {
        const dest = tr.km < LOCAL_KM ? v.body : v.s.bodies.find((b) => b.key === tr.to.body);
        if (dest) landingLook(g, v.s.system, dest);
      }
      if (tr && fall !== null && fallsDown(tr)) {
        const k = endsOf(tr);
        if (landWay?.key !== k) landWay = { key: k, on: false, set: false };
        if (!landWay.set) {
          const ready = !!landingGround(g, v.s.system, v.body);
          if (ready || fall >= LAND_FACE) landWay = { key: k, on: ready, set: true };
        }
        onPlace = landWay.on;
      } else landWay = null;
    }
    {
      const tr = g.ship.trip;
      let bodyAngle = 0;
      if (tr && fall !== null) {
        // Its own key: a long trip's landing hour starts from the heading the trip has brought her to, and a hop's way
        // down from where its way up left her.
        const down = fallsDown(tr), key = `fall|${down}|${endsOf(tr)}`;
        // Down: from the heading she has, turning to face the world. Up: climbing away from it, the world astern and
        // falling away, then swinging round to where it sits in orbit.
        const swing = down ? -BODY_BEARING : Math.PI - BODY_BEARING;
        if (key !== tripKey) { tripKey = key; tripFalls = true; tripStartHeading = down ? heading : heading - swing; }
        const facing = ease(Math.min(1, fall / fallPhases(tr, onPlace).face));
        heading = tripStartHeading + swing * facing;
        bodyAngle = swing * facing;
      } else if (tr) {
        tripFalls = false;
        // The same trip while its ends are the same: a hold or an encounter that adds hours is not a new one.
        const key = endsOf(tr);
        const pp = progress(tr), elapsed = pp * tr.realMs, along = tripAlong(tr, pp);
        const nowMs = performance.now(), dt = Math.min(250, nowMs - lastTurnMs);
        if (key !== tripKey) {
          tripKey = key; tripStartHeading = heading;
          turnInT = rising !== null ? 0 : Math.min(1, elapsed / TURN_MS); turnOutT = 0;
        } else if (rising === null) turnInT = Math.min(1, turnInT + dt / TURN_MS);
        turnOutT = Math.max(turnOutT, Math.max(0, Math.min(1, (along - 0.5) / 0.5)));
        const turnIn = ease(turnInT), turnOut = ease(turnOutT);
        heading = tripStartHeading + (Math.PI - BODY_BEARING) * turnIn + BODY_BEARING * turnOut;
        bodyAngle = along < 0.5 || tr.to.mode === "clear" ? heading - tripStartHeading : heading - (tripStartHeading + Math.PI);
      } else if (tripKey) {
        // Arrived: facing where she went (a landing or lift-off has already turned as far as it turns).
        if (!tripFalls) heading = tripStartHeading + Math.PI;
        tripKey = "";
      }
      lastTurnMs = performance.now();
      space.setHeading(heading);
      space.setBodyAngle(bodyAngle);
      highport.setAngle(bodyAngle);
      baseStations.naval.setAngle(bodyAngle);
      baseStations.scout.setAngle(bodyAngle);
      outStation.setAngle(bodyAngle);
      shipsOut.setAngle(bodyAngle);
      pirateOut.setAngle(bodyAngle);
    }
    const d0 = Math.max(v.body.diameterKm * 1.5, 15000);
    const nearNow = shownBody === `${g.at}|${v.body.key}` ? d0 / (d0 + v.km) : 0;
    space.setNear(worldHidden ? 0 : nearNow);
    // Closing on the world to land, after the turn to face it; the ground takes over at FALL_GROUND.
    const { face, ground, low } = fallPhases(g.ship.trip, onPlace);
    const approach = fall === null || ground <= face ? 0 : Math.max(0, Math.min(1, (fall - face) / (ground - face)));
    // How far the world's clock has caught up with the ground's (setTime below): none until she closes on the place.
    let catchUp = 0;
    // Coming down: the world turned and closed on to bring the place she is landing at onto the nose, ending as the
    // ground's own view will begin (space.ts setLanding).
    {
      const t = g.ship.trip, pg = t && fall !== null && fallsDown(t) ? landingGround(g, v.s.system, v.body) : undefined;
      let to: LandingTo | null = null;
      if (pg && low > ground) {
        // Higher where a small world's peak stands there, as the ground's own view will have her (landed.ts heldClear).
        const top = Math.max(DESCENT_ALT, handoverKm(pg.radiusKm) * 1000), ahead = top / Math.tan(GLIDE) - 150;
        to = { lat: pg.lat, lon: pg.lon, faceBearing: pg.faceBearing, radiusM: pg.radiusKm * 1000, ahead, ...heldClear(pg, top, ahead, GLIDE) };
        catchUp = easeBetween(0, 1, approach);
      }
      space.setLanding(to);
      space.setLandingGround(to ? pg! : null);
      // The ground built ahead, as soon as its look is ready, and its shaders made, so it takes over without a pause.
      const lk = t && fall !== null && fallsDown(t) && fall < ground ? landingLook(g, v.s.system, v.body) : undefined;
      if (lk) space.prepareLanded(lk);
    }
    space.setApproach(approach);
    // At a belt: the rocks all round, and the port's rock if it has a starport (belt.ts). Only while the ship
    // is there, in orbit, docked or landed: not under way (the field is fixed round the ship, so it neither
    // turned nor moved as the ship manoeuvred), and not out at the jump limit or anywhere else in open space.
    // At a site along the belt (shared/prospect.ts), out in the field too, with the site's rock ahead, and mining
    // there, the drill and the drones at work (mining.ts).
    const atSite = !g.ship.trip && g.ship.loc.mode === "space" && (!!g.ship.loc.rock || !!g.ship.loc.field);
    const inBelt = (!g.ship.trip && (g.ship.loc.mode === "orbit" || isBerthed(g.ship.loc))) || atSite;
    belt.set(v.body.kind === "belt" && inBelt ? 1 : 0, !atSite && !!portOf(v.body), g.ship.loc.mode === "landed");
    // The site's rock only at a site: a field is open belt.
    mining.set(atSite && !!g.ship.loc.rock && v.body.kind === "belt", atSite ? miningNow(g) : null);
    const t = g.ship.trip;
    const p = t ? progress(t) : 0;
    // The starfield follows the real speed, on a log scale: moving at once,
    // still building at hundreds of km/s. Not in a fight: it holds the clock, the trip stands still, and the stars
    // are as they are (their ships are outside, pirate.ts).
    const kms = t ? speedKms(t, p) : 0;
    // Space's dust, not the air's (the user's, 13 December 2026): gone as she comes into the air closing on a world
    // that has any, and on the ground's own view either way.
    const airOf = (parseUwp(v.body.uwp ?? "")?.atmosphere ?? 0) > 1 ? 1 - easeBetween(0.35, 0.75, approach) : 1;
    const inSpace = fall === null ? 1 : fall >= ground ? 0 : airOf;
    streaks.setSpeed(kms <= 0 || rising !== null || g.ship.combat ? 0 : Math.min(1, Math.log10(1 + kms * 10) / Math.log10(1 + 2000 * 10)), inSpace, g.ship.pausedAt !== undefined);
    // Into the air (the user's design, 13 December 2026): the buffeting, building over the last of the closing on the
    // world, at its worst at the handover, and gone by about 55 km up; as hard as the world's air is thick.
    {
      let shake = 0;
      if (t && fall !== null && fallsDown(t) && !t.beltPort && !g.ship.combat && v.body.kind !== "giant") {
        shake = fall < ground ? easeBetween(0.55, 0.95, approach) : fall < low ? 1 - easeBetween(0.04, 0.15, (fall - ground) / (low - ground)) : 0;
      }
      entry.set(shake, airShake(parseUwp(v.body.uwp ?? "")?.atmosphere ?? 0));
    }
    const f = t ? tripAlong(t, p) : 0;
    const docked = t ? (t.from.mode === "docked" && f < 0.002) || (t.to.mode === "docked" && Math.abs(1 - f) < 0.002) : g.ship.loc.mode === "docked";
    // The stations round the main world: the one docked at close by, off the port bow; the others, while the ship
    // is round the main world (in orbit, docked, or a short hop between them), further off on their own bearings,
    // so orbit and docking look different (bases.ts). Each world's its own (highport.ts, basestation.ts).
    {
      const loc = g.ship.loc;
      const dockedKey = (l: Location) => (l.body === "naval" || l.body === "scout" ? l.body : "highport");
      const dockedAt = !docked ? null : t ? dockedKey(t.to.mode === "docked" && Math.abs(1 - f) < 0.002 ? t.to : t.from) : dockedKey(loc);
      const roundMain = !!v.body.main && (!t || t.km < LOCAL_KM) && fall === null
        && (t ? [t.from, t.to].every((l) => l.mode === "docked" || l.mode === "orbit") : loc.mode === "docked" || loc.mode === "orbit");
      const hw = u.byHex.get(g.at), prof = hw ? parseUwp(hw.uwp) : null;
      const show = (key: string, st: Highport, spec: () => Parameters<Highport["setStation"]>[0]) => {
        const present = v.s.bodies.some((b) => b.key === key);
        const near = present && dockedAt === key, far = present && !near && roundMain;
        if ((near || far) && hw) st.setStation(spec());
        st.setFar(near ? null : FAR_OF[key]!.dir, FAR_OF[key]!.metres);
        st.setVisible(near || far);
      };
      const tl = prof?.tech ?? 8;
      show("highport", highport, () => ({ seed: portSeedOf(hw!.seed), cls: starportOf(hw!.uwp, hw!.seed).cls, pop: prof?.population ?? 0, tl }));
      show("naval", baseStations.naval, () => ({ seed: portSeedOf(hw!.seed) ^ 0x2a2a, cls: "A", pop: 0, tl }));
      show("scout", baseStations.scout, () => ({ seed: portSeedOf(hw!.seed) ^ 0x5c5c, cls: "B", pop: 0, tl }));
      // A job's station, or one the charts mark, round whatever body it is: alongside in orbit there, falling behind as she leaves and growing as she comes.
      const ends: [Location, number][] = t ? [[t.from, f * t.km], [t.to, (1 - f) * t.km]] : [[loc, 0]];
      const by = ends.find(([l, km]) => l.mode === "orbit" && l.body === v.body.key && km < OUT_KM), hex = by && u.byHex.get(g.at);
      const out = by && (stationRound(g, v.body.key) ?? (hex && chartedPlaces(hex, v.s.bodies).find((c) => c.from === "orbit" && c.body.key === v.body.key)));
      if (out) { outStation.setStation({ seed: out.seed, labs: out.place === "labring" }); outStation.setFar(OUT_AT.dir, OUT_AT.metres + by[1] * 1000); }
      outStation.setVisible(!!out);
      // Cargo moving (loading freight or mail, buying or selling goods), landed at a starport (not in the wilds):
      // grav pallets between the loading point and the ship (cargo.ts). Only at a ground starport.
      const moving = cargoMoving(g);
      cargo.set(moving && !t && loc.mode === "landed" && !loc.site ? moving : null);
    }
    // The downport, seen from the highport or from orbit round the main world.
    const atMain = v.body.main && !t && (g.ship.loc.mode === "docked" || g.ship.loc.mode === "orbit");
    const fallDown = !!t && fall !== null && fallsDown(t);
    const fallSite = t && fall !== null ? wildPlace(fallDown ? t.to : t.from) : undefined;
    // Its lights only while docked or in orbit, never manoeuvring: coming in to land they swelled over the world drawn
    // round the place (the user's, 13 December 2026).
    space.setPort(atMain && /^[A-E]/.test(v.body.uwp ?? ""));
    // Landed: the ground and sky instead of the world from space; and coming down onto it, the last of a landing.
    // In the wilds (loc.site) the ground there, built when first wanted; else the port's.
    // Down to the wilds (Wild Refuel): its ground built as she sets off, so it is there when she comes down to it.
    if (fallSite && v.body.seed && v.body.uwp && fall! < ground) buildWildLook(`${g.at}|${v.body.key}`, fallSite, v.s.system, v.body);
    const descending = fall !== null && fall >= ground;
    const isLanded = (!t && g.ship.loc.mode === "landed") || descending || rising !== null;
    const site = descending ? fallSite : rising !== null ? wildPlace(t!.from) : isLanded ? wildPlace(g.ship.loc) : undefined;
    // In the wilds, high ground by the site: she hovers down onto it and lifts higher off it (landed.ts hoverOf).
    const hover = site && (descending || rising !== null) ? space.hover(glideAlt, LIFT_CLIMB / LIFT_FORWARD) : null;
    liftHover = Math.max(LIFT_HOVER, hover?.up ?? 0);
    if (rising !== null) takeoffAt(rising);
    else if (descending && !fallDown) liftOff(1 - (fall - ground) / (1 - ground));
    else if (descending && fall < low) {
      // From the handover height down to the glide path's start, steadily on a log scale, along the glide path's own
      // slope with the place she is landing at on the nose; the sky coming in round her below about 40 km.
      // Never below the glide path's start (a tiny world's handover height), or she would climb to it.
      const top = Math.max(DESCENT_ALT, handoverKm(landingGround(g, v.s.system, v.body)?.radiusKm ?? v.body.diameterKm / 2) * 1000), dh = (fall - ground) / (low - ground);
      const alt = top * Math.pow(DESCENT_ALT / top, dh);
      setDescent(alt, alt / Math.tan(GLIDE) - 150, GLIDE, 0, easeBetween(12_000, 40_000, alt));
    } else if (descending) {
      // Down a glide path to the pad, the nose on it, flaring out at the end.
      const d = (fall - low) / (1 - low);
      let alt = DESCENT_ALT * Math.pow(1 - d, 1.6), ahead = DESCENT_AHEAD * Math.pow(1 - d, 1.3);
      if (hover && hover.from > 0) {
        // The glide path in the first part, never below the hover height once near (coming level at it); then
        // straight down, starting and ending gently.
        const g = Math.min(1, d / (1 - HOVER_SHARE));
        ahead = DESCENT_AHEAD * Math.pow(1 - g, 1.3);
        alt = Math.max(DESCENT_ALT * Math.pow(1 - g, 1.6), hover.height - Math.max(0, ahead - hover.from) * HOVER_SLOPE);
        if (d > 1 - HOVER_SHARE) { ahead = 0; alt = hover.height * (1 - ease((d - (1 - HOVER_SHARE)) / HOVER_SHARE)); }
      }
      // Out of the haze as she comes, where the ground's own view took over here; coming from high up it is clear.
      setDescent(alt, ahead, Math.atan2(alt, ahead + 150), low > ground ? 0 : Math.pow(1 - d, 2));
    } else setDescent(0, 0, 0, 0);
    // Keyed by the body shown: a body still being drawn shows no ground until its look is ready, and then does.
    const landedNow = site ? `${shownBody}|${site}` : shownBody;
    if (isLanded !== landedShown || (isLanded && landedKey !== landedNow)) {
      landedShown = isLanded;
      landedKey = landedNow;
      const key = `${g.at}|${v.body.key}`;
      if (isLanded && site && v.body.seed && v.body.uwp) {
        const wk = buildWildLook(key, site, v.s.system, v.body), ready = lookReady.get(wk);
        // Ready (built ahead for the landing): shown this frame, so the handover has no frame with neither.
        space.setLanded(ready ?? null); landedLook = ready ?? null;
        if (!ready) void looks.get(wk)!.then((lk) => { if (!disposed && landedShown && landedKey === landedNow) { space.setLanded(lk); landedLook = lk; } })
          .catch((err) => console.warn("[outside] wild ground", err));
      } else if (isLanded && lookReady.has(key)) { const lk = lookReady.get(key)!; space.setLanded(lk); landedLook = lk; }
      else if (isLanded && looks.has(key)) void looks.get(key)!.then((lk) => { if (!disposed && landedShown && landedKey === landedNow) { space.setLanded(lk); landedLook = lk; } });
      else { space.setLanded(null); landedLook = null; }
    }
    // Coming down, the world stays until the ground is there to take over (a look still building).
    const hide = isLanded && (!!landedLook || !descending);
    if (hide !== worldHidden) { worldHidden = hide; space.setNear(hide ? 0 : nearNow); }
    const hoursNow = (dayOf(now(g).date) * 24) + now(g).hour;
    // Landing or lifting off, the world is held where it was as she set off, so the port stays dead ahead (an hour
    // passes, and fast-forwarded in twenty seconds it would slide away across the face).
    // Up, it is held where it will be in orbit, so nothing jumps on arriving.
    // Closing on the place she lands at, the world's clock catches up with the time now, so its sun stands where the
    // ground's will (space.ts setLanding: the place is brought onto the nose whichever way the world has turned).
    space.setTime(t && fall !== null ? (fallDown ? hoursNow - (1 - catchUp) * fall * fallHours(t) : hoursNow + fall * fallHours(t)) : hoursNow);
    // A gas giant's moon: the giant in its sky, as wide as it looks from there.
    showGiant(v.body);
    // Landed: the sun where the world's own day puts it over the ground.
    if (isLanded && landedLook) space.setLandedSun(sunOver(landedLook, hoursNow));
    // Skimming a gas giant: the dive, the clouds and the climb out (skim.ts). Last, after the world is placed for the
    // frame: before setTime, which puts the world back where it sits in orbit each frame, the giant never swung under
    // the bow but swelled where it was until the eye was inside it, and the dive stood still in a pale murk with a
    // black disc rimmed in orange (the user's, 16 December 2026: "stalled then had wierd star like artifact").
    skim.frame(g, nearNow);
    return { v, fall };
  };

  // The traffic near enough to see (contacts change each six-hour watch).
  let trafficKey = "", contacts: Contact[] = [];
  const traffic = (g: GameState, sensorKm = VERY_LONG_KM) => {
    if (g.ship.jump || (!g.ship.trip && g.ship.loc.mode === "landed")) { shipsOut.set([]); return 0; }
    const tr0 = performance.now();
    const s = systemFor(g), w = u.byHex.get(g.at);
    if (!w) return 0;
    const tr1 = performance.now();
    // The clock as it is now (fast-forwards included): the watch's ships, each where it has got to.
    const gNow = now(g), hr = clockHours(gNow);
    // A new target (chase.ts), a find or one gone shows at once, not at the next watch.
    const key = contactsKey(gNow, hr);
    if (key !== trafficKey) {
      trafficKey = key; contacts = contactsIn(u, w, s.bodies, gNow);
      if (import.meta.env.DEV && performance.now() - tr0 > 50) console.log(`[perf] traffic for ${key}: the system ${(tr1 - tr0).toFixed(0)} ms, its ${contacts.length} ships ${(performance.now() - tr1).toFixed(0)}`);
    }
    const at = shipAt(g, s.system, s.bodies);
    const km = contacts.map((c) => ({ c, km: kmBetween(at, contactAt(g, c, s.system, s.bodies, hr)) }));
    // Beside the ship we're chasing (alongside, closing in, hailed, close): she is kept off the bow, where she can be
    // seen (ships.ts `ahead`), nearer than she is, as a fight's ships are (the user's, 6 December 2026). So is a
    // mission's ship we've stopped beside out in space, the chase over (a lost ship we're taking the crew off).
    const stage = g.ship.chase?.stage, tgId = g.ship.target?.id;
    const chased = tgId && (stage === "alongside" || stage === "closing" || stage === "hailed" || stage === "close")
      ? km.find((x) => x.c.id === tgId) : undefined;
    const stopped = !g.ship.chase && !g.ship.trip && g.ship.loc.mode === "space"
      ? km.filter((x) => x.c.job && x.km <= 10).sort((a, b) => a.km - b.km)[0] : undefined;
    const beside = chased ?? stopped;
    const seen = (x: (typeof km)[number]) => ({ thrusting: x.c.thrust > 0, kind: x.c.kind, tons: x.c.tons, id: x.c.id, design: x.c.design });
    const others = km.filter((x) => x.km <= 1_250 && x !== beside).map(seen);
    // In a fight only their ships are outside (pirate.ts): the traffic, one of them perhaps, would be shown twice.
    shipsOut.set(jumping || (g.ship.combat && !g.ship.combat.outcome) ? [] : beside ? [{ ...seen(beside), ahead: seenMetres(beside.km) }, ...others] : others);
    return km.filter((x) => x.km <= sensorKm).length;
  };

  return {
    parts, systemFor, looks, lookBuilt, buildLook, atSystem, inJump, frame, traffic, skyAhead: paintSky,
    shownBody: () => shownBody,
    dispose() { disposed = true; },
  };
}

/** Mining going on now: what is at work on the day it has got to (shared/prospect.ts MineDay.work); else null. */
function miningNow(g: GameState): { drones: number; drills: number } | null {
  const b = g.ship.busy;
  if (!b) return null;
  const h = busyHours(b);
  for (const t of b.tasks) {
    const p = t.prospect;
    if (p?.kind !== "mine" || h < t.startH || h >= t.startH + t.hours) continue;
    const day = p.days[Math.min(p.days.length - 1, Math.floor((h - t.startH) / 24))];
    return day?.work ?? { drones: 5, drills: 0 };
  }
  return null;
}

/**
 * Whether cargo is being moved now, and which way: in while loading freight or mail or buying goods, out while
 * selling; null when none is.
 */
function cargoMoving(g: GameState): { in: boolean; out: boolean } | null {
  const b = g.ship.busy;
  if (!b) return null;
  let inbound = false, outbound = false;
  for (const t of tasksLeft(b)) {
    if (t.left <= 0) continue;
    if (t.kind === "load" || t.kind === "buy") inbound = true;
    else if (t.kind === "sell") outbound = true;
  }
  return inbound || outbound ? { in: inbound, out: outbound } : null;
}

/**
 * How far off a ship kept ahead is drawn (metres) for how far off she really is (km): much nearer, so she can be made
 * out, and further for each range band out, as a fight's ships are (pirate.ts SEEN, house rule on looks), smoothly
 * between, so closing in from a few thousand km to one she grows steadily.
 */
function seenMetres(km: number): number {
  const at: readonly (readonly [number, number])[] = [[1, 250], [10, 700], [1_250, 1_400], [10_000, 2_400], [25_000, 3_800], [50_000, 5_500]];
  if (km <= at[0]![0]) return at[0]![1];
  for (let i = 1; i < at.length; i++) {
    const [k0, m0] = at[i - 1]!, [k1, m1] = at[i]!;
    if (km <= k1) return m0 + (m1 - m0) * Math.log(km / k0) / Math.log(k1 / k0);
  }
  return at[at.length - 1]![1];
}

/**
 * Where the sun is over landed ground: its share east, north and up there from the world's own sky (daylight.ts), the
 * same sky that turns the world seen from space, so the two agree. In the scene's frame: y up, z the way the ship
 * faces (the ground's faceBearing, clockwise from north).
 */
function sunOver(look: WorldLook, hours: number): B.Vector3 {
  const ground = look.port;
  const { east, north, up } = sunAt(look.sky, hours, ground?.lat ?? 0, ground?.lon ?? 0);
  const bearing = Math.atan2(east, north) - (ground?.faceBearing ?? 0), flat = Math.hypot(east, north);
  return new B.Vector3(flat * Math.sin(bearing), up, flat * Math.cos(bearing));
}
