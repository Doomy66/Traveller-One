import * as B from "@babylonjs/core";
import type { WorldLook } from "./world";
import type { PortGround } from "./portground";
import { mergeFixed } from "./merge";

/**
 * On the ground at a starport: the world's own ground round the ship
 * (portground.ts, from PlanetHex), the sea where it has one, a sky to match its
 * air, the port as its class has it, and the town beyond it.
 *
 * - The ground is one mesh of rings round the ship, coloured as PlanetHex colours
 *   the world, curving away with the world's radius. The port stands on a level
 *   apron cut into it, the ground blending back to its own shape beyond.
 * - The camera sees 20 km; the ground runs to 60. Beyond FAR_M every point is
 *   drawn pulled in towards the eye along its own line of sight, which keeps how
 *   it looks and what hides what, and haze (scene fog) softens the far edge.
 * - The port by class (CRB p256): A and B a terminal, a control tower, hangars,
 *   fuel tanks, cranes at A, several pads with other ships on them; C and D a
 *   hangar or two, a beacon tower and a tank; E a marked field with a beacon and a
 *   hut; X nothing. The town beyond, as many blocks as the population digit wants.
 * - A planetoid belt has no ground in PlanetHex: its port is on a small cratered
 *   rock with a close horizon (planetoidGround), under the belt overhead (belt.ts).
 */

/** Where the ship stands: the bridge's floor is at 0, the ground under the landing legs at GROUND_Y. */
const GROUND_Y = -6;
/** The ship's pad, in front of the bridge. */
const PAD: [number, number] = [3, 30];
/** The apron: level out to APRON_M, back to the ground's own shape by BLEND_M. */
const APRON_M = 560, BLEND_M = 1150;
/** Beyond this the ground is drawn pulled in towards the eye (see above). */
const FAR_M = 15_000, PULLED_TO_M = 18_500;
const EYE = new B.Vector3(3.2, 1.5, 0);

type Rng = () => number;
const rngFor = (seed: number): Rng => { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) ^ (s + 0x6d2b79f5)) >>> 0) / 4294967296; };
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A point of the ground as the bridge draws it: pulled in towards the eye when far. */
function pulled(x: number, y: number, z: number): [number, number, number] {
  const dx = x - EYE.x, dy = y - EYE.y, dz = z - EYE.z, d = Math.hypot(dx, dy, dz);
  if (d <= FAR_M) return [x, y, z];
  // Distance past FAR_M squeezed into the band FAR_M..PULLED_TO_M, smoothly.
  const k = (FAR_M + (PULLED_TO_M - FAR_M) * (1 - Math.exp(-(d - FAR_M) / 25_000))) / d;
  return [EYE.x + dx * k, EYE.y + dy * k, EYE.z + dz * k];
}

/** A small rock for a belt's port: rings like PlanetHex's ground, cratered, with a close horizon. */
function planetoidGround(seed: number, tint: B.Color3): PortGround {
  const rings = 48, segments = 96, radiusKm = 3 + (seed % 7);
  const r = rngFor(seed);
  const radiiKm = new Float32Array(rings + 1);
  for (let k = 1; k <= rings; k++) radiiKm[k] = 0.03 * Math.pow(2.6 / 0.03, (k - 1) / (rings - 1));
  const craters = Array.from({ length: 40 }, () => ({ b: r() * Math.PI * 2, d: 0.4 + r() * 2.4, rad: 0.05 + r() ** 2 * 0.6 }));
  const waves = Array.from({ length: 6 }, () => ({ k: 1 + Math.floor(r() * 5), p: r() * 6.28, a: 8 + r() * 30, f: 0.6 + r() * 2.5 }));
  const count = 1 + rings * segments;
  const heightM = new Float32Array(count), colour = new Uint8Array(count * 3);
  const at = (km: number, b: number) => {
    let h = 0;
    for (const w of waves) h += Math.sin(b * w.k + w.p + km * w.f) * w.a * smooth(0.2, 1.2, km);
    const x = km * Math.sin(b), z = km * Math.cos(b);
    for (const c of craters) {
      const cx = c.d * Math.sin(c.b), cz = c.d * Math.cos(c.b), dd = Math.hypot(x - cx, z - cz) / c.rad;
      if (dd < 1.25) h += dd < 1 ? -(1 - dd * dd) * c.rad * 120 : (1.25 - dd) * c.rad * 160;
    }
    return h;
  };
  for (let k = 0; k <= rings; k++) {
    for (let s = 0; s < (k ? segments : 1); s++) {
      const i = k ? 1 + (k - 1) * segments + s : 0, b = (s / segments) * Math.PI * 2;
      heightM[i] = k ? at(radiiKm[k]!, b) * smooth(0.15, 0.6, radiiKm[k]!) : 0;
      const shade = 0.75 + (heightM[i]! / 300) + (r() - 0.5) * 0.08;
      colour.set([tint.r, tint.g, tint.b].map((c) => Math.max(0, Math.min(255, Math.round(c * 255 * shade)))), i * 3);
    }
  }
  return { rings, segments, radiiKm, heightM, colour, seaM: null, seaColour: [0, 0, 0], faceBearing: 0, radiusKm };
}

/** Ground height (m, above the port) at a point from the port's centre (m: x to starboard, z ahead), from the rings. */
function groundAt(g: PortGround, xM: number, zM: number): number {
  const km = Math.hypot(xM, zM) / 1000;
  if (km <= g.radiiKm[1]!) return g.heightM[0]!;
  let k = 1;
  while (k < g.rings && g.radiiKm[k + 1]! < km) k++;
  const b = ((Math.atan2(xM, zM) + g.faceBearing) / (Math.PI * 2) % 1 + 1) % 1 * g.segments;
  const s0 = Math.floor(b) % g.segments, s1 = (s0 + 1) % g.segments, fs = b - Math.floor(b);
  const idx = (kk: number, s: number) => 1 + (Math.min(g.rings, kk) - 1) * g.segments + s;
  const rk = Math.min(1, (km - g.radiiKm[k]!) / Math.max(1e-6, g.radiiKm[Math.min(g.rings, k + 1)]! - g.radiiKm[k]!));
  const h0 = g.heightM[idx(k, s0)]! * (1 - fs) + g.heightM[idx(k, s1)]! * fs;
  const h1 = g.heightM[idx(k + 1, s0)]! * (1 - fs) + g.heightM[idx(k + 1, s1)]! * fs;
  return h0 * (1 - rk) + h1 * rk;
}

/** The ground's height where the bridge draws it, apron and curve included (m, bridge y). */
function drawnY(g: PortGround, xM: number, zM: number): number {
  const d = Math.hypot(xM - PAD[0], zM - PAD[1]);
  const curve = (d * d) / (2 * g.radiusKm * 1000);
  return GROUND_Y + groundAt(g, xM - PAD[0], zM - PAD[1]) * smooth(APRON_M, BLEND_M, d) - curve;
}

/** The ground as a mesh, and the sea's, from the rings. */
function groundMeshes(scene: B.Scene, g: PortGround, mat: B.Material, seaMat: B.Material): B.Mesh[] {
  const { rings, segments } = g;
  const toXZ = (k: number, s: number): [number, number] => {
    const r = g.radiiKm[k]! * 1000, b = (s / segments) * Math.PI * 2 - g.faceBearing;
    return [PAD[0] + r * Math.sin(b), PAD[1] + r * Math.cos(b)];
  };
  const build = (name: string, yOf: (i: number, x: number, z: number) => number, colours: boolean) => {
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const uv: number[] = [];
    const vert = (i: number, x: number, z: number) => {
      pos.push(...pulled(x, yOf(i, x, z), z));
      uv.push(x / 40, z / 40);
      if (colours) col.push(g.colour[i * 3]! / 255, g.colour[i * 3 + 1]! / 255, g.colour[i * 3 + 2]! / 255, 1);
    };
    vert(0, PAD[0], PAD[1]);
    for (let k = 1; k <= rings; k++) for (let s = 0; s < segments; s++) { const [x, z] = toXZ(k, s); vert(1 + (k - 1) * segments + s, x, z); }
    // Wound to face up (Babylon's front faces are clockwise seen from the front).
    for (let s = 0; s < segments; s++) idx.push(0, 1 + ((s + 1) % segments), 1 + s);
    for (let k = 1; k < rings; k++) {
      for (let s = 0; s < segments; s++) {
        const a = 1 + (k - 1) * segments + s, b = 1 + (k - 1) * segments + ((s + 1) % segments);
        const c = a + segments, d = b + segments;
        idx.push(a, b, c, b, d, c);
      }
    }
    const mesh = new B.Mesh(name, scene);
    const data = new B.VertexData();
    data.positions = pos;
    data.indices = idx;
    data.uvs = uv;
    const normals: number[] = [];
    B.VertexData.ComputeNormals(pos, idx, normals);
    data.normals = normals;
    if (colours) {
      // PlanetHex colours a whole plain one colour: vary it as ground varies. Steep slopes go to
      // bare rock, high ground a little browner and paler, and a speckle breaks up the rest.
      const rnd = rngFor(91);
      const rock = [0.42, 0.4, 0.37];
      for (let v = 0; v < col.length / 4; v++) {
        const up = normals[v * 3 + 1]!, steep = smooth(0.93, 0.75, up);
        const high = smooth(40, 600, g.heightM[v]!), speck = 0.9 + rnd() * 0.2;
        for (let c = 0; c < 3; c++) {
          let x = col[v * 4 + c]!;
          x = x * (1 - steep) + rock[c]! * steep;
          x = x * (1 - high * 0.35) + [0.55, 0.47, 0.36][c]! * high * 0.35;
          col[v * 4 + c] = Math.min(1, x * speck);
        }
      }
      data.colors = col;
    }
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    return mesh;
  };
  const ground = build("landedGroundMesh", (i, x, z) => {
    const d = Math.hypot(x - PAD[0], z - PAD[1]);
    return GROUND_Y + g.heightM[i]! * smooth(APRON_M, BLEND_M, d) - (d * d) / (2 * g.radiusKm * 1000);
  }, true);
  ground.material = mat;
  ground.receiveShadows = true;
  const out = [ground];
  if (g.seaM !== null) {
    const sea = build("landedSea", (_i, x, z) => {
      const d = Math.hypot(x - PAD[0], z - PAD[1]);
      return GROUND_Y + g.seaM! - (d * d) / (2 * g.radiusKm * 1000);
    }, false);
    sea.material = seaMat;
    out.push(sea);
  }
  return out;
}

/** The port and the town, by the port's class and the population digit, stood on the ground. */
function portMeshes(scene: B.Scene, g: PortGround, cls: string, pop: number, seed: number, mats: Record<string, B.Material>): B.Mesh[] {
  const r = rngFor(seed);
  const parts: Record<string, B.Mesh[]> = {};
  const put = (kind: string, m: B.Mesh) => { (parts[kind] ??= []).push(m); return m; };
  const on = (x: number, z: number) => drawnY(g, x, z);
  const big = cls === "A" || cls === "B", mid = cls === "C" || cls === "D";
  const pad = (x: number, z: number, d: number) => {
    const p = put("concrete", B.MeshBuilder.CreateCylinder("pad", { diameter: d, height: 0.6, tessellation: 48 }, scene));
    p.position.set(x, on(x, z) + 0.3, z);
    // Its markings: a ring and a cross, painted on top.
    const mark = put("marking", B.MeshBuilder.CreateDisc("padMark", { radius: d * 0.46, tessellation: 48 }, scene));
    mark.rotation.x = Math.PI / 2;
    mark.position.set(x, on(x, z) + 0.62, z);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const l = put("lamp", B.MeshBuilder.CreateSphere("padLight", { diameter: 0.7, segments: 4 }, scene));
      l.position.set(x + Math.cos(a) * d * 0.48, on(x, z) + 0.9, z + Math.sin(a) * d * 0.48);
    }
  };
  const box = (kind: string, w: number, h: number, d: number, x: number, z: number, ry = 0, lift = 0) => {
    const b = put(kind, B.MeshBuilder.CreateBox(kind, { width: w, height: h, depth: d }, scene));
    b.position.set(x, on(x, z) + lift + h / 2, z);
    b.rotation.y = ry;
    return b;
  };
  if (cls === "X") return [];
  // The apron: concrete over the level ground the port stands on (none at E, a bare field).
  if (cls !== "E") {
    const ap = put("apron", B.MeshBuilder.CreateDisc("apron", { radius: APRON_M - 40, tessellation: 72 }, scene));
    ap.rotation.x = Math.PI / 2;
    ap.position.set(PAD[0], GROUND_Y + 0.08, PAD[1]);
  }
  // The ship's own pad, and the others round it.
  if (cls !== "E") pad(PAD[0], PAD[1], 170);
  const pads = big ? (cls === "A" ? 4 : 3) : mid ? 1 : 0;
  for (let i = 0; i < pads; i++) {
    const a = -1.1 + i * 0.75, x = PAD[0] + Math.sin(a) * 260, z = PAD[1] + 120 + Math.cos(a) * 220;
    pad(x, z, 120);
    // Some with a ship on them.
    if (r() < 0.6) {
      const len = 50 + r() * 60, ry = r() * Math.PI * 2;
      box("hull", len * 0.4, len * 0.22, len, x, z, ry, 1.2);
      const nose = put("hull", B.MeshBuilder.CreateCylinder("nose", { diameterTop: 0, diameterBottom: len * 0.3, height: len * 0.35, tessellation: 6 }, scene));
      nose.rotation.set(Math.PI / 2, ry, 0);
      nose.position.set(x + Math.sin(ry) * len * 0.67, on(x, z) + 1.2 + len * 0.11, z + Math.cos(ry) * len * 0.67);
    }
  }
  // A beacon: a mast with a red light at the top.
  const beacon = (x: number, z: number, h: number) => {
    box("steel", 1.2, h, 1.2, x, z);
    const l = put("beacon", B.MeshBuilder.CreateSphere("beaconLight", { diameter: 2.4, segments: 6 }, scene));
    l.position.set(x, on(x, z) + h + 1, z);
  };
  if (cls === "E") {
    // A marked field: a ring of lights on the bare ground, a mast and a hut.
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2, x = PAD[0] + Math.cos(a) * 85, z = PAD[1] + Math.sin(a) * 85;
      const l = put("lamp", B.MeshBuilder.CreateSphere("fieldLight", { diameter: 0.8, segments: 4 }, scene));
      l.position.set(x, on(x, z) + 0.4, z);
    }
    beacon(PAD[0] + 140, PAD[1] + 60, 22);
    box("shed", 10, 4, 7, PAD[0] - 120, PAD[1] + 90, 0.3);
    box("window", 10.2, 0.8, 7.2, PAD[0] - 120, PAD[1] + 90, 0.3, 2.2);
  } else {
    // Control tower: a shaft and a glass cab, with a beacon on top.
    const tx = PAD[0] - 230, tz = PAD[1] + 260, th = big ? 55 : 30;
    const shaft = put("hullLight", B.MeshBuilder.CreateCylinder("tower", { diameter: big ? 9 : 6, height: th, tessellation: 16 }, scene));
    shaft.position.set(tx, on(tx, tz) + th / 2, tz);
    const cab = put("window", B.MeshBuilder.CreateCylinder("cab", { diameterTop: big ? 22 : 14, diameterBottom: big ? 16 : 10, height: big ? 8 : 6, tessellation: 12 }, scene));
    cab.position.set(tx, on(tx, tz) + th + (big ? 4 : 3), tz);
    const roof = put("steel", B.MeshBuilder.CreateCylinder("roof", { diameterTop: 4, diameterBottom: big ? 24 : 15, height: 3, tessellation: 12 }, scene));
    roof.position.set(tx, on(tx, tz) + th + (big ? 9.5 : 7.5), tz);
    beacon(tx, tz, th + (big ? 12 : 10));
    // Hangars: half cylinders, side by side, their doors to the apron.
    const hangars = cls === "A" ? 4 : cls === "B" ? 3 : cls === "C" ? 2 : 1;
    // Side by side to starboard, each a half cylinder lying along the line of sight, its door at the near end.
    for (let i = 0; i < hangars; i++) {
      const w = 64, l = 90, hx = PAD[0] + 230 + i * (w + 14), hz = PAD[1] + 120;
      const h = put("hullLight", B.MeshBuilder.CreateCylinder("hangar", { diameter: w, height: l, tessellation: 24, arc: 0.5, enclose: true }, scene));
      // The half on +z of a cylinder about y, turned to lie along z with its curve uppermost.
      h.rotation.set(Math.PI / 2, 0, 0);
      h.position.set(hx, on(hx, hz), hz);
      const door = put("steel", B.MeshBuilder.CreateBox("hangarDoor", { width: w * 0.7, height: w * 0.32, depth: 1 }, scene));
      door.position.set(hx, on(hx, hz) + w * 0.16, hz - l / 2 - 0.6);
      box("window", w * 0.6, 1.2, 1.2, hx, hz - l / 2 - 1.2, 0, w * 0.34);
    }
    // Fuel: spheres on legs at A and B, upright tanks at C and D.
    const tanks = big ? 3 : 1;
    for (let i = 0; i < tanks; i++) {
      const fx = PAD[0] + 90 + i * 34, fz = PAD[1] + 330;
      if (big) {
        const s = put("tank", B.MeshBuilder.CreateSphere("tank", { diameter: 26, segments: 16 }, scene));
        s.position.set(fx, on(fx, fz) + 20, fz);
        for (const [lx, lz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]] as const) box("steel", 1.2, 14, 1.2, fx + lx, fz + lz);
      } else {
        const t = put("tank", B.MeshBuilder.CreateCylinder("tank", { diameter: 14, height: 18, tessellation: 16 }, scene));
        t.position.set(fx, on(fx, fz) + 9, fz);
      }
    }
    // The terminal at A and B: a long low hall with a glass front, facing the pads.
    if (big) {
      const kx = PAD[0] - 60, kz = PAD[1] + 420, kw = cls === "A" ? 260 : 170;
      box("hullLight", kw, 18, 50, kx, kz);
      box("window", kw * 0.96, 6, 51, kx, kz, 0, 6);
      box("steel", kw + 10, 1.5, 62, kx, kz, 0, 18);
    }
    // Cranes at A: a lattice tower with a jib.
    if (cls === "A") {
      for (const cx of [PAD[0] + 160, PAD[0] - 300]) {
        const cz = PAD[1] + 160;
        box("crane", 3, 46, 3, cx, cz);
        box("crane", 46, 2.5, 2.5, cx + 14, cz, 0, 44);
      }
    }
  }
  // The town beyond the port: blocks on dry ground, as many as the population digit wants.
  const blocks = cls === "X" ? 0 : Math.round([0, 2, 5, 10, 20, 40, 70, 110, 160, 220, 260][Math.min(10, pop)]!);
  const towards = r() * Math.PI * 2;
  for (let i = 0, tries = 0; i < blocks && tries < blocks * 6; tries++) {
    const a = towards + (r() - 0.5) * 2.2, d = 1300 + r() ** 0.7 * (1500 + pop * 450);
    const x = PAD[0] + Math.sin(a) * d, z = PAD[1] + Math.cos(a) * d;
    if (g.seaM !== null && groundAt(g, x - PAD[0], z - PAD[1]) <= g.seaM + 2) continue;
    const near = 1 - (d - 1300) / (1500 + pop * 450 + 1);
    const w = 18 + r() * 40, dd = 18 + r() * 40, h = 8 + r() ** 2 * (12 + pop * 14) * (0.4 + near);
    box("town", w, h, dd, x, z, r() * 0.6, -2);
    i++;
  }
  const out: B.Mesh[] = [];
  for (const [kind, ms] of Object.entries(parts)) {
    const m = mergeFixed(ms, `landed-${kind}`);
    m.material = mats[kind]!;
    m.isPickable = false;
    m.receiveShadows = true;
    out.push(m);
  }
  return out;
}

/** A soft grey mottle, tiled small over the ground: light around 1, so it shades the colours without tinting them. */
function mottleTexture(scene: B.Scene): B.DynamicTexture {
  const n = 256;
  const t = new B.DynamicTexture("landedMottle", { width: n, height: n }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  const img = c.createImageData(n, n);
  const r = rngFor(5);
  const cells = Array.from({ length: 16 * 16 }, () => r());
  const v = (x: number, y: number) => cells[((y + 16) % 16) * 16 + ((x + 16) % 16)]!;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = (x / n) * 16, fy = (y / n) * 16, ix = Math.floor(fx), iy = Math.floor(fy), ux = fx - ix, uy = fy - iy;
    const sx = ux * ux * (3 - 2 * ux), sy = uy * uy * (3 - 2 * uy);
    const lo = v(ix, iy) * (1 - sx) + v(ix + 1, iy) * sx, hi = v(ix, iy + 1) * (1 - sx) + v(ix + 1, iy + 1) * sx;
    const k = Math.round(255 * (0.82 + 0.18 * (lo * (1 - sy) + hi * sy)) * (0.94 + r() * 0.06));
    const i = (y * n + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = k;
    img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  t.update();
  t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE;
  return t;
}

/** The apron's concrete: slabs with dark joints and a little staining, tiled every 40 m. */
function apronMaterial(scene: B.Scene): B.PBRMaterial {
  const n = 256;
  const t = new B.DynamicTexture("landedApronTex", { width: n, height: n }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  const r = rngFor(13);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const k = 150 + Math.round(r() * 22);
    c.fillStyle = `rgb(${k},${k},${k + 3})`;
    c.fillRect(x * 64, y * 64, 64, 64);
  }
  for (let i = 0; i < 40; i++) {
    c.fillStyle = `rgba(60,55,50,${0.05 + r() * 0.08})`;
    c.beginPath(); c.ellipse(r() * n, r() * n, 4 + r() * 20, 3 + r() * 12, r() * 3, 0, Math.PI * 2); c.fill();
  }
  c.strokeStyle = "rgba(40,40,40,0.8)";
  c.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, n); c.moveTo(0, i * 64); c.lineTo(n, i * 64); c.stroke(); }
  t.update();
  t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE;
  t.uScale = t.vScale = 8;
  const m = new B.PBRMaterial("landedApron", scene);
  m.albedoTexture = t;
  m.metallic = 0;
  m.roughness = 0.9;
  m.environmentIntensity = 0.2;
  return m;
}

/** A pad's markings: a yellow ring and cross on the concrete, and nothing else (alpha). */
function markingMaterial(scene: B.Scene): B.StandardMaterial {
  const n = 512;
  const t = new B.DynamicTexture("landedPadMarks", { width: n, height: n }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  c.clearRect(0, 0, n, n);
  c.strokeStyle = "rgba(235,190,40,0.95)";
  c.lineWidth = 14;
  c.beginPath(); c.arc(n / 2, n / 2, n * 0.44, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 6;
  c.beginPath(); c.arc(n / 2, n / 2, n * 0.3, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 16;
  c.beginPath(); c.moveTo(n / 2, n * 0.28); c.lineTo(n / 2, n * 0.72); c.moveTo(n * 0.28, n / 2); c.lineTo(n * 0.72, n / 2); c.stroke();
  t.hasAlpha = true;
  t.update();
  const m = new B.StandardMaterial("landedPadMarkMat", scene);
  m.diffuseTexture = t;
  m.useAlphaFromDiffuseTexture = true;
  m.specularColor = B.Color3.Black();
  m.zOffset = -2;
  return m;
}

/** A building's lit windows: rows of warm lights on a dark face, tiled over its walls. */
function windowsTexture(scene: B.Scene): B.DynamicTexture {
  const t = new B.DynamicTexture("landedTownWindows", { width: 256, height: 256 }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  c.fillStyle = "#000";
  c.fillRect(0, 0, 256, 256);
  const r = rngFor(77);
  for (let y = 8; y < 256; y += 20) for (let x = 6; x < 256; x += 16) {
    if (r() < 0.45) continue;
    const warm = r();
    c.fillStyle = warm < 0.7 ? "rgba(255,214,150,0.95)" : "rgba(190,220,255,0.9)";
    c.fillRect(x, y, 9, 10);
  }
  t.update();
  t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE;
  t.uScale = 3; t.vScale = 2;
  return t;
}

export function buildLanded(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void): { dome: B.Mesh; meshes: B.AbstractMesh[]; show(look: WorldLook | null): void } {
  const root = new B.TransformNode("landed", scene);
  const pbr = (name: string, rgb: [number, number, number], metal = 0, rough = 0.85) => {
    const m = new B.PBRMaterial(name, scene);
    m.albedoColor = new B.Color3(...rgb);
    m.metallic = metal;
    m.roughness = rough;
    m.environmentIntensity = 0.25;
    return m;
  };
  const glow = (name: string, rgb: [number, number, number]) => {
    const m = new B.StandardMaterial(name, scene);
    m.emissiveColor = new B.Color3(...rgb);
    m.diffuseColor = B.Color3.Black();
    m.disableLighting = true;
    return m;
  };
  const groundMat = pbr("landedGround", [1, 1, 1], 0, 0.95);
  groundMat.environmentIntensity = 0.15;
  // A fine mottle under the vertex colours, so the ground near the ship isn't a smooth sheet.
  groundMat.albedoTexture = mottleTexture(scene);
  const seaMat = pbr("landedSeaMat", [0.05, 0.12, 0.2], 0, 0.08);
  seaMat.environmentIntensity = 0.6;
  seaMat.alpha = 0.92;
  const townMat = pbr("landedTown", [0.32, 0.33, 0.36], 0.2, 0.7);
  townMat.emissiveTexture = windowsTexture(scene);
  townMat.emissiveColor = new B.Color3(0.9, 0.9, 0.9);
  const mats: Record<string, B.Material> = {
    concrete: pbr("landedPad", [0.34, 0.35, 0.37], 0, 0.85),
    apron: apronMaterial(scene),
    marking: markingMaterial(scene),
    hull: pbr("landedHull", [0.5, 0.52, 0.55], 0.5, 0.45),
    hullLight: pbr("landedBuilding", [0.72, 0.73, 0.75], 0.2, 0.5),
    steel: pbr("landedSteel", [0.35, 0.36, 0.38], 0.8, 0.4),
    tank: pbr("landedTank", [0.85, 0.86, 0.88], 0.3, 0.35),
    shed: pbr("landedShed", [0.45, 0.4, 0.34], 0, 0.8),
    crane: pbr("landedCrane", [0.85, 0.62, 0.12], 0.4, 0.5),
    window: glow("landedWindows", [0.9, 0.85, 0.65]),
    lamp: glow("landedLamp", [1, 0.75, 0.35]),
    beacon: glow("landedBeacon", [1, 0.15, 0.1]),
    town: townMat,
  };

  // The sky: a dome over everything outside, blue for good air, thin and dark for thin air.
  const dome = B.MeshBuilder.CreateSphere("landedSky", { diameter: 15000, segments: 32, sideOrientation: B.Mesh.BACKSIDE }, scene);
  const skyTex = new B.DynamicTexture("landedSkyTex", { width: 16, height: 256 }, scene, false);
  const skyMat = new B.StandardMaterial("landedSkyMat", scene);
  skyMat.emissiveTexture = skyTex;
  skyMat.emissiveColor = B.Color3.Black();
  skyMat.disableLighting = true;
  skyMat.backFaceCulling = false;
  skyMat.opacityTexture = skyTex;
  skyTex.hasAlpha = true;
  skyTex.update(); // drawn once now, so the scene can count it ready
  dome.material = skyMat;
  dome.parent = root;
  dome.infiniteDistance = true;
  dome.isPickable = false;
  dome.applyFog = false;

  let built: B.Mesh[] = [];
  let builtFor: WorldLook | null = null;
  const fogWas = { mode: scene.fogMode, start: scene.fogStart, end: scene.fogEnd, colour: scene.fogColor.clone() };

  root.setEnabled(false);
  return {
    dome,
    meshes: [dome],
    show(look) {
      root.setEnabled(look !== null);
      if (!look) {
        scene.fogMode = fogWas.mode;
        return;
      }
      // Sky by atmosphere code: 0-1 none, 2-3 very thin, 4-5 thin, 6-9 standard to dense, A+ exotic.
      const a = look.atmosphere;
      const [zen, hor, alpha] =
        a <= 1 ? ["0,0,0", "0,0,0", 0]
        : a <= 3 ? ["20,30,60", "90,110,150", 0.55]
        : a <= 5 ? ["40,80,150", "150,180,215", 0.8]
        : a <= 9 ? ["46,100,190", "160,192,228", 1]
        : ["140,110,60", "210,180,120", 1];
      const ctx = skyTex.getContext() as unknown as CanvasRenderingContext2D;
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      ctx.clearRect(0, 0, 16, 256);
      grad.addColorStop(0, `rgba(${zen},${alpha})`);
      grad.addColorStop(0.5, `rgba(${hor},${alpha})`);
      grad.addColorStop(1, `rgba(${hor},${alpha})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 16, 256);
      skyTex.update();
      skyTex.level = 0.75;
      dome.setEnabled(alpha > 0);
      // Haze at the far edge, the colour of the horizon; none without air.
      if (alpha > 0) {
        const [hr, hg, hb] = hor.split(",").map((v) => Number(v) / 255) as [number, number, number];
        scene.fogMode = B.Scene.FOGMODE_LINEAR;
        scene.fogColor = new B.Color3(hr * 0.75, hg * 0.75, hb * 0.75);
        scene.fogStart = a <= 5 ? 9000 : 5000;
        scene.fogEnd = PULLED_TO_M + 1500;
      } else scene.fogMode = B.Scene.FOGMODE_NONE;

      // The ground and the port: built once for each world.
      if (builtFor === look) return;
      builtFor = look;
      for (const m of built) m.dispose();
      const seed = Math.round((look.diameterKm * 1000 + look.population * 7 + look.portClass.charCodeAt(0)) % 2147483647);
      const ground = look.port ?? planetoidGround(seed, look.belt ? new B.Color3(0.55, 0.5, 0.46) : look.ground);
      built = [...groundMeshes(scene, ground, groundMat, seaMat), ...portMeshes(scene, ground, look.portClass, look.population, seed, mats)];
      for (const m of built) { m.parent = root; addOutside(m); }
      if (ground.seaM !== null) seaMat.albedoColor = new B.Color3(ground.seaColour[0] / 255 * 0.5, ground.seaColour[1] / 255 * 0.5, ground.seaColour[2] / 255 * 0.6);
    },
  };
}
