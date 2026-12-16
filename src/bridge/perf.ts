/**
 * How fast the bridge is drawn: the frame rate in the corner (H), and while developing what each frame is spent on, with
 * a profiler that switches one thing off at a time.
 */
import * as B from "@babylonjs/core";
import { type Space } from "./space";
import { screenRedraw, type Console } from "./consoles";
import type { BridgeLayout, Shell } from "./layout";
import { type People } from "./people";
import { nearestFirst } from "./space";
import { hud } from "./page";
import { startedOld, dev } from "./dev";
import { type Picture } from "./picture";

/** The frame rate, the renderer and which GPU is drawing. */
export interface FrameRate { toggle(): void; gpuName: string; gl: WebGL2RenderingContext | undefined }

export function frameRate(scene: B.Scene, engine: B.Engine, picture: Picture, crewMode: () => string): FrameRate {
  const gl = (engine as B.Engine)._gl as WebGL2RenderingContext | undefined;
  const dbg = gl?.getExtension("WEBGL_debug_renderer_info");
  const gpuName = dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : engine.getGlInfo().renderer;
  // Hidden until H shows it: it is for checking the graphics, not for play.
  let hudOn = false;
  hud.hidden = true;
  let hudAcc = 0;
  scene.onAfterRenderObservable.add(() => {
    hudAcc += engine.getDeltaTime();
    if (hudAcc < 250 || !hudOn) return;
    hudAcc = 0;
    hud.textContent =
      `${engine.getFps().toFixed(0)} fps   ${engine.getRenderWidth()}x${engine.getRenderHeight()}\n` +
      `WebGL2 · ${gpuName}\n` +
      `Quality: ${picture.quality}${picture.eased ? `, eased ${picture.eased} of ${picture.steps}` : ""}   (Q to change, H hides this)   Crew: ${crewMode()} (C)\n` +
      `Drag to look · click a console or press 1-6 · Esc closes · F11 full screen`;
  });
  return { toggle() { hudOn = !hudOn; hud.hidden = !hudOn; }, gpuName, gl };
}

/** What the reports and the profiler look into. */
interface Parts {
  scene: B.Scene; engine: B.Engine; camera: B.UniversalCamera; layout: BridgeLayout; space: Space; shell: Shell; consoles: Console[];
  lights: B.PointLight[]; people: People; env: B.HDRCubeTexture; picture: Picture; fps: FrameRate; crewMode: () => string;
}

/** Developing: every 10 s, the frame rate and what the frame is spent on, to the dev server's console (electron/main.cjs). */
export function reportPerf({ scene, engine, camera, layout, space, shell, consoles, lights, people, env, picture, fps: { gl, gpuName }, crewMode }: Parts): void {
  const { glow, pipeline } = picture;
  const inst = new B.SceneInstrumentation(scene);
  inst.captureFrameTime = true;
  inst.captureRenderTime = true;
  const einst = new B.EngineInstrumentation(engine);
  einst.captureGPUFrameTime = true;
  // Whatever holds this thread, or the picture, for a fifth of a second or more: reported with when it happened.
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (e.duration >= 200) console.log(`[perf] long task: ${e.duration.toFixed(0)} ms, ${(e.startTime / 1000).toFixed(1)} s in`);
  }).observe({ entryTypes: ["longtask"] });
  // The same, with the scripts that ran in it named (where the browser can say).
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { scripts?: { invoker: string; sourceFunctionName: string; sourceURL: string; duration: number }[] })[]) {
        if (e.duration < 200) continue;
        const who = (e.scripts ?? []).filter((s) => s.duration >= 40)
          .map((s) => `${s.invoker}${s.sourceFunctionName ? ` in ${s.sourceFunctionName}` : ""} (${s.sourceURL.split("/").pop()?.split("?")[0] ?? ""}) ${s.duration.toFixed(0)} ms`).join("; ");
        console.log(`[perf] held for ${e.duration.toFixed(0)} ms, ${(e.startTime / 1000).toFixed(1)} s in: ${who || "no script named"}`);
      }
    }).observe({ type: "long-animation-frame", buffered: true });
  } catch { /* not in this browser */ }
  // A frame that holds this thread for a fifth of a second: where in it the time went.
  let f0 = 0, f1 = 0, f2 = 0, f3 = 0;
  scene.onBeforeAnimationsObservable.add(() => { f0 = performance.now(); });
  scene.onBeforeRenderObservable.add(() => { f1 = performance.now(); });
  scene.onBeforeCameraRenderObservable.add(() => { f2 = performance.now(); });
  scene.onBeforeDrawPhaseObservable.add(() => { f3 = performance.now(); });
  scene.onAfterRenderObservable.add(() => {
    const t = performance.now();
    if (t - f0 >= 200) console.log(`[perf] slow frame: ${(t - f0).toFixed(0)} ms, ${(f0 / 1000).toFixed(1)} s in: animations ${(f1 - f0).toFixed(0)}, textures drawn first ${(f2 - f1).toFixed(0)}, getting ready ${(f3 - f2).toFixed(0)}, drawing ${(t - f3).toFixed(0)}`);
  });
  let lastFrame = performance.now();
  scene.onAfterRenderObservable.add(() => {
    const t = performance.now();
    if (t - lastFrame >= 200) console.log(`[perf] no frame for ${(t - lastFrame).toFixed(0)} ms, ${(lastFrame / 1000).toFixed(1)} s in`);
    lastFrame = t;
  });
  setInterval(() => {
    const gpuTime = einst.gpuFrameTimeCounter.average ? `${(einst.gpuFrameTimeCounter.average * 1e-6).toFixed(1)} ms GPU` : "GPU time n/a";
    console.log(`[perf] ${engine.getFps().toFixed(0)} fps · frame ${inst.frameTimeCounter.average.toFixed(1)} ms · render ${inst.renderTimeCounter.average.toFixed(1)} ms · ${gpuTime} · ${inst.drawCallsCounter.current} draws · ${scene.getActiveMeshes().length} meshes · ${engine.getRenderWidth()}x${engine.getRenderHeight()} · bridge ${layout.id} · ${gpuName.replace(/^ANGLE \(|,.*$/g, "")} · quality ${picture.quality}${picture.eased ? ` eased ${picture.eased}` : ""} · crew ${crewMode()} · ${document.hidden ? "hidden" : "shown"}`);
  }, 10_000);
  // VITE_PROFILE=<groups> npm run dev: half a minute in, count the frames drawn a second with each
  // thing switched off (or done the old, slower way) and on again in turn, looking ahead, and print
  // what each costs. Groups, comma-separated: parts, post, fixes, outside, inside (1 means parts).
  // VITE_PROFILE_QUIT=1 closes the window when it is done.
  if (import.meta.env.VITE_PROFILE) setTimeout(async () => {
    (window as unknown as { __look: (y: number, p: number) => void }).__look(0, layout.view.pitch);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // Frames drawn a second, counted over two and a half seconds once settled (run uncapped), and the slowest frames.
    let frames = 0, lastAt = performance.now();
    const gaps: number[] = [];
    scene.onAfterRenderObservable.add(() => { frames++; const t = performance.now(); gaps.push(t - lastAt); lastAt = t; });
    let slow = 0, cpu = 0, gpu = 0;
    const sample = async () => {
      await wait(900);
      gaps.length = 0;
      const f0 = frames, t0 = performance.now();
      await wait(2100);
      const sorted = [...gaps].sort((x, y) => x - y);
      slow = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
      cpu = inst.frameTimeCounter.lastSecAverage;
      gpu = einst.gpuFrameTimeCounter.lastSecAverage * 1e-6;
      return ((frames - f0) * 1000) / (performance.now() - t0);
    };
    // The worlds of the system are drawn ahead, one after another, on this thread (world.ts): count what that does to the frames, and measure only once it is over.
    {
      const t0 = performance.now(), f0 = frames;
      gaps.length = 0;
      while (!dev.warmed && performance.now() - t0 < 240_000) await wait(500);
      const long = gaps.filter((g) => g > 50);
      console.log(`[perf] profile worlds drawn ahead: ${dev.warmed ? "done" : "still going"} ${((performance.now() - t0 + 30_000) / 1000).toFixed(0)} s after loading · meanwhile ${((frames - f0) * 1000 / Math.max(1, performance.now() - t0)).toFixed(0)} fps, ${long.length} frames over 50 ms, the longest ${Math.max(0, ...gaps).toFixed(0)} ms`);
      await wait(3000);
    }
    const hide = (ms: B.AbstractMesh[]) => { const was = ms.map((m) => m.isVisible); for (const m of ms) m.isVisible = false; return () => ms.forEach((m, i) => { m.isVisible = was[i]!; }); };
    const flag = <T extends object, K extends keyof T>(o: T, k: K, v: T[K]) => () => { const was = o[k]; o[k] = v; return () => { o[k] = was; }; };
    const old = (name: string, on: () => void, off: () => void) => () => { dev.old.add(name); on(); return () => { dev.old.delete(name); off(); }; };
    const interior = new Set<B.AbstractMesh>([...shell.casters, ...shell.glass, ...consoles.flatMap((c) => c.meshes), ...people.meshes()]);
    const isChair = (m: B.AbstractMesh) => m.name.startsWith("chair") || m.name.startsWith("badge") || m.name.startsWith("crew");
    const outside = scene.meshes.filter((m) => !interior.has(m) && !isChair(m));
    const named = (re: RegExp) => outside.filter((m) => re.test(m.name));
    const planet = [space.planet, ...space.planet.getChildMeshes()];
    const known = new Set<B.AbstractMesh>([...named(/^(sky|stars|hp|traffic|belt|sun)/), ...planet]);
    console.log(`[perf] profile outside: ${outside.length} meshes, ${outside.filter((m) => m.isEnabled() && m.isVisible).length} shown; the rest: ${[...new Set(outside.filter((m) => !known.has(m) && m.isEnabled() && m.isVisible).map((m) => m.name))].slice(0, 25).join(", ")}`);
    // What the frame is made of: the passes after the scene, the lights each kind of thing is shaded with, the canvas.
    const pps = (camera._postProcesses.filter(Boolean) as B.PostProcess[]).map((pp) => `${pp.name} ${pp.width}x${pp.height}`).join(" > ");
    const lit = (m: B.AbstractMesh | undefined) => (m ? `${m.name} ${m.lightSources.map((l) => l.name).join("+") || "none"}` : "");
    const attrs = gl?.getContextAttributes();
    console.log(`[perf] profile passes: ${pps}`);
    console.log(`[perf] profile lights: ${[space.planet, scene.getMeshByName("hpHull") ?? undefined, shell.casters[0], shell.glass[0], consoles[0]?.meshes[0]].map(lit).join(" | ")}`);
    console.log(`[perf] profile started the old way: ${[...startedOld].join(", ") || "nothing"}`);
    console.log(`[perf] profile canvas: antialias ${attrs?.antialias} alpha ${attrs?.alpha} stencil ${attrs?.stencil} · pre-pass ${scene.prePassRenderer?.enabled ?? "none"} · layers ${scene.effectLayers.map((l) => `${l.name} ${l.isEnabled && l.shouldRender() ? "drawn" : "idle"}`).join(", ")} · ${scene.materials.length} materials, ${scene.textures.length} textures, ${scene.lights.filter((l) => l.isEnabled()).length} lights on`);
    const lampLists = lights.map((l) => l.excludedMeshes);
    const windows = scene.getMaterialByName("hpWindows") as B.StandardMaterial | null;
    const toggle = (o: { [k: string]: unknown }, k: string) => () => { const was = o[k]; o[k] = !was; return () => { o[k] = was; }; };
    type Test = [string, () => () => void];
    const groups: Record<string, Test[]> = {
      parts: [
        ["everything outside", () => hide(outside)],
        ["the station", () => hide(named(/^hp/))],
        ["traffic, belt and sun disc", () => hide(named(/^(traffic|belt|sun)/))],
        ["the room and window frame", () => hide(shell.casters)],
        ["crew figures", () => hide(people.meshes())],
        ["glow layer", flag(glow, "isEnabled", false)],
        ["lamps", () => { for (const l of lights) l.setEnabled(false); return () => { for (const l of lights) l.setEnabled(true); }; }],
        ["three quarters of the pixels (half resolution)", () => { const was = engine.getHardwareScalingLevel(); engine.setHardwareScalingLevel(was * 2); return () => engine.setHardwareScalingLevel(was); }],
      ],
      glow: [
        ["glow layer", flag(glow, "isEnabled", false)],
        ["the glow's blur (kernel 1)", () => { const was = glow.blurKernelSize; glow.blurKernelSize = 1; return () => { glow.blurKernelSize = was; }; }],
        ["the glow's own drawing of the scene (one LED bar only)", () => { const m = consoles[0]!.meshes.find((x) => x.name === "led")!; glow.addIncludedOnlyMesh(m); return () => glow.removeIncludedOnlyMesh(m); }],
        ["bloom", toggle(pipeline as unknown as { [k: string]: unknown }, "bloomEnabled")],
        ["bloom at a quarter size, kernel 32", () => { const was = [pipeline.bloomScale, pipeline.bloomKernel] as const; pipeline.bloomScale = 0.25; pipeline.bloomKernel = 32; return () => { [pipeline.bloomScale, pipeline.bloomKernel] = was; }; }],
      ],
      // The same scene measured against itself: the plain frame rate, six times over, and how far two readings of one thing differ.
      base: [["nothing (the same scene both times)", () => () => {}]],
      far: [
        ["traffic ships", () => hide(named(/^traffic/))],
        ["traffic ships' lamps", () => hide(named(/^traffic(Port|Stbd|Strobe|Drive)/))],
        ["the sun's disc", () => hide(named(/^sunDisc/))],
        ["the station", () => hide(named(/^hp/))],
        ["everything outside", () => hide(outside)],
        ["crew figures", () => hide(people.meshes())],
      ],
      post: [
        ["glow layer", flag(glow, "isEnabled", false)],
        ["bloom", toggle(pipeline as unknown as { [k: string]: unknown }, "bloomEnabled")],
        ["chromatic aberration", toggle(pipeline as unknown as { [k: string]: unknown }, "chromaticAberrationEnabled")],
        ["grain", toggle(pipeline as unknown as { [k: string]: unknown }, "grainEnabled")],
        ["FXAA", toggle(pipeline as unknown as { [k: string]: unknown }, "fxaaEnabled")],
        ["every pass after the scene but tone mapping", () => {
          const was = [pipeline.bloomEnabled, pipeline.chromaticAberrationEnabled, pipeline.grainEnabled, pipeline.fxaaEnabled, glow.isEnabled] as const;
          pipeline.bloomEnabled = pipeline.chromaticAberrationEnabled = pipeline.grainEnabled = pipeline.fxaaEnabled = glow.isEnabled = false;
          return () => { [pipeline.bloomEnabled, pipeline.chromaticAberrationEnabled, pipeline.grainEnabled, pipeline.fxaaEnabled, glow.isEnabled] = was; };
        }],
        ["three quarters of the pixels (half resolution)", () => { const was = engine.getHardwareScalingLevel(); engine.setHardwareScalingLevel(was * 2); return () => engine.setHardwareScalingLevel(was); }],
      ],
      // "Without" here is the new way; "with" is the old, slower one.
      fixes: [
        ["(old) lamps lighting the world and station", old("lamps", () => { for (const l of lights) l.excludedMeshes = [...shell.glass]; }, () => lights.forEach((l, i) => { l.excludedMeshes = lampLists[i]!; }))],
        ["(old) jump light on at no brightness", old("jumpLight", () => dev.jumpLight?.setEnabled(true), () => dev.jumpLight?.setEnabled(false))],
        ["(old) sky and world drawn before the room", old("order", () => scene.setRenderingOrder(0, null), () => scene.setRenderingOrder(0, nearestFirst))],
        ["(old) station windows lit", old("windows", () => { if (windows) windows.disableLighting = false; }, () => { if (windows) windows.disableLighting = true; })],
        ["(old) screens all redrawn in one frame", flag(screenRedraw, "together", true)],
        ["(old) all of these", () => {
          for (const l of lights) l.excludedMeshes = [...shell.glass];
          dev.old.add("jumpLight"); dev.jumpLight?.setEnabled(true);
          scene.setRenderingOrder(0, null);
          if (windows) windows.disableLighting = false;
          screenRedraw.together = true;
          return () => {
            lights.forEach((l, i) => { l.excludedMeshes = lampLists[i]!; });
            dev.old.delete("jumpLight"); dev.jumpLight?.setEnabled(false);
            scene.setRenderingOrder(0, nearestFirst);
            if (windows) windows.disableLighting = true;
            screenRedraw.together = false;
          };
        }],
      ],
      outside: [
        ["everything outside", () => hide(outside)],
        ["the sky", () => hide(named(/^sky/))],
        ["the stars", () => hide(named(/^stars/))],
        ["the world", () => hide(planet)],
        ["the world's air", () => hide(named(/^atmosphere/))],
        ["the station", () => hide(named(/^hp/))],
        ["the naval and scout bases", () => hide(named(/^(naval|scout)|^bsLight/))],
        ["the glass", () => hide(shell.glass)],
        ["traffic ships", () => hide(named(/^traffic/))],
        ["traffic ships' lamps", () => hide(named(/^traffic(Port|Stbd|Strobe|Drive)/))],
        ["the sun's disc", () => hide(named(/^sunDisc/))],
        ["the downport's lights (18 tiny meshes: what a draw call costs)", () => hide(named(/^downportLight/))],
      ],
      inside: [
        ["the room and window frame", () => hide(shell.casters)],
        ["the consoles", () => hide(consoles.flatMap((c) => c.meshes))],
        ["chairs and badges", () => hide(scene.meshes.filter((m) => /^(chair|badge)/.test(m.name)))],
        ["crew figures", () => hide(people.meshes())],
        ["redrawing the screens", flag(screenRedraw, "paused", true)],
        ["lamps", () => { for (const l of lights) l.setEnabled(false); return () => { for (const l of lights) l.setEnabled(true); }; }],
        ["the reflected surroundings", () => { const was = scene.environmentIntensity; scene.environmentTexture = null; return () => { scene.environmentTexture = env; scene.environmentIntensity = was; }; }],
      ],
    };
    const wanted = String(import.meta.env.VITE_PROFILE).split(",").map((g) => (g === "1" ? "parts" : g));
    const tests = wanted.flatMap((g) => groups[g] ?? []);
    console.log(`[perf] profile ${layout.id} · ${picture.quality} · ${engine.getRenderWidth()}x${engine.getRenderHeight()} · ${(await sample()).toFixed(0)} fps · GPU ${gpu.toFixed(1)} ms a frame · CPU ${inst.frameTimeCounter.lastSecAverage.toFixed(1)} ms, of it drawing ${inst.renderTimeCounter.lastSecAverage.toFixed(1)} ms · ${inst.drawCallsCounter.current} draws`);
    for (const [name, off] of tests) {
      // Alternate with and without, three times each: the machine's speed drifts.
      const withIt: number[] = [], without: number[] = [], slowWith: number[] = [], slowWithout: number[] = [], cpuWith: number[] = [], cpuWithout: number[] = [], gpuWith: number[] = [], gpuWithout: number[] = [];
      for (let r = 0; r < 3; r++) {
        withIt.push(await sample()); slowWith.push(slow); cpuWith.push(cpu); gpuWith.push(gpu);
        const undo = off();
        without.push(await sample()); slowWithout.push(slow); cpuWithout.push(cpu); gpuWithout.push(gpu);
        undo();
      }
      const mid = (xs: number[]) => { const o = [...xs].sort((x, y) => x - y); return (o[Math.floor((o.length - 1) / 2)]! + o[Math.ceil((o.length - 1) / 2)]!) / 2; };
      // An "(old)" test compares the new way (as the game now runs) with the old one; the others, the scene with and without a thing.
      const [a, b] = name.startsWith("(old)") ? ["new", "old"] : ["with", "without"];
      console.log(`[perf] profile ${layout.id} · ${name}: ${a} ${mid(withIt).toFixed(1)} fps, ${b} ${mid(without).toFixed(1)} (${((mid(without) / mid(withIt) - 1) * 100).toFixed(0)}%)  [${withIt.map((x) => x.toFixed(0)).join(" ")} | ${without.map((x) => x.toFixed(0)).join(" ")}] · GPU ${mid(gpuWith).toFixed(1)} | ${mid(gpuWithout).toFixed(1)} ms · slowest frames ${mid(slowWith).toFixed(0)} | ${mid(slowWithout).toFixed(0)} ms · CPU ${mid(cpuWith).toFixed(1)} | ${mid(cpuWithout).toFixed(1)} ms`);
    }
    console.log(`[perf] profile ${layout.id} · done`);
    if (import.meta.env.VITE_PROFILE_QUIT) window.close();
  }, 30_000);
}
