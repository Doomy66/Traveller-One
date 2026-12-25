import * as B from "@babylonjs/core";
import { station, type StationId } from "../shared/stations";
import { scattered } from "../shared/seeded";
import { roundedBox } from "./rounded";
import { pbrMat } from "../ui/make";
import type { ConsoleSpec } from "./layout";

/**
 * The bridge's furniture: a console's desk and a crew chair, each built of many small rounded parts (the user's, 22
 * December 2026: they looked basic). Every part is merged into a few meshes by consoles.ts, so the detail costs
 * triangles, which the T600 has to spare, and next to no draw calls.
 */

/** What a part is made of: the console's own body and bright trim, black rubber, or a lit key (its colour in its vertices). */
export type Stuff = "body" | "trim" | "dark" | "lit";
export interface DeskPart { mesh: B.Mesh; of: Stuff }

/** The black parts' and the lit keys' materials, shared by every console. */
export function deskMaterials(scene: B.Scene): { dark: B.Material; lit: B.Material } {
  const lit = new B.StandardMaterial("consoleKeys", scene);
  lit.disableLighting = true;
  lit.emissiveColor = B.Color3.White();
  return { dark: pbrMat(scene, "consoleDark", [0.014, 0.015, 0.018], 0.1, 0.55, 0.7), lit };
}

/** The screen's size on a desk this wide. */
export const screenSize = (w: number) => { const sw = w * 0.86; return { sw, sh: Math.min(0.5, sw / 2) }; };
/** Where the upright readout stands behind the screen, in the desk's frame, and its size; none on a desk whose far side faces the player. */
export const HOOD = { z: 0.345, y: 0.1, tall: 0.105, wide: (w: number) => w * 0.84, tilt: 0.18 };

/**
 * A console's desk, all but its screen, readout and LED bar: the pedestal faced with panels and vents, the plinth, the
 * sloped top with a framed screen, keys, knobs and an instrument hood. `root` stands on the floor and `desk` is the
 * sloped top's frame. The pedestal's round is kept to 2 cm and its ends clear: the LED bars lie on its corners.
 */
export function deskParts(scene: B.Scene, s: Pick<ConsoleSpec, "width"> & Partial<Pick<ConsoleSpec, "led" | "ledSide">>, root: B.TransformNode, desk: B.TransformNode, id: StationId | null): DeskPart[] {
  const w = s.width, out: DeskPart[] = [];
  const box = (of: Stuff, width: number, height: number, depth: number, x: number, y: number, z: number, on: B.TransformNode = root, radius = 0.004, segments = 1) => {
    const mesh = roundedBox("desk", { width, height, depth, radius, segments }, scene);
    mesh.parent = on;
    mesh.position.set(x, y, z);
    out.push({ mesh, of });
    return mesh;
  };
  const knob = (of: Stuff, r: number, h: number, x: number, y: number, z: number, on: B.TransformNode, alongZ = false) => {
    const mesh = B.MeshBuilder.CreateCylinder("desk", { diameterTop: r * 1.7, diameterBottom: r * 2, height: h, tessellation: 14 }, scene);
    mesh.parent = on;
    mesh.position.set(x, y, z);
    if (alongZ) mesh.rotation.x = Math.PI / 2;
    out.push({ mesh, of });
  };
  // The pedestal and what it stands on, set back for the operator's knees.
  box("body", w, 0.76, 0.28, 0, 0.38, 0.19, root, 0.02, 2);
  box("body", w + 0.06, 0.06, 0.6, 0, 0.03, 0.06, root, 0.02, 2);
  box("trim", w + 0.02, 0.014, 0.014, 0, 0.055, -0.225, root, 0.005);
  box("dark", w - 0.04, 0.03, 0.3, 0, 0.075, 0.19);
  // Panels over its near face, clear of the LED bars at the ends; the middle one vented.
  const n = w < 1.05 ? 2 : 3, across = w - 0.24, pw = across / n;
  for (let i = 0; i < n; i++) {
    const x = -across / 2 + (i + 0.5) * pw;
    box("body", pw - 0.014, 0.48, 0.022, x, 0.36, 0.047, root, 0.008, 2);
    for (const dx of [-1, 1]) for (const y of [0.15, 0.57]) knob("trim", 0.006, 0.006, x + dx * (pw / 2 - 0.026), y, 0.034, root, true);
    if (i === (n === 3 ? 1 : 0)) for (let k = 0; k < 5; k++) box("dark", pw * 0.62, 0.011, 0.012, x, 0.26 + k * 0.026, 0.034);
  }
  box("trim", w - 0.02, 0.018, 0.02, 0, 0.665, 0.046);
  // The far face: vents under the top, a strip along the foot.
  for (let k = 0; k < 4; k++) box("dark", w * 0.7, 0.012, 0.012, 0, 0.625 + k * 0.026, 0.331);
  box("trim", w - 0.02, 0.018, 0.016, 0, 0.1, 0.33);
  // Plates under the top's ends, carrying it out over the operator's knees.
  for (const x of [-1, 1]) box("body", 0.026, 0.13, 0.46, x * (w / 2 - 0.02), -0.09, -0.04, desk, 0.01, 2);

  // The sloped top and the padded lip along its near edge.
  box("body", w + 0.04, 0.06, 0.66, 0, 0, 0, desk, 0.025, 3);
  box("trim", w + 0.06, 0.07, 0.04, 0, 0.005, -0.34, desk, 0.018, 2);
  box("dark", w - 0.06, 0.03, 0.05, 0, 0.035, -0.325, desk, 0.014, 2);
  // The screen's frame.
  const { sw, sh } = screenSize(w), sz = 0.02, f = 0.016;
  for (const side of [-1, 1]) {
    box("trim", sw + f * 2, 0.014, f, 0, 0.034, sz + side * (sh / 2 + f / 2), desk);
    box("trim", f, 0.014, sh, side * (sw / 2 + f / 2), 0.034, sz, desk);
    // Down each side: knobs and a slider.
    const x = side * (sw / 2 + f + (w / 2 - sw / 2 - f) / 2);
    for (const z of [0.2, 0.14, 0.08]) knob("trim", 0.013, 0.022, x, 0.04, z, desk);
    box("dark", 0.014, 0.006, 0.15, x, 0.032, -0.05, desk);
    box("trim", 0.026, 0.014, 0.016, x, 0.038, side > 0 ? -0.02 : -0.08, desk);
  }
  // Keys between the screen and the lip: blocks of them, some lit in the station's colour, white or amber.
  const near = -0.295, far = sz - sh / 2 - f - 0.01, rows = Math.max(1, Math.min(3, Math.floor((far - near) / 0.022)));
  const rnd = scattered(17 + Math.round(w * 1000) + (id ? id.length * 131 : 0)), tint = id ? B.Color3.FromHexString(station(id).colour) : null;
  const cols = Math.floor((sw - 0.06) / 0.034);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (c % 7 === 6) continue; // the gaps between blocks
    const on = tint && rnd() < 0.24;
    const key = B.MeshBuilder.CreateBox("desk", { width: 0.026, height: 0.012, depth: 0.016 }, scene);
    key.parent = desk;
    key.position.set(-((cols - 1) * 0.034) / 2 + c * 0.034, 0.036, near + 0.01 + r * 0.022);
    out.push({ mesh: key, of: on ? "lit" : "dark" });
    if (on) {
      const pick = rnd(), k = pick < 0.65 ? tint : pick < 0.85 ? new B.Color3(0.85, 0.9, 1) : new B.Color3(1, 0.65, 0.2), dim = 0.35 + rnd() * 0.4;
      key.setVerticesData(B.VertexBuffer.ColorKind, Array.from({ length: key.getTotalVertices() }, () => [k.r * dim, k.g * dim, k.b * dim, 1]).flat());
    }
  }
  // The hood behind the screen, with its brow; its readout is drawn by consoles.ts.
  if (s.led !== "back") {
    box("body", w * 0.9, HOOD.tall + 0.045, 0.07, 0, HOOD.y, HOOD.z + 0.037, desk, 0.014, 2).rotation.x = HOOD.tilt;
    box("trim", w * 0.9 + 0.01, 0.012, 0.1, 0, HOOD.y + HOOD.tall / 2 + 0.03, HOOD.z + 0.035, desk, 0.005).rotation.x = HOOD.tilt;
    for (const x of [-1, 1]) box("body", 0.03, 0.1, 0.09, x * w * 0.36, 0.045, HOOD.z + 0.01, desk, 0.008);
  }
  return out;
}

/** The six stations' readouts for their hoods, one above another in one picture: bars, traces, dials and lamps, in the station's colour. */
export function hoodPicture(scene: B.Scene, ids: readonly StationId[]): B.Material {
  const W = 1024, H = 128;
  const tex = new B.DynamicTexture("hoodReadouts", { width: W, height: H * ids.length }, scene, true);
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  ids.forEach((id, row) => {
    const rnd = scattered(4001 + row * 977), ink = station(id).colour;
    c.save();
    c.translate(0, row * H);
    c.fillStyle = "#07202a";
    c.fillRect(0, 0, W, H);
    for (let k = 0; k < 8; k++) {
      const x = 14 + k * 126, w = 112;
      c.strokeStyle = c.fillStyle = k % 4 === 3 ? "#ffb048" : ink;
      c.lineWidth = 2;
      c.globalAlpha = 0.4;
      c.strokeRect(x, 14, w, H - 28);
      c.globalAlpha = 0.9;
      const kind = (k + row) % 4;
      if (kind === 0) for (let i = 0; i < 9; i++) { const h = 12 + rnd() * 66; c.fillRect(x + 9 + i * 11, 106 - h, 7, h); }
      else if (kind === 1) { c.beginPath(); for (let i = 0; i <= 24; i++) c.lineTo(x + 6 + i * 4.2, 64 + Math.sin(i * 0.6 + row) * 24 + (rnd() - 0.5) * 14); c.stroke(); }
      else if (kind === 2) for (const dx of [30, 82]) {
        c.beginPath(); c.arc(x + dx, 66, 21, Math.PI * 0.75, Math.PI * (1 + rnd() * 1.2)); c.lineWidth = 6; c.stroke();
        c.fillRect(x + dx - 9, 92, 18, 5);
      } else for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { c.globalAlpha = rnd() < 0.45 ? 0.95 : 0.2; c.fillRect(x + 10 + i * 16, 26 + j * 21, 11, 13); }
    }
    c.restore();
  });
  tex.update();
  const mat = new B.StandardMaterial("hoodReadouts", scene);
  mat.disableLighting = true;
  mat.emissiveTexture = tex;
  mat.emissiveColor = B.Color3.Black();
  return mat;
}

/** One hood's readout: row `row` of `rows` in the picture, on the desk's frame. */
export function hoodReadout(scene: B.Scene, w: number, row: number, rows: number, desk: B.TransformNode, mat: B.Material): B.Mesh {
  const m = B.MeshBuilder.CreatePlane("hood", { width: HOOD.wide(w), height: HOOD.tall, frontUVs: new B.Vector4(0, 1 - (row + 1) / rows, 1, 1 - row / rows) }, scene);
  m.parent = desk;
  m.position.set(0, HOOD.y, HOOD.z);
  m.rotation.x = HOOD.tilt;
  m.material = mat;
  return m;
}

/** The backrest's frame in the chair's (its middle, and how it leans), and where a badge lies in that: on the shell's back. */
export const BACK = { y: 0.88, z: -0.27, lean: -0.16, badge: { y: 0.06, z: -0.086 } };

/** An empty crew chair on its pedestal, made once and copied. The sitter faces +z; the seat's top is at 0.525. */
export function makeChair(scene: B.Scene, metal: B.Material, trim: B.Material, pad: B.Material): B.Mesh {
  const parts: B.Mesh[] = [];
  const keep = (m: B.Mesh, mat: B.Material) => { m.material = mat; parts.push(m); return m; };
  // Padding is rounded deeply, as upholstery is, the metal a little.
  const box = (mat: B.Material, width: number, height: number, depth: number, x: number, y: number, z: number, radius = 0.012, tilt = 0) => {
    const m = keep(roundedBox("chairPart", { width, height, depth, radius, segments: mat === pad ? 3 : 2 }, scene), mat);
    m.position.set(x, y, z);
    m.rotation.x = tilt;
    return m;
  };
  /** The same on the backrest, in its own leaning frame. */
  const back = (mat: B.Material, width: number, height: number, depth: number, x: number, y: number, z: number, radius = 0.012) =>
    box(mat, width, height, depth, x, BACK.y + y * Math.cos(BACK.lean) - z * Math.sin(BACK.lean), BACK.z + y * Math.sin(BACK.lean) + z * Math.cos(BACK.lean), radius, BACK.lean);
  const cyl = (mat: B.Material, r: number, h: number, y: number, top = r, x = 0, z = 0, sides = 32) => {
    keep(B.MeshBuilder.CreateCylinder("chairPart", { diameterBottom: r * 2, diameterTop: top * 2, height: h, tessellation: sides }, scene), mat).position.set(x, y, z);
  };
  // The foot, bolted down; the column in its sleeve, with collars.
  cyl(metal, 0.27, 0.022, 0.011, 0.255);
  cyl(trim, 0.2, 0.012, 0.027, 0.19);
  cyl(metal, 0.16, 0.07, 0.06, 0.08);
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; cyl(trim, 0.013, 0.014, 0.028, 0.013, Math.sin(a) * 0.23, Math.cos(a) * 0.23, 6); }
  cyl(metal, 0.062, 0.16, 0.16);
  cyl(trim, 0.07, 0.018, 0.24);
  cyl(trim, 0.042, 0.12, 0.3);
  cyl(metal, 0.06, 0.05, 0.365, 0.12);
  // Under the seat: the tilt box, its lever, and the pan.
  box(metal, 0.2, 0.06, 0.26, 0, 0.395, -0.02);
  box(trim, 0.16, 0.012, 0.02, 0.17, 0.39, 0.08, 0.005);
  box(metal, 0.47, 0.03, 0.45, 0, 0.43, 0.01);
  // The cushion between its bolsters, rolled over at the knees.
  box(pad, 0.4, 0.09, 0.42, 0, 0.48, -0.01, 0.03);
  box(pad, 0.4, 0.085, 0.11, 0, 0.478, 0.235, 0.042);
  for (const x of [-0.235, 0.235]) box(pad, 0.075, 0.105, 0.52, x, 0.485, 0.02, 0.036);
  // The back: two pads and side bolsters in front of a hard shell.
  back(pad, 0.42, 0.34, 0.09, 0, 0.14, 0, 0.04);
  back(pad, 0.42, 0.27, 0.1, 0, -0.18, 0.004, 0.042);
  for (const x of [-0.235, 0.235]) back(pad, 0.075, 0.62, 0.12, x, 0, 0.012, 0.036);
  back(metal, 0.53, 0.66, 0.034, 0, 0, -0.064, 0.016);
  // The badge's frame on the shell, and slots below it.
  const by = BACK.badge.y;
  for (const s of [-1, 1]) {
    back(trim, 0.436, 0.012, 0.016, 0, by + s * 0.212, -0.083, 0.005);
    back(trim, 0.012, 0.436, 0.016, s * 0.212, by, -0.083, 0.005);
    // The struts from the pan up the shell's back.
    back(trim, 0.03, 0.2, 0.02, s * 0.1, -0.29, -0.087, 0.008);
    box(metal, 0.045, 0.16, 0.05, s * 0.1, 0.505, -0.275, 0.014, -0.1);
    // The arms: a bracket from the pan, a raked strut, a tray and its pad, a key block at the hand.
    const x = s * 0.31;
    box(metal, 0.1, 0.028, 0.06, s * 0.275, 0.445, -0.1);
    box(metal, 0.03, 0.27, 0.055, x, 0.565, -0.08, 0.012, 0.16);
    box(metal, 0.056, 0.018, 0.37, x, 0.677, 0.005);
    box(pad, 0.064, 0.04, 0.25, x, 0.702, -0.05, 0.018);
    box(metal, 0.06, 0.03, 0.1, x, 0.697, 0.135, 0.01);
    for (const z of [0.115, 0.14, 0.165]) box(trim, 0.036, 0.008, 0.013, x, 0.714, z, 0.003);
  }
  const chair = B.Mesh.MergeMeshes(parts, true, true, undefined, false, true)!;
  chair.name = "chair";
  chair.receiveShadows = true;
  return chair;
}
