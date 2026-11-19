import * as B from "@babylonjs/core";

/**
 * Red alert: while a fight is on, the bridge's own lamps turn red and pulse
 * slowly, every two seconds; when it ends they go back to how they were.
 */
export interface RedAlert {
  set(on: boolean): void;
}

export function buildRedAlert(scene: B.Scene, lamps: readonly B.PointLight[]): RedAlert {
  const was = lamps.map((l) => ({ diffuse: l.diffuse.clone(), specular: l.specular.clone(), intensity: l.intensity }));
  const red = new B.Color3(1, 0.07, 0.04);
  let on = false;
  const t0 = performance.now();
  scene.onBeforeRenderObservable.add(() => {
    if (!on) return;
    const pulse = 0.5 + 0.5 * Math.sin(((performance.now() - t0) / 1000) * Math.PI);
    lamps.forEach((l, k) => { l.intensity = was[k]!.intensity * (0.45 + 0.75 * pulse); });
  });
  return {
    set(v) {
      if (v === on) return;
      on = v;
      lamps.forEach((l, k) => {
        const w = was[k]!;
        l.diffuse.copyFrom(v ? red : w.diffuse);
        l.specular.copyFrom(v ? red : w.specular);
        if (!v) l.intensity = w.intensity;
      });
    },
  };
}
