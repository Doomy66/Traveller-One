/**
 * The crew moving in their chairs (the user's, 12 December 2026): hands on the console while they work it and at rest
 * in the lap when they don't, ankles crossed now and then, the head turned to whoever they talk to, a hand raised to
 * make a point, and, with nothing to do, a look round the bridge.
 *
 * Nothing here is played back from a recording. Each figure has a handful of poses worked out when it is built
 * (crewpose.ts) and this blends between them, every blend driven by a spring: it starts gently, never overshoots and
 * can be sent somewhere else part-way without a jerk, which is what makes it look like a person and not a machine.
 * The two hands never move quite together, and no two people keep the same time.
 *
 * The cost is a few dozen blends of turns for each figure in each frame, and the figures being bent to their bones by
 * the GPU (they were fixed in one pose before: docs/design.md, "Rendering review").
 */
import * as B from "@babylonjs/core";
import type { ArmPoses, Rig, Turned } from "./crewpose";
import type { Side } from "../ui/limbs";

/** A value drawn to a target as a critically damped spring draws it: `rate` is how briskly (about 5 settles in a second). */
class Spring {
  v = 0;
  target: number;
  constructor(public x: number, public rate: number) { this.target = x; }
  step(dt: number): void {
    const d = this.x - this.target, e = Math.exp(-this.rate * dt), k = (this.v + this.rate * d) * dt;
    this.x = this.target + (d + k) * e;
    this.v = (this.v - this.rate * k) * e;
  }
  get still(): boolean { return Math.abs(this.x - this.target) < 2e-4 && Math.abs(this.v) < 2e-4; }
  set(x: number): void { this.x = this.target = x; this.v = 0; }
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** An angle the short way round, -π to π. */
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The furthest a seated person turns to look, chest, neck and head together, and nods (radians). */
const LOOK_YAW = 1.15, LOOK_UP = -0.35, LOOK_DOWN = 0.45;
/** Looking at the console's screen: straight ahead and down. */
const AT_SCREEN = 0.2;

interface Arm {
  /** 0 on the console, 1 in the lap. */
  down: Spring;
  /** 0 to 1: raised from the lap to make a point. */
  raised: Spring;
  /** What it is to do next, and when it starts on it (the two hands start apart). */
  want: number;
  at: number;
  written: boolean;
}
interface Mover<Id> {
  id: Id;
  rig: Rig;
  chair: B.AbstractMesh;
  arms: Record<Side, Arm>;
  legs: Spring;
  legsWritten: boolean;
  /** Whether this one ever crosses their ankles, and when they next shift. */
  crosses: boolean;
  shiftAt: number;
  yaw: Spring;
  pitch: Spring;
  /** Idle: when to look somewhere else. */
  lookAt: number;
  /** Idle: working the console for a spell (until then), with which hands. */
  fiddleUntil: number;
  fiddleHands: Side[];
  nextFiddle: number;
  /** Talking: a point being made (until then), and when the next may come. */
  pointUntil: number;
  nextPoint: number;
  /** Their own time, so nobody breathes or sways in step. */
  phase: number;
  wasBusy: boolean;
  wasTalking: boolean;
}

export interface Talking<Id> {
  /** Who turned to whom. */
  a: Id;
  b: Id;
  /** Still facing each other (not yet turning back). */
  on: boolean;
}

export interface Motion<Id> {
  add(id: Id, rig: Rig, chair: B.AbstractMesh, busy: boolean): void;
  remove(id: Id): void;
  /** Once a frame: `now` in ms. */
  update(now: number, busy: (id: Id) => boolean, talk: Talking<Id> | null): void;
  /** Developing: hold one of the crew in a pose (arms 0 console to 1 lap, a hand raised, ankles, a look), or let them go. */
  hold(id: Id, to: { arms?: number; raised?: number; legs?: number; yaw?: number; pitch?: number } | null): void;
}

const qa = new B.Quaternion(), qb = new B.Quaternion(), qc = new B.Quaternion();

/** An arm between its poses: console to lap by way of the lift, then raised from there. */
function writeArm(p: ArmPoses, down: number, raised: number): void {
  const u = clamp(down, 0, 1), g = clamp(raised, 0, 1);
  for (let i = 0; i < p.nodes.length; i++) {
    B.Quaternion.SlerpToRef(p.work[i]!, p.lift[i]!, u, qa);
    B.Quaternion.SlerpToRef(p.lift[i]!, p.lap[i]!, u, qb);
    B.Quaternion.SlerpToRef(qa, qb, u, qc);
    if (g > 1e-3) B.Quaternion.SlerpToRef(qc, p.talk[i]!, g, qc);
    p.nodes[i]!.rotationQuaternion!.copyFrom(qc);
  }
}

/** A bone turned from where its pose has it, about the chair's axes. */
function writeTurn(t: Turned, yaw: number, pitch: number, roll: number): void {
  B.Quaternion.RotationAxisToRef(t.yaw, t.sense * yaw, qa);
  B.Quaternion.RotationAxisToRef(t.pitch, t.sense * pitch, qb);
  qa.multiplyToRef(qb, qc);
  if (roll) { B.Quaternion.RotationAxisToRef(t.roll, t.sense * roll, qb); qc.multiplyToRef(qb, qc); }
  qc.multiplyToRef(t.base, t.node.rotationQuaternion!);
}

export function makeMotion<Id>(): Motion<Id> {
  const movers = new Map<Id, Mover<Id>>();
  const held = new Map<Id, { arms?: number; raised?: number; legs?: number; yaw?: number; pitch?: number }>();
  let last = 0;

  /** The way from one chair to another, as a turn from the way the first now faces. */
  const towards = (m: Mover<Id>, other: Mover<Id>): number => {
    const d = other.chair.getAbsolutePosition().subtract(m.chair.getAbsolutePosition());
    return wrap(Math.atan2(d.x, d.z) - m.chair.rotation.y);
  };
  const arm = (down: number, now: number): Arm => ({ down: new Spring(down, rand(4.2, 5.4)), raised: new Spring(0, rand(6, 8)), want: down, at: now, written: false });
  /** Send the hands to the console (0) or the lap (1): the second a moment after the first. */
  const send = (m: Mover<Id>, now: number, to: number, hands: Side[] = ["l", "r"]) => {
    const first: Side = Math.random() < 0.5 ? "l" : "r";
    for (const s of hands) {
      const a = m.arms[s];
      if (a.want === to) continue;
      a.want = to;
      a.at = now + (s === first || hands.length === 1 ? rand(0, 120) : rand(180, 520));
    }
  };

  return {
    add(id, rig, chair, busy) {
      const now = performance.now(), down = busy ? 0 : 1;
      const m: Mover<Id> = {
        id, rig, chair,
        arms: { l: arm(down, now), r: arm(down, now) },
        legs: new Spring(0, rand(2.4, 3.2)), legsWritten: false,
        crosses: Math.random() < 0.7, shiftAt: now + rand(8_000, 90_000),
        yaw: new Spring(0, rand(4.5, 6)), pitch: new Spring(busy ? AT_SCREEN : 0, rand(4.5, 6)),
        lookAt: now + rand(500, 5_000),
        fiddleUntil: 0, fiddleHands: [], nextFiddle: now + rand(12_000, 60_000),
        pointUntil: 0, nextPoint: 0,
        phase: Math.random() * 100, wasBusy: busy, wasTalking: false,
      };
      // Some start with their ankles already crossed.
      if (m.crosses && Math.random() < 0.4) m.legs.set(1);
      movers.set(id, m);
    },
    remove(id) { movers.delete(id); held.delete(id); },
    hold(id, to) { if (to) held.set(id, to); else held.delete(id); },
    update(now, busy, talk) {
      const dt = clamp((now - (last || now)) / 1000, 0, 0.25);
      last = now;
      if (dt === 0) return;
      const secs = now / 1000;
      for (const m of movers.values()) {
        const working = busy(m.id);
        const withId = talk && talk.on ? (talk.a === m.id ? talk.b : talk.b === m.id ? talk.a : null) : null;
        const other = withId !== null ? movers.get(withId) ?? null : null;
        const pinned = held.get(m.id);
        let nod = 0, sway = 1;

        if (pinned) {
          // Put there at once, not moved there: for looking at a pose.
          for (const s of ["l", "r"] as Side[]) {
            const a = m.arms[s];
            if (pinned.arms !== undefined) { a.want = pinned.arms; a.down.set(pinned.arms); }
            a.raised.set(s === m.rig.plusX ? pinned.raised ?? 0 : 0);
            a.written = false;
          }
          if (pinned.legs !== undefined) { m.legs.set(pinned.legs); m.legsWritten = false; }
          m.yaw.set(pinned.yaw ?? 0);
          m.pitch.set(pinned.pitch ?? 0);
        } else if (other) {
          // Talking: hands down out of the way, facing them, the head making up what the chair's turn leaves.
          if (!m.wasTalking) { send(m, now, 1); m.nextPoint = now + rand(700, 2_200); m.fiddleUntil = 0; }
          m.yaw.target = clamp(towards(m, other), -LOOK_YAW, LOOK_YAW);
          m.pitch.target = 0.02;
          // Now and then a point is made with a hand, on the side they are turned to if anything; the head goes with it.
          if (now > m.nextPoint && now > m.pointUntil) {
            const side: Side = (m.yaw.target > 0.15) === (m.rig.plusX === "l") ? "l" : "r";
            const hand = Math.random() < 0.7 ? side : side === "l" ? "r" : "l";
            m.arms[hand].raised.target = rand(0.55, 1);
            m.pointUntil = now + rand(900, 1_900);
            m.nextPoint = m.pointUntil + rand(1_200, 3_800);
          }
          if (now > m.pointUntil) for (const s of ["l", "r"] as Side[]) m.arms[s].raised.target = 0;
          const speaking = now < m.pointUntil + 400;
          sway = speaking ? 3.2 : 1.6;
          nod = (speaking ? 0.035 : 0.022) * Math.sin(secs * (speaking ? 3.1 : 1.9) + m.phase);
        } else {
          for (const s of ["l", "r"] as Side[]) m.arms[s].raised.target = 0;
          m.pointUntil = 0;
          if (working) {
            // At work: both hands on the console, eyes on its screen, moving over it, with a glance up now and then.
            if (!m.wasBusy || m.wasTalking) { send(m, now, 0); m.lookAt = 0; }
            else if (m.arms.l.want !== 0 || m.arms.r.want !== 0) send(m, now, 0);
            if (now > m.lookAt) {
              const up = Math.random() < 0.18;
              m.yaw.target = up ? rand(-0.35, 0.35) : rand(-0.14, 0.14);
              m.pitch.target = up ? rand(-0.1, 0.02) : AT_SCREEN + rand(-0.06, 0.08);
              m.lookAt = now + (up ? rand(900, 2_200) : rand(1_800, 5_500));
            }
          } else {
            // Nothing to do. Hands in the lap; now and then a spell at the console, with one hand or both.
            if (m.wasBusy || m.wasTalking) { m.fiddleUntil = 0; m.nextFiddle = now + rand(15_000, 60_000); m.lookAt = now + rand(300, 1_500); }
            if (m.fiddleUntil && now > m.fiddleUntil) { m.fiddleUntil = 0; m.nextFiddle = now + rand(25_000, 90_000); }
            if (!m.fiddleUntil && now > m.nextFiddle) {
              m.fiddleUntil = now + rand(6_000, 16_000);
              m.fiddleHands = Math.random() < 0.4 ? [Math.random() < 0.5 ? "l" : "r"] : ["l", "r"];
              send(m, now, 0, m.fiddleHands);
              m.lookAt = 0;
            }
            if (!m.fiddleUntil) send(m, now, 1);
            if (now > m.lookAt) {
              const others = [...movers.values()].filter((o) => o !== m);
              const r = Math.random();
              if (m.fiddleUntil) {
                // What they are doing.
                m.yaw.target = rand(-0.12, 0.12); m.pitch.target = AT_SCREEN + rand(-0.05, 0.08);
                m.lookAt = now + rand(1_800, 5_000);
              } else if (r < 0.34) {
                // Out of the window, or across the bridge.
                m.yaw.target = rand(-0.75, 0.75); m.pitch.target = rand(-0.16, 0.04);
                m.lookAt = now + rand(3_000, 9_000);
              } else if (r < 0.52 && others.length) {
                // At one of the others.
                const o = others[Math.floor(Math.random() * others.length)]!;
                m.yaw.target = clamp(towards(m, o), -0.95, 0.95); m.pitch.target = rand(-0.02, 0.06);
                m.lookAt = now + rand(1_500, 4_000);
              } else if (r < 0.72) {
                // Down at their own screen.
                m.yaw.target = rand(-0.1, 0.1); m.pitch.target = AT_SCREEN + rand(-0.04, 0.06);
                m.lookAt = now + rand(2_500, 7_000);
              } else {
                // Not far from where they were looking.
                m.yaw.target = clamp(m.yaw.target + rand(-0.3, 0.3), -0.8, 0.8); m.pitch.target = clamp(m.pitch.target + rand(-0.1, 0.1), -0.15, 0.2);
                m.lookAt = now + rand(2_000, 6_000);
              }
            }
            // A shift in the chair: ankles crossed, or uncrossed.
            if (m.crosses && now > m.shiftAt) {
              m.legs.target = m.legs.target > 0.5 ? 0 : 1;
              m.shiftAt = now + (m.legs.target ? rand(40_000, 150_000) : rand(30_000, 120_000));
            }
          }
        }
        m.wasBusy = working;
        m.wasTalking = !!other;

        // The hands.
        for (const s of ["l", "r"] as Side[]) {
          const a = m.arms[s];
          if (a.down.target !== a.want && now >= a.at) a.down.target = a.want;
          const moving = !a.down.still || !a.raised.still;
          if (moving) { a.down.step(dt); a.raised.step(dt); }
          if (moving || !a.written) { writeArm(m.rig.arms[s], a.down.x, a.raised.x); a.written = true; }
        }
        // The legs.
        if (!m.legs.still || !m.legsWritten) {
          m.legs.step(dt);
          const u = clamp(m.legs.x, 0, 1), L = m.rig.legs;
          for (let i = 0; i < L.nodes.length; i++) B.Quaternion.SlerpToRef(L.base[i]!, L.crossed[i]!, u, L.nodes[i]!.rotationQuaternion!);
          m.legsWritten = true;
        }
        // The head, neck and chest, never quite still; and breath.
        m.yaw.target = clamp(m.yaw.target, -LOOK_YAW, LOOK_YAW);
        m.pitch.target = clamp(m.pitch.target, LOOK_UP, LOOK_DOWN);
        m.yaw.step(dt); m.pitch.step(dt);
        const t = secs + m.phase;
        const yaw = m.yaw.x + sway * (0.012 * Math.sin(t * 0.43) + 0.007 * Math.sin(t * 1.13 + 1.7));
        const pitch = m.pitch.x + nod + sway * (0.008 * Math.sin(t * 0.37 + 0.6) + 0.005 * Math.sin(t * 0.97));
        // The head tips a little into a turn, and with its own slow drift.
        const roll = -0.06 * m.yaw.x + sway * 0.008 * Math.sin(t * 0.29 + 2.1);
        for (const b of m.rig.look) writeTurn(b, yaw * b.share, pitch * b.share, roll * b.share);
        if (m.rig.breath) writeTurn(m.rig.breath, 0, 0.011 * Math.sin(t * 1.45) * (m.arms.l.down.x + m.arms.r.down.x > 1 ? 1 : 0.5), 0);
      }
    },
  };
}
