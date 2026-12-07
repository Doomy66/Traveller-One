import * as B from "@babylonjs/core";
import { mergeFixed } from "./merge";

/**
 * An asteroid belt outside the windows, for a ship at a belt (arriving, in
 * orbit, about to land at its starport): rocks of every size scattered in a
 * broad flat band ahead, a few big ones close by, the whole field drifting
 * slowly; and, at a belt with a starport, the port's own rock, bigger, with
 * its lights and a beacon.
 *
 * One rock mesh, roughed up from an icosphere and drawn many times over (thin
 * instances), so the field costs a draw call or two.
 */
export interface Belt {
  /**
   * Show the field: `share` how near the ship is (1 in the belt, 0 away), `port` whether the port rock is there,
   * `landed` whether the ship is down on the port's rock (the field is then all overhead, clear of the port's
   * buildings, and the port rock is the ground underfoot, not a rock out of the window).
   */
  set(share: number, port: boolean, landed?: boolean): void;
  meshes: B.Mesh[];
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

/**
 * A rock: an icosphere made lumpy (a few broad bulges and dents), then sliced
 * by random planes, flattening whatever sticks out past each cut into a face,
 * as broken rock does; drawn faceted.
 */
export function rockMesh(scene: B.Scene, name: string, seed: number, rough: number): B.Mesh {
  const m = B.MeshBuilder.CreateIcoSphere(name, { radius: 1, subdivisions: 3, flat: false }, scene);
  const r = mulberry32(seed);
  const pos = m.getVerticesData(B.VertexBuffer.PositionKind)!;
  const bulges = Array.from({ length: 7 }, () => ({ d: new B.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), k: (r() - 0.45) * 0.9 * rough * 2 }));
  // Cuts: planes at a random distance from the centre, each shaving a side flat.
  const cuts = Array.from({ length: 5 + Math.floor(r() * 5) }, () => ({ n: new B.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), c: 0.55 + r() * 0.35 }));
  const moved = new Map<string, B.Vector3>();
  for (let i = 0; i < pos.length; i += 3) {
    const key = `${pos[i]!.toFixed(4)},${pos[i + 1]!.toFixed(4)},${pos[i + 2]!.toFixed(4)}`;
    let p = moved.get(key);
    if (!p) {
      const dir = new B.Vector3(pos[i]!, pos[i + 1]!, pos[i + 2]!).normalize();
      let f = 1 + (r() - 0.5) * 0.08;
      for (const g of bulges) f += g.k * Math.max(0, B.Vector3.Dot(dir, g.d)) ** 2;
      p = dir.scale(Math.max(0.35, f));
      for (const c of cuts) {
        const d = B.Vector3.Dot(p, c.n);
        if (d > c.c) p = p.subtract(c.n.scale(d - c.c));
      }
      moved.set(key, p);
    }
    pos[i] = p.x; pos[i + 1] = p.y; pos[i + 2] = p.z;
  }
  m.updateVerticesData(B.VertexBuffer.PositionKind, pos);
  m.convertToFlatShadedMesh();
  m.isPickable = false;
  return m;
}

export function buildBelt(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void): Belt {
  const root = new B.TransformNode("belt", scene);
  root.setEnabled(false);
  const mat = new B.PBRMaterial("beltRock", scene);
  // Icy brown: pale, a little glossy where the frost catches the sun; each rock tinted its own way (below).
  mat.albedoColor = new B.Color3(0.86, 0.82, 0.78);
  mat.metallic = 0;
  mat.roughness = 0.55;
  mat.directIntensity = 0.9;
  mat.environmentIntensity = 0.05;

  // The field: one rock shape, scattered; another for the big ones close by.
  // Several shapes, each drawn many times over, so the field isn't all one rock.
  const smalls = [7, 11, 23, 41].map((seed, i) => rockMesh(scene, `beltRocks${i}`, seed, 0.45));
  const bigs = [19, 53].map((seed, i) => rockMesh(scene, `beltBoulders${i}`, seed, 0.55));
  for (const m of [...smalls, ...bigs]) { m.material = mat; m.parent = root; addOutside(m); }
  const r = mulberry32(1105);
  const place = (n: number, minD: number, maxD: number, minS: number, maxS: number) => {
    const out: B.Matrix[] = [];
    for (let i = 0; i < n; i++) {
      // Mostly ahead and to the sides, in a band a few hundred metres thick, a little below the ship.
      const a = (r() - 0.5) * Math.PI * 1.7;
      const d = minD + (maxD - minD) * r() ** 0.8;
      // Spread about eye level so they show through the windows, a band a few hundred metres thick.
      const pos = new B.Vector3(Math.sin(a) * d, 30 + (r() - 0.35) * (0.16 * d + 120), Math.cos(a) * d);
      const s = minS * (maxS / minS) ** (r() ** 2.2);
      const scale = new B.Vector3(s * (0.7 + r() * 0.6), s * (0.6 + r() * 0.5), s * (0.7 + r() * 0.6));
      const rot = B.Quaternion.FromEulerAngles(r() * 6.3, r() * 6.3, r() * 6.3);
      out.push(B.Matrix.Compose(scale, rot, pos));
    }
    return out;
  };
  const toBuffer = (ms: B.Matrix[]) => {
    const buf = new Float32Array(ms.length * 16);
    ms.forEach((m, i) => m.copyToArray(buf, i * 16));
    return buf;
  };
  /** Each rock between dusty brown and frosted near-white, a hint of blue in the ice. */
  const ICE = new B.Color3(0.93, 0.95, 0.99), BROWN = new B.Color3(0.6, 0.47, 0.36);
  const tints = (n: number) => {
    const buf = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const c = B.Color3.Lerp(BROWN, ICE, 0.15 + 0.6 * r());
      buf.set([c.r, c.g, c.b, 1], i * 4);
    }
    return buf;
  };
  for (const m of smalls) {
    const at = place(175, 250, 12000, 4, 120);
    m.thinInstanceSetBuffer("matrix", toBuffer(at), 16, true);
    m.thinInstanceSetBuffer("color", tints(at.length), 4, true);
  }
  for (const m of bigs) {
    const at = place(7, 600, 5000, 60, 260);
    m.thinInstanceSetBuffer("matrix", toBuffer(at), 16, true);
    m.thinInstanceSetBuffer("color", tints(at.length), 4, true);
  }

  // The port's rock: big, ahead and to starboard, with its lights facing the ship and a beacon.
  const portRock = rockMesh(scene, "beltPortRock", 31, 0.4);
  // The port's rock in its own icy brown (thin-instance tints don't reach a plain mesh).
  const portMat = mat.clone("beltPortRockMat");
  portMat.albedoColor = B.Color3.Lerp(new B.Color3(0.6, 0.47, 0.36), new B.Color3(0.93, 0.95, 0.99), 0.45);
  portRock.material = portMat;
  portRock.parent = root;
  portRock.position.set(1500, 160, 2900);
  portRock.scaling.set(420, 300, 380);
  addOutside(portRock);
  const lights = new B.StandardMaterial("beltPortLights", scene);
  lights.emissiveColor = new B.Color3(1, 0.82, 0.5);
  lights.disableLighting = true;
  const beacon = new B.StandardMaterial("beltBeacon", scene);
  beacon.emissiveColor = new B.Color3(1, 0.2, 0.15);
  beacon.disableLighting = true;
  const port = new B.TransformNode("beltPort", scene);
  port.parent = root;
  // On the face towards the ship: from the rock's centre, back towards the bridge.
  const toShip = portRock.position.scale(-1).normalize();
  const face = portRock.position.add(toShip.scale(330));
  const lr = mulberry32(5);
  const dots: B.Mesh[] = [];
  for (let i = 0; i < 26; i++) {
    const d = B.MeshBuilder.CreateSphere("beltPortLight", { diameter: i < 2 ? 9 : 4 + lr() * 3, segments: 6 }, scene);
    d.material = i === 0 ? beacon : lights;
    d.parent = port;
    d.isPickable = false;
    // Scattered over the face, as a dome and pads would be.
    const side = B.Vector3.Cross(toShip, B.Axis.Y).normalize(), up = B.Vector3.Cross(side, toShip).normalize();
    const a = lr() * Math.PI * 2, rr = i === 0 ? 0 : 20 + lr() * 140;
    d.position = face.add(side.scale(Math.cos(a) * rr)).add(up.scale(Math.sin(a) * rr * 0.7));
    dots.push(d);
  }
  // The beacon blinks, so it stays its own mesh; the other twenty-five lights are one (merge.ts).
  mergeFixed(dots.slice(1), "beltPortLights").parent = port;

  let on = false, withPort = false, down = false;
  /** How far the field is lifted over a landing site: its lowest rocks (some 700 m below eye level) well clear of the buildings. */
  const LANDED_LIFT = 1000;
  const start = performance.now();
  scene.onBeforeRenderObservable.add(() => {
    if (!on) return;
    const t = (performance.now() - start) / 1000;
    // The field turns slowly about the ship, and the boulders and port rock tumble a little.
    root.rotation.y = t * 0.004;
    portRock.rotation.y = t * 0.01;
    dots[0]!.setEnabled(withPort && Math.floor(t * 1.2) % 2 === 0);
  });

  return {
    meshes: [...smalls, ...bigs, portRock],
    set(share, hasPort, landed = false) {
      const show = share > 0.25;
      if (show !== on) { on = show; root.setEnabled(show); }
      const rock = hasPort && !landed;
      if (rock !== withPort || landed !== down) { withPort = rock; down = landed; portRock.setEnabled(rock); port.setEnabled(rock); root.position.y = landed ? LANDED_LIFT : 0; }
    },
  };
}
