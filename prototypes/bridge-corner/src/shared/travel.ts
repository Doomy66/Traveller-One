/**
 * Travel within a system: where the nearest jump point is from the main
 * world, and how long the ship takes to get there and back at its Thrust.
 *
 * Same method as PlanetHex's clearOfShadows (gen/travel.ts), which gives only
 * the distance; this also keeps the heading, so the jump point can be drawn.
 */
import type { StarSystem } from "@planethex/gen/system";
import { positionAu, worldSettings } from "@planethex/gen/system";
import { planetDetail } from "@planethex/gen/detail";
import { diameterKm } from "@planethex/gen/star";
import { AU_KM, jumpShadowKm } from "@planethex/gen/jump";
import { hoursStraight, hoursToStop } from "@planethex/gen/travel";
import { SHIP } from "./ship";

export interface JumpPoint {
  /** Where it is, AU, star at the origin. */
  x: number;
  y: number;
  /** How far it is from the main world. */
  km: number;
  /** Hours to get there from orbit at the ship's Thrust, burning all the way (no need to stop to jump). */
  hoursOut: number;
  /** Hours back to orbit, turning over halfway to arrive at rest. */
  hoursBack: number;
  /**
   * The shadows the ship is inside in orbit, and so has to clear: always the
   * world's own; the star's only where the world orbits inside it; a gas
   * giant's only where one is that close.
   */
  inside: { kind: "star" | "world" | "giant"; orbit: number }[];
}

const HEADINGS = 360;

export function jumpPointOf(system: StarSystem): JumpPoint {
  const main = system.mainWorld;
  const kmAt = (orbit: number) => {
    const p = positionAu(system, orbit);
    return { x: p.x * AU_KM, y: p.y * AU_KM };
  };
  const ship = kmAt(main.orbitIndex);
  const detail = planetDetail(main.seed, main.uwp, worldSettings(system));
  const bodies = [
    { x: 0, y: 0, r: jumpShadowKm(diameterKm(system.stars.primary)), kind: "star" as const, orbit: -1 },
    { ...ship, r: jumpShadowKm(detail.diameterKm ?? 8000), kind: "world" as const, orbit: main.orbitIndex },
    ...system.orbits.flatMap((o) =>
      o.content.kind === "giant" ? [{ ...kmAt(o.index), r: jumpShadowKm(o.content.diameterKm), kind: "giant" as const, orbit: o.index }] : []),
  ].filter((b) => (ship.x - b.x) ** 2 + (ship.y - b.y) ** 2 < b.r * b.r);

  let best = { km: 0, dx: 1, dy: 0 };
  if (bodies.length) {
    best.km = Infinity;
    for (let i = 0; i < HEADINGS; i++) {
      const a = (i / HEADINGS) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
      let far = 0;
      for (const b of bodies) {
        const px = ship.x - b.x, py = ship.y - b.y;
        const along = px * dx + py * dy;
        const inside = px * px + py * py - b.r * b.r;
        far = Math.max(far, -along + Math.sqrt(along * along - inside));
      }
      if (far < best.km) best = { km: far, dx, dy };
    }
  }
  return {
    x: (ship.x + best.dx * best.km) / AU_KM,
    y: (ship.y + best.dy * best.km) / AU_KM,
    km: best.km,
    hoursOut: hoursStraight(best.km, SHIP.thrust),
    hoursBack: hoursToStop(best.km, SHIP.thrust),
    inside: bodies.map((b) => ({ kind: b.kind, orbit: b.orbit })),
  };
}
