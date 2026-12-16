import * as B from "@babylonjs/core";
import { SKY_REACH, type Space } from "./space";
import { tasksLeft, type GameState } from "../shared/game";
import { giantColumn, GIANT_COLUMN_U } from "./world";

/**
 * The giant's colour `frac` of the way down its face: from the column kept when it was painted (world.ts giantColumn),
 * else read off the texture's canvas (slow on a GPU-drawn one: the stall the column is there to spare).
 */
function colourDown(surface: B.DynamicTexture, frac: number): B.Color3 {
  const col = giantColumn.get(surface), { width, height } = surface.getSize();
  const y = Math.min(height - 1, Math.floor(height * frac));
  const d = col ? col.subarray(y * 4, y * 4 + 4)
    : (surface.getContext() as unknown as CanvasRenderingContext2D).getImageData(Math.floor(width * GIANT_COLUMN_U), y, 1, 1).data;
  return new B.Color3(d[0]! / 255, d[1]! / 255, d[2]! / 255);
}

/**
 * Skimming a gas giant, outside the windows, while the ship's "Skimming fuel"
 * task runs (it follows the task, so a fast-forward speeds it up):
 *
 * - the dive: the giant swings round under the bow and swells until it fills
 *   the window, its face lit, never quite reaching the ship (inside it there
 *   would be nothing to see), until the cloud deck takes over;
 * - the skim: belly down a few hundred metres over the cloud tops, the deck in
 *   the giant's own colours racing past below, haze at the horizon, cloud
 *   streamers whipping by the canopy and a little buffeting;
 * - the climb: the clouds fall away and the giant shrinks back to orbit.
 *
 * Each layer of the giant's atmosphere it skims in (skimming.ts, Companion p163) looks its own: the Extreme
 * Shallows high over the deck in thin, pale streamers; the Shallows just over the cloud tops; the Deep down in
 * the cloud itself, an overcast of the giant's paler bands closing the sky, thick cloud in its darker bands racing
 * past, the light dimmer and the buffeting harder.
 */
export interface Skim {
  /** Each frame: `near` is how big the body would look otherwise. */
  frame(g: GameState, near: number): void;
}

const SKIM_TASK = "Skimming fuel";

/** How each layer looks: where the deck sits below, the haze, the cloud streamers, the overcast above, the buffeting. */
interface Look {
  deckY: number; haze: number; puffs: number; wisps: number; size: number; buffet: number;
  /** An overcast's opacity (0: open sky), and the deck's glow against the Shallows'. */
  ceiling: number; glow: number;
  /** The streamers' colours: pale (lifted towards white), the giant's own, or its darker bands. */
  tint: "pale" | "own" | "dark";
  /**
   * How far below the ship's level the streamers start, so they come from the horizon (the user's, 12 December 2026:
   * "at all skimming depths, the clouds are supposed to come from the horizon"). High over the deck its edge is well
   * below the ship's level, and streamers at that level came out of space above it: 700 puts the highest on it.
   * They climb from there to the ship's level as they come, so they fly at the ship and not under it.
   */
  drop: number;
  /**
   * The gas the ship is in (0 to 1): how much of everything outside it hides. The user's picture of the three
   * (12 December 2026): the giant is a huge ball of gas; the Extreme Shallows is its very edge, with plenty of cloud
   * flying at the ship still; the Deep is way down in it, "gas all around you. Lots of clouds, you can't see anything
   * at all"; the Shallows is between the two.
   */
  veil: number;
}
const LOOKS: Record<2 | 3 | 4, Look> = {
  2: { deckY: -1500, haze: 0.1, puffs: 560, wisps: 40, size: 1, buffet: 0.005, ceiling: 0, glow: 1.05, tint: "pale", drop: 700, veil: 0 },
  3: { deckY: -300, haze: 0.18, puffs: 480, wisps: 70, size: 1, buffet: 0.012, ceiling: 0, glow: 1, tint: "own", drop: 0, veil: 0.45 },
  4: { deckY: -120, haze: 0.45, puffs: 560, wisps: 120, size: 1.25, buffet: 0.022, ceiling: 0.9, glow: 0.78, tint: "dark", drop: 0, veil: 0.88 },
};
/**
 * Real seconds the dive and the climb out take at most (the skim fills the rest). The climb is the shorter: most of
 * the time belongs in the clouds. Fast-forwarded, both shrink to a share of the fast-forward (a fixed 25 seconds each
 * didn't fit in it, and the ship climbed out almost as soon as she reached the deck).
 */
const DIVE_S = 25, CLIMB_S = 8;
/** Where the streamers start, in the Shallows: this far below and above the ship's level (a look's `drop` lowers them), about this far ahead. */
const PUFFS_LOW = -260, PUFFS_HIGH = 160, PUFFS_AHEAD = 4350;
/** The same for the wisps by the canopy. */
const WISPS_LOW = -20, WISPS_HIGH = 40, WISPS_AHEAD = 800;
const DIVE_SHARE = 0.25, CLIMB_SHARE = 0.12;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A soft round puff, for the cloud streamers. */
function puffTexture(scene: B.Scene): B.DynamicTexture {
  const t = new B.DynamicTexture("skimPuff", { width: 128, height: 128 }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,0.9)");
  g.addColorStop(0.45, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  t.hasAlpha = true;
  t.update();
  return t;
}

/** The giant's band colours, sampled down the middle of its surface texture. */
function bandColours(surface: B.DynamicTexture): B.Color3[] {
  return Array.from({ length: 8 }, (_, i) => colourDown(surface, (i + 1) / 9));
}

/** A colour made a little more vivid, so it survives the bridge's tone mapping looking like itself. */
function vivid(c: B.Color3, k = 1.3): B.Color3 {
  const grey = (c.r + c.g + c.b) / 3;
  const f = (v: number) => Math.max(0, Math.min(1, grey + (v - grey) * k));
  return new B.Color3(f(c.r), f(c.g), f(c.b));
}

/**
 * The cloud deck's texture: the giant's colours, sampled from pole to pole down
 * its surface, laid as bands (a few wide ones, as the giant's own are), with
 * wavy edges, eddies and streaks so it reads as cloud racing past.
 */
function paintDeck(scene: B.Scene, surface: B.DynamicTexture): B.DynamicTexture {
  const W = 512, H = 512;
  const t = new B.DynamicTexture("skimDeckTex", { width: W, height: H }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  // The giant's colours down its middle, latitude by latitude.
  const samples = 12;
  const cols = Array.from({ length: samples }, (_, i) => vivid(colourDown(surface, (i + 0.5) / samples)));
  const css = (k: B.Color3, a = 1) => `rgba(${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)},${a})`;
  const r = mulberry(17);
  // Bands whose edges meander along the path (the texture's x, which runs with the ship): big slow
  // swings and smaller ripples, whole numbers of waves per tile so the deck has no seams. As the ship
  // flies, the edges drift from side to side and the bands widen and narrow.
  const bandH = H / samples;
  // One edge per boundary, round a loop: the last band's lower edge is the first band's upper one, so
  // where the texture repeats the bands meet on a meandering edge like any other, not a straight seam.
  const edge = Array.from({ length: samples }, () => {
    const k1 = 1 + Math.floor(r() * 2), k2 = 3 + Math.floor(r() * 3), p1 = r() * 6.28, p2 = r() * 6.28;
    const a1 = bandH * (0.35 + r() * 0.45), a2 = bandH * (0.08 + r() * 0.12);
    return (x: number) => a1 * Math.sin((x / W) * 6.2832 * k1 + p1) + a2 * Math.sin((x / W) * 6.2832 * k2 + p2);
  });
  for (let i = 0; i < samples; i++) {
    const up = edge[i]!, down = edge[(i + 1) % samples]!;
    // Drawn three times, a tile above and below too, so bands crossing the wrap fill both ends.
    for (const shift of [-H, 0, H]) {
      c.fillStyle = css(cols[i]!);
      c.beginPath();
      const top = i * bandH + shift, bottom = (i + 1) * bandH + shift;
      c.moveTo(0, top + up(0));
      for (let x = 0; x <= W; x += 8) c.lineTo(x, top + up(x));
      for (let x = W; x >= 0; x -= 8) c.lineTo(x, bottom + down(x));
      c.closePath();
      c.fill();
    }
  }
  // Eddies: big swirls straddling the band edges, and smaller streaks, lighter and darker than their band.
  for (let k = 0; k < 40; k++) {
    const i = Math.floor(r() * samples), x = r() * W, y = i * bandH + edge[i]!(x);
    const from = cols[(i + samples - 1) % samples]!, into = cols[i]!;
    for (const [dx, col] of [[-1, into], [1, from]] as const) {
      c.fillStyle = css(col, 0.55);
      c.beginPath();
      c.ellipse(x + dx * 10, y + dx * 4, 18 + r() * 30, 6 + r() * 9, (r() - 0.5) * 0.5, 0, Math.PI * 2);
      c.fill();
    }
  }
  for (let k = 0; k < 260; k++) {
    const y = r() * H, band = cols[Math.min(samples - 1, Math.max(0, Math.floor(y / bandH)))]!;
    const shade = r() < 0.5 ? B.Color3.Lerp(band, new B.Color3(1, 0.97, 0.92), 0.35) : band.scale(0.72);
    c.fillStyle = css(shade, 0.18 + r() * 0.25);
    c.beginPath();
    c.ellipse(r() * W, y, 8 + r() * 46, 2 + r() * 6, (r() - 0.5) * 0.3, 0, Math.PI * 2);
    c.fill();
  }
  // Soften it all so the bands blend at their edges, as cloud does.
  // Blurred as a 3 x 3 tiling and cut from the middle, so the edges blend with the next tile (blurring the
  // tile alone fades its edges and leaves a line where the deck repeats).
  const tiled = document.createElement("canvas");
  tiled.width = W * 3; tiled.height = H * 3;
  const tc = tiled.getContext("2d")!;
  tc.filter = "blur(3px)";
  const flat = document.createElement("canvas");
  flat.width = W * 3; flat.height = H * 3;
  const fc = flat.getContext("2d")!;
  for (let ty = 0; ty < 3; ty++) for (let tx = 0; tx < 3; tx++) fc.drawImage(c.canvas as CanvasImageSource, tx * W, ty * H);
  tc.drawImage(flat, 0, 0);
  c.clearRect(0, 0, W, H);
  c.drawImage(tiled, W, H, W, H, 0, 0, W, H);
  t.update();
  return t;
}

function mulberry(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** `pitch`: how far below level the middle of the bridge's window is, ahead (radians); the skim's horizon is put there. */
export function buildSkim(scene: B.Scene, space: Space, camera: B.Camera, pitch: number): Skim {
  const root = new B.TransformNode("skim", scene);
  root.setEnabled(false);

  // The cloud deck: a great plane below the ship, the giant's surface tiled over it and racing aft.
  const deck = B.MeshBuilder.CreateGround("skimDeck", { width: 80000, height: 80000 }, scene);
  deck.parent = root;
  deck.isPickable = false;
  const deckMat = new B.StandardMaterial("skimDeckMat", scene);
  deckMat.disableLighting = true;
  // Unlit, a material still adds its diffuse colour in full: black, or the deck is all but white.
  deckMat.diffuseColor = B.Color3.Black();
  deckMat.specularColor = B.Color3.Black();
  deckMat.emissiveColor = new B.Color3(0.17, 0.17, 0.17); // the painted colours (paintDeck): the bridge's exposure and bloom lift them a long way
  // Solid: its far edge is softened by the haze instead (an opacity texture hid it altogether).
  deckMat.backFaceCulling = false;
  deck.material = deckMat;

  // Haze at the horizon: a ring round the ship, thick at the cloud tops, clear above.
  const haze = B.MeshBuilder.CreateCylinder("skimHaze", { diameter: 30000, height: 2400, cap: B.Mesh.NO_CAP, tessellation: 48, sideOrientation: B.Mesh.DOUBLESIDE }, scene);
  haze.parent = root;
  haze.isPickable = false;
  const hazeMat = new B.StandardMaterial("skimHazeMat", scene);
  hazeMat.disableLighting = true;
  hazeMat.diffuseColor = B.Color3.Black();
  hazeMat.specularColor = B.Color3.Black();
  hazeMat.disableDepthWrite = true;
  hazeMat.backFaceCulling = false;
  haze.material = hazeMat;

  // Cloud streamers: puffs coming from far ahead and racing past, some right by the canopy.
  const puffs = new B.ParticleSystem("skimPuffs", 2000, scene);
  puffs.particleTexture = puffTexture(scene);
  puffs.blendMode = B.ParticleSystem.BLENDMODE_STANDARD;
  const emitter = new B.TransformNode("skimEmitter", scene);
  emitter.parent = root;
  puffs.emitter = emitter as unknown as B.AbstractMesh;
  puffs.isLocal = false;
  puffs.minEmitBox = new B.Vector3(-2600, PUFFS_LOW, 3500);
  puffs.maxEmitBox = new B.Vector3(2600, PUFFS_HIGH, 5200);
  puffs.direction1 = new B.Vector3(-0.04, 0, -1);
  puffs.direction2 = new B.Vector3(0.04, 0.01, -1);
  puffs.minEmitPower = 2600;
  puffs.maxEmitPower = 3600;
  puffs.minLifeTime = 2.4;
  puffs.maxLifeTime = 3.2;
  puffs.minSize = 120;
  puffs.maxSize = 560;
  puffs.emitRate = 0;
  puffs.updateSpeed = 1 / 60;
  // A few close ones: thin wisps flicking past the canopy itself.
  const wisps = new B.ParticleSystem("skimWisps", 260, scene);
  wisps.particleTexture = puffs.particleTexture;
  wisps.blendMode = B.ParticleSystem.BLENDMODE_STANDARD;
  wisps.emitter = emitter as unknown as B.AbstractMesh;
  wisps.minEmitBox = new B.Vector3(-90, WISPS_LOW, 700);
  wisps.maxEmitBox = new B.Vector3(90, WISPS_HIGH, 900);
  wisps.direction1 = new B.Vector3(-0.02, 0, -1);
  wisps.direction2 = new B.Vector3(0.02, 0, -1);
  wisps.minEmitPower = 900;
  wisps.maxEmitPower = 1300;
  wisps.minLifeTime = 0.9;
  wisps.maxLifeTime = 1.2;
  wisps.minSize = 6;
  wisps.maxSize = 28;
  wisps.emitRate = 0;

  // The Deep's overcast: a second cloud deck overhead, in the giant's paler bands, closing off the sky.
  const ceiling = B.MeshBuilder.CreateGround("skimCeiling", { width: 80000, height: 80000 }, scene);
  ceiling.parent = root;
  ceiling.isPickable = false;
  ceiling.position.y = 450;
  const ceilingMat = new B.StandardMaterial("skimCeilingMat", scene);
  ceilingMat.disableLighting = true;
  ceilingMat.diffuseColor = B.Color3.Black();
  ceilingMat.specularColor = B.Color3.Black();
  ceilingMat.backFaceCulling = false;
  ceilingMat.disableDepthWrite = true;
  ceiling.material = ceilingMat;
  ceiling.setEnabled(false);

  // The gas the ship is in: a shell round it in the haze's colour, over everything outside (a look's `veil`). The
  // streamers are drawn after it, so they come out of the murk. Drawn after the haze and the overcast and before
  // anything else see-through (the bridge's own), whatever their distances: hence the alpha indices.
  const veil = B.MeshBuilder.CreateSphere("skimVeil", { diameter: 5000, segments: 16, sideOrientation: B.Mesh.BACKSIDE }, scene);
  veil.parent = root;
  veil.isPickable = false;
  const veilMat = new B.StandardMaterial("skimVeilMat", scene);
  veilMat.disableLighting = true;
  veilMat.diffuseColor = B.Color3.Black();
  veilMat.specularColor = B.Color3.Black();
  veilMat.disableDepthWrite = true;
  veilMat.alpha = 0;
  veil.material = veilMat;
  veil.setEnabled(false);
  // The deck too: fading in during the dive it is see-through, and left last it was drawn over the veil, then dropped
  // under it at once when it came solid.
  // After the giant's air and rings too (space.ts: 2 and 1): drawn before it, the air's glare at the limb shone through
  // the murk at full strength as the ship dived and climbed (the user's, 16 December 2026: "star like artifact on entry
  // and exit").
  deck.alphaIndex = 0; haze.alphaIndex = 0; ceiling.alphaIndex = 0; veil.alphaIndex = 3;
  // Babylon draws particles before anything see-through, so the haze, the overcast and the veil were painted over
  // the streamers and hid them (the Deep showed none at all). They go in a later group, drawn after all of those,
  // the depth buffer kept so the bridge still stands in front of them.
  scene.setRenderingAutoClearDepthStencil(1, false);
  puffs.renderingGroupId = 1;
  wisps.renderingGroupId = 1;

  // Lit by nothing but themselves: keep them out of the glow layer, which would bloom the whole deck.
  for (const l of scene.effectLayers) if (l instanceof B.GlowLayer) { l.addExcludedMesh(deck); l.addExcludedMesh(haze); l.addExcludedMesh(ceiling); l.addExcludedMesh(veil); }

  let active = false;
  /** When this skim was first seen (ms), for the dive. */
  let seenAt = 0;
  let shownFor: B.BaseTexture | null = null;
  let deckTex: B.Texture | null = null;
  let shake = new B.Vector3();
  let last = performance.now();
  let ceilingTex: B.Texture | null = null;
  /** The stars and the sun, put out while the Deep's overcast hides them (they would show through it). */
  let hidden: B.AbstractMesh[] = [];
  const skyHidden = (hide: boolean) => {
    if (hide && !hidden.length) {
      hidden = scene.meshes.filter((m) => m.isEnabled() && /^(sky|stars|sunDisc)/.test(m.name));
      for (const m of hidden) m.setEnabled(false);
    } else if (!hide && hidden.length) {
      for (const m of hidden) m.setEnabled(true);
      hidden = [];
    }
  };
  /** The giant's colours (takeColours), and the layer the look was last set for. */
  let bands: B.Color3[] = [], avg = new B.Color3(0.5, 0.5, 0.5), baseGlow = 0.17;
  let look: Look = LOOKS[3], lookFor: B.BaseTexture | null = null, lookLayer = 0;

  /** The layer's look: the streamers' colours and size, the deck's glow, the overcast (Deep). */
  const applyLook = (layer: 2 | 3 | 4) => {
    look = LOOKS[layer];
    lookLayer = layer;
    lookFor = shownFor;
    // Where and how big the streamers are, whether or not the giant's colours are in yet.
    puffs.minSize = 120 * look.size; puffs.maxSize = 560 * look.size;
    puffs.minEmitBox.y = PUFFS_LOW - look.drop;
    puffs.maxEmitBox.y = PUFFS_HIGH - look.drop;
    puffs.direction1.y = look.drop / PUFFS_AHEAD;
    puffs.direction2.y = look.drop / PUFFS_AHEAD + 0.01;
    // The wisps by the canopy come up the same line as the streamers, from the horizon. Left at the ship's level in
    // the Extreme Shallows they were a second source of cloud, above it ("light skim has 2 sources of clouds. lower
    // it or drop it entirely": the user's, 12 December 2026).
    const low = (look.drop * WISPS_AHEAD) / PUFFS_AHEAD;
    wisps.minEmitBox.y = WISPS_LOW - low;
    wisps.maxEmitBox.y = WISPS_HIGH - low;
    wisps.direction1.y = wisps.direction2.y = look.drop / PUFFS_AHEAD;
    wisps.minSize = 6 * look.size; wisps.maxSize = 28 * look.size;
    if (!bands.length) return;
    const white = new B.Color3(1, 1, 1);
    // Pale: the giant's bands lifted towards white; dark: its darker bands, deeper still.
    const [light, dark] = look.tint === "pale" ? [vivid(B.Color3.Lerp(bands[1]!, white, 0.5)), vivid(B.Color3.Lerp(avg, white, 0.35))]
      : look.tint === "dark" ? [vivid(bands[5]!.scale(0.85), 1.4), vivid(B.Color3.Lerp(bands[7]!, bands[3]!, 0.3).scale(0.7), 1.4)]
      : [vivid(B.Color3.Lerp(bands[1]!, white, 0.2)), vivid(B.Color3.Lerp(bands[5]!, avg, 0.2))];
    const a = look.tint === "dark" ? 0.45 : look.tint === "pale" ? 0.28 : 0.32;
    for (const ps of [puffs, wisps]) {
      ps.color1 = new B.Color4(light.r * 0.8, light.g * 0.8, light.b * 0.8, a);
      ps.color2 = new B.Color4(dark.r * 0.8, dark.g * 0.8, dark.b * 0.8, a * 0.8);
      ps.colorDead = new B.Color4(avg.r, avg.g, avg.b, 0);
    }
    // The streamers fade in as they come: they are born out beyond the veil (2,500), which the particles are drawn
    // after, and born at full strength they popped out of the murk in the Deep. In by a fifth of their life, about
    // where they reach the veil; from there out to the end as before, fading to colorDead. (With gradients,
    // color1/color2/colorDead are not used. Held at full strength instead, the Extreme Shallows came out a white haze.)
    for (const gr of [...(puffs.getColorGradients() ?? [])]) puffs.removeColorGradient(gr.gradient);
    const clear = (c: B.Color4) => new B.Color4(c.r, c.g, c.b, 0);
    puffs.addColorGradient(0, clear(puffs.color1), clear(puffs.color2));
    puffs.addColorGradient(0.2, B.Color4.Lerp(puffs.color1, puffs.colorDead, 0.2), B.Color4.Lerp(puffs.color2, puffs.colorDead, 0.2));
    puffs.addColorGradient(1, puffs.colorDead.clone());
    const k = baseGlow * look.glow;
    deckMat.emissiveColor = new B.Color3(k, k, k);
    hazeMat.emissiveColor = look.tint === "dark" ? B.Color3.Lerp(avg, bands[5]!, 0.4) : B.Color3.Lerp(avg, white, look.tint === "pale" ? 0.45 : 0.25);
    veilMat.emissiveColor = hazeMat.emissiveColor;
    // The overcast: the deck's own clouds again, seen from below, washed towards the giant's paler bands.
    ceiling.setEnabled(look.ceiling > 0);
    if (look.ceiling > 0 && deckTex && !ceilingTex) {
      ceilingTex = deckTex.clone();
      ceilingTex.vOffset = 0.71;
      ceilingTex.uScale = 4;
    }
    ceilingMat.emissiveTexture = ceilingTex;
    const c = B.Color3.Lerp(bands[1]!, white, 0.25).scale(baseGlow * 3.2);
    ceilingMat.emissiveColor = c;
  };

  /** Take the giant's own surface and colours, once its texture is there (it may load after the skim begins). */
  const takeColours = () => {
    const surface = space.surface();
    if (surface && surface !== shownFor && surface.isReady()) {
      shownFor = surface;
      deckTex?.dispose();
      ceilingTex?.dispose();
      ceilingTex = null;
      // The deck painted from the giant's own bands, a few wide ones with swirls in them, so its
      // colours are the giant's (a dimmed copy of the whole surface read as mud).
      deckTex = paintDeck(scene, surface);
      deckTex.wrapU = deckTex.wrapV = B.Texture.WRAP_ADDRESSMODE;
      // Bands along the ship's path (skimming follows a band): seen this low, bands across the path
      // squash into one blur, while bands along it stream away to the horizon as stripes.
      deckTex.wAng = Math.PI / 2;
      deckTex.uScale = 6;
      deckTex.vScale = 4;
      deckTex.anisotropicFilteringLevel = 16;
      // Not with a repeat of the texture straight down the middle of the ship's path.
      deckTex.vOffset = 0.37;
      deckMat.emissiveTexture = deckTex;
      bands = bandColours(surface);
      avg = bands.reduce((s, c) => s.add(c), new B.Color3(0, 0, 0)).scale(1 / bands.length);
      hazeMat.emissiveColor = B.Color3.Lerp(avg, new B.Color3(1, 1, 1), 0.25);
      // The deck's glow scaled by how bright the giant is, so it looks as bright as the giant does:
      // dimmer over a pale one (Regina-6 read a little bright at 0.17), brighter over a dark one.
      const lum = 0.2126 * avg.r + 0.7152 * avg.g + 0.0722 * avg.b;
      const k = Math.max(0.11, Math.min(0.26, (0.17 * 0.6) / Math.max(lum, 0.2)));
      deckMat.emissiveColor = new B.Color3(k, k, k);
      baseGlow = k;
      // Cloud in the giant's colours: a pale band and a darker one, each a little brightened.
      const light = vivid(B.Color3.Lerp(bands[1]!, new B.Color3(1, 1, 1), 0.2)), dark = vivid(B.Color3.Lerp(bands[5]!, avg, 0.2));
      for (const ps of [puffs, wisps]) {
        ps.color1 = new B.Color4(light.r * 0.8, light.g * 0.8, light.b * 0.8, 0.32);
        ps.color2 = new B.Color4(dark.r * 0.8, dark.g * 0.8, dark.b * 0.8, 0.26);
        ps.colorDead = new B.Color4(avg.r, avg.g, avg.b, 0);
      }
    }
  };
  const start = () => {
    takeColours();
    seenAt = performance.now();
    root.setEnabled(true);
    puffs.start();
    wisps.start();
    active = true;
  };
  // The giant's face, lit through the dive even on its night side: the clouds come up out of it.
  const stop = () => {
    space.setSelfLit(0);
    root.setEnabled(false);
    skyHidden(false);
    puffs.stop();
    wisps.stop();
    // Those still in flight cleared: left, they froze with the emitter and came back at once at the next skim's start,
    // hanging in open space before the clouds were up.
    puffs.reset();
    wisps.reset();
    camera.position.subtractInPlace(shake);
    shake = new B.Vector3();
    active = false;
  };

  return {
    frame(g, near) {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const task = g.ship.trip || g.ship.jump || !g.ship.busy ? undefined : tasksLeft(g.ship.busy).find((t) => t.label === SKIM_TASK);
      if (!task) { if (active) stop(); return; }
      if (!active) {
        start();
        // Picked up part-way (after a reload, say): already down in the clouds.
        if (1 - task.left / task.hours > 0.05) seenAt -= DIVE_S * 1000;
      }
      if (!deckTex) takeColours();
      // The layer's own look, set when it changes or the giant's colours have come in.
      const layer = task.layer ?? 3;
      if (layer !== lookLayer || lookFor !== shownFor) applyLook(layer);
      // The dive from when the skim began (a part-done task, picked up after a reload, is already down);
      // the climb in the last seconds before it ends, in real time (a fast-forward shortens them).
      const b = g.ship.busy!;
      const rate = b.ffUntil !== undefined ? b.rate : 1;
      const realLeft = (task.left * 3600) / Math.max(1, rate);
      const sinceSeen = (performance.now() - seenAt) / 1000;
      // How long the fast-forward lasts in real seconds (none: as long as the task), for the dive and climb's shares.
      const ffS = b.ffUntil !== undefined ? ((b.ffUntil - b.originH) / Math.max(1e-9, b.rate)) * 3600 : Infinity;
      const dive = smooth(0, Math.min(DIVE_S, DIVE_SHARE * ffS), sinceSeen);
      const climb = smooth(0, Math.min(CLIMB_S, CLIMB_SHARE * ffS), realLeft);
      const down = Math.min(dive, climb); // 0 in orbit, 1 in the clouds
      // The deck rises to meet the ship and fades in; the haze with it.
      const into = smooth(0.55, 0.85, down);
      // The giant swells as the ship dives, and stays until the cloud deck has wholly covered it
      // (put away sooner, it left a moment of empty space between the two).
      space.setNear(into > 0.98 ? 0 : near * (1 + 9 * down * down));
      // Under the bow: the giant swings from where it sits in orbit to dead ahead, its top edge well above the
      // window (the clouds fill it too, once they're up), and swells until it fills the window. It stops short of
      // the ship: the eye inside the sphere saw empty space until the deck came up, and one straight below was
      // hidden by the bridge's floor.
      const axis = space.planet.parent as B.TransformNode | null;
      if (axis && into <= 0.98) {
        const eye = camera.globalPosition, from = axis.position.subtract(eye), dist = from.length();
        const r0 = space.planet.getBoundingInfo().boundingBox.extendSize.x; // the sphere's own radius (the bounding sphere reaches its box's corners)
        const most = (dist * 0.94) / 1.04 / r0, was = space.planet.scaling.x;
        const scale = Math.min(most, was + (most - was) * smooth(0.05, 0.7, down));
        space.planet.scaling.setAll(scale);
        // Its limb 20 degrees above the window's middle: the centre that far below it (the angle the giant fills from the eye).
        const a = pitch - 0.35 + Math.asin(Math.min(0.999, (r0 * scale) / dist));
        const under = new B.Vector3(0, -Math.sin(a), Math.cos(a));
        const swing = smooth(0.02, 0.45, down);
        axis.position = eye.add(B.Vector3.Lerp(from.normalize(), under, swing).normalize().scale(dist));
        // Swung under the bow it turns its night side to us (the sun stays where it was): its face glows as
        // brightly as the cloud deck will, from early in the dive, so it reads as the giant, not as empty space,
        // and the clouds come up out of it.
        space.setSelfLit(deckMat.emissiveColor.r * 1.4 * smooth(0, 0.3, down));
      }
      deck.position.y = -6000 + (6000 + look.deckY) * into;
      ceiling.position.y = 450 + 4000 * (1 - into);
      ceilingMat.alpha = look.ceiling * into;
      skyHidden(look.ceiling > 0 && into > 0.7);
      // The haze ring only with the sky out (the Deep). It lies beyond the sky's sphere, which is what hid it in the
      // Shallows; with the sky moved out to just short of it (space.ts SKY_REACH), the depth buffer could not tell
      // the two apart, and the ring flickered through the sky a segment at a time (the user's, 12 December 2026).
      haze.setEnabled(look.ceiling > 0 && into > 0.7);
      haze.position.y = deck.position.y + 900;
      // Pulled up, level over the cloud tops: the horizon across the middle of the window ahead, whichever
      // bridge it is, the clouds below it and space above.
      // The deck is seen only as far as the sky's sphere reaches (SKY_REACH), so its edge lies below the true horizon,
      // the more the further down the deck is: the tilt is eased by that much, to put the edge the eye takes for the
      // horizon there. (In the Extreme Shallows, 1,500 down, the edge was 11 degrees low with the sky at 8,000: below
      // the panorama bridge's window, and nothing of the giant to see, only cloud. The user's, 12 December 2026.)
      root.rotation.x = (pitch - Math.asin(Math.min(1, -look.deckY / SKY_REACH))) * into;
      deckMat.alpha = into;
      hazeMat.alpha = look.haze * into;
      veilMat.alpha = look.veil * into;
      veil.setEnabled(veilMat.alpha > 0.005);
      // Racing aft: the texture slides under the ship.
      // (Aft is the offset falling: rising, the deck ran ahead of the ship, against the streamers, and the giant
      // looked to be going backwards. The user's, 12 December 2026.)
      if (deckTex) deckTex.uOffset = (deckTex.uOffset - dt * 0.35 * into + 1) % 1;
      if (ceilingTex && deckTex) ceilingTex.uOffset = (deckTex.uOffset * 1.5) % 1;
      puffs.emitRate = look.puffs * into;
      wisps.emitRate = look.wisps * into;
      // Buffeting in the thick of it.
      camera.position.subtractInPlace(shake);
      const k = look.buffet * into;
      shake = new B.Vector3((Math.random() - 0.5) * k, (Math.random() - 0.5) * k * 1.4, 0);
      camera.position.addInPlace(shake);
    },
  };
}
