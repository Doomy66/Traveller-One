/**
 * Where a world's sun is, in the world's own frame: shared by the world seen from space (space.ts) and the sky over
 * landed ground (outside.ts), so the two always agree.
 *
 * The frame is PlanetHex's: y through the north pole, longitude atan2(z, x), and "east" at a place `c` the direction
 * of y x c (portground.ts), which is the way longitude falls. A turning world turns about its pole once a day, so the
 * point under its sun runs west (longitude rising) and swings north and south with the seasons. A tidally locked world
 * keeps one face to its star, and PlanetHex draws it with that face's middle at the map's north pole: the star stands
 * overhead there for ever (gen/biome.ts, the "substellar" gradient), and the ice is round the south pole.
 */
import { planetDetail } from "@planethex/gen/detail";
import { isRetrograde, isTidallyLocked, seasonalTiltDeg } from "@planethex/gen/climate";
import { periodDaysOf, worldSettings, type StarSystem } from "@planethex/gen/system";
import type { Body } from "../shared/bodies";

export type V3 = [number, number, number];

/** What sets a world's sun: from PlanetHex (planetDetail), fixed for the world. */
export interface WorldSky {
  /** Day and year step for step: one face to the star. */
  locked: boolean;
  /** How far the sun swings north and south of the equator over the year, radians. */
  season: number;
  /** Turns against its orbit (tilted past 90 degrees): the sun rises in the west. */
  retrograde: boolean;
  /** The day, hours. */
  dayHours: number;
  /** The year, hours. */
  yearHours: number;
}

/** A world's sky from its PlanetHex profile. A moon goes round its star with its planet, so its year is the planet's. */
export function skyOf(system: StarSystem, body: Body, rotationHours: number): WorldSky {
  const settings = worldSettings(system, body.orbit.index);
  const yearHours = Math.max(24, periodDaysOf(system, body.orbit.au) * 24);
  // A gas giant has no PlanetHex profile: a 20 degree tilt (house rule, as it always had).
  if (body.kind === "giant" || !body.seed || !body.uwp) return { locked: false, season: (20 * Math.PI) / 180, retrograde: false, dayHours: rotationHours, yearHours };
  const d = planetDetail(body.seed, body.uwp, settings);
  return {
    locked: isTidallyLocked(d.rotationHours, d.orbitAu, d.climate.luminosity),
    season: (seasonalTiltDeg(d.axialTiltDeg) * Math.PI) / 180,
    retrograde: isRetrograde(d.axialTiltDeg),
    dayHours: Math.max(1, Math.abs(d.rotationHours)),
    yearHours,
  };
}

/**
 * The point under the sun at a time (the game's hours), a unit vector in the world's frame. The seasons start at the
 * equinox at hour 0 of the calendar, and the noon line at longitude 0 (house rule: PlanetHex has no clock).
 */
export function subsolar(sky: WorldSky, hours: number): V3 {
  if (sky.locked) return [0, 1, 0];
  const dec = sky.season * Math.sin((2 * Math.PI * hours) / sky.yearHours);
  const lon = (sky.retrograde ? -1 : 1) * ((2 * Math.PI * hours) / sky.dayHours);
  return [Math.cos(dec) * Math.cos(lon), Math.sin(dec), Math.cos(dec) * Math.sin(lon)];
}

/**
 * The world's spin axis, in its own frame: the pole, or on a locked world (whose turn is its year) one at right
 * angles to the line to its star; which one is a house rule, as PlanetHex does not say.
 */
export function spinAxis(sky: WorldSky): V3 {
  return sky.locked ? [1, 0, 0] : [0, 1, 0];
}

/** The sun as seen from a place (latitude and longitude, radians): its share east, north and up. */
export function sunAt(sky: WorldSky, hours: number, lat: number, lon: number): { east: number; north: number; up: number } {
  const s = subsolar(sky, hours);
  const c: V3 = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
  // east = y x c, north = c x east (portground.ts's frame).
  let east: V3 = [c[2], 0, -c[0]];
  const el = Math.hypot(east[0], east[2]);
  east = el < 1e-9 ? [1, 0, 0] : [east[0] / el, 0, east[2] / el];
  const north: V3 = [c[1] * east[2] - c[2] * east[1], c[2] * east[0] - c[0] * east[2], c[0] * east[1] - c[1] * east[0]];
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return { east: dot(s, east), north: dot(s, north), up: dot(s, c) };
}
