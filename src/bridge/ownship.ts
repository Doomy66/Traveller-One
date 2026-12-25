import * as B from "@babylonjs/core";
import { fillLight, glowMat, pbrMat, softDot } from "../ui/make";
import { legsFor, standsAt } from "./legs";
import { GROUND_Y, PAD } from "./landed";
import { ShipModels, hullOf, lengthFor, modelFor } from "../ui/shipmodels";
import { SHIP, readShipChoice } from "../shared/ship";

/**
 * Our own ship from outside, for the observation port (port.ts): the hull she wears everywhere else (shipmodels.ts
 * hullOf), at her true size, her nose along +Z as the bridge has it, over her own pad (landed.ts PAD), which is where the
 * bridge's view puts her. With the glow of her drive under way, and near the ground
 * her legs down and a soft shadow under her (the port's own shadows are off here: port.ts).
 */
export interface OwnShip {
  /** The middle of her hull, where she stands (m). */
  readonly middle: B.Vector3;
  /** From her middle to her furthest corner, m. */
  readonly reach: number;
  /** Each frame: how far she is drawn from where she stands, whether her drive is lit, and how far over the ground her middle is (m). */
  set(shift: B.Vector3, drive: boolean, over: number): void;
}

/** Her legs are down this near the ground, and her shadow begins to show under her, m. */
const LEGS_M = 150, SHADE_M = 40;

export function buildOwnShip(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void): OwnShip {
  const root = new B.TransformNode("ownShip", scene), len = lengthFor(SHIP.tons);
  const home = new B.Vector3(PAD[0], GROUND_Y, PAD[1]), middle = home.add(new B.Vector3(0, len * 0.15, 0));
  const fill = fillLight(scene, "ownFill");
  let reach = len * 0.6, legs: B.Mesh | null = null;

  // The drive: a soft glow over her stern, turned to the eye.
  const glow = B.MeshBuilder.CreatePlane("ownDrive", { size: 1 }, scene), glowPaint = glowMat(scene, "ownDrive", [0.45, 0.68, 1]);
  glowPaint.opacityTexture = softDot(scene, "ownDriveDot", 128, [[0, 1], [0.25, 0.55], [1, 0]]);
  glowPaint.alphaMode = B.Engine.ALPHA_ADD;
  glowPaint.disableDepthWrite = true;
  glow.material = glowPaint;
  glow.billboardMode = B.Mesh.BILLBOARDMODE_ALL;
  glow.isPickable = false;
  glow.parent = root;
  glow.setEnabled(false);
  addOutside(glow);

  // The shadow: a soft dark patch on the ground under her.
  const shade = B.MeshBuilder.CreateGround("ownShade", { width: 1, height: 1 }, scene), shadePaint = glowMat(scene, "ownShade", [0, 0, 0]);
  shadePaint.opacityTexture = softDot(scene, "ownShadeDot", 128, [[0, 1], [0.45, 0.8], [1, 0]]);
  shadePaint.disableDepthWrite = true;
  shade.material = shadePaint;
  shade.isPickable = false;
  shade.parent = root;
  shade.setEnabled(false);
  addOutside(shade);

  const { model, plan } = hullOf(SHIP.type, readShipChoice().design), wears = model ?? modelFor("Unknown", 0);
  void ShipModels.of(scene).make(wears, len, "ownHull", plan).then((b) => {
    if (scene.isDisposed) { b.dispose(); return; }
    legs = legsFor(scene, b, plan ?? wears, "ownLegs", pbrMat(scene, "ownLegs", [0.35, 0.36, 0.38], 0.8, 0.4, 0.25));
    b.root.parent = legs.parent = root;
    for (const m of [...b.meshes, legs]) { addOutside(m); fill.includedOnlyMeshes.push(m); }
    fill.setEnabled(true);
    home.y = GROUND_Y + standsAt(b);
    middle.y = home.y + b.size.y / 2;
    reach = b.size.length() / 2;
    glow.position.set(0, b.size.y * 0.45, -b.size.z / 2 - 1);
    glow.scaling.setAll(Math.max(b.size.x * 0.7, b.size.y * 1.3));
    shade.scaling.set(b.size.x * 1.5, 1, b.size.z * 1.25);
  }).catch((err) => console.warn("[port] our hull", err));

  let lit = 0, last = performance.now();
  return {
    middle,
    get reach() { return reach; },
    set(shift, drive, over) {
      root.position.copyFrom(home).addInPlace(shift);
      legs?.setEnabled(over < LEGS_M);
      // How far under her keel the ground is.
      const under = over - (middle.y - home.y), dark = legs ? 1 - Math.max(0, under) / SHADE_M : 0;
      shade.setEnabled(dark > 0.01);
      shade.position.y = 0.75 - under; // over the pad, which stands 0.6 m proud
      shadePaint.alpha = 0.7 * dark;
      // Up and down over about a second.
      const nowMs = performance.now();
      lit += ((drive ? 1 : 0) - lit) * (1 - Math.exp(-(nowMs - last) / 400));
      last = nowMs;
      glow.setEnabled(lit > 0.01);
      glowPaint.alpha = 0.9 * lit;
    },
  };
}
