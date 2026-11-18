import * as B from "@babylonjs/core";
import { SHIP } from "../shared/ship";

/**
 * The game's emblem let into a polished floor: a compass star in brass and
 * dark stone, "TRAVELLER ONE" at its heart, and the ship's class and own name
 * round the rim. Drawn in code, twice: once in colour, once as how rough and
 * how metallic each part is, so the brass shines as metal in the stone.
 *
 * Drawn once, as the bridge is built, and kept as two textures: after that it
 * is one still mesh of 72 triangles, with nothing redrawn from frame to frame.
 *
 * It reads from the back of the bridge: the top of the drawing is forward (+z).
 */

interface Palette {
  stone: string;
  brass: string;
  navy: string;
}

/** The colours. Stone is the floor's own, so the disc's edge doesn't show. */
const COLOUR: Palette = { stone: "#b5b5b8", brass: "#edd4a6", navy: "#2b3450" };
/** Roughness in green, metal in blue: polished stone, bright brass, glossy dark stone. */
const FINISH: Palette = { stone: "rgb(0, 77, 0)", brass: "rgb(0, 62, 255)", navy: "rgb(0, 46, 0)" };

const SIZE = 1024;

/** Letters round a circle of radius r, centred on angle `mid` (0 is the top, clockwise). Along the bottom they are turned to read left to right. */
function arcText(ctx: CanvasRenderingContext2D, text: string, r: number, mid: number, px: number, bottom = false): void {
  ctx.font = `600 ${px}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const gap = px * 0.22;
  const widths = [...text].map((ch) => ctx.measureText(ch).width + gap);
  const total = widths.reduce((a, b) => a + b, 0);
  let at = -total / 2;
  for (const [i, ch] of [...text].entries()) {
    const a = mid + ((at + widths[i]! / 2) / r) * (bottom ? -1 : 1);
    at += widths[i]!;
    ctx.save();
    ctx.translate(SIZE / 2 + Math.sin(a) * r, SIZE / 2 - Math.cos(a) * r);
    ctx.rotate(bottom ? a + Math.PI : a);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }
}

/** A line of spaced capitals, centred. */
function spaced(ctx: CanvasRenderingContext2D, text: string, y: number, px: number, weight: number): void {
  ctx.font = `${weight} ${px}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const gap = px * 0.2;
  const widths = [...text].map((ch) => ctx.measureText(ch).width + gap);
  let x = SIZE / 2 - widths.reduce((a, b) => a + b, 0) / 2;
  for (const [i, ch] of [...text].entries()) {
    ctx.fillText(ch, x + widths[i]! / 2, y);
    x += widths[i]!;
  }
}

function draw(ctx: CanvasRenderingContext2D, p: Palette): void {
  const c = SIZE / 2, R = SIZE / 2;
  const disc = (r: number, fill: string) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(c, c, r * R, 0, Math.PI * 2); ctx.fill(); };
  ctx.fillStyle = p.stone;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // The rim: brass, a band of dark stone for the lettering, brass again.
  disc(0.985, p.brass);
  disc(0.955, p.navy);
  disc(0.795, p.brass);
  disc(0.78, p.stone);
  ctx.fillStyle = p.brass;
  // The class forward, the ship's own name nearest the captain.
  const cls = SHIP.type.toUpperCase().slice(0, 30);
  arcText(ctx, cls, 0.868 * R, 0, cls.length > 20 ? 34 : 42);
  const name = SHIP.name.toUpperCase().slice(0, 28);
  arcText(ctx, name, 0.868 * R, Math.PI, name.length > 18 ? 46 : 58, true);
  // A small star between the two, either side.
  for (const a of [Math.PI / 2, -Math.PI / 2]) {
    ctx.save();
    ctx.translate(c + Math.sin(a) * 0.868 * R, c - Math.cos(a) * 0.868 * R);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 6 : 20, t = (i * Math.PI) / 4;
      ctx.lineTo(Math.sin(t) * r, -Math.cos(t) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // The compass star: sixteen points, the forward one longest, each split into a brass face and a dark one.
  const points: [number, number][] = [];
  for (let i = 0; i < 16; i++) points.push([(i * Math.PI) / 8, i === 0 ? 0.76 : i % 4 === 0 ? 0.68 : i % 2 === 0 ? 0.55 : 0.42]);
  // Shortest first, so the long points lie over them.
  for (const [a, len] of [...points].sort((x, y) => x[1] - y[1])) {
    const half = len > 0.6 ? 0.2 : len > 0.5 ? 0.17 : 0.13, waist = 0.2;
    const tip: [number, number] = [c + Math.sin(a) * len * R, c - Math.cos(a) * len * R];
    for (const [side, fill] of [[-1, p.brass], [1, p.navy]] as const) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + Math.sin(a + side * half) * waist * R, c - Math.cos(a + side * half) * waist * R);
      ctx.lineTo(...tip);
      ctx.closePath();
      ctx.fill();
    }
  }
  // A fine ring through the star.
  ctx.strokeStyle = p.brass;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(c, c, 0.5 * R, 0, Math.PI * 2);
  ctx.stroke();

  // The heart: the name of the game.
  disc(0.33, p.brass);
  disc(0.31, p.navy);
  ctx.fillStyle = p.brass;
  spaced(ctx, "TRAVELLER", c - 44, 40, 600);
  ctx.fillRect(c - 112, c - 12, 224, 3);
  spaced(ctx, "ONE", c + 44, 84, 700);
}

/** The emblem as a disc lying on the floor at (x, z), a hair above it. */
export function buildMedallion(scene: B.Scene, x: number, z: number, radius: number, y = 0.003): B.Mesh {
  const paint = (name: string, p: Palette) => {
    const t = new B.DynamicTexture(name, { width: SIZE, height: SIZE }, scene, true);
    draw(t.getContext() as unknown as CanvasRenderingContext2D, p);
    t.update();
    t.anisotropicFilteringLevel = 16;
    return t;
  };
  const mat = new B.PBRMaterial("medallion", scene);
  mat.albedoTexture = paint("medallionColour", COLOUR);
  mat.metallicTexture = paint("medallionFinish", FINISH);
  mat.useRoughnessFromMetallicTextureAlpha = false;
  mat.useRoughnessFromMetallicTextureGreen = true;
  mat.useMetallnessFromMetallicTextureBlue = true;
  mat.metallic = 1;
  mat.roughness = 1;
  mat.backFaceCulling = false;

  // A fan, with the drawing's left to port (-x) and its top forward (+z).
  const segs = 72;
  const positions = [x, y, z], normals = [0, 1, 0], uvs = [0.5, 0.5], indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    positions.push(x + Math.cos(a) * radius, y, z + Math.sin(a) * radius);
    normals.push(0, 1, 0);
    uvs.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
    if (i < segs) indices.push(0, i + 2, i + 1);
  }
  const mesh = new B.Mesh("medallion", scene);
  const data = new B.VertexData();
  data.positions = positions;
  data.normals = normals;
  data.uvs = uvs;
  data.indices = indices;
  data.applyToMesh(mesh);
  mesh.material = mat;
  mesh.receiveShadows = true;
  mesh.isPickable = false;
  // It never moves.
  mesh.freezeWorldMatrix();
  mesh.doNotSyncBoundingInfo = true;
  return mesh;
}
