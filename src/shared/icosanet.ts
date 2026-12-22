/**
 * A world's surface unfolded flat: the icosahedron net the Planet map is drawn on, as PlanetHex lays it out (its
 * grid.ts netTriangle, which it does not export). Lengths are in face edges: 5.5 wide, three rows of triangles.
 */
import { faceWeights, ICO_FACES } from "@planethex/grid/icosahedron";
import type { Vec3 } from "@planethex/grid/vec3";

const H = Math.sqrt(3) / 2;
export const NET_W = 5.5, NET_H = 3 * H;

/** Each face's three corners on the net. */
export function netTriangle(f: number): [[number, number], [number, number], [number, number]] {
  const { group, column: k } = ICO_FACES[f]!;
  switch (group) {
    case "north-cap": return [[k + 0.5, 0], [k, H], [k + 1, H]];
    case "north-band": return [[k, H], [k + 0.5, 2 * H], [k + 1, H]];
    case "south-band": return [[k + 0.5, 2 * H], [k + 1.5, 2 * H], [k + 1, H]];
    default: return [[k + 1, 3 * H], [k + 1.5, 2 * H], [k + 0.5, 2 * H]];
  }
}

/** Where a direction from the world's centre falls on the net: once, or once on each side of a seam. */
export function onNet(dir: Vec3): [number, number][] {
  const at: [number, number][] = [];
  for (let f = 0; f < 20; f++) {
    const w = faceWeights(f, dir);
    if (!w || w.some((x) => x < -1e-6)) continue;
    const [a, b, c] = netTriangle(f);
    at.push([w[0] * a[0] + w[1] * b[0] + w[2] * c[0], w[0] * a[1] + w[1] * b[1] + w[2] * c[1]]);
  }
  return at;
}
