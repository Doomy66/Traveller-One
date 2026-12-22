import * as B from "@babylonjs/core";
import { mergeFixed } from "./merge";
import type { ShipBody } from "../ui/shipmodels";

/** A ship on her landing legs: the parked ones (landed.ts), and ours in the observation port (ownship.ts). */

/**
 * Where a ship's four landing legs meet her underside (from her own middle and lowest point, m): well apart, or drawn in
 * towards her keel where she is too narrow there, as a delta's nose is. Found once for each hull (`hull`: its model, or
 * the design whose floor plan makes it): up to a tenth of a second for a big one.
 */
const legsFound = new Map<string, B.Vector3[]>();
function legTops(b: ShipBody, hull: string): B.Vector3[] {
  const known = legsFound.get(hull);
  if (known) return known;
  b.root.computeWorldMatrix(true);
  for (const m of b.meshes) m.computeWorldMatrix(true);
  const tops = ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([lx, lz]) => {
    const z = lz * b.size.z * 0.25;
    for (const out of [0.22, 0.16, 0.1, 0.05]) {
      const x = lx * b.size.x * out, up = new B.Ray(new B.Vector3(x, -1, z), B.Vector3.Up(), b.size.y + 2);
      const y = Math.min(...b.meshes.map((m) => { const h = up.intersectsMesh(m as B.Mesh); return h.hit ? h.distance - 1 : Infinity; }));
      if (y < b.size.y * 0.6) return new B.Vector3(x, y, z);
    }
    return new B.Vector3(0, b.size.y * 0.35, z);
  });
  legsFound.set(hull, tops);
  return tops;
}

/** How high off the ground a ship this long stands on her legs, m. */
export const standsAt = (b: ShipBody): number => b.size.z * 0.06;

/**
 * Her four legs, one mesh, from the ground up into the hull, to be put where her root is (her lowest point, standsAt over
 * the ground). Made while her root is still at the origin, not turned.
 */
export function legsFor(scene: B.Scene, b: ShipBody, hull: string, name: string, mat: B.Material): B.Mesh {
  const lift = standsAt(b);
  const legs = mergeFixed(legTops(b, hull).map(({ x, y, z }) => {
    const height = lift + y + 0.5, leg = B.MeshBuilder.CreateBox("leg", { width: 1.2, height, depth: 1.2 }, scene);
    leg.position.set(x, height / 2 - lift, z);
    return leg;
  }), name);
  legs.material = mat;
  return legs;
}
