/**
 * What armour looks like on somebody in a fight on foot in three dimensions (groundpeople.ts; the user's, 27 December
 * 2026: every kind was the same suit in another colour). Its plates are cut from the wearer's own body, stood off it and
 * given edges, in one mesh that moves with the same bones: so they fit whoever has them on, and bend where they do. What
 * is hard and hangs off a person (a pack, pouches, a helmet) is boxes and drums, as the weapons are (groundthings.ts).
 */
import * as B from "@babylonjs/core";
import { boundAt } from "../ui/figure";
import type { Part } from "./groundthings";

/** A measure of a point on the body as it was bound to its bones, x across, y up. */
type Measure = (x: number, y: number, z: number) => number;
/** A plate: over what those bones move, within every limit, so far off the body, m, in this colour. */
interface Plate { bones: RegExp; limits: readonly (readonly [Measure, number, number])[]; out: number | Measure; colour: string }
/** What a plate is laid out by: heights of the joints, how far along a limb a point is (0 at its first joint, 1 at the next), and how far in front of it. */
interface Body { y: (bone: string) => number; along: (from: string, to: string) => Measure; fore: (from: string, to: string) => Measure }

const across: Measure = (x) => Math.abs(x), high: Measure = (_x, y) => y;
const TRUNK = /^(pelvis|spine_0\d|clavicle_[lr]|neck_01|upperarm_[lr])$/, SIDES = ["l", "r"] as const;
/** A vest: from the hips to the collar, open at the arms. `wide`: how far out over the shoulders. */
const vest = (b: Body, colour: string, out: number, low = 0.35, wide = 0.165): Plate => {
  const hip = b.y("pelvis"), waist = b.y("spine_01"), neck = b.y("neck_01");
  return { bones: TRUNK, limits: [[high, hip + (waist - hip) * low, neck - 0.012], [across, -1, wide]], out, colour };
};
/** A breastplate or a back plate, thickest down the middle. */
const cuirass = (b: Body, colour: string, out: number, front: boolean): Plate => {
  const f = b.fore("spine_02", "spine_03"), low = b.y("spine_02") - 0.01, top = b.y("neck_01") - 0.045;
  return { bones: TRUNK, limits: [[high, low, top], [across, -1, 0.15], [(x, y, z) => f(x, y, z) * (front ? 1 : -1), 0.015, 1]], out: (x) => out * (1.25 - Math.min(1, Math.abs(x) / 0.15) * 0.45), colour };
};
/** A plate round a limb, or over the front of it only. */
const limb = (b: Body, from: string, to: string, lo: number, hi: number, out: number, colour: string, front = false): Plate => ({
  bones: new RegExp(`^(${from}|${to})$`), limits: [[b.along(from, to), lo, hi], ...(front ? [[b.fore(from, to), 0.012, 1] as const] : [])], out, colour });
/** Over the point of the shoulder and down the arm, standing out most at the top. */
const shoulder = (b: Body, s: string, out: number, colour: string, down = 0.42): Plate => {
  const t = b.along(`upperarm_${s}`, `lowerarm_${s}`), y = b.y(`upperarm_${s}`);
  return { bones: new RegExp(`^(upperarm_${s}|clavicle_${s})$`), limits: [[t, -0.12, down], [high, y - 0.03, 9]], out: (_x, h) => out * (0.75 + Math.max(0, h - y) * 9), colour };
};
const knee = (b: Body, s: string, out: number, colour: string): Plate => ({ bones: new RegExp(`^(thigh_${s}|calf_${s})$`), limits: [[high, b.y(`calf_${s}`) - 0.06, b.y(`calf_${s}`) + 0.06], [b.fore(`thigh_${s}`, `calf_${s}`), 0.015, 1]], out, colour });
const both = (f: (s: "l" | "r") => Plate[]): Plate[] => SIDES.flatMap(f);

/** Something hard fixed to a bone: `at`, from that bone's joint, z forward. */
interface Fixed { key: string; bone: string; at: readonly [number, number, number]; parts: readonly Part[] }
const DARK = "#23282d", GREY = "#7f868c", STEEL = "#59636c", GLASS = "#12202b";
/** A row of pouches at the belt. */
const POUCHES = (colour: string): Fixed => ({ key: `pouches|${colour}`, bone: "pelvis", at: [0, 0.075, 0], parts: [[-0.085, 0, 0.135, 0.06, 0.075, 0.045, colour], [0.085, 0, 0.135, 0.06, 0.075, 0.045, colour], [-0.165, 0, 0.03, 0.045, 0.085, 0.07, colour], [0.165, 0, 0.03, 0.045, 0.085, 0.07, colour]] });
/** Magazine pockets low on the chest. */
const POCKETS = (colour: string): Fixed => ({ key: `pockets|${colour}`, bone: "spine_02", at: [0, 0.03, 0], parts: [-0.075, 0, 0.075].map((x): Part => [x, 0, 0.145 - Math.abs(x) * 0.22, 0.062, 0.1, 0.05, colour]) });
/** Air and power on the back, and its controls on the chest. */
const AIR = (shell: string, trim: string, deep = 0.13): Fixed[] => [
  { key: `air|${shell}|${trim}|${deep}`, bone: "spine_03", at: [0, 0.03, 0], parts: [[0, 0, -0.17 - deep / 2, 0.32, 0.44, deep, shell], [-0.085, 0.02, -0.18 - deep, 0.11, 0.38, 0.08, STEEL, "drum"], [0.085, 0.02, -0.18 - deep, 0.11, 0.38, 0.08, STEEL, "drum"], [0, 0.2, -0.17 - deep / 2, 0.34, 0.05, deep + 0.02, trim]] },
  { key: `panel|${shell}|${trim}`, bone: "spine_03", at: [0, -0.03, 0], parts: [[0, 0, 0.165, 0.17, 0.12, 0.05, shell], [-0.045, 0.02, 0.192, 0.045, 0.035, 0.01, "#8fdcff"], [0.035, 0.02, 0.192, 0.07, 0.018, 0.01, trim], [0.035, -0.025, 0.192, 0.07, 0.018, 0.01, DARK]] }];

/** What a helmet is made of, about the middle of the head. */
const HELMS = {
  suit: [[0, 0, 0, 0.29, 0.32, 0.31, "#a3a9ae", "ball"], [0, 0.005, 0.04, 0.25, 0.22, 0.26, GLASS, "ball"], [0, -0.135, -0.01, 0.25, 0.05, 0.25, GREY, "drum"], [-0.148, 0, 0, 0.03, 0.09, 0.09, GREY], [0.148, 0, 0, 0.03, 0.09, 0.09, GREY]],
  combat: [[0, 0.015, -0.005, 0.28, 0.3, 0.31, "#4d5643", "ball"], [0, 0.05, 0.105, 0.23, 0.03, 0.12, "#3c4434"], [0, 0.0, 0.115, 0.2, 0.065, 0.08, GLASS], [0, -0.08, 0.1, 0.15, 0.09, 0.1, "#3c4434"], [0, -0.08, 0.155, 0.07, 0.045, 0.02, DARK], [-0.138, -0.02, 0, 0.035, 0.12, 0.13, "#3c4434"], [0.138, -0.02, 0, 0.035, 0.12, 0.13, "#3c4434"], [0, -0.13, -0.01, 0.23, 0.05, 0.23, DARK, "drum"]],
  battle: [[0, 0.01, -0.01, 0.33, 0.35, 0.36, "#3b434c", "ball"], [0, 0.075, 0.11, 0.24, 0.05, 0.16, "#2a3037"], [0, 0.015, 0.15, 0.22, 0.035, 0.05, "#ff8a3c"], [0, -0.06, 0.12, 0.2, 0.11, 0.13, "#2a3037"], [-0.055, -0.075, 0.19, 0.04, 0.06, 0.02, DARK], [0.055, -0.075, 0.19, 0.04, 0.06, 0.02, DARK], [-0.17, 0, -0.01, 0.05, 0.15, 0.18, "#2a3037"], [0.17, 0, -0.01, 0.05, 0.15, 0.18, "#2a3037"], [0, -0.14, -0.02, 0.32, 0.07, 0.32, "#2a3037", "drum"]],
} satisfies Record<string, readonly Part[]>;

/** How a kind of armour is worn: the suit under it, how much it adds to their build and height, its plates, what is fixed to it, and its helmet (each about so wide, for the band over it). */
export interface Worn { suit: string; stout: number; tall?: number; plates?: (b: Body) => Plate[]; fixed?: readonly Fixed[]; helm?: { parts: readonly Part[]; key: string; size: number; /** How far back the band over it goes. */ back: number }; /** How far a sleeve plate stands off, for the band round it. */ sleeve?: number }
const suitHelm = { parts: HELMS.suit, key: "helm-suit", size: 1.02, back: 0 };
const WORN: readonly [RegExp, Worn][] = [
  [/^jack/, { suit: "#463122", stout: 1.02, plates: (b) => [vest(b, "#6b4a2d", 0.012, 0.05, 0.17), ...both((s) => [shoulder(b, s, 0.012, "#6b4a2d", 0.75)])] }],
  [/^mesh/, { suit: "#4d555d", stout: 1.02, plates: (b) => [vest(b, "#646d75", 0.008, 0.2, 0.17)] }],
  [/^cloth/, { suit: "#3a434d", stout: 1.03, fixed: [POUCHES("#2b323a"), POCKETS("#262c33")], plates: (b) => [vest(b, "#2f3740", 0.02), ...both((s) => [limb(b, `thigh_${s}`, `calf_${s}`, 0.25, 0.75, 0.012, "#2f3740", true)])] }],
  [/^flak/, { suit: "#5a5f45", stout: 1.03, fixed: [POUCHES("#393e2b"), POCKETS("#393e2b")], plates: (b) => [vest(b, "#454b34", 0.03, 0.1), cuirass(b, "#393e2b", 0.042, true), ...both((s) => [shoulder(b, s, 0.022, "#454b34", 0.3)])] }],
  [/^reflec/, { suit: "#a9b3ba", stout: 1.01 }],
  [/^ablat/, { suit: "#50575e", stout: 1.02, plates: (b) => [cuirass(b, "#949ca3", 0.028, true), cuirass(b, "#949ca3", 0.028, false), ...both((s) => [shoulder(b, s, 0.022, "#949ca3", 0.4), limb(b, `thigh_${s}`, `calf_${s}`, 0.15, 0.8, 0.018, "#949ca3", true), limb(b, `calf_${s}`, `foot_${s}`, 0.15, 0.85, 0.016, "#949ca3", true)])] }],
  [/softsuit/, { suit: "#a8832f", stout: 1.05, helm: suitHelm }],
  [/^vacc-suit/, { suit: "#83898f", stout: 1.1, helm: suitHelm, fixed: AIR("#9aa1a7", "#c8752a"), plates: (b) => both((s) => [limb(b, `lowerarm_${s}`, `hand_${s}`, 0.78, 1.02, 0.018, "#5d656c"), limb(b, `calf_${s}`, `foot_${s}`, 0.55, 1, 0.02, "#5d656c"), knee(b, s, 0.018, "#5d656c")]) }],
  [/^hostile/, { suit: "#6d6a5f", stout: 1.16, helm: suitHelm, sleeve: 0.02, fixed: AIR("#8b8676", "#c8752a", 0.17), plates: (b) => [vest(b, "#8b8676", 0.024, 0.2, 0.16), ...both((s) => [shoulder(b, s, 0.028, "#c8752a", 0.42), limb(b, `lowerarm_${s}`, `hand_${s}`, 0.25, 1, 0.022, "#8b8676"), limb(b, `thigh_${s}`, `calf_${s}`, 0.2, 0.78, 0.022, "#8b8676", true), limb(b, `calf_${s}`, `foot_${s}`, 0.3, 1, 0.026, "#8b8676"), knee(b, s, 0.035, "#c8752a")])] }],
  [/^combat-armour/, { suit: "#2e332b", stout: 1.05, sleeve: 0.012, helm: { parts: HELMS.combat, key: "helm-combat", size: 1, back: 0.045 }, fixed: [POUCHES("#343a2c"), { key: "pack-combat", bone: "spine_03", at: [0, 0, 0], parts: [[0, 0, -0.2, 0.26, 0.3, 0.09, "#3c4434"], [0, 0.12, -0.205, 0.2, 0.05, 0.1, DARK]] }],
    plates: (b) => [vest(b, "#3c4434", 0.018, 0.3, 0.16), cuirass(b, "#56604a", 0.042, true), cuirass(b, "#56604a", 0.036, false), ...both((s) => [shoulder(b, s, 0.034, "#56604a", 0.4), limb(b, `lowerarm_${s}`, `hand_${s}`, 0.2, 0.9, 0.018, "#56604a"), limb(b, `thigh_${s}`, `calf_${s}`, 0.18, 0.8, 0.022, "#56604a", true), limb(b, `calf_${s}`, `foot_${s}`, 0.22, 0.95, 0.02, "#56604a"), knee(b, s, 0.036, "#3c4434")])] }],
  [/^battle-dress/, { suit: "#1d2126", stout: 1.18, tall: 1.06, sleeve: 0.035, helm: { parts: HELMS.battle, key: "helm-battle", size: 1.15, back: 0.045 },
    fixed: [{ key: "pack-battle", bone: "spine_03", at: [0, 0.03, 0], parts: [[0, 0, -0.27, 0.4, 0.46, 0.2, "#2a3037"], [0, 0.2, -0.27, 0.44, 0.08, 0.23, "#454e58"], [-0.11, -0.02, -0.385, 0.1, 0.3, 0.06, "#454e58"], [0.11, -0.02, -0.385, 0.1, 0.3, 0.06, "#454e58"], [-0.11, -0.12, -0.42, 0.06, 0.05, 0.02, "#ff8a3c"], [0.11, -0.12, -0.42, 0.06, 0.05, 0.02, "#ff8a3c"]] }],
    plates: (b) => [vest(b, "#2a3037", 0.04, 0.1, 0.17), cuirass(b, "#454e58", 0.085, true), cuirass(b, "#454e58", 0.06, false), ...both((s) => [shoulder(b, s, 0.075, "#454e58", 0.5), limb(b, `upperarm_${s}`, `lowerarm_${s}`, 0.5, 0.88, 0.032, "#2a3037"), limb(b, `lowerarm_${s}`, `hand_${s}`, 0.12, 1, 0.045, "#454e58"),
      limb(b, `thigh_${s}`, `calf_${s}`, 0.2, 0.84, 0.045, "#454e58"), limb(b, `calf_${s}`, `foot_${s}`, 0.18, 1.02, 0.05, "#454e58"), knee(b, s, 0.07, "#2a3037")])] }],
];
export const wornOf = (armour: string | undefined): Worn | undefined => (armour ? WORN.find(([re]) => re.test(armour))?.[1] : undefined);

/** A point of the body on its way to being a plate's: where, its normal, its colour's place, the bones that move it, and how far within each limit it is. */
interface Point { p: B.Vector3; n: B.Vector3; i: readonly number[]; w: readonly number[]; within: number[]; on: number }
const between = (a: Point, b: Point, t: number, l: number): Point => ({ p: B.Vector3.Lerp(a.p, b.p, t), n: B.Vector3.Lerp(a.n, b.n, t).normalize(), ...(t < 0.5 ? { i: a.i, w: a.w } : { i: b.i, w: b.w }), within: a.within.map((x, k) => (k === l ? 0 : x + (b.within[k]! - x) * t)), on: (a.on & b.on) | (1 << l) });
/** The part of a face within a limit: cut there, not at the face's edges. */
function cut(face: Point[], l: number): Point[] {
  return face.flatMap((a, k) => { const b = face[(k + 1) % face.length]!, x = a.within[l]!, y = b.within[l]!; return x >= 0 ? (y >= 0 ? [a] : [a, between(a, b, x / (x - y), l)]) : y >= 0 ? [between(a, b, x / (x - y), l)] : []; });
}

/** The plates of a suit of armour on this body, as one mesh on its bones; null for armour with none. */
export function platesOn(body: B.Mesh, worn: Worn, name: string, material: B.Material): B.Mesh | null {
  const sk = body.skeleton, pos = body.getVerticesData(B.VertexBuffer.PositionKind), nor = body.getVerticesData(B.VertexBuffer.NormalKind), idx = body.getIndices(), bi = body.getVerticesData(B.VertexBuffer.MatricesIndicesKind), bw = body.getVerticesData(B.VertexBuffer.MatricesWeightsKind);
  if (!worn.plates || !sk || !pos || !nor || !idx || !bi || !bw) return null;
  const at = new Map(sk.bones.map((b) => [b.name, boundAt(b)])), joint = (b: string) => at.get(b) ?? B.Vector3.Zero(), front = Math.sign(joint("ball_l").z - joint("foot_l").z) || 1;
  const line = (from: string, to: string) => { const a = joint(from), d = joint(to).subtract(a), len = d.lengthSquared() || 1; return { a, d, t: (x: number, y: number, z: number) => ((x - a.x) * d.x + (y - a.y) * d.y + (z - a.z) * d.z) / len }; };
  const plates = worn.plates({ y: (b) => joint(b).y, along: (f, t) => line(f, t).t, fore: (f, t) => { const { a, d, t: along } = line(f, t); return (x, y, z) => (z - a.z - d.z * along(x, y, z)) * front; } });
  const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [], W: number[] = [], tri: number[] = [];
  const put = (q: Point, off: number, n: B.Vector3, c: B.Color3) => { P.push(q.p.x + q.n.x * off, q.p.y + q.n.y * off, q.p.z + q.n.z * off); N.push(n.x, n.y, n.z); C.push(c.r, c.g, c.b, 1); I.push(...q.i); W.push(...q.w); return P.length / 3 - 1; };
  for (const { bones, limits, out, colour } of plates) {
    const mine = sk.bones.map((b) => bones.test(b.name)), paint = B.Color3.FromHexString(colour).toLinearSpace(), edge = paint.scale(0.6), off = (q: Point) => (typeof out === "number" ? out : out(q.p.x, q.p.y, q.p.z));
    const share = (v: number): number => { let t = 0; for (let k = 0; k < 4; k++) if (mine[bi[v * 4 + k]!]) t += bw[v * 4 + k]!; return t - 0.5; };
    const pointAt = (v: number): Point => {
      const x = pos[v * 3]!, y = pos[v * 3 + 1]!, z = pos[v * 3 + 2]!, i = [0, 1, 2, 3].map((k) => bi[v * 4 + k]!), w = [0, 1, 2, 3].map((k) => bw[v * 4 + k]!);
      return { p: new B.Vector3(x, y, z), n: new B.Vector3(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]), i, w, on: 0, within: [share(v), ...limits.flatMap(([f, lo, hi]) => { const m = f(x, y, z); return [m - lo, hi - m]; })] };
    };
    const seen = new Map<number, Point>(), point = (v: number) => { let q = seen.get(v); if (!q) seen.set(v, q = pointAt(v)); return q; };
    for (let t = 0; t < idx.length; t += 3) {
      if (share(idx[t]!) < 0 && share(idx[t + 1]!) < 0 && share(idx[t + 2]!) < 0) continue;
      let face = [point(idx[t]!), point(idx[t + 1]!), point(idx[t + 2]!)];
      for (let l = 0; l < face[0]?.within.length!; l++) { if (face.every((q) => q.within[l]! < 0)) { face = []; break; } face = cut(face, l); if (face.length < 3) { face = []; break; } }
      if (!face.length) continue;
      const top = face.map((q) => put(q, off(q), q.n, paint));
      for (let k = 2; k < top.length; k++) tri.push(top[0]!, top[k - 1]!, top[k]!);
      // Its edge, down to the body, wherever it was cut.
      face.forEach((a, k) => {
        const b = face[(k + 1) % face.length]!;
        if (!(a.on & b.on)) return;
        const n = B.Vector3.Cross(b.p.subtract(a.p), a.n).normalize(), q = [put(a, off(a), n, edge), put(b, off(b), n, edge), put(b, -0.004, n, edge), put(a, -0.004, n, edge)] as const;
        tri.push(q[0], q[2], q[1], q[0], q[3], q[2]);
      });
    }
  }
  if (!tri.length) return null;
  const m = new B.Mesh(name, body.getScene()), data = new B.VertexData();
  data.positions = P; data.normals = N; data.colors = C; data.matricesIndices = I; data.matricesWeights = W; data.indices = tri;
  data.applyToMesh(m);
  m.parent = body.parent; m.position.copyFrom(body.position); m.scaling.copyFrom(body.scaling); m.rotationQuaternion = body.rotationQuaternion?.clone() ?? null; m.rotation.copyFrom(body.rotation);
  // Wound as the body is, which is the other way about from what is made here.
  m.skeleton = sk; m.material = material; m.sideOrientation = (body.material as B.Material | null)?.sideOrientation ?? body.sideOrientation; m.isPickable = false; m.receiveShadows = true; m.alwaysSelectAsActiveMesh = body.alwaysSelectAsActiveMesh;
  return m;
}
