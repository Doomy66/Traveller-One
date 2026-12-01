import * as B from "@babylonjs/core";

/**
 * Red alert: while a fight is on, the bridge's own lamps turn red and pulse
 * slowly, every two seconds; when it ends they go back to how they were.
 * Yellow alert: running dark (the transponder off), the lamps a steady amber.
 * A hit on the ship jolts them: they flicker for a moment, longer for a harder hit.
 */
export interface RedAlert {
  set(level: "red" | "yellow" | null): void;
  /** The ship is hit: the lamps flicker, `strength` 1 for a plain hit, up to 3. */
  jolt(strength: number): void;
}

export function buildRedAlert(scene: B.Scene, lamps: readonly B.PointLight[]): RedAlert {
  const was = lamps.map((l) => ({ diffuse: l.diffuse.clone(), specular: l.specular.clone(), intensity: l.intensity }));
  const red = new B.Color3(1, 0.07, 0.04), amber = new B.Color3(1, 0.62, 0.12);
  let on: "red" | "yellow" | null = null;
  let joltUntil = 0, jolted = false;
  const t0 = performance.now();
  /** The lamps' brightness as the alert has it, before any flicker. */
  const steady = (k: number) => {
    const w = was[k]!;
    if (on === "red") return w.intensity * (0.45 + 0.75 * (0.5 + 0.5 * Math.sin(((performance.now() - t0) / 1000) * Math.PI)));
    return on === "yellow" ? w.intensity * 0.8 : w.intensity;
  };
  scene.onBeforeRenderObservable.add(() => {
    const now = performance.now();
    if (now < joltUntil) {
      jolted = true;
      // Flickering, by twentieths of a second, sometimes all but out.
      const step = Math.floor(now / 50);
      lamps.forEach((l, k) => { const r = Math.abs((Math.sin(step * 12.9898 + k * 78.233) * 43758.5453) % 1); l.intensity = steady(k) * (r < 0.3 ? 0.08 : 0.4 + r * 0.6); });
      return;
    }
    if (jolted) { jolted = false; lamps.forEach((l, k) => { l.intensity = steady(k); }); }
    if (on !== "red") return;
    lamps.forEach((l, k) => { l.intensity = steady(k); });
  });
  return {
    set(v) {
      if (v === on) return;
      on = v;
      lamps.forEach((l, k) => {
        const w = was[k]!, c = v === "red" ? red : v === "yellow" ? amber : w.diffuse;
        l.diffuse.copyFrom(c);
        l.specular.copyFrom(v ? c : w.specular);
        if (v !== "red") l.intensity = steady(k);
      });
    },
    jolt(strength) {
      joltUntil = Math.max(joltUntil, performance.now() + 250 + 250 * Math.min(3, strength));
    },
  };
}
