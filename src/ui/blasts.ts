import * as B from "@babylonjs/core";
import { glowMat, softDot } from "./make";

/**
 * A fight's fire, seen: explosions (a flash, a fireball and flying debris) and weapon beams, wherever in the scene
 * they are put. Outside the windows they mark hits on their ships and on ours (pirate.ts); the sparks a console
 * throws when the ship is hit are sparks.ts's, from the same soft round flare.
 *
 * A few of each are built once and used in turn, so a busy round costs no new meshes or particle systems.
 */
export interface Blasts {
  /** An explosion at `at` (scene metres), `r` metres across at its biggest; `big` is a ship breaking up. */
  blast(at: B.Vector3, r: number, big?: boolean): void;
  /** A beam from `from` to `to` for `ms`, in `colour`; `width` metres across at the far end (the near end is thinner). */
  beam(from: B.Vector3, to: B.Vector3, colour: B.Color3, width: number, ms?: number): void;
}

const SLOTS = 6, BEAMS = 6;

/** A soft round flare, white, for particles to tint (one per scene). */
const flares = new WeakMap<B.Scene, B.DynamicTexture>();
export function flareTexture(scene: B.Scene): B.DynamicTexture {
  let t = flares.get(scene);
  if (t) return t;
  t = softDot(scene, "fightFlare", 64, [[0, 1], [0.3, 0.7], [1, 0]]);
  flares.set(scene, t);
  return t;
}

/** `close`: seen from a few metres, where a ball of light would show its edge, so the flash is a soft glare instead; and over a floor (terminal/ground3d.ts). */
export function buildBlasts(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void, close = false): Blasts {
  const flare = flareTexture(scene);

  // Each explosion: a flash (a ball of light swelling and fading), the fireball, and debris flung out burning.
  const slots = Array.from({ length: SLOTS }, (_, i) => {
    const at = new B.TransformNode(`blastAt${i}`, scene);
    const flashMat = glowMat(scene, `blastFlash${i}`, new B.Color3(1, 0.85, 0.6));
    const flash = close ? B.MeshBuilder.CreatePlane(`blastFlash${i}`, { size: 1.6 }, scene) : B.MeshBuilder.CreateSphere(`blastFlash${i}`, { diameter: 1, segments: 8 }, scene);
    if (close) { flash.billboardMode = B.Mesh.BILLBOARDMODE_ALL; flashMat.opacityTexture = flare; flashMat.alphaMode = B.Constants.ALPHA_ADD; flashMat.disableDepthWrite = true; flashMat.depthFunction = B.Constants.ALWAYS; }
    flash.material = flashMat;
    flash.isPickable = false;
    flash.setEnabled(false);
    flash.parent = at;
    addOutside(flash);

    const fire = new B.ParticleSystem(`blastFire${i}`, 120, scene);
    fire.particleTexture = flare;
    fire.blendMode = B.ParticleSystem.BLENDMODE_ADD;
    fire.emitter = at as unknown as B.AbstractMesh;
    // Close to, there is a floor under it: the fire goes up and out, so none of it is cut off where it would go through.
    const round = close ? fire.createHemisphericEmitter(1, 1) : fire.createSphereEmitter(1, 1);
    fire.color1 = new B.Color4(1, 0.85, 0.45, 1);
    fire.color2 = new B.Color4(1, 0.45, 0.12, 1);
    fire.colorDead = new B.Color4(0.25, 0.05, 0.02, 0);
    // Close to, a puff is as big as its explosion says (blast(), below): a muzzle's flash is a few centimetres of fire.
    if (!close) { fire.addSizeGradient(0, 0.5); fire.addSizeGradient(1, 1.4); }
    fire.emitRate = 0;
    fire.manualEmitCount = 0;
    fire.minAngularSpeed = -2; fire.maxAngularSpeed = 2;
    fire.start();

    const debris = new B.ParticleSystem(`blastDebris${i}`, 80, scene);
    debris.particleTexture = flare;
    debris.blendMode = B.ParticleSystem.BLENDMODE_ADD;
    debris.emitter = at as unknown as B.AbstractMesh;
    const scatter = close ? debris.createHemisphericEmitter(1, 1) : debris.createSphereEmitter(1, 1);
    if (close) debris.gravity = new B.Vector3(0, -7, 0);
    debris.color1 = new B.Color4(1, 0.95, 0.75, 1);
    debris.color2 = new B.Color4(1, 0.6, 0.25, 1);
    debris.colorDead = new B.Color4(0.4, 0.1, 0.02, 0);
    debris.emitRate = 0;
    debris.manualEmitCount = 0;
    debris.start();
    return { at, flash, flashMat, fire, debris, round, scatter, start: 0, r: 0, big: false };
  });
  let next = 0;

  // The beams: a long thin cone each, from a stretched unit cylinder (its height along +y), faded out over its time.
  const beams = Array.from({ length: BEAMS }, (_, i) => {
    const mat = glowMat(scene, `beam${i}`, new B.Color3(1, 1, 1));
    const m = B.MeshBuilder.CreateCylinder(`beam${i}`, { height: 1, diameterTop: 1, diameterBottom: 0.15, tessellation: 6 }, scene);
    m.material = mat;
    m.isPickable = false;
    m.setEnabled(false);
    addOutside(m);
    return { m, mat, colour: new B.Color3(1, 1, 1), start: 0, ms: 0 };
  });
  let nextBeam = 0;

  scene.onBeforeRenderObservable.add(() => {
    const now = performance.now();
    for (const s of slots) {
      if (!s.flash.isEnabled()) continue;
      const t = (now - s.start) / 1000, life = s.big ? 1.1 : 0.55;
      if (t > life) { s.flash.setEnabled(false); continue; }
      // Swelling fast, then fading as it goes on swelling a little.
      const grow = Math.min(1, t / 0.12), fade = 1 - Math.max(0, (t - 0.08) / (life - 0.08));
      s.flash.scaling.setAll(s.r * (0.35 + 0.65 * grow) * (1 + 0.3 * t / life) * (close && s.r > 1 ? 0.7 : 1));
      s.flashMat.alpha = Math.max(0, fade) * (close && s.r > 1 ? 0.6 : 1);
      const k = 0.6 + 0.4 * fade;
      s.flashMat.emissiveColor.set(k * 1.6, k * 1.25, k * 0.8);
    }
    for (const b of beams) {
      if (!b.m.isEnabled()) continue;
      const u = (now - b.start) / b.ms;
      if (u >= 1) { b.m.setEnabled(false); continue; }
      // Full at once, flickering, then gone.
      const k = (1 - u * u) * (0.75 + 0.25 * Math.sin(now / 9));
      b.mat.emissiveColor.copyFrom(b.colour.scale((close ? 1 : 1.8) * k));
      b.mat.alpha = Math.min(1, 1.6 * (1 - u));
    }
  });

  return {
    blast(at, r, big = false) {
      const s = slots[next]!;
      next = (next + 1) % SLOTS;
      s.at.position.copyFrom(at);
      s.start = performance.now();
      s.r = r;
      s.big = big;
      s.flash.setEnabled(true);
      s.flash.scaling.setAll(r * 0.35);
      // From a place no bigger than itself: a muzzle's flash, or a hit on somebody (terminal/ground3d.ts), is well under a metre.
      s.round.radius = s.scatter.radius = Math.min(1, r * 0.5);
      // The fireball: puffs flung outwards a little, lasting under a second (longer, and more, for a ship breaking up).
      s.fire.minEmitPower = r * 0.4; s.fire.maxEmitPower = r * (big ? 1.6 : 1.1);
      s.fire.minSize = r * 0.25; s.fire.maxSize = r * (big ? 0.8 : 0.6);
      s.fire.minLifeTime = big ? 0.8 : 0.35; s.fire.maxLifeTime = big ? 2.2 : 0.9;
      // Puffs as big as a room, seen from inside it, would come to nothing but white: each is thinner.
      if (close) { const thin = r > 1 ? 0.3 : 1; s.fire.color1.a = s.fire.color2.a = thin; }
      s.fire.manualEmitCount = big ? 110 : 40;
      // The debris: small bright bits flung further and faster, burning out.
      s.debris.minEmitPower = r * 1.5; s.debris.maxEmitPower = r * (big ? 5 : 3);
      s.debris.minSize = r * 0.03; s.debris.maxSize = r * 0.08;
      s.debris.minLifeTime = big ? 1 : 0.4; s.debris.maxLifeTime = big ? 3 : 1.2;
      s.debris.manualEmitCount = big ? 80 : 18;
    },
    beam(from, to, colour, width, ms = 420) {
      const b = beams[nextBeam]!;
      nextBeam = (nextBeam + 1) % BEAMS;
      const d = to.subtract(from), len = d.length();
      // Between ships nothing is so near; between people (`close`), somebody at the next square is.
      if (len < (close ? 0.1 : 1)) return;
      b.m.position.copyFrom(from.add(d.scale(0.5)));
      // The cylinder's +y along the beam, its wide end (the top) at the far end.
      const dir = d.scale(1 / len);
      b.m.rotationQuaternion = B.Quaternion.FromUnitVectorsToRef(B.Axis.Y, dir, b.m.rotationQuaternion ?? new B.Quaternion());
      b.m.scaling.set(width, len, width);
      b.colour.copyFrom(colour);
      b.start = performance.now();
      b.ms = ms;
      b.m.setEnabled(true);
    },
  };
}
