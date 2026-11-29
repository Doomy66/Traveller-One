import * as B from "@babylonjs/core";
import { Figures, type Figure } from "../shared/figure";
import { lookOf, personKey, seatsFor, type Person, type SeatId } from "../shared/looks";

/**
 * The crew at their consoles: each crew member as a figure (shared/figure.ts)
 * with their own look (shared/looks.ts), in the chair of the station their
 * post works. A chair whose post nobody holds stays empty. When the crew
 * change (hired, let go, given another post), only the chairs that changed
 * are rebuilt.
 */

/** Where the hips should be in chair space: on the seat cushion, against the back. */
const PELVIS_AT = new B.Vector3(0, 0.62, -0.06);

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
/** Which way the elbows point, in chair space: down, out and a little back. */
const ELBOW_TO = new B.Vector3(0.45, -1, -0.35);

/** Turn a bone about its own joint by the least turn that takes the direction `from` to `to` (both in the world). */
function swing(bone: B.TransformNode, from: B.Vector3, to: B.Vector3): void {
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

/** Bend an arm (shoulder, elbow, wrist) so the wrist is at `target`, or as near as the arm reaches, the elbow towards `pole`. */
function reach(upper: B.TransformNode, lower: B.TransformNode, hand: B.TransformNode, target: B.Vector3, pole: B.Vector3): void {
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

/** The seated pose with the hands brought down from the wheel onto the console: open, palms down, working its screen. */
function handsOnConsole(bones: Map<string, B.TransformNode>, root: B.TransformNode, rest: Map<string, B.Quaternion>): void {
  for (const n of [root, ...root.getDescendants(false)]) (n as B.TransformNode).computeWorldMatrix?.(true);
  // Not yet in the chair: the figure's frame is the chair's, but for where its hips are.
  const hips = bones.get("pelvis")!.getAbsolutePosition().clone();
  for (const side of ["l", "r"]) {
    const upper = bones.get(`upperarm_${side}`), lower = bones.get(`lowerarm_${side}`), hand = bones.get(`hand_${side}`);
    if (!upper || !lower || !hand) continue;
    const x = Math.sign(upper.getAbsolutePosition().x - hips.x) || 1;
    const at = (v: B.Vector3) => new B.Vector3(v.x * x, v.y, v.z);
    // The right hand a little further up the panel than the left.
    const wrist = at(WRIST_AT).add(DESK_SLOPE.scale(side === "r" ? 0.03 : -0.01)).add(INTO_DESK.scale(-0.012));
    reach(upper, lower, hand, hips.add(wrist.subtract(PELVIS_AT)), at(ELBOW_TO));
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
    // The hand laid along the desk, the fingers a little inwards, not gripping upwards.
    const along = new B.Vector3((side === "l" ? -0.45 : -0.25) * x, DESK_SLOPE.y, DESK_SLOPE.z).normalize();
    const across = (v: B.Vector3) => v.subtract(along.scale(B.Vector3.Dot(v, along)));
    const knuckle = at3("middle_01");
    if (knuckle) swing(hand, knuckle.subtract(hand.getAbsolutePosition()), along);
    // Then rolled about its own line so the palm is down.
    const down = across(INTO_DESK);
    let face = palm();
    if (face && B.Vector3.Dot(across(face).normalize(), down.normalizeToNew()) < -0.99) {
      // Facing straight up there is no least turn: a quarter turn first.
      swing(hand, across(face), B.Vector3.Cross(along, face));
      face = palm();
    }
    if (face) swing(hand, across(face), down);
    // And loosened: each finger part of the way back from its grip to open, the left hand a little more closed.
    for (const [f, curl] of Object.entries(CURL)) {
      for (const j of ["01", "02", "03"]) {
        const b = bones.get(`${f}_${j}_${side}`), q = rest.get(`${f}_${j}_${side}`);
        if (b?.rotationQuaternion && q) b.rotationQuaternion = B.Quaternion.Slerp(q, b.rotationQuaternion, curl + (side === "l" ? 0.1 : 0));
      }
    }
  }
}

/** The most a chair turns to face someone (radians): a quarter turn, sideways on to the console, its knees clear of it. */
const TALK_TURN = 1.6;
/** How long a chair takes to turn round, and back (ms). */
const TALK_SWING = 900;

/** Smooth in and out, 0 to 1. */
const ease = (x: number) => x * x * (3 - 2 * x);

export interface People {
  /** The meshes now seated, for shadows (changes as the crew do). */
  meshes(): B.AbstractMesh[];
  setVisible(on: boolean): void;
  /** Seat this crew. Resolves when the figures are in their chairs. */
  setCrew(crew: readonly Person[]): Promise<void>;
  /** Called after a change of crew with the meshes added and removed. */
  onChange?: (added: B.AbstractMesh[], removed: B.AbstractMesh[]) => void;
  /**
   * Now and then, one of the crew turns their chair to someone else for a few seconds, and back to work (the user's,
   * 29 November 2026). Neither may be busy (`busy`: their station has something on): a talk under way ends early if
   * one becomes so.
   */
  chatter(busy: (id: SeatId) => boolean): void;
}

export function makePeople(scene: B.Scene, chairs: { chair: B.AbstractMesh; id: SeatId }[], still = true): People {
  const figures = new Figures(scene);
  const seated = new Map<SeatId, { key: string; fig: Figure; seat: B.TransformNode }>();
  let visible = true;
  let queue = Promise.resolve();

  const seat = async (chair: B.AbstractMesh, id: SeatId, p: Person, n: number) => {
    // Still: held in the seated pose, which is fixed into the meshes (figure.ts).
    const fig = await figures.build(lookOf(p), `crew-${id}`, "Driving_Loop", n * 37, still, handsOnConsole);
    const holder = new B.TransformNode(`crewSeat-${id}`, scene);
    holder.parent = chair;
    fig.root.parent = holder;
    // Move the figure so its hips are on the seat.
    for (const x of [holder, ...holder.getDescendants(false)]) (x as B.TransformNode).computeWorldMatrix?.(true);
    const pelvis = fig.bones.get("pelvis")!.getAbsolutePosition();
    const inChair = B.Vector3.TransformCoordinates(pelvis, chair.getWorldMatrix().clone().invert());
    holder.position.addInPlace(PELVIS_AT.subtract(inChair));
    holder.setEnabled(visible);
    // Held still in the seated pose: animating five skinned figures every frame cost frame rate.
    fig.pose.pause();
    return { fig, seat: holder };
  };

  // A talk: whose chair turns, from where (its own yaw), by how much, when it began, and how long it holds there.
  let talk: { id: SeatId; with: SeatId; chair: B.AbstractMesh; base: number; turn: number; start: number; hold: number } | null = null;
  const chairOf = (id: SeatId) => chairs.find((c) => c.id === id)?.chair;
  const gap = () => 15_000 + Math.random() * 35_000;

  const api: People = {
    chatter(busy) {
      let next = performance.now() + gap();
      scene.onBeforeRenderObservable.add(() => {
        const now = performance.now();
        if (talk) {
          const t = talk, e = now - t.start;
          // Called back to work (or the other is, or has gone): straight back round.
          if (e < TALK_SWING + t.hold && (busy(t.id) || busy(t.with) || !seated.has(t.with))) t.hold = Math.max(0, e - TALK_SWING);
          const back = TALK_SWING + t.hold;
          const f = e < TALK_SWING ? ease(e / TALK_SWING) : e < back ? 1 : ease(Math.max(0, 1 - (e - back) / TALK_SWING));
          t.chair.rotation.y = t.base + t.turn * f;
          if (e >= back + TALK_SWING || !seated.has(t.id)) { t.chair.rotation.y = t.base; talk = null; next = now + gap(); }
          return;
        }
        if (now < next || !visible) return;
        // Nobody free to talk: try again in a while.
        next = now + 5_000;
        const free = [...seated.keys()].filter((id) => !busy(id));
        if (free.length < 2) return;
        const id = free[Math.floor(Math.random() * free.length)]!, chair = chairOf(id);
        if (!chair) return;
        const at = chair.getAbsolutePosition();
        // Whom to: any of the others who are free, the nearer the likelier (by one over the distance), so not always the
        // one beside them.
        const others = free.filter((o) => o !== id).map((o) => ({ o, c: chairOf(o) })).filter((x): x is { o: SeatId; c: B.AbstractMesh } => !!x.c)
          .map((x) => ({ ...x, w: 1 / Math.max(0.5, B.Vector3.Distance(x.c.getAbsolutePosition(), at)) }));
        let roll = Math.random() * others.reduce((t, x) => t + x.w, 0);
        const to = others.find((x) => (roll -= x.w) < 0) ?? others.at(-1);
        if (!to) return;
        // The sitter faces +z in chair space: a yaw of y faces (sin y, cos y). The turn there, the short way round, and
        // no further than the console allows.
        const d = to.c.getAbsolutePosition().subtract(at), base = chair.rotation.y;
        let turn = Math.atan2(d.x, d.z) - base;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        turn = Math.max(-TALK_TURN, Math.min(TALK_TURN, turn));
        talk = { id, with: to.o, chair, base, turn, start: now, hold: 2_500 + Math.random() * 4_000 };
      });
    },
    meshes: () => [...seated.values()].flatMap((s) => s.fig.meshes),
    setVisible(on) {
      visible = on;
      for (const s of seated.values()) s.seat.setEnabled(on);
    },
    setCrew(crew) {
      // One change at a time, in order.
      queue = queue.then(async () => {
        const who = seatsFor(crew);
        const added: B.AbstractMesh[] = [], removed: B.AbstractMesh[] = [];
        try {
          for (const [n, { chair, id }] of chairs.entries()) {
            const i = who[id];
            const p = i === undefined ? null : crew[i]!;
            const key = p ? `${personKey(p)}|${p.post}` : "";
            const now = seated.get(id);
            if ((now?.key ?? "") === key) continue;
            if (now) { removed.push(...now.fig.meshes); now.fig.dispose(); now.seat.dispose(); seated.delete(id); }
            if (p) {
              const s = await seat(chair, id, p, n);
              seated.set(id, { key, ...s });
              added.push(...s.fig.meshes);
            }
          }
        } finally {
          // Told even when a figure failed part way: the ones already gone or seated must still be.
          if (added.length || removed.length) api.onChange?.(added, removed);
        }
        // One figure that fails to load (a head's model, a missing bone) leaves its chair empty; a rejected queue would
        // skip every later change for the rest of the session.
      }).catch((e: unknown) => console.warn("The crew couldn't all be seated:", e));
      return queue;
    },
  };
  return api;
}
