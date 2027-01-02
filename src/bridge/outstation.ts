import { ringMesh } from "../ui/make";
import * as B from "@babylonjs/core";
import { mergeByMaterial } from "./merge";
import type { Highport } from "./highport";
import { mooring, navLight, platingTexture, runningLights, stationParts, windowGlass, windowTexture } from "./stationparts";
import { mulberry32 } from "../shared/seeded";

/**
 * A small station in orbit, one a job on foot is at or one the charts mark (sitejobs.ts stationRound, chartedPlaces; the user's, 2 January 2027: "should see it out the
 * bridge window in orbit"). One metre to the unit, and laid out as the one we go into is (ground/places.ts, ground/buildings.ts):
 *
 * - A station: a hub with a ring of rooms round it on four arms, modules on the ring and at the docks, the power plant and the
 *   refinery under the hub, and over it a mast of dishes. Dark, and few lights showing: whoever has it would sooner it wasn't seen.
 * - Laboratories: a spine with modules along both sides, the main laboratory out past the end of it and the pods for what isn't
 *   safe on arms of their own. Pale, and well lit.
 */
export type OutStation = Pick<Highport, "root" | "setVisible" | "setAngle"> & {
  /** Which it is: built again only when it changes. */
  setStation(spec: { seed: number; labs: boolean }): void;
  /** On this bearing from the ship, so many metres off. */
  setFar(dir: B.Vector3, metres: number): void;
};

const DARK_HULLS: [number, number, number][] = [[142, 147, 156], [156, 148, 136], [128, 140, 150], [148, 152, 140]];
const LAB_HULLS: [number, number, number][] = [[206, 208, 210], [214, 208, 194], [190, 202, 208]];

export function buildOutStation(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void = () => {}): OutStation {
  const root = new B.TransformNode("outStation", scene);
  const pbr = (name: string, metallic: number, roughness: number, albedo?: [number, number, number]) => {
    const m = new B.PBRMaterial(name, scene);
    m.metallic = metallic; m.roughness = roughness; m.environmentIntensity = 0.6; m.directIntensity = 1.1;
    if (albedo) m.albedoColor = new B.Color3(...albedo);
    return m;
  };
  const hull = pbr("osHull", 0.7, 0.5), dark = pbr("osDark", 0.6, 0.55, [0.14, 0.145, 0.16]), solar = pbr("osSolar", 0.3, 0.3, [0.04, 0.07, 0.16]), dish = pbr("osDish", 0.3, 0.6, [0.62, 0.63, 0.64]);
  // A dish is seen from both sides.
  dish.backFaceCulling = false; dish.twoSidedLighting = true;
  const glass = windowGlass("osWindows", scene);
  const port = navLight("osNavRed", scene), starboard = navLight("osNavGreen", scene), strobe = navLight("osStrobe", scene);
  const moored = mooring(root, 500);
  let meshes: B.Mesh[] = [], textures: B.Texture[] = [], built = "";

  const build = (seed: number, labs: boolean) => {
    for (const m of meshes) m.dispose();
    for (const t of textures) t.dispose();
    const r = mulberry32(seed ^ 0x0f5e), hulls = labs ? LAB_HULLS : DARK_HULLS;
    const plating = platingTexture(scene, hulls[Math.floor(r() * hulls.length)]!, seed ^ 0x3b), windows = windowTexture(scene, seed ^ 0x77, labs ? 0.5 : 0.16 + r() * 0.12, labs ? 0.3 : 0.6);
    windows.level = labs ? 2.4 : 2.2;
    hull.albedoTexture = plating; glass.emissiveTexture = windows;
    textures = [plating, windows];
    const { parts, part, lit } = stationParts(hull, glass);
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: B.Material = hull, yaw = 0) => { const m = part(B.MeshBuilder.CreateBox("osBox", { width: w, height: h, depth: d }, scene), mat); m.position.set(x, y, z); m.rotation.y = yaw; return m; };
    /** A drum, upright unless `along` lays it along x or z, with a band of windows. */
    const drum = (d: number, h: number, x: number, y: number, z: number, along?: "x" | "z", sides = 20) => lit((grow) => {
      const m = B.MeshBuilder.CreateCylinder("osDrum", { diameter: d + grow, height: h + grow * 0.5, tessellation: sides }, scene);
      if (along === "x") m.rotation.z = Math.PI / 2; else if (along === "z") m.rotation.x = Math.PI / 2;
      m.position.set(x, y, z);
      return m;
    });
    /** A dish on a stalk, looking out along `yaw` and up by `pitch`. */
    const ear = (d: number, x: number, y: number, z: number, yaw: number, pitch: number) => {
      const shape = [0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => new B.Vector3((k * d) / 2, k * k * d * 0.2, 0));
      const turn = B.Quaternion.RotationYawPitchRoll(yaw, Math.PI / 2 - pitch, 0), out = new B.Vector3(0, 1, 0).applyRotationQuaternion(turn), at = new B.Vector3(x, y, z);
      const bowl = part(B.MeshBuilder.CreateLathe("osDish", { shape, tessellation: 28, closed: true }, scene), dish);
      bowl.rotationQuaternion = turn.clone(); bowl.position.copyFrom(at);
      const feed = part(B.MeshBuilder.CreateCylinder("osFeed", { diameterTop: d * 0.05, diameterBottom: d * 0.02, height: d * 0.42, tessellation: 6 }, scene), dark);
      feed.rotationQuaternion = turn.clone(); feed.position.copyFrom(at.add(out.scale(d * 0.21)));
      const back = part(B.MeshBuilder.CreateCylinder("osMount", { diameter: d * 0.14, height: d * 0.16, tessellation: 8 }, scene), dark);
      back.rotationQuaternion = turn.clone(); back.position.copyFrom(at.subtract(out.scale(d * 0.07)));
    };
    const lights: { m: B.StandardMaterial; at: B.Vector3 }[] = [];

    if (labs) {
      const len = 46 + r() * 12;
      drum(6, len, 0, 0, 0, "x", 16);
      // Modules along both sides of the spine, as its rooms are.
      for (const side of [1, -1]) for (let x = -len / 2 + 5; x < len / 2 - 3;) { const w = 6 + r() * 5, d = 9 + r() * 5; box(w, 5.4, d, x + w / 2, 0, side * (d / 2 + 2.4)); x += w + 1.6; }
      // The main laboratory past the end, and the pods each at the end of an arm.
      box(7, 2.6, 3, len / 2 + 3, 0, 0, dark); drum(19, 9, len / 2 + 15, 0, 0, undefined, 28);
      for (const side of r() < 0.5 ? [1, -1] : [1]) { box(2.6, 2.6, 16, len / 2 + 1, 0, side * 10, dark); const pod = part(B.MeshBuilder.CreateSphere("osPod", { diameter: 11, segments: 16 }, scene), hull); pod.position.set(len / 2 + 1, 0, side * 22); }
      // Who runs it over the spine, the machinery under it.
      box(13, 4.6, 8, -len / 4, 5.2, 0); box(20, 7, 11, len / 6, -6.4, 0, dark);
      ear(9, -len / 4, 13, 0, r() * 6, 0.7); box(0.8, 6, 0.8, -len / 4, 9.5, 0, dark);
      for (const side of [1, -1]) box(30, 0.5, 11, -len / 2 - 20, 0, side * 7, solar);
      box(12, 1, 1, -len / 2 - 6, 0, 0, dark); box(1, 1, 18, -len / 2 - 11, 0, 0, dark);
      lights.push({ m: port, at: new B.Vector3(0, 0, 16) }, { m: starboard, at: new B.Vector3(0, 0, -16) }, { m: strobe, at: new B.Vector3(len / 2 + 25, 0, 0) });
    } else {
      const ring = 58;
      drum(22, 13, 0, 1, 0, undefined, 24);
      lit((grow) => ringMesh(scene, "osRing", ring, 6 + grow, 56, 12));
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2, x = Math.cos(a), z = Math.sin(a);
        box(ring / 2 - 10, 4.4, 4.4, x * (ring / 4 + 5), 0, z * (ring / 4 + 5), hull, -a);
        // A dock out past the ring at two of them, a module at the others.
        if (i % 2) { const s = part(B.MeshBuilder.CreateCylinder("osDock", { diameterTop: 7, diameterBottom: 9.5, height: 9, tessellation: 12 }, scene), dark); s.rotation.set(0, -a, -Math.PI / 2); s.position.set(x * (ring / 2 + 6), 0, z * (ring / 2 + 6)); }
        else drum(9, 12, x * (ring / 2 + 7), 0, z * (ring / 2 + 7), undefined, 12);
      }
      for (let i = 0; i < 8; i++) if (r() < 0.8) { const a = ((i + 0.5) * Math.PI) / 4, w = 6 + r() * 4; box(w, 5.5, 8, Math.cos(a) * (ring / 2 + 5), 0, Math.sin(a) * (ring / 2 + 5), hull, Math.PI / 2 - a); }
      // The lower deck: the power plant and the refinery, a tank each side, and the fins that cool them.
      drum(30, 8, 0, -10, 0, undefined, 24);
      for (const side of [1, -1]) { const tank = part(B.MeshBuilder.CreateCapsule("osTank", { radius: 5, height: 22, tessellation: 14 }, scene), dark); tank.rotation.x = Math.PI / 2; tank.position.set(side * 13, -18, 0); box(0.6, 20, 9, side * 5, -24, 0, dark); }
      // What it is there for: the mast, and its dishes.
      box(13, 5, 9, 0, 9.5, 0); box(1.6, 46, 1.6, 0, 34, 0, dark); box(20, 1, 1, 0, 40, 0, dark); box(1, 1, 14, 0, 50, 0, dark);
      const face = r() * Math.PI * 2;
      ear(23, 0, 24, 5, face, 0.35);
      for (const [x, y, z, d] of [[10, 41, 0, 10], [-10, 41, 0, 10], [0, 51, 7, 7], [0, 51, -7, 7]] as const) ear(d, x, y, z, face + (r() - 0.5) * 2.4, 0.2 + r() * 0.6);
      for (let i = 0; i < 4; i++) { const w = part(B.MeshBuilder.CreateCylinder("osWhip", { diameter: 0.35, height: 18 + r() * 12, tessellation: 5 }, scene), dark); w.position.set(Math.cos(i * 1.57) * 8, 18, Math.sin(i * 1.57) * 8); }
      lights.push({ m: port, at: new B.Vector3(-ring / 2 - 13.5, 0, 0) }, { m: starboard, at: new B.Vector3(ring / 2 + 13.5, 0, 0) }, { m: strobe, at: new B.Vector3(0, 57.6, 0) });
    }
    for (const l of lights) part(B.MeshBuilder.CreateSphere("osLight", { diameter: 1.3, segments: 6 }, scene), l.m).position.copyFrom(l.at);
    const names = new Map<B.Material, string>([[hull, "osHullMesh"], [dark, "osDarkMesh"], [solar, "osSolarMesh"], [dish, "osDishMesh"], [glass, "osLitMesh"]]);
    meshes = mergeByMaterial(parts, (first) => names.get(first.material!) ?? first.name);
    for (const m of meshes) { m.parent = root; addOutside(m); }
  };

  runningLights(scene, root, { port, starboard, strobe });
  // Tilted so the ring is seen at an angle.
  root.rotation.set(-0.42, 0.5, 0.12);
  root.setEnabled(false);
  return {
    root,
    setVisible(on) { root.setEnabled(on); },
    setAngle: moored.setAngle,
    setFar: moored.setFar,
    setStation({ seed, labs }) {
      const key = `${seed}|${labs}`;
      if (key === built) return;
      built = key;
      build(seed, labs);
    },
  };
}
