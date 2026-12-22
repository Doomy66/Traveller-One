/**
 * The stars: round soft points in three sizes, the brightest bright enough to bloom. Random, not on the map, spread
 * evenly over the whole sky, and drawn afresh for each system (reseed) so every system has its own sky.
 */
import * as B from "@babylonjs/core";
import { hashOf, mulberry32 } from "../shared/seeded";
import { TONE, toneOf } from "./planetshade";

B.Effect.ShadersStore["starsVertexShader"] = `
precision highp float;
attribute vec3 position;
attribute vec4 color;
uniform mat4 worldViewProjection;
uniform float px;
varying vec3 vColour;
void main() {
  vColour = color.rgb;
  gl_Position = worldViewProjection * vec4(position, 1.0);
  gl_PointSize = max(2.0, color.a * px);
}`;
B.Effect.ShadersStore["starsFragmentShader"] = `
precision highp float;
varying vec3 vColour;
uniform float tone, fade;
${TONE}
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  float a = exp(-r * r * 4.0) * (1.0 - smoothstep(0.75, 1.0, r));
  gl_FragColor = vec4(toScreen(vColour, tone) * a * fade, a);
}`;

/** How many, how big (pixels across on a screen 1,080 high, the soft edge and all), and how bright, from and to. */
const LAYERS = [
  { count: 6000, size: 2.8, lo: 0.45, hi: 1.6 },
  { count: 500, size: 4.2, lo: 1.0, hi: 2.8 },
  { count: 50, size: 6.5, lo: 2.4, hi: 5.0 },
];
const COUNT = LAYERS.reduce((t, l) => t + l.count, 0);
/** How far out they are drawn. */
export const STARS_M = 7000;

export function buildStars(scene: B.Scene): { mesh: B.Mesh; reseed(seed: string): void } {
  const at = new Float32Array(COUNT * 3), col = new Float32Array(COUNT * 4);
  const scatter = (seedOf: (k: number) => number) => {
    let i = 0;
    for (const [k, l] of LAYERS.entries()) {
      const rnd = mulberry32(seedOf(k));
      for (let n = 0; n < l.count; n++, i++) {
        const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        at.set([r * Math.cos(th) * STARS_M, u * STARS_M, r * Math.sin(th) * STARS_M], i * 3);
        const b = l.lo + Math.pow(rnd(), 3) * (l.hi - l.lo), t = rnd();
        const [cr, cg, cb] = t < 0.15 ? [1, 0.8, 0.62] : t < 0.3 ? [0.72, 0.82, 1] : [0.96, 0.97, 1];
        col.set([cr * b, cg * b, cb * b, l.size], i * 4);
      }
    }
  };
  scatter((k) => 2024 + k);
  const mesh = new B.Mesh("stars", scene);
  mesh.setVerticesData(B.VertexBuffer.PositionKind, at, true);
  mesh.setVerticesData(B.VertexBuffer.ColorKind, col, true, 4);
  mesh.setIndices(Uint32Array.from({ length: COUNT }, (_, i) => i));
  const mat = new B.ShaderMaterial("starsMat", scene, { vertex: "stars", fragment: "stars" }, {
    attributes: ["position", "color"], uniforms: ["worldViewProjection", "px", "tone", "fade"], needAlphaBlending: true,
  });
  mat.pointsCloud = true;
  mat.alphaMode = B.Constants.ALPHA_ONEONE;
  mat.backFaceCulling = false;
  mat.onBindObservable.add(() => {
    mat.setFloat("px", scene.getEngine().getRenderHeight() / 1080);
    mat.setFloat("tone", toneOf(scene));
    mat.setFloat("fade", mesh.visibility);
  });
  mesh.material = mat;
  mesh.infiniteDistance = true;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  // The furthest of the see-through things but for the sky behind them: drawn first (as the sun's disc, space.ts).
  mesh.alphaIndex = -2;
  return {
    mesh,
    reseed(seed) {
      scatter((k) => hashOf(`${seed}:${k}`));
      mesh.updateVerticesData(B.VertexBuffer.PositionKind, at);
      mesh.updateVerticesData(B.VertexBuffer.ColorKind, col);
    },
  };
}
