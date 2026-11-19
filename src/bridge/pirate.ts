import * as B from "@babylonjs/core";
import type { CombatState } from "../shared/combat/engine";
import type { Band } from "../shared/combat/ships";

/**
 * The pirate ship in a fight, outside the windows, at its true size for the
 * range it is at (docs/design.md, Ship combat). Alongside or within Close
 * (up to 10 km) its hull can be made out: a hull of its type, length from its
 * tonnage, a turret on its back that flashes as it fires, and the glow of its
 * drive while it manoeuvres. At Short range (up to 1,250 km) a ship that size
 * is far too small to see as more than a point of sunlight, and at Medium a
 * faint one; further off it can't be seen at all, only on the sensors.
 *
 * The camera sees no further than 20 km, so the point of light is drawn nearer,
 * at a size that keeps it the same few pixels across.
 */
export interface PirateOut {
  /** The fight now (or none): shows, places and turns the pirate ship. */
  set(c: CombatState | null): void;
  /** Turn it round the ship as the ship turns (as the traffic turns), so it keeps its place in space. */
  setAngle(radians: number): void;
}

/** How far off it sits in each band (metres): somewhere inside each, nearer the near edge. */
const DISTANCE: Readonly<Record<Band, number>> = {
  adjacent: 300, close: 3_000, short: 150_000, medium: 4_000_000, long: 15_000_000, veryLong: 35_000_000, distant: 60_000_000,
};
/** Beyond this the hull can't be drawn (the camera's far limit) or seen; a point of light stands in. */
const HULL_LIMIT = 12_000;
/** How bright the point of light is by band: sunlight off a small hull, fainter with distance. */
const GLINT: Partial<Record<Band, number>> = { short: 1, medium: 0.35 };

export function buildPirate(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void): PirateOut {
  const hullMat = new B.PBRMaterial("pirateHull", scene);
  hullMat.albedoColor = new B.Color3(0.42, 0.41, 0.4);
  hullMat.metallic = 0.55;
  hullMat.roughness = 0.45;
  hullMat.environmentIntensity = 0.12;
  // A little light of its own (reflected glow, lit ports), so its shadowed side isn't lost against black space.
  hullMat.emissiveColor = new B.Color3(0.05, 0.05, 0.055);
  const trimMat = new B.PBRMaterial("pirateTrim", scene);
  trimMat.albedoColor = new B.Color3(0.45, 0.08, 0.06);
  trimMat.metallic = 0.3;
  trimMat.roughness = 0.6;
  trimMat.environmentIntensity = 0.1;
  const glowMat = (name: string, c: B.Color3) => {
    const m = new B.StandardMaterial(name, scene);
    m.disableLighting = true;
    m.diffuseColor = B.Color3.Black();
    m.emissiveColor = c;
    return m;
  };
  const driveMat = glowMat("pirateDrive", new B.Color3(0.22, 0.34, 0.6));
  const flashMat = glowMat("pirateFlash", new B.Color3(1, 0.35, 0.25));
  const glintMat = glowMat("pirateGlint", new B.Color3(1, 0.97, 0.9));
  const portMat = glowMat("piratePorts", new B.Color3(1, 0.78, 0.45));
  const redMat = glowMat("piratePortLamp", new B.Color3(1, 0.12, 0.08)), greenMat = glowMat("pirateStbdLamp", new B.Color3(0.15, 1, 0.3));

  const root = new B.TransformNode("pirateShip", scene);
  root.setEnabled(false);
  const glint = B.MeshBuilder.CreateSphere("pirateGlint", { diameter: 1, segments: 6 }, scene);
  glint.material = glintMat;
  glint.isPickable = false;
  glint.setEnabled(false);
  addOutside(glint);

  let parts: B.Mesh[] = [], plume: B.Mesh | null = null, flash: B.Mesh | null = null, built = "";

  /** A hull of the pirate's type, its length from its tonnage, nose along +z. */
  const build = (type: string, tons: number) => {
    for (const m of parts) m.dispose();
    parts = [];
    const len = 9 * Math.cbrt(tons);
    const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0, mat: B.Material = hullMat) => {
      const m = B.MeshBuilder.CreateBox("pirateBox", { width: w, height: h, depth: d }, scene);
      m.position.set(x, y, z);
      m.material = mat;
      parts.push(m);
      return m;
    };
    const t = type.toLowerCase();
    if (t.includes("scout") || t.includes("courier")) {
      // The Type S wedge: a flat triangle, the drive across its broad stern.
      const w = B.MeshBuilder.CreateCylinder("pirateWedge", { diameter: len * 1.15, height: len * 0.16, tessellation: 3 }, scene);
      w.rotation.y = Math.PI / 2;
      w.scaling.set(1, 1, 0.85);
      w.material = hullMat;
      parts.push(w);
      box(len * 0.18, len * 0.12, len * 0.3, 0, len * 0.1, -len * 0.05);
      box(len * 0.5, len * 0.05, len * 0.06, 0, 0, -len * 0.3, trimMat);
    } else if (t.includes("corsair")) {
      // Long and lean, a sharp nose, fins aft.
      box(len * 0.22, len * 0.18, len * 0.85);
      const nose = B.MeshBuilder.CreateCylinder("pirateNose", { diameterTop: 0, diameterBottom: len * 0.24, height: len * 0.3, tessellation: 4 }, scene);
      nose.rotation.x = Math.PI / 2;
      nose.rotation.z = Math.PI / 4;
      nose.position.z = len * 0.57;
      nose.material = hullMat;
      parts.push(nose);
      box(len * 0.7, len * 0.03, len * 0.18, 0, 0, -len * 0.3);
      box(len * 0.03, len * 0.3, len * 0.18, 0, len * 0.15, -len * 0.33, trimMat);
      box(len * 0.23, len * 0.02, len * 0.6, 0, len * 0.1, 0, trimMat);
    } else if (t.includes("safari")) {
      // A boxy hull under a broad observation dome.
      box(len * 0.4, len * 0.25, len * 0.8);
      const dome = B.MeshBuilder.CreateSphere("pirateDome", { diameter: len * 0.32, segments: 10, slice: 0.5 }, scene);
      dome.position.set(0, len * 0.125, len * 0.15);
      dome.material = trimMat;
      parts.push(dome);
      const nose = B.MeshBuilder.CreateCylinder("pirateNose", { diameterTop: len * 0.12, diameterBottom: len * 0.34, height: len * 0.2, tessellation: 8 }, scene);
      nose.rotation.x = Math.PI / 2;
      nose.position.z = len * 0.5;
      nose.material = hullMat;
      parts.push(nose);
    } else {
      // A trader's lifting body: a broad, flattened fuselage, stub wings, a raised bridge.
      box(len * 0.32, len * 0.2, len * 0.85);
      const nose = B.MeshBuilder.CreateCylinder("pirateNose", { diameterTop: len * 0.08, diameterBottom: len * 0.28, height: len * 0.25, tessellation: 6 }, scene);
      nose.rotation.x = Math.PI / 2;
      nose.position.z = len * 0.54;
      nose.scaling.set(1.15, 1, 0.7);
      nose.material = hullMat;
      parts.push(nose);
      box(len * 0.95, len * 0.04, len * 0.3, 0, -len * 0.04, -len * 0.18);
      box(len * 0.16, len * 0.08, len * 0.2, 0, len * 0.13, len * 0.25);
      box(len * 0.33, len * 0.03, len * 0.5, 0, len * 0.09, -len * 0.05, trimMat);
    }
    // Lit ports down each side, and running lights at the beam: red to port, green to starboard.
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) box(len * 0.004, len * 0.02, len * 0.035, side * len * 0.162, len * 0.03, len * (0.25 - k * 0.09), portMat);
      const lamp = B.MeshBuilder.CreateSphere("pirateLamp", { diameter: len * 0.045, segments: 6 }, scene);
      lamp.position.set(side * len * 0.45, 0, -len * 0.18);
      lamp.material = side < 0 ? redMat : greenMat;
      parts.push(lamp);
    }
    // The turret on its back: a squat drum and a barrel, and the flash it fires with.
    const top = len * 0.13;
    const drum = B.MeshBuilder.CreateCylinder("pirateTurret", { diameter: len * 0.12, height: len * 0.05, tessellation: 12 }, scene);
    drum.position.set(0, top, -len * 0.15);
    drum.material = hullMat;
    parts.push(drum);
    box(len * 0.025, len * 0.025, len * 0.14, 0, top + len * 0.01, -len * 0.06);
    flash = B.MeshBuilder.CreateSphere("pirateFlash", { diameter: len * 0.08, segments: 6 }, scene);
    flash.position.set(0, top + len * 0.01, len * 0.02);
    flash.material = flashMat;
    flash.setEnabled(false);
    parts.push(flash);
    plume = B.MeshBuilder.CreateSphere("pirateDrive", { diameter: len * 0.16, segments: 8 }, scene);
    plume.position.set(0, 0, -len * 0.5);
    plume.scaling.set(1, 0.55, 1.6);
    plume.material = driveMat;
    parts.push(plume);
    for (const m of parts) { m.parent = root; m.isPickable = false; addOutside(m); }
  };

  // Where it is: a bearing off the bow and a little above or below, from the fight's dice; how far, eased.
  let bearing = 0.4, rise = 0.05, dist = DISTANCE.medium, target = DISTANCE.medium;
  let angle = 0, flee = false, moving = false, alongside = false, shown = false, flashUntil = 0, seenLog = 0;
  let glintLevel = 0;
  let last = performance.now();

  scene.onBeforeRenderObservable.add(() => {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    if (!shown) return;
    // Eased in log distance: a band change plays out over a few seconds, however few frames are drawn.
    dist *= Math.pow(target / dist, 1 - Math.exp(-dt * 1.2));
    const c = Math.cos(angle), s = Math.sin(angle);
    const dir = new B.Vector3(Math.sin(bearing) * Math.cos(rise), Math.sin(rise), Math.cos(bearing) * Math.cos(rise));
    const turned = new B.Vector3(dir.x * c + dir.z * s, dir.y, -dir.x * s + dir.z * c);
    const hullSeen = dist <= HULL_LIMIT;
    root.setEnabled(hullSeen);
    glint.setEnabled(!hullSeen && glintLevel > 0);
    if (hullSeen) {
      root.position.copyFrom(turned.scale(dist));
      // Nose towards us closing in; away running; alongside, parallel to us.
      const toUs = Math.atan2(-turned.x, -turned.z);
      root.rotation.y = alongside ? angle : flee ? toUs + Math.PI : toUs + 0.35;
      plume?.setEnabled(!alongside && (moving || flee));
      flash?.setEnabled(now < flashUntil && Math.floor(now / 45) % 2 === 0);
    } else if (glintLevel > 0) {
      // Drawn at 15 km, the same few pixels across wherever it really is; it twinkles a little as it tumbles.
      glint.position.copyFrom(turned.scale(15_000));
      glint.scaling.setAll(45 * glintLevel * (0.85 + 0.15 * Math.sin(now / 370)));
      glintMat.emissiveColor.set(glintLevel, glintLevel * 0.97, glintLevel * 0.9);
    }
  });

  return {
    set(fight) {
      const pirate = fight?.ships.pirate;
      shown = !!pirate && fight!.outcome !== "pirates destroyed" && fight!.outcome !== "escaped" && fight!.outcome !== "jumped";
      if (!shown || !fight || !pirate) { root.setEnabled(false); glint.setEnabled(false); return; }
      const key = `${fight.seed}|${pirate.type}|${pirate.tons}`;
      if (key !== built) {
        built = key;
        build(pirate.type, pirate.tons);
        // A bearing 15 to 40 degrees either side of the bow, a little above or below: in the windows.
        const r = fight.seed % 1000 / 1000;
        bearing = (r < 0.5 ? -1 : 1) * (0.26 + (r % 0.5) * 0.9);
        // Above the line of the consoles, in the upper part of the windows.
        rise = 0.06 + ((fight.seed >>> 10) % 100) / 100 * 0.1;
        dist = DISTANCE[fight.range];
        seenLog = fight.log.length;
      }
      alongside = !!fight.docked;
      target = alongside ? 90 : DISTANCE[fight.range];
      flee = !!fight.fleeing;
      moving = fight.turns.pirate.intent.move !== "hold";
      glintLevel = GLINT[fight.range] ?? 0;
      // Its turret flashes for each shot it has fired since last time.
      const fresh = fight.log.slice(seenLog);
      seenLog = fight.log.length;
      if (fresh.some((l) => l.side === "pirate" && (l.fx === "hit" || l.fx === "miss" || l.fx === "shot"))) flashUntil = performance.now() + 700;
    },
    setAngle(radians) { angle = radians; },
  };
}
