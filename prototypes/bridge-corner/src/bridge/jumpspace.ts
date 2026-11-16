import * as B from "@babylonjs/core";

/**
 * Jump space, seen through the canopy: dark, strange, and never quite the
 * same twice. Drawn by a shader on a sphere round the ship, in one of three
 * styles, varied by a seed per jump:
 *
 *   0  Vortex    a tunnel of cloud spiralling past, blue with streaks of
 *                gold, a pale core far ahead, now and then a flicker of
 *                lightning. After the swirling time vortex of Doctor Who.
 *   1  Ink       an almost black void where slow, oily shapes of violet and
 *                teal fold into each other, edges faintly glowing.
 *   2  Membrane  a dark tunnel of drifting cells, outlined in pulsing,
 *                bioluminescent green.
 *
 * The ship faces forward (+z) throughout. Entering and leaving, there is a
 * flash; in between, the bridge is lit only by what is outside.
 */
export const JUMP_STYLES = ["Vortex", "Ink", "Membrane"] as const;

export interface JumpSpace {
  /**
   * Show jump space, or hide it (active false). elapsedS is seconds since the
   * jump began (the animation's clock); remainingS, seconds until emerging.
   */
  show(active: boolean, style: number, seed: number, elapsedS: number, remainingS: number): void;
  /** The colour jump space is lighting the bridge with, for the interior light. */
  glow(): B.Color3;
  mesh: B.Mesh;
}

B.Effect.ShadersStore["jumpVertexShader"] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;

B.Effect.ShadersStore["jumpFragmentShader"] = `
precision highp float;
varying vec3 vDir;
uniform float time;
uniform float mode;
uniform vec4 seed;   // x: offset, y: spin sign/speed, z: twist, w: hue shift
uniform float fade;  // 0 black .. 1 full
uniform float flash; // 0 .. 1 white

// --- noise ----------------------------------------------------------------
vec3 hash3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dot(hash3(i + vec3(0,0,0)), f - vec3(0,0,0)), dot(hash3(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                 mix(dot(hash3(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(hash3(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
             mix(mix(dot(hash3(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(hash3(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                 mix(dot(hash3(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(hash3(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z) * 0.5 + 0.5;
}
float fbm(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
vec3 hueShift(vec3 c, float h) {
  const vec3 k = vec3(0.57735);
  float ca = cos(h);
  return c * ca + cross(k, c) * sin(h) + k * dot(k, c) * (1.0 - ca);
}

// How far down the tunnel a direction looks: 0 at the sides, rising without
// limit towards dead ahead (capped near 4.2).
float tdepth(vec3 d) {
  return log(1.0 / max(0.015, 1.0 - d.z));
}

// The tunnel: a point on a unit circle round the line of travel (so there is
// no seam where the angle wraps), turned by spin and twist, and depth along
// it. The pattern streams towards and past the ship: forward motion.
vec3 tunnel(vec3 d, float twist, float spin, float speed) {
  float depth = tdepth(d);
  float a = atan(d.y, d.x) + spin * time * 0.5 + depth * twist;
  return vec3(cos(a), sin(a), depth * 1.3 + time * speed);
}

// The far end of the tunnel: not a fixed end, but a haze the tunnel goes on
// into, so it seems to run on for ever.
vec3 into(vec3 col, vec3 haze, float depth) {
  return mix(col, haze, smoothstep(1.8, 4.1, depth));
}

// --- styles -----------------------------------------------------------------
vec3 vortex(vec3 d) {
  float depth = tdepth(d);
  vec3 t = tunnel(d, seed.z, seed.y, 1.5);
  vec3 p = vec3(t.xy * 1.7, t.z * 2.0) + seed.x;
  float n = fbm(p);
  float n2 = fbm(vec3(t.xy * 3.6, t.z * 3.2) + n * 1.8 + seed.x * 1.7);
  float wisps = fbm(vec3(t.xy * 7.0, t.z * 6.0) + n2 * 2.0);
  vec3 deep = vec3(0.004, 0.012, 0.06), blue = vec3(0.06, 0.24, 0.85), pale = vec3(0.5, 0.75, 1.0), gold = vec3(1.0, 0.58, 0.16);
  vec3 col = mix(deep, blue, smoothstep(0.38, 0.72, n));
  col = mix(col, pale, smoothstep(0.62, 0.82, n) * smoothstep(0.45, 0.75, wisps) * 0.7);
  col += gold * smoothstep(0.56, 0.8, n2) * smoothstep(0.3, 0.65, n) * 1.6;
  float fwd = clamp(d.z, -1.0, 1.0);
  col *= 0.12 + 0.88 * smoothstep(-0.9, 0.5, fwd);                      // darker astern
  float bolt = step(0.982, noise(vec3(floor(time * 3.0) + seed.x, 0.0, 0.0)));
  col += bolt * vec3(0.6, 0.75, 1.0) * smoothstep(0.6, 0.85, n2) * 1.4; // lightning
  col = into(col, vec3(0.32, 0.48, 0.9), depth);                        // a pale glow it pours from
  return hueShift(col, seed.w * 0.25);
}

vec3 ink(vec3 d) {
  float depth = tdepth(d);
  vec3 t = tunnel(d, seed.z * 0.3, seed.y * 0.35, 0.9);
  vec3 p = vec3(t.xy * 1.3, t.z * 0.9) + seed.x;
  // Shapes folding into shapes: noise bent by noise bent by noise.
  vec3 q = vec3(fbm(p + vec3(0.0, 0.0, time * 0.15)), fbm(p + vec3(5.2, 1.3, 2.8)), fbm(p + vec3(1.7, 9.2, 3.1)));
  vec3 r = vec3(fbm(p + 2.4 * q + vec3(0.0, 0.0, time * 0.2)), fbm(p + 2.4 * q + vec3(8.3, 2.8, 4.4)), 0.0);
  float f = fbm(p + 2.6 * r.xyy);
  float w = fbm(vec3(t.xy * 3.0, t.z * 2.2) + 1.5 * q);
  vec3 col = mix(vec3(0.0, 0.0, 0.01), vec3(0.32, 0.05, 0.45), smoothstep(0.36, 0.72, f));
  col = mix(col, vec3(0.0, 0.38, 0.42), smoothstep(0.48, 0.8, r.x) * 0.65);
  col += vec3(0.85, 0.45, 1.0) * smoothstep(0.03, 0.0, abs(f - 0.56)) * 0.7;  // glowing rims where they meet
  col += vec3(0.3, 0.9, 0.9) * smoothstep(0.68, 0.86, w) * 0.4;               // finer wisps
  // Faint motes rushing past.
  float m = smoothstep(0.84, 0.95, noise(vec3(t.xy * 18.0, t.z * 14.0)));
  col += vec3(0.8, 0.7, 1.0) * m * 0.9 * smoothstep(0.3, 1.5, depth);
  col = into(col, vec3(0.05, 0.0, 0.08), depth);
  return hueShift(col, seed.w);
}

vec3 membrane(vec3 d) {
  float depth = tdepth(d);
  vec3 t = tunnel(d, seed.z * 0.5, seed.y * 0.6, 1.2);
  vec3 p = vec3(t.xy * 2.4, t.z * 2.6);
  vec3 i = floor(p), f = fract(p);
  float f1 = 8.0, f2 = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 h = hash3(i + g);
    vec3 o = 0.5 + 0.42 * sin(time * 0.6 + 6.2831 * h + seed.x);
    float dd = length(g + o - f);
    if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) { f2 = dd; }
  }
  float edge = f2 - f1;
  float pulse = 0.6 + 0.4 * sin(time * 1.7 + t.z * 0.8 + seed.x);
  float n = fbm(p * 0.5 + time * 0.1 + seed.x);
  vec3 col = vec3(0.0, 0.02, 0.025) + vec3(0.02, 0.08, 0.06) * n * smoothstep(0.0, 0.5, f1);
  col += vec3(0.1, 1.0, 0.65) * smoothstep(0.08, 0.0, edge) * pulse * 0.9;
  float fwd = clamp(d.z, -1.0, 1.0);
  col *= 0.2 + 0.8 * smoothstep(-0.9, 0.3, fwd);
  col = into(col, vec3(0.0, 0.07, 0.06), depth);
  return hueShift(col, seed.w * 0.5);
}

void main() {
  vec3 d = normalize(vDir);
  vec3 col = mode < 0.5 ? vortex(d) : mode < 1.5 ? ink(d) : membrane(d);
  col *= fade;
  col = mix(col, vec3(0.92, 0.96, 1.0), flash);
  gl_FragColor = vec4(col, 1.0);
}`;

export function buildJumpSpace(scene: B.Scene): JumpSpace {
  const mat = new B.ShaderMaterial("jumpSpace", scene, { vertex: "jump", fragment: "jump" }, {
    attributes: ["position"],
    uniforms: ["worldViewProjection", "time", "mode", "seed", "fade", "flash"],
  });
  mat.backFaceCulling = false;
  const mesh = B.MeshBuilder.CreateSphere("jumpSpace", { diameter: 9000, segments: 48, sideOrientation: B.Mesh.BACKSIDE }, scene);
  mesh.material = mat;
  mesh.infiniteDistance = true;
  mesh.isPickable = false;
  mesh.setEnabled(false);

  const GLOW: B.Color3[] = [new B.Color3(0.35, 0.55, 1.0), new B.Color3(0.45, 0.2, 0.7), new B.Color3(0.15, 0.9, 0.6)];
  let glow = new B.Color3(0, 0, 0);

  return {
    mesh,
    glow: () => glow,
    show(active, style, seed, elapsedS, remainingS) {
      if (!active) { mesh.setEnabled(false); glow = new B.Color3(0, 0, 0); return; }
      mesh.setEnabled(true);
      // A seed's worth of variety: offset, spin (and its direction), twist, hue.
      const r = (k: number) => { const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
      const spin = (r(1) < 0.5 ? -1 : 1) * (0.6 + r(2) * 0.9);
      // In with a flash over the first second and a half; out the same way at the end.
      const inT = Math.min(1, elapsedS / 1.5), outT = Math.min(1, remainingS / 1.5);
      const flash = Math.max(0, 1 - elapsedS / 0.6) + Math.max(0, 1 - remainingS / 0.6);
      mat.setFloat("time", elapsedS);
      mat.setFloat("mode", style);
      mat.setVector4("seed", new B.Vector4(r(3) * 50, spin, 0.4 + r(4) * 1.4, (r(5) - 0.5) * 1.2));
      mat.setFloat("fade", Math.min(inT, outT));
      mat.setFloat("flash", Math.min(1, flash));
      const pulse = 0.75 + 0.25 * Math.sin(elapsedS * (style === 2 ? 1.7 : 0.9));
      glow = GLOW[style]!.scale(Math.min(inT, outT) * pulse);
    },
  };
}
