import * as B from "@babylonjs/core";

/**
 * Coming down into a world's air (the user's design, 13 December 2026: heat glow and buffeting; its look, 16 December):
 * the air piling up ahead of her glows, white-hot low ahead, with rays streaming straight out of it and flickering; and
 * she shakes as she goes through it. Both follow `heat` (0 to 1, set each frame by outside.ts from how far down she
 * is) and the air the world has (entryAir).
 *
 * The glow is a shell round the eye, larger than any bridge, drawn on its inside over whatever is behind it: the
 * bridge, nearer, hides it except through the windows.
 */
export interface Entry {
  set(heat: number, air?: EntryAir): void;
}

/** What a world's air does to a ship coming down into it. */
export interface EntryAir {
  /** How bright the glow gets, 0 to 1. */
  glow: number;
  /** From a soft glow the ground shows through (0) to a fierce one that covers it (1). */
  thick: number;
  /** How hard she shakes, 1 in ordinary air. */
  shake: number;
}

/**
 * By the Atmosphere code's pressure (Core Rulebook, the Atmosphere table, in atmospheres): very thin 0.1 to 0.42, thin
 * to 0.7, standard to 1.49, dense to 2.49, very dense above it, low 0.5 or less. Exotic, corrosive, insidious and
 * unusual air varies, so they are a judgement: corrosive is the book's Venus.
 */
export function entryAir(atmosphere: number): EntryAir {
  const a = atmosphere;
  if (a <= 0) return { glow: 0, thick: 0, shake: 0 };
  if (a === 1) return { glow: 0.5, thick: 0, shake: 0.3 };
  const thick = a <= 3 ? 0 : a <= 5 ? 0.4 : a <= 7 ? 0.7 : a <= 9 ? 0.88 : a === 10 ? 0.75 : a <= 13 ? 1 : a === 14 ? 0.3 : 0.7;
  return { glow: 1, thick, shake: a <= 3 ? 0.65 : a <= 9 ? 1 : 1.15 };
}

/** The shell's radius, m: outside every bridge's hull. */
const SHELL_M = 60;
/** The way the air comes at her, in the bridge's frame: ahead and a little below, just under the windows' lower edge. */
const LEAD = new B.Vector3(0, -0.3, 0.95).normalize();
/** How far the eye is shaken at the worst of it, m. */
const BUFFET_M = 0.022;

B.Effect.ShadersStore["t1EntryVertexShader"] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;
B.Effect.ShadersStore["t1EntryFragmentShader"] = `
precision highp float;
varying vec3 vDir;
uniform vec3 lead;
// how hot, the time since it began (s), and how thick the air
uniform vec3 heat;
float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float layers(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  float off = acos(clamp(dot(d, lead), -1.0, 1.0)), t = heat.y, k = heat.z;
  // Which way out from the way she is going, as a point on a circle: no seam where an angle would wrap, and nothing
  // turns with time, so the rays run straight out and never wind into a spiral.
  vec3 u = normalize(cross(lead, vec3(0.0, 1.0, 0.0))), v = cross(lead, u);
  vec2 q = vec2(dot(d, u), dot(d, v)), way = q / max(length(q), 1e-4);
  float run = log(off + 0.06);
  // Broad rays, and finer, quicker ones through them.
  float rays = layers(vec3(way * mix(5.0, 4.0, k), run * 1.55 - t * 2.5));
  float fine = noise(vec3(way * 15.5, run * 2.1 - t * 5.0));
  float ray = smoothstep(mix(0.32, 0.30, k), mix(0.78, 0.72, k), rays * 0.81 + fine * 0.22);
  // The hottest of it, low ahead, and how far out the rays reach: both wider in thicker air.
  float core = exp(-off * off * mix(9.0, 5.0, k)), reach = exp(-off * mix(2.6, 1.25, k));
  float bright = core * mix(0.75, 0.95, k) + ray * reach * mix(1.15, 1.35, k) + reach * 0.14 * k;
  float hot = clamp(core * mix(0.9, 0.75, k) + ray * reach * mix(0.6, 0.75, k), 0.0, 1.0);
  vec3 soft = mix(vec3(1.0, 0.22, 0.10), vec3(1.0, 0.78, 0.50), hot);
  vec3 fierce = mix(vec3(1.0, 0.16, 0.05), mix(vec3(1.0, 0.45, 0.14), vec3(1.0, 0.85, 0.62), smoothstep(0.55, 1.0, hot)), smoothstep(0.0, 0.6, hot));
  float flicker = 0.8 + 0.4 * noise(vec3(t * 9.0, 0.0, 0.0)) * noise(vec3(t * 23.0, 5.0, 0.0));
  vec3 col = mix(soft, fierce, k) * bright * flicker;
  // Thin air's is only light added to the view; thicker covers it too, so it keeps its colour against bright ground.
  float cover = clamp(max(col.r, max(col.g, col.b)) * 0.62, 0.0, 0.88) * min(1.0, k * 1.35);
  gl_FragColor = vec4(col, cover) * heat.x;
}`;

export function buildEntry(scene: B.Scene, camera: B.Camera): Entry {
  const shell = B.MeshBuilder.CreateSphere("entryGlow", { diameter: SHELL_M * 2, segments: 24, sideOrientation: B.Mesh.BACKSIDE }, scene);
  const mat = new B.ShaderMaterial("entryGlowMat", scene, { vertex: "t1Entry", fragment: "t1Entry" }, {
    attributes: ["position"], uniforms: ["worldViewProjection", "lead", "heat"], needAlphaBlending: true,
  });
  mat.alphaMode = B.Constants.ALPHA_PREMULTIPLIED;
  mat.disableDepthWrite = true;
  mat.backFaceCulling = false;
  mat.setVector3("lead", LEAD);
  shell.material = mat;
  shell.isPickable = false;
  shell.alphaIndex = 10;
  shell.setEnabled(false);
  // Made now, not in the frame it first shows.
  void mat.forceCompilationAsync(shell).catch(() => {});
  // Lit by nothing but itself: kept out of the glow layer, which would bloom the whole window.
  for (const l of scene.effectLayers) if (l instanceof B.GlowLayer) l.addExcludedMesh(shell);

  let heat = 0, air = entryAir(0), shaken = new B.Vector3(), began = 0;
  const heatV = new B.Vector3();
  scene.onBeforeRenderObservable.add(() => {
    const t = (performance.now() - began) / 1000;
    // The shake taken off again before the next is put on, so the eye always comes back to where it was.
    camera.position.subtractInPlace(shaken);
    if (heat <= 0.001) {
      shaken.setAll(0);
      return;
    }
    shell.position.copyFrom(camera.position);
    heatV.set(heat * air.glow, t, air.thick);
    mat.setVector3("heat", heatV);
    // Smooth, not a jitter: a few rates at once, the quickest the smallest.
    const k = BUFFET_M * heat * air.shake;
    shaken.set(
      k * (0.6 * Math.sin(t * 13.1) + 0.3 * Math.sin(t * 29.7 + 1.1) + 0.1 * Math.sin(t * 61.3)),
      k * (0.6 * Math.sin(t * 17.3 + 0.7) + 0.3 * Math.sin(t * 37.1 + 2.3) + 0.1 * Math.sin(t * 71.9)),
      k * 0.3 * Math.sin(t * 11.7 + 0.4),
    );
    camera.position.addInPlace(shaken);
  });

  return {
    set(h, of = air) {
      const was = heat;
      air = of;
      heat = air.glow > 0 ? Math.max(0, Math.min(1, h)) : 0;
      // Its time from when it began: counted from the start of the game, the noise would coarsen over the hours.
      if (was <= 0.001 && heat > 0.001) began = performance.now();
      shell.setEnabled(heat > 0.001);
    },
  };
}
