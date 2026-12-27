/**
 * The animals and robots of a fight on foot in three dimensions (groundpeople.ts): simple shapes, put together from how
 * long and high each kind is (shared/ground/breeds.ts). Animals go on four legs and fall on their sides; robots on wheels or two legs.
 */
import * as B from "@babylonjs/core";
import type { Breed } from "../shared/ground/breeds";
import type { Models, Part } from "./groundthings";

/** A colour, darker or lighter. */
const shade = (hex: string, k: number): string => `#${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, "0")).join("")}`;

function animalParts(b: Breed): Part[] {
  const { long: l, high: h, colour } = b.look, dark = shade(colour, 0.6), pale = shade(colour, 1.25), out: Part[] = [];
  out.push([0, h * 0.64, -l * 0.08, h * 0.4, h * 0.42, l * 0.62, colour, "ball"], [0, h * 0.7, l * 0.14, h * 0.44, h * 0.48, l * 0.36, colour, "ball"], [0, h * 0.58, 0, h * 0.3, h * 0.3, l * 0.5, pale, "ball"]);
  out.push([0, h * 0.8, l * 0.31, h * 0.22, h * 0.26, l * 0.3, colour, "ball"], [0, h * 0.87, l * 0.45, h * 0.24, h * 0.22, l * 0.22, colour, "ball"], [0, h * 0.83, l * 0.57, h * 0.14, h * 0.11, l * 0.16, dark, "ball"]);
  for (const x of [-1, 1]) out.push([x * h * 0.09, h * 0.93, l * 0.5, h * 0.035, h * 0.035, h * 0.035, "#e8d27a", "ball"], [x * h * 0.09, h * 0.99, l * 0.4, h * 0.05, h * 0.1, h * 0.04, dark, "ball"], [x * h * 0.03, h * 0.77, l * 0.62, h * 0.02, h * 0.05, h * 0.02, "#e9e4d6"]);
  // The tail, tapering; and plates along the back of those with a hide worth the name.
  for (let i = 0; i < 4; i++) out.push([0, h * (0.68 - i * 0.045), -l * (0.36 + i * 0.09), h * (0.13 - i * 0.025), h * (0.13 - i * 0.025), l * 0.13, i % 2 ? dark : colour, "ball"]);
  if (b.armour >= 4) for (let i = 0; i < 6; i++) out.push([0, h * (0.86 - Math.abs(i - 2) * 0.015), l * (0.22 - i * 0.1), h * 0.05, h * 0.12, l * 0.06, dark]);
  return out;
}
const legParts = (b: Breed): Part[] => { const { high: h, colour } = b.look, dark = shade(colour, 0.6); return [[0, -h * 0.12, 0, h * 0.13, h * 0.3, h * 0.17, colour, "ball"], [0, -h * 0.36, 0, h * 0.07, h * 0.32, h * 0.08, colour, "ball"], [0, -h * 0.55, h * 0.04, h * 0.1, h * 0.06, h * 0.17, dark, "ball"]]; };

/** A worm's body goes in lengths, one of them drawn over and over, smaller toward the tail; and its head, a bony plate over a mouth. */
const LENGTHS = 11;
const lengthParts = (b: Breed): Part[] => { const { long: l, high: h, colour } = b.look, d = (l / LENGTHS) * 2.1; return [[0, 0, 0, h * 0.95, h * 0.9, d, colour, "ball"], [0, h * 0.12, 0, h * 0.8, h * 0.8, d * 0.5, shade(colour, 0.7), "ball"], [0, -h * 0.18, 0, h * 0.7, h * 0.6, d * 0.9, shade(colour, 1.35), "ball"], ...[-1, 1].map((x): Part => [x * h * 0.46, -h * 0.3, 0, h * 0.12, h * 0.3, h * 0.12, shade(colour, 0.5), "ball"])]; };
const wormHead = (b: Breed): Part[] => { const { high: h, colour } = b.look, bone = "#d8ccb0"; return [[0, 0, 0, h * 1.02, h * 0.96, h * 1.2, colour, "ball"], [0, h * 0.16, h * 0.2, h * 1.0, h * 0.78, h * 1.0, bone, "ball"], [0, -h * 0.08, h * 0.52, h * 0.6, h * 0.5, h * 0.3, "#3a1518", "ball"], ...[0, 1, 2, 3, 4, 5].map((i): Part => { const u = (i / 6) * Math.PI * 2; return [Math.cos(u) * h * 0.22, -h * 0.08 + Math.sin(u) * h * 0.18, h * 0.66, h * 0.06, h * 0.06, h * 0.16, "#efe8d4", "ball"]; }), ...[-1, 1].map((x): Part => [x * h * 0.36, h * 0.3, h * 0.42, h * 0.1, h * 0.1, h * 0.1, "#f0c24a", "ball"])]; };

function robotParts(b: Breed): Part[] {
  const { long: l, high: h, colour } = b.look, dark = shade(colour, 0.45), pale = shade(colour, 1.3), eye = "#ff5a3c";
  if (!b.look.wheels) return [[0, h * 0.66, 0, l * 0.62, h * 0.36, l * 0.4, colour], [0, h * 0.7, l * 0.21, l * 0.4, h * 0.18, l * 0.04, dark], [0, h * 0.92, 0, l * 0.3, h * 0.16, l * 0.3, pale, "ball"], [0, h * 0.93, l * 0.14, l * 0.2, h * 0.025, l * 0.04, eye], [-l * 0.4, h * 0.6, 0, l * 0.14, h * 0.34, l * 0.18, dark], [l * 0.4, h * 0.66, l * 0.1, l * 0.14, h * 0.16, l * 0.4, dark], [0, h * 0.46, 0, l * 0.4, h * 0.08, l * 0.3, dark]];
  const out: Part[] = [[0, h * 0.3, 0, l * 0.62, h * 0.24, l * 0.9, colour], [0, h * 0.43, 0, l * 0.5, h * 0.06, l * 0.7, dark]];
  for (let i = 0; i < 8; i++) { const u = (i / 8) * Math.PI; out.push([0, h * 0.62, 0, Math.abs(Math.cos(u)) * l * 0.34 + 0.05, h * 0.34, Math.abs(Math.sin(u)) * l * 0.34 + 0.05, i % 2 ? pale : colour]); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) out.push([x * l * 0.36, h * 0.19, z * l * 0.3, l * 0.14, h * 0.38, h * 0.38, "#1c1e20", "ball"], [x * l * 0.42, h * 0.19, z * l * 0.3, l * 0.04, h * 0.14, h * 0.14, pale, "ball"]);
  out.push([0, h * 0.84, 0, l * 0.3, h * 0.12, l * 0.36, dark], [0, h * 0.88, l * 0.19, l * 0.12, h * 0.04, l * 0.03, eye]);
  return out;
}

/** One of them: its body and legs under `under`, and where its gun goes. */
export class Beast {
  readonly meshes: B.AbstractMesh[];
  readonly body: B.TransformNode;
  /** A worm's lengths, head first. */
  private lengths: B.Mesh[] = [];
  private legs: { mesh: B.Mesh; off: number }[] = [];
  readonly mount: B.Vector3;
  constructor(scene: B.Scene, models: Models, private b: Breed, id: string, under: B.TransformNode) {
    const { long: l, high: h, wheels } = b.look, animal = !!b.temper;
    this.body = new B.TransformNode(`beast-${id}`, scene); this.body.parent = under;
    if (b.look.worm) {
      this.mount = B.Vector3.Zero();
      for (let i = 0; i < LENGTHS; i++) { const m = i ? models.built(`length|${b.id}`, () => lengthParts(b), `length-${id}-${i}`) : models.built(`head|${b.id}`, () => wormHead(b), `head-${id}`); m.parent = this.body; if (i) m.scaling.setAll(1 - (i / LENGTHS) ** 2 * 0.65); this.lengths.push(m); }
      this.meshes = this.lengths;
      return;
    }
    const trunk = models.built(`beast|${b.id}`, () => (animal ? animalParts(b) : robotParts(b)), `trunk-${id}`);
    trunk.parent = this.body;
    if (animal) for (const [x, z, off] of [[-1, 1, 0], [1, 1, Math.PI], [-1, -1, Math.PI], [1, -1, 0]] as const) this.leg(models, `leg|${b.id}`, () => legParts(b), `leg-${id}`, new B.Vector3(x * h * 0.15, h * 0.58, z * l * 0.2 + (z > 0 ? l * 0.03 : -l * 0.05)), off);
    else if (!wheels) for (const x of [-1, 1]) this.leg(models, `leg|${b.id}`, () => [[0, -h * 0.13, 0, l * 0.17, h * 0.26, l * 0.2, shade(b.look.colour, 0.45)], [0, -h * 0.3, 0, l * 0.14, h * 0.2, l * 0.16, b.look.colour], [0, -h * 0.41, l * 0.06, l * 0.22, h * 0.05, l * 0.4, shade(b.look.colour, 0.45)]], `leg-${id}`, new B.Vector3(x * l * 0.17, h * 0.435, 0), x > 0 ? 0 : Math.PI);
    this.meshes = [trunk, ...this.legs.map((q) => q.mesh)];
    this.mount = wheels ? new B.Vector3(0, h * 0.93, l * 0.1) : new B.Vector3(l * 0.4, h * 0.68, l * 0.34);
  }
  private leg(models: Models, key: string, parts: () => Part[], name: string, at: B.Vector3, off: number): void {
    const mesh = models.built(key, parts, name); mesh.parent = this.body; mesh.position.copyFrom(at); this.legs.push({ mesh, off });
  }
  /** A worm: side to side as it goes, its head up off the ground to look about or to bite; and over on its back in a coil when it is finished. */
  private slither(step: number, going: boolean, fall: number, bite: number, hurt: number): void {
    const { long: l, high: h } = this.b.look, snap = Math.sin(Math.min(1, bite) * Math.PI), at: B.Vector3[] = [];
    for (let i = 0; i < LENGTHS; i++) {
      const back = i / (LENGTHS - 1), up = Math.max(0, 1 - i / 3) * (going ? 0.35 : 0.75) * (1 - fall), sway = Math.sin(step - i * 0.85) * l * 0.075 * (0.35 + back) * (going ? 1.5 : 1) * (1 - hurt * 0.5), u = back * Math.PI * 1.35;
      const coil = new B.Vector3(Math.sin(u) * l * 0.19, 0, Math.cos(u) * l * 0.2 - l * 0.05), out = new B.Vector3(sway, 0, l * (0.42 - back * 0.9) + snap * Math.max(0, 1 - i / 4) * l * 0.16);
      const p = B.Vector3.Lerp(out, coil, fall); p.y = h * 0.45 * (1 - back * back * 0.55) + up * h * 0.95 + snap * Math.max(0, 1 - i / 3) * h * 0.2; at.push(p);
    }
    this.lengths.forEach((m, i) => { const d = (at[i - 1] ?? at[0]!).subtract(at[Math.max(1, i + (i ? 0 : 1))]!); m.position.copyFrom(at[i]!); m.rotation.set(-Math.atan2(d.y, Math.hypot(d.x, d.z)) * (i ? 1 : 0.35), Math.atan2(d.x, d.z), fall * Math.PI); });
  }
  /** How high something at its middle, and over its head, are. */
  get middle(): number { return this.b.look.high * 0.65; }
  /** As it is now: how far it has gone, whether it is going, how far fallen, and how far through a bite or a blow it is. */
  pose(gone: number, going: boolean, fall: number, bite: number, hurt: number): void {
    const { high: h, wheels } = this.b.look, animal = !!this.b.temper, step = (gone * 5) / Math.max(0.6, h);
    for (const { mesh, off } of this.legs) mesh.rotation.x = (going ? Math.sin(step + off) * 0.55 : 0) + (animal ? fall * (off ? 0.5 : -0.3) : 0);
    if (this.lengths.length) return this.slither(step * 0.5, going, fall, bite, hurt);
    const snap = Math.sin(Math.min(1, bite) * Math.PI);
    // On its side; a robot tips over where it stands, and one on wheels only sinks.
    this.body.rotation.z = animal ? fall * Math.PI * 0.47 : 0;
    this.body.rotation.x = animal ? snap * 0.16 - hurt * 0.1 : (wheels ? 0.12 : Math.PI * 0.48) * fall;
    this.body.position.set(animal ? fall * h * 0.5 : 0, animal ? fall * h * 0.2 + (going ? Math.abs(Math.sin(step)) * h * 0.03 : 0) : wheels ? -fall * h * 0.06 : fall * 0.16, snap * this.b.look.long * 0.25);
  }
}
