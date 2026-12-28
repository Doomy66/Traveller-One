/**
 * A main world that is a gas giant's moon (the map's remarks Sa, a satellite, and Lk, one close in: Regina goes round Assiniboia).
 * PlanetHex gives every main world an orbit of its own, so the system's nearest gas giant is brought to it: the giant takes the
 * main world's distance from the star, and the main world goes round the giant (bodies.ts). The main world keeps its light, its
 * climate and its key, so everything about it stays as it was but where it is: inside the giant's jump shadow, a far longer way out.
 */
import type { StarSystem } from "@planethex/gen/system";

/** A system whose main world goes round one of its gas giants: that giant's orbit, and whether close in. */
export type MoonSystem = StarSystem & { mainRound?: { orbit: number; close: boolean } };

export function withMainMoon(system: StarSystem, remarks: readonly string[] | undefined): MoonSystem {
  const close = !!remarks?.includes("Lk"), home = system.orbits.find((o) => o.index === system.mainWorld.orbitIndex);
  if ((!close && !remarks?.includes("Sa")) || home?.content.kind !== "world") return system;
  const far = (au: number) => Math.abs(Math.log(au / home.au));
  const giant = system.orbits.filter((o) => o.content.kind === "giant").sort((a, b) => far(a.au) - far(b.au))[0];
  if (!giant) return system;
  const { au, sunEquivalentAu, habitable } = home;
  return { ...system, mainRound: { orbit: giant.index, close }, orbits: system.orbits.map((o) => (o === giant ? { ...o, au, sunEquivalentAu, habitable } : o)) };
}

/** How far out a moon is from its giant, in the giant's diameters: the `k`th of them, spread out; a main world past the rest, or inside them all. */
export const moonDiameters = (k: number, spread: number): number => 2 + 2.2 * k + 1.2 * spread;
export const CLOSE_DIAMETERS = 1.5;
