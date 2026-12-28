/**
 * Everything in a system the ship can go to, at this moment: PlanetHex's
 * orbits (worlds, gas giants, belts), the gas giants' moons, and the main
 * world's highport where it has one.
 *
 * PlanetHex gives each giant's moons and their profiles but not where they
 * orbit, so the game spaces them out from the giant at a few giant-diameters
 * each and turns them with the clock, closer ones faster. The highport sits
 * in synchronous orbit, about 6.6 world radii out, turning with the world.
 * A naval base and a scout base (bases.ts) are stations of their own further
 * out, the scout base at 11 radii and the naval base at 18, in restricted
 * space well clear of the port (house rule, Companion p139).
 */
import { type SystemNames, type Orbit, type Moon, positionAu, ordinalOf, worldName, beltName, worldIn, worldSettings, moonKey } from "@planethex/gen/system";
import { AU_KM, jumpShadowKm } from "@planethex/gen/jump";
import { planetDetail } from "@planethex/gen/detail";
import { unitOf } from "./seeded";
import { CLOSE_DIAMETERS, moonDiameters, type MoonSystem } from "./moonworld";

export type BodyKind = "world" | "giant" | "belt" | "moon" | "highport" | "naval" | "scout";

export interface Body {
  /** Stable within the system: "o3" for an orbit, "o7m2" for a moon, "highport", "naval" or "scout" for a station. */
  key: string;
  kind: BodyKind;
  /** The orbit round the star: the body's own, or its planet's for a moon or the highport. */
  orbit: Orbit;
  name: string;
  /** Position at this moment, AU, star at the origin. */
  x: number;
  y: number;
  /** Its own jump shadow's reach (100 diameters), km, or 0 for a belt or a station. */
  shadowKm: number;
  /** Its diameter, km, or 0 for a belt or a station. */
  diameterKm: number;
  /** The main world (or the main belt). */
  main: boolean;
  /** A reserve (the map's remark Re): nobody may land away from its port (refuel.ts lawBarsWild). Set by bases.ts bodiesFor. */
  reserve?: true;
  /** For worlds and moons: PlanetHex's seed and profile. */
  seed?: string;
  uwp?: string;
  /** For a moon or a station: what it orbits, and how far out, km. */
  parent?: Body;
  orbitKm?: number;
  moon?: Moon;
}


/** How far round a main-world belt from its port its first field lies, AU: 0.15 to 0.35, by the world's seed. */
export const FIELD_AU = { min: 0.15, max: 0.35 };

/**
 * Where a belt's first field lies (prospect.ts), radians round its ring from the belt's own place: at a main-world
 * belt FIELD_AU from the port, one way or the other, by the world's seed; at any other belt, its own place.
 */
export function startFieldArc(belt: Body): number {
  if (!belt.main) return 0;
  const seed = belt.seed ?? belt.key, r = Math.hypot(belt.x, belt.y) || 1;
  const arc = FIELD_AU.min + unitOf(`${seed}:field`) * (FIELD_AU.max - FIELD_AU.min);
  return (unitOf(`${seed}:field-side`) < 0.5 ? -1 : 1) * arc / r;
}

/** A station round the main world: the highport, a naval base or a scout base. */
export const isStation = (b: Body): boolean => b.kind === "highport" || b.kind === "naval" || b.kind === "scout";

/** The body a place is round: a station's world, else the body itself. */
export const centreOf = (b: Body): Body => (isStation(b) && b.parent ? b.parent : b);

/** A base station to put round the main world (bases.ts Base): its kind and what it is called. */
export interface StationOf { kind: "naval" | "scout"; title: string }

/** How far out each base station orbits, in the main world's radii, and failing a radius (a belt), km. */
const STATION_RADII = { naval: 18, scout: 11 } as const;
const STATION_KM = { naval: 60_000, scout: 35_000 } as const;

export function bodiesOf(system: MoonSystem, names: SystemNames, highport = false, bases: readonly StationOf[] = []): Body[] {
  const planets: Body[] = system.orbits
    .filter((o) => o.content.kind !== "empty")
    .map((o) => {
      const p = positionAu(system, o.index);
      const ord = ordinalOf(system, o.index);
      const c = o.content;
      const name = names.worlds.get(o.index)
        ?? (ord.kind === "belt" ? beltName(names.system, ord.n) : worldName(names.system, ord.n));
      const held = worldIn(c);
      const diameter = c.kind === "giant" ? c.diameterKm
        : c.kind === "world" && held ? planetDetail(held.seed, held.uwp, worldSettings(system, o.index)).diameterKm ?? 0 : 0;
      const kind: BodyKind = c.kind === "giant" ? "giant" : c.kind === "belt" ? "belt" : "world";
      return {
        key: `o${o.index}`, kind, orbit: o, name, x: p.x, y: p.y, diameterKm: diameter,
        shadowKm: diameter > 0 ? jumpShadowKm(diameter) : 0,
        main: held?.main ?? false,
        ...(held ? { seed: held.seed, uwp: held.uwp } : {}),
      };
    });

  // A giant's moon: Io is 421,700 km out from Jupiter, about three Jupiter-diameters, and goes round in 1.77 days.
  const roundGiant = (giant: Body, orbitKm: number, seed: string) => {
    const periodDays = 1.77 * Math.pow(orbitKm / (giant.diameterKm * 3), 1.5), a = unitOf(`${seed}:where`) * Math.PI * 2 + (system.atDay / periodDays) * Math.PI * 2;
    return { parent: giant, orbitKm, x: giant.x + (Math.cos(a) * orbitKm) / AU_KM, y: giant.y + (Math.sin(a) * orbitKm) / AU_KM };
  };
  const extras: Body[] = [], main = planets.find((b) => b.main), lord = system.mainRound && planets.find((b) => b.orbit.index === system.mainRound!.orbit);
  // The main world a moon itself (moonworld.ts), past the giant's others or inside them.
  if (main && lord?.orbit.content.kind === "giant") {
    const seed = system.mainWorld.seed;
    Object.assign(main, { kind: "moon" }, roundGiant(lord, lord.diameterKm * (system.mainRound!.close ? CLOSE_DIAMETERS : moonDiameters(lord.orbit.content.moons.length, unitOf(`${seed}:orbit`))), seed));
  }
  for (const giant of planets) {
    const c = giant.orbit.content;
    if (c.kind !== "giant") continue;
    c.moons.forEach((moon, k) => {
      const spread = unitOf(`${moon.seed}:orbit`);
      const orbitKm = giant.diameterKm * moonDiameters(k, spread);
      const d = planetDetail(moon.seed, moon.uwp, worldSettings(system, giant.orbit.index)).diameterKm ?? 0;
      const letter = String.fromCharCode(97 + k);
      extras.push({
        key: `${giant.key}m${moon.index}`, kind: "moon", orbit: giant.orbit, ...roundGiant(giant, orbitKm, moon.seed), moon,
        seed: moon.seed, uwp: moon.uwp, main: false,
        name: names.moons.get(moonKey(giant.orbit.index, moon.index)) ?? `${giant.name}${letter}`,
        diameterKm: d, shadowKm: d > 0 ? jumpShadowKm(d) : 0,
      });
    });
  }

  if (highport && main && main.kind !== "belt") {
    const m = system.mainWorld;
    const detail = planetDetail(m.seed, m.uwp, worldSettings(system));
    const orbitKm = (main.diameterKm / 2) * 6.6;
    const a = ((system.atDay * 24) / detail.rotationHours) * Math.PI * 2 + unitOf(`${m.seed}:highport`) * Math.PI * 2;
    extras.push({
      key: "highport", kind: "highport", orbit: main.orbit, parent: main, orbitKm, main: false, name: `${main.name} Highport`,
      x: main.x + (Math.cos(a) * orbitKm) / AU_KM, y: main.y + (Math.sin(a) * orbitKm) / AU_KM,
      diameterKm: 0, shadowKm: 0,
    });
  }
  // The bases' stations: further out than the highport, each on its own bearing, going round slower the further out.
  if (main) {
    const m = system.mainWorld;
    const rotation = main.kind !== "belt" ? planetDetail(m.seed, m.uwp, worldSettings(system)).rotationHours : 24;
    for (const b of bases) {
      const orbitKm = main.diameterKm > 0 ? (main.diameterKm / 2) * STATION_RADII[b.kind] : STATION_KM[b.kind];
      const periodHours = Math.max(1, Math.abs(rotation)) * Math.pow(STATION_RADII[b.kind] / 6.6, 1.5);
      const a = ((system.atDay * 24) / periodHours) * Math.PI * 2 + unitOf(`${m.seed}:${b.kind}`) * Math.PI * 2;
      extras.push({
        key: b.kind, kind: b.kind, orbit: main.orbit, parent: main, orbitKm, main: false, name: `${main.name} ${b.title}`,
        x: main.x + (Math.cos(a) * orbitKm) / AU_KM, y: main.y + (Math.sin(a) * orbitKm) / AU_KM,
        diameterKm: 0, shadowKm: 0,
      });
    }
  }
  return [...planets, ...extras];
}

/** A body by key; "main" means the main world. */
export function bodyByKey(bodies: readonly Body[], key: string): Body | undefined {
  return key === "main" ? bodies.find((b) => b.main) : bodies.find((b) => b.key === key);
}

/**
 * Whether a world or moon has somewhere to land: its profile's port letter is
 * a starport (A to E) or a spaceport (F to H). The main world's is its starport.
 */
export function portOf(b: Body): string | null {
  // A belt that is the main world (Caliburn, size 0) has its starport on one of its rocks.
  if ((b.kind !== "world" && b.kind !== "moon" && !(b.kind === "belt" && b.main)) || !b.uwp) return null;
  const p = b.uwp.charAt(0).toUpperCase();
  return "ABCDEFGH".includes(p) ? p : null;
}
