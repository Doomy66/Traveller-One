import * as B from "@babylonjs/core";
import { mergeByMaterial } from "./merge";

/**
 * A highport, built in code, and built again for each world: seen from the bridge while the ship is docked, close
 * by off the port bow. One metre to the unit.
 *
 * Each world's is its own (house rule on looks), from its seed, its starport class, population and tech level:
 * - The design: a wheel (one or two habitat rings on spokes round a spindle), a stack (modules of different sizes
 *   threaded on a long spindle, with docking arms), a cluster (a great sphere with smaller pods round it on
 *   tubes), or a hollowed rock (an asteroid with a spindle and lit galleries cut into it). Low tech leans to
 *   stacks and rocks, high tech to wheels and clusters.
 * - Size by class and population; hull colour, how many windows are lit and how warm, solar wings or none.
 * The ring stands still (gravity plates, not spin), and the navigation lights blink: red to port, green to
 * starboard, a white strobe on the docking hub.
 */
export interface Highport {
  root: B.TransformNode;
  setVisible(on: boolean): void;
  /** Swing the station round the ship, as the ship turns away from it or towards it. */
  setAngle(radians: number): void;
  /** The station for a world: built again only when it changes. */
  setStation(spec: StationSpec): void;
  /**
   * Seen from further off (bases.ts: in orbit, or docked at another station round the same world): on this bearing
   * from the ship, looking as big as it would from this many metres; null puts it back close by, docked.
   */
  setFar(dir: B.Vector3 | null, metres?: number): void;
}

/** How far out a station seen from afar is drawn (inside the planet, which is further), scaled down to look its range. */
export const FAR_RENDER = 3000;

export interface StationSpec {
  /** The world's own number (world.ts portSeedOf). */
  seed: number;
  /** Starport class, population and tech level digits. */
  cls: string;
  pop: number;
  tl: number;
}

export function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hull plating: panels in slightly different shades of a base colour, with seams. */
export function platingTexture(scene: B.Scene, base: [number, number, number], seed: number): B.DynamicTexture {
  const size = 512;
  const tex = new B.DynamicTexture("hullPlating", { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rnd = mulberry32(seed);
  ctx.fillStyle = `rgb(${base.map((v) => Math.round(v * 0.75)).join(",")})`;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 32) {
    for (let x = 0; x < size; ) {
      const w = 32 * (1 + Math.floor(rnd() * 3));
      const k = 0.85 + rnd() * 0.3;
      ctx.fillStyle = `rgb(${base.map((v) => Math.min(255, Math.round(v * k))).join(",")})`;
      ctx.fillRect(x + 1, y + 1, w - 2, 30);
      x += w;
    }
  }
  tex.wrapU = tex.wrapV = B.Texture.WRAP_ADDRESSMODE;
  tex.update();
  return tex;
}

/** Rows of lit windows in a band round the middle of the texture (v 0.4 to 0.6), for the emissive layer. */
export function windowTexture(scene: B.Scene, seed: number, lit: number, warmth: number): B.DynamicTexture {
  const w = 2048, h = 128;
  const tex = new B.DynamicTexture("hullWindows", { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rnd = mulberry32(seed);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  for (const row of [52, 60, 68, 76]) {
    for (let x = 0; x < w; x += 6) {
      if (rnd() > lit) continue;
      const warm = rnd() < warmth;
      ctx.fillStyle = warm ? `rgba(255,${200 + Math.floor(rnd() * 40)},150,1)` : "rgba(170,210,255,1)";
      ctx.fillRect(x, row, 3, 3);
    }
  }
  tex.update();
  return tex;
}

const HULLS: [number, number, number][] = [
  [140, 146, 156], [196, 198, 202], [168, 150, 120], [120, 136, 160], [150, 156, 140], [210, 205, 190],
];

export function buildHighport(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void = () => {}): Highport {
  const root = new B.TransformNode("highport", scene);

  // Materials that last; the hull and window textures are made again for each station.
  const hull = new B.PBRMaterial("hpHull", scene);
  hull.metallic = 0.75;
  hull.roughness = 0.45;
  hull.environmentIntensity = 0.35;
  hull.directIntensity = 0.55;
  const dark = new B.PBRMaterial("hpDark", scene);
  dark.albedoColor = new B.Color3(0.08, 0.085, 0.1);
  dark.metallic = 0.6;
  dark.roughness = 0.5;
  dark.directIntensity = 0.6;
  const solar = new B.PBRMaterial("hpSolar", scene);
  solar.albedoColor = new B.Color3(0.04, 0.07, 0.16);
  solar.metallic = 0.3;
  solar.roughness = 0.25;
  solar.directIntensity = 0.7;
  const rock = new B.PBRMaterial("hpRock", scene);
  rock.albedoColor = new B.Color3(0.32, 0.29, 0.26);
  rock.metallic = 0;
  rock.roughness = 0.95;
  rock.directIntensity = 0.8;
  const glass = new B.StandardMaterial("hpWindows", scene);
  glass.emissiveColor = B.Color3.Black();
  glass.diffuseColor = B.Color3.Black();
  glass.specularColor = B.Color3.Black();
  // Black to every light, so none is worked out for it: the windows are their own light.
  glass.disableLighting = true;
  // Added over the hull beneath, so between the windows the hull shows (opaque, the layer hid it in black).
  glass.alpha = 0.999;
  glass.alphaMode = B.Constants.ALPHA_ADD;
  const navMat = (name: string) => { const m = new B.StandardMaterial(name, scene); m.emissiveColor = B.Color3.Black(); m.disableLighting = true; return m; };
  const red = navMat("hpNavRed"), green = navMat("hpNavGreen"), strobe = navMat("hpNavStrobe");

  let meshes: B.Mesh[] = [];
  let builtKey = "";
  let textures: B.Texture[] = [];

  const build = (spec: StationSpec) => {
    for (const m of meshes) m.dispose();
    for (const t of textures) t.dispose();
    meshes = [];
    const r = mulberry32(spec.seed ^ 0x51a7);
    const pick = <T,>(...opts: [T, number][]): T => {
      const all = opts.reduce((t, [, w]) => t + w, 0);
      let x = r() * all;
      for (const [o, w] of opts) if ((x -= w) <= 0) return o;
      return opts[0]![0];
    };
    const low = spec.tl <= 9, high = spec.tl >= 13;
    const design = pick<"wheel" | "stack" | "cluster" | "rock">(["wheel", high ? 4 : 2.5], ["stack", low ? 3 : 2], ["cluster", high ? 3 : 1.5], ["rock", low ? 2 : 0.8]);
    // Size: a class A port at a busy world is the biggest, a B or lower port smaller.
    const scale = (spec.cls === "A" ? 0.95 : spec.cls === "B" ? 0.75 : 0.6) * (0.85 + Math.min(10, spec.pop) * 0.025) * (0.9 + r() * 0.2);
    const plating = platingTexture(scene, HULLS[Math.floor(r() * HULLS.length)]!, spec.seed);
    const windows = windowTexture(scene, spec.seed ^ 0x99, 0.35 + r() * 0.4, 0.4 + r() * 0.5);
    windows.level = 2.2;
    hull.albedoTexture = plating;
    glass.emissiveTexture = windows;
    textures = [plating, windows];

    const parts: B.Mesh[] = [];
    const part = <T extends B.Mesh>(m: T, mat: B.Material): T => { m.material = mat; m.isPickable = false; parts.push(m); return m; };
    /** A body of the station with a band of lit windows round it (a slightly larger copy in the window material). */
    const lit = (make: (grow: number) => B.Mesh, mat: B.Material = hull) => { part(make(0), mat); part(make(0.6), glass); };
    const nav: { m: B.StandardMaterial; at: B.Vector3 }[] = [];

    // The spindle, along the station's axis (local y), and its docking hub with the strobe.
    const spindleLen = (design === "stack" ? 900 + r() * 200 : 600 + r() * 250) * scale;
    const spindleD = (50 + r() * 40) * scale;
    part(B.MeshBuilder.CreateCylinder("hpSpindle", { diameter: spindleD, height: spindleLen, tessellation: 32 }, scene), design === "rock" ? dark : hull);
    const hubY = -spindleLen / 2 - 30 * scale;
    const hub = part(B.MeshBuilder.CreateCylinder("hpHub", { diameter: (130 + r() * 60) * scale, height: 60 * scale, tessellation: 40 }, scene), dark);
    hub.position.y = hubY;
    const mouth = part(B.MeshBuilder.CreateDisc("hpMouth", { radius: 50 * scale, tessellation: 40 }, scene), glass);
    mouth.position.y = hubY - 31 * scale;
    mouth.rotation.x = Math.PI / 2;
    nav.push({ m: strobe, at: new B.Vector3(0, hubY - 35 * scale, 0) });
    let span = 300 * scale;

    if (design === "wheel") {
      const rings = spec.cls === "A" && r() < 0.45 ? 2 : 1;
      for (let k = 0; k < rings; k++) {
        const dia = (rings === 2 ? (k ? 560 : 860) : 720 + r() * 220) * scale, thick = (44 + r() * 34) * scale;
        const y = rings === 2 ? (k ? 160 : -60) * scale : (r() - 0.5) * 120 * scale;
        lit((g) => { const t = B.MeshBuilder.CreateTorus("hpRing", { diameter: dia, thickness: thick + g, tessellation: 128 }, scene); t.position.y = y; return t; });
        const spokes = 3 + Math.floor(r() * 6);
        for (let i = 0; i < spokes; i++) {
          const a = (i / spokes) * Math.PI * 2;
          const sp = part(B.MeshBuilder.CreateCylinder("hpSpoke", { diameter: (12 + r() * 8) * scale, height: dia / 2 - spindleD / 2, tessellation: 12 }, scene), dark);
          sp.rotation.z = Math.PI / 2;
          sp.rotation.y = a;
          sp.position.set(Math.cos(a) * (dia / 4 + spindleD / 4), y, -Math.sin(a) * (dia / 4 + spindleD / 4));
        }
        span = Math.max(span, dia / 2);
      }
    } else if (design === "stack") {
      // Modules threaded on the spindle, wide and narrow, with gaps.
      let y = -spindleLen / 2 + 60 * scale;
      while (y < spindleLen / 2 - 80 * scale) {
        const h = (50 + r() * 110) * scale, d = (120 + r() * 200) * scale, yy = y + h / 2;
        if (r() < 0.5) lit((g) => { const c = B.MeshBuilder.CreateCylinder("hpModule", { diameter: d + g, height: h + g, tessellation: 40 }, scene); c.position.y = yy; return c; });
        else lit((g) => { const s = B.MeshBuilder.CreateSphere("hpModule", { diameter: d + g, segments: 24 }, scene); s.scaling.y = h / d; s.position.y = yy; return s; });
        span = Math.max(span, d / 2);
        y += h + (20 + r() * 60) * scale;
      }
      // Docking arms out from near the hub, each with a cradle at its end.
      const arms = 2 + Math.floor(r() * 4), armLen = (160 + r() * 140) * scale;
      for (let i = 0; i < arms; i++) {
        const a = (i / arms) * Math.PI * 2 + r() * 0.3, ay = -spindleLen / 2 + (90 + r() * 80) * scale;
        const arm = part(B.MeshBuilder.CreateBox("hpArm", { width: armLen, height: 10 * scale, depth: 10 * scale }, scene), dark);
        arm.rotation.y = a;
        arm.position.set(Math.cos(a) * armLen / 2, ay, -Math.sin(a) * armLen / 2);
        const cradle = part(B.MeshBuilder.CreateCylinder("hpCradle", { diameter: 40 * scale, height: 30 * scale, tessellation: 16 }, scene), hull);
        cradle.position.set(Math.cos(a) * armLen, ay, -Math.sin(a) * armLen);
        span = Math.max(span, armLen);
      }
    } else if (design === "cluster") {
      const core = (260 + r() * 160) * scale;
      lit((g) => B.MeshBuilder.CreateSphere("hpCore", { diameter: core + g, segments: 40 }, scene));
      const pods = 3 + Math.floor(r() * 5), reach = core / 2 + (110 + r() * 120) * scale;
      for (let i = 0; i < pods; i++) {
        const a = (i / pods) * Math.PI * 2 + r() * 0.4, y = (r() - 0.5) * core * 0.6, d = (70 + r() * 110) * scale;
        const at = new B.Vector3(Math.cos(a) * reach, y, -Math.sin(a) * reach);
        if (r() < 0.5) lit((g) => { const s = B.MeshBuilder.CreateSphere("hpPod", { diameter: d + g, segments: 24 }, scene); s.position.copyFrom(at); return s; });
        else lit((g) => { const c = B.MeshBuilder.CreateCylinder("hpPod", { diameter: d * 0.8 + g, height: d * 1.4 + g, tessellation: 24 }, scene); c.position.copyFrom(at); return c; });
        // The tube to the core.
        const len = reach - core / 2 + 10 * scale;
        const tube = part(B.MeshBuilder.CreateCylinder("hpTube", { diameter: 14 * scale, height: len, tessellation: 10 }, scene), dark);
        tube.rotation.z = Math.PI / 2;
        tube.rotation.y = a;
        tube.position.set(Math.cos(a) * (core / 2 + len / 2 - 5 * scale), y * 0.5, -Math.sin(a) * (core / 2 + len / 2 - 5 * scale));
        span = Math.max(span, reach + d / 2);
      }
    } else {
      // A hollowed rock: an irregular asteroid, lit galleries round its middle, the spindle out through it.
      const size = (420 + r() * 220) * scale;
      const lump = B.MeshBuilder.CreateSphere("hpRock", { diameter: size, segments: 24, updatable: true }, scene);
      const pos = lump.getVerticesData(B.VertexBuffer.PositionKind)!;
      const bumps = Array.from({ length: 6 }, () => ({ d: new B.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), k: 0.12 + r() * 0.2 }));
      for (let i = 0; i < pos.length; i += 3) {
        const v = new B.Vector3(pos[i]!, pos[i + 1]!, pos[i + 2]!), n = v.normalizeToNew();
        let f = 1 + (r() - 0.5) * 0.02;
        for (const b of bumps) f += b.k * Math.max(0, B.Vector3.Dot(n, b.d)) ** 3 - b.k * 0.25;
        pos[i] = v.x * f * 1.15; pos[i + 1] = v.y * f * 0.85; pos[i + 2] = v.z * f;
      }
      lump.updateVerticesData(B.VertexBuffer.PositionKind, pos);
      const normals: number[] = [];
      B.VertexData.ComputeNormals(pos, lump.getIndices()!, normals);
      lump.updateVerticesData(B.VertexBuffer.NormalKind, normals);
      part(lump, rock);
      // The galleries: a lit band round the rock's waist.
      const band = part(B.MeshBuilder.CreateCylinder("hpGallery", { diameter: size * 0.98, height: size * 0.08, tessellation: 48 }, scene), glass);
      band.scaling.x = 1.1;
      span = Math.max(span, size * 0.6);
    }

    // Solar wings off the far end of the spindle: two, four, or none (a station on fusion alone).
    const wings = design === "rock" ? (r() < 0.5 ? 2 : 0) : pick<number>([2, 3], [4, high ? 1 : 2], [0, 1]);
    const wingY = spindleLen / 2 - 60 * scale;
    for (let i = 0; i < wings; i++) {
      const a = (i / wings) * Math.PI * 2, len = (420 + r() * 200) * scale;
      const boom = part(B.MeshBuilder.CreateBox("hpBoom", { width: len, height: 8 * scale, depth: 8 * scale }, scene), dark);
      boom.rotation.y = a;
      boom.position.set(Math.cos(a) * len / 2, wingY, -Math.sin(a) * len / 2);
      for (let k = 0; k < 3; k++) {
        const pr = (len * 0.25) + k * len * 0.27;
        const panel = part(B.MeshBuilder.CreateBox("hpPanel", { width: len * 0.24, height: 2, depth: (90 + r() * 40) * scale }, scene), solar);
        panel.rotation.y = a;
        panel.position.set(Math.cos(a) * pr, wingY, -Math.sin(a) * pr);
      }
    }
    // Navigation lights at the station's widest.
    nav.push({ m: red, at: new B.Vector3(-span - 10, 0, 0) }, { m: green, at: new B.Vector3(span + 10, 0, 0) });
    for (const n of nav) {
      const s = part(B.MeshBuilder.CreateSphere("hpNavLight", { diameter: 9, segments: 8 }, scene), n.m);
      s.position.copyFrom(n.at);
    }

    // One mesh per material (merge.ts).
    const names = new Map<B.Material, string>([[hull, "hpHull"], [dark, "hpDark"], [solar, "hpSolar"], [glass, "hpLit"], [rock, "hpRockMesh"]]);
    meshes = mergeByMaterial(parts, (first) => names.get(first.material!) ?? first.name);
    for (const m of meshes) { m.parent = root; addOutside(m); }
    // Further out for a big one, so it sits in the window as the old one did.
    const out = Math.max(1, span / 420);
    root.position.copyFrom(home.scale(out));
    homeNow = root.position.clone();
  };

  const startedAt = performance.now();
  const tick = scene.onBeforeRenderObservable.add(() => {
    if (!root.isEnabled()) return;
    const t = (performance.now() - startedAt) / 1000;
    const on = (period: number, duty: number, phase = 0) => ((t + phase) % period) / period < duty;
    red.emissiveColor.set(on(2, 0.5) ? 0.8 : 0.15, 0.06, 0.04);
    green.emissiveColor.set(0.06, on(2, 0.5, 1) ? 0.8 : 0.15, 0.16);
    // A short, soft strobe: bright enough to catch the eye, not to flash the bridge.
    const s = on(2.4, 0.05) ? 0.9 : 0.05;
    strobe.emissiveColor.set(s, s, s);
  });

  // Off the port bow, a little above, about 1.5 km out; tilted so the ring is seen at an angle.
  const home = new B.Vector3(-950, 160, 1250);
  let homeNow = home.clone(), angle = 0, far: { dir: B.Vector3; metres: number } | null = null;
  root.position.copyFrom(home);
  root.rotation.set(0.55, 0.6, 0.25);
  root.setEnabled(false);
  const homeYaw = root.rotation.y;
  build({ seed: 1, cls: "A", pop: 8, tl: 12 });
  builtKey = "1|A|8|12";
  const place = () => {
    const at = far ? far.dir.normalizeToNew().scale(FAR_RENDER) : homeNow;
    root.position.copyFrom(B.Vector3.TransformCoordinates(at, B.Matrix.RotationY(angle)));
    root.scaling.setAll(far ? FAR_RENDER / far.metres : 1);
    root.rotation.y = homeYaw + angle;
  };
  return {
    root,
    setVisible(on) { root.setEnabled(on); },
    setAngle(theta) { angle = theta; place(); },
    setFar(dir, metres = 12_000) { far = dir ? { dir, metres } : null; place(); },
    setStation(spec) {
      const key = `${spec.seed}|${spec.cls}|${spec.pop}|${spec.tl}`;
      if (key === builtKey) return;
      builtKey = key;
      build(spec);
      place();
    },
  };
  void tick;
}
