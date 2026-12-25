/**
 * What stands on the ground of a fight on foot, and what its people carry, in three dimensions (ground3d.ts): each a few
 * boxes, drums and stones in painted colours, made once and copied. Sizes in metres; a weapon points along +z from its grip.
 */
import * as B from "@babylonjs/core";
import { pbrMat } from "../ui/make";
import { mixedUnit } from "../shared/seeded";
import type { Weapon } from "../shared/ground/kit";
import type { Thing } from "../shared/ground/field";

/** A box (or a drum standing, or lying along z): its middle, its size, its colour. */
type Part = readonly [x: number, y: number, z: number, w: number, h: number, d: number, colour: string, shape?: "drum" | "tube" | "ball"];
const STEEL = "#6d7780", DARK = "#2c3238", PALE = "#98a3ab", RED = "#9c3a2c", GLOW = "#8fdcff", AMBER = "#ffb84a", WOOD = "#a9713a", EDGE = "#6b431d", CLOTH = "#5c5470", BLACK = "#1b1e22";

export type Kind = "machine" | "crates" | "seat" | "console" | "vehicle" | "rock" | "crag";
export const kindOf = (t: Thing): Kind | null => (t.what === "the ship" ? null : t.what === "a crag" ? "crag" : t.what === "a rock" ? "rock" : t.what === "crates" ? "crates" : t.what === "a console" ? "console" : t.what === "a vehicle" ? "vehicle" : t.tall ? "machine" : t.solid ? "crates" : "seat");

const PARTS: Readonly<Record<Exclude<Kind, "rock" | "crag"> | "helmet", readonly Part[]>> = {
  machine: [[0, 0.1, 0, 1.4, 0.2, 1.4, DARK], [0, 0.85, 0, 1.2, 1.3, 1.2, STEEL], [0, 1.58, 0, 1.3, 0.16, 1.3, PALE], [0, 0.95, -0.61, 0.8, 0.12, 0.03, GLOW], [0, 0.95, 0.61, 0.8, 0.12, 0.03, GLOW], [0.61, 0.95, 0, 0.03, 0.12, 0.8, GLOW], [-0.61, 0.95, 0, 0.03, 0.12, 0.8, GLOW],
    [0.25, 1.8, 0.2, 0.34, 0.3, 0.34, DARK, "drum"], [-0.3, 1.76, -0.2, 0.22, 0.22, 0.22, RED, "drum"], [0, 0.5, -0.62, 1, 0.05, 0.04, DARK], [0, 0.4, -0.62, 1, 0.05, 0.04, DARK], [0, 0.5, 0.62, 1, 0.05, 0.04, DARK], [0, 0.4, 0.62, 1, 0.05, 0.04, DARK]],
  crates: [[0.02, 0.45, 0, 1.15, 0.86, 1.1, WOOD], ...([-1, 1] as const).flatMap((x): Part[] => [[x * 0.57 + 0.02, 0.45, -0.54, 0.09, 0.9, 0.09, EDGE], [x * 0.57 + 0.02, 0.45, 0.54, 0.09, 0.9, 0.09, EDGE]]), [0.02, 0.87, -0.54, 1.15, 0.08, 0.07, EDGE], [0.02, 0.87, 0.54, 1.15, 0.08, 0.07, EDGE], [0.02, 0.05, -0.54, 1.15, 0.08, 0.07, EDGE], [0.02, 0.05, 0.54, 1.15, 0.08, 0.07, EDGE],
    [-0.18, 1.06, 0.12, 0.6, 0.34, 0.5, "#5d6d59"], [-0.18, 1.06, -0.135, 0.2, 0.08, 0.02, AMBER]],
  seat: [[0, 0.22, 0, 0.95, 0.28, 0.75, CLOTH], [0, 0.6, 0.33, 0.95, 0.55, 0.16, "#4a4360"], [-0.5, 0.4, 0, 0.1, 0.36, 0.75, DARK], [0.5, 0.4, 0, 0.1, 0.36, 0.75, DARK], [0, 0.04, 0, 0.8, 0.08, 0.6, BLACK]],
  console: [[0, 0.38, 0.1, 1.15, 0.76, 0.5, "#3d4650"], [0, 0.8, 0.02, 1.25, 0.07, 0.72, STEEL], [0, 1.08, 0.22, 1.05, 0.46, 0.06, DARK], [0, 1.08, 0.185, 0.95, 0.38, 0.02, GLOW], [-0.3, 0.845, -0.15, 0.35, 0.02, 0.2, GLOW], [0.3, 0.845, -0.15, 0.3, 0.02, 0.2, AMBER]],
  vehicle: [[0, 0.7, 0, 1.5, 0.8, 1.5, "#59664f"], [0, 1.25, 0, 1.3, 0.4, 1.5, "#4a5543"], [0, 0.25, 0, 1.4, 0.3, 1.5, BLACK]],
  helmet: [[0, 0, 0, 0.27, 0.31, 0.3, "#7f868c", "ball"], [0, -0.005, 0.045, 0.23, 0.2, 0.24, "#12202b", "ball"]],
};
/** A weapon's parts, and how far ahead of the grip its end is. */
function weaponParts(w: Weapon): { parts: Part[]; reach: number } {
  const light = w.laser || w.traits.stun ? GLOW : /plasma|fusion|pgmp|fgmp/i.test(w.name) ? "#8affb4" : null;
  if (!w.range || w.thrown) {
    if (/staff|spear|pike|club/i.test(w.name)) return { parts: [[0, 0, 0.35, 0.035, 0.035, 1.5, "#6b431d", "tube"]], reach: 1.1 };
    if (w.thrown) return { parts: [[0, 0, 0.04, 0.07, 0.07, 0.09, "#4a5036", "ball"]], reach: 0.1 };
    const long = /dagger|knife|bayonet/i.test(w.name) ? 0.26 : 0.72;
    return { parts: [[0, 0, 0, 0.03, 0.035, 0.14, BLACK], [0, 0, 0.08, 0.035, 0.15, 0.02, STEEL], [0, 0, 0.09 + long / 2, 0.012, 0.05, long, "#b9c4cc"]], reach: long };
  }
  const grip: Part = [0, -0.06, -0.01, 0.03, 0.13, 0.05, BLACK];
  if (w.bulk === "hand") return { parts: [grip, [0, 0.03, 0.08, 0.035, 0.055, 0.22, light ? PALE : DARK], ...(light ? [[0, 0.03, 0.2, 0.02, 0.03, 0.02, light] as Part] : [])], reach: 0.2 };
  const size = w.bulk === "heavy" ? 1.25 : w.bulk === "carbine" ? 0.82 : 1, thick = w.bulk === "heavy" ? 1.9 : 1;
  return { parts: [grip, [0, 0.02, 0.05 * size, 0.045 * thick, 0.085 * thick, 0.42 * size, DARK], [0, -0.015, -0.27 * size, 0.04, 0.11, 0.26 * size, light ? STEEL : "#4b3423"], [0, 0.03, 0.45 * size, 0.026 * thick, 0.026 * thick, 0.42 * size, STEEL, "tube"], [0, 0.0, 0.33 * size, 0.045 * thick, 0.05 * thick, 0.2 * size, light ? PALE : "#4b3423"], [0, 0.09 * thick, 0.05, 0.025, 0.03, 0.16, BLACK], [0, -0.08, 0.13, 0.03, 0.12, 0.06, BLACK],
    ...(light ? [[0.024 * thick, 0.03, 0.1 * size, 0.006, 0.015, 0.26 * size, light], [-0.024 * thick, 0.03, 0.1 * size, 0.006, 0.015, 0.26 * size, light]] as Part[] : [])], reach: 0.67 * size };
}

const painted = (hex: string): B.Color4 => B.Color3.FromHexString(hex).toLinearSpace().toColor4(1);
/** One mesh of these parts, each in its colour. */
function assemble(scene: B.Scene, name: string, parts: readonly Part[]): B.Mesh {
  const made = parts.map(([x, y, z, w, h, d, colour, shape]) => {
    const c = painted(colour), faceColors = Array.from({ length: 6 }, () => c);
    const m = !shape ? B.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d, faceColors }, scene) : shape === "ball" ? B.MeshBuilder.CreateSphere(name, { diameterX: w, diameterY: h, diameterZ: d, segments: 10 }, scene) : B.MeshBuilder.CreateCylinder(name, { height: shape === "tube" ? d : h, diameter: w, tessellation: 12, faceColors: faceColors.slice(0, 3) }, scene);
    if (shape === "ball") m.setVerticesData(B.VertexBuffer.ColorKind, Array.from({ length: m.getTotalVertices() }, () => [c.r, c.g, c.b, 1]).flat());
    if (shape === "tube") m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    return m;
  });
  const one = B.Mesh.MergeMeshes(made, true, true)!;
  one.name = name;
  return one;
}
/** A stone: a ball or a peak, knocked about, its faces flat. */
function stone(scene: B.Scene, name: string, peak: boolean): B.Mesh {
  const m = peak ? B.MeshBuilder.CreateIcoSphere(name, { radiusX: 1, radiusY: 1.45, radiusZ: 0.92, subdivisions: 2, flat: false }, scene) : B.MeshBuilder.CreateIcoSphere(name, { radiusX: 0.68, radiusY: 0.58, radiusZ: 0.6, subdivisions: 2, flat: false }, scene);
  const at = m.getVerticesData(B.VertexBuffer.PositionKind)!, colours: number[] = [];
  for (let i = 0; i < at.length; i += 3) {
    const key = `${name}|${at[i]!.toFixed(2)}|${at[i + 1]!.toFixed(2)}|${at[i + 2]!.toFixed(2)}`, k = 1 + (mixedUnit(key) - 0.5) * 0.45, up = peak ? Math.max(0, at[i + 1]! / 1.45) : 0;
    at[i] = at[i]! * k * (1 - up * 0.25) + up * 0.2; at[i + 2]! *= k * (1 - up * 0.25); at[i + 1] = at[i + 1]! * k + (peak ? 0.75 : 0.3);
    const c = painted("#6f665a"), shade = 0.75 + mixedUnit(`${key}c`) * 0.4; colours.push(c.r * shade, c.g * shade, c.b * shade, 1);
  }
  m.setVerticesData(B.VertexBuffer.PositionKind, at); m.setVerticesData(B.VertexBuffer.ColorKind, colours);
  m.convertToFlatShadedMesh();
  return m;
}

export class Models {
  /** Painted in their vertices' colours. */
  readonly paint: B.PBRMaterial;
  private made = new Map<string, B.Mesh>();
  private plains = new Map<string, B.PBRMaterial>();
  private ends = new Map<string, number>();
  constructor(private scene: B.Scene) { this.paint = pbrMat(scene, "groundPaint", [1, 1, 1], 0, 0.62, 0); }

  /** One to copy, never seen itself. */
  model(kind: Kind | "helmet"): B.Mesh {
    return this.keep(kind, () => (kind === "rock" || kind === "crag" ? stone(this.scene, kind, kind === "crag") : assemble(this.scene, kind, PARTS[kind])));
  }
  private keep(key: string, build: () => B.Mesh): B.Mesh {
    let m = this.made.get(key);
    if (!m) { m = build(); m.material = this.paint; m.isPickable = false; m.setEnabled(false); this.made.set(key, m); }
    return m;
  }
  private copy(of: B.Mesh, name: string): B.Mesh { const m = of.clone(name, null)!; m.setEnabled(true); m.isPickable = false; return m; }
  make(kind: "helmet", name: string): B.Mesh { return this.copy(this.model(kind), name); }
  weapon(w: Weapon, name: string): B.Mesh {
    return this.copy(this.keep(`weapon|${w.id}`, () => { const { parts, reach } = weaponParts(w); this.ends.set(w.id, reach); return assemble(this.scene, w.id, parts); }), name);
  }
  /** How far ahead of the grip a weapon's end is. */
  reach(id: string): number { return this.ends.get(id) ?? 0; }
  plain(colour: string): B.PBRMaterial {
    let m = this.plains.get(colour);
    if (!m) { const c = painted(colour); this.plains.set(colour, m = pbrMat(this.scene, colour, [c.r, c.g, c.b], 0, 0.7, 0)); }
    return m;
  }
}
