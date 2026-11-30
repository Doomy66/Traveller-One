import * as B from "@babylonjs/core";

/**
 * Cargo coming aboard or going off, seen from the bridge (the user's request, 30 November 2026): landed at a
 * starport, while freight, mail or trade goods are being loaded or sold, grav trucks glide a metre or two over
 * the apron between a loading point out on it and the ship's nose: one coming in while the other goes out, a
 * container on each going one way and the truck coming back empty the other. Only at a ground starport (the user's word): not
 * docked at a station, nor landed in the wilds.
 *
 * A container comes in on each pallet while loading (or buying), and goes out while selling; a pallet with nothing
 * to carry goes empty. One reaching the ship is out of sight a moment, in the hold, then turns back.
 */
export interface Cargo {
  /** The cargo moving now, and which way the containers go (in, out, or both); null for none. */
  set(job: { in: boolean; out: boolean } | null): void;
}

/** The ground under the ship is at -6 (landed.ts GROUND_Y); the pallets glide 1.6 m over it. */
const GROUND_Y = -6, GLIDE = 1.6;
/**
 * Where the pallets meet the ship, under the nose to starboard; and the loading point, well out ahead to port. From
 * the bridge the apron within 140 m or so is hidden under the consoles, so the run goes across the view, out where
 * it can be seen, and a pallet coming in passes out of sight beneath the nose.
 */
const HOLD = new B.Vector3(9, GROUND_Y + GLIDE, 24);
const DEPOT = new B.Vector3(-230, GROUND_Y + GLIDE, 260);
/**
 * How many pallets (two, half a round apart: one coming in while the other goes out, the user's word), how far apart
 * the two lanes are (m), their speed (m/s), and the seconds out of sight at each end.
 */
const PODS = 2, LANE = 8, SPEED = 10, DWELL = 3;

const smooth = (x: number) => x * x * (3 - 2 * x);

export function buildCargo(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void): Cargo {
  const pbr = (name: string, rgb: [number, number, number], metal = 0.5, rough = 0.5) => {
    const m = new B.PBRMaterial(name, scene);
    m.albedoColor = new B.Color3(...rgb);
    m.metallic = metal;
    m.roughness = rough;
    m.environmentIntensity = 0.3;
    return m;
  };
  const glow = (name: string, rgb: [number, number, number]) => {
    const m = new B.StandardMaterial(name, scene);
    m.emissiveColor = new B.Color3(...rgb);
    m.diffuseColor = B.Color3.Black();
    m.disableLighting = true;
    return m;
  };
  // Containers in the usual liveries; the pallets dark steel with a yellow cab.
  const boxMats = ([[0.85, 0.45, 0.12], [0.2, 0.36, 0.6], [0.7, 0.72, 0.74], [0.55, 0.16, 0.12], [0.3, 0.45, 0.3], [0.86, 0.82, 0.7]] as [number, number, number][])
    .map((c, i) => pbr(`cargoBox${i}`, c, 0.35, 0.6));
  const steel = pbr("cargoSteel", [0.18, 0.19, 0.21], 0.7, 0.45), cab = pbr("cargoCab", [0.85, 0.66, 0.14], 0.3, 0.5);
  const amber = glow("cargoAmber", [1, 0.6, 0.15]), lift = glow("cargoLift", [0.45, 0.7, 1]);

  const root = new B.TransformNode("cargo", scene);
  root.setEnabled(false);
  const pods = Array.from({ length: PODS }, (_, i) => {
    const pod = new B.TransformNode(`cargoPod${i}`, scene);
    pod.parent = root;
    const part = (m: B.Mesh, mat: B.Material, x: number, y: number, z: number) => {
      m.material = mat; m.parent = pod; m.position.set(x, y, z); m.isPickable = false; addOutside(m); return m;
    };
    // Facing +z, the way it travels: a grav truck, its bed along the bottom, the cab in front with its lamp, the
    // lift's glow under it, and a 12 m container on the bed.
    part(B.MeshBuilder.CreateBox(`cargoBed${i}`, { width: 3.4, height: 0.6, depth: 15 }, scene), steel, 0, -1.4, 0);
    part(B.MeshBuilder.CreateBox(`cargoCab${i}`, { width: 3.2, height: 2.6, depth: 2.4 }, scene), cab, 0, 0.2, 6.2);
    const lamp = part(B.MeshBuilder.CreateSphere(`cargoLamp${i}`, { diameter: 0.7, segments: 6 }, scene), amber, 0, 1.75, 6.2);
    const under = part(B.MeshBuilder.CreatePlane(`cargoLift${i}`, { width: 3, height: 14 }, scene), lift, 0, -1.72, 0);
    under.rotation.x = Math.PI / 2;
    const box = part(B.MeshBuilder.CreateBox(`cargoContainer${i}`, { width: 3, height: 3, depth: 12 }, scene), boxMats[i % boxMats.length]!, 0, 0.4, -1.2);
    return { pod, box, lamp };
  });

  let job: Parameters<Cargo["set"]>[0] = null;
  const start = performance.now();
  // Across the run, to starboard of the way in: the lane coming in on one side, going out on the other.
  const side = B.Vector3.Cross(HOLD.subtract(DEPOT), B.Axis.Y).normalize();
  const leg = B.Vector3.Distance(DEPOT, HOLD) / SPEED, cycle = 2 * (leg + DWELL);
  const at = new B.Vector3(), ahead = new B.Vector3();
  /** A point along the run (0 the loading point, 1 the ship), on lane +1 (coming in) or -1 (going out). */
  const pointAt = (u: number, lane: number, out: B.Vector3) => {
    B.Vector3.LerpToRef(DEPOT, HOLD, u, out);
    out.addInPlace(side.scale(lane * LANE));
  };

  scene.onBeforeRenderObservable.add(() => {
    if (!job) return;
    const t = (performance.now() - start) / 1000;
    for (const [i, p] of pods.entries()) {
      // Each pallet its own way round the cycle: in, a moment in the hold, out, a moment at the loading point.
      const c = (t + (i / PODS) * cycle) % cycle;
      const inbound = c < leg, outbound = c >= leg + DWELL && c < 2 * leg + DWELL;
      p.pod.setEnabled(inbound || outbound);
      if (!inbound && !outbound) continue;
      const k = inbound ? c / leg : (c - leg - DWELL) / leg;
      // Easing off at each end: slow away, slow in.
      const u = inbound ? smooth(k) : 1 - smooth(k), lane = inbound ? 1 : -1;
      pointAt(u, lane, at);
      pointAt(inbound ? 1 : 0, lane, ahead);
      p.pod.position.copyFrom(at);
      if (B.Vector3.DistanceSquared(at, ahead) > 1e-4) p.pod.lookAt(ahead);
      // A container on the way in while loading, on the way out while selling; else the pallet goes empty.
      p.box.setEnabled(inbound ? job.in : job.out);
      p.lamp.setEnabled(Math.floor((t + i * 0.37) * 1.4) % 2 === 0);
    }
  });

  return {
    set(next) {
      job = next;
      root.setEnabled(!!next);
    },
  };
}
