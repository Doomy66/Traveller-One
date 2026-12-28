/**
 * The people of a fight on foot in three dimensions (ground3d.ts): the crew's own figures (ui/figure.ts), standing,
 * crouched, lying, walking, struck and fallen. Their poses are solved on their bones as they are needed (ui/limbs.ts),
 * and only while something about them changes; there are no animation files behind them.
 */
import * as B from "@babylonjs/core";
import type { Figure, Figures } from "../ui/figure";
import { armBones, fresh, layHand, put, reach, snap, swing, type Bones, type Pose, type Side } from "../ui/limbs";
import { lookOf, type Look } from "../shared/looks";
import { armourOf, weaponOf, type Weapon } from "../shared/ground/kit";
import type { Fighter } from "../shared/ground/fight";
import type { Models } from "./groundthings";
import { platesOn, wornOf } from "./groundarmour";
import { Beast } from "./groundbeasts";
import { breedOf } from "../shared/ground/breeds";

const v3 = (x: number, y: number, z: number) => new B.Vector3(x, y, z), mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** The turn that points a thing's own +z along `dir`, its top as near `up` as that allows. */
const pointing = (dir: B.Vector3, up: B.Vector3): B.Quaternion => { const z = dir.normalizeToNew(), x = B.Vector3.Cross(up, z).normalize(); return B.Quaternion.RotationQuaternionFromAxis(x, B.Vector3.Cross(z, x), z); };
/** A gripping hand: how far each finger is shut, of the way to the grip the seated figures have on a wheel. */
const GRIP = { thumb: 0.8, index: 0.9, middle: 1, ring: 1, pinky: 1 };

/** How somebody looks in this fight: themselves, in what they have on (gloves, in a sealed suit). The enemy's own clothes are drab. */
function dressed(f: Fighter): Look {
  const who = f.who ?? { name: `${f.id}|${f.name}`, upp: "777777", age: 30, gender: "", species: "Human", post: "" };
  const look = lookOf(who), worn = wornOf(f.kit.armour), stout = worn?.stout ?? 1, s = look.shape;
  return { ...look, ...(armourOf(f.kit.armour)?.sealed ? { fur: "#30353b" } : {}), uniform: worn?.suit ?? (f.team === 1 ? "#4a3430" : look.uniform), ...(s ? { shape: { ...s, height: s.height * (worn?.tall ?? 1), torso: s.torso * stout, shoulders: s.shoulders * stout, arms: s.arms * stout, legs: s.legs * stout } } : {}) };
}
/** What our people wear a band of over their armour, by their number, to be told apart by. */
export const BANDS = ["#ffd23f", "#ff5a4a", "#53d769", "#c77dff", "#ff9a3c", "#4ad8e8", "#ff8ac4", "#f4f7fa", "#b8e04a", "#8a7dff"] as const;
/** Which way a weapon is held. */
type Hold = "long" | "pistol" | "blade" | "fists";
const holdOf = (w: Weapon): Hold => (w.id === "unarmed" ? "fists" : !w.range || w.thrown ? "blade" : w.oneHanded ? "pistol" : "long");

/** A figure's bones, and what they measure at rest, its own frame: facing +z, its feet on the floor. */
interface Rig { fig: Figure; bones: Bones; rest: Pose; open: Pose; grip: Pose; /** Which way the right hand is: +1 or -1 along x. */ right: number; ankle: number; hip: number }

export class Actor {
  /** Where they stand; the lean of their whole body as they lie or fall is `tilt`'s. */
  readonly holder: B.TransformNode;
  private tilt: B.TransformNode;
  private rig: Rig | null = null;
  private stand: B.Mesh;
  /** An animal or a robot, in place of a figure. */
  private beast: Beast | null = null;
  private gun: B.AbstractMesh | null = null;
  private gunId = "";
  private helmet: B.AbstractMesh | null = null;
  private trim: B.AbstractMesh[] = [];
  private way: B.Vector3[] = [];
  private speed = 7;
  private yaw = 0; private toYaw = 0;
  /** How far crouched, lying, fallen, and with the weapon up they are, 0 to 1, and where each is going. */
  private low = 0; private lie = 0; private fall = 0; private aim = 0;
  private want = { low: 0, lie: 0, fall: 0, aim: 0 };
  private walked = 0; private hurt = 0; private blow = 0;
  private stale = true; private trunk = "";
  /** Where to look once they have got where they are going. */
  private then: B.Vector3 | null = null;
  /** Taken off for good: nothing more is to be made for them. */
  gone = false;
  shown = true;

  constructor(private scene: B.Scene, private models: Models, public f: Fighter, at: B.Vector3, private band?: string) {
    this.holder = new B.TransformNode(`actor-${f.id}`, scene);
    this.holder.position.copyFrom(at);
    this.tilt = new B.TransformNode(`tilt-${f.id}`, scene);
    this.tilt.parent = this.holder;
    // Somebody to see until their figure is dressed, or if it can't be.
    this.stand = B.MeshBuilder.CreateCapsule(`stand-${f.id}`, { height: 1.75, radius: 0.24, tessellation: 10 }, scene);
    this.stand.position.y = 0.88; this.stand.parent = this.tilt; this.stand.isPickable = false; this.stand.material = this.models.plain(f.team ? "#8a4b40" : "#3f7f9c");
    const breed = breedOf(f);
    if (breed) { this.beast = new Beast(scene, models, breed, f.id, this.tilt); this.stand.setEnabled(false); }
  }

  /** Their figure, dressed: made once, while the fight goes on. */
  async dress(figures: Figures): Promise<void> {
    if (this.gone || this.beast) return;
    let rest: Pose = new Map(), restAt = new Map<string, B.Vector3>(), grip: Pose = new Map();
    const hands = [...armBones("l"), ...armBones("r")];
    const look = dressed(this.f), fig = await figures.build(look, `ground-${this.f.id}`, "Driving_Loop", 0, false, (bones, _root, r, at) => { rest = r; restAt = at; grip = snap(bones, hands); });
    if (this.gone) { fig.dispose(); return; }
    const { bones } = fig;
    for (const [n, b] of bones) { const at = restAt.get(n); if (at && b !== fig.root && !n.startsWith("upperarm")) b.position.copyFrom(at); }
    put(bones, rest);
    const place = (n: string) => bones.get(n)!.getAbsolutePosition().clone();
    fresh(fig.root);
    // Turned about to face +z, if the model doesn't.
    if (place("ball_l").z < place("foot_l").z) { const about = new B.TransformNode(`about-${this.f.id}`, this.scene); about.rotation.y = Math.PI; about.parent = this.tilt; fig.root.parent = about; } else fig.root.parent = this.tilt;
    const still = this.unplaced();
    fresh(this.holder);
    this.rig = { fig, bones, rest, open: rest, grip, right: Math.sign(place("upperarm_r").x) || 1, ankle: place("foot_l").y, hip: place("thigh_l").y };
    const worn = wornOf(this.f.kit.armour), body = fig.meshes.filter((m) => m.skeleton).sort((a, b) => b.getTotalVertices() - a.getTotalVertices())[0], plates = worn && body instanceof B.Mesh ? platesOn(body, worn, `plates-${this.f.id}`, this.models.paint) : null, wide = look.shape?.torso ?? 1;
    if (plates) this.trim.push(plates);
    for (const x of worn?.fixed ?? []) {
      const at = place(x.bone), m = this.models.built(x.key, () => x.parts, `${x.key}-${this.f.id}`);
      m.position.set(at.x + x.at[0], at.y + x.at[1], at.z + x.at[2]); m.scaling.set(wide, 1, wide); m.computeWorldMatrix(true); m.setParent(bones.get(x.bone)!); this.trim.push(m);
    }
    if (worn?.helm) {
      const head = bones.get("Head")!, at = place("Head"), { parts, key, size } = worn.helm;
      this.helmet = this.models.built(key, () => parts, `helmet-${this.f.id}`);
      this.helmet.position.set(at.x, at.y + 0.095, at.z + 0.02);
      if (look.head) this.helmet.scaling.scaleInPlace(1.35);
      this.helmet.computeWorldMatrix(true);
      // The band goes over the top of it, front to back, where it is seen from above.
      if (this.band) { const over = B.MeshBuilder.CreateSphere(`crest-${this.f.id}`, { diameterX: 0.07, diameterY: 0.335 * size, diameterZ: 0.322 * size, segments: 10 }, this.scene); over.material = this.models.plain(this.band); over.isPickable = false; over.parent = this.helmet; if (key !== "helm-suit") over.position.z = -0.045; this.trim.push(over); }
      this.helmet.setParent(head);
      // Whatever hair, mane or muzzle would come through it.
      for (const m of fig.meshes) if (m !== this.helmet && (m.isDescendantOf(head) || m.metadata?.animalHead)) m.setEnabled(false);
    }
    if (this.band) for (const side of ["l", "r"] as Side[]) {
      const from = place(`upperarm_${side}`), along = place(`lowerarm_${side}`).subtract(from), thick = 0.158 * (look.shape?.arms ?? 1) + 2 * (worn?.sleeve ?? 0);
      const m = B.MeshBuilder.CreateCylinder(`band-${this.f.id}`, { height: 0.085, diameter: thick, tessellation: 14 }, this.scene);
      m.material = this.models.plain(this.band); m.isPickable = false;
      m.position.copyFrom(from.add(along.scale(0.62))); m.rotationQuaternion = B.Quaternion.FromUnitVectorsToRef(B.Axis.Y, along.normalizeToNew(), new B.Quaternion());
      m.computeWorldMatrix(true); m.setParent(bones.get(`upperarm_${side}`)!);
      this.trim.push(m);
    }
    still();
    this.stand.setEnabled(false);
    this.stale = true; this.trunk = "";
  }

  /** What they are doing now: how they stand, and whether an enemy has them ready to fire. `at`: the place they are at, or on their way to. Gives back a weapon they have let fall, to be left there. */
  set(f: Fighter, alert: boolean, at: B.Vector3, asleep = false): B.AbstractMesh | null {
    let fallen: B.AbstractMesh | null = null;
    this.f = f;
    const down = f.down !== undefined && f.down !== "yielded";
    // Felled flat on their front, they stay on it.
    const front = down && this.lie > 0.5;
    this.want = { low: f.down === "yielded" || f.stance === "crouched" || f.stunned ? 1 : 0, lie: front || (!down && f.stance === "prone") ? 1 : 0, fall: (down && !front) || (asleep && !f.down) ? 1 : 0, aim: alert && !f.down && !f.stunned ? 1 : 0 };
    const w = weaponOf(f.hand >= 0 ? f.kit.arms[f.hand]?.weapon : undefined), id = (f.down && !this.beast) || !w.range && this.beast ? "unarmed" : w.id;
    if (id !== this.gunId) {
      const lost = this.gun && !this.beast && (f.down || !f.kit.arms.some((a) => a.weapon === this.gunId));
      this.gunId = id;
      if (lost) {
        fallen = this.gun!; fallen.parent = null;
        const u = this.yaw + 0.9;
        fallen.position.copyFrom(at).addInPlaceFromFloats(Math.sin(u) * 0.5, 0.05, Math.cos(u) * 0.5); fallen.rotationQuaternion = pointing(v3(Math.sin(u + 1.4), 0, Math.cos(u + 1.4)), v3(Math.cos(u + 1.4), 0.15, -Math.sin(u + 1.4)));
      } else this.gun?.dispose();
      this.gun = null;
      if (id !== "unarmed") { this.gun = this.models.weapon(w, `gun-${f.id}`); this.gun.parent = this.beast?.body ?? this.tilt; if (this.beast) this.gun.position.copyFrom(this.beast.mount); }
      this.stale = true; this.trunk = "";
    }
    return fallen;
  }
  /** Set down somewhere at once. */
  put(at: B.Vector3): void { this.holder.position.copyFrom(at); this.way = []; this.then = null; this.stale = true; }
  /** As they are now at once: somebody only now seen has been so all along. */
  settle(): void { ({ low: this.low, lie: this.lie, fall: this.fall, aim: this.aim } = this.want); this.stale = true; this.trunk = ""; }
  /** Along these places, quickly enough not to hold the fight up. */
  walk(way: B.Vector3[]): void {
    if (!way.length) return;
    this.way = way;
    this.speed = Math.max(5.5, this.left() / 0.75);
  }
  private left(): number { let d = 0, at = this.holder.position; for (const w of this.way) { d += B.Vector3.Distance(at, w); at = w; } return d; }
  /** How long until they are where they are going, ms. */
  busy(): number { return this.way.length ? (this.left() / this.speed) * 1000 : 0; }
  /** Turn to a place: once they are there, if they are on their way, or `now`, to fire at it. */
  face(at: B.Vector3, now = false): void {
    if (this.way.length && !now) { this.then = at.clone(); return; }
    const d = at.subtract(this.holder.position); if (Math.hypot(d.x, d.z) > 0.1) this.toYaw = Math.atan2(d.x, d.z);
    if (now) this.holder.rotation.y = this.yaw = this.toYaw;
  }
  struck(): void { this.hurt = 1; }
  strike(): void { this.blow = 1; }
  /** The end of their weapon, or their hands. */
  muzzle(): B.Vector3 {
    this.holder.computeWorldMatrix(true); this.tilt.computeWorldMatrix(true);
    if (this.gun) { this.gun.computeWorldMatrix(true); return B.Vector3.TransformCoordinates(v3(0, 0.03, this.models.reach(this.gunId)), this.gun.getWorldMatrix()); }
    return this.chest();
  }
  chest(): B.Vector3 { if (this.beast) return this.holder.position.add(v3(0, this.beast.middle * (this.fall > 0.5 ? 0.4 : 1), 0)); return this.holder.position.add(v3(0, this.fall > 0.5 || this.lie > 0.5 ? 0.25 : this.low > 0.5 ? 0.85 : 1.25, 0)); }
  /** Over their head, for their number. */
  crown(): B.Vector3 { if (this.beast) return this.holder.position.add(v3(0, this.beast.middle * (this.fall > 0.5 ? 0.8 : 1.6) + 0.35, 0)); return this.holder.position.add(v3(0, mix(mix(2.1, 1.75, this.low), 0.75, Math.max(this.lie, this.fall)), 0)); }
  show(on: boolean): void { this.shown = on; this.holder.setEnabled(on); }

  /** Moved on by `dt` seconds: whether anything about them changed. */
  tick(dt: number): boolean {
    if (!this.shown) return false;
    let moving = false;
    if (this.way.length) {
      moving = true;
      let step = this.speed * dt;
      this.walked += step;
      while (step > 0 && this.way.length) {
        const to = this.way[0]!, d = B.Vector3.Distance(this.holder.position, to);
        if (d > 0.02) this.toYaw = Math.atan2(to.x - this.holder.position.x, to.z - this.holder.position.z);
        if (d <= step) { this.holder.position.copyFrom(to); this.way.shift(); step -= d; } else { this.holder.position.addInPlace(to.subtract(this.holder.position).scale(step / d)); step = 0; }
      }
      if (!this.way.length && this.then) { this.face(this.then); this.then = null; }
      this.stale = true;
    }
    const turn = Math.atan2(Math.sin(this.toYaw - this.yaw), Math.cos(this.toYaw - this.yaw));
    if (Math.abs(turn) > 0.01) { this.yaw += turn * Math.min(1, dt * 12); moving = true; }
    this.holder.rotation.y = this.yaw;
    const go = (at: number, to: number, rate: number) => { if (at === to) return at; moving = this.stale = true; const d = to - at; return Math.abs(d) <= rate * dt ? to : at + Math.sign(d) * rate * dt; };
    this.low = go(this.low, this.want.low, 4); this.lie = go(this.lie, this.want.lie, 3); this.fall = go(this.fall, this.want.fall, 2.6); this.aim = go(this.aim, this.want.aim, 4);
    this.hurt = go(this.hurt, 0, 4); this.blow = go(this.blow, 0, 2.8);
    if (this.stale) { this.stale = this.way.length > 0; this.pose(); moving = true; }
    return moving;
  }

  /** Stood at the middle of the world, unturned, to be measured or posed; gives back the way back. */
  private unplaced(): () => void {
    const at = this.holder.position.clone(), yaw = this.holder.rotation.y, tilt = this.tilt.rotation.x, off = this.tilt.position.clone();
    this.holder.position.setAll(0); this.holder.rotation.y = 0; this.tilt.rotation.x = 0; this.tilt.position.setAll(0);
    return () => { this.holder.position.copyFrom(at); this.holder.rotation.y = yaw; this.tilt.rotation.x = tilt; this.tilt.position.copyFrom(off); };
  }

  /** Everything about how they hold themselves now. */
  private pose(): void {
    const fell = this.fall * this.fall, lies = this.lie;
    // Lying forward on their front, or fallen on their back.
    const over = () => { this.tilt.rotation.x = (lies - fell) * Math.PI / 2; this.tilt.position.set(0, 0.13 * Math.max(lies, fell), (fell - lies) * 0.85); };
    if (this.beast) { this.beast.pose(this.walked, this.way.length > 0, fell, this.blow ? 1 - this.blow : 0, this.hurt); return; }
    if (!this.rig) { this.stand.scaling.y = mix(1, 0.7, this.low); this.stand.position.y = 0.88 * this.stand.scaling.y; over(); return; }
    const { fig, bones, rest, open, grip, right, ankle, hip } = this.rig, flying = this.holder.position.y > 0.5, back = this.unplaced(), flat = Math.max(lies, fell), walking = this.way.length > 0 && !flying;
    const bone = (n: string) => bones.get(n)!, place = (n: string) => bone(n).getAbsolutePosition().clone();
    const low = this.low * (1 - flat), lean = (0.1 + 0.42 * low + (walking ? 0.12 : 0)) * (1 - flat) - 0.3 * this.hurt * (1 - flat), swung = this.blow ? 1 - this.blow : -1;
    const drop = low * hip * 0.46 + (walking ? 0.03 : 0.012);
    const trunk = [lean, drop, this.aim, flat, this.blow, this.gunId, this.f.down].join("|");
    const again = trunk !== this.trunk;
    if (again) {
      this.trunk = trunk;
      put(bones, rest);
      fig.root.position.y = -drop;
      fresh(this.holder);
      const up = v3(0, 1, 0), leant = v3(0, Math.cos(lean), Math.sin(lean));
      swing(bone("spine_01"), up, leant);
      fresh(fig.root);
      swing(bone("neck_01"), leant, lies > 0.5 && !this.f.down ? v3(0, 0.55, -0.83) : up);
      fresh(fig.root);
      this.arms(right, lies, fell, swung, open, grip);
    } else fresh(this.holder);
    // The legs: planted, a little apart; one knee down when crouched; or striding.
    const pace = this.walked * 3.6, stride = Math.min(0.42, 0.2 + this.speed * 0.025) * (1 - 0.3 * low);
    for (const side of ["l", "r"] as Side[]) {
      const x = (side === "r" ? right : -right), ahead = side === "l" ? 1 : -1, phase = pace + (ahead > 0 ? 0 : Math.PI);
      const z = flat > 0.5 ? 0.02 : walking ? Math.sin(phase) * stride : mix(0.13, 0.32, low) * ahead, lift = flat > 0.5 ? 0 : walking ? Math.max(0, Math.cos(phase)) * 0.16 : ahead < 0 ? 0.07 * low : 0;
      if (!again) for (const n of [`thigh_${side}`, `calf_${side}`, `foot_${side}`]) bone(n).rotationQuaternion = rest.get(n)!.clone();
      for (const n of [`thigh_${side}`, `calf_${side}`, `foot_${side}`, `ball_${side}`]) bone(n).computeWorldMatrix(true);
      reach(bone(`thigh_${side}`), bone(`calf_${side}`), bone(`foot_${side}`), v3(x * mix(0.13, 0.17, low), ankle + lift - (flat > 0.5 ? drop : 0), z), v3(x * 0.15, 0, 1));
      bone(`ball_${side}`).computeWorldMatrix(true);
      swing(bone(`foot_${side}`), place(`ball_${side}`).subtract(place(`foot_${side}`)), v3(x * 0.15, -0.35 - (walking ? 0.35 * Math.max(0, -Math.sin(phase)) : 0), 1));
    }
    back();
    over();
  }

  /** The arms, and what is in the hands. */
  private arms(right: number, lies: number, fell: number, swung: number, open: Pose, grip: Pose): void {
    const { bones } = this.rig!, w = weaponOf(this.gunId), hold = swung >= 0 ? "blade" : holdOf(w), aim = this.aim;
    const c = bones.get("upperarm_l")!.getAbsolutePosition().add(bones.get("upperarm_r")!.getAbsolutePosition()).scale(0.5);
    /** A place from the middle of the shoulders: across toward the right hand, up, ahead. */
    const at = (x: number, y: number, z: number) => c.add(v3(x * right, y, z)), way = (x: number, y: number, z: number) => v3(x * right, y, z);
    const lay = (side: Side, wrist: B.Vector3, elbow: B.Vector3, along: B.Vector3, palm: B.Vector3) => layHand(bones, side, wrist, elbow, along, palm, GRIP, open, grip);
    const blend = (a: B.Vector3, b: B.Vector3, t: number) => B.Vector3.Lerp(a, b, t);
    let r: B.Vector3, l: B.Vector3, dir = way(0, 0, 1), up = v3(0, 1, 0);
    if (fell > 0.4) {
      lay("r", at(0.5, -0.32, -0.04), way(0.6, -0.4, -0.3), way(0.5, -0.8, 0.1), way(0, 0, 1)); lay("l", at(-0.42, -0.45, -0.02), way(-0.6, -0.3, -0.3), way(-0.4, -0.9, 0.1), way(0, 0, 1));
      if (this.gun) { this.gun.position.copyFrom(at(0.72, -0.75, -0.06)); this.gun.rotationQuaternion = pointing(way(0.5, 0.85, 0), way(1, -0.6, 0)); }
      return;
    }
    if (this.f.down === "yielded") { lay("r", at(0.14, 0.16, -0.05), way(1, 0.1, 0.1), way(-0.8, 0.5, -0.2), way(0, 0, 1)); lay("l", at(-0.14, 0.16, -0.05), way(-1, 0.1, 0.1), way(0.8, 0.5, -0.2), way(0, 0, 1)); return; }
    if (lies > 0.5) {
      // Along the floor ahead of them, which is up along their body.
      r = at(0.12, 0.2, 0.06); l = at(-0.06, 0.42, 0.06); dir = v3(0, 1, 0); up = v3(0, 0, -1);
      lay("r", r, way(1, -0.2, 0.3), way(0, 1, 0), way(-1, 0, 0)); lay("l", l, way(-1, 0, 0.3), way(0.3, 1, 0), way(0, 0, -1));
    } else if (hold === "long") {
      r = blend(at(0.17, -0.4, 0.2), at(0.1, -0.15, 0.24), aim); l = blend(at(-0.07, -0.42, 0.42), at(-0.04, -0.13, 0.5), aim);
      dir = blend(way(-0.55, -0.1, 0.8), way(0, 0, 1), aim);
      lay("r", r, way(0.7, -1, -0.2), dir.add(v3(0, -0.35, 0)), way(-1, 0, 0)); lay("l", l, way(-0.5, -1, 0), dir.add(way(0.4, 0.1, 0)), v3(0, 1, 0));
    } else if (hold === "pistol") {
      r = blend(at(0.22, -0.52, 0.12), at(0.03, -0.08, 0.5), aim); l = blend(at(-0.22, -0.55, 0.06), at(-0.04, -0.11, 0.47), aim); dir = blend(way(0, -0.95, 0.3), way(0, 0, 1), aim);
      up = blend(way(0, 0.3, 0.95), v3(0, 1, 0), aim);
      lay("r", r, way(0.6, -1, -0.4), dir, way(-1, 0, 0)); lay("l", l, way(-0.6, -1, -0.4), blend(way(0, -1, 0.1), way(0.3, 0, 1), aim), way(1, 0, 0));
    } else {
      // A blade, or fists: on guard, and across in a blow.
      const s = swung < 0 ? 0 : Math.sin(Math.min(1, swung * 1.6) * Math.PI), cut = swung < 0 ? 0 : Math.min(1, swung * 2);
      r = blend(blend(at(0.24, -0.5, 0.14), at(0.24, -0.22, 0.32), aim), blend(at(0.34, 0.22, 0.1), at(-0.12, -0.18, 0.62), cut), s); l = blend(at(-0.22, -0.52, 0.08), at(-0.14, -0.2, 0.34), aim);
      dir = blend(blend(way(0, -0.6, 0.6), way(-0.1, 0.8, 0.55), aim), blend(way(0.3, 1, -0.2), way(-0.7, -0.1, 0.9), cut), s); up = way(0, 0.4, -0.9);
      lay("r", r, way(0.7, -1, -0.2), blend(way(0, -0.9, 0.4), way(-0.1, 0.1, 1), aim), way(-1, 0, 0)); lay("l", l, way(-0.7, -1, -0.2), blend(way(0, -1, 0.2), way(0.2, 0.3, 0.9), aim), way(1, 0, 0));
    }
    if (!this.gun) return;
    // Held in the right hand, a palm's length past the wrist.
    const palm = this.rig!.bones.get("middle_01_r")!; palm.computeWorldMatrix(true);
    this.gun.position.copyFrom(B.Vector3.Lerp(r, palm.getAbsolutePosition(), 0.75));
    this.gun.rotationQuaternion = pointing(dir, up);
  }

  /** What casts their shadow. */
  meshes(): B.AbstractMesh[] { return [...(this.beast?.meshes ?? []), ...(this.rig?.fig.meshes ?? []), ...(this.helmet ? [this.helmet] : []), ...this.trim]; }

  dispose(): void {
    this.gone = true;
    // The helmet and the weapon wear shared materials: gone before the figure takes its own with it.
    for (const m of this.trim) m.dispose();
    this.helmet?.dispose(); this.gun?.dispose();
    this.rig?.fig.dispose(); this.rig = null;
    this.stand.dispose(); this.holder.dispose();
  }
}
