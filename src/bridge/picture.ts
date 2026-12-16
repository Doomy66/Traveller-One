/**
 * How the bridge is drawn: the glow, the ambient shadowing and the passes after the scene, at the quality the settings
 * ask for, and what is given up while the frame rate is low.
 */
import * as B from "@babylonjs/core";
import { type Space } from "./space";
import type { BridgeLayout } from "./layout";
import { setBakedAo } from "./aovolume";
import { readSettings, type Quality } from "../shared/settings";

export interface Picture {
  glow: B.GlowLayer;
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

export function setupPicture(scene: B.Scene, engine: B.Engine, camera: B.UniversalCamera, layout: BridgeLayout, space: Space, shadows: B.ShadowGenerator | null): Picture {
  // Developing, VITE_GLOW=0.25,24: try another size and blur for the glow layer, to measure it.
  const tryGlow = import.meta.env.DEV && import.meta.env.VITE_GLOW ? String(import.meta.env.VITE_GLOW).split(",").map(Number) : null;
  const glowSize = tryGlow ? { ratio: tryGlow[0]!, kernel: tryGlow[1]! } : layout.glow;
  const glow = new B.GlowLayer("glow", scene, { mainTextureRatio: glowSize?.ratio ?? 0.25, blurKernelSize: glowSize?.kernel ?? 24 });
  glow.intensity = 0.55;
  for (const m of space.excludeFromGlow) glow.addExcludedMesh(m);
  glow.addExcludedMesh(space.planet);

  const ssao = new B.SSAO2RenderingPipeline("ssao", scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [camera]);
  ssao.radius = 0.6;
  ssao.totalStrength = 1.1;
  ssao.samples = 16;
  ssao.expensiveBlur = true;
  ssao.maxZ = 40;

  const pipeline = new B.DefaultRenderingPipeline("post", true, scene, [camera]);
  pipeline.samples = 4;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.85;
  pipeline.bloomWeight = 0.35;
  pipeline.bloomKernel = 64;
  pipeline.bloomScale = 0.5;
  pipeline.imageProcessingEnabled = true;
  pipeline.imageProcessing.toneMappingEnabled = true;
  pipeline.imageProcessing.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
  pipeline.imageProcessing.exposure = layout.exposure;
  pipeline.imageProcessing.contrast = 1.12;
  pipeline.imageProcessing.vignetteEnabled = true;
  pipeline.imageProcessing.vignetteWeight = 1.6;
  pipeline.chromaticAberrationEnabled = true;
  pipeline.chromaticAberration.aberrationAmount = 6;
  pipeline.grainEnabled = true;
  pipeline.grain.intensity = 5;
  pipeline.grain.animated = true;

  let quality: Quality = "high";
  let ssaoOn = true;
  /**
   * What is given up, in order, while the frame rate is low (the T600 under its power limit, say), for each quality:
   * the ambient shadowing, the four-sample anti-aliasing (the cheap kind instead), then the picture drawn smaller and
   * stretched, by this much. `eased` is how many of them are given up now.
   */
  const easeSteps = (q: Quality): ("ssao" | "msaa" | number)[] => q === "high" ? ["ssao", "msaa", 1.15, 1.3, 1.5] : q === "medium" ? [1.15, 1.3, 1.5] : [1.2, 1.4];
  let eased = 0, adaptive = readSettings().adaptiveQuality;
  const applyQuality = (q: Quality) => {
    quality = q;
    const hi0 = q === "high", lo = q === "low";
    const given = easeSteps(q).slice(0, eased);
    const hi = hi0 && !given.includes("ssao"), msaa = hi0 && !given.includes("msaa");
    const smaller = given.reduce<number>((s, x) => (typeof x === "number" ? x : s), 1);
    if (shadows) {
      shadows.mapSize = hi0 ? 2048 : 1024;
      shadows.filteringQuality = hi0 ? B.ShadowGenerator.QUALITY_MEDIUM : B.ShadowGenerator.QUALITY_LOW;
    }
    space.setShadowsAllowed(!lo);
    if (hi !== ssaoOn) {
      if (hi) scene.postProcessRenderPipelineManager.attachCamerasToRenderPipeline("ssao", camera);
      else scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline("ssao", camera);
      ssaoOn = hi;
    }
    // Ambient shadowing all the same, from the room as measured when it was built, while the screen-space pass is off.
    setBakedAo(hi ? 0 : 0.6);
    glow.isEnabled = !lo;
    pipeline.samples = msaa ? 4 : 1;
    pipeline.fxaaEnabled = !msaa;
    pipeline.chromaticAberrationEnabled = !lo;
    pipeline.grainEnabled = !lo;
    engine.setHardwareScalingLevel(((lo ? 1.5 : 1) * smaller) / window.devicePixelRatio);
  };
  // Developing, VITE_QUALITY=high|medium|low: that quality whatever the settings say (for measuring on a kept save).
  applyQuality((import.meta.env.DEV && (import.meta.env.VITE_QUALITY as Quality | undefined)) || readSettings().quality);
  // Each second: under 50 frames a second for four seconds, the next thing is given up; at 57 or better for half a
  // minute, the last is taken back. If that proves too much within a few seconds, it is given up again, and the wait
  // before trying once more doubles (to ten minutes at most), so the picture does not flicker between the two.
  {
    let lowFor = 0, highFor = 0, settle = 25, retryAfter = 30, sinceBack = 999;
    setInterval(() => {
      // Not while the window is hidden (its frames are held back), nor while the profiler is switching things itself.
      if (!adaptive || document.hidden || import.meta.env.VITE_PROFILE) { lowFor = highFor = 0; return; }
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
    glow, pipeline,
    get quality() { return quality; },
    get eased() { return eased; },
    get steps() { return easeSteps(quality).length; },
    set(q) { eased = 0; applyQuality(q); },
    setAdaptive(on) { if (on === adaptive) return; adaptive = on; if (!adaptive && eased) { eased = 0; applyQuality(quality); } },
  };
}
