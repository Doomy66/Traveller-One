import { ease } from "../shared/easing";
import * as B from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import type { Look, Shape } from "../shared/looks";
import { clothNormals, drape, paintTrim, partOf } from "./coverall";

/**
 * Crew figures from Quaternius's Universal Base Characters and Universal
 * Animation Library (both CC0, public/assets/crew): one of the two bodies,
 * seated (the library's seated animations), in a uniform painted over the
 * body's texture, with hair. Used by the bridge (crew in their chairs) and
 * the terminal (portraits). The packs load once per scene and are shared by
 * every figure; painted textures are shared by figures that look the same.
 */

const DIR = "assets/crew/";
const BODY_FILE = { Male: "Superhero_Male_FullBody.gltf", Female: "Superhero_Female_FullBody.gltf" };
const SKIN_FILE = {
  Male: { Dark: "T_Superhero_Male_Dark.png", Light: "T_Superhero_Male_Light.png" },
  Female: { Dark: "T_Superhero_Female_Dark_BaseColor.png", Light: "T_Superhero_Female_Light_BaseColor.png" },
};
const HAIRS = ["Hair_SimpleParted", "Hair_Buzzed", "Hair_Long", "Hair_Buns", "Hair_BuzzedFemale", "Hair_Beard"];

/**
 * Aslan and Vargr heads, from animal models (CC BY / CC BY-NC: LICENSE-heads.txt), their fur softened to the crew's
 * painted look (scripts/heads). The lion's is the head as the animal holds it, on the body's Head bone (the head
 * joint at the origin), its neck and mane curled down behind to the shoulders; the lioness's and wolf's are head and
 * neck, the neck bent upright, on the neck bone (the neck's base at the origin). Muzzle along +Z, up +Y; each at this
 * offset (metres), tilt (radians, nose down positive) and scale, set so the eyes are level with a human's; `female`
 * overrides them on the female body (narrower in the shoulders and neck). The body's own head goes (and its neck, for
 * those on the neck bone).
 */
export const HEADS: Record<"lion" | "lioness" | "wolf", HeadFit & { file: string; bone: string; female?: Partial<HeadFit> }> = {
  lion: { file: "Head_Lion.glb", bone: "Head", at: [0, 0.06, 0], tilt: 0, yaw: -0.2, scale: 1.05 },
  lioness: { file: "Head_Lioness.glb", bone: "neck_01", at: [0, -0.01, -0.03], tilt: 0.1, yaw: 0, scale: 0.78 },
  wolf: { file: "Head_Wolf.glb", bone: "neck_01", at: [0, -0.055, -0.035], tilt: 0, yaw: 0, scale: 0.88,
    female: { at: [0, -0.055, 0.015], scale: 0.78 } },
};
interface HeadFit { at: readonly [number, number, number]; tilt: number; yaw: number; scale: number }

export interface Figure {
  /** The figure's root: parent it where it should be. */
  root: B.TransformNode;
  meshes: B.AbstractMesh[];
  /** Bones by name (pelvis, Head...). */
  bones: Map<string, B.TransformNode>;
  pose: B.AnimationGroup;
  dispose(): void;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
}

/** The average colour of a skin texture's skin (its warm pixels: not the grey underwear, which the uniform covers). */
function skinAverage(d: Uint8ClampedArray): [number, number, number] {
  let r = 0, g = 0, b = 0, n = 0;
  for (let p = 0; p < d.length; p += 64) {
    if (d[p]! < d[p + 2]! + 30) continue;
    r += d[p]!; g += d[p + 1]!; b += d[p + 2]!; n++;
  }
  return n ? [r / n, g / n, b / n] : [170, 118, 82];
}

/**
 * The bones a build thickens, each with the bone its length runs to and which of the shape's widths it takes: the
 * shoulders are the collarbones and the top of the chest (the trapezius and the deltoids' roots). The head, neck,
 * hands and feet keep their size.
 */
const BUILD_AXES: Readonly<Record<string, readonly [string, "torso" | "shoulders" | "arms" | "legs"]>> = {
  pelvis: ["spine_01", "torso"], spine_01: ["spine_02", "torso"], spine_02: ["spine_03", "torso"], spine_03: ["neck_01", "shoulders"],
  clavicle_l: ["upperarm_l", "shoulders"], upperarm_l: ["lowerarm_l", "arms"], lowerarm_l: ["hand_l", "arms"],
  clavicle_r: ["upperarm_r", "shoulders"], upperarm_r: ["lowerarm_r", "arms"], lowerarm_r: ["hand_r", "arms"],
  thigh_l: ["calf_l", "legs"], calf_l: ["foot_l", "legs"], thigh_r: ["calf_r", "legs"], calf_r: ["foot_r", "legs"],
};

/** Where a bone lies as the body was bound to it, in the space its points are in. */
export const boundAt = (b: B.Bone): B.Vector3 => b.getAbsoluteInverseBindMatrix().clone().invert().getTranslation();

/**
 * A body made broader or slighter (looks.ts shapeOf): every vertex the torso, arms or legs move pushed out from (or
 * drawn in to) the line of its bone, by that part's width, blended by the bones' weights so the joints stay ease.
 * Worked on the body as it was bound to its bones, on a copy of the shared geometry, before any pose.
 */
function reshape(mesh: B.Mesh, skeleton: B.Skeleton, shape: Shape): void {
  if (shape.torso === 1 && shape.shoulders === 1 && shape.arms === 1 && shape.legs === 1) return;
  // Where each bone lies at bind, in the space the vertices are in: the inverse of its inverse bind matrix.
  const byName = new Map(skeleton.bones.map((b) => [b.name, b]));
  const at = boundAt;
  const axes = skeleton.bones.map((b) => {
    const a = BUILD_AXES[b.name], to = a && byName.get(a[0]);
    if (!a || !to) return null;
    const p = at(b), d = at(to).subtract(p), len = d.length();
    return len < 1e-6 ? null : { p, d: d.scale(1 / len), k: shape[a[1]] };
  });
  mesh.makeGeometryUnique();
  const pos = mesh.getVerticesData(B.VertexBuffer.PositionKind)!;
  const bi = mesh.getVerticesData(B.VertexBuffer.MatricesIndicesKind)!, bw = mesh.getVerticesData(B.VertexBuffer.MatricesWeightsKind)!;
  const v = new B.Vector3(), out = new B.Vector3();
  for (let i = 0; i < pos.length / 3; i++) {
    v.set(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
    out.setAll(0);
    let total = 0;
    for (let k = 0; k < 4; k++) {
      const w = bw[i * 4 + k]!;
      if (!w) continue;
      total += w;
      const a = axes[bi[i * 4 + k]!];
      if (!a) { out.addInPlace(v.scale(w)); continue; }
      // The nearest point on the bone's line, and the vertex's distance from it scaled.
      const foot = a.p.add(a.d.scale(B.Vector3.Dot(v.subtract(a.p), a.d)));
      out.addInPlace(foot.add(v.subtract(foot).scale(a.k)).scale(w));
    }
    if (total > 0) { pos[i * 3] = out.x / total; pos[i * 3 + 1] = out.y / total; pos[i * 3 + 2] = out.z / total; }
  }
  // Set afresh, as in moveVertices: updated in place, it changed here and not on the screen (12 to 27 December 2026).
  mesh.setVerticesData(B.VertexBuffer.PositionKind, pos);
  mesh.refreshBoundingInfo();
}

/**
 * A lioness's neck made slimmer (the user's wish, 2026-11-27): the model's is a lioness's own, about twice a woman's
 * width. In the head's frame (the neck's base at the origin, up +Y, muzzle +Z), the neck runs up behind the jaw to about
 * 0.17, its lower part in the collar: narrowed by 40% across where it shows under the jaw, by 20% at its foot (the user's
 * wish: narrower there too, not as much), easing back to full width at the jaw; front to back, three-tenths as much. The
 * muzzle and lower jaw, further forward, are left alone. Done once, on the loaded model every lioness shares.
 */
function slimNeck(c: B.AssetContainer): void {
  const base = 0.0, mid = 0.1, jaw = 0.17, centreZ = 0.05, most = 0.4, foot = 0.2;
  moveVertices(c, (x, y, z) => {
    if (y >= jaw) return null;
    // How much narrower: the foot's amount up to the neck's base, rising to the most under the jaw, then nothing at it.
    const amount = y >= mid ? most * ease((jaw - y) / (jaw - mid))
      : y > base ? foot + (most - foot) * ease((y - base) / (mid - base)) : foot;
    // The lower jaw reaches down into the neck's height, further forward: left as it is.
    const k = amount * Math.min(1, Math.max(0, (0.24 - z) / 0.08));
    return [x * (1 - k), y, centreZ + (z - centreZ) * (1 - 0.3 * k)];
  });
}

/** A loaded model's shape changed: `move` gives where each point goes, or null to leave it. */
function moveVertices(c: B.AssetContainer, move: (x: number, y: number, z: number) => [number, number, number] | null): void {
  for (const m of c.meshes) {
    const pos = m.getVerticesData(B.VertexBuffer.PositionKind);
    if (!pos || !(m instanceof B.Mesh)) continue;
    for (let i = 0; i < pos.length; i += 3) {
      const to = move(pos[i]!, pos[i + 1]!, pos[i + 2]!);
      if (to) for (let k = 0; k < 3; k++) pos[i + k] = to[k]!;
    }
    // Set afresh: the model's buffer can't be updated in place (it would change here and not on the screen).
    m.setVerticesData(B.VertexBuffer.PositionKind, pos);
    m.refreshBoundingInfo();
  }
}

/**
 * A lion's throat ruff drawn back (2026-11-29, the user's: it merged badly with the chest). The model's ruff, below and
 * to the side of the jaw, stood forward of the chest as a flap, and its lower edge cut through the chest in slivers. In
 * the head's frame (the head joint at the origin, up +Y, muzzle +Z), everything below 0.1 under the joint and in front
 * of it is drawn back towards it, more the lower it hangs: by 65% from 0.22 down, so the ruff lies against the chest.
 * Done once, on the loaded model every lion shares.
 */
function tuckRuff(c: B.AssetContainer): void {
  const top = -0.1, depth = 0.12, most = 0.65;
  moveVertices(c, (x, y, z) => (y >= top || z <= 0 ? null : [x, y, z * (1 - most * Math.min(1, (top - y) / depth))]));
}

/**
 * A lion's mane closed at the back of his right shoulder (12 December 2026, the user's: "the rear right of his hair
 * doesn't meet up with his body ... you can see through it"). The model's mane hangs to 0.2 below the head joint all
 * round, but for a notch on that side, 0.15 wide and reaching up to 0.02 below the joint: from behind his right
 * shoulder the eye went up through it into the hollow head, to the inside of the face. The notch is found on the
 * mane's lower rim (the longest open edge of the model: the stretch round its highest point, down to the mane's own
 * depth either side) and filled with a panel between its two sides, and over that the mane of his other side, mirrored.
 * Done once, on the loaded model every lion shares.
 */
function closeMane(c: B.AssetContainer): void {
  const LEVEL = -0.2;
  for (const m of c.meshes) {
    const pos = m.getVerticesData(B.VertexBuffer.PositionKind), idx = m.getIndices();
    if (!pos || !idx || !(m instanceof B.Mesh)) continue;
    // The same point is several vertices where the texture is cut: one id for each place.
    const ids = new Map<string, number>(), vid: number[] = [], first: number[] = [];
    for (let i = 0; i < pos.length / 3; i++) {
      const k = `${Math.round(pos[i * 3]! * 2000)},${Math.round(pos[i * 3 + 1]! * 2000)},${Math.round(pos[i * 3 + 2]! * 2000)}`;
      let id = ids.get(k);
      if (id === undefined) { id = ids.size; ids.set(k, id); first.push(i); }
      vid.push(id);
    }
    const at = (id: number) => new B.Vector3(pos[first[id]! * 3]!, pos[first[id]! * 3 + 1]!, pos[first[id]! * 3 + 2]!);
    // Open edges: used by one triangle only. Each kept the way its triangle runs, so they chain into loops.
    const uses = new Map<string, number>();
    const edge = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
    const sides = (f: (a: number, b: number) => void) => {
      for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
        const a = vid[idx[t + e]!]!, b = vid[idx[t + ((e + 1) % 3)]!]!;
        if (a !== b) f(a, b);
      }
    };
    sides((a, b) => uses.set(edge(a, b), (uses.get(edge(a, b)) ?? 0) + 1));
    const next = new Map<number, number>();
    sides((a, b) => { if (uses.get(edge(a, b)) === 1) next.set(a, b); });
    // The rim: the open loop that reaches furthest across.
    let rim: number[] = [], span = 0;
    const seen = new Set<number>();
    for (const start of next.keys()) {
      if (seen.has(start)) continue;
      const loop: number[] = [];
      for (let v: number | undefined = start; v !== undefined && !seen.has(v); v = next.get(v)) { seen.add(v); loop.push(v); }
      const lo = new B.Vector3(Infinity, Infinity, Infinity), hi = lo.scale(-1);
      for (const v of loop) { lo.minimizeInPlace(at(v)); hi.maximizeInPlace(at(v)); }
      const s = hi.subtract(lo).length();
      if (s > span) { span = s; rim = loop; }
    }
    if (rim.length < 12) continue;
    // The notch: from the rim's highest point, each way down to the mane's own depth.
    const y = (k: number) => at(rim[((k % rim.length) + rim.length) % rim.length]!).y;
    let top = 0;
    for (let k = 1; k < rim.length; k++) if (y(k) > y(top)) top = k;
    if (y(top) < LEVEL + 0.05) continue;
    const chain = (step: number) => {
      const out = [rim[top]!];
      for (let k = top + step, n = 0; n < rim.length / 2 && y(k - step) > LEVEL; k += step, n++) out.push(rim[((k % rim.length) + rim.length) % rim.length]!);
      return out;
    };
    const a = chain(1), b = chain(-1);
    // Zipped together from the top down, a triangle to whichever side's next point is the higher.
    const tris: number[] = [];
    for (let i = 0, j = 0; i < a.length - 1 || j < b.length - 1;) {
      const stepA = j >= b.length - 1 || (i < a.length - 1 && at(a[i + 1]!).y >= at(b[j + 1]!).y);
      const p = a[i]!, q = b[j]!, r = stepA ? a[++i]! : b[++j]!;
      if (p !== q && p !== r && q !== r) tris.push(p, q, r);
    }
    if (!tris.length) continue;
    // Its colours: the mane's at the same place on his other side, where it is whole (the vertex nearest each point's
    // mirror image about the mane's middle, `mid` below). The notch's own edge is the edge of the texture too, and
    // plain brown.
    const donor = (id: number) => {
      const p = at(id), mx = 2 * mid - p.x;
      let best = 0, least = Infinity;
      for (let i = 0; i < pos.length / 3; i++) {
        const d = (pos[i * 3]! - mx) ** 2 + (pos[i * 3 + 1]! - p.y) ** 2 + (pos[i * 3 + 2]! - p.z) ** 2;
        if (d < least) { least = d; best = i; }
      }
      return best;
    };
    // Which way round the model's triangles run, by its own normals; the panel's face outwards, from the head's middle.
    const nor = m.getVerticesData(B.VertexBuffer.NormalKind);
    let turn = 0;
    if (nor) for (let t = 0; t < idx.length; t += 3) {
      const [i0, i1, i2] = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
      const p0 = new B.Vector3(pos[i0 * 3]!, pos[i0 * 3 + 1]!, pos[i0 * 3 + 2]!), p1 = new B.Vector3(pos[i1 * 3]!, pos[i1 * 3 + 1]!, pos[i1 * 3 + 2]!), p2 = new B.Vector3(pos[i2 * 3]!, pos[i2 * 3 + 1]!, pos[i2 * 3 + 2]!);
      turn += B.Vector3.Dot(B.Vector3.Cross(p1.subtract(p0), p2.subtract(p0)), new B.Vector3(nor[i0 * 3]!, nor[i0 * 3 + 1]!, nor[i0 * 3 + 2]!));
    }
    const middle = m.getBoundingInfo().boundingBox.center;
    const used = [...new Set(tris)], slot = new Map(used.map((id, k) => [id, pos.length / 3 + k] as const));
    const normals = new Map(used.map((id) => [id, new B.Vector3()] as const));
    const added: number[] = [];
    for (let t = 0; t < tris.length; t += 3) {
      const [p, q, r] = [tris[t]!, tris[t + 1]!, tris[t + 2]!];
      const n = B.Vector3.Cross(at(q).subtract(at(p)), at(r).subtract(at(p)));
      const out = B.Vector3.Dot(n, at(p).subtract(middle)) >= 0;
      for (const v of [p, q, r]) normals.get(v)!.addInPlace(out ? n : n.scale(-1));
      // Outward by the model's own winding (turn's sign).
      const asIs = out === turn >= 0;
      added.push(slot.get(p)!, slot.get(asIs ? q : r)!, slot.get(asIs ? r : q)!);
    }
    // Over the panel, the mane itself: his other side's, where it is whole, mirrored into the notch (every triangle
    // there whose mirror image falls in the notch seen from the side, or within 0.02 of it), a hair smaller so its
    // edges lie under the mane round the notch. The panel stays beneath, to close what the two sides' differences leave.
    const outline = [...b].reverse().concat(a.slice(1)).map((v) => at(v)).map((p) => [p.z, p.y] as const);
    const inNotch = (z: number, yy: number) => {
      let inside = false, near = Infinity;
      for (let k = 0, j = outline.length - 1; k < outline.length; j = k++) {
        const [z1, y1] = outline[k]!, [z2, y2] = outline[j]!;
        if ((y1 > yy) !== (y2 > yy) && z < ((z2 - z1) * (yy - y1)) / (y2 - y1) + z1) inside = !inside;
        const len = (z2 - z1) ** 2 + (y2 - y1) ** 2, u = len ? Math.max(0, Math.min(1, ((z - z1) * (z2 - z1) + (yy - y1) * (y2 - y1)) / len)) : 0;
        near = Math.min(near, Math.hypot(z - z1 - u * (z2 - z1), yy - y1 - u * (y2 - y1)));
      }
      return inside || near < 0.02;
    };
    // The mane's middle is not the model's (the head is modelled a little to one side): half way between its two
    // flanks, at the notch's top, where both are whole.
    const zs = outline.map((o) => o[0]), topY = at(rim[top]!).y, zLow = Math.min(...zs), zHigh = Math.max(...zs);
    let left = Infinity, right = -Infinity;
    for (let i = 0; i < pos.length / 3; i++) {
      if (Math.abs(pos[i * 3 + 1]! - topY) > 0.03 || pos[i * 3 + 2]! < zLow || pos[i * 3 + 2]! > zHigh) continue;
      left = Math.min(left, pos[i * 3]!);
      right = Math.max(right, pos[i * 3]!);
    }
    const mid = (left + right) / 2;
    if (!Number.isFinite(mid)) continue; // no mane both sides of the notch's top: not the head this was made for
    const side = Math.sign(at(rim[top]!).x - mid) || -1; // the notch's side: the other is mirrored into it
    const copies = new Map<number, number>(), mirrored: number[] = [];
    const count = pos.length / 3 + used.length;
    for (let t = 0; t < idx.length; t += 3) {
      const tri = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
      if (tri.some((i) => (pos[i * 3]! - mid) * side > -0.03)) continue;
      if (!inNotch(tri.reduce((s, i) => s + pos[i * 3 + 2]!, 0) / 3, tri.reduce((s, i) => s + pos[i * 3 + 1]!, 0) / 3)) continue;
      for (const i of tri) if (!copies.has(i)) copies.set(i, count + copies.size);
      mirrored.push(copies.get(tri[0]!)!, copies.get(tri[2]!)!, copies.get(tri[1]!)!);
    }
    const TUCK = 0.985, PANEL = 0.94;
    // Each kind of vertex data, the new points' taken from their donors; their places and normals their own.
    // (All read before any is set: once one kind is longer, the others are read to its length, past their ends.)
    const kinds = m.getVerticesDataKinds().map((kind) => ({ kind, data: Array.from(m.getVerticesData(kind)!), size: m.getVertexBuffer(kind)!.getSize() }));
    const donors = new Map(used.map((id) => [id, donor(id)] as const));
    for (const { kind, data, size } of kinds) {
      const all = data.slice();
      for (const id of used) {
        const from = donors.get(id)!;
        // Its normal: the panel's own and the other side's, mirrored, in equal parts, so it is lit as the mane there is.
        // (Drawn in a little, to lie under the mirrored mane.)
        const own = kind === B.VertexBuffer.PositionKind ? new B.Vector3(mid + (at(id).x - mid) * PANEL, at(id).y, at(id).z * PANEL)
          : kind === B.VertexBuffer.NormalKind ? normals.get(id)!.normalize().add(new B.Vector3(-data[from * 3]!, data[from * 3 + 1]!, data[from * 3 + 2]!)).normalize()
          : null;
        if (own) all.push(own.x, own.y, own.z);
        else for (let k = 0; k < size; k++) all.push(data[from * size + k]!);
      }
      for (const i of copies.keys()) {
        for (let k = 0; k < size; k++) all.push(data[i * size + k]!);
        // Mirrored: its place and its normal (and a tangent, whose handedness turns with it).
        const o = all.length - size;
        if (kind === B.VertexBuffer.PositionKind) { all[o] = mid + (mid - all[o]!) * TUCK; all[o + 2] = all[o + 2]! * TUCK; }
        else if (kind === B.VertexBuffer.NormalKind) all[o] = -all[o]!;
        else if (kind === B.VertexBuffer.TangentKind) { all[o] = -all[o]!; all[o + 3] = -all[o + 3]!; }
      }
      m.setVerticesData(kind, all);
    }
    m.setIndices([...idx, ...added, ...mirrored]);
    m.refreshBoundingInfo();
  }
}

export class Figures {
  private bodies = new Map<string, B.AssetContainer>();
  private hairs = new Map<string, B.AssetContainer>();
  private heads = new Map<string, Promise<B.AssetContainer>>();
  private anims: B.AssetContainer | null = null;
  private textures = new Map<string, { tex: Promise<B.Texture>; users: number }>();
  private images = new Map<string, Promise<HTMLImageElement>>();
  private loaded: Promise<void> | null = null;

  constructor(private scene: B.Scene) {}

  /** Each body's normal map, flat under the suit (coverall.ts), shared by everyone with that body. */
  private normals = new Map<string, B.Texture>();

  load(): Promise<void> {
    this.loaded ??= (async () => {
      const load = (f: string) => B.LoadAssetContainerAsync(DIR + f, this.scene);
      const [male, female, anims, ...hairs] = await Promise.all([
        load(BODY_FILE.Male), load(BODY_FILE.Female), load("Seated_Animations.glb"), ...HAIRS.map((h) => load(`${h}.gltf`)),
      ]);
      this.bodies.set("Male", male!);
      this.bodies.set("Female", female!);
      this.anims = anims!;
      // Their coveralls (coverall.ts): the body under the suit draped, and its muscles taken out of the normal map.
      await Promise.all((["Male", "Female"] as const).map(async (which) => {
        const c = this.bodies.get(which)!, mesh = c.meshes.find((m): m is B.Mesh => m instanceof B.Mesh && /Superhero/.test(m.material?.name ?? ""))!;
        drape(mesh, c.skeletons[0]!);
        this.normals.set(which, clothNormals(this.scene, await loadImage(`${DIR}T_Superhero_${which}_Normal.png`), mesh, c.skeletons[0]!));
      }));
      HAIRS.forEach((h, i) => this.hairs.set(h, hairs[i]!));
    })();
    return this.loaded;
  }

  private coats = new Map<string, B.PBRMaterial>();
  /**
   * A coat's material (looks.ts VARGR_COATS, ASLAN_COATS): the head's own with Vargr_Coat_<coat>.jpg, or
   * Aslan_<Lion|Lioness>_Coat_<coat>.jpg, for its colour.
   */
  private coatMaterial(base: B.PBRMaterial, kind: keyof typeof HEADS, coat: string): B.PBRMaterial {
    const file = kind === "wolf" ? `Vargr_Coat_${coat}.jpg` : `Aslan_${kind === "lion" ? "Lion" : "Lioness"}_Coat_${coat}.jpg`;
    let m = this.coats.get(file);
    if (!m) {
      m = base.clone(`coat-${kind}-${coat}`);
      // glTF's own textures aren't flipped; this one is laid on the same UVs.
      m.albedoTexture = new B.Texture(DIR + file, this.scene, false, false);
      this.coats.set(file, m);
    }
    return m;
  }

  /** An animal head's model, loaded once. */
  private headOf(kind: keyof typeof HEADS): Promise<B.AssetContainer> {
    let h = this.heads.get(kind);
    if (!h) {
      h = B.LoadAssetContainerAsync(DIR + HEADS[kind].file, this.scene).then((c) => {
        if (kind === "lioness") slimNeck(c);
        if (kind === "lion") { closeMane(c); tuckRuff(c); }
        return c;
      });
      this.heads.set(kind, h);
    }
    return h;
  }

  /**
   * The body texture with a uniform painted on: every triangle the torso,
   * arms or legs move takes the uniform's colour, the feet are boots; head,
   * neck and hands keep their skin, tinted.
   */
  private uniformTexture(look: Look, mesh: B.Mesh, skeleton: B.Skeleton): { key: string; tex: Promise<B.Texture> } {
    const key = `${look.body}|${look.skin}|${look.skinTint}|${look.uniform}|${look.fur ?? ""}`;
    const held = this.textures.get(key);
    if (held) { held.users++; return { key, tex: held.tex }; }
    const tex = (async () => {
      const size = 1024;
      const t = new B.DynamicTexture(`uniform-${key}`, { width: size, height: size }, this.scene, true);
      const ctx = t.getContext() as unknown as CanvasRenderingContext2D;
      const url = DIR + SKIN_FILE[look.body][look.skin];
      if (!this.images.has(url)) this.images.set(url, loadImage(url));
      ctx.drawImage(await this.images.get(url)!, 0, 0, size, size);
      // The skin recoloured to the person's tone: each pixel scaled by the tone over the texture's average skin, so
      // the shading and detail stay and the skin can come out paler or darker than the texture (white: left as is).
      // (Worked on a canvas kept on the CPU: reading pixels back from a GPU canvas stalls a small graphics card for seconds.)
      if (look.skinTint.toLowerCase() !== "#ffffff") {
        const cpu = document.createElement("canvas");
        cpu.width = cpu.height = size;
        const cc = cpu.getContext("2d", { willReadFrequently: true })!;
        cc.drawImage(await this.images.get(url)!, 0, 0, size, size);
        const img = cc.getImageData(0, 0, size, size), d = img.data;
        const avg = skinAverage(d), tone = [1, 3, 5].map((i) => parseInt(look.skinTint.slice(i, i + 2), 16));
        const k = tone.map((c, i) => c / avg[i]!);
        for (let p = 0; p < d.length; p += 4) { d[p] = Math.min(255, d[p]! * k[0]!); d[p + 1] = Math.min(255, d[p + 1]! * k[1]!); d[p + 2] = Math.min(255, d[p + 2]! * k[2]!); }
        cc.putImageData(img, 0, 0);
        ctx.drawImage(cpu, 0, 0);
      }
      const uv = mesh.getVerticesData(B.VertexBuffer.UVKind)!;
      const bi = mesh.getVerticesData(B.VertexBuffer.MatricesIndicesKind)!;
      const bw = mesh.getVerticesData(B.VertexBuffer.MatricesWeightsKind)!;
      const idx = mesh.getIndices()!;
      const parts = new Map<number, string>();
      const part = (v: number) => {
        let x = parts.get(v);
        if (x) return x;
        let best = 0;
        for (let k = 1; k < 4; k++) if (bw[v * 4 + k]! > bw[v * 4 + best]!) best = k;
        x = partOf(skeleton.bones[bi[v * 4 + best]!]?.name ?? "");
        parts.set(v, x);
        return x;
      };
      // Painted on a layer of their own, then laid on slightly blurred so the edges (the collar, the cuffs) aren't jagged.
      const layer = document.createElement("canvas");
      layer.width = layer.height = size;
      const lc = layer.getContext("2d")!;
      // Fur (an Aslan's or a Vargr's) painted over the skin, flat like the uniform.
      for (const [what, fill] of [["uniform", look.uniform], ["boots", "#16181c"], ...(look.fur ? [["skin", look.fur] as const] : [])] as const) {
        lc.fillStyle = fill;
        lc.strokeStyle = fill;
        lc.lineWidth = 2;
        lc.beginPath();
        for (let i = 0; i < idx.length; i += 3) {
          const a = idx[i]!, b = idx[i + 1]!, c = idx[i + 2]!;
          if ([a, b, c].filter((v) => part(v) === what).length < 2) continue;
          lc.moveTo(uv[a * 2]! * size, uv[a * 2 + 1]! * size);
          lc.lineTo(uv[b * 2]! * size, uv[b * 2 + 1]! * size);
          lc.lineTo(uv[c * 2]! * size, uv[c * 2 + 1]! * size);
          // Not closePath: it takes longer for each triangle already there (coverall.ts patch).
          lc.lineTo(uv[a * 2]! * size, uv[a * 2 + 1]! * size);
        }
        lc.fill();
        lc.stroke();
      }
      ctx.filter = "blur(1.2px)";
      ctx.drawImage(layer, 0, 0);
      ctx.filter = "none";
      paintTrim(ctx, size, mesh, skeleton, look.uniform);
      t.update(false);
      t.wrapU = t.wrapV = B.Texture.CLAMP_ADDRESSMODE;
      return t as B.Texture;
    })();
    this.textures.set(key, { tex, users: 1 });
    return { key, tex };
  }

  private release(key: string): void {
    const held = this.textures.get(key);
    if (!held || --held.users > 0) return;
    this.textures.delete(key);
    void held.tex.then((t) => t.dispose());
  }

  /**
   * A figure with this look, seated in `animation` at frame `offset` (looping).
   * `still` holds it at that frame for good, and fixes the pose into its meshes: they are then
   * plain meshes, not skinned ones, so the GPU no longer bends every vertex to the bones in
   * every pass of every frame for a figure that never moves. It looks the same.
   * `adjust` may move the bones once the pose is set (and before it is fixed); it is given the bones' turns and places at rest.
   */
  async build(
    look: Look, name: string, animation = "Driving_Loop", offset = 0, still = false,
    adjust?: (bones: Map<string, B.TransformNode>, root: B.TransformNode, rest: Map<string, B.Quaternion>, restAt: Map<string, B.Vector3>) => void,
  ): Promise<Figure> {
    await this.load();
    const src = this.bodies.get(look.body)!;
    const inst = src.instantiateModelsToScene((n) => n, true);
    const root = inst.rootNodes[0] as B.TransformNode;
    root.name = name;
    // Not seen, stood at the middle of the world, until it is all there and somebody has placed it.
    root.setEnabled(false);
    const bones = new Map(root.getDescendants(false).map((n) => [n.name, n as B.TransformNode]));
    const skeleton = inst.skeletons[0]!;
    // The bones go to the GPU as plain values, not as a texture rewritten every frame, and from the start: a mesh
    // drawn before this is set keeps looking for the texture and comes out as rubbish (an Aslan's body did, its head
    // being fetched while the body was already on screen). On the T600 the texture went with frames held for two
    // seconds at a time once the crew moved (three runs of four, 12 December 2026); with plain values, none.
    skeleton.useTextureToStoreBoneMatrices = false;
    const meshes: B.AbstractMesh[] = [];
    const hairColour = B.Color3.FromHexString(look.hairColour).toLinearSpace();
    let texKey = "";
    // The materials wearing the shared painted texture: it is taken off them before they go (release() disposes it).
    const painted: B.PBRMaterial[] = [];
    for (const m of root.getChildMeshes(false)) {
      meshes.push(m);
      m.isPickable = false;
      m.receiveShadows = true;
      const mat = m.material as B.PBRMaterial | null;
      if (!mat) continue;
      // The cloned material's own albedo (a clone of the pack's) is disposed as it is replaced, or it is left behind.
      if (/Hair/.test(mat.name)) {
        mat.albedoTexture?.dispose();
        mat.albedoTexture = null;
        mat.albedoColor = hairColour;
      } else if (/Superhero/.test(mat.name)) {
        const u = this.uniformTexture(look, m as B.Mesh, skeleton);
        texKey = u.key;
        mat.albedoTexture?.dispose();
        mat.albedoTexture = await u.tex;
        mat.bumpTexture?.dispose();
        mat.bumpTexture = this.normals.get(look.body)!;
        painted.push(mat);
        // Their build: broader or slighter in the torso, arms and legs.
        if (look.shape && m instanceof B.Mesh) reshape(m, skeleton, look.shape);
      }
    }
    // Their height: the whole figure scaled (the hair below with it; an animal head rides its bone).
    const tall = look.shape?.height ?? 1;
    if (tall !== 1) root.scaling.scaleInPlace(tall);
    // Hair, in the rest pose, then fixed to the head so it moves with it.
    const head = bones.get("Head")!;
    if (look.head) await this.animalHead(look.head, name, bones.get(HEADS[look.head].bone)!, skeleton, meshes, look.coat, look.body);
    const beardColour = look.beardColour ? B.Color3.FromHexString(look.beardColour).toLinearSpace() : hairColour;
    for (const h of look.head ? [] : [look.hair, ...(look.beard ? ["Hair_Beard"] : [])]) {
      const hi = this.hairs.get(h)!.instantiateModelsToScene((n) => `${n}-${name}`, true);
      const hroot = hi.rootNodes[0] as B.TransformNode;
      hroot.parent = root.parent;
      if (tall !== 1) hroot.scaling.scaleInPlace(tall);
      for (const n of [root, ...root.getDescendants(false)]) (n as B.TransformNode).computeWorldMatrix?.(true);
      for (const m of hroot.getChildMeshes(false)) {
        m.computeWorldMatrix(true);
        m.setParent(head);
        m.isPickable = false;
        const mat = m.material as B.PBRMaterial | null;
        if (mat) { mat.albedoTexture?.dispose(); mat.albedoTexture = null; mat.albedoColor = h === "Hair_Beard" ? beardColour : hairColour; }
        meshes.push(m);
      }
      hroot.dispose(true);
    }
    root.setEnabled(true);
    // How each bone is turned before any pose: the hands' are open.
    const rest = new Map<string, B.Quaternion>();
    const restAt = new Map([...bones].map(([n, b]) => [n, b.position.clone()]));
    for (const [n, b] of bones) if (b.rotationQuaternion) rest.set(n, b.rotationQuaternion.clone());
    const pose = this.anims!.animationGroups.find((a) => a.name === animation)!
      .clone(`${animation}-${name}`, (t) => bones.get((t as B.Node).name) ?? null);
    pose.start(true, 1, pose.from, pose.to);
    pose.goToFrame(pose.from + (offset % Math.max(1, pose.to - pose.from)));
    // A narrower frame (looks.ts: the slighter shoulders): the collarbones shortened, which brings the arms in. Never
    // lengthened past the model's own: that pulled the arms out and stretched the armpits thin; broad shoulders are
    // bulk (reshape), not a longer collarbone. The poses key every bone's place, so it is done on the pose as set, and
    // the pose held there (every figure is held still in its pose: the bridge's crew and the portraits).
    const frame = look.shape ? Math.min(1, 1 - (1 - look.shape.shoulders) * 0.5) : 1;
    if (Math.abs(frame - 1) > 1e-3) {
      pose.pause();
      for (const side of ["l", "r"]) bones.get(`upperarm_${side}`)?.position.scaleInPlace(frame);
    }
    if (adjust) {
      // Held from here on: a running pose would put the bones back.
      pose.pause();
      adjust(bones, root, rest, restAt);
    }
    if (still) {
      pose.pause();
      // The bones as posed, then each skinned mesh's vertices moved to where the bones put them
      // (on a copy of the geometry: the packs' own is shared by every figure).
      for (const n of [root, ...root.getDescendants(false)]) (n as B.TransformNode).computeWorldMatrix?.(true);
      skeleton.prepare(true);
      for (const m of meshes) {
        if (!(m instanceof B.Mesh) || m.skeleton !== skeleton) continue;
        m.makeGeometryUnique();
        m.applySkeleton(skeleton);
        m.skeleton = null;
        m.refreshBoundingInfo();
      }
    }
    return {
      root, meshes, bones, pose,
      dispose: () => {
        // An animal head's material is the shared model's: kept for the next figure.
        for (const m of meshes) if (m.metadata?.animalHead) m.material = null;
        pose.stop(); pose.dispose();
        // The cloned materials go with the meshes, and their cloned textures (normal, roughness...) with them; the
        // painted texture is taken off first and goes only when no one else wears it. Each material once: meshes share.
        for (const mat of painted) mat.albedoTexture = mat.bumpTexture = null;
        for (const mat of new Set(meshes.map((m) => m.material))) mat?.dispose(false, true);
        root.dispose(false);
        skeleton.dispose();
        for (const m of meshes) if (!m.isDisposed()) m.dispose();
        if (texKey) this.release(texKey);
      },
    };
  }

  /**
   * An Aslan's or a Vargr's head and neck in place of the human ones: the body's own head and neck (the triangles
   * their bones move, on a copy of the shared geometry), eyes and eyebrows go, and the animal's is fixed to the neck.
   */
  private async animalHead(kind: keyof typeof HEADS, name: string, neck: B.TransformNode, skeleton: B.Skeleton, meshes: B.AbstractMesh[], coat?: string, body: Look["body"] = "Male"): Promise<void> {
    // The body's neck goes too: under a head on the neck bone it is the animal's, and under a lion's mane a sliver of it
    // showed at the mane's edge on the right (the mane is turned a little: HEADS.lion's yaw).
    const gone = new Set(skeleton.bones.flatMap((b, i) => (b.name === "Head" || b.name === "neck_01" ? [i] : [])));
    for (const m of [...meshes]) {
      const mat = m.material as B.PBRMaterial | null;
      if (/Eyes|Hair/.test(mat?.name ?? "") || /Eyebrows|Eyes/.test(m.name)) {
        m.setEnabled(false);
        continue;
      }
      if (!(m instanceof B.Mesh) || !/Superhero/.test(mat?.name ?? "")) continue;
      m.makeGeometryUnique();
      const bi = m.getVerticesData(B.VertexBuffer.MatricesIndicesKind)!, bw = m.getVerticesData(B.VertexBuffer.MatricesWeightsKind)!;
      const onHead = (v: number) => { let s = 0; for (let k = 0; k < 4; k++) if (gone.has(bi[v * 4 + k]!)) s += bw[v * 4 + k]!; return s > 0.5; };
      const idx = m.getIndices()!, kept: number[] = [];
      for (let i = 0; i < idx.length; i += 3) if (!onHead(idx[i]!) || !onHead(idx[i + 1]!) || !onHead(idx[i + 2]!)) kept.push(idx[i]!, idx[i + 1]!, idx[i + 2]!);
      m.setIndices(kept);
    }
    const c = await this.headOf(kind), h = { ...HEADS[kind], ...(body === "Female" ? HEADS[kind].female : {}) };
    const inst = c.instantiateModelsToScene((n) => `${n}-${name}`, false);
    for (const m of (inst.rootNodes[0] as B.TransformNode).getChildMeshes(false)) {
      // Straight onto the bone, in its own frame (glTF's both: up +Y, forward +Z), then placed.
      m.parent = neck;
      m.position.set(h.at[0], h.at[1], h.at[2]);
      m.rotationQuaternion = null;
      m.rotation.set(h.tilt, h.yaw, 0);
      m.scaling.setAll(h.scale);
      m.isPickable = false;
      m.receiveShadows = true;
      m.metadata = { animalHead: true };
      // A coat: the head's material with the coat's texture, made once for each coat and kept.
      if (coat && m.material) m.material = this.coatMaterial(m.material as B.PBRMaterial, kind, coat);
      meshes.push(m);
    }
    (inst.rootNodes[0] as B.TransformNode).dispose(true);
  }
}
