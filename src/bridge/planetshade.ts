/**
 * How a world is shaded from space: its own shaders, in place of Babylon's general-purpose material, for what that
 * could not do in one pass.
 *
 *  - The world's face: relief from the ground's slopes, the sea glinting in the sun, cloud as a layer of its own that
 *    drifts and throws shadows on the ground, city lights on the night side, and the air's haze thickening towards
 *    the limb. A gas giant's bands flow past each other, and its rings' shadow falls across it.
 *  - The air: a shell round the world, lit by the sun, blue by day and reddening at the terminator.
 *  - A giant's rings: a flat disc of ringlets and gaps, lit on its sunward face, the giant's shadow across it.
 *
 * All three write linear colour for the bridge's tone-mapping pass; where the scene has no such pass (the observation
 * port at Sensors, port.ts) they tone-map themselves (`tone`).
 */
import * as B from "@babylonjs/core";

const VERTEX = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPosW;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec2 vUV;
void main() {
  vec4 p = world * vec4(position, 1.0);
  vPosW = p.xyz;
  vNormalW = mat3(world) * normal;
  vLocal = position;
  vUV = uv;
  gl_Position = viewProjection * p;
}`;

/** The exposure for a shader to tone-map with itself, or 0 where a pass after the scene does it (the bridge's own picture). */
export const toneOf = (scene: B.Scene): number => (scene.imageProcessingConfiguration.applyByPostProcess ? 0 : scene.imageProcessingConfiguration.exposure);

/** Linear colour to the screen's, where no pass after the scene does it (tone > 0: the exposure). */
export const TONE = `
vec3 toScreen(vec3 c, float tone) {
  if (tone <= 0.0) return c;
  c *= tone;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
}`;

B.Effect.ShadersStore["t1WorldVertexShader"] = VERTEX;
B.Effect.ShadersStore["t1WorldFragmentShader"] = `
precision highp float;
varying vec3 vPosW;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec2 vUV;
uniform mat4 world;
uniform sampler2D surfaceMap;
uniform sampler2D detailMap;
uniform sampler2D veilMap;
uniform sampler2D ringMap;
uniform vec3 eye;
uniform vec3 toSun;
uniform vec3 sunColour;
uniform vec3 airColour;
uniform vec3 centre;
uniform vec3 ringAxis;
// relief, cloud, lights, giant
uniform vec4 opts;
// the clouds' drift, the giant's two band phases, how far through the flow's cycle
uniform vec4 flow;
// the rings' inner and outer edge (scene units), whether there are any
uniform vec3 ring;
// the air's amount, the tone-mapping exposure (0 for none), the face's own glow
uniform vec3 air;
// x: the map's place worked out from the point (a sphere built round the place she is landing at: space.ts);
// y: how far the air over the face has faded, closing on that place
uniform vec4 landing;
// Close to the place she is landing at, the ground's own maps (space.ts closeMaps), a row for each ring out from it and
// a column for each bearing: closeA, how many rings, the first's distance (km), the log of each one's growth, the
// world's radius (km); closeB, whether they are shown, how far out (km), how many bearings, how much their slopes are
// raised (to show from far off as the world's own do); closeC the place, closeE
// and closeN its east and north as the ground has them.
uniform sampler2D closeMap;
uniform sampler2D closeDetail;
uniform vec4 closeA;
uniform vec4 closeB;
uniform vec3 closeC;
uniform vec3 closeE;
uniform vec3 closeN;
// Lit as the ground's own view lights it (landed.ts), so the handover to it shows no step: the light its sky throws
// down (rgb, and its strength at full day), and its sea's colour (rgb) and how far over to that look (w).
uniform vec4 groundSky;
uniform vec4 groundLook;
${TONE}
void main() {
  vec3 nl = normalize(vLocal);
  // The map's place for this point: the sphere's own; or, on a sphere built round the place she is landing at (which
  // has no seam of its own), worked out from the point, the seam put where no block of pixels straddles it.
  vec2 uvW = vUV;
  if (landing.x > 0.5) {
    float phi = atan(nl.z, nl.x);
    float ua = fract(phi / 6.28318531), ub = fract(phi / 6.28318531 + 0.5) - 0.5;
    uvW = vec2(fwidth(ua) <= fwidth(ub) + 1e-6 ? ua : ub, acos(clamp(nl.y, -1.0, 1.0)) / 3.14159265);
  }
  // How far the ground's own maps take over here, and where on them this point is.
  float closeK = 0.0;
  vec2 closeUv = vec2(0.0);
  if (closeB.x > 0.5) {
    float km = atan(length(cross(nl, closeC)), dot(nl, closeC)) * closeA.w;
    closeK = 1.0 - smoothstep(closeB.y * 0.75, closeB.y, km);
    float bearing = atan(dot(nl, closeE), dot(nl, closeN) + 1e-9);
    float ringAt = log(max(km, closeA.y) / closeA.y) / closeA.z;
    closeUv = vec2(bearing / 6.28318531 + 0.5 / closeB.z, (ringAt + 0.5) / closeA.x);
  }
  vec4 closeCol = texture2D(closeMap, closeUv);
  vec4 closeDet = texture2D(closeDetail, closeUv);
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(eye - vPosW);
  vec3 L = toSun;
  // East and south on the surface as the maps run: the way the plate's columns and rows run (space.ts buildPlanet).
  float cosLat = max(length(nl.xz), 0.02);
  vec3 eastL = vec3(-nl.z, 0.0, nl.x) / cosLat;
  vec3 E = normalize(mat3(world) * eastL);
  vec3 S = normalize(mat3(world) * cross(eastL, nl));

  vec3 det = texture2D(detailMap, uvW).rgb;
  // The world's slopes are raised to show from space; the ground's are as they are (CLOSE_SLOPE 0.5).
  vec2 slope = mix((det.rg * 255.0 - 128.0) / 127.0 * opts.x, (closeDet.rg * 255.0 - 128.0) / 127.0 * 0.5 * closeB.w, closeK);
  det.b = mix(det.b, closeDet.b, closeK);
  vec3 Nr = normalize(N - (slope.x * E + slope.y * S));

  vec3 base;
  if (opts.w > 0.5) {
    // A giant: each latitude carried along by its own wind, east or west. Two copies half a cycle apart, each faded
    // out as it is about to start again, so the drift never ends and never shows its seam.
    float lat = 1.0 - uvW.y;
    float jet = cos(lat * 38.0 + flow.y) * 0.6 + cos(lat * 17.0 + flow.z) * 0.4;
    float p0 = flow.w, p1 = fract(flow.w + 0.5);
    vec3 c0 = texture2D(surfaceMap, uvW + vec2(jet * 0.035 * (p0 - 0.5), 0.0)).rgb;
    vec3 c1 = texture2D(surfaceMap, uvW + vec2(jet * 0.035 * (p1 - 0.5), 0.0)).rgb;
    base = mix(c0, c1, abs(2.0 * p0 - 1.0));
  } else {
    base = mix(texture2D(surfaceMap, uvW).rgb, closeCol.rgb, closeK);
  }
  base = pow(base, vec3(2.2));

  // The clouds, drifting; and their shadow, from the cloud that stands between this ground and the sun.
  vec2 cuv = uvW + vec2(flow.x, 0.0);
  float cloud = texture2D(veilMap, cuv).r * opts.y;
  vec2 sunward = vec2(dot(L, E) / (6.2832 * cosLat), -dot(L, S) / 3.1416) * 0.011;
  float shadow = texture2D(veilMap, cuv + sunward).r * opts.y;
  // Not round the place she is landing at: there the map's coarse glow of its towns spread over everything in view by
  // night, and the ground's own view has the town's lights (landed.ts).
  float lights = texture2D(veilMap, uvW).g * opts.z * (1.0 - closeK);

  float nl0 = dot(N, L);
  float day = smoothstep(-0.1, 0.15, nl0);
  // The relief only shapes the light that is there: it cannot light the night side.
  float lam = max(dot(Nr, L), 0.0) * smoothstep(-0.05, 0.1, nl0);
  // Through more air towards the terminator, the light reddens.
  vec3 warm = mix(vec3(1.0), vec3(1.0, 0.6, 0.36), min(1.0, air.x) * (1.0 - smoothstep(0.0, 0.4, nl0)));
  vec3 sunC = sunColour * 1.34;
  vec3 ground = base * lam * (1.0 - 0.55 * shadow);
  // Open water: the sun's glint, and a broad sheen round it.
  float water = det.b * (1.0 - cloud);
  float nh = max(dot(normalize(mix(Nr, N, det.b)), normalize(L + V)), 0.0);
  vec3 glint = vec3(water * (pow(nh, 800.0) * 2.0 + pow(nh, 60.0) * 0.1) * day);
  vec3 lit = (ground + glint) * warm * sunC;
  // Closing on the place, over to the ground view's own light: its colours as they are (not taken as the screen's),
  // under its mottle (about 0.75), lit by the sun (its 4.2 over pi is sunC's 1.34) and by its sky (and a little haze by
  // night); its sea its own colour, lit less by the sun and more by the sky it mirrors. Measured against the ground's
  // view at the handover, 13 December 2026, from evening to full day: within a few per cent.
  float toGround = closeK * groundLook.w;
  if (toGround > 0.0) {
    float dayG = smoothstep(-0.1, 0.14, nl0);
    vec3 sky = groundSky.rgb * groundSky.w * 1.1, sun = lam * (1.0 - 0.55 * shadow) * sunC;
    vec3 seen = mix(closeCol.rgb * 0.76 * (sun + sky * (0.24 + 0.76 * dayG)), groundLook.rgb * 0.7 * (0.8 * sun + 1.6 * sky * (0.05 + 0.95 * dayG)), det.b)
      + glint * sunC;
    lit = mix(lit, seen, toGround);
  }
  float cloudLit = clamp(nl0 * 1.1 + 0.12, 0.0, 1.0);
  vec3 col = mix(lit, vec3(0.92) * cloudLit * warm * sunC, cloud);
  col += vec3(1.0, 0.76, 0.42) * lights * 1.6 * (1.0 - day) * (1.0 - 0.85 * cloud);

  // The rings' shadow: where the way to the sun passes through them.
  float dn = dot(L, ringAxis);
  float t = -dot(vPosW - centre, ringAxis) / (abs(dn) < 0.001 ? 0.001 : dn);
  float q = (length(vPosW + L * t - centre) - ring.x) / max(1.0, ring.y - ring.x);
  float ringShade = texture2D(ringMap, vec2(clamp(q, 0.0, 1.0), 0.25)).r * step(0.0, q) * step(q, 1.0) * step(0.0, t) * ring.z;
  col *= 1.0 - 0.75 * ringShade;

  // The air over the face: thin looking straight down, deep towards the limb, lit only where the sun reaches it.
  // Kept within 0 to 1: straight down at the middle of the face, rounding takes dot(N, V) a hair over 1, and the
  // power of a number below 0 is no number at all on the T600 (a black square there, flickering, once bloom had
  // spread the one bad pixel. The user's, 12 December 2026).
  float rim = pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 2.6);
  col += airColour * sunC * rim * smoothstep(-0.22, 0.3, nl0) * air.x * 0.5 * (1.0 - landing.y);
  col += base * air.z;
  gl_FragColor = vec4(toScreen(col, air.y), 1.0);
}`;

B.Effect.ShadersStore["t1AirVertexShader"] = VERTEX;
B.Effect.ShadersStore["t1AirFragmentShader"] = `
precision highp float;
varying vec3 vPosW;
uniform vec3 eye;
uniform vec3 toSun;
uniform vec3 sunColour;
uniform vec3 airColour;
uniform vec3 centre;
// the world's radius and the shell's (scene units), the air's amount, the tone-mapping exposure (0 for none)
uniform vec4 shape;
${TONE}
void main() {
  // How near the line of sight passes to the world: at its limb the air is deepest, thinning to the shell's edge.
  vec3 rd = normalize(vPosW - eye);
  vec3 oc = centre - eye;
  float along = dot(oc, rd);
  vec3 nearest = eye + rd * along;
  float h = clamp((length(nearest - centre) - shape.x) / max(1.0, shape.y - shape.x), 0.0, 1.0);
  float dense = exp(-h * 4.5) * (1.0 - smoothstep(0.6, 1.0, h));
  // Lit by the sun where it is day at that point of the limb; red and gold at the terminator.
  float nl0 = dot(normalize(nearest - centre), toSun);
  float day = smoothstep(-0.28, 0.22, nl0);
  vec3 tint = mix(vec3(1.0, 0.42, 0.18), airColour, smoothstep(-0.12, 0.35, nl0));
  // Looking towards the sun through the limb, the air glares.
  float glare = pow(max(dot(rd, toSun), 0.0), 10.0);
  vec3 col = (tint * day * 1.15 + sunColour * glare * day * 0.9) * dense * shape.z * sunColour;
  gl_FragColor = vec4(toScreen(col, shape.w), 1.0);
}`;

B.Effect.ShadersStore["t1RingVertexShader"] = VERTEX;
B.Effect.ShadersStore["t1RingFragmentShader"] = `
precision highp float;
varying vec3 vPosW;
varying vec3 vLocal;
uniform sampler2D ringMap;
uniform vec3 eye;
uniform vec3 toSun;
uniform vec3 sunColour;
uniform vec3 centre;
uniform vec3 ringAxis;
// the inner edge as a share of the outer, the giant's radius (scene units), the tone-mapping exposure (0 for none)
uniform vec3 shape;
${TONE}
void main() {
  float q = (length(vLocal.xy) - shape.x) / (1.0 - shape.x);
  vec2 at = vec2(clamp(q, 0.0, 1.0), 0.0);
  vec3 tint = pow(texture2D(ringMap, at + vec2(0.0, 0.75)).rgb, vec3(2.2));
  float hide = texture2D(ringMap, at + vec2(0.0, 0.25)).r;
  if (q < 0.0 || q > 1.0) discard;
  // The rings' two edges fade over a pixel or so. Cut hard, the edge crawled as the giant turned.
  float soft = max(fwidth(q) * 1.5, 0.0015);
  float rim = smoothstep(0.0, soft, q) * smoothstep(0.0, soft, 1.0 - q);
  // In the giant's shadow: behind it from the sun, and within its radius of the line through it.
  vec3 d = vPosW - centre;
  float t = dot(d, toSun);
  float lit = t > 0.0 ? 1.0 : smoothstep(shape.y * 0.97, shape.y * 1.05, length(d - toSun * t));
  // The face turned to the sun is bright; seen from the other side, only what light comes through.
  float sunSide = dot(ringAxis, toSun) * dot(ringAxis, eye - vPosW);
  float face = sunSide > 0.0 ? 1.0 : 0.4;
  // Thinned to nothing close to the eye: there the rings are scattered boulders, not a sheet.
  float alpha = hide * rim * smoothstep(500.0, 2600.0, distance(eye, vPosW));
  gl_FragColor = vec4(toScreen(tint * sunColour * 1.6 * (0.04 + 0.96 * lit) * face, shape.z), alpha);
}`;

const SHARED = ["world", "viewProjection", "eye", "toSun", "sunColour", "centre"];

/** The world's face. */
export function worldMaterial(scene: B.Scene): B.ShaderMaterial {
  return new B.ShaderMaterial("worldMat", scene, { vertex: "t1World", fragment: "t1World" }, {
    attributes: ["position", "normal", "uv"],
    uniforms: [...SHARED, "airColour", "ringAxis", "opts", "flow", "ring", "air", "landing", "closeA", "closeB", "closeC", "closeE", "closeN", "groundSky", "groundLook"],
    samplers: ["surfaceMap", "detailMap", "veilMap", "ringMap", "closeMap", "closeDetail"],
  });
}

/** The air round it: drawn on the inside of a shell, added to what is behind. */
export function airMaterial(scene: B.Scene): B.ShaderMaterial {
  const m = new B.ShaderMaterial("airMat", scene, { vertex: "t1Air", fragment: "t1Air" }, {
    attributes: ["position", "normal", "uv"], uniforms: [...SHARED, "airColour", "shape"], needAlphaBlending: true,
  });
  m.alphaMode = B.Constants.ALPHA_ADD;
  // Never let the air's depth fight the surface under it.
  m.disableDepthWrite = true;
  return m;
}

/** A giant's rings: seen from both sides, laid over what is behind. */
export function ringMaterial(scene: B.Scene): B.ShaderMaterial {
  const m = new B.ShaderMaterial("ringMat", scene, { vertex: "t1Ring", fragment: "t1Ring" }, {
    attributes: ["position", "normal", "uv"], uniforms: [...SHARED, "ringAxis", "shape"], samplers: ["ringMap"], needAlphaBlending: true,
  });
  m.backFaceCulling = false;
  m.disableDepthWrite = true;
  return m;
}

/** A plain map of one colour, for a world with no map of that kind (level ground, no cloud, no rings). */
export function plainMap(scene: B.Scene, name: string, rgb: string): B.DynamicTexture {
  const tex = new B.DynamicTexture(name, { width: 2, height: 2 }, scene, false);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = rgb;
  ctx.fillRect(0, 0, 2, 2);
  tex.update();
  return tex;
}
