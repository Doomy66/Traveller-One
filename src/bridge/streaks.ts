import { scattered } from "../shared/seeded";
import * as B from "@babylonjs/core";

/**
 * The old moving starfield: dust and faint stars streaming past the canopy
 * while the ship is under way. The ship keeps pointing forward (+z); only its
 * speed changes, so the streaks lengthen as it accelerates to turnover and
 * shorten again as it brakes.
 */
export interface Streaks {
  /** 0 when stopped, 1 at the fastest the view shows (a log scale of real speed); `seen` 0 to 1 fades them (in air); `still`: the clock held, so they hang where they are. */
  setSpeed(share: number, seen?: number, still?: boolean): void;
}

const COUNT = 260;
const NEAR = 30, FAR = 2600, SPREAD = 1400;

export function buildStreaks(scene: B.Scene): Streaks {
  const rnd = scattered(77);
  // Each streak: a point that drifts towards the ship, drawn as a short line along its path.
  const pts = Array.from({ length: COUNT }, () => {
    let x = 0, y = 0;
    // Keep them off the ship's own line of travel, so they stream past the windows.
    do { x = (rnd() - 0.5) * 2 * SPREAD; y = (rnd() - 0.5) * 2 * SPREAD * 0.7; } while (Math.hypot(x, y) < 260);
    return { x, y, z: NEAR + rnd() * (FAR - NEAR), b: 0.35 + rnd() * 0.65 };
  });
  const lines = pts.map((p) => [new B.Vector3(p.x, p.y, p.z), new B.Vector3(p.x, p.y, p.z + 1)]);
  const colors = pts.map((p) => [new B.Color4(p.b, p.b, p.b * 1.05, 1), new B.Color4(0, 0, 0, 1)]);
  let mesh = B.MeshBuilder.CreateLineSystem("streaks", { lines, colors, updatable: true }, scene);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.setEnabled(false);
  // Centred on the bridge, so they pass the canopy.
  const origin = new B.Vector3(3.2, 1.2, 0);

  let speed = 0, seen = 1, held = false, last = performance.now();
  scene.onBeforeRenderObservable.add(() => {
    // Timed from the last frame drawn: the engine's own time counts the frames skipped too (main.ts resting).
    const now = performance.now(), dt = held ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    // They fade in as the ship gets moving and out as it comes to rest.
    const show = Math.min(1, speed * 1.6) * seen;
    if (show <= 0.01) { mesh.setEnabled(false); return; }
    mesh.setEnabled(true);
    const v = 30 + speed * speed * 5200; // units a second towards the ship
    const tail = 1 + speed * speed * 420; // streak length grows with speed
    for (let i = 0; i < COUNT; i++) {
      const p = pts[i]!;
      p.z -= v * dt;
      if (p.z < NEAR) p.z += FAR - NEAR;
      const head = lines[i]![0]!, end = lines[i]![1]!;
      head.set(origin.x + p.x, origin.y + p.y, origin.z + p.z);
      end.set(origin.x + p.x, origin.y + p.y, origin.z + p.z + tail);
      // Fade in from the distance so none pop into being, and keep clear of a
      // cone dead ahead (about 25 degrees), where the destination is.
      const inCone = Math.hypot(p.x, p.y) < p.z * 0.45;
      const f = inCone ? 0 : Math.min(1, (FAR - p.z) / 400) * p.b * show;
      colors[i]![0]!.set(f, f, f * 1.05, 1);
    }
    mesh = B.MeshBuilder.CreateLineSystem("streaks", { lines, colors, instance: mesh });
  });

  return { setSpeed(share, s = 1, still = false) { held = still; speed = Math.max(0, Math.min(1, share)); seen = Math.max(0, Math.min(1, s)); } };
}
