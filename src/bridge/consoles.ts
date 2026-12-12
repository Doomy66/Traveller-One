import * as B from "@babylonjs/core";
import { station, type StationId } from "../shared/stations";
import type { SeatId } from "../shared/looks";
import { SCREENS } from "./screens";
import type { Indicator } from "../shared/game";
import type { BridgeLayout, ConsoleSpec, Finish, SpareSpec } from "./layout";
import { mergeByMaterial, mergeFixed } from "./merge";
import { roundedBox } from "./rounded";

/**
 * A console's four blocks, their edges rounded (rounded.ts): the pedestal, the plinth it stands on, the desk top and
 * the lip along its near edge. The pedestal's round is kept to 2 cm: its LED bars lie on its faces, out to its corners.
 */
const DESK = {
  base: (scene: B.Scene, w: number) => roundedBox("base", { width: w, height: 0.76, depth: 0.28, radius: 0.02, segments: 2 }, scene),
  plinth: (scene: B.Scene, w: number) => roundedBox("plinth", { width: w + 0.06, height: 0.06, depth: 0.6, radius: 0.02, segments: 2 }, scene),
  top: (scene: B.Scene, w: number) => roundedBox("top", { width: w + 0.04, height: 0.06, depth: 0.66, radius: 0.025 }, scene),
  lip: (scene: B.Scene, w: number) => roundedBox("lip", { width: w + 0.06, height: 0.07, depth: 0.04, radius: 0.018, segments: 2 }, scene),
};

/** A crew position: a console section with a live screen and a chair. Clicking it opens its terminal. */
export interface Console {
  id: StationId;
  root: B.TransformNode;
  meshes: B.Mesh[];
  /** The middle of the screen, world; the view turns to it when the station opens. */
  focus: B.Vector3;
  /** The LED bar up the console's outer edge, and what it last showed. */
  led: B.DynamicTexture;
  indicator: Indicator | null;
  /** The screen's mesh: its picture is only redrawn while it is in view. */
  screen: B.Mesh;
}

/**
 * A spare console: furniture until someone is put at it by hand, then a console for their role
 * (setSpare): its screen shows that station's picture, the station's badge is on the chair's
 * back, and clicking it opens that station.
 */
export interface SpareConsole {
  seat: SeatId;
  chair: B.AbstractMesh;
  screen: B.Mesh;
  /** An unseen box over the desk, so the whole console can be clicked, not just its screen. */
  pick: B.Mesh;
  tex: B.DynamicTexture;
  mat: B.PBRMaterial;
  /** The station it works as now, or null while nobody sits there. */
  station: StationId | null;
  badge: B.Mesh | null;
  /** Where the chair's badge goes: on the back of the backrest. */
  badgeFrame: B.TransformNode;
  /** Its LED bar, shown only while it works as a station's, showing what that station's shows. */
  led: B.DynamicTexture;
  ledMeshes: B.Mesh[];
  indicator: Indicator | null;
}

/** The bridge's spare consoles (layout.spares), built with the rest. */
export const spareConsoles: SpareConsole[] = [];

/** Make a spare console work as a station's (its picture, badge and clicks), or go dark again (null). */
export function setSpare(scene: B.Scene, sp: SpareConsole, st: StationId | null, brightness: number): void {
  if (sp.station === st) return;
  sp.station = st;
  for (const m of [sp.screen, sp.pick]) m.metadata = st ? { station: st } : null;
  sp.mat.emissiveColor = st ? B.Color3.White() : B.Color3.Black();
  sp.mat.emissiveIntensity = st ? brightness : 0;
  for (const m of sp.ledMeshes) m.setEnabled(!!st);
  // Redrawn for the new station when the ship's state is next shown (showIndicator).
  sp.indicator = null;
  sp.badge?.dispose(false, true);
  sp.badge = null;
  if (st) {
    const b = badge(scene, st);
    b.parent = sp.badgeFrame;
    b.position.set(0, 0.06, -0.056);
    sp.badge = b;
    const ctx = sp.tex.getContext() as unknown as CanvasRenderingContext2D;
    const { width, height } = sp.tex.getSize();
    SCREENS[st]?.(ctx, width, height, 0);
    sp.tex.update();
  }
}

/** Developing: stop the screens being redrawn, or redraw all six in the same frame as they used to be, to measure what they cost. */
export const screenRedraw = { paused: false, together: false };

const LED_SEGMENTS = 20;

/**
 * How far a chair stands from the middle of its console: near enough for the
 * sitter's hands to rest on the desk (people.ts), their knees under it.
 */
const CHAIR_AT = 0.56;

/**
 * The bar's colour for a level: green when full, through yellow and amber,
 * to red when very low. The same scale on every console.
 */
export function levelColour(value: number): string {
  const v = Math.max(0, Math.min(1, value));
  // Red below 15%, green from 90%, the hue sliding between.
  const hue = 120 * Math.max(0, Math.min(1, (v - 0.15) / 0.75));
  return `hsl(${hue.toFixed(0)}, 100%, ${v < 0.15 ? 55 : 50}%)`;
}

/** Light the console's LED bar from the bottom up: one segment per 5%. */
export function showIndicator(c: Pick<Console, "led" | "indicator">, ind: Indicator): void {
  // The ship's state is written often and the bars seldom change: only a changed bar is redrawn and sent to the GPU.
  const same = c.indicator !== null && JSON.stringify(c.indicator) === JSON.stringify(ind);
  c.indicator = ind;
  if (same) return;
  const ctx = c.led.getContext() as unknown as CanvasRenderingContext2D;
  const { width: w, height: h } = c.led.getSize();
  const lit = Math.round(Math.max(0, Math.min(1, ind.value)) * LED_SEGMENTS);
  const colour = levelColour(ind.value);
  // Which colour each lit segment is: one for the whole bar, or by part, bottom up.
  const segColour: string[] = [];
  if (ind.parts) {
    let from = 0;
    for (const p of ind.parts) {
      const to = Math.round(Math.min(1, from / LED_SEGMENTS + p.value) * LED_SEGMENTS);
      for (let i = from; i < to; i++) segColour[i] = p.colour === "level" ? colour : p.colour;
      from = Math.max(from, to);
    }
  }
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  const gap = 6, seg = (h - gap * (LED_SEGMENTS + 1)) / LED_SEGMENTS;
  for (let i = 0; i < LED_SEGMENTS; i++) {
    ctx.fillStyle = segColour[i] ?? colour;
    ctx.globalAlpha = i < lit ? 1 : 0.1;
    ctx.fillRect(5, h - gap - seg - i * (seg + gap), w - 10, seg);
  }
  ctx.globalAlpha = 1;
  c.led.update();
}

/** The bridge's consoles, each with its chair, and the player's chair if the layout draws one. */
export function buildConsoles(scene: B.Scene, layout: BridgeLayout): Console[] {
  const f = layout.finish;
  const grime = f.grime ? grimeTexture(scene) : null;
  const body = new B.PBRMaterial("consoleBody", scene);
  body.albedoColor = new B.Color3(...f.body);
  body.metallic = f.bodyMetal;
  body.roughness = f.bodyRough;
  if (grime) body.albedoTexture = grime;

  const trim = new B.PBRMaterial("consoleTrim", scene);
  trim.albedoColor = new B.Color3(...f.trim);
  trim.metallic = 0.9;
  trim.roughness = f.grime ? 0.55 : 0.3;
  if (grime) trim.albedoTexture = grime;

  const consoles = layout.consoles.map((s) => buildConsole(scene, s, body, trim, f));
  const chair = makeChair(scene, body, f, grime);
  for (const [i, s] of layout.consoles.entries()) {
    const c = chair.createInstance(`chair-${s.id}`);
    c.position.set(s.x + s.faceX * CHAIR_AT, s.y ?? 0, s.z + s.faceZ * CHAIR_AT);
    c.rotation.y = Math.atan2(-s.faceX, -s.faceZ);
    // The station's badge, where the player sees it: on the back of the chair, or, where the
    // operator sits beyond the console, on the back of its pedestal beside the LED bar.
    const b = badge(scene, s.id);
    if (s.led === "back") {
      b.parent = consoles[i]!.root;
      b.position.set(-s.ledSide * 0.04, 0.35, 0.336);
      b.rotation.y = Math.PI;
    } else {
      // Laid on the back of the backrest, which is tilted back: the same frame as that part of the chair.
      const frame = new B.TransformNode(`badgeFrame-${s.id}`, scene);
      frame.parent = c;
      frame.position.set(0, 0.88, -0.27);
      frame.rotation.x = -0.16;
      b.parent = frame;
      b.position.set(0, 0.06, -0.056);
    }
    crewChairs.push({ chair: c, id: s.id, colour: station(s.id).colour });
  }
  // Consoles nobody works, each with an empty chair, until someone is put at one (setSpare).
  const spareScreens = buildSpares(scene, layout.spares ?? [], body, trim);
  spareConsoles.length = 0;
  for (const [i, s] of (layout.spares ?? []).entries()) {
    const c = chair.createInstance(`chair-spare${i}`);
    c.position.set(s.x + s.faceX * CHAIR_AT, s.y ?? 0, s.z + s.faceZ * CHAIR_AT);
    c.rotation.y = Math.atan2(-s.faceX, -s.faceZ);
    const frame = new B.TransformNode(`badgeFrame-spare${i}`, scene);
    frame.parent = c;
    frame.position.set(0, 0.88, -0.27);
    frame.rotation.x = -0.16;
    spareConsoles.push({ seat: `spare${i}`, chair: c, ...spareScreens[i]!, station: null, badge: null, badgeFrame: frame });
  }
  // The captain's chair, where the view is from: the chair the others are copies of
  // (left where it was made, it stood in the middle of the floor). With no captain's chair, hidden.
  chair.name = "chair-captain";
  if (layout.captain) chair.position.set(layout.captain.x, layout.captain.y, layout.captain.z);
  else chair.isVisible = false;
  chairs.push(chair);

  // Redraw each screen ten times a second, so they read as live. Each has its own turn, a sixth of
  // that apart: all six in one frame made every third frame or so a slow one (six pictures drawn and
  // sent to the GPU at once). A screen out of view waits until it is seen again.
  const PERIOD = 100;
  const start = performance.now();
  const paint = (c: Console, t: number) => {
    const tex = c.root.metadata.screen as B.DynamicTexture;
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    const { width, height } = tex.getSize();
    SCREENS[c.id]?.(ctx, width, height, t);
    tex.update();
  };
  // Once now, in view or not, so every screen has a picture (and the scene can count it ready).
  for (const c of consoles) paint(c, 0);
  // Spare consoles at work: their station's picture, five times a second, while in view.
  let spareDue = start;
  scene.onBeforeRenderObservable.add(() => {
    const now = performance.now();
    if (screenRedraw.paused || now < spareDue) return;
    spareDue = now + 2 * PERIOD;
    for (const sp of spareConsoles) {
      if (!sp.station || (scene.frustumPlanes && !sp.screen.isInFrustum(scene.frustumPlanes))) continue;
      const ctx = sp.tex.getContext() as unknown as CanvasRenderingContext2D;
      const { width, height } = sp.tex.getSize();
      SCREENS[sp.station]?.(ctx, width, height, (now - start) / 1000);
      sp.tex.update();
    }
  });
  const due = consoles.map((_, i) => start + (i * PERIOD) / consoles.length);
  scene.onBeforeRenderObservable.add(() => {
    if (screenRedraw.paused) return;
    const now = performance.now();
    const all = screenRedraw.together && now >= due[0]!;
    for (const [i, c] of consoles.entries()) {
      if (screenRedraw.together ? !all : now < due[i]!) continue;
      if (scene.frustumPlanes && !c.screen.isInFrustum(scene.frustumPlanes)) continue;
      paint(c, (now - start) / 1000);
      // Keep to its own beat unless it has fallen well behind.
      due[i] = Math.max(due[i]! + PERIOD, now + PERIOD / 2);
    }
    if (all) due[0] = now + PERIOD;
  });
  return consoles;
}

/**
 * The consoles no station uses: the same desk on its pedestal, the screen dark and no LED bar.
 * The desks are furniture, so all of them together are two meshes (body, trim); each screen is
 * its own, with a picture of its own, dark until someone sits there (setSpare), and each has an
 * unseen box over the desk for the pointer.
 */
type SpareParts = Pick<SpareConsole, "screen" | "pick" | "tex" | "mat" | "led" | "ledMeshes" | "indicator">;
function buildSpares(scene: B.Scene, spares: SpareSpec[], body: B.Material, trim: B.Material): SpareParts[] {
  if (!spares.length) return [];
  const out: SpareParts[] = [];
  const parts: B.Mesh[] = [];
  for (const [i, s] of spares.entries()) {
    const root = new B.TransformNode(`spare-${i}`, scene);
    root.position.set(s.x, s.y ?? 0, s.z);
    root.rotation.y = Math.atan2(-s.faceX, -s.faceZ);
    const w = s.width;
    const add = (m: B.Mesh, mat: B.Material, parent: B.TransformNode = root) => { m.parent = parent; m.material = mat; parts.push(m); return m; };
    add(DESK.base(scene, w), body).position.set(0, 0.38, 0.19);
    add(DESK.plinth(scene, w), trim).position.set(0, 0.03, 0.06);
    const desk = new B.TransformNode("desk", scene);
    desk.parent = root;
    desk.position.set(0, 0.9, 0.02);
    desk.rotation.x = -0.32;
    add(DESK.top(scene, w), body, desk);
    add(DESK.lip(scene, w), trim, desk).position.set(0, 0.005, -0.34);
    const sw = w * 0.86, sh = Math.min(0.5, sw / 2);
    const tex = new B.DynamicTexture(`screen-spare${i}`, { width: 1024, height: 512 }, scene, true);
    // Dark to begin with (a picture never drawn is never ready, and the bridge waits on every texture).
    const tctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    tctx.fillStyle = "#000";
    tctx.fillRect(0, 0, 1024, 512);
    tex.update();
    const mat = new B.PBRMaterial(`screenMat-spare${i}`, scene);
    mat.albedoColor = new B.Color3(0.01, 0.012, 0.016);
    mat.emissiveTexture = tex;
    mat.emissiveColor = B.Color3.Black();
    mat.metallic = 0;
    mat.roughness = 0.15;
    const screen = B.MeshBuilder.CreatePlane(`spareScreen${i}`, { width: sw, height: sh }, scene);
    screen.material = mat;
    screen.parent = desk;
    screen.position.set(0, 0.032, 0.02);
    screen.rotation.x = Math.PI / 2;
    screen.receiveShadows = true;
    const pick = B.MeshBuilder.CreateBox(`sparePick${i}`, { width: w + 0.1, height: 1.0, depth: 0.7 }, scene);
    pick.parent = root;
    pick.position.set(0, 0.5, 0.1);
    pick.isVisible = false;
    // The LED bar, as a station's console has it (buildConsole), hidden until someone sits here.
    const led = new B.DynamicTexture(`led-spare${i}`, { width: 32, height: 512 }, scene, true);
    led.level = 1.5;
    const lctx = led.getContext() as unknown as CanvasRenderingContext2D;
    lctx.fillStyle = "#000";
    lctx.fillRect(0, 0, 32, 512);
    led.update();
    const ledMat = new B.StandardMaterial(`ledMat-spare${i}`, scene);
    ledMat.emissiveTexture = led;
    ledMat.emissiveColor = B.Color3.Black();
    ledMat.disableLighting = true;
    const side = s.ledSide ?? 1, edge = side * (w / 2);
    const ledMeshes: B.Mesh[] = [];
    const bar = (wd: number, x: number, z: number, ry: number) => {
      const m = B.MeshBuilder.CreatePlane(`ledSpare${i}`, { width: wd, height: 0.56 }, scene);
      m.material = ledMat;
      m.parent = root;
      m.position.set(x, 0.35, z);
      m.rotation.y = ry;
      m.isPickable = false;
      m.setEnabled(false);
      ledMeshes.push(m);
    };
    if ((s.led ?? "end") === "end") {
      bar(0.06, edge - side * 0.05, 0.045, 0);
      bar(0.06, edge + side * 0.005, 0.09, -side * Math.PI / 2);
    } else bar(0.09, edge - side * 0.065, 0.335, Math.PI);
    out.push({ screen, pick, tex, mat, led, ledMeshes, indicator: null });
  }
  const whole = [body, trim].map((mat) => mergeFixed(parts.filter((p) => p.material === mat), `spares-${mat.name}`));
  for (const m of whole) m.receiveShadows = true;
  return out;
}

function buildConsole(scene: B.Scene, s: ConsoleSpec, body: B.Material, trim: B.Material, f: Finish): Console {
  const root = new B.TransformNode(`console-${s.id}`, scene);
  root.position.set(s.x, s.y ?? 0, s.z);
  // Local -z is the operator's side; turn it to face (faceX, faceZ).
  root.rotation.y = Math.atan2(-s.faceX, -s.faceZ);

  const w = s.width;
  const meshes: B.Mesh[] = [];
  const add = (m: B.Mesh, mat: B.Material) => {
    m.parent = root;
    m.material = mat;
    m.receiveShadows = true;
    m.metadata = { station: s.id };
    meshes.push(m);
    return m;
  };

  // Pedestal, set well back under the desk: the operator's knees and feet go in front of it.
  const base = add(DESK.base(scene, w), body);
  base.position.set(0, 0.38, 0.19);
  const plinth = add(DESK.plinth(scene, w), trim);
  plinth.position.set(0, 0.03, 0.06);

  // Sloped desk top, raised at the back, at a height the seated crew's hands reach.
  const desk = new B.TransformNode("desk", scene);
  desk.parent = root;
  desk.position.set(0, 0.9, 0.02);
  desk.rotation.x = -0.32;
  const top = add(DESK.top(scene, w), body);
  top.parent = desk;
  const lip = add(DESK.lip(scene, w), trim);
  lip.parent = desk;
  lip.position.set(0, 0.005, -0.34);

  // The screen: a plane lying on the desk, facing up and towards the operator.
  const texW = 1024, texH = 512;
  // (Drawing these on the processor instead of the GPU, a canvas made with willReadFrequently, was tried
  // and was worse on the T600: the frame rate swung between 18 and 53 fps, with stalls of a fifth of a second.)
  const tex = new B.DynamicTexture(`screen-${s.id}`, { width: texW, height: texH }, scene, true);
  const screenMat = new B.PBRMaterial(`screenMat-${s.id}`, scene);
  screenMat.albedoColor = B.Color3.Black();
  screenMat.emissiveTexture = tex;
  screenMat.emissiveColor = B.Color3.White();
  screenMat.emissiveIntensity = f.screen;
  screenMat.metallic = 0;
  screenMat.roughness = 0.15;
  const sw = w * 0.86, sh = Math.min(0.5, sw / 2);
  const screen = add(B.MeshBuilder.CreatePlane("screen", { width: sw, height: sh }, scene), screenMat);
  screen.parent = desk;
  screen.position.set(0, 0.032, 0.02);
  screen.rotation.x = Math.PI / 2;

  // The LED bar runs up the outer edge of the pedestal, round the corner onto
  // the console's end, where the chair in front of it doesn't hide it.
  const led = new B.DynamicTexture(`led-${s.id}`, { width: 32, height: 512 }, scene, true);
  const ledMat = new B.StandardMaterial(`ledMat-${s.id}`, scene);
  led.level = 1.5; // bright enough to glow, not so bright the colour burns out to white
  // Dark until the ship's state arrives (and so the scene can count it ready).
  const lctx = led.getContext() as unknown as CanvasRenderingContext2D;
  lctx.fillStyle = "#000";
  lctx.fillRect(0, 0, 32, 512);
  led.update();
  ledMat.emissiveTexture = led;
  ledMat.emissiveColor = B.Color3.Black();
  ledMat.disableLighting = true;
  const edge = s.ledSide * (w / 2);
  if ((s.led ?? "end") === "end") {
    const front = add(B.MeshBuilder.CreatePlane("led", { width: 0.06, height: 0.56 }, scene), ledMat);
    front.position.set(edge - s.ledSide * 0.05, 0.35, 0.045);
    const end = add(B.MeshBuilder.CreatePlane("led", { width: 0.06, height: 0.56 }, scene), ledMat);
    end.position.set(edge + s.ledSide * 0.005, 0.35, 0.09);
    end.rotation.y = -s.ledSide * Math.PI / 2;
  } else {
    // Up the back of the pedestal, at that end: the face a console shows the
    // player when its operator sits beyond it. Wider than the others, being seen aslant.
    const bar = add(B.MeshBuilder.CreatePlane("led", { width: 0.09, height: 0.56 }, scene), ledMat);
    bar.position.set(edge - s.ledSide * 0.065, 0.35, 0.335);
    bar.rotation.y = Math.PI;
  }

  root.metadata = { screen: tex };
  root.computeWorldMatrix(true);
  desk.computeWorldMatrix(true);
  screen.computeWorldMatrix(true);
  // One mesh per material (merge.ts): the body, the trim, the screen and the LED bar, four in place of seven.
  const whole = mergeByMaterial(meshes);
  for (const m of whole) {
    m.receiveShadows = true;
    m.metadata = { station: s.id };
    // Still found by the pointer (setupStations picks among a console's meshes).
    m.isPickable = true;
  }
  return { id: s.id, root, meshes: whole, focus: screen.getAbsolutePosition().clone(), led, indicator: null, screen };
}

/**
 * The station's badge, facing the captain: an icon and the name, in the
 * station's colour. A plate 0.4 m square, facing -z; the caller places it.
 */
function badge(scene: B.Scene, id: StationId): B.Mesh {
  const st = station(id);
  const size = 256;
  const tex = new B.DynamicTexture(`badge-${id}`, { width: size, height: size }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);
  // A dark rounded plate with a coloured rim.
  ctx.fillStyle = "rgba(8, 10, 14, 0.92)";
  ctx.strokeStyle = st.colour;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(8, 8, size - 16, size - 16, 28);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.translate(size / 2, 96);
  ctx.scale(0.95, 0.95);
  ctx.strokeStyle = st.colour;
  ctx.fillStyle = st.colour;
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ICONS[id](ctx);
  ctx.restore();
  ctx.fillStyle = st.colour;
  ctx.font = "bold 50px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // Longer names (SENSORS) narrowed to fit the plate.
  ctx.fillText(SHORT[id], size / 2, 204, size - 48);
  tex.update();

  const mat = new B.StandardMaterial(`badgeMat-${id}`, scene);
  mat.diffuseTexture = tex;
  mat.emissiveTexture = tex;
  mat.emissiveColor = new B.Color3(0.55, 0.55, 0.55);
  mat.useAlphaFromDiffuseTexture = true;
  mat.specularColor = B.Color3.Black();
  const plane = B.MeshBuilder.CreatePlane(`badge-${id}`, { size: 0.4 }, scene);
  plane.material = mat;
  plane.isPickable = false;
  return plane;
}

/** The badges' names: short enough to read across the bridge. */
const SHORT: Record<StationId, string> = {
  piloting: "PILOT", astrogation: "ASTRO", comms: "COMMS", gunnery: "SENSORS", engineering: "ENG", office: "ADMIN",
};

/** Line icons for the badges, drawn round (0, 0) within about 60 px. */
const ICONS: Record<StationId, (c: CanvasRenderingContext2D) => void> = {
  // A ship's nose and wings, heading up.
  piloting: (c) => {
    c.beginPath(); c.moveTo(0, -58); c.lineTo(46, 46); c.lineTo(0, 22); c.lineTo(-46, 46); c.closePath(); c.stroke();
  },
  // A star to steer by, in a ring.
  astrogation: (c) => {
    c.beginPath(); c.arc(0, 0, 54, 0, Math.PI * 2); c.stroke();
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 12 : 44, a = (i * Math.PI) / 4 - Math.PI / 2;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath(); c.fill();
  },
  // A dish aerial on a mast, with three arcs of signal off its feed (the user's, 4 December 2026).
  comms: (c) => {
    // The dish, facing up and right: a bowl, its rim, and the feed on a strut.
    c.save(); c.translate(-14, 8); c.rotate(-Math.PI / 4);
    c.beginPath(); c.arc(0, 0, 32, 0, Math.PI); c.closePath(); c.stroke();
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -26); c.stroke();
    c.beginPath(); c.arc(0, -26, 5, 0, Math.PI * 2); c.fill();
    c.restore();
    // The mast and its foot.
    c.beginPath(); c.moveTo(-14, 8); c.lineTo(-14, 54); c.moveTo(-36, 54); c.lineTo(8, 54); c.stroke();
    // Three arcs of signal off the feed.
    for (const r of [14, 26, 38]) { c.beginPath(); c.arc(4, -10, r, -Math.PI / 2 + 0.25, -0.25); c.stroke(); }
  },
  // A sensor scope: range rings, the sweep, and two contacts.
  gunnery: (c) => {
    for (const r of [56, 34]) { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); }
    c.beginPath(); c.moveTo(0, 0); c.lineTo(40, -40); c.stroke();
    c.beginPath(); c.arc(0, 0, 6, 0, Math.PI * 2); c.fill();
    for (const [x, y] of [[-26, -20], [18, 30]] as const) { c.beginPath(); c.arc(x, y, 6, 0, Math.PI * 2); c.fill(); }
  },
  // A gear.
  engineering: (c) => {
    for (let i = 0; i < 8; i++) {
      c.save(); c.rotate((i * Math.PI) / 4); c.fillRect(-9, -58, 18, 22); c.restore();
    }
    c.beginPath(); c.arc(0, 0, 38, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0, 0, 13, 0, Math.PI * 2); c.stroke();
  },
  // A clipboard with lines.
  office: (c) => {
    c.beginPath(); c.roundRect(-40, -50, 80, 108, 8); c.stroke();
    c.fillRect(-16, -60, 32, 16);
    c.beginPath();
    for (const y of [-18, 6, 30]) { c.moveTo(-24, y); c.lineTo(24, y); }
    c.stroke();
  },
};

/** The crew's chairs (not the captain's), with their stations. */
export const crewChairs: { chair: B.AbstractMesh; id: StationId; colour: string }[] = [];

/** Every chair source mesh, for shadows. */
export const chairs: B.Mesh[] = [];

/** An empty crew chair on a pedestal, built once and instanced. The sitter faces +z. */
function makeChair(scene: B.Scene, metalMat: B.Material, f: Finish, grime: B.Texture | null): B.Mesh {
  const pad = new B.PBRMaterial("chairPad", scene);
  pad.albedoColor = new B.Color3(...f.pad);
  pad.metallic = 0;
  pad.roughness = f.padRough;
  if (grime) pad.albedoTexture = grime;

  const parts: B.Mesh[] = [];
  // Every block has its edges rounded (rounded.ts): the padding deeply, as upholstery is, the metal a little.
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: B.Material, tilt = 0, radius = 0.015, segments = 2) => {
    const m = roundedBox("chairPart", { width: w, height: h, depth: d, radius, segments }, scene);
    m.position.set(x, y, z);
    m.rotation.x = tilt;
    m.material = mat;
    parts.push(m);
  };
  const cyl = (r: number, h: number, y: number, mat: B.Material, top = r) => {
    const m = B.MeshBuilder.CreateCylinder("chairPart", { diameterBottom: r * 2, diameterTop: top * 2, height: h, tessellation: 32 }, scene);
    m.position.y = y;
    m.material = mat;
    parts.push(m);
  };
  // In chair space the sitter faces +z (towards the desk once rotated).
  // The foot spreads to the floor and the column to the seat, in place of a disc and a plain post.
  cyl(0.28, 0.05, 0.025, metalMat, 0.17);
  cyl(0.055, 0.3, 0.2, metalMat);
  cyl(0.055, 0.06, 0.36, metalMat, 0.13);
  box(0.4, 0.05, 0.4, 0, 0.41, 0, metalMat);
  box(0.54, 0.09, 0.52, 0, 0.48, 0.02, pad, 0, 0.04, 3);
  box(0.52, 0.66, 0.1, 0, 0.88, -0.27, pad, -0.16, 0.045, 3);
  for (const x of [-0.3, 0.3]) {
    box(0.06, 0.05, 0.36, x, 0.7, 0.0, pad, 0, 0.022);
    box(0.035, 0.2, 0.035, x, 0.6, -0.12, metalMat, 0, 0.012);
  }
  const chair = B.Mesh.MergeMeshes(parts, true, true, undefined, false, true)!;
  chair.name = "chair";
  chair.receiveShadows = true;
  return chair;
}

/**
 * Wear for a workaday ship: a pale texture with stains, scuffs and scratches,
 * multiplied over the consoles' and chairs' colours. Made once, in code.
 */
function grimeTexture(scene: B.Scene): B.DynamicTexture {
  const size = 512;
  const tex = new B.DynamicTexture("grime", { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = "#e6e2da";
  ctx.fillRect(0, 0, size, size);
  // Broad stains.
  for (let i = 0; i < 40; i++) {
    const x = rnd() * size, y = rnd() * size, r = 20 + rnd() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const shade = rnd() < 0.5 ? "80, 66, 46" : "40, 38, 34";
    g.addColorStop(0, `rgba(${shade}, ${0.12 + rnd() * 0.22})`);
    g.addColorStop(1, `rgba(${shade}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Scratches, light and dark.
  for (let i = 0; i < 260; i++) {
    const x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI, l = 4 + rnd() * 40;
    ctx.strokeStyle = rnd() < 0.6 ? `rgba(255, 250, 240, ${0.2 + rnd() * 0.3})` : `rgba(20, 18, 15, ${0.2 + rnd() * 0.3})`;
    ctx.lineWidth = 0.5 + rnd();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  // Fine speckle.
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = `rgba(30, 26, 20, ${rnd() * 0.25})`;
    ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  tex.update();
  tex.wrapU = tex.wrapV = B.Texture.WRAP_ADDRESSMODE;
  return tex;
}
