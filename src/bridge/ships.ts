import * as B from "@babylonjs/core";
import { mergeFixed, merging } from "./merge";

/**
 * Other ships outside the windows: the traffic within short range of the ship
 * (shared/traffic.ts), each a small hull a kilometre or few away with its
 * navigation lights (red to port, green to starboard), a white strobe and,
 * under way, the glow of its drive. They drift slowly across the view; one
 * with its drive lit moves on faster.
 *
 * Built once, eight of them; set() says how many show and which are thrusting.
 */
export interface Ships {
  /** Show these ships (at most eight): for each, whether its drive is lit. */
  set(ships: readonly { thrusting: boolean }[]): void;
  /** Turn them all round the ship as it turns (radians, as the world and highport turn), so they keep their place in space. */
  setAngle(radians: number): void;
}

export function buildShips(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void): Ships {
  const MAX = 8;
  const hullMat = new B.PBRMaterial("trafficHull", scene);
  hullMat.albedoColor = new B.Color3(0.55, 0.57, 0.6);
  hullMat.metallic = 0.4;
  hullMat.roughness = 0.5;
  hullMat.environmentIntensity = 0.1;
  const glow = (name: string, c: B.Color3) => {
    const m = new B.StandardMaterial(name, scene);
    m.disableLighting = true;
    m.diffuseColor = B.Color3.Black();
    m.emissiveColor = c;
    return m;
  };
  const red = glow("trafficRed", new B.Color3(1, 0.15, 0.1)), green = glow("trafficGreen", new B.Color3(0.15, 1, 0.3));
  const white = glow("trafficWhite", new B.Color3(1, 1, 1)), drive = glow("trafficDrive", new B.Color3(0.5, 0.75, 1));

  // Every ship's lamps of one colour are copies of one small sphere (instances), so however many
  // ships show, their port lamps are a single draw call, and likewise the starboard lamps, the
  // strobes and the drive glows. The spheres themselves are not shown.
  const lampOf = (name: string, mat: B.Material) => {
    const s = B.MeshBuilder.CreateSphere(name, { diameter: 1, segments: 4 }, scene);
    s.material = mat;
    s.isPickable = false;
    s.isVisible = false;
    addOutside(s);
    return s;
  };
  const portLamp = lampOf("trafficPortLamp", red), stbdLamp = lampOf("trafficStbdLamp", green);
  const strobeLamp = lampOf("trafficStrobeLamp", white), driveLamp = lampOf("trafficDriveLamp", drive);

  // A seeded scatter: where each ship sits, which way it heads, how big it is.
  let seed = 1105;
  const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const ships = Array.from({ length: MAX }, (_, i) => {
    const root = new B.TransformNode(`trafficShip${i}`, scene);
    root.setEnabled(false);
    const len = 50 + r() * 70;
    const hull = B.MeshBuilder.CreateBox(`trafficHull${i}`, { width: len * 0.35, height: len * 0.18, depth: len }, scene);
    const nose = B.MeshBuilder.CreateCylinder(`trafficNose${i}`, { diameterTop: 0, diameterBottom: len * 0.3, height: len * 0.35, tessellation: 6 }, scene);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = len * 0.67;
    const lamp = (name: string, of: B.Mesh, x: number, y: number, z: number, d: number) => {
      // (Developing, unmerged: a sphere of its own, as each lamp used to be.)
      const s: B.AbstractMesh = merging.off ? of.clone(name) : of.createInstance(name);
      s.isVisible = true;
      s.position.set(x, y, z);
      s.scaling.setAll(d);
      return s;
    };
    const port = lamp(`trafficPort${i}`, portLamp, -len * 0.2, 0, 0, len * 0.06);
    const stbd = lamp(`trafficStbd${i}`, stbdLamp, len * 0.2, 0, 0, len * 0.06);
    const strobe = lamp(`trafficStrobe${i}`, strobeLamp, 0, len * 0.1, -len * 0.3, len * 0.07);
    const plume = lamp(`trafficDrive${i}`, driveLamp, 0, 0, -len * 0.55, len * 0.28);
    for (const m of [hull, nose]) m.material = hullMat;
    // The hull and its nose are one mesh (merge.ts), made here about the origin and hung on the ship.
    const body = mergeFixed([hull, nose], `trafficHull${i}`);
    for (const m of [body, port, stbd, strobe, plume]) { m.parent = root; m.isPickable = false; addOutside(m); }
    // Ahead and to the sides, about eye level, a kilometre or several away.
    const a = (r() - 0.5) * Math.PI * 1.4, d = 900 + r() * 3500;
    root.position.set(Math.sin(a) * d, 20 + (r() - 0.4) * 400, Math.cos(a) * d);
    root.rotation.y = r() * Math.PI * 2;
    return { root, strobe, plume, base: root.position.clone(), heading: root.rotation.y, phase: r() * 10, thrusting: false };
  });

  let shown = 0, angle = 0;
  const start = performance.now();
  scene.onBeforeRenderObservable.add(() => {
    if (!shown) return;
    const t = (performance.now() - start) / 1000;
    for (let i = 0; i < shown; i++) {
      const s = ships[i]!;
      // Drift along the heading, faster with the drive lit; wrap round after a while so they stay in view.
      const speed = s.thrusting ? 6 : 0.8, run = ((t + s.phase * 30) * speed) % 1500 - 750;
      // Where it is in space, then turned round the ship by however far the ship has turned.
      const x = s.base.x + Math.sin(s.heading) * run, z = s.base.z + Math.cos(s.heading) * run;
      const c = Math.cos(angle), sn = Math.sin(angle);
      s.root.position.set(x * c + z * sn, s.base.y, -x * sn + z * c);
      s.root.rotation.y = s.heading + angle;
      s.strobe.setEnabled(Math.floor((t + s.phase) * 1.1) % 2 === 0);
    }
  });

  return {
    set(list) {
      const n = Math.min(MAX, list.length);
      for (let i = 0; i < MAX; i++) {
        const s = ships[i]!;
        const on = i < n;
        s.root.setEnabled(on);
        if (on) { s.thrusting = list[i]!.thrusting; s.plume.setEnabled(s.thrusting); }
      }
      shown = n;
    },
    setAngle(radians) { angle = radians; },
  };
}
