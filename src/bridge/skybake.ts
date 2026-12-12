/**
 * A system's sky, drawn once by the graphics card into a picture that wraps the whole sky (space.ts lays it on the sky
 * sphere): the galaxy's band with its dust lanes, the same from every system; two or three nebulae of the system's own,
 * from its seed; the faint dust of unresolved stars; and the nearby systems from the map, in their true directions.
 * Nothing is read back, and it is not drawn again until the ship is somewhere else.
 */
import * as B from "@babylonjs/core";
import type { NearStar } from "../shared/sky";

/** The most nearby systems drawn: the brightest, if there are more. */
const MOST_STARS = 64;
const NEBULAE = 3;

const FRAGMENT = `
precision highp float;
varying vec2 vUV;
uniform vec2 size;
uniform float seed;
uniform float starCount;
// x, y (as shares of the picture), red, green, blue, brightness
uniform float stars[${MOST_STARS * 6}];
// direction (3), reach in radians, red, green, blue
uniform float nebulae[${NEBULAE * 7}];

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + vec3(7.1, 3.3, 5.7); a *= 0.5; }
  return s;
}
void main() {
  // The picture's own co-ordinates, top left to bottom right, and the direction on the sky that each point is.
  vec2 px = vec2(vUV.x, 1.0 - vUV.y);
  float lon = (px.x - 0.5) * 6.2831853, lat = (0.5 - px.y) * 3.1415927;
  vec3 dir = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  // Off the galaxy's band, which runs as a gentle wave round the sky (1 is pole to pole).
  float d = px.y - (0.5 + sin(px.x * 6.2831853) * 0.12);
  float band = exp(-d * d / 0.0045), wide = exp(-d * d / 0.03);
  vec3 col = vec3(0.0, 0.0, 0.012);

  // The band: mottled starlight, warmer towards the core, cut by lanes of dust.
  float mottle = fbm(dir * 3.4 + 11.0);
  float core = exp(-pow((px.x - 0.5) / 0.17, 2.0));
  vec3 light = mix(vec3(0.5, 0.62, 1.0), vec3(1.0, 0.84, 0.62), core);
  float glow = band * (0.35 + 1.3 * mottle * mottle) * (0.2 + 0.3 * core) + wide * 0.03;
  if (wide > 0.01) {
    float lanes = smoothstep(0.44, 0.6, fbm(dir * 6.3 + vec3(3.7, 1.1, 8.2))) * exp(-d * d / 0.0011);
    glow *= 1.0 - 0.82 * lanes;
  }
  col += light * glow;

  // The system's own nebulae: wisps of glowing gas, each in its colour.
  for (int i = 0; i < ${NEBULAE}; i++) {
    vec3 at = vec3(nebulae[i * 7], nebulae[i * 7 + 1], nebulae[i * 7 + 2]);
    float reach = nebulae[i * 7 + 3];
    float off = acos(clamp(dot(dir, at), -1.0, 1.0));
    if (reach <= 0.0 || off > reach) continue;
    vec3 tint = vec3(nebulae[i * 7 + 4], nebulae[i * 7 + 5], nebulae[i * 7 + 6]);
    float fall = 1.0 - off / reach;
    vec3 p = dir * (4.0 + float(i)) + seed * 31.0 + float(i) * 9.0;
    // Billows, and finer threads through them.
    float gas = fbm(p + fbm(p * 1.7) * 1.4);
    float threads = 1.0 - abs(2.0 * noise(p * 5.0) - 1.0);
    float body = smoothstep(0.42, 0.85, gas) * (0.7 + 0.6 * threads * threads);
    col += tint * body * fall * fall * 0.6;
    // A paler heart.
    col += mix(tint, vec3(1.0), 0.6) * pow(body * fall, 3.0) * 0.35;
  }

  // Unresolved stars, a faint dust: denser in the band, and no denser towards the picture's poles (where each point
  // of it covers less sky).
  vec2 cell = floor(vUV * size);
  float chance = hash(vec3(cell, seed * 91.0 + 5.0));
  float many = (0.0016 + 0.0075 * band + 0.0015 * wide) * cos(lat);
  if (chance < many) {
    float b = hash(vec3(cell, 77.0));
    float warm = hash(vec3(cell, 13.0));
    col += mix(vec3(0.82, 0.88, 1.0), vec3(1.0, 0.86, 0.7), step(0.8, warm)) * (0.05 + 0.3 * b * b);
  }

  // The nearby systems from the map.
  for (int i = 0; i < ${MOST_STARS}; i++) {
    if (float(i) >= starCount) break;
    vec2 at = vec2(stars[i * 6], stars[i * 6 + 1]);
    float bright = stars[i * 6 + 5];
    vec2 gap = px - at;
    gap.x -= floor(gap.x + 0.5);
    float r = length(gap * size), halo = 4.0 + bright * 18.0;
    if (r > halo) continue;
    vec3 tint = vec3(stars[i * 6 + 2], stars[i * 6 + 3], stars[i * 6 + 4]);
    float f = 1.0 - r / halo;
    col += tint * f * f * f * (0.35 + 0.45 * bright);
    col += (tint + 0.16) * smoothstep(1.6 + bright * 1.6, 0.6 + bright * 1.2, r);
  }

  // A grain finer than the picture's steps of brightness, so its faint gradients do not band.
  col += (hash(vec3(cell, 3.0)) - 0.5) / 255.0;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The colours a nebula glows in: hydrogen's red and rose, oxygen's teal, starlight's blue thrown back, and a dusty gold. */
const GLOWS: [number, number, number][] = [[1, 0.22, 0.3], [0.95, 0.35, 0.6], [0.18, 0.8, 0.72], [0.3, 0.45, 1], [0.95, 0.7, 0.35], [0.55, 0.3, 0.95]];

export function bakedSky(scene: B.Scene, width: number, height: number): { texture: B.ProceduralTexture; paint(seed: string, near: NearStar[]): void } {
  const texture = new B.ProceduralTexture("skyTex", { width, height }, { fragmentSource: FRAGMENT }, scene, null, true);
  // Drawn when asked, not every frame.
  texture.refreshRate = 0;
  texture.wrapU = B.Texture.WRAP_ADDRESSMODE;
  texture.wrapV = B.Texture.CLAMP_ADDRESSMODE;
  texture.setVector2("size", new B.Vector2(width, height));
  const bandY = (x: number) => 0.5 + Math.sin(x * Math.PI * 2) * 0.12;
  const paint = (seed: string, near: NearStar[]) => {
    const rnd = mulberry32(hashSeed(`${seed}:nebulae`));
    texture.setFloat("seed", rnd());
    // Two or three nebulae, most of them along the band, where the gas is.
    const nebulae: number[] = [], count = 2 + (rnd() < 0.5 ? 1 : 0);
    for (let i = 0; i < NEBULAE; i++) {
      const x = rnd(), y = (rnd() < 0.75 ? bandY(x) + (rnd() - 0.5) * 0.14 : 0.15 + rnd() * 0.7);
      const lon = (x - 0.5) * Math.PI * 2, lat = (0.5 - y) * Math.PI;
      const tint = GLOWS[Math.floor(rnd() * GLOWS.length)]!, reach = i < count ? 0.22 + rnd() * 0.4 : 0;
      nebulae.push(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon), reach, ...tint);
    }
    texture.setFloats("nebulae", nebulae);
    // The nearby systems: along the band, by their direction and their small height off the plane.
    const brightest = [...near].sort((a, b) => b.bright - a.bright).slice(0, MOST_STARS);
    const stars = new Array<number>(MOST_STARS * 6).fill(0);
    brightest.forEach((n, i) => {
      const x = n.lon / (Math.PI * 2) + 0.5;
      stars.splice(i * 6, 6, x, bandY(x) - n.lat / Math.PI, n.colour[0]!, n.colour[1]!, n.colour[2]!, n.bright);
    });
    texture.setFloats("stars", stars);
    texture.setFloat("starCount", brightest.length);
    texture.resetRefreshCounter();
  };
  return { texture, paint };
}
