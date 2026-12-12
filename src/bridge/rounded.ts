/**
 * Furniture with its edges taken off. A box drawn as six flat faces has edges as sharp as a knife, which nothing made
 * has, and under the bridge's lamps each face is one flat tone: it reads as a block. Here a box's edges and corners
 * are rounded to a radius, with the normals turning smoothly round them, so an edge catches a line of light the way
 * a moulded or padded one does. A few hundred triangles a box in place of twelve: the bridge's frame is spent on
 * its pixels, not its triangles (docs/design.md, "Rendering review"), and the boxes are merged into a few meshes
 * as before (merge.ts), so nothing more is drawn.
 */
import * as B from "@babylonjs/core";

/**
 * A box `width` by `height` by `depth`, centred on the origin like MeshBuilder.CreateBox, its edges and corners
 * rounded to `radius` (no more than half its thinnest side), each quarter-round in `segments` steps (3 if not given).
 * Each face has its own 0 to 1 texture coordinates, as CreateBox's has.
 */
export function roundedBox(name: string, o: { width: number; height: number; depth: number; radius: number; segments?: number }, scene: B.Scene): B.Mesh {
  const half = [o.width / 2, o.height / 2, o.depth / 2] as const;
  const r = Math.max(0, Math.min(o.radius, Math.min(...half) * 0.999));
  const seg = Math.max(1, Math.round(o.segments ?? 3));
  // Along one side of a face: from the edge in to where the flat begins, then the same out to the other edge. The
  // steps near an edge are spaced so that the round they become is cut evenly (each is an equal turn of the normal).
  const along = (h: number): number[] => {
    const out: number[] = [];
    for (let i = 0; i <= seg; i++) out.push(-(h - r) - r * Math.tan(((1 - i / seg) * Math.PI) / 4));
    for (let i = 0; i <= seg; i++) out.push(h - r + r * Math.tan(((i / seg) * Math.PI) / 4));
    return out;
  };
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  const p = [0, 0, 0], q = [0, 0, 0];
  for (let n = 0; n < 3; n++) {
    const a = (n + 1) % 3, b = (n + 2) % 3, ca = along(half[a]!), cb = along(half[b]!), count = ca.length;
    for (const s of [1, -1]) {
      const first = positions.length / 3;
      for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) {
        p[n] = s * half[n]!; p[a] = ca[i]!; p[b] = cb[j]!;
        // The nearest point of the box drawn in by the radius, and out from there by the radius.
        let len = 0;
        for (let k = 0; k < 3; k++) { const inner = Math.max(-(half[k]! - r), Math.min(half[k]! - r, p[k]!)); q[k] = p[k]! - inner; p[k] = inner; len += q[k]! * q[k]!; }
        len = Math.sqrt(len) || 1;
        for (let k = 0; k < 3; k++) q[k] = q[k]! / len;
        // With no radius at all the normal is the face's own.
        if (r === 0) { q[0] = q[1] = q[2] = 0; q[n] = s; }
        positions.push(p[0]! + q[0]! * r, p[1]! + q[1]! * r, p[2]! + q[2]! * r);
        normals.push(q[0]!, q[1]!, q[2]!);
        uvs.push((ca[i]! + half[a]!) / (2 * half[a]!), (cb[j]! + half[b]!) / (2 * half[b]!));
      }
      for (let j = 0; j + 1 < count; j++) for (let i = 0; i + 1 < count; i++) {
        const v00 = first + j * count + i, v10 = v00 + 1, v01 = v00 + count, v11 = v01 + 1;
        // Babylon's front faces wind the other way from the right-hand rule.
        if (s > 0) indices.push(v00, v01, v11, v00, v11, v10);
        else indices.push(v00, v10, v11, v00, v11, v01);
      }
    }
  }
  const data = new B.VertexData();
  data.positions = positions;
  data.normals = normals;
  data.uvs = uvs;
  data.indices = indices;
  const mesh = new B.Mesh(name, scene);
  data.applyToMesh(mesh);
  return mesh;
}
