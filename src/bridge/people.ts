import { ease } from "../shared/easing";
import * as B from "@babylonjs/core";
import { Figures, HEADS, type Figure } from "../ui/figure";
import { lookOf, personKey, seatsFor, type Person, type SeatId } from "../shared/looks";
import { buildRig, PELVIS_AT, type Rig } from "./crewpose";
import { makeMotion, wrap } from "./crewmotion";
import { hashOf } from "../shared/seeded";

/**
 * The crew at their consoles: each crew member as a figure (ui/figure.ts)
 * with their own look (shared/looks.ts), in the chair of the station their
 * post works. A chair whose post nobody holds stays empty. When the crew
 * change (hired, let go, given another post), only the chairs that changed
 * are rebuilt. They move as they sit (crewmotion.ts), between poses worked out for each of them (crewpose.ts).
 */

/** The most a chair turns to face someone (radians): a quarter turn, sideways on to the console, its knees clear of it. */
const TALK_TURN = 1.6;
/** How long a chair takes to turn round, and back (ms). */
const TALK_SWING = 1100;
/** Before the chair moves, the head turns and the hands come off the console (ms). */
const TALK_LEAD = 550;
/** The one spoken to turns their chair part of the way, a moment later: this share of the way, no further than this (radians), this long after (ms). */
const HEAR_SHARE = 0.55, HEAR_TURN = 0.7, HEAR_LAG = 450;

/** Smooth in and out, 0 to 1. */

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

/** A number from 0 to 1 out of a name, the same each time: how one person differs from the next. */
function chance(key: string, salt: number): number {
  return (hashOf(key, 2166136261 ^ salt) % 10007) / 10007;
}

/**
 * `still`: the figures fixed in their working pose and never moving, as they were before 12 December 2026 (developing:
 * to measure against).
 */
export function makePeople(scene: B.Scene, chairs: { chair: B.AbstractMesh; id: SeatId }[], still = false): People {
  const figures = new Figures(scene);
  const seated = new Map<SeatId, { key: string; fig: Figure; seat: B.TransformNode }>();
  const motion = makeMotion<SeatId>();
  let visible = true;
  let queue = Promise.resolve();
  let busyNow: (id: SeatId) => boolean = () => false;

  const seat = async (chair: B.AbstractMesh, id: SeatId, p: Person, n: number) => {
    // Their poses are worked out on the bones as the figure is built (crewpose.ts), and it is left with its hands on
    // the console. Still: fixed there, in the meshes themselves (figure.ts).
    const look = lookOf(p), key = personKey(p);
    const made: { rig: Rig | null } = { rig: null };
    const fig = await figures.build(look, `crew-${id}`, "Driving_Loop", n * 37, still, (bones, root, rest) => {
      made.rig = buildRig(bones, root, rest, {
        folded: chance(key, 1) < 0.4, over: chance(key, 2) < 0.5 ? "l" : "r", vary: chance(key, 3) * 2 - 1,
        headOnNeck: !!look.head && HEADS[look.head].bone !== "Head",
      });
    });
    const holder = new B.TransformNode(`crewSeat-${id}`, scene);
    holder.parent = chair;
    fig.root.parent = holder;
    // Move the figure so its hips are on the seat.
    for (const x of [holder, ...holder.getDescendants(false)]) (x as B.TransformNode).computeWorldMatrix?.(true);
    const pelvis = fig.bones.get("pelvis")!.getAbsolutePosition();
    const inChair = B.Vector3.TransformCoordinates(pelvis, chair.getWorldMatrix().clone().invert());
    holder.position.addInPlace(PELVIS_AT.subtract(inChair));
    holder.setEnabled(visible);
    // The seated animation is not played: it only set the pose the others are worked from.
    fig.pose.pause();
    if (!still && made.rig) {
      // Bent to its bones by the GPU, a mesh is still judged in or out of view by where it stood unbent: measured as
      // it sits, with room to move.
      for (const m of fig.meshes) {
        if (!(m instanceof B.Mesh) || !m.skeleton) continue;
        m.refreshBoundingInfo(true);
        m.getBoundingInfo().scale(1.5);
      }
      motion.add(id, made.rig, chair, busyNow(id));
    }
    return { fig, seat: holder };
  };

  // A talk: whose chair turns, from where (its own yaw), by how much, when it began, and how long it holds there; and
  // the chair of the one spoken to, which turns part of the way.
  let talk: { id: SeatId; with: SeatId; chair: B.AbstractMesh; base: number; turn: number; start: number; hold: number;
    other: { chair: B.AbstractMesh; base: number; turn: number } } | null = null;
  // The figures' own movement, every frame they are in view.
  scene.onBeforeRenderObservable.add(() => {
    if (!visible || still) return;
    const now = performance.now();
    motion.update(now, busyNow, talk ? { a: talk.id, b: talk.with, on: now - talk.start < TALK_LEAD + TALK_SWING + talk.hold } : null);
  });
  /** One turns to another: the turn there, the short way round and no further than the console allows; the other part of the way back. */
  const begin = (id: SeatId, withId: SeatId, hold = 3_500 + Math.random() * 5_500): boolean => {
    const chair = chairOf(id), to = chairOf(withId);
    if (!chair || !to || talk) return false;
    // The sitter faces +z in chair space: a yaw of y faces (sin y, cos y).
    const d = to.getAbsolutePosition().subtract(chair.getAbsolutePosition()), base = chair.rotation.y, ob = to.rotation.y;
    const turn = Math.max(-TALK_TURN, Math.min(TALK_TURN, wrap(Math.atan2(d.x, d.z) - base)));
    const ot = Math.max(-HEAR_TURN, Math.min(HEAR_TURN, wrap(Math.atan2(-d.x, -d.z) - ob) * HEAR_SHARE));
    talk = { id, with: withId, chair, base, turn, start: performance.now(), hold, other: { chair: to, base: ob, turn: ot } };
    return true;
  };
  if (import.meta.env.DEV) (window as unknown as { __crew: unknown }).__crew = { hold: motion.hold, ids: () => [...seated.keys()], talk: begin };
  const chairOf = (id: SeatId) => chairs.find((c) => c.id === id)?.chair;
  const gap = () => 15_000 + Math.random() * 35_000;

  const api: People = {
    chatter(busy) {
      busyNow = busy;
      let next = performance.now() + gap();
      scene.onBeforeRenderObservable.add(() => {
        const now = performance.now();
        if (talk) {
          // The chair starts a moment after the talk does: the head turns first (crewmotion.ts).
          const t = talk, e = now - t.start - TALK_LEAD;
          // Called back to work (or the other is, or has gone): straight back round.
          if (e < TALK_SWING + t.hold && (busy(t.id) || busy(t.with) || !seated.has(t.with))) t.hold = Math.max(0, e - TALK_SWING);
          const back = TALK_SWING + t.hold;
          const at = (x: number) => (x < 0 ? 0 : x < TALK_SWING ? ease(x / TALK_SWING) : x < back ? 1 : ease(Math.max(0, 1 - (x - back) / TALK_SWING)));
          t.chair.rotation.y = t.base + t.turn * at(e);
          // The other's chair follows, and is the first to turn back. (The lesser of the two: switching from one to the
          // other at `back` jumped the chair when a talk was cut short, the lagged turn not yet done.)
          t.other.chair.rotation.y = t.other.base + t.other.turn * Math.min(at(e - HEAR_LAG), at(e));
          if (e >= back + TALK_SWING || !seated.has(t.id)) { t.chair.rotation.y = t.base; t.other.chair.rotation.y = t.other.base; talk = null; next = now + gap(); }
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
        if (to) begin(id, to.o);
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
            if (now) { removed.push(...now.fig.meshes); motion.remove(id); now.fig.dispose(); now.seat.dispose(); seated.delete(id); }
            if (p) {
              // One that fails to load (a head's model, a missing bone) leaves its own chair empty, and the rest go on.
              try {
                const s = await seat(chair, id, p, n);
                seated.set(id, { key, ...s });
                added.push(...s.fig.meshes);
              } catch (e) { console.warn(`${id}: the crew member couldn't be seated:`, e); }
            }
          }
        } finally {
          // Told even when a figure failed part way: the ones already gone or seated must still be.
          if (added.length || removed.length) api.onChange?.(added, removed);
        }
        // A rejected queue would skip every later change for the rest of the session.
      }).catch((e: unknown) => console.warn("The crew couldn't all be seated:", e));
      return queue;
    },
  };
  return api;
}
