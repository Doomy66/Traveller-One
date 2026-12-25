/**
 * Bending a figure's limbs (figure.ts) by its own bones: a bone turned from one direction to another, an arm or a leg
 * solved to put its end somewhere, a hand laid with its fingers curled. The crew in their chairs (bridge/crewpose.ts) and
 * the people of a fight on foot (terminal/ground3d.ts) are posed with these.
 */
import * as B from "@babylonjs/core";

export type Bones = Map<string, B.TransformNode>;
/** Bone name to its turn. */
export type Pose = Map<string, B.Quaternion>;

const FINGERS = ["thumb", "index", "middle", "ring", "pinky"] as const;
const JOINTS = ["01", "02", "03"] as const;
export type Side = "l" | "r";
/** An arm's bones, shoulder to fingertips. */
export const armBones = (side: Side): string[] => [`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, ...FINGERS.flatMap((f) => JOINTS.map((j) => `${f}_${j}_${side}`))];
/** A leg's bones, hip to ankle. */
export const legBones = (side: Side): string[] => [`thigh_${side}`, `calf_${side}`, `foot_${side}`];

/** The turns these bones have now. */
export function snap(bones: Bones, names: string[]): Pose {
  const out: Pose = new Map();
  for (const n of names) { const q = bones.get(n)?.rotationQuaternion; if (q) out.set(n, q.clone()); }
  return out;
}
/** Put the bones back to a pose. */
export function put(bones: Bones, pose: Pose): void {
  for (const [n, q] of pose) { const b = bones.get(n); if (b) b.rotationQuaternion = q.clone(); }
}

/** Turn a bone about its own joint by the least turn that takes the direction `from` to `to` (both in the world). */
export function swing(bone: B.TransformNode, from: B.Vector3, to: B.Vector3): void {
  const f = from.normalizeToNew(), t = to.normalizeToNew();
  const axis = B.Vector3.Cross(f, t);
  const sin = axis.length();
  if (sin < 1e-6) return;
  const angle = Math.atan2(sin, B.Vector3.Dot(f, t));
  axis.scaleInPlace(1 / sin);
  // Whichever sense takes `from` to `to`.
  let turn = B.Matrix.RotationAxis(axis, angle);
  if (B.Vector3.Dot(B.Vector3.TransformNormal(f, turn), t) < 0.999) turn = B.Matrix.RotationAxis(axis, -angle);
  // The bone's place in the world, turned, and back into its parent's frame. (Not rotate() in
  // world space: the figure's root is mirrored, which turns that the wrong way.)
  const parent = (bone.parent as B.TransformNode).getWorldMatrix();
  const local = bone.computeWorldMatrix(true).multiply(turn).multiply(parent.clone().invert());
  const q = new B.Quaternion();
  local.decompose(undefined, q, undefined);
  bone.rotationQuaternion = q;
}

/** Bend a limb (shoulder, elbow, wrist; or hip, knee, ankle) so its end is at `target`, or as near as it reaches, the middle joint towards `pole`. */
export function reach(upper: B.TransformNode, lower: B.TransformNode, hand: B.TransformNode, target: B.Vector3, pole: B.Vector3): void {
  const fresh = () => { for (const n of [upper, lower, hand]) n.computeWorldMatrix(true); };
  fresh();
  const s = upper.getAbsolutePosition().clone(), e = lower.getAbsolutePosition().clone(), h = hand.getAbsolutePosition().clone();
  const a = B.Vector3.Distance(s, e), b = B.Vector3.Distance(e, h);
  const to = target.subtract(s);
  const d = Math.min(to.length(), (a + b) * 0.99);
  const dir = to.normalizeToNew();
  // The elbow: on the circle where the two arm lengths meet, on the pole's side.
  const along = (a * a + d * d - b * b) / (2 * d);
  const out = Math.sqrt(Math.max(0, a * a - along * along));
  const side = pole.subtract(dir.scale(B.Vector3.Dot(pole, dir))).normalize();
  const elbow = s.add(dir.scale(along)).add(side.scale(out));
  const wrist = s.add(dir.scale(d));
  swing(upper, e.subtract(s), elbow.subtract(s));
  fresh();
  swing(lower, hand.getAbsolutePosition().subtract(lower.getAbsolutePosition()), wrist.subtract(lower.getAbsolutePosition()));
  fresh();
}

/** Every bone's place in the world brought up to date. */
export function fresh(root: B.TransformNode): void {
  for (const n of [root, ...root.getDescendants(false)]) (n as B.TransformNode).computeWorldMatrix?.(true);
}

/**
 * Lay a hand: the wrist at `wrist` (the elbow towards `pole`), the knuckles along `along`, the palm facing `palmTo`,
 * each finger curled its share (`curl`, plus `more`) of the way from open to the grip it has on the wheel.
 */
export function layHand(
  bones: Bones, side: Side, wrist: B.Vector3, pole: B.Vector3, alongTo: B.Vector3, palmTo: B.Vector3,
  curl: Record<string, number>, open: Pose, grip: Pose, more = 0,
): void {
  const upper = bones.get(`upperarm_${side}`), lower = bones.get(`lowerarm_${side}`), hand = bones.get(`hand_${side}`);
  if (!upper || !lower || !hand) return;
  reach(upper, lower, hand, wrist, pole);
  // Where a bone of this hand is, with the hand as it now lies.
  const at3 = (name: string): B.Vector3 | null => {
    const b = bones.get(`${name}_${side}`);
    if (!b) return null;
    const chain: B.Node[] = [];
    for (let n: B.Node | null = b; n; n = n.parent) {
      chain.unshift(n);
      if (n === hand) break;
    }
    for (const n of chain) (n as B.TransformNode).computeWorldMatrix(true);
    return b.getAbsolutePosition().clone();
  };
  // Which way the palm faces: the face the gripping fingers curl towards.
  const palm = (): B.Vector3 | null => {
    const w = hand.getAbsolutePosition(), first = at3("index_01"), last = at3("pinky_01"), k = at3("middle_01"), tip = at3("middle_03");
    if (!first || !last || !k || !tip) return null;
    const n = B.Vector3.Cross(first.subtract(w), last.subtract(w)).normalize();
    return B.Vector3.Dot(n, tip.subtract(k)) < 0 ? n.scale(-1) : n;
  };
  // The fingers as they grip, so the palm's face can be told; loosened at the end.
  for (const f of FINGERS) for (const j of JOINTS) {
    const n = `${f}_${j}_${side}`, b = bones.get(n), q = grip.get(n);
    if (b && q) b.rotationQuaternion = q.clone();
  }
  const along = alongTo.normalizeToNew();
  const across = (v: B.Vector3) => v.subtract(along.scale(B.Vector3.Dot(v, along)));
  const knuckle = at3("middle_01");
  if (knuckle) swing(hand, knuckle.subtract(hand.getAbsolutePosition()), along);
  // Then rolled about its own line so the palm faces as asked.
  const down = across(palmTo);
  let face = palm();
  if (face && B.Vector3.Dot(across(face).normalize(), down.normalizeToNew()) < -0.99) {
    // Facing straight the other way there is no least turn: a quarter turn first.
    swing(hand, across(face), B.Vector3.Cross(along, face));
    face = palm();
  }
  if (face) swing(hand, across(face), down);
  for (const f of FINGERS) for (const j of JOINTS) {
    const n = `${f}_${j}_${side}`, b = bones.get(n), o = open.get(n), g = grip.get(n);
    if (b && o && g) b.rotationQuaternion = B.Quaternion.Slerp(o, g, (curl[f] ?? 0.4) + more);
  }
}
