/**
 * How the bridge is drawn: the ambient shadowing and the passes after the scene, at the quality the settings ask for, and
 * what is given up while the frame rate is low.
 *
 * Lamps, screens and drives glow by the bloom alone. A glow layer of Babylon's did it as well until December 2026: it drew
 * the whole scene a second time, a quarter of the frame. Screen-space ambient shadowing went with it: it stood in front of
 * the pipeline's own first picture, so High lost its anti-aliasing and its brightness above white, and the room's
 * shadowing measured once (aovolume.ts) does the same for next to nothing.
 */
import * as B from "@babylonjs/core";
import { type Space } from "./space";
import type { BridgeLayout } from "./layout";
import { setBakedAo } from "./aovolume";
import { readSettings, type Quality } from "../shared/settings";

export interface Picture {
  pipeline: B.DefaultRenderingPipeline;
  readonly quality: Quality;
  /** How many of the quality's steps are given up now, of how many. */
  readonly eased: number;
  readonly steps: number;
  /** That quality, with nothing given up. */
  set(q: Quality): void;
  /** "Adaptive quality" turned on or off: off, what was given up is taken back. */
  setAdaptive(on: boolean): void;
}

export function setupPicture(scene: B.Scene, engine: B.Engine, camera: B.UniversalCamera, layout: BridgeLayout, space: Space, shadows: B.ShadowGenerator | null, resting: () => boolean): Picture {
  const pipeline = new B.DefaultRenderingPipeline("post", true, scene, [camera]);
  pipeline.samples = 4;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.6;
  pipeline.bloomWeight = 0.38;
  // At a quarter of the size: the same spread as 64 at half, for a quarter of the work.
  pipeline.bloomKernel = 32;
  pipeline.bloomScale = 0.25;
  pipeline.imageProcessingEnabled = true;
  pipeline.imageProcessing.toneMappingEnabled = true;
  pipeline.imageProcessing.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
  pipeline.imageProcessing.exposure = layout.exposure;
  pipeline.imageProcessing.contrast = 1.12;
  pipeline.imageProcessing.vignetteEnabled = true;
  pipeline.imageProcessing.vignetteWeight = 1.0;
  // The night sky and dark walls shade smoothly, without bands.
  pipeline.imageProcessing.ditheringEnabled = true;
  pipeline.imageProcessing.ditheringIntensity = 1 / 255;
  pipeline.grainEnabled = true;
  pipeline.grain.intensity = 3;
  pipeline.grain.animated = true;

  let quality: Quality = "high";
  /**
   * What is given up, in order, while the frame rate is low (the T600 under its power limit, say), for each quality:
   * the four-sample anti-aliasing (the cheap kind instead), then the picture drawn smaller and stretched, by this much.
   * `eased` is how many of them are given up now.
   */
  const easeSteps = (q: Quality): ("msaa" | number)[] => q === "high" ? ["msaa", 1.15, 1.3, 1.5] : q === "medium" ? [1.15, 1.3, 1.5] : [1.2, 1.4];
  let eased = 0, adaptive = readSettings().adaptiveQuality;
  const applyQuality = (q: Quality) => {
    quality = q;
    const hi0 = q === "high", lo = q === "low";
    const given = easeSteps(q).slice(0, eased);
    const msaa = hi0 && !given.includes("msaa");
    const smaller = given.reduce<number>((s, x) => (typeof x === "number" ? x : s), 1);
    if (shadows) {
      shadows.mapSize = hi0 ? 2048 : 1024;
      shadows.filteringQuality = hi0 ? B.ShadowGenerator.QUALITY_MEDIUM : B.ShadowGenerator.QUALITY_LOW;
    }
    space.setShadowsAllowed(!lo);
    pipeline.samples = msaa ? 4 : 1;
    // At High as well: a bright edge against the dark keeps its steps through the four samples (they are averaged before
    // the brightness is brought down to the screen's).
    pipeline.fxaaEnabled = true;
    pipeline.grainEnabled = !lo;
    engine.setHardwareScalingLevel(((lo ? 1.5 : 1) * smaller) / window.devicePixelRatio);
  };
  // Ambient shadowing, from the room as measured when it was built.
  setBakedAo(0.6);
  // Developing, VITE_QUALITY=high|medium|low: that quality whatever the settings say (for measuring on a kept save).
  applyQuality((import.meta.env.DEV && (import.meta.env.VITE_QUALITY as Quality | undefined)) || readSettings().quality);
  // Each second: under 50 frames a second for four seconds, the next thing is given up; at 57 or better for half a
  // minute, the last is taken back. If that proves too much within a few seconds, it is given up again, and the wait
  // before trying once more doubles (to ten minutes at most), so the picture does not flicker between the two.
  {
    let lowFor = 0, highFor = 0, settle = 25, retryAfter = 30, sinceBack = 999;
    setInterval(() => {
      // Not while the window is hidden (its frames are held back), nor while the profiler is switching things itself.
      if (!adaptive || document.hidden || resting() || import.meta.env.VITE_PROFILE) { lowFor = highFor = 0; return; }
      sinceBack++;
      if (settle > 0) { settle--; return; }
      const fps = engine.getFps();
      // A frame or two a second is a window held back (behind another, or minimised), not a card that cannot keep up.
      if (fps < 5) { lowFor = highFor = 0; return; }
      lowFor = fps < 50 ? lowFor + 1 : 0;
      highFor = fps >= 57 ? highFor + 1 : 0;
      if (lowFor >= 4 && eased < easeSteps(quality).length) {
        if (sinceBack < 15) retryAfter = Math.min(600, retryAfter * 2);
        eased++;
        applyQuality(quality);
        lowFor = 0; settle = 4;
        if (import.meta.env.DEV) console.log(`[perf] eased to ${eased} (${String(easeSteps(quality)[eased - 1])}) at ${fps.toFixed(0)} fps`);
      } else if (highFor >= retryAfter && eased > 0) {
        eased--;
        applyQuality(quality);
        highFor = 0; settle = 3; sinceBack = 0;
        if (import.meta.env.DEV) console.log(`[perf] eased back to ${eased} at ${fps.toFixed(0)} fps`);
      }
    }, 1000);
  }
  return {
    pipeline,
    get quality() { return quality; },
    get eased() { return eased; },
    get steps() { return easeSteps(quality).length; },
    set(q) { eased = 0; applyQuality(q); },
    setAdaptive(on) { if (on === adaptive) return; adaptive = on; if (!adaptive && eased) { eased = 0; applyQuality(quality); } },
  };
}
