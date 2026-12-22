/**
 * The sky over a landing: the air's own colours from the horizon up, the sun and the glow round it, the warm low light
 * of dawn and dusk on the sun's side, and clouds drifting over. All but clear at night and in thin air, so the stars show
 * through; none without air (landed.ts paint).
 */
import * as B from "@babylonjs/core";
import { NOISE, noiseBlock } from "./noise3";
import { TONE, toneOf } from "./planetshade";

B.Effect.ShadersStore["airSkyVertexShader"] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main() { vDir = position; gl_Position = worldViewProjection * vec4(position, 1.0); }`;
B.Effect.ShadersStore["airSkyFragmentShader"] = `
precision highp float;
varying vec3 vDir;
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 toSun;
uniform vec3 sunTint;
// how solid the sky is, how much daylight, how near sunset, how much of it is cloud
uniform vec4 air;
// how much of the sky is left (climbing out), the clouds' clock, the tone-mapping exposure (0 for none)
uniform vec3 state;
${NOISE}
${TONE}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0), near = max(dot(d, toSun), 0.0);
  vec3 col = mix(zenith, horizon, pow(1.0 - up, 3.0));
  // Low sun: the horizon warm under it, fading round and up.
  float side = max(dot(normalize(d.xz + 1e-4), normalize(toSun.xz + 1e-4)), 0.0);
  float dusk = air.z * pow(1.0 - up, 5.0) * (0.25 + 0.75 * side * side);
  col = mix(col, vec3(0.99, 0.6, 0.34), dusk * 0.75);
  float solid = max(air.x, dusk * 0.6 * step(0.001, air.x));
  vec3 lin = pow(col * 0.8, vec3(2.2));
  // The sun and the air's glow round it, redder the lower it stands.
  vec3 warm = mix(sunTint, vec3(1.0, 0.55, 0.25), air.z * 0.7);
  float shine = smoothstep(-0.06, 0.02, toSun.y);
  vec3 sun = warm * (pow(near, 6.0) * 0.10 + pow(near, 60.0) * 0.28 + pow(near, 900.0) * 1.5 + smoothstep(0.99985, 0.99993, near) * 14.0) * shine;
  // Clouds: a flat layer overhead, seen foreshortened out towards the horizon, where they thin into the haze.
  float cloud = 0.0;
  if (air.w > 0.0 && d.y > 0.015) {
    vec2 at = d.xz / (d.y + 0.08);
    vec3 p = vec3(at * 1.1 + vec2(state.y * 0.006, state.y * 0.002), state.y * 0.004);
    float n = fbm(p), towards = fbm(p + vec3(toSun.xz * 0.22, 0.0));
    float edge = mix(0.60, 0.36, air.w);
    cloud = smoothstep(edge, edge + 0.16, n) * smoothstep(0.015, 0.2, d.y);
    // Darker where there is more of it between here and the sun, brighter at the edges towards it.
    float lit = clamp(0.62 + (n - towards) * 3.2 - (n - edge) * 0.9, 0.22, 1.0);
    vec3 tint = mix(vec3(0.80, 0.83, 0.88), warm, 0.25 + 0.5 * air.z) * (lit * (0.06 + 0.72 * air.y) + pow(near, 12.0) * 0.35 * shine * (1.0 - cloud * 0.6));
    lin = mix(lin, tint, cloud * 0.9);
    solid = max(solid, cloud * (0.25 + 0.65 * air.y) * step(0.001, air.x));
  }
  lin += sun * (1.0 - cloud * 0.85) * min(1.0, air.x * 1.2);
  gl_FragColor = vec4(toScreen(lin, state.z), solid * state.x);
}`;

export interface AirSky {
  mat: B.ShaderMaterial;
  /** The colours (0 to 255, as the eye sees them), how solid the sky is, the daylight and the twilight (0 to 1), the cloud (0 for none). */
  paint(zenith: number[], horizon: number[], solid: number, day: number, twilight: number, cloud: number): void;
  /** Where the sun is (in the ground's frame), and its colour. */
  setSun(toSun: B.Vector3, tint: B.Color3): void;
  /** How much of the sky is left: 1 on the ground, 0 once in space. */
  fade(k: number): void;
}

export function airSky(scene: B.Scene): AirSky {
  const mat = new B.ShaderMaterial("landedSkyMat", scene, { vertex: "airSky", fragment: "airSky" }, {
    attributes: ["position"], uniforms: ["worldViewProjection", "zenith", "horizon", "toSun", "sunTint", "air", "state"], samplers: ["noiseMap"], needAlphaBlending: true,
  });
  mat.backFaceCulling = false;
  mat.disableDepthWrite = true;
  mat.setTexture("noiseMap", noiseBlock(scene));
  mat.setVector4("air", new B.Vector4(0, 0, 0, 0));
  mat.setVector3("toSun", new B.Vector3(0, 1, 0));
  mat.setColor3("sunTint", new B.Color3(1, 0.95, 0.86));
  mat.setVector3("zenith", B.Vector3.Zero());
  mat.setVector3("horizon", B.Vector3.Zero());
  let left = 1;
  const state = new B.Vector3();
  mat.onBindObservable.add(() => mat.setVector3("state", state.set(left, (performance.now() / 1000) % 36000, toneOf(scene))));
  const rgb = (c: number[]) => new B.Vector3(c[0]! / 255, c[1]! / 255, c[2]! / 255);
  return {
    mat,
    paint(zenith, horizon, solid, day, twilight, cloud) {
      mat.setVector3("zenith", rgb(zenith));
      mat.setVector3("horizon", rgb(horizon));
      mat.setVector4("air", new B.Vector4(solid, day, twilight, cloud));
    },
    setSun(toSun, tint) { mat.setVector3("toSun", toSun); mat.setColor3("sunTint", tint); },
    fade(k) { left = k; },
  };
}
