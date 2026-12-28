import * as B from "@babylonjs/core";

/**
 * The crew's coveralls (figure.ts), made from the pack's bare bodies: the body under the suit draped as cloth hangs, its
 * muscles taken out of its normal map, and a belt, a zip and a yoke painted on. Done once for each body, as it loads.
 */

/** Which part of the body a vertex is, by the bone that moves it most. */
export function partOf(bone: string): "skin" | "boots" | "uniform" {
  if (/^(Head|neck_01)$/.test(bone) || /hand|thumb|index|middle|ring|pinky/.test(bone)) return "skin";
  if (/foot|ball/.test(bone)) return "boots";
  return "uniform";
}

const TORSO = /pelvis|spine|clavicle/;

/** Each vertex's share moved by the bones `is` picks, 0 to 1. */
function shareOf(mesh: B.AbstractMesh, skeleton: B.Skeleton, is: (bone: string) => boolean): Float32Array {
  const bi = mesh.getVerticesData(B.VertexBuffer.MatricesIndicesKind)!, bw = mesh.getVerticesData(B.VertexBuffer.MatricesWeightsKind)!;
  const mine = skeleton.bones.map((b) => is(b.name));
  const out = new Float32Array(bi.length / 4);
  for (let i = 0; i < out.length; i++) for (let k = 0; k < 4; k++) if (mine[bi[i * 4 + k]!]) out[i]! += bw[i * 4 + k]!;
  return out;
}

/** How far the cloth stands off the body, metres. */
const LOOSE = 0.009;
/** How many times each point is drawn towards its neighbours: more bridges wider hollows. */
const PASSES = 45;

/**
 * The body under the suit draped: smoothed all over, so the cloth bridges the hollows and rounds off what stands out,
 * then stood off it. The boots the same, over the
 * toes. The head, neck and hands are left alone.
 */
export function drape(mesh: B.Mesh, skeleton: B.Skeleton): void {
  const pos = mesh.getVerticesData(B.VertexBuffer.PositionKind)!, nor = mesh.getVerticesData(B.VertexBuffer.NormalKind)!, idx = mesh.getIndices()!;
  const suit = shareOf(mesh, skeleton, (b) => partOf(b) !== "skin"), full = shareOf(mesh, skeleton, (b) => TORSO.test(b) || partOf(b) === "boots");
  const n = pos.length / 3;
  // Points at one place are one point (the texture's seams double them), or the cloth would tear there.
  const ids = new Map<string, number>(), point = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = [0, 1, 2].map((c) => Math.round(pos[i * 3 + c]! * 1e5)).join();
    let id = ids.get(k);
    if (id === undefined) ids.set(k, id = ids.size);
    point[i] = id;
  }
  const count = ids.size;
  let at = new Float32Array(count * 3);
  const share = new Float32Array(count), pull = new Float32Array(count), near: Set<number>[] = Array.from({ length: count }, () => new Set());
  for (let i = 0; i < n; i++) {
    const p = point[i]!;
    share[p] = suit[i]!;
    // Lightly on the arms and legs, which it would thin.
    pull[p] = suit[i]! * (0.08 + 0.52 * full[i]!);
    for (let c = 0; c < 3; c++) at[p * 3 + c] = pos[i * 3 + c]!;
  }
  for (let i = 0; i < idx.length; i += 3) {
    const t = [0, 1, 2].map((k) => point[idx[i + k]!]!);
    for (const a of t) for (const b of t) if (a !== b) near[a]!.add(b);
  }
  for (let pass = 0; pass < PASSES; pass++) {
    const next = at.slice();
    for (let p = 0; p < count; p++) {
      const k = pull[p]!, ns = near[p]!;
      if (!k || !ns.size) continue;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (const q of ns) sum += at[q * 3 + c]!;
        next[p * 3 + c] = at[p * 3 + c]! * (1 - k) + sum / ns.size * k;
      }
    }
    at = next;
  }
  const normals = () => {
    const out = new Float32Array(count * 3), v = [new B.Vector3(), new B.Vector3(), new B.Vector3()];
    for (let i = 0; i < idx.length; i += 3) {
      const t = [0, 1, 2].map((k) => point[idx[i + k]!]!);
      t.forEach((p, k) => v[k]!.set(at[p * 3]!, at[p * 3 + 1]!, at[p * 3 + 2]!));
      const f = B.Vector3.Cross(v[1]!.subtract(v[0]!), v[2]!.subtract(v[0]!));
      for (const p of t) { out[p * 3]! += f.x; out[p * 3 + 1]! += f.y; out[p * 3 + 2]! += f.z; }
    }
    for (let p = 0; p < count; p++) {
      const l = Math.hypot(out[p * 3]!, out[p * 3 + 1]!, out[p * 3 + 2]!) || 1;
      for (let c = 0; c < 3; c++) out[p * 3 + c]! /= l;
    }
    return out;
  };
  let out = normals();
  // The way the triangles wind, against the model's own normals: outwards.
  let agree = 0;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) agree += out[point[i]! * 3 + c]! * nor[i * 3 + c]!;
  const way = agree < 0 ? -1 : 1;
  for (let p = 0; p < count; p++) for (let c = 0; c < 3; c++) at[p * 3 + c]! += out[p * 3 + c]! * way * LOOSE * share[p]!;
  out = normals();
  for (let i = 0; i < n; i++) {
    const k = suit[i]!, p = point[i]!;
    if (!k) continue;
    for (let c = 0; c < 3; c++) {
      pos[i * 3 + c] = at[p * 3 + c]!;
      nor[i * 3 + c] = nor[i * 3 + c]! * (1 - k) + out[p * 3 + c]! * way * k;
    }
  }
  // Set afresh: the model's buffer can't be updated in place (figure.ts moveVertices).
  mesh.setVerticesData(B.VertexBuffer.PositionKind, pos);
  mesh.setVerticesData(B.VertexBuffer.NormalKind, nor);
  mesh.refreshBoundingInfo();
}

/** One limit on a painted patch: only where this measure of a vertex is between these. */
type Limit = readonly [(v: number) => number, number, number];

/** Paint the part of the body within every limit, cut exactly there and not at the triangles' edges. */
function patch(ctx: CanvasRenderingContext2D, size: number, mesh: B.AbstractMesh, limits: readonly Limit[]): void {
  const uv = mesh.getVerticesData(B.VertexBuffer.UVKind)!, idx = mesh.getIndices()!;
  ctx.beginPath();
  for (let i = 0; i < idx.length; i += 3) {
    let poly = [0, 1, 2].map((k) => { const v = idx[i + k]!; return [uv[v * 2]! * size, uv[v * 2 + 1]! * size, ...limits.map(([f]) => f(v))]; });
    limits.forEach(([, lo, hi], l) => {
      for (const [edge, side] of [[lo, 1], [hi, -1]] as const) {
        const inside = (p: number[]) => (p[l + 2]! - edge) * side;
        poly = poly.flatMap((p, k) => {
          const q = poly[(k + 1) % poly.length]!, a = inside(p), b = inside(q);
          const cut = p.map((x, c) => x + (q[c]! - x) * (a / (a - b)));
          return a >= 0 ? (b >= 0 ? [p] : [p, cut]) : (b >= 0 ? [cut] : []);
        });
      }
    });
    if (poly.length < 3) continue;
    poly.forEach((p, k) => (k ? ctx.lineTo(p[0]!, p[1]!) : ctx.moveTo(p[0]!, p[1]!)));
  }
  // A fill shuts each piece by itself. Shutting them one by one takes longer for each already there: seconds, for a body's.
  ctx.fill();
}

/** A colour a share darker (below 1) or lighter. */
export const shade = (hex: string, k: number): string => `#${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, "0")).join("")}`;

/** The suit's belt, zip and yoke, painted over its colour. */
export function paintTrim(ctx: CanvasRenderingContext2D, size: number, mesh: B.AbstractMesh, skeleton: B.Skeleton, colour: string): void {
  const pos = mesh.getVerticesData(B.VertexBuffer.PositionKind)!, torso = shareOf(mesh, skeleton, (b) => TORSO.test(b));
  let tall = 0;
  for (let i = 1; i < pos.length; i += 3) tall = Math.max(tall, pos[i]!);
  const x: Limit[0] = (v) => pos[v * 3]!, y: Limit[0] = (v) => pos[v * 3 + 1]! / tall, z: Limit[0] = (v) => pos[v * 3 + 2]!;
  const body: Limit = [(v) => torso[v]!, 0.5, 2];
  ctx.fillStyle = shade(colour, 0.62);
  patch(ctx, size, mesh, [body, [y, 0.775, 0.86]]);
  ctx.fillStyle = "#16181c";
  patch(ctx, size, mesh, [body, [y, 0.585, 0.61]]);
  patch(ctx, size, mesh, [body, [x, -0.005, 0.005], [y, 0.61, 0.86], [z, 0, 1]]);
}

/** The body's normal map with the suit's part of it flat: cloth, with no muscles in it. */
export function clothNormals(scene: B.Scene, image: CanvasImageSource, mesh: B.AbstractMesh, skeleton: B.Skeleton): B.Texture {
  const size = 1024, t = new B.DynamicTexture("crewNormals", { width: size, height: size }, scene, true);
  const ctx = t.getContext() as unknown as CanvasRenderingContext2D;
  ctx.drawImage(image, 0, 0, size, size);
  const suit = shareOf(mesh, skeleton, (b) => partOf(b) !== "skin");
  ctx.fillStyle = "rgb(128,128,255)";
  patch(ctx, size, mesh, [[(v) => suit[v]!, 0.5, 2]]);
  t.update(false);
  t.wrapU = t.wrapV = B.Texture.CLAMP_ADDRESSMODE;
  return t;
}
