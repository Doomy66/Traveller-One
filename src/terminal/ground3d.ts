/**
 * A fight on foot in three dimensions (the user's, 25 December 2026): the same deck or base as the view from above
 * (groundview.ts, which owns the fight and hands this what our side can see), cut away at the walls' waists, with the
 * crew's own figures on it, and the shots and blasts of ship combat (ui/blasts.ts).
 *
 * One canvas and engine for the session, made the first time it is asked for. Frames are drawn only while something
 * moves, so nothing runs while the player thinks; and nothing is read back off the graphics card: the floor's picture is
 * painted on a canvas kept in ordinary memory and sent across when it changes.
 */
import * as B from "@babylonjs/core";
import { Figures } from "../ui/figure";
import { buildBlasts } from "../ui/blasts";
import { glowMat, pbrMat, ringMesh, softDot } from "../ui/make";
import { hullOf, ShipModels, type ShipBody } from "../ui/shipmodels";
import { inAir, METRES, under, WALL, type Field } from "../shared/ground/field";
import { inCloud, unaware, type Fight, type Fighter } from "../shared/ground/fight";
import { waysFrom, wayTo } from "../shared/ground/sight";
import { mixedUnit } from "../shared/seeded";
import { readSettings } from "../shared/settings";
import { readShipChoice, SHIP } from "../shared/ship";
import { Actor } from "./groundpeople";
import { kindOf, Models, type Kind } from "./groundthings";
import { doneBy, drawBlip, drawTrace, edgesOn, missedBy, type Mark, type Scar, type Shown, type Trace } from "./groundfx";

/** What there is to show, as our side knows it. */
export interface Stage {
  /** The fight it is of: another begins afresh. */
  key: object; field: Field; s: Fight; /** The doors open as ours last saw them. */ open: Readonly<Record<number, true>>; level: number; lit: ReadonlySet<number>; people: Mark[];
  /** The squares we know, all there is to draw; the way to the square pointed at; and what shots have left in the walls. */
  known: ReadonlySet<number>; trace: Trace | null; pits: readonly Scar[];
  /** Whom to keep in view. */
  eye: string | null;
  /** The floor and its marks: `k` pixels to a square, its corner at (x, y). */
  paint(c: CanvasRenderingContext2D, at: { x: number; y: number; k: number }): void;
}
interface Hooks { click(square: number): void; /** The tip for a square, "" for none. */ tip(square: number): string; /** The pointer over a square, or -1. */ over(square: number): void; /** The wheel has moved the camera in or out. */ zoomed(): void }

const M = METRES;
/** The walls' height as built, cut away so the deck can be seen into, and the least and most the slider makes it, as the Ship Designer's does (the user's, 26 December 2026); and how high somebody on a grav belt is shown: not to scale, or they would be past the eye. */
export const WALL_HIGH = 1.25, WALL_LEAST = 0.15, WALL_MOST = 2.8;
/** The closest the camera comes, short of a close-up, m. */
const NEAREST = 5;
const ALOFT = 5;
/** How long the camera takes to go in for a close-up, and to come back out, ms. */
const CLOSE_IN = 520, CLOSE_OUT = 450;
/** The four sides of a square, and the quarter turn that puts a thing's back to each. */
const BACKS = [[0, -1, 0], [1, 0, 1], [0, 1, 2], [-1, 0, 3]] as const;
/** A shot that has got where it was going: a bolt or a rocket has a material of its own to go with it. */
function spent(m: B.Mesh): void { const mat = m.material; m.dispose(); if (mat?.name === "shot") mat.dispose(); }
const DIM = 0.26, NONE = new B.Color4(0.008, 0.016, 0.03, 1);
const lin = (hex: string) => B.Color3.FromHexString(hex).toLinearSpace();
const CAP = lin("#a9c9dc"), SIDE = lin("#5d6b78"), DOOR = { door: lin("#ffc96b"), iris: lin("#7dffb0"), locked: lin("#ff6b6b") };
const FIRE = new B.Color3(1, 0.8, 0.42), BEAM = { ours: new B.Color3(0.55, 0.8, 1), theirs: new B.Color3(1, 0.3, 0.15) }, STUN = new B.Color3(0.72, 0.55, 1), PLASMA = new B.Color3(0.4, 1, 0.65);

/** Boxes and copies drawn together: where each is, and its colour. */
class Many {
  private at: number[] = []; private colours: number[] = [];
  constructor(readonly mesh: B.Mesh) { mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.setEnabled(false); }
  clear(): this { this.at = []; this.colours = []; return this; }
  add(x: number, y: number, z: number, w: number, h: number, d: number, c: B.Color3, light = 1, turn = 0): this {
    const cos = Math.cos(turn), sin = Math.sin(turn);
    this.at.push(w * cos, 0, -w * sin, 0, 0, h, 0, 0, d * sin, 0, d * cos, 0, x, y, z, 1);
    this.colours.push(c.r * light, c.g * light, c.b * light, 1);
    return this;
  }
  done(): void {
    const n = this.at.length / 16;
    this.mesh.setEnabled(n > 0);
    if (!n) return;
    this.mesh.thinInstanceSetBuffer("matrix", new Float32Array(this.at), 16, false);
    this.mesh.thinInstanceSetBuffer("color", new Float32Array(this.colours), 4, false);
  }
}

export class Ground3d {
  readonly canvas = document.createElement("canvas");
  private engine: B.Engine; private scene: B.Scene; private cam: B.ArcRotateCamera;
  private models: Models; private figures: Figures; private ships: ShipModels;
  private walls: Many; private caps: Many; private leaves: Many; private things = new Map<Kind, Many>(); private reached: Many; private aim: Many; private rings: Many; private shadows: Many;
  private floor: B.Mesh; private floorMat: B.PBRMaterial; private picture: HTMLCanvasElement; private texture: B.DynamicTexture | null = null;
  private hover: B.Mesh; private flash: B.PointLight; private flashed = 0;
  private shade: B.ShadowGenerator | null = null; private blasts: ReturnType<typeof buildBlasts>; private puff: B.StandardMaterial; private smoke: B.Mesh[] = []; private smoked = "";
  private actors = new Map<string, Actor>(); private dressing: Promise<unknown> = Promise.resolve();
  private stage: Stage | null = null; private box = { x0: 0, y0: 0, w: 1, h: 1, k: 32 };
  /** Each door's edges, how far open it is, and how far it is going. */
  private doors = new Map<number, number>();
  private ship: ShipBody | null = null; private shipKey = "";
  private todo: { at: number; run: () => void }[] = [];
  private flying: { mesh: B.Mesh; from: B.Vector3; to: B.Vector3; start: number; ms: number; arc: number }[] = [];
  /** Weapons dropped, and the level each lies on. */
  private litter: { mesh: B.AbstractMesh; level: number; whose: string }[] = [];
  private pits: Many;
  /** The camera in behind whoever is firing: where it looks from and at, where it was, and until when. */
  private close: { from: B.Vector3; to: B.Vector3; wasFrom: B.Vector3; wasTo: B.Vector3; start: number; until: number } | null = null;
  private until = 0; private running = false; private last = 0;
  private eye: string | null = null; private eased = false;

  constructor(private over: HTMLCanvasElement, private hooks: Hooks) {
    this.canvas.className = "ground-3d";
    this.engine = new B.Engine(this.canvas, true, { alpha: false, stencil: false, preserveDrawingBuffer: false }, false);
    this.engine.setHardwareScalingLevel(1 / Math.min(1.5, devicePixelRatio));
    const scene = this.scene = new B.Scene(this.engine);
    scene.clearColor = NONE; scene.skipPointerMovePicking = scene.skipPointerDownPicking = scene.skipPointerUpPicking = true;
    scene.imageProcessingConfiguration.toneMappingEnabled = true; scene.imageProcessingConfiguration.exposure = 1.15;
    const key = new B.DirectionalLight("key", new B.Vector3(0.45, -1, 0.55), scene); key.intensity = 2.3; key.diffuse = new B.Color3(1, 0.96, 0.9);
    const fill = new B.DirectionalLight("fill", new B.Vector3(-0.7, -0.35, -0.5), scene); fill.intensity = 0.7; fill.diffuse = new B.Color3(0.6, 0.78, 1);
    const sky = new B.HemisphericLight("sky", new B.Vector3(0, 1, 0), scene); sky.intensity = 0.75; sky.groundColor = new B.Color3(0.2, 0.22, 0.28);
    this.flash = new B.PointLight("flash", B.Vector3.Zero(), scene); this.flash.intensity = 0; this.flash.range = 22; this.flash.diffuse = new B.Color3(1, 0.72, 0.4);
    this.cam = new B.ArcRotateCamera("cam", -Math.PI / 2 - 0.45, 0.82, 21, B.Vector3.Zero(), scene);
    this.cam.fov = 0.7; this.cam.minZ = 0.3; this.cam.maxZ = 400;
    this.models = new Models(scene); this.figures = new Figures(scene); this.ships = new ShipModels(scene);
    const box = (name: string, mat: B.Material) => { const m = B.MeshBuilder.CreateBox(name, { size: 1 }, scene); m.material = mat; return new Many(m); };
    const plate = pbrMat(scene, "groundWall", [1, 1, 1], 0.1, 0.55, 0), bright = glowMat(scene, "groundCap", [0.75, 0.75, 0.75]);
    this.walls = box("walls", plate); this.caps = box("caps", bright); this.leaves = box("doors", plate); this.pits = box("pits", pbrMat(scene, "groundPit", [1, 1, 1], 0, 0.9, 0));
    this.floorMat = pbrMat(scene, "groundFloor", [1, 1, 1], 0, 0.8, 0);
    // Nothing where there is no floor; and no shine, which showed the dark squares grey.
    this.floorMat.useAlphaFromAlbedoTexture = true; this.floorMat.transparencyMode = B.PBRMaterial.PBRMATERIAL_ALPHATEST; this.floorMat.alphaCutOff = 0.5; this.floorMat.metallicF0Factor = 0;
    this.floor = B.MeshBuilder.CreateGround("floor", { width: 1, height: 1 }, scene); this.floor.material = this.floorMat; this.floor.isPickable = false; this.floor.setEnabled(false);
    this.picture = document.createElement("canvas"); this.picture.getContext("2d", { willReadFrequently: true });
    const flat = (name: string, mat: B.StandardMaterial) => { const m = B.MeshBuilder.CreateGround(name, { width: 1, height: 1 }, scene); m.material = mat; m.isPickable = false; return m; };
    const soft = softDot(scene, "groundSoft", 64, [[0, 0.75], [0.55, 0.4], [1, 0]]);
    const dark = glowMat(scene, "groundShadow", [0, 0, 0]); dark.opacityTexture = soft; this.shadows = new Many(flat("shadows", dark));
    const round = ringMesh(scene, "ring", 1, 0.09, 32, 6); round.material = glowMat(scene, "groundRing", [1, 1, 1]); this.rings = new Many(round);
    const fire = glowMat(scene, "groundReached", [1, 0.5, 0.16]); fire.alphaMode = B.Constants.ALPHA_ADD; fire.alpha = 0; this.reached = new Many(flat("reached", fire));
    const here = glowMat(scene, "groundAimed", [1, 0.55, 0.24]); here.alpha = 0.34; this.aim = new Many(flat("aimed", here));
    const lit = glowMat(scene, "groundHover", [0.6, 0.9, 1]); lit.alpha = 0.22; this.hover = flat("hover", lit); this.hover.scaling.set(M * 0.94, 1, M * 0.94); this.hover.setEnabled(false);
    this.puff = glowMat(scene, "groundPuff", [0.62, 0.66, 0.7]); this.puff.opacityTexture = soft; this.puff.alpha = 0.8;
    this.blasts = buildBlasts(scene, () => {}, true);
    // Shadows from the key light, unless the graphics are set low.
    if (readSettings().quality !== "low") {
      key.position.set(-20, 40, -25); key.autoUpdateExtends = false; key.shadowMinZ = 1; key.shadowMaxZ = 120;
      const g = this.shade = new B.ShadowGenerator(1536, key);
      g.usePercentageCloserFiltering = true; g.filteringQuality = B.ShadowGenerator.QUALITY_LOW; g.bias = 0.004; g.normalBias = 0.02;
      this.floor.receiveShadows = true; this.walls.mesh.receiveShadows = true;
      for (const m of [this.walls.mesh, this.leaves.mesh]) g.addShadowCaster(m, false);
    }
    this.controls();
    if (import.meta.env.DEV) (window as unknown as { __ground3d: unknown }).__ground3d = this;
  }

  // ---- What it is given ----

  /** The walls and doors as high as this, m: what is built is stretched, so it follows a slider. */
  wallHeight(high: number): void {
    const k = high / WALL_HIGH;
    this.walls.mesh.scaling.y = this.leaves.mesh.scaling.y = k; this.caps.mesh.position.y = high - WALL_HIGH;
    // The marks shots have left stay on the wall.
    this.pits.mesh.scaling.y = Math.min(1, k);
    this.wake(80);
  }

  /** Show the fight as it now stands; people walk to where they have gone. */
  show(st: Stage): void {
    const was = this.stage, fresh = !was || was.key !== st.key, moved = fresh || was.level !== st.level;
    if (fresh) this.empty();
    this.stage = st;
    if (moved) { this.lay(); this.doors.clear(); }
    this.colour();
    this.people(st, was, moved);
    if (st.eye && (st.eye !== this.eye || moved)) { this.eye = st.eye; this.eased = true; }
    if (moved) { const a = this.eye ? this.actors.get(this.eye) : undefined; if (a?.shown) this.cam.target.copyFrom(this.aimAt(a)); else this.cam.target.set((this.box.x0 + this.box.w / 2) * M, 0, -(this.box.y0 + this.box.h / 2) * M); }
    this.clouds();
    this.pits.clear();
    for (const p of st.pits) { const [nx, ny] = p.wall!, u = mixedUnit(`${p.x}|${p.y}`), size = p.burn ? 0.2 : 0.09, y = 0.62 + u * 0.5; this.pits.add(p.x * M + nx * 0.063, y, -p.y * M - ny * 0.063, nx ? 0.012 : size, size, ny ? 0.012 : size, lin(p.burn ? "#120c09" : "#050506")); if (!p.burn) this.pits.add(p.x * M + nx * 0.061, y, -p.y * M - ny * 0.061, nx ? 0.01 : size * 1.7, size * 1.7, ny ? 0.01 : size * 1.7, lin("#9aa3aa")); }
    this.pits.done();
    for (const l of this.litter) l.mesh.setEnabled(l.level === st.level);
    this.wake(80);
  }
  /** The squares a grenade would reach, thrown where the pointer is. */
  aimed(at: readonly number[]): void {
    if (!this.stage) return;
    this.aim.clear();
    for (const i of at) this.aim.add(this.x(i), 0.05, this.z(i), M, 1, M, B.Color3.White());
    this.aim.done(); this.wake(0);
  }
  /** The way to the square pointed at, or none. */
  trace(t: Trace | null): void { if (this.stage) { this.stage.trace = t; this.wake(0); } }
  /**
   * The camera taken in behind whoever fires, for a big shot: one that fells somebody or goes off, a plasma bolt, or full
   * auto. How long the shot should wait for it, ms; 0 if it stays where it is.
   */
  closeUp(list: readonly Shown[], felled: boolean): number {
    const st = this.stage, x = list.find((s) => s.how !== "blast" && s.how !== "blow"), by = x && this.actors.get(x.by);
    // Full auto comes as several bursts (fight.ts shotFx): what one of them fired in all.
    const rounds = list.reduce((n, s) => n + (s.by === x?.by && s.how === "slug" ? s.rounds ?? 1 : 0), 0);
    if (!st || !x || !by?.shown || x.unseen || !this.canvas.isConnected || !(felled || list.some((s) => s.how === "blast" || s.how === "plasma" || (s.rounds ?? 1) >= 6) || rounds >= 6)) return 0;
    const on = inAir(st.field, x.to) ? st.field.sky!.over : st.field.squares[x.to]!.level, at = by.holder.position, to = this.place(x.to).add(new B.Vector3(0, 0.9, 0)), dir = new B.Vector3(to.x - at.x, 0, to.z - at.z), far = dir.length();
    if (on !== st.level || far < 2.5) return 0;
    dir.scaleInPlace(1 / far);
    const eye = at.add(dir.scale(-2.5)).add(new B.Vector3(dir.z, 0, -dir.x).scale(0.85)); eye.y = at.y + by.crown().y - at.y + 0.35;
    const c = this.close, now = performance.now();
    this.close = { from: eye, to, wasFrom: c?.wasFrom ?? this.cam.position.clone(), wasTo: c?.wasTo ?? this.cam.target.clone(), start: now, until: now + CLOSE_IN + doneBy(list) - now + 850 };
    return CLOSE_IN;
  }
  /** The camera put to look from one place at another. */
  private look(from: B.Vector3, at: B.Vector3): void { const d = from.subtract(at), r = Math.max(0.5, d.length()); this.cam.target.copyFrom(at); this.cam.radius = r; this.cam.beta = Math.acos(Math.max(-1, Math.min(1, d.y / r))); this.cam.alpha = Math.atan2(d.z, d.x); }
  /** Back where it was, at once. */
  private leaveClose(): void { const c = this.close; if (!c) return; this.close = null; this.cam.lowerRadiusLimit = NEAREST; this.look(c.wasFrom, c.wasTo); }
  /** How far in the camera is, from as far out as it goes (0) to as close (1), evenly in log space: where it goes back to, in a close-up. */
  zoomed(): number { const far = this.cam.upperRadiusLimit!, c = this.close, r = c ? c.wasFrom.subtract(c.wasTo).length() : this.cam.radius; return Math.log(far / r) / Math.log(far / NEAREST); }
  zoomTo(share: number): void { this.leaveClose(); const far = this.cam.upperRadiusLimit!; this.cam.radius = far * (NEAREST / far) ** share; this.wake(0); }
  /** Shots and blasts, each at its time. */
  fire(list: readonly Shown[]): void { for (const x of list) this.todo.push({ at: x.start, run: () => this.let(x) }); this.wake(80); }
  /** How long until nobody is still on their way, ms. */
  busy(): number { return Math.max(0, this.close ? this.close.until + CLOSE_OUT - performance.now() : 0, ...[...this.actors.values()].filter((a) => a.shown).map((a) => a.busy())); }
  /** The canvas laid out at another size, or put back on the page. */
  resize(): void { if (this.canvas.clientWidth) { this.engine.resize(); this.wake(80); } }
  /** The fight is off the screen for good. */
  empty(): void {
    for (const a of this.actors.values()) { for (const m of a.meshes()) this.shade?.removeShadowCaster(m, false); a.dispose(); }
    for (const l of this.litter.splice(0)) l.mesh.dispose();
    this.leaveClose();
    this.actors.clear(); this.todo = []; this.stage = null; this.eye = null; this.smoked = "";
    for (const f of this.flying.splice(0)) spent(f.mesh);
    for (const m of this.smoke.splice(0)) m.dispose();
    for (const m of this.ship?.meshes ?? []) this.shade?.removeShadowCaster(m, false);
    this.ship?.dispose(); this.ship = null; this.shipKey = "";
  }

  // ---- The ground ----

  private x(i: number): number { return (this.stage!.field.squares[i]!.x + 0.5) * M; }
  private z(i: number): number { return -(this.stage!.field.squares[i]!.y + 0.5) * M; }
  /** The middle of a square's floor, or a place in the air over it. */
  private place(i: number): B.Vector3 { return new B.Vector3(this.x(i), inAir(this.stage!.field, i) ? ALOFT : 0, this.z(i)); }

  /** The level's floor measured out, and what never changes on it. */
  private lay(): void {
    const { field, level } = this.stage!, here = field.squares.filter((s) => s.level === level);
    const xs = here.map((s) => s.x), ys = here.map((s) => s.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1;
    const k = Math.min(40, Math.floor(2048 / Math.max(w, h)));
    this.box = { x0, y0, w, h, k };
    this.floor.scaling.set(w * M, 1, h * M); this.floor.position.set((x0 + w / 2) * M, 0, -(y0 + h / 2) * M); this.floor.setEnabled(true);
    this.cam.upperRadiusLimit = Math.max(30, Math.max(w, h) * M * 1.3); this.cam.lowerRadiusLimit = NEAREST;
    this.cam.radius = Math.min(this.cam.radius, this.cam.upperRadiusLimit);
    if (this.picture.width !== w * k || this.picture.height !== h * k || !this.texture) {
      this.picture.width = w * k; this.picture.height = h * k;
      this.texture?.dispose();
      this.texture = new B.DynamicTexture("groundFloor", this.picture, this.scene, true);
      this.texture.hasAlpha = true; this.texture.anisotropicFilteringLevel = 4; this.texture.wrapU = this.texture.wrapV = B.Texture.CLAMP_ADDRESSMODE;
      this.floorMat.albedoTexture = this.texture;
    }
    this.berth();
  }

  /** The floor painted, and everything on it as light as it is seen. */
  private colour(): void {
    const { field, level, lit, known } = this.stage!, { x0, y0, k } = this.box, light = (i: number) => (i >= 0 && lit.has(i) ? 1 : DIM);
    const c = this.picture.getContext("2d")!;
    c.clearRect(0, 0, this.picture.width, this.picture.height);
    this.stage!.paint(c, { x: -x0 * k, y: -y0 * k, k });
    // The walls' own shade along their feet, so they stand on the floor.
    const edges = edgesOn(field, level), shade = (x: number, y: number, w: number, h: number, dx: number, dy: number) => { const g = c.createLinearGradient(x + (dx < 0 ? w : 0), y + (dy < 0 ? h : 0), x + (dx < 0 ? 0 : dx > 0 ? w : 0), y + (dy < 0 ? 0 : dy > 0 ? h : 0)); g.addColorStop(0, "rgba(0, 0, 0, 0.5)"); g.addColorStop(1, "rgba(0, 0, 0, 0)"); c.fillStyle = g; c.fillRect(x, y, w, h); };
    this.walls.clear(); this.caps.clear();
    for (const e of edges) {
      if (e.what !== WALL || !(known.has(e.a) || known.has(e.b)) || (e.b < 0 && field.rooms[field.squares[e.a]!.room]!.open)) continue;
      const px = (e.x0 - x0) * k, py = (e.y0 - y0) * k, l = Math.max(light(e.a), light(e.b)), along = e.x0 !== e.x1, d = k * 0.38;
      for (const i of [e.a, e.b]) { if (i < 0 || !known.has(i)) continue; const q = field.squares[i]!; if (along) shade(px, q.y < e.y0 ? py - d : py, k, d, 0, q.y < e.y0 ? -1 : 1); else shade(q.x < e.x0 ? px - d : px, py, d, k, q.x < e.x0 ? -1 : 1, 0); }
      const x = ((e.x0 + e.x1) / 2) * M, z = -((e.y0 + e.y1) / 2) * M, w = along ? M + 0.12 : 0.12, t = along ? 0.12 : M + 0.12;
      this.walls.add(x, WALL_HIGH / 2, z, w, WALL_HIGH, t, SIDE, l); this.caps.add(x, WALL_HIGH + 0.02, z, w, 0.04, t, CAP, l);
    }
    this.walls.done(); this.caps.done();
    this.texture!.update(true);
    this.hang(edges);
    for (const m of this.things.values()) m.clear();
    for (const q of field.squares) {
      const kind = q.level === level && q.thing && known.has(q.i) ? kindOf(q.thing, field.rooms[q.room]!.kind, mixedUnit(`${field.name}|${q.i}|kind`)) : null;
      if (!kind) continue;
      // Its back to a wall, if it stands by one.
      const wall = BACKS.find(([dx, dy]) => { const j = field.at(q.level, q.x + dx, q.y + dy); return (j < 0 || field.between(q.i, j) === WALL) && !field.rooms[q.room]!.open; });
      let m = this.things.get(kind);
      if (!m) { const mesh = this.models.model(kind).clone(`things-${kind}`, null)!; mesh.material = this.models.paint; this.things.set(kind, m = new Many(mesh)); mesh.receiveShadows = true; this.shade?.addShadowCaster(mesh, false); }
      const u = mixedUnit(`${field.name}|${q.i}`), stone = kind === "rock" || kind === "crag", big = stone ? 0.8 + u * 0.4 : 1;
      m.add((q.x + 0.5) * M, 0, -(q.y + 0.5) * M, big, big, big, B.Color3.White(), light(q.i), stone || kind === "tree" ? u * 6.28 : (q.thing!.turn ?? (wall ? wall[2] : Math.floor(u * 4))) * (Math.PI / 2));
    }
    for (const m of this.things.values()) m.done();
  }

  /** The doors, as far open as they have got: two leaves, drawn back into their jambs. */
  private hang(edges = edgesOn(this.stage!.field, this.stage!.level)): void {
    const { field, lit, known, s } = this.stage!;
    this.leaves.clear();
    for (const e of edges) {
      if (e.what < 0 || !(known.has(e.a) || known.has(e.b))) continue;
      const d = field.doors[e.what]!, ajar = this.doors.get(d.id) ?? (this.stage!.open[d.id] ? 1 : 0), along = e.x0 !== e.x1, l = lit.has(e.a) || (e.b >= 0 && lit.has(e.b)) ? 1 : DIM + 0.14, c = s.locked[d.id] ? DOOR.locked : d.iris ? DOOR.iris : DOOR.door;
      this.doors.set(d.id, ajar);
      const x = ((e.x0 + e.x1) / 2) * M, z = -((e.y0 + e.y1) / 2) * M, wide = M / 2 * (1 - 0.84 * ajar), out = (M - wide) / 2;
      for (const side of [-1, 1]) {
        const [ox, oz] = along ? [side * out, 0] : [0, side * out], [jx, jz] = along ? [side * (M / 2 - 0.05), 0] : [0, side * (M / 2 - 0.05)];
        this.leaves.add(x + ox, WALL_HIGH * 0.47, z + oz, along ? wide - 0.02 : 0.07, WALL_HIGH * 0.94, along ? 0.07 : wide - 0.02, c, l * 0.42);
        this.leaves.add(x + jx, WALL_HIGH / 2 + 0.05, z + jz, 0.13, WALL_HIGH + 0.1, 0.13, c, l * 0.9);
      }
    }
    this.leaves.done();
  }

  /** Our own ship on their field, if she stands on this level. */
  private berth(): void {
    const { field, level } = this.stage!, her = field.squares.filter((q) => q.level === level && q.thing?.what === "the ship"), key = her.length ? SHIP.type : "";
    if (this.ship) this.ship.root.setEnabled(!!her.length);
    if (!her.length || this.shipKey === key) return;
    this.shipKey = key;
    const x0 = Math.min(...her.map((q) => q.x)), x1 = Math.max(...her.map((q) => q.x)) + 1, y0 = Math.min(...her.map((q) => q.y)), y1 = Math.max(...her.map((q) => q.y)) + 1, stage = this.stage!;
    const { model, plan } = hullOf(SHIP.type, readShipChoice().design);
    void this.ships.make(model ?? "FreeTrader", (x1 - x0) * M, "berthed", plan).then((body) => {
      if (this.stage?.key !== stage.key) { body.dispose(); return; }
      // As big as the squares she stands on, her nose to the base.
      const s = Math.min(((x1 - x0) * M) / body.size.z, ((y1 - y0) * M) / body.size.x);
      body.root.scaling.setAll(s); body.root.rotation.y = Math.PI / 2; body.root.position.set(((x0 + x1) / 2) * M, 0, -((y0 + y1) / 2) * M);
      for (const m of body.meshes) if (m.material instanceof B.PBRMaterial) { m.material.metallic = Math.min(0.15, m.material.metallic ?? 0); m.material.environmentIntensity = 0; m.material.directIntensity = 0.32; }
      for (const m of body.meshes) this.shade?.addShadowCaster(m, false);
      this.ship = body; body.root.setEnabled(this.stage.level === level);
      this.wake(200);
    }).catch((err: unknown) => console.warn("[ground] our ship on the field", err));
  }

  private clouds(): void {
    const { s, field, level } = this.stage!, here = s.clouds.filter((c) => field.squares[c.at]!.level === level), key = `${level}|${here.map((c) => `${c.at}${c.kind}`).join()}|${here.length ? Object.keys(s.open).join() : ""}`;
    if (key === this.smoked) return;
    this.smoked = key;
    for (const m of this.smoke.splice(0)) m.dispose();
    for (const c of here) for (let n = 0, within = field.squares.filter((q) => inCloud({ field, s }, c, q.i)); n < 14; n++) {
      const u = (t: string) => mixedUnit(`${c.at}|${n}|${t}`), q = within[Math.floor(u("a") * within.length)]!.i, m = B.MeshBuilder.CreatePlane("puff", { size: Math.min(c.radius, 1.5 + Math.sqrt(within.length) * 0.6) * (0.7 + u("s") * 0.6) }, this.scene);
      m.material = this.puff; m.isPickable = false; m.billboardMode = B.Mesh.BILLBOARDMODE_ALL; m.position.set(this.x(q) + u("x") - 0.5, 0.6 + u("y") * 1.4, this.z(q) + u("r") - 0.5);
      this.smoke.push(m);
    }
  }

  // ---- The people ----

  private people(st: Stage, was: Stage | null, moved: boolean): void {
    const { field, s } = st, seen = new Map(st.people.filter((p) => !p.hollow).map((p) => [p.f.id, p]));
    for (const [id, a] of this.actors) if (!seen.has(id) && a.shown) a.show(false);
    const fresh = new Set<string>();
    for (const p of seen.values()) {
      let a = this.actors.get(p.f.id);
      const on = (inAir(field, p.at) ? field.sky!.over : field.squares[p.at]!.level) === st.level, from = moved ? undefined : was?.people.find((x) => x.f.id === p.f.id && !x.hollow)?.at;
      if (!a?.shown || from === undefined) fresh.add(p.f.id);
      if (!a) {
        a = this.enter(p.f, p.at, p.band);
      } else if (!a.shown || from === undefined) a.put(this.place(p.at));
      else if (from !== p.at) {
        const steps = inAir(field, p.at) || inAir(field, from) ? [] : wayTo(waysFrom(field, s, from, { to: p.at, through: true, most: 60 }), p.at).map((x) => x.to);
        a.walk(steps.length && steps.every((i) => field.squares[i]!.level === st.level) ? steps.map((i) => this.place(i)) : [this.place(p.at)]);
      }
      a.show(on);
    }
    // Everybody else made ready out of sight, so nothing is held up when one comes into it.
    for (const f of s.fighters) if (!this.actors.has(f.id) && f.down !== "gone") this.enter(f, f.at).show(false);
    // Weapons up, and facing whoever is nearest, while there is an enemy to be seen.
    for (const p of seen.values()) {
      const a = this.actors.get(p.f.id)!, foes = [...seen.values()].filter((q) => q.f.team !== p.f.team && !q.f.down), d = (q: Mark) => B.Vector3.Distance(this.place(q.at), this.place(p.at)), near = foes.sort((x, y) => d(x) - d(y))[0];
      const fallen = a.set(p.f, !!near && !s.quiet && !unaware(s, p.f), this.place(p.at), !!(s.quiet ?? s.calm)?.asleep.includes(p.f.id));
      if (fresh.has(p.f.id)) a.settle();
      // Somebody brought round has theirs back.
      if (fallen) this.litter.push({ mesh: fallen, level: inAir(field, p.at) ? field.sky!.over : field.squares[p.at]!.level, whose: p.f.id });
      else if (!p.f.down && p.f.hand >= 0) this.litter = this.litter.filter((l) => { if (l.whose === p.f.id) l.mesh.dispose(); return l.whose !== p.f.id; });
      if (near && !p.f.down) a.face(this.place(near.at));
    }
  }

  /** Somebody new, dressed as there is time: one at a time, with a breath between those nobody has seen, so the fight isn't held up. */
  private enter(f: Fighter, at: number, band?: string): Actor {
    const one = new Actor(this.scene, this.models, f, this.place(at), band);
    this.actors.set(f.id, one);
    this.dressing = this.dressing.then(async () => {
      // The fight they were in is off the screen: no need to wait for them, nor to make them.
      if (one.gone) return;
      if (!one.shown) await new Promise((done) => setTimeout(done, 250));
      await one.dress(this.figures);
      for (const m of one.meshes()) this.shade?.addShadowCaster(m, false);
      if (one.shown) this.wake(120);
    }).catch((err: unknown) => console.warn("[ground] a figure", err));
    return one;
  }

  // ---- Shots and blasts ----

  private light(at: B.Vector3, power: number): void { this.flash.position.copyFrom(at); this.flashed = power; }
  private let(x: Shown): void {
    const st = this.stage;
    if (!st) return;
    const level = (i: number) => (inAir(st.field, i) ? st.field.sky!.over : st.field.squares[i]!.level);
    if (level(x.to) !== st.level) return;
    const by = this.actors.get(x.by), to = [...this.actors.values()].find((a) => a.shown && st.people.some((p) => p.f.id === a.f.id && p.at === x.to));
    const floor = this.place(x.to), b = to?.chest() ?? floor.add(new B.Vector3(0, 1, 0));
    if (x.how === "blast") {
      const r = x.blast ?? 3;
      this.blasts.blast(floor.add(new B.Vector3(0, 0.15 + Math.min(5, r * 0.7) * 0.24, 0)), Math.min(5, r * 0.7), r >= 6);
      this.light(floor.add(new B.Vector3(0, 2.2, 0)), 90);
      this.reached.clear();
      for (const i of x.reach) this.reached.add(this.x(i), 0.04, this.z(i), M, 1, M, B.Color3.White());
      this.reached.done(); (this.reached.mesh.material as B.StandardMaterial).alpha = 0.85;
      for (const a of this.actors.values()) if (a.shown && B.Vector3.Distance(a.holder.position, floor) < r) a.struck();
      this.wake(3200);
      return;
    }
    if (by?.shown && !x.unseen) by.face(b, true);
    const start = by?.shown && !x.unseen ? by.muzzle() : B.Vector3.Lerp(this.place(x.from).add(new B.Vector3(0, 1.25, 0)), b, 0.75), way = b.subtract(start), far = Math.max(0.1, way.length()), dir = way.scale(1 / far), across = new B.Vector3(dir.z, 0, -dir.x);
    // A miss goes by to one side, and on past.
    const end = x.hit ? b : b.add(across.scale(missedBy(x) * 0.6)).add(dir.scale(3.5)), spark = (r: number) => { if (x.hit) { this.blasts.blast(b, r); to?.struck(); } };
    const later = (ms: number, run: () => void) => { this.todo.push({ at: performance.now() + ms, run }); };
    if (x.how === "laser" || x.how === "stun") { this.blasts.beam(start, end, x.how === "stun" ? STUN : x.ours ? BEAM.ours : BEAM.theirs, x.how === "stun" ? 0.2 : 0.085, 420); spark(0.32); }
    else if (x.how === "slug" || x.how === "pellets") {
      const n = x.rounds ?? 1;
      for (let r = 0; r < n; r++) later(r * 60, () => {
        const from = by?.shown && !x.unseen ? by.muzzle() : start, off = () => (Math.random() - 0.5) * (n > 1 ? 0.5 : 0.1);
        if (!x.unseen) this.blasts.blast(from, 0.13);
        for (const s of x.how === "pellets" ? [-0.06, -0.03, 0, 0.03, 0.06] : [0]) this.blasts.beam(from, end.add(across.scale(s * far + off())).add(new B.Vector3(0, off() * 0.5, 0)), FIRE, 0.035, 130);
        if (r === 0 || r === n - 1) spark(0.35);
      });
    } else if (x.how === "blow") { by?.strike(); later(170, () => spark(0.3)); }
    else {
      // Something that can be followed on its way: plasma, a rocket, a grenade in its arc.
      const ms = x.how === "plasma" ? x.lasts * 0.5 : x.lasts, m = B.MeshBuilder.CreateSphere("shot", { diameter: x.how === "thrown" ? 0.14 : 0.26, segments: 8 }, this.scene);
      m.material = x.how === "thrown" ? this.models.plain("#4a5036") : glowMat(this.scene, "shot", x.how === "plasma" ? PLASMA : FIRE); m.isPickable = false;
      if (x.how === "thrown") by?.strike(); else this.blasts.blast(start, 0.4);
      this.flying.push({ mesh: m, from: start, to: x.how === "plasma" ? end : floor.add(new B.Vector3(0, 0.3, 0)), start: performance.now(), ms, arc: x.how === "thrown" ? Math.min(3, far * 0.25) : 0 });
      if (x.how === "plasma") later(ms, () => { if (x.hit) this.light(b, 50); spark(1.1); });
    }
    this.wake(1500);
  }

  // ---- Drawing ----

  /** Draw every frame for a while, and for as long as something moves. */
  private wake(ms: number): void {
    this.until = Math.max(this.until, performance.now() + ms);
    if (this.running) return;
    this.running = true; this.last = performance.now();
    this.engine.runRenderLoop(() => this.frame());
  }
  private aimAt(a: Actor): B.Vector3 { return a.holder.position.add(new B.Vector3(0, 0.6, 0)); }
  private frame(): void {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000), st = this.stage;
    this.last = now;
    if (!st || !this.canvas.isConnected || !this.canvas.clientWidth) {
      // Off the page: what was still to be fired is over with, not kept for when it comes back.
      if (!this.canvas.isConnected) { this.todo = []; for (const f of this.flying.splice(0)) spent(f.mesh); }
      this.engine.stopRenderLoop(); this.running = false; return;
    }
    let on = now < this.until || this.todo.length > 0 || this.flying.length > 0;
    const due = this.todo.filter((t) => t.at <= now);
    if (due.length) { this.todo = this.todo.filter((t) => t.at > now); for (const t of due) t.run(); }
    for (const a of this.actors.values()) if (a.tick(dt)) on = true;
    this.flying = this.flying.filter((f) => { const t = (now - f.start) / f.ms; if (t >= 1) { spent(f.mesh); return false; } B.Vector3.LerpToRef(f.from, f.to, t, f.mesh.position); f.mesh.position.y += Math.sin(Math.PI * t) * f.arc; return true; });
    let swung = false;
    for (const [id, at] of this.doors) { const to = st.open[id] ? 1 : 0; if (at !== to) { this.doors.set(id, Math.abs(to - at) < dt * 5 ? to : at + Math.sign(to - at) * dt * 5); swung = true; } }
    if (swung) { this.hang(); on = true; }
    this.flashed = this.flashed < 1 ? 0 : this.flashed * Math.exp(-dt * 7); this.flash.intensity = this.flashed;
    const fire = this.reached.mesh.material as B.StandardMaterial; fire.alpha = Math.max(0, fire.alpha - dt * 1.6); if (fire.alpha <= 0) this.reached.mesh.setEnabled(false);
    if (this.close) {
      const c = this.close, ease = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); }, k = Math.min(ease((now - c.start) / CLOSE_IN), 1 - ease((now - c.until) / CLOSE_OUT));
      on = true; this.cam.lowerRadiusLimit = 0.5;
      if (now > c.until + CLOSE_OUT) this.leaveClose(); else this.look(B.Vector3.Lerp(c.wasFrom, c.from, k), B.Vector3.Lerp(c.wasTo, c.to, k));
    } else if (this.eased) { const a = this.eye ? this.actors.get(this.eye) : undefined; if (a?.shown) { const d = this.aimAt(a).subtract(this.cam.target); if (d.length() > 0.05) { this.cam.target.addInPlace(d.scale(Math.min(1, dt * 5))); on = true; } else if (!a.busy()) this.eased = false; } else this.eased = false; }
    // Under everybody: their shadow, and a ring in their side's colour, brighter for whose turn it is and the target.
    this.rings.clear(); this.shadows.clear();
    for (const p of st.people) {
      const a = this.actors.get(p.f.id);
      if (p.hollow || !a?.shown) continue;
      const { x, y, z } = a.holder.position;
      this.shadows.add(x, 0.025, z, p.gone ? 2 : 1.1, 1, p.gone ? 2 : 1.1, B.Color3.White());
      if (!p.gone) { this.rings.add(x, 0.05, z, 0.95, 0.5, 0.95, lin(p.fill), 0.8); if (p.ring) this.rings.add(x, 0.06, z, 1.25, 0.8, 1.25, lin(p.ring)); if (y > 0.5) this.rings.add(x, y, z, 0.6, 0.5, 0.6, lin(p.fill), 1); }
    }
    this.rings.done(); this.shadows.done();
    // The shadows cover what is in view, no more, to be as fine as they can.
    if (this.shade) { const key = this.shade.getLight() as B.DirectionalLight, r = Math.min(45, this.cam.radius * 0.95), t = this.cam.target; key.position.copyFrom(t).subtractInPlace(key.direction.scale(50)); key.orthoLeft = key.orthoBottom = -r; key.orthoRight = key.orthoTop = r; }
    this.scene.render();
    this.labels();
    if (!on) { this.engine.stopRenderLoop(); this.running = false; }
  }

  /** Everybody's number over their head, on the canvas laid over this one; a question mark where one was last seen. */
  private labels(): void {
    const c = this.over.getContext("2d")!, dpr = devicePixelRatio, W = this.canvas.clientWidth, H = this.canvas.clientHeight, w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (this.over.width !== w || this.over.height !== h) { this.over.width = w; this.over.height = h; }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    c.textAlign = "center"; c.textBaseline = "middle"; c.font = "700 11px Segoe UI, sans-serif";
    const m = this.scene.getTransformMatrix(), view = this.cam.viewport.toGlobal(W, H), st = this.stage!, flat = (p: B.Vector3): [number, number] | null => { const at = B.Vector3.Project(p, B.Matrix.IdentityReadOnly, m, view); return at.z < 0 || at.z > 1 ? null : [at.x, at.y]; };
    if (st.trace && !this.close) { const end = this.place(st.trace.way[st.trace.reach]!), a = flat(end), b = flat(end.add(new B.Vector3(M, 0, 0))); drawTrace(c, st.trace, a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 24, (i) => ((inAir(st.field, i) ? st.field.sky!.over : st.field.squares[i]!.level) === st.level ? flat(this.place(i)) : null)); }
    c.textAlign = "center"; c.textBaseline = "middle"; c.font = "700 11px Segoe UI, sans-serif";
    for (const p of st.people) {
      const a = this.actors.get(p.f.id);
      if (p.hollow ? st.field.squares[p.at]!.level !== st.level && !inAir(st.field, p.at) : !a?.shown) continue;
      const at = B.Vector3.Project(p.hollow ? this.place(p.at).add(new B.Vector3(0, 0.9, 0)) : a!.crown(), B.Matrix.IdentityReadOnly, m, view);
      if (at.z < 0 || at.z > 1) continue;
      if (p.blip) { drawBlip(c, at.x, at.y, 9, p.fill); if (p.name) { c.lineWidth = 3; c.strokeStyle = "rgba(2, 6, 12, 0.85)"; c.fillStyle = "#e8f2f8"; c.strokeText(p.name, at.x, at.y + 17); c.fillText(p.name, at.x, at.y + 17); } continue; }
      const wide = Math.max(18, c.measureText(p.text).width + 9);
      c.globalAlpha = p.gone ? 0.55 : 1;
      c.beginPath(); c.roundRect(at.x - wide / 2, at.y - 9, wide, 18, 9);
      if (p.hollow) { c.setLineDash([3, 3]); c.strokeStyle = p.fill; c.lineWidth = 1.5; c.stroke(); c.setLineDash([]); c.fillStyle = p.fill; }
      else { c.fillStyle = p.fill; c.fill(); if (p.ring) { c.strokeStyle = p.ring; c.lineWidth = 2.5; c.stroke(); } c.fillStyle = "#02060c"; }
      c.fillText(p.text, at.x, at.y + 0.5);
      // Beside it: our people's names, with the colour they wear; the chance of hitting an enemy.
      const more = p.gone || p.hollow ? undefined : [p.name, p.odds].filter(Boolean).join(" ");
      if (more) {
        const x = at.x + wide / 2 + (p.band ? 13 : 5);
        c.textAlign = "left"; c.lineWidth = 3; c.strokeStyle = "rgba(2, 6, 12, 0.85)"; c.fillStyle = p.odds ? "#ffe2a8" : "#e8f2f8";
        c.strokeText(more, x, at.y + 0.5); c.fillText(more, x, at.y + 0.5);
        if (p.band) { c.fillStyle = p.band; c.strokeStyle = "rgba(2, 6, 12, 0.85)"; c.lineWidth = 1; c.beginPath(); c.roundRect(at.x + wide / 2 + 3, at.y - 6, 6, 12, 2); c.fill(); c.stroke(); }
        c.textAlign = "center";
      }
      c.globalAlpha = 1;
    }
  }

  // ---- The mouse ----

  /** The floor under a point of the canvas. */
  private ground(x: number, y: number): { at: B.Vector3; ray: B.Ray } | null {
    const ray = this.scene.createPickingRay(x, y, B.Matrix.Identity(), this.cam);
    if (ray.direction.y > -0.01) return null;
    return { at: ray.origin.add(ray.direction.scale(-ray.origin.y / ray.direction.y)), ray };
  }
  /** The square pointed at: whoever is under the pointer, or else the floor. -1 for none. */
  private pointed(x: number, y: number): number {
    const st = this.stage, g = st ? this.ground(x, y) : null;
    if (!st || !g) return -1;
    let best = -1, near = Infinity;
    for (const p of st.people) {
      const a = this.actors.get(p.f.id);
      if (p.hollow || !a?.shown) continue;
      for (const up of [0.3, 0.9, 1.5]) { const to = a.holder.position.add(new B.Vector3(0, a.crown().y - a.holder.position.y < 1 ? 0.25 : up, 0)).subtract(g.ray.origin), t = B.Vector3.Dot(to, g.ray.direction), off = to.subtract(g.ray.direction.scale(t)).length(); if (off < 0.38 && t < near) { near = t; best = under(st.field, p.at); } }
    }
    return best >= 0 ? best : st.field.at(st.level, Math.floor(g.at.x / M), Math.floor(-g.at.z / M));
  }
  private controls(): void {
    const el = this.canvas;
    let drag: { x: number; y: number; from: B.Vector3 | null; turn: boolean; moved: boolean } | null = null;
    const xy = (e: MouseEvent): [number, number] => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("pointerdown", (e) => { // A click that ends a close-up only ends it: what was under the pointer isn't there any more.
      const close = this.close !== null; this.leaveClose(); const [x, y] = xy(e); drag = { x, y, from: this.ground(x, y)?.at ?? null, turn: e.button !== 0 || e.shiftKey, moved: close }; try { el.setPointerCapture(e.pointerId); } catch { /* a made-up pointer, in a test */ } });
    el.addEventListener("pointermove", (e) => {
      const [x, y] = xy(e);
      if (!drag) {
        const i = this.pointed(x, y);
        el.title = i >= 0 ? this.hooks.tip(i) : "";
        this.hooks.over(i);
        this.hover.setEnabled(i >= 0);
        if (i >= 0) this.hover.position.set(this.x(i), 0.035, this.z(i));
        this.wake(0);
        return;
      }
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 5) return;
      drag.moved = true; this.eased = false;
      if (drag.turn) { this.cam.alpha -= (x - drag.x) * 0.006; this.cam.beta = Math.max(0.12, Math.min(1.35, this.cam.beta - (y - drag.y) * 0.005)); drag.x = x; drag.y = y; }
      else if (drag.from) { this.cam.getViewMatrix(true); const at = this.ground(x, y)?.at; if (at) { const d = drag.from.subtract(at), far = d.length(); this.cam.target.addInPlace(far > 8 ? d.scale(8 / far) : d); } }
      this.wake(0);
    });
    el.addEventListener("pointerup", (e) => { const was = drag; drag = null; if (!was || was.moved || was.turn) return; const i = this.pointed(...xy(e)); if (i >= 0) this.hooks.click(i); });
    el.addEventListener("pointerleave", () => { this.hover.setEnabled(false); this.hooks.over(-1); this.wake(0); });
    el.addEventListener("wheel", (e) => { e.preventDefault(); this.cam.radius = Math.max(NEAREST, Math.min(this.cam.upperRadiusLimit!, this.cam.radius * (e.deltaY < 0 ? 1 / 1.15 : 1.15))); this.wake(0); this.hooks.zoomed(); }, { passive: false });
  }
}

let made: Ground3d | null | undefined;
/** The one 3D view, made the first time it is wanted; null where there is no 3D to be had. */
export function ground3d(over: HTMLCanvasElement, hooks: Hooks): Ground3d | null {
  if (made === undefined) { try { made = new Ground3d(over, hooks); } catch (err) { console.warn("[ground] no 3D view", err); made = null; } }
  return made;
}
/** The one there is, if it has been made. */
export const ground3dMade = (): Ground3d | null => made ?? null;
