import * as B from "@babylonjs/core";
import type { Space } from "./space";
import { tasksLeft, type GameState } from "../shared/game";

/**
 * Skimming a gas giant, outside the windows, while the ship's "Skimming fuel"
 * task runs (it follows the task, so a fast-forward speeds it up):
 *
 * - the dive: the giant swells as the ship falls towards it;
 * - the skim: belly down a few hundred metres over the cloud tops, the deck in
 *   the giant's own colours racing past below, haze at the horizon, cloud
 *   streamers whipping by the canopy and a little buffeting;
 * - the climb: the clouds fall away and the giant shrinks back to orbit.
 */
export interface Skim {
  /** Each frame: `near` is how big the body would look otherwise. */
  frame(g: GameState, near: number): void;
}

const SKIM_TASK = "Skimming fuel";
/** Parts of the task spent diving and climbing out. */
const DIVE = 0.16, CLIMB = 0.14;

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
  const c = surface.getContext() as unknown as CanvasRenderingContext2D;
  const { width, height } = surface.getSize();
  const out: B.Color3[] = [];
  for (let i = 1; i <= 8; i++) {
    const d = c.getImageData(Math.floor(width * 0.37), Math.floor((height * i) / 9), 1, 1).data;
    out.push(new B.Color3(d[0]! / 255, d[1]! / 255, d[2]! / 255));
  }
  return out;
}

export function buildSkim(scene: B.Scene, space: Space, camera: B.Camera): Skim {
  const root = new B.TransformNode("skim", scene);
  root.setEnabled(false);

  // The cloud deck: a great plane below the ship, the giant's surface tiled over it and racing aft.
  const deck = B.MeshBuilder.CreateGround("skimDeck", { width: 80000, height: 80000 }, scene);
  deck.parent = root;
  deck.isPickable = false;
  const deckMat = new B.StandardMaterial("skimDeckMat", scene);
  deckMat.disableLighting = true;
  deckMat.emissiveColor = new B.Color3(0.27, 0.26, 0.25); // the bridge's exposure and bloom brighten it a lot
  // Solid: its far edge is softened by the haze instead (an opacity texture hid it altogether).
  deckMat.backFaceCulling = false;
  deck.material = deckMat;

  // Haze at the horizon: a ring round the ship, thick at the cloud tops, clear above.
  const haze = B.MeshBuilder.CreateCylinder("skimHaze", { diameter: 30000, height: 2400, cap: B.Mesh.NO_CAP, tessellation: 48, sideOrientation: B.Mesh.DOUBLESIDE }, scene);
  haze.parent = root;
  haze.isPickable = false;
  const hazeMat = new B.StandardMaterial("skimHazeMat", scene);
  hazeMat.disableLighting = true;
  hazeMat.disableDepthWrite = true;
  hazeMat.backFaceCulling = false;
  haze.material = hazeMat;

  // Cloud streamers: puffs coming from far ahead and racing past, some right by the canopy.
  const puffs = new B.ParticleSystem("skimPuffs", 700, scene);
  puffs.particleTexture = puffTexture(scene);
  puffs.blendMode = B.ParticleSystem.BLENDMODE_STANDARD;
  const emitter = new B.TransformNode("skimEmitter", scene);
  emitter.parent = root;
  puffs.emitter = emitter as unknown as B.AbstractMesh;
  puffs.isLocal = false;
  puffs.minEmitBox = new B.Vector3(-2600, -260, 3500);
  puffs.maxEmitBox = new B.Vector3(2600, 160, 5200);
  puffs.direction1 = new B.Vector3(-0.04, 0, -1);
  puffs.direction2 = new B.Vector3(0.04, 0.01, -1);
  puffs.minEmitPower = 2600;
  puffs.maxEmitPower = 3600;
  puffs.minLifeTime = 2.4;
  puffs.maxLifeTime = 3.2;
  puffs.minSize = 90;
  puffs.maxSize = 420;
  puffs.emitRate = 0;
  puffs.updateSpeed = 1 / 60;
  // A few close ones: thin wisps flicking past the canopy itself.
  const wisps = new B.ParticleSystem("skimWisps", 120, scene);
  wisps.particleTexture = puffs.particleTexture;
  wisps.blendMode = B.ParticleSystem.BLENDMODE_STANDARD;
  wisps.emitter = emitter as unknown as B.AbstractMesh;
  wisps.minEmitBox = new B.Vector3(-90, -20, 700);
  wisps.maxEmitBox = new B.Vector3(90, 40, 900);
  wisps.direction1 = new B.Vector3(-0.02, 0, -1);
  wisps.direction2 = new B.Vector3(0.02, 0, -1);
  wisps.minEmitPower = 900;
  wisps.maxEmitPower = 1300;
  wisps.minLifeTime = 0.9;
  wisps.maxLifeTime = 1.2;
  wisps.minSize = 6;
  wisps.maxSize = 28;
  wisps.emitRate = 0;

  // Lit by nothing but themselves: keep them out of the glow layer, which would bloom the whole deck.
  for (const l of scene.effectLayers) if (l instanceof B.GlowLayer) { l.addExcludedMesh(deck); l.addExcludedMesh(haze); }

  let active = false;
  let shownFor: B.BaseTexture | null = null;
  let deckTex: B.Texture | null = null;
  let shake = new B.Vector3();
  let last = performance.now();

  /** Take the giant's own surface and colours, once its texture is there (it may load after the skim begins). */
  const takeColours = () => {
    const surface = (space.planet.material as B.PBRMaterial | null)?.albedoTexture as B.DynamicTexture | null;
    if (surface && surface !== shownFor && surface.isReady()) {
      shownFor = surface;
      deckTex?.dispose();
      // A copy of the giant's surface, drawn and uploaded (a clone of a DynamicTexture is never uploaded, and never ready).
      const { width, height } = surface.getSize();
      const copy = new B.DynamicTexture("skimDeckTex", { width, height }, scene, true);
      (copy.getContext() as unknown as CanvasRenderingContext2D).drawImage(surface.getContext().canvas as CanvasImageSource, 0, 0);
      copy.update();
      deckTex = copy;
      deckTex.wrapU = deckTex.wrapV = B.Texture.WRAP_ADDRESSMODE;
      // Bands run across the ship's path: stretch them along it.
      deckTex.uScale = 3;
      deckTex.vScale = 14;
      // Its colours only: the surface texture carries transparency, which would cut holes in the deck.
      deckTex.hasAlpha = false;
      deckTex.getAlphaFromRGB = false;
      deckMat.emissiveTexture = deckTex;
      const bands = bandColours(surface);
      const avg = bands.reduce((s, c) => s.add(c), new B.Color3(0, 0, 0)).scale(1 / bands.length);
      hazeMat.emissiveColor = B.Color3.Lerp(avg, new B.Color3(1, 1, 1), 0.25);
      const light = B.Color3.Lerp(bands[1]!, new B.Color3(1, 1, 1), 0.35), dark = B.Color3.Lerp(bands[5]!, avg, 0.3);
      for (const ps of [puffs, wisps]) {
        ps.color1 = new B.Color4(light.r, light.g, light.b, 0.55);
        ps.color2 = new B.Color4(dark.r, dark.g, dark.b, 0.4);
        ps.colorDead = new B.Color4(avg.r, avg.g, avg.b, 0);
      }
    }
  };
  const start = () => {
    takeColours();
    root.setEnabled(true);
    puffs.start();
    wisps.start();
    active = true;
  };
  const stop = () => {
    root.setEnabled(false);
    puffs.stop();
    wisps.stop();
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
      if (!active) start();
      if (!deckTex) takeColours();
      const p = Math.max(0, Math.min(1, 1 - task.left / task.hours));
      const dive = smooth(0, DIVE, p), climb = 1 - smooth(1 - CLIMB, 1, p);
      const down = Math.min(dive, climb); // 0 in orbit, 1 in the clouds
      // The giant swells as the ship dives, until the clouds are all there is.
      space.setNear(down > 0.7 ? 0 : near * (1 + 9 * down * down));
      // The deck rises to meet the ship and fades in; the haze with it.
      const into = smooth(0.55, 0.85, down);
      deck.position.y = -6000 + 5850 * into;
      haze.position.y = deck.position.y + 900;
      // Nose down into it: the clouds rise up the windows ahead (a level deck would sit under the sills).
      root.rotation.x = -0.24 * into;
      deckMat.alpha = into;
      hazeMat.alpha = 0.5 * into;
      // Racing aft: the texture slides under the ship.
      if (deckTex) deckTex.vOffset = (deckTex.vOffset + dt * 0.55 * into) % 1;
      puffs.emitRate = 160 * into;
      wisps.emitRate = 26 * into;
      // Buffeting in the thick of it.
      camera.position.subtractInPlace(shake);
      const k = 0.012 * into;
      shake = new B.Vector3((Math.random() - 0.5) * k, (Math.random() - 0.5) * k * 1.4, 0);
      camera.position.addInPlace(shake);
    },
  };
}
