import * as B from "@babylonjs/core";

/**
 * The forward canopy: tall glass from a low sill to the old ceiling line, then
 * a second band of glass sloping inwards to a raised roof. Slim frames only,
 * so the view is as open as possible. Built in code (the kit's window walls
 * have heavy cross-bracing and stop at 2.4 m).
 *
 * World metres. Front is +z. The canopy covers the front half of the room,
 * from z = 1.6 forwards.
 */

/** Plan of the canopy's outer edge, from the port side round to starboard. */
export const CANOPY_OUTLINE: [number, number][] = [
  [-1.6, 1.6], [-1.6, 3.4], [-0.2, 4.8], [6.6, 4.8], [8.0, 3.4], [8.0, 1.6],
];

/** The shape and finish of a canopy. The flight deck's is the default. */
export interface CanopyOptions {
  /** Plan of the outer edge, from the port side round to starboard. */
  outline: [number, number][];
  /** Top of the sill. */
  sill: number;
  /** Top of the upright glass. */
  eave: number;
  /** The raised roof. */
  roof: number;
  /** How far the sloping glass leans in. */
  inset: number;
  /** Widest a glass panel may be. */
  panel: number;
  /** Floor-level corners to fill outside the glass (triangles), so no floor shows beyond it. */
  fills: [number, number][][];
  /** Mullion width and depth. */
  post: number;
  /** Frame, sill and roof-panel shades (0-1), and how metallic the frame is. */
  frameShade: number;
  sillShade: number;
  panelShade: number;
  /** The light lines' colour. */
  accent: B.Color3;
  /** Draw the bulkhead across the back of the roof. */
  bulkhead: boolean;
  /** The sloping band above the upright glass: glass too (the default), or solid roof panel. */
  upperGlass?: boolean;
  /** Upright mullions and the ribs above them (the default). Without them the glass is one unbroken sheet. */
  mullions?: boolean;
}

export const FLIGHT_DECK_CANOPY: CanopyOptions = {
  outline: CANOPY_OUTLINE,
  sill: 0.8,
  eave: 2.42,
  roof: 3.35,
  inset: 1.0,
  panel: 1.45,
  fills: [[CANOPY_OUTLINE[1]!, CANOPY_OUTLINE[2]!, [-1.6, 4.8]], [CANOPY_OUTLINE[3]!, CANOPY_OUTLINE[4]!, [8.0, 4.8]]],
  post: 0.08,
  frameShade: 0.3,
  sillShade: 0.07,
  panelShade: 0.09,
  accent: new B.Color3(0.55, 0.8, 1.0),
  bulkhead: true,
};

export interface Canopy {
  frame: B.Mesh[];
  glass: B.Mesh;
}

type V2 = [number, number];

const sub = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];
const len = (a: V2) => Math.hypot(a[0], a[1]);
const norm = (a: V2): V2 => { const l = len(a); return [a[0] / l, a[1] / l]; };
/** Inward normal of an edge running a -> b (the room is on the right-hand side going round). */
const inward = (a: V2, b: V2): V2 => { const [dx, dz] = norm(sub(b, a)); return [dz, -dx]; };

export function buildCanopy(scene: B.Scene, o: CanopyOptions = FLIGHT_DECK_CANOPY): Canopy {
  const { sill: SILL, eave: EAVE, roof: ROOF, inset: INSET, panel: PANEL } = o;
  const frameMat = metal(scene, "canopyFrame", o.frameShade, 0.32);
  const sillMat = metal(scene, "canopySill", o.sillShade, 0.45);
  const panelMat = metal(scene, "canopyPanel", o.panelShade, 0.5);
  panelMat.backFaceCulling = false;
  const accentMat = new B.StandardMaterial("canopyAccent", scene);
  accentMat.emissiveColor = o.accent.scale(1.6);
  accentMat.disableLighting = true;
  const pts = o.outline;
  const n = pts.length;

  // The roof's edge: the outline moved in by INSET, mitred at the corners.
  const inner: V2[] = pts.map((p, i) => {
    const nPrev = i > 0 ? inward(pts[i - 1], p) : null;
    const nNext = i < n - 1 ? inward(p, pts[i + 1]) : null;
    if (!nPrev) return [p[0] + nNext![0] * INSET, p[1] + nNext![1] * INSET];
    if (!nNext) return [p[0] + nPrev[0] * INSET, p[1] + nPrev[1] * INSET];
    const m: V2 = [nPrev[0] + nNext[0], nPrev[1] + nNext[1]];
    const k = INSET / (1 + nPrev[0] * nNext[0] + nPrev[1] * nNext[1]);
    return [p[0] + m[0] * k, p[1] + m[1] * k];
  });

  // Where the mullions stand: every corner, plus even splits along each edge.
  // Each entry pairs a point on the outline with its point on the roof edge.
  const posts: { out: V2; in: V2; up: B.Vector3 }[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1], ia = inner[i], ib = inner[i + 1];
    const parts = Math.max(1, Math.ceil(len(sub(b, a)) / PANEL));
    for (let k = i === 0 ? 0 : 1; k <= parts; k++) {
      const t = k / parts;
      const out: V2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const inn: V2 = [ia[0] + (ib[0] - ia[0]) * t, ia[1] + (ib[1] - ia[1]) * t];
      const [ux, uz] = norm(sub(inn, out));
      posts.push({ out, in: inn, up: new B.Vector3(ux, 0, uz) });
    }
  }

  const frame: B.Mesh[] = [];
  const beam = (name: string, p: B.Vector3, q: B.Vector3, w: number, d: number, mat: B.Material = frameMat, up = B.Axis.Y) => {
    const m = B.MeshBuilder.CreateBox(name, { width: w, height: d, depth: B.Vector3.Distance(p, q) }, scene);
    m.position = B.Vector3.Center(p, q);
    const fwd = q.subtract(p).normalize();
    // Orient local z along the beam with local y as close to `up` as possible.
    const right = B.Vector3.Cross(up, fwd);
    if (right.lengthSquared() < 1e-6) right.copyFrom(B.Axis.X);
    right.normalize();
    const yAxis = B.Vector3.Cross(fwd, right).normalize();
    m.rotationQuaternion = B.Quaternion.FromRotationMatrix(B.Matrix.FromXYZAxesToRef(right, yAxis, fwd, new B.Matrix()));
    m.material = mat;
    m.receiveShadows = true;
    frame.push(m);
    return m;
  };
  const v3 = (p: V2, y: number) => new B.Vector3(p[0], y, p[1]);

  // Sill: a low wall along each edge, and a ledge on top.
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const nn = inward(a, b);
    const off = (p: V2, d: number): V2 => [p[0] + nn[0] * d, p[1] + nn[1] * d];
    beam(`sill${i}`, v3(off(a, 0.12), SILL / 2), v3(off(b, 0.12), SILL / 2), 0.24, SILL, sillMat);
    beam(`ledge${i}`, v3(off(a, 0.16), SILL + 0.025), v3(off(b, 0.16), SILL + 0.025), 0.34, 0.05);
    // A thin light line under the ledge.
    beam(`ledgeLight${i}`, v3(off(a, 0.335), SILL - 0.03), v3(off(b, 0.335), SILL - 0.03), 0.012, 0.012, accentMat);
  }
  // Fill the chamfered corners outside the glass so no floor shows beyond it.
  for (const [a, b, c] of o.fills as V2[][]) {
    const fill = fan(scene, "cornerFill", [v3(a, SILL), v3(b, SILL), v3(c, SILL)], B.Axis.Y);
    fill.material = panelMat;
    frame.push(fill);
  }

  // Mullions: upright from sill to eave, then leaning in to the roof.
  if (o.mullions !== false) posts.forEach((p, i) => {
    beam(`post${i}`, v3(p.out, SILL), v3(p.out, EAVE), o.post, o.post * 1.375, frameMat, p.up);
    beam(`rib${i}`, v3(p.out, EAVE), v3(p.in, ROOF), o.post, o.post * 1.375);
  });
  // Rails along the eave and the roof edge.
  for (let i = 0; i < n - 1; i++) {
    beam(`eave${i}`, v3(pts[i], EAVE), v3(pts[i + 1], EAVE), 0.12, 0.12);
    beam(`roofEdge${i}`, v3(inner[i], ROOF), v3(inner[i + 1], ROOF), 0.16, 0.14);
    const [cx, cz] = inward(inner[i], inner[i + 1]);
    beam(`roofLight${i}`, v3([inner[i][0] + cx * 0.1, inner[i][1] + cz * 0.1], ROOF - 0.075),
      v3([inner[i + 1][0] + cx * 0.1, inner[i + 1][1] + cz * 0.1], ROOF - 0.075), 0.015, 0.015, accentMat);
  }

  // The roof over the front half, and the bulkhead where it meets the back room's ceiling.
  // (A window of one straight run has no roof of its own: its inner edge is a line.)
  if (inner.length > 2) {
    const roof = fan(scene, "roof", inner.map((p) => v3(p, ROOF + 0.07)), new B.Vector3(0, -1, 0));
    roof.material = panelMat;
    roof.receiveShadows = true;
    frame.push(roof);
  }
  if (o.bulkhead) {
    const bulkhead = fan(scene, "bulkhead", [
      v3(pts[0], EAVE - 0.02), v3(inner[0], ROOF + 0.07), v3(inner[n - 1], ROOF + 0.07), v3(pts[n - 1], EAVE - 0.02),
    ], new B.Vector3(0, 0, 1));
    bulkhead.material = panelMat;
    bulkhead.receiveShadows = true;
    frame.push(bulkhead);
    beam("bulkheadLight", v3([pts[0][0] + 0.3, pts[0][1] + 0.02], EAVE + 0.02), v3([pts[n - 1][0] - 0.3, pts[n - 1][1] + 0.02], EAVE + 0.02), 0.015, 0.015, accentMat);
  }

  // Glass: one mesh of quads, upright panes and sloping panes per edge.
  const quads: B.Vector3[][] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1], ia = inner[i], ib = inner[i + 1];
    quads.push([v3(a, SILL), v3(b, SILL), v3(b, EAVE), v3(a, EAVE)]);
    const slope = [v3(a, EAVE), v3(b, EAVE), v3(ib, ROOF), v3(ia, ROOF)];
    if (o.upperGlass !== false) quads.push(slope);
    else {
      // Solid: a panel facing down and into the room, so the lamps light it.
      const nn = inward(a, b);
      const normal = B.Vector3.Cross(slope[1]!.subtract(slope[0]!), slope[3]!.subtract(slope[0]!)).normalize();
      if (B.Vector3.Dot(normal, new B.Vector3(nn[0], -1, nn[1])) < 0) normal.scaleInPlace(-1);
      const panel = fan(scene, `slope${i}`, slope, normal);
      panel.material = panelMat;
      frame.push(panel);
    }
  }
  const glass = quadMesh(scene, "canopyGlass", quads);
  glass.material = makeGlass(scene);
  // One mesh per material: dozens of beams as separate meshes cost a draw call each,
  // in every pass (the view, shadows, glow).
  const byMat = new Map<B.Material, B.Mesh[]>();
  for (const m of frame) { const list = byMat.get(m.material!) ?? []; list.push(m); byMat.set(m.material!, list); }
  const merged = [...byMat.values()].map((list) => {
    const m = list.length > 1 ? B.Mesh.MergeMeshes(list, true, true)! : list[0]!;
    m.receiveShadows = true;
    return m;
  });
  return { frame: merged, glass };
}

/** A convex polygon as a triangle fan, facing `normal`. */
export function fan(scene: B.Scene, name: string, pts: B.Vector3[], normal: B.Vector3): B.Mesh {
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], uvs: number[] = [];
  for (const p of pts) { positions.push(p.x, p.y, p.z); normals.push(normal.x, normal.y, normal.z); uvs.push(p.x * 0.25, p.z * 0.25); }
  for (let i = 1; i < pts.length - 1; i++) indices.push(0, i, i + 1);
  // Drawn two-sided (the material has no back-face culling), so winding does not matter.
  const mesh = new B.Mesh(name, scene);
  const vd = new B.VertexData();
  Object.assign(vd, { positions, normals, indices, uvs });
  vd.applyToMesh(mesh);
  return mesh;
}

function quadMesh(scene: B.Scene, name: string, quads: B.Vector3[][]): B.Mesh {
  const positions: number[] = [], indices: number[] = [];
  for (const q of quads) {
    const base = positions.length / 3;
    for (const p of q) positions.push(p.x, p.y, p.z);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const normals: number[] = [];
  B.VertexData.ComputeNormals(positions, indices, normals);
  const vd = new B.VertexData();
  Object.assign(vd, { positions, indices, normals });
  const mesh = new B.Mesh(name, scene);
  vd.applyToMesh(mesh);
  return mesh;
}

export function metal(scene: B.Scene, name: string, shade: number, roughness: number): B.PBRMaterial {
  const m = new B.PBRMaterial(name, scene);
  m.albedoColor = new B.Color3(shade, shade * 1.02, shade * 1.08);
  m.metallic = 0.8;
  m.roughness = roughness;
  return m;
}

/** Nearly invisible glass: a faint tint and a weak reflection, so you know it is there. */
function makeGlass(scene: B.Scene): B.PBRMaterial {
  const m = new B.PBRMaterial("canopyGlass", scene);
  m.albedoColor = new B.Color3(0.02, 0.03, 0.04);
  m.metallic = 0;
  m.roughness = 0.03;
  m.alpha = 0.04;
  m.transparencyMode = B.PBRMaterial.PBRMATERIAL_ALPHABLEND;
  m.useRadianceOverAlpha = false;
  m.useSpecularOverAlpha = false;
  m.environmentIntensity = 0.12;
  m.backFaceCulling = false;
  m.metadata = { glass: true };
  return m;
}
