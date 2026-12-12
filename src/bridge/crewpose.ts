/**
 * The poses a seated crew member moves between (crewmotion.ts does the moving), each worked out once when the figure
 * is built, on its own bones: hands on the console, hands lifted clear of it, hands at rest in the lap, a hand raised
 * to make a point, and the ankles crossed. A pose is the turn of each bone it covers, in the bone's parent's frame,
 * so going from one to another is a blend of turns and nothing is solved while the bridge runs.
 *
 * All of it is done with the figure in the chair's own frame (the sitter facing +z, x to the sitter's left or right
 * as the mesh has it), before it is put in the chair: only where its hips are differs.
 */
import * as B from "@babylonjs/core";

export type Bones = Map<string, B.TransformNode>;
/** Bone name to its turn. */
export type Pose = Map<string, B.Quaternion>;

/** Where the hips should be in chair space: on the seat cushion, against the back. */
export const PELVIS_AT = new B.Vector3(0, 0.62, -0.06);

/**
 * Where the wrists rest, in chair space (x for the right hand, mirrored for the left):
 * on the near edge of the console's desk, the fingers on its panel. Every chair stands
 * the same distance from its console, so one place serves them all.
 */
const WRIST_AT = new B.Vector3(0.17, 0.87, 0.29);
/** Which way the desk's top runs away from the sitter, in chair space: the hands lie along it. */
const DESK_SLOPE = new B.Vector3(0, Math.sin(0.32), Math.cos(0.32));
/** Straight into the desk's top, in chair space: the way the palms face. */
const INTO_DESK = new B.Vector3(0, -Math.cos(0.32), Math.sin(0.32));
/** How far each finger stays curled, of the way from open (0) to gripping the wheel (1): a hand at rest on a panel, not laid flat. */
const CURL = { thumb: 0.3, index: 0.3, middle: 0.4, ring: 0.5, pinky: 0.58 };
/** A hand at rest in the lap: looser than on the panel, the fingers falling into their own curve. */
const CURL_LAP = { thumb: 0.35, index: 0.42, middle: 0.5, ring: 0.58, pinky: 0.66 };
/** A hand raised in talk: open, not flat. */
const CURL_TALK = { thumb: 0.15, index: 0.2, middle: 0.28, ring: 0.36, pinky: 0.44 };
/** Which way the elbows point, in chair space: down, out and a little back. */
const ELBOW_TO = new B.Vector3(0.45, -1, -0.35);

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
function fresh(root: B.TransformNode): void {
  for (const n of [root, ...root.getDescendants(false)]) (n as B.TransformNode).computeWorldMatrix?.(true);
}

/**
 * Lay a hand: the wrist at `wrist` (the elbow towards `pole`), the knuckles along `along`, the palm facing `palmTo`,
 * each finger curled its share (`curl`, plus `more`) of the way from open to the grip it has on the wheel.
 */
function layHand(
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

/** One arm's poses, the turns in the order of `names`. */
export interface ArmPoses {
  names: string[];
  nodes: B.TransformNode[];
  /** Hands on the console, working its screen. */
  work: B.Quaternion[];
  /** Lifted off the console and drawn back: what the hand passes near on its way to the lap, so it clears the desk's edge. */
  lift: B.Quaternion[];
  /** At rest in the lap. */
  lap: B.Quaternion[];
  /** Raised in front, to make a point in talk. */
  talk: B.Quaternion[];
}
/** A bone turned about the chair's own axes (yaw about up, pitch about across, roll about ahead), as its parent sees them. */
export interface Turned {
  node: B.TransformNode;
  base: B.Quaternion;
  yaw: B.Vector3;
  pitch: B.Vector3;
  roll: B.Vector3;
  /** 1, or -1 where the parent's frame is mirrored. */
  sense: number;
  /** Its share of a look. */
  share: number;
}
export interface Rig {
  arms: Record<Side, ArmPoses>;
  legs: { nodes: B.TransformNode[]; base: B.Quaternion[]; crossed: B.Quaternion[] };
  /** Chest, neck and head: a look is shared among them. */
  look: Turned[];
  /** The middle of the back, for breathing. */
  breath: Turned | null;
  /** Which arm is on the chair's +x side. */
  plusX: Side;
}

/** How one person sits: so that no two are alike. */
export interface Habits {
  /** Hands folded together in the lap, not one on each thigh. */
  folded: boolean;
  /** Which ankle goes over the other. */
  over: Side;
  /** -1 to 1: small differences in where the hands lie. */
  vary: number;
  /** The head is an animal's, fixed to the neck bone: the neck carries the head's share of a look. */
  headOnNeck: boolean;
}

/** A bone that can be turned about the chair's axes: those axes in its parent's frame, with the bone as it now is. */
function turned(node: B.TransformNode, share: number): Turned {
  const parent = node.parent as B.TransformNode;
  const pw = parent.computeWorldMatrix(true), inv = pw.clone().invert();
  const axis = (v: B.Vector3) => B.Vector3.TransformNormal(v, inv).normalize();
  const base = node.rotationQuaternion!.clone();
  const t: Turned = { node, base, yaw: axis(B.Axis.Y), pitch: axis(B.Axis.X), roll: axis(B.Axis.Z), sense: pw.determinant() < 0 ? -1 : 1, share };
  // Checked, not trusted: a small yaw should carry the bone as a turn about the world's upright does.
  const w0 = node.computeWorldMatrix(true).clone(), want = w0.multiply(B.Matrix.RotationY(0.3));
  const miss = (sense: number) => {
    node.rotationQuaternion = B.Quaternion.RotationAxis(t.yaw, sense * 0.3).multiply(base);
    const w = node.computeWorldMatrix(true);
    let e = 0;
    for (const p of [B.Axis.X, B.Axis.Z]) e += B.Vector3.Distance(B.Vector3.TransformNormal(p, w).normalize(), B.Vector3.TransformNormal(p, want).normalize());
    return e;
  };
  const a = miss(t.sense), b = miss(-t.sense);
  if (b < a) t.sense = -t.sense;
  if (import.meta.env.DEV && Math.min(a, b) > 0.05) console.warn(`[crew] ${node.name} does not turn about the chair's axes as expected (off by ${Math.min(a, b).toFixed(2)})`);
  node.rotationQuaternion = base.clone();
  node.computeWorldMatrix(true);
  return t;
}

/**
 * Work out a figure's poses. Called with the figure in its seated pose as the animation left it (hands on the wheel);
 * leaves it with its hands on the console. `open` is each bone's turn at rest (the hands open).
 */
export function buildRig(bones: Bones, root: B.TransformNode, open: Pose, habits: Habits): Rig {
  fresh(root);
  // Not yet in the chair: the figure's frame is the chair's, but for where its hips are.
  const hips = bones.get("pelvis")!.getAbsolutePosition().clone();
  const inChair = (v: B.Vector3) => hips.add(v.subtract(PELVIS_AT));
  const sides: Side[] = ["l", "r"];
  const grip = snap(bones, [...armBones("l"), ...armBones("r")]);
  const xOf = (side: Side) => Math.sign((bones.get(`upperarm_${side}`)?.getAbsolutePosition().x ?? 1) - hips.x) || 1;
  const arms = {} as Record<Side, ArmPoses>;
  // Each pose is worked from the hands-on-console one, so the twist along each bone carries over from it.
  const pose = (lay: (side: Side, x: number, at: (v: B.Vector3) => B.Vector3) => void, from?: Record<Side, Pose>): Record<Side, Pose> => {
    const out = {} as Record<Side, Pose>;
    for (const side of sides) {
      if (from) put(bones, from[side]);
      const x = xOf(side);
      lay(side, x, (v) => new B.Vector3(v.x * x, v.y, v.z));
      fresh(root);
      out[side] = snap(bones, armBones(side));
    }
    return out;
  };
  // On the console: open, palms down, the right hand a little further up the panel than the left.
  const work = pose((side, x, at) => {
    const wrist = at(WRIST_AT).add(DESK_SLOPE.scale(side === "r" ? 0.03 : -0.01)).add(INTO_DESK.scale(-0.012));
    const along = new B.Vector3((side === "l" ? -0.45 : -0.25) * x, DESK_SLOPE.y, DESK_SLOPE.z);
    layHand(bones, side, inChair(wrist), at(ELBOW_TO), along, INTO_DESK, CURL, open, grip, side === "l" ? 0.1 : 0);
  });
  // Lifted: straight up off the panel and back towards the body, the hand level.
  const lift = pose((side, x, at) => {
    layHand(bones, side, inChair(at(new B.Vector3(0.18, 0.97, 0.17))), at(ELBOW_TO), new B.Vector3(-0.15 * x, 0.1, 1), B.Axis.Y.scale(-1), CURL_LAP, open, grip);
  }, work);
  // In the lap. The thighs, as the pose has them: the hands lie on top of them, a hand's thickness above the bone's line.
  const thigh = (side: Side, f: number) => {
    const h = bones.get(`thigh_${side}`)!.getAbsolutePosition(), k = bones.get(`calf_${side}`)!.getAbsolutePosition();
    return { at: B.Vector3.Lerp(h, k, f), dir: k.subtract(h).normalize() };
  };
  const legOn = (x: number): Side => (Math.sign(bones.get("thigh_l")!.getAbsolutePosition().x - hips.x) === x ? "l" : "r");
  const lap = pose((side, x, at) => {
    const t = thigh(legOn(x), habits.folded ? 0.2 : 0.3 + 0.05 * habits.vary * (side === "l" ? 1 : -1));
    if (habits.folded) {
      // Folded together between the thighs: each hand reaching across to the other's side, the +x one on top.
      const top = x > 0;
      const wrist = new B.Vector3(hips.x + x * 0.075, t.at.y + 0.085 + (top ? 0.028 : 0), t.at.z + (top ? 0.02 : 0));
      layHand(bones, side, wrist, at(new B.Vector3(0.6, -0.55, -0.6)), new B.Vector3(-x, -0.12, 0.55), B.Axis.Y.scale(-1), CURL_LAP, open, grip, top ? 0 : 0.08);
    } else {
      // One on each thigh, the fingers towards the knee and turned in a little.
      const wrist = t.at.add(new B.Vector3(-x * 0.012, 0.1, 0));
      const along = t.dir.add(new B.Vector3(-x * (0.28 + 0.1 * habits.vary), -0.02, 0));
      layHand(bones, side, wrist, at(new B.Vector3(0.55, -0.6, -0.6)), along, B.Axis.Y.scale(-1).add(new B.Vector3(-x * 0.2, 0, 0)), CURL_LAP, open, grip, side === "l" ? 0.06 : 0);
    }
  }, work);
  // Raised to make a point: the forearm up in front, the palm turned in towards the other hand.
  const talk = pose((side, x, at) => {
    layHand(bones, side, inChair(at(new B.Vector3(0.2, 0.9, 0.28))), at(new B.Vector3(0.55, -0.8, -0.2)), new B.Vector3(-0.2 * x, 0.45, 0.85), new B.Vector3(-x, -0.45, 0), CURL_TALK, open, grip);
  }, lap);
  for (const side of sides) {
    const names = armBones(side).filter((n) => work[side].has(n));
    const list = (p: Pose) => names.map((n) => p.get(n)!);
    arms[side] = { names, nodes: names.map((n) => bones.get(n)!), work: list(work[side]), lift: list(lift[side]), lap: list(lap[side]), talk: list(talk[side]) };
  }
  put(bones, work.l); put(bones, work.r);

  // The ankles crossed: each foot brought past the middle, one lying over the other, the knees left apart.
  const legNames = [...legBones("l"), ...legBones("r")].filter((n) => bones.get(n)?.rotationQuaternion);
  const legBase = snap(bones, legNames);
  fresh(root);
  const ankle = (side: Side) => bones.get(`foot_${side}`)!.getAbsolutePosition().clone();
  const toes = (side: Side) => (bones.get(`ball_${side}`)?.getAbsolutePosition() ?? ankle(side)).subtract(ankle(side));
  const a = { l: ankle("l"), r: ankle("r") }, toe = { l: toes("l"), r: toes("r") };
  const mid = a.l.add(a.r).scale(0.5), floor = Math.min(a.l.y, a.r.y);
  for (const side of sides) {
    const thighB = bones.get(`thigh_${side}`), calf = bones.get(`calf_${side}`), foot = bones.get(`foot_${side}`);
    if (!thighB || !calf || !foot) continue;
    const x = Math.sign(a[side].x - mid.x) || 1, over = side === habits.over;
    const target = new B.Vector3(mid.x - x * 0.04, floor + (over ? 0.06 : 0.005), mid.z + (over ? 0.07 : 0.02));
    reach(thighB, calf, foot, target, new B.Vector3(x * 0.3, 0.6, 0.75));
    // The foot as it pointed, turned out a little more: it lies on its outer edge.
    const now = (bones.get(`ball_${side}`)?.computeWorldMatrix(true), toes(side));
    if (now.lengthSquared() > 1e-8) swing(foot, now, toe[side].add(new B.Vector3(x * 0.25 * toe[side].length(), 0, 0)));
  }
  fresh(root);
  const legCrossed = snap(bones, legNames);
  put(bones, legBase);
  fresh(root);

  // A look: shared among the chest, neck and head. Breathing: the middle of the back.
  const shares: [string, number][] = habits.headOnNeck ? [["spine_03", 0.24], ["neck_01", 0.76]] : [["spine_03", 0.2], ["neck_01", 0.3], ["Head", 0.5]];
  const look: Turned[] = [];
  const spine = bones.get("spine_02");
  const breath = spine?.rotationQuaternion ? turned(spine, 1) : null;
  for (const [name, share] of shares) {
    const n = bones.get(name);
    if (n?.rotationQuaternion) look.push(turned(n, share));
  }
  return {
    arms,
    legs: { nodes: legNames.map((n) => bones.get(n)!), base: legNames.map((n) => legBase.get(n)!), crossed: legNames.map((n) => legCrossed.get(n)!) },
    look, breath, plusX: xOf("l") > 0 ? "l" : "r",
  };
}
