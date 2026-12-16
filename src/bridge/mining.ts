import * as B from "@babylonjs/core";
import { rockMesh } from "./belt";
import { flareTexture } from "./blasts";
import { mulberry32 } from "../shared/seeded";

/**
 * Mining at a belt site, seen from the bridge (the user's request, 7 December 2026): the site's rock ahead and a
 * little to port, the laser drill's beam playing over its face in bursts, sparks and dust flying off where it cuts;
 * and the mining drones, each a pair of lights, flying out to the rock, working at it a while, and coming back to the
 * hold under the nose with a lump of it.
 *
 * Nearer than it really is, as the stations are (house rule on looks): a rock some 70 m across, 450 m off.
 */
export interface Mining {
  /**
   * `site`: the ship is at a site (its rock is out there). `work`: what is at work now, the drones out and the drills
   * cutting (shared/prospect.ts MineDay.work); null for none.
   */
  set(site: boolean, work: { drones: number; drills: number } | null): void;
}

/**
 * The site's rock: its centre and its size (m). A little left of dead ahead and a few degrees up, in the middle of
 * the forward windows as seen from the back of the bridge (clear of the pilot's head and the frame above), and small
 * enough to fit them.
 */
const ROCK = new B.Vector3(-25, 24, 450), ROCK_SIZE = new B.Vector3(36, 27, 32);
/**
 * Where the drill fires from: a turret under the nose to starboard, so the beam crosses the windows to the rock
 * (from the fight's gun place above and behind the bridge, pirate.ts, little of it showed).
 */
const GUN = new B.Vector3(16, -8, 30);
/** Where the drones come and go: the hold's hatch, under the nose. */
const BAY = new B.Vector3(0, -14, 22);
/** At most this many drones shown (two sets, ten). */
const MAX_DRONES = 10;
/** A drone's round, seconds: out, working at the rock, back, in the hold. */
const OUT = 11, WORK = 5, BACK = 12, IN = 3, ROUND = OUT + WORK + BACK + IN;
/** The drill's bursts: on, then off, seconds. */
const BURST = 4.5, PAUSE = 1.6;
const DRILL_BEAM = new B.Color3(0.55, 0.8, 1);

const smooth = (x: number) => x * x * (3 - 2 * x);

export function buildMining(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void): Mining {
  const flare = flareTexture(scene);
  const root = new B.TransformNode("mining", scene);
  root.setEnabled(false);
  const glow = (name: string, c: B.Color3) => {
    const m = new B.StandardMaterial(name, scene);
    m.disableLighting = true;
    m.diffuseColor = B.Color3.Black();
    m.emissiveColor = c;
    return m;
  };

  // The rock, darker than the field's: dusty grey-brown, scarred.
  const rockMat = new B.PBRMaterial("miningRock", scene);
  rockMat.albedoColor = new B.Color3(0.66, 0.58, 0.5);
  rockMat.metallic = 0;
  rockMat.roughness = 0.8;
  rockMat.environmentIntensity = 0.05;
  const rock = rockMesh(scene, "miningRock", 77, 0.45);
  rock.material = rockMat;
  rock.parent = root;
  rock.position.copyFrom(ROCK);
  rock.scaling.copyFrom(ROCK_SIZE);
  addOutside(rock);
  const radius = Math.min(ROCK_SIZE.x, ROCK_SIZE.y, ROCK_SIZE.z) * 0.92;
  /** A point on the rock's face, `dir` from its centre (roughly: the rock is lumpy, so a little inside it). */
  const onFace = (dir: B.Vector3) => ROCK.add(dir.normalize().scale(radius));
  const towards = (from: B.Vector3) => from.subtract(ROCK).normalize();

  // The drill's beam: a long thin cone from the turret to the face, flickering while it cuts.
  const beamMat = glow("miningBeam", DRILL_BEAM.clone());
  const beam = B.MeshBuilder.CreateCylinder("miningBeam", { height: 1, diameterTop: 1, diameterBottom: 0.15, tessellation: 6 }, scene);
  beam.material = beamMat;
  beam.parent = root;
  beam.isPickable = false;
  beam.rotationQuaternion = new B.Quaternion();
  addOutside(beam);
  // Where it cuts: a white-hot spot, sparks flung off the face, and dust drifting out.
  const cut = new B.TransformNode("miningCut", scene);
  cut.parent = root;
  const spot = B.MeshBuilder.CreateSphere("miningSpot", { diameter: 1, segments: 8 }, scene);
  spot.material = glow("miningSpot", new B.Color3(1.4, 1.2, 1));
  spot.parent = cut;
  spot.isPickable = false;
  addOutside(spot);
  const particles = (name: string, n: number, blend: number, c1: B.Color4, c2: B.Color4, dead: B.Color4) => {
    const p = new B.ParticleSystem(name, n, scene);
    p.particleTexture = flare;
    p.blendMode = blend;
    p.emitter = cut as unknown as B.AbstractMesh;
    p.color1 = c1; p.color2 = c2; p.colorDead = dead;
    p.emitRate = 0;
    p.start();
    return p;
  };
  const sparks = particles("miningSparks", 400, B.ParticleSystem.BLENDMODE_ADD,
    new B.Color4(1, 0.95, 0.75, 1), new B.Color4(1, 0.6, 0.25, 1), new B.Color4(0.5, 0.1, 0, 0));
  sparks.minEmitPower = 8; sparks.maxEmitPower = 26;
  sparks.minLifeTime = 0.6; sparks.maxLifeTime = 1.6;
  sparks.minSize = 0.4; sparks.maxSize = 1.1;
  const dust = particles("miningDust", 200, B.ParticleSystem.BLENDMODE_STANDARD,
    new B.Color4(0.55, 0.5, 0.45, 0.35), new B.Color4(0.45, 0.4, 0.36, 0.25), new B.Color4(0.3, 0.28, 0.26, 0));
  dust.minEmitPower = 2; dust.maxEmitPower = 6;
  dust.minLifeTime = 3; dust.maxLifeTime = 6;
  dust.minSize = 2; dust.maxSize = 5;
  dust.addSizeGradient(0, 0.6);
  dust.addSizeGradient(1, 2.6);

  // The drones: a squat dark body, a lamp each side (amber to port, white to starboard), a blue drive glow astern,
  // and the lump it brings back slung beneath.
  const bodyMat = new B.PBRMaterial("droneBody", scene);
  bodyMat.albedoColor = new B.Color3(0.25, 0.26, 0.28);
  bodyMat.metallic = 0.6;
  bodyMat.roughness = 0.45;
  const amber = glow("droneAmber", new B.Color3(1, 0.6, 0.15)), white = glow("droneWhite", new B.Color3(1, 1, 1));
  const drive = glow("droneDrive", new B.Color3(0.45, 0.7, 1));
  const lumpMat = rockMat.clone("droneLump");
  const r = mulberry32(4242);
  const drones = Array.from({ length: MAX_DRONES }, (_, i) => {
    const node = new B.TransformNode(`drone${i}`, scene);
    node.parent = root;
    // Twice their size, so they can be made out at the rock (house rule on looks, as the rock is nearer than it is).
    node.scaling.setAll(2);
    const part = (m: B.Mesh, mat: B.Material, x: number, y: number, z: number) => {
      m.material = mat; m.parent = node; m.position.set(x, y, z); m.isPickable = false; addOutside(m); return m;
    };
    part(B.MeshBuilder.CreateBox(`droneBody${i}`, { width: 3, height: 1.2, depth: 3.6 }, scene), bodyMat, 0, 0, 0);
    part(B.MeshBuilder.CreateSphere(`droneLampP${i}`, { diameter: 0.9, segments: 6 }, scene), amber, -1.8, 0.2, 0.6);
    part(B.MeshBuilder.CreateSphere(`droneLampS${i}`, { diameter: 0.9, segments: 6 }, scene), white, 1.8, 0.2, 0.6);
    part(B.MeshBuilder.CreateSphere(`droneDrive${i}`, { diameter: 1.1, segments: 6 }, scene), drive, 0, 0, -2);
    const lump = rockMesh(scene, `droneLump${i}`, 900 + i, 0.5);
    lump.material = lumpMat;
    lump.parent = node;
    lump.position.set(0, -2, 0);
    lump.scaling.setAll(1.6 + r() * 0.8);
    lump.isPickable = false;
    addOutside(lump);
    // Each its own way out and back (a curve off to one side and up or down), to its own place on the rock.
    const sway = new B.Vector3((r() - 0.5) * 160, (r() - 0.3) * 90, 0);
    return { node, lump, sway, phase: (i / MAX_DRONES) * ROUND + r() * 2, trip: -1, target: ROCK.clone() };
  });

  let work: Parameters<Mining["set"]>[1] = null, here = false;
  const start = performance.now();
  const at = new B.Vector3(), ahead = new B.Vector3(), aim = new B.Vector3();
  /** A point on the curve from the bay to the rock (u 0 to 1), bowed by `sway`. */
  const along = (target: B.Vector3, sway: B.Vector3, u: number, out: B.Vector3) => {
    const mid = BAY.add(target).scale(0.5).add(sway);
    const a = 1 - u;
    out.set(
      a * a * BAY.x + 2 * a * u * mid.x + u * u * target.x,
      a * a * BAY.y + 2 * a * u * mid.y + u * u * target.y,
      a * a * BAY.z + 2 * a * u * mid.z + u * u * target.z,
    );
  };

  scene.onBeforeRenderObservable.add(() => {
    if (!here) return;
    const t = (performance.now() - start) / 1000;
    rock.rotation.y = t * 0.006;
    if (!work) {
      beam.setEnabled(false); spot.setEnabled(false);
      for (const d of drones) d.node.setEnabled(false);
      return;
    }

    // The drill: in bursts, the beam wandering slowly over the face nearest the ship.
    const firing = work.drills > 0 && t % (BURST + PAUSE) < BURST;
    beam.setEnabled(firing);
    spot.setEnabled(firing);
    sparks.emitRate = firing ? 70 * Math.min(3, work.drills) : 0;
    dust.emitRate = firing ? 10 : 0;
    if (firing) {
      const n = towards(GUN);
      const side = B.Vector3.Cross(n, B.Axis.Y).normalize(), up = B.Vector3.Cross(side, n).normalize();
      const w = Math.floor(t / (BURST + PAUSE));
      const dir = n.add(side.scale(0.35 * Math.sin(t * 0.21 + w * 1.7))).add(up.scale(0.25 * Math.sin(t * 0.33 + w)));
      cut.position.copyFrom(onFace(dir));
      // The sparks and dust fly off the face, out from where it is cut.
      const out = dir.normalize();
      sparks.direction1 = out.add(side.scale(-0.8)).add(up.scale(-0.8));
      sparks.direction2 = out.add(side.scale(0.8)).add(up.scale(0.8));
      dust.direction1 = out.add(side.scale(-0.5)).add(up.scale(-0.5));
      dust.direction2 = out.add(side.scale(0.5)).add(up.scale(0.5));
      spot.scaling.setAll(2 + Math.sin(t * 40));
      const d = cut.position.subtract(GUN), len = d.length();
      beam.position.copyFrom(GUN.add(d.scale(0.5)));
      B.Quaternion.FromUnitVectorsToRef(B.Axis.Y, d.scale(1 / len), beam.rotationQuaternion!);
      const width = 0.6 + len * 0.0035;
      beam.scaling.set(width, len, width);
      const k = 0.8 + 0.2 * Math.sin(t * 57) * Math.sin(t * 23);
      beamMat.emissiveColor.copyFrom(DRILL_BEAM.scale(1.8 * k));
    }

    // The drones, each round its own cycle: out to the rock, working at it, back with a lump, a moment in the hold.
    for (const [i, d] of drones.entries()) {
      const show = i < work.drones;
      if (!show) { d.node.setEnabled(false); continue; }
      const c = (t + d.phase) % ROUND, trip = Math.floor((t + d.phase) / ROUND);
      // A new place on the rock each trip, on the side facing the ship.
      if (trip !== d.trip) {
        d.trip = trip;
        const n = towards(BAY), side = B.Vector3.Cross(n, B.Axis.Y).normalize(), up = B.Vector3.Cross(side, n).normalize();
        const rr = mulberry32(trip * 31 + i * 977);
        d.target.copyFrom(onFace(n.add(side.scale((rr() - 0.5) * 1.6)).add(up.scale((rr() - 0.5) * 1.2))).add(n.scale(4)));
      }
      const inHold = c >= OUT + WORK + BACK;
      d.node.setEnabled(!inHold);
      if (inHold) continue;
      if (c < OUT) {
        const u = smooth(c / OUT);
        along(d.target, d.sway, u, at);
        along(d.target, d.sway, Math.min(1, u + 0.02), ahead);
        d.lump.setEnabled(false);
      } else if (c < OUT + WORK) {
        // At the rock: nosed in, jiggling a little as it cuts and grabs.
        const k = c - OUT;
        at.copyFrom(d.target).addInPlaceFromFloats(Math.sin(k * 7 + i) * 0.4, Math.sin(k * 5) * 0.3, 0);
        ahead.copyFrom(ROCK);
        d.lump.setEnabled(k > WORK * 0.6);
      } else {
        const u = 1 - smooth((c - OUT - WORK) / BACK);
        along(d.target, d.sway.scale(-0.6), u, at);
        along(d.target, d.sway.scale(-0.6), Math.max(0, u - 0.02), ahead);
        d.lump.setEnabled(true);
      }
      d.node.position.copyFrom(at);
      aim.copyFrom(ahead);
      if (B.Vector3.DistanceSquared(at, aim) > 1e-4) d.node.lookAt(aim);
    }
  });

  return {
    set(site, next) {
      work = site && next && (next.drones > 0 || next.drills > 0) ? next : null;
      if (site !== here) { here = site; root.setEnabled(site); }
      if (!work) { sparks.emitRate = 0; dust.emitRate = 0; }
    },
  };
}
