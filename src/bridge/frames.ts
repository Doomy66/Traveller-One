import * as B from "@babylonjs/core";
import { roundedBox } from "./rounded";
import { mergeByMaterial } from "./merge";
import { pbrMat } from "../ui/make";

/**
 * Window frames as something built, not bars (the user's, 22 December 2026): each member a rounded beam with a raised
 * rib down its room side, a dark seal against the glass, bolts along it, and plates where members meet. Gathered and
 * merged at the end, one mesh a material.
 */
export class Frames {
  readonly parts: B.Mesh[] = [];
  private seal: B.Material;
  private bolt: B.Material;

  constructor(readonly scene: B.Scene, private main: B.Material) {
    this.seal = pbrMat(scene, "frameSeal", [0.012, 0.012, 0.014], 0, 0.8, 0.5);
    this.bolt = pbrMat(scene, "frameBolt", [0.5, 0.5, 0.52], 1, 0.35, 1);
  }

  /** A block `w` by `h` by `len`: its length along p to q, its height towards `up`. */
  block(p: B.Vector3, q: B.Vector3, w: number, h: number, up: B.Vector3, mat: B.Material = this.main, lift = 0, radius = 0.008): B.Mesh {
    const fwd = q.subtract(p), len = fwd.length();
    fwd.normalize();
    const right = B.Vector3.Cross(up, fwd);
    if (right.lengthSquared() < 1e-6) right.copyFrom(B.Axis.X);
    right.normalize();
    const y = B.Vector3.Cross(fwd, right).normalize();
    const m = roundedBox("frame", { width: w, height: h, depth: len, radius: Math.min(radius, w * 0.45, h * 0.45), segments: 1 }, this.scene);
    m.position = B.Vector3.Center(p, q).addInPlace(y.scale(lift));
    m.rotationQuaternion = B.Quaternion.FromRotationMatrix(B.Matrix.FromXYZAxesToRef(right, y, fwd, new B.Matrix()));
    m.material = mat;
    this.parts.push(m);
    return m;
  }

  /** One member from p to q, `w` across and `d` deep, its rib towards the room (`into`). `bolts`: how far apart, 0 for none. */
  member(p: B.Vector3, q: B.Vector3, w: number, d: number, into: B.Vector3, bolts = 0.3): void {
    this.block(p, q, w, d, into);
    this.block(p, q, w * 0.4, d * 0.34, into, this.main, d * 0.6);
    this.block(p, q, w * 1.35, d * 0.2, into, this.seal, -d * 0.5);
    if (!bolts) return;
    const along = q.subtract(p), len = along.length(), n = Math.max(1, Math.round(len / bolts));
    along.normalize();
    const side = B.Vector3.Cross(into, along).normalize(), out = B.Vector3.Cross(along, side).normalize();
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      this.stud(p.add(along.scale(((i + 0.5) / n) * len)).addInPlace(side.scale(s * w * 0.34)).addInPlace(out.scale(d * 0.5)), out, w * 0.075);
    }
  }

  /** A bolt's head at a place, standing towards `out`. */
  stud(at: B.Vector3, out: B.Vector3, r: number): void {
    const m = B.MeshBuilder.CreateCylinder("bolt", { diameter: r * 2, height: r * 1.2, tessellation: 6 }, this.scene);
    m.position.copyFrom(at);
    m.rotationQuaternion = B.Quaternion.FromUnitVectorsToRef(B.Axis.Y, out.normalizeToNew(), new B.Quaternion());
    m.material = this.bolt;
    this.parts.push(m);
  }

  /** The plate over a joint: `w` across, `len` along `along`, on the room's side of a member `d` deep. */
  plate(at: B.Vector3, along: B.Vector3, into: B.Vector3, w: number, len: number, d: number): void {
    const half = along.normalizeToNew().scaleInPlace(len / 2);
    this.block(at.subtract(half), at.add(half), w, d * 0.5, into, this.main, d * 0.55, 0.012);
    const side = B.Vector3.Cross(into, half).normalize(), out = B.Vector3.Cross(half, side).normalize();
    for (const a of [-0.62, 0.62]) for (const s of [-0.34, 0.34]) this.stud(at.add(half.scale(a)).addInPlace(side.scale(s * w)).addInPlace(out.scale(d * 0.8)), out, 0.009);
  }

  /** The low wall under a window from a to b (`into` the room), faced with panels, every other one a vent. `face`: how far its room side is from the line. */
  sillPanels(a: B.Vector3, b: B.Vector3, into: B.Vector3, face: number, height: number, mat: B.Material): void {
    const along = b.subtract(a), len = along.length(), n = Math.max(1, Math.round(len / 0.8)), w = len / n, h = height - 0.2;
    if (h < 0.12) return;
    along.normalize();
    for (let i = 0; i < n; i++) {
      const mid = a.add(along.scale((i + 0.5) * w)).addInPlace(into.scale(face));
      const row = (y: number, wide: number, tall: number, m: B.Material, lift: number) => {
        const c = new B.Vector3(mid.x, y, mid.z), half = along.scale(wide / 2);
        this.block(c.subtract(half), c.add(half), tall, 0.014, into, m, lift);
      };
      row(0.09 + h / 2, w - 0.03, h, mat, 0.004);
      if (i % 2) for (let k = 0; k < 4; k++) row(0.09 + h * (0.32 + k * 0.12), w * 0.6, 0.014, this.seal, 0.009);
    }
  }

  /** Everything made so far, one mesh a material, lit and shadowed. */
  finish(): B.Mesh[] {
    const out = mergeByMaterial(this.parts);
    for (const m of out) { m.receiveShadows = true; m.isPickable = false; }
    return out;
  }
}
