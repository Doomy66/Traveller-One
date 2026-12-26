import * as B from "@babylonjs/core";
import { flareTexture } from "../ui/blasts";
import type { Console } from "./consoles";
import type { StationId } from "../shared/stations";

/**
 * Sparks from a console when the ship is hit: a shower of them off the screen's top edge, falling under the ship's
 * gravity, then a wisp of smoke rising from it. Which console is the station nearest the damage (sparksFor); a bigger
 * hit throws more.
 */
export interface Sparks {
  /** Sparks from this station's console (any, if it has none on this bridge), `strength` 1 for a plain hit, more for a critical one. */
  burst(station: StationId | null, strength: number): void;
}

export function buildSparks(scene: B.Scene, consoles: readonly Console[]): Sparks {
  const flare = flareTexture(scene);
  const at = new B.TransformNode("sparksAt", scene);

  const sparks = new B.ParticleSystem("consoleSparks", 600, scene);
  sparks.particleTexture = flare;
  sparks.blendMode = B.ParticleSystem.BLENDMODE_ADD;
  sparks.emitter = at as unknown as B.AbstractMesh;
  // Out of the screen's top edge, mostly up and towards whoever sits there.
  sparks.minEmitBox = new B.Vector3(-0.2, 0, -0.02);
  sparks.maxEmitBox = new B.Vector3(0.2, 0.02, 0.02);
  sparks.direction1 = new B.Vector3(-1.2, 1.5, -1.6);
  sparks.direction2 = new B.Vector3(1.2, 3, 0.2);
  sparks.isLocal = false;
  sparks.gravity = new B.Vector3(0, -9.8, 0);
  sparks.minEmitPower = 1; sparks.maxEmitPower = 2.2;
  sparks.minLifeTime = 0.4; sparks.maxLifeTime = 1.1;
  sparks.minSize = 0.02; sparks.maxSize = 0.05;
  sparks.color1 = new B.Color4(1, 0.95, 0.7, 1);
  sparks.color2 = new B.Color4(1, 0.7, 0.3, 1);
  sparks.colorDead = new B.Color4(0.6, 0.15, 0, 0);
  sparks.emitRate = 0;
  sparks.start();
  // In the streamers' rendering group (skim.ts), depth kept: else the skim's streamers, drawn after all of group 0,
  // were painted over the sparks and smoke.
  scene.setRenderingAutoClearDepthStencil(1, false);
  sparks.renderingGroupId = 1;

  // A white flash at the screen as it shorts out.
  const pop = new B.ParticleSystem("consolePop", 6, scene);
  pop.particleTexture = flare;
  pop.blendMode = B.ParticleSystem.BLENDMODE_ADD;
  pop.emitter = at as unknown as B.AbstractMesh;
  pop.minEmitBox = pop.maxEmitBox = B.Vector3.Zero();
  pop.direction1 = pop.direction2 = B.Vector3.Zero();
  pop.minEmitPower = pop.maxEmitPower = 0;
  pop.minLifeTime = 0.08; pop.maxLifeTime = 0.16;
  pop.minSize = 0.25; pop.maxSize = 0.4;
  pop.color1 = pop.color2 = new B.Color4(1, 0.9, 0.75, 1);
  pop.colorDead = new B.Color4(1, 0.5, 0.2, 0);
  pop.emitRate = 0;
  pop.start();
  pop.renderingGroupId = 1;

  const smoke = new B.ParticleSystem("consoleSmoke", 60, scene);
  smoke.particleTexture = flare;
  smoke.blendMode = B.ParticleSystem.BLENDMODE_STANDARD;
  smoke.emitter = at as unknown as B.AbstractMesh;
  smoke.minEmitBox = new B.Vector3(-0.15, 0, -0.05);
  smoke.maxEmitBox = new B.Vector3(0.15, 0.05, 0.05);
  smoke.direction1 = new B.Vector3(-0.1, 1, -0.1);
  smoke.direction2 = new B.Vector3(0.1, 1, 0.1);
  smoke.minEmitPower = 0.1; smoke.maxEmitPower = 0.3;
  smoke.minLifeTime = 1.5; smoke.maxLifeTime = 3;
  smoke.minSize = 0.08; smoke.maxSize = 0.2;
  smoke.addSizeGradient(0, 0.5);
  smoke.addSizeGradient(1, 2.5);
  smoke.color1 = new B.Color4(0.25, 0.24, 0.23, 0.45);
  smoke.color2 = new B.Color4(0.18, 0.17, 0.17, 0.35);
  smoke.colorDead = new B.Color4(0.1, 0.1, 0.1, 0);
  smoke.emitRate = 0;
  smoke.start();
  smoke.renderingGroupId = 1;

  // After the first shower, it keeps spitting for a moment (sputtering, by tenths of a second), then smokes.
  let smokeUntil = 0, spitUntil = 0;
  scene.onBeforeRenderObservable.add(() => {
    const now = performance.now();
    smoke.emitRate = now < smokeUntil ? 12 : 0;
    // The shower out: back to the rate, which Babylon ignores while a count is set.
    if (sparks.manualEmitCount === 0) sparks.manualEmitCount = -1;
    sparks.emitRate = now < spitUntil && Math.floor(now / 100) % 3 !== 1 ? 220 : 0;
  });

  return {
    burst(station, strength) {
      const c = consoles.find((k) => k.id === station) ?? consoles[Math.floor(Math.random() * consoles.length)];
      if (!c) return;
      // The screen's middle, raised to its top edge and turned with the console.
      at.position.copyFrom(c.focus.add(new B.Vector3(0, 0.12, 0)));
      at.rotation.y = c.root.rotation.y;
      at.computeWorldMatrix(true);
      const n = Math.min(3, Math.max(1, strength));
      sparks.manualEmitCount = Math.round(70 * n);
      pop.manualEmitCount = 1;
      spitUntil = performance.now() + 450 * n;
      smokeUntil = performance.now() + 900 * n;
    },
  };
}

/** The console nearest the damage: where a critical hit lands, or any for a hit on the hull. */
export function sparksFor(loc: string | null): StationId | null {
  switch (loc) {
    case "sensors": case "weapon": return "sensors";
    case "power": case "fuel": case "mdrive": case "jdrive": return "engineering";
    case "bridge": return "piloting";
    case "crew": return "comms";
    default: return null;
  }
}
