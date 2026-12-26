import * as B from "@babylonjs/core";
import { outsideMs } from "./heldclock";

/**
 * Coming down into a world's air (the user's design, 13 December 2026): the bridge shakes as she goes through it, by
 * `strength` (0 to 1, set each frame by outside.ts from how far down she is) and the air the world has (airShake).
 *
 * It had a glow of heat ahead of her too, taken out on 22 December 2026 (the user's).
 */
export interface Entry {
  set(strength: number, air?: number): void;
}

/**
 * How hard a world's air shakes her, 1 in ordinary air, by its Atmosphere code (Core Rulebook, the Atmosphere table):
 * none in a vacuum, little in a trace, less in very thin air, more in exotic, corrosive and the other odd airs.
 */
export const airShake = (atmosphere: number): number => (atmosphere <= 0 ? 0 : atmosphere === 1 ? 0.3 : atmosphere <= 3 ? 0.65 : atmosphere <= 9 ? 1 : 1.15);

/** How far the eye is shaken at the worst of it, m. */
const BUFFET_M = 0.022;

export function buildEntry(scene: B.Scene, camera: B.Camera): Entry {
  let strength = 0, air = 0, began = 0;
  const shaken = new B.Vector3();
  scene.onBeforeRenderObservable.add(() => {
    // The shake taken off again before the next is put on, so the eye always comes back to where it was.
    camera.position.subtractInPlace(shaken);
    if (strength <= 0.001) {
      shaken.setAll(0);
      return;
    }
    // Smooth, not a jitter: a few rates at once, the quickest the smallest.
    const t = (outsideMs() - began) / 1000, k = BUFFET_M * strength * air;
    shaken.set(
      k * (0.6 * Math.sin(t * 13.1) + 0.3 * Math.sin(t * 29.7 + 1.1) + 0.1 * Math.sin(t * 61.3)),
      k * (0.6 * Math.sin(t * 17.3 + 0.7) + 0.3 * Math.sin(t * 37.1 + 2.3) + 0.1 * Math.sin(t * 71.9)),
      k * 0.3 * Math.sin(t * 11.7 + 0.4),
    );
    camera.position.addInPlace(shaken);
  });

  return {
    set(s, of = air) {
      const was = strength;
      air = of;
      strength = air > 0 ? Math.max(0, Math.min(1, s)) : 0;
      if (was <= 0.001 && strength > 0.001) began = outsideMs();
    },
  };
}
