import * as B from "@babylonjs/core";

/**
 * Red alert: while a fight is on, the bridge's own lamps turn red and pulse
 * slowly, every two seconds; when it ends they go back to how they were.
 * Yellow alert: running dark (the transponder off), the lamps a steady amber.
 */
export interface RedAlert {
  set(level: "red" | "yellow" | null): void;
}

export function buildRedAlert(scene: B.Scene, lamps: readonly B.PointLight[]): RedAlert {
  const was = lamps.map((l) => ({ diffuse: l.diffuse.clone(), specular: l.specular.clone(), intensity: l.intensity }));
  const red = new B.Color3(1, 0.07, 0.04), amber = new B.Color3(1, 0.62, 0.12);
  let on: "red" | "yellow" | null = null;
  const t0 = performance.now();
  scene.onBeforeRenderObservable.add(() => {
    if (on !== "red") return;
    const pulse = 0.5 + 0.5 * Math.sin(((performance.now() - t0) / 1000) * Math.PI);
    lamps.forEach((l, k) => { l.intensity = was[k]!.intensity * (0.45 + 0.75 * pulse); });
  });
  return {
    set(v) {
      if (v === on) return;
      on = v;
      lamps.forEach((l, k) => {
        const w = was[k]!, c = v === "red" ? red : v === "yellow" ? amber : w.diffuse;
        l.diffuse.copyFrom(c);
        l.specular.copyFrom(v ? c : w.specular);
        if (v !== "red") l.intensity = v === "yellow" ? w.intensity * 0.8 : w.intensity;
      });
    },
  };
}
