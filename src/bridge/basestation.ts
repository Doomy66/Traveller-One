import * as B from "@babylonjs/core";
import { mergeByMaterial } from "./merge";
import { FAR_RENDER, platingTexture, windowTexture, type Highport, type StationSpec } from "./highport";
import { mulberry32 } from "../shared/seeded";

/**
 * A naval base or a scout base (bases.ts), built in code like the highport (highport.ts) and with its interface: seen
 * close off the port bow while docked there, or further off on its own bearing while the ship is in orbit round the
 * world or docked at another of its stations. One metre to the unit. Each world's is its own, from its seed and
 * tech level (house rule on looks).
 *
 * - The naval base: a fortress. An armoured hexagonal keep with sloped caps, a docking ring round its middle with
 *   warships berthed along it, turret blisters with twin barrels on its faces, radiator fins and a sensor mast;
 *   dark gunmetal plating, red beacons and a white strobe.
 * - The scout base: smaller and lighter. A spherical hub on a long antenna spindle carrying dishes, an x-boat tender
 *   alongside with x-boats clamped to it, scout ships on short pylons, solar wings; pale plating and amber beacons.
 */
export type BaseModel = "naval" | "scout";

const NAVAL_HULLS: [number, number, number][] = [[92, 100, 112], [80, 86, 92], [104, 108, 104], [88, 96, 120]];
const SCOUT_HULLS: [number, number, number][] = [[214, 208, 192], [200, 204, 210], [222, 214, 180]];
/** Berthed warships' and scout ships' hulls: lighter than the base, so they stand out against it. */
const SHIP_HULLS: [number, number, number][] = [[176, 180, 188], [150, 158, 170], [190, 186, 176]];

export function buildBaseStation(scene: B.Scene, model: BaseModel, addOutside: (m: B.AbstractMesh) => void = () => {}): Highport {
  const root = new B.TransformNode(`${model}Base`, scene);
  const pbr = (name: string, metallic: number, roughness: number) => {
    const m = new B.PBRMaterial(name, scene);
    m.metallic = metallic; m.roughness = roughness; m.environmentIntensity = 0.35; m.directIntensity = 0.6;
    return m;
  };
  const hull = pbr(`${model}Hull`, 0.75, 0.45), ships = pbr(`${model}Ships`, 0.7, 0.4);
  const dark = pbr(`${model}Dark`, 0.6, 0.5);
  dark.albedoColor = new B.Color3(0.07, 0.075, 0.09);
  const solar = pbr(`${model}Solar`, 0.3, 0.25);
  solar.albedoColor = new B.Color3(0.04, 0.07, 0.16);
  const glass = new B.StandardMaterial(`${model}Windows`, scene);
  glass.emissiveColor = B.Color3.Black(); glass.diffuseColor = B.Color3.Black(); glass.specularColor = B.Color3.Black();
  glass.disableLighting = true; glass.alpha = 0.999; glass.alphaMode = B.Constants.ALPHA_ADD;
  const navMat = (name: string) => { const m = new B.StandardMaterial(name, scene); m.emissiveColor = B.Color3.Black(); m.disableLighting = true; return m; };
  // The service's own beacons: the navy's red, the scouts' amber; and a white strobe on the docking mouth.
  const beacon = navMat(`${model}Beacon`), strobe = navMat(`${model}Strobe`), port = navMat(`${model}NavRed`), starboard = navMat(`${model}NavGreen`);

  let meshes: B.Mesh[] = [], textures: B.Texture[] = [], builtKey = "";

  const build = (spec: StationSpec) => {
    for (const m of meshes) m.dispose();
    for (const t of textures) t.dispose();
    const r = mulberry32(spec.seed ^ (model === "naval" ? 0x7a11 : 0x5c07));
    const hulls = model === "naval" ? NAVAL_HULLS : SCOUT_HULLS;
    const plating = platingTexture(scene, hulls[Math.floor(r() * hulls.length)]!, spec.seed ^ 0x3b);
    const shipPlating = platingTexture(scene, SHIP_HULLS[Math.floor(r() * SHIP_HULLS.length)]!, spec.seed ^ 0x4c);
    const windows = windowTexture(scene, spec.seed ^ 0x77, model === "naval" ? 0.25 + r() * 0.2 : 0.4 + r() * 0.3, model === "naval" ? 0.2 : 0.6);
    windows.level = 2.2;
    hull.albedoTexture = plating; ships.albedoTexture = shipPlating; glass.emissiveTexture = windows;
    textures = [plating, shipPlating, windows];

    const parts: B.Mesh[] = [];
    const part = <T extends B.Mesh>(m: T, mat: B.Material): T => { m.material = mat; m.isPickable = false; parts.push(m); return m; };
    const lit = (make: (grow: number) => B.Mesh, mat: B.Material = hull) => { part(make(0), mat); part(make(0.6), glass); };
    const lights: { m: B.StandardMaterial; at: B.Vector3; d: number }[] = [];
    const scale = (0.85 + Math.min(15, spec.tl) * 0.015) * (0.9 + r() * 0.2);
    let span = 300 * scale;

    /** A ship's hull: a long wedge with an engine block astern, lying along `dir` from `at`. */
    const ship = (at: B.Vector3, yaw: number, len: number, beam: number) => {
      const body = part(B.MeshBuilder.CreateCylinder("bsShip", { diameterTop: beam * 0.35, diameterBottom: beam, height: len, tessellation: 4 }, scene), ships);
      body.rotation.set(Math.PI / 2, yaw, 0);
      body.scaling.x = 0.55;
      body.position.copyFrom(at);
      const engine = part(B.MeshBuilder.CreateBox("bsEngine", { width: beam * 0.7, height: beam * 0.35, depth: len * 0.14 }, scene), dark);
      engine.rotation.y = yaw;
      engine.position.copyFrom(at.add(new B.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).scale(-len * 0.5)));
    };

    if (model === "naval") {
      // The keep: a hexagonal armoured prism with sloped caps.
      const keepD = (360 + r() * 120) * scale, keepH = (480 + r() * 160) * scale;
      lit((g) => B.MeshBuilder.CreateCylinder("bsKeep", { diameter: keepD + g, height: keepH + g, tessellation: 6 }, scene));
      for (const sgn of [1, -1]) {
        const cap = part(B.MeshBuilder.CreateCylinder("bsCap", { diameterTop: sgn > 0 ? keepD * 0.45 : keepD, diameterBottom: sgn > 0 ? keepD : keepD * 0.45, height: keepH * 0.22, tessellation: 6 }, scene), hull);
        cap.position.y = sgn * (keepH / 2 + keepH * 0.11);
      }
      // The docking ring, lit, on struts; warships berthed along its outside.
      const ringD = keepD * (2.2 + r() * 0.5), ringY = (r() - 0.5) * keepH * 0.3;
      lit((g) => { const t = B.MeshBuilder.CreateTorus("bsRing", { diameter: ringD, thickness: (36 + r() * 14) * scale + g, tessellation: 96 }, scene); t.position.y = ringY; return t; });
      const struts = 6;
      for (let i = 0; i < struts; i++) {
        const a = (i / struts) * Math.PI * 2 + Math.PI / 6;
        const sp = part(B.MeshBuilder.CreateBox("bsStrut", { width: ringD / 2 - keepD / 2.2, height: 18 * scale, depth: 18 * scale }, scene), dark);
        sp.rotation.y = a;
        sp.position.set(Math.cos(a) * (ringD / 4 + keepD / 4.4), ringY, -Math.sin(a) * (ringD / 4 + keepD / 4.4));
      }
      const berthed = 3 + Math.floor(r() * 3);
      for (let i = 0; i < berthed; i++) {
        const a = (i / berthed) * Math.PI * 2 + r() * 0.4, len = (220 + r() * 220) * scale;
        const rad = ringD / 2 + (60 + r() * 30) * scale;
        // Lying along the ring, tangent to it.
        ship(new B.Vector3(Math.cos(a) * rad, ringY + (r() - 0.5) * 30 * scale, -Math.sin(a) * rad), a, len, len * 0.28);
        span = Math.max(span, rad + len / 2);
      }
      // Turret blisters with twin barrels on the keep's faces.
      const turrets = 8 + Math.floor(r() * 6);
      for (let i = 0; i < turrets; i++) {
        const face = Math.floor(r() * 6), a = (face / 6) * Math.PI * 2 + Math.PI / 6, y = (r() - 0.5) * keepH * 0.8;
        const out = keepD * 0.43;
        const at = new B.Vector3(Math.cos(a) * out, y, -Math.sin(a) * out);
        const dome = part(B.MeshBuilder.CreateSphere("bsTurret", { diameter: 34 * scale, segments: 10, slice: 0.5 }, scene), dark);
        dome.rotation.z = -Math.PI / 2; dome.rotation.y = a; dome.position.copyFrom(at);
        for (const off of [-6, 6]) {
          const barrel = part(B.MeshBuilder.CreateCylinder("bsBarrel", { diameter: 4 * scale, height: 46 * scale, tessellation: 6 }, scene), dark);
          barrel.rotation.z = Math.PI / 2; barrel.rotation.y = a;
          barrel.position.copyFrom(at.add(new B.Vector3(Math.cos(a) * 28 * scale, off * scale, -Math.sin(a) * 28 * scale)));
        }
      }
      // Radiator fins off the top cap, and the sensor mast with its beacon.
      const fins = 4;
      for (let i = 0; i < fins; i++) {
        const a = (i / fins) * Math.PI * 2 + 0.4, len = (260 + r() * 120) * scale;
        const fin = part(B.MeshBuilder.CreateBox("bsFin", { width: len, height: 3 * scale, depth: 70 * scale }, scene), dark);
        fin.rotation.y = a;
        fin.position.set(Math.cos(a) * (keepD * 0.25 + len / 2), keepH / 2 + keepH * 0.2, -Math.sin(a) * (keepD * 0.25 + len / 2));
        span = Math.max(span, keepD * 0.25 + len);
      }
      const mastH = (240 + r() * 100) * scale, mastY = -keepH / 2 - keepH * 0.22 - mastH / 2;
      const mast = part(B.MeshBuilder.CreateCylinder("bsMast", { diameter: 14 * scale, height: mastH, tessellation: 8 }, scene), dark);
      mast.position.y = mastY;
      lights.push({ m: beacon, at: new B.Vector3(0, mastY - mastH / 2 - 6, 0), d: 14 });
      lights.push({ m: strobe, at: new B.Vector3(0, keepH / 2 + keepH * 0.22 + 8, 0), d: 10 });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        lights.push({ m: beacon, at: new B.Vector3(Math.cos(a) * (ringD / 2 + 20), ringY + 24 * scale, -Math.sin(a) * (ringD / 2 + 20)), d: 10 });
      }
      span = Math.max(span, ringD / 2);
    } else {
      // The hub on its spindle, with lit windows.
      const hubD = (200 + r() * 80) * scale, spindleLen = (720 + r() * 200) * scale;
      lit((g) => B.MeshBuilder.CreateSphere("bsHub", { diameter: hubD + g, segments: 32 }, scene));
      part(B.MeshBuilder.CreateCylinder("bsSpindle", { diameter: 26 * scale, height: spindleLen, tessellation: 16 }, scene), dark);
      // Dishes up the spindle: shallow cones, facing out.
      const dishes = 2 + Math.floor(r() * 2);
      for (let i = 0; i < dishes; i++) {
        const y = spindleLen * (0.18 + i * 0.14), d = (90 + r() * 70) * scale, a = r() * Math.PI * 2;
        const dish = part(B.MeshBuilder.CreateCylinder("bsDish", { diameterTop: d, diameterBottom: d * 0.15, height: d * 0.22, tessellation: 24 }, scene), hull);
        dish.rotation.set(Math.PI / 2, a, 0);
        dish.position.set(Math.cos(a) * d * 0.4, y, -Math.sin(a) * d * 0.4);
        const arm = part(B.MeshBuilder.CreateCylinder("bsDishArm", { diameter: 5 * scale, height: d * 0.4, tessellation: 6 }, scene), dark);
        arm.rotation.z = Math.PI / 2; arm.rotation.y = a;
        arm.position.set(Math.cos(a) * d * 0.2, y, -Math.sin(a) * d * 0.2);
      }
      // The x-boat tender alongside, on two arms, with x-boats clamped to it.
      const tenderLen = (300 + r() * 80) * scale, off = hubD / 2 + (90 + r() * 40) * scale, ty = -spindleLen * 0.12;
      const tender = part(B.MeshBuilder.CreateCylinder("bsTender", { diameter: 46 * scale, height: tenderLen, tessellation: 16 }, scene), ships);
      tender.position.set(off, ty, 0);
      for (const y of [-tenderLen * 0.3, tenderLen * 0.3]) {
        const arm = part(B.MeshBuilder.CreateBox("bsTenderArm", { width: off - hubD * 0.3, height: 10 * scale, depth: 10 * scale }, scene), dark);
        arm.position.set((off + hubD * 0.3) / 2, ty + y * 0.4, 0);
      }
      const xboats = 3 + Math.floor(r() * 3);
      for (let i = 0; i < xboats; i++) {
        const xb = part(B.MeshBuilder.CreateCylinder("bsXboat", { diameterTop: 10 * scale, diameterBottom: 22 * scale, height: 70 * scale, tessellation: 8 }, scene), hull);
        const a = (i / xboats) * Math.PI * 2;
        xb.position.set(off + Math.cos(a) * 38 * scale, ty + (i - xboats / 2) * 40 * scale, Math.sin(a) * 38 * scale);
      }
      // Scout ships on short pylons off the hub.
      const scouts = 2 + Math.floor(r() * 3);
      for (let i = 0; i < scouts; i++) {
        const a = Math.PI + (i - (scouts - 1) / 2) * 0.9, rad = hubD / 2 + 70 * scale, y = (r() - 0.5) * hubD * 0.5;
        const pylon = part(B.MeshBuilder.CreateBox("bsPylon", { width: 70 * scale, height: 8 * scale, depth: 8 * scale }, scene), dark);
        pylon.rotation.y = a; pylon.position.set(Math.cos(a) * (hubD / 2 + 25 * scale), y, -Math.sin(a) * (hubD / 2 + 25 * scale));
        ship(new B.Vector3(Math.cos(a) * rad, y, -Math.sin(a) * rad), a + Math.PI / 2, 100 * scale, 60 * scale);
        span = Math.max(span, rad + 60 * scale);
      }
      // Solar wings off the top of the spindle.
      for (const sgn of [1, -1]) {
        const len = (300 + r() * 120) * scale;
        const panel = part(B.MeshBuilder.CreateBox("bsPanel", { width: len, height: 2, depth: 80 * scale }, scene), solar);
        panel.position.set(sgn * (len / 2 + 20 * scale), spindleLen / 2 - 50 * scale, 0);
        span = Math.max(span, len + 20 * scale);
      }
      lights.push({ m: beacon, at: new B.Vector3(0, spindleLen / 2 + 8, 0), d: 12 });
      lights.push({ m: strobe, at: new B.Vector3(0, -spindleLen / 2 - 6, 0), d: 10 });
      lights.push({ m: beacon, at: new B.Vector3(off, ty + tenderLen / 2 + 6, 0), d: 10 });
      span = Math.max(span, spindleLen / 2, off + 60 * scale);
    }
    // Navigation lights at the widest: red to port, green to starboard.
    lights.push({ m: port, at: new B.Vector3(-span - 10, 0, 0), d: 9 }, { m: starboard, at: new B.Vector3(span + 10, 0, 0), d: 9 });
    for (const l of lights) {
      const s = part(B.MeshBuilder.CreateSphere("bsLight", { diameter: l.d, segments: 8 }, scene), l.m);
      s.position.copyFrom(l.at);
    }
    const names = new Map<B.Material, string>([[hull, `${model}HullMesh`], [ships, `${model}ShipsMesh`], [dark, `${model}DarkMesh`], [solar, `${model}SolarMesh`], [glass, `${model}LitMesh`]]);
    meshes = mergeByMaterial(parts, (first) => names.get(first.material!) ?? first.name);
    for (const m of meshes) { m.parent = root; addOutside(m); }
    homeNow = home.scale(Math.max(1, span / 420));
  };

  const startedAt = performance.now();
  scene.onBeforeRenderObservable.add(() => {
    if (!root.isEnabled()) return;
    const t = (performance.now() - startedAt) / 1000;
    const on = (period: number, duty: number, phase = 0) => ((t + phase) % period) / period < duty;
    const b = on(1.6, 0.35) ? 0.95 : 0.12;
    if (model === "naval") beacon.emissiveColor.set(b, 0.08, 0.05);
    else beacon.emissiveColor.set(b, b * 0.62, 0.05);
    port.emissiveColor.set(on(2, 0.5) ? 0.8 : 0.15, 0.06, 0.04);
    starboard.emissiveColor.set(0.06, on(2, 0.5, 1) ? 0.8 : 0.15, 0.16);
    const s = on(2.4, 0.05) ? 0.9 : 0.05;
    strobe.emissiveColor.set(s, s, s);
  });

  // Docked: off the port bow, as the highport is. Seen from afar: on the bearing given, scaled to its range.
  const home = new B.Vector3(-950, 160, 1250);
  let homeNow = home.clone(), angle = 0, far: { dir: B.Vector3; metres: number } | null = null;
  root.rotation.set(model === "naval" ? 0.35 : 0.6, 0.9, model === "naval" ? 0.15 : 0.3);
  const homeYaw = root.rotation.y;
  root.setEnabled(false);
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
    setStation(spec) {
      const key = `${spec.seed}|${spec.tl}`;
      if (key === builtKey) return;
      builtKey = key;
      build(spec);
      place();
    },
    setFar(dir, metres = 20_000) { far = dir ? { dir, metres } : null; place(); },
  };
}
