import * as B from "@babylonjs/core";
import { Frames } from "./frames";
import { ShellBuilder } from "./shell";
import { meshFrom } from "../ui/make";

/**
 * Windows let into a thick wall: each pane has cut corners, stands at the back of a deep splayed reveal with a line of
 * light round it, and is held by a bolted rim on the room's side (the explorer bridge).
 */
export interface PortlightMaterials { wall: B.Material; reveal: B.Material; light: B.Material }

/** A pane in the flat piece of wall a, b, c, d (lower left round to upper left, as the room sees it), `margin` in from its edges, its corners cut by `cut`, `depth` behind the wall's face. Returns the glass's corners. */
export function portlight(s: ShellBuilder, frames: Frames, mats: PortlightMaterials, wall: [B.Vector3, B.Vector3, B.Vector3, B.Vector3], into: B.Vector3, margin: number, cut: number, depth: number): B.Vector3[] {
  const ring = (m: number): B.Vector3[] => {
    const inset = wall.map((p, i) => {
      const u = wall[(i + 3) % 4]!.subtract(p).normalize(), v = wall[(i + 1) % 4]!.subtract(p).normalize();
      return p.add(u.add(v).scaleInPlace(m / B.Vector3.Cross(u, v).length()));
    });
    return inset.flatMap((p, i) => [inset[(i + 3) % 4]!, inset[(i + 1) % 4]!].map((q) => p.add(q.subtract(p).normalize().scaleInPlace(cut))));
  };
  const near = ring(margin), far = ring(margin + depth * 0.22).map((p) => p.subtract(into.scale(depth)));
  const face = (mat: B.Material, pts: B.Vector3[], n: B.Vector3) => {
    const positions = pts.flatMap((p) => [p.x, p.y, p.z]), normals = pts.flatMap(() => [n.x, n.y, n.z]), uvs = pts.flatMap((p) => [p.x * 0.25, p.y * 0.25]);
    const indices: number[] = [];
    for (let i = 1; i < pts.length - 1; i++) indices.push(0, i, i + 1);
    s.add(meshFrom(frames.scene, "portlight", { positions, normals, uvs, indices }), mat);
  };
  const middle = near.reduce((sum, p) => sum.addInPlace(p), B.Vector3.Zero()).scaleInPlace(1 / 8);
  for (let i = 0; i < 4; i++) {
    // The wall round it: a corner, then the length on to the next.
    face(mats.wall, [wall[i]!, near[2 * i]!, near[2 * i + 1]!], into);
    face(mats.wall, [wall[i]!, near[2 * i + 1]!, near[(2 * i + 2) % 8]!, wall[(i + 1) % 4]!], into);
  }
  for (let i = 0; i < 8; i++) {
    const p = near[i]!, q = near[(i + 1) % 8]!, p2 = far[i]!, q2 = far[(i + 1) % 8]!;
    const n = B.Vector3.Cross(q.subtract(p), p2.subtract(p)).normalize();
    if (B.Vector3.Dot(n, middle.subtract(p)) < 0) n.scaleInPlace(-1);
    face(mats.reveal, [p, q, q2, p2], n);
    frames.member(p, q, 0.1, 0.06, into, 0.34);
    frames.block(p2, q2, 0.035, 0.05, into);
    // The light, tucked behind the rim.
    const l = (a: B.Vector3, b: B.Vector3) => B.Vector3.Lerp(a, b, 0.22).addInPlace(n.scale(0.008));
    frames.block(l(p, p2), l(q, q2), 0.012, 0.012, into, mats.light);
  }
  // A plate over each cut corner's middle.
  for (let i = 0; i < 4; i++) {
    const p = near[2 * i]!, q = near[2 * i + 1]!;
    frames.plate(B.Vector3.Center(p, q), q.subtract(p), into, 0.15, B.Vector3.Distance(p, q) * 0.5, 0.06);
  }
  return far;
}
