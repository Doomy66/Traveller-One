import * as B from "@babylonjs/core";

/**
 * Displays set into a round room's wall, between its ribs: readouts of no
 * particular meaning (bars, traces, plots, blocks standing for text). They
 * never change: every readout is drawn once into one shared picture as the
 * bridge is built, and all of them are one mesh, so the lot costs one draw
 * call and nothing from frame to frame.
 */

/** One display: where on the wall (angle from dead ahead, radians), its size, and the height of its middle. */
export interface WallScreen {
  a: number;
  w: number;
  h: number;
  y: number;
}

const COLS = 4, ROWS = 3;
const CELL_W = 512, CELL_H = 341;

/** A flat panel standing just off the wall at angle a, facing the room's centre: its four corners and their place in the picture. */
function panel(
  positions: number[], normals: number[], uvs: number[], indices: number[],
  cx: number, cz: number, r: number, s: WallScreen, uv: [number, number, number, number],
): void {
  // Seen from the middle of the room, a grows to the right.
  const px = cx + r * Math.sin(s.a), pz = cz + r * Math.cos(s.a);
  const tx = Math.cos(s.a), tz = -Math.sin(s.a);
  const base = positions.length / 3;
  const [u0, v0, u1, v1] = uv;
  for (const [side, up, u, v] of [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]] as const) {
    positions.push(px + tx * side * s.w / 2, s.y + up * s.h / 2, pz + tz * side * s.w / 2);
    normals.push(-Math.sin(s.a), 0, -Math.cos(s.a));
    uvs.push(u, v);
  }
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function lit(scene: B.Scene, name: string, tex: B.Texture, strength: number): B.StandardMaterial {
  const m = new B.StandardMaterial(name, scene);
  // The picture alone gives the light, at this strength. (An emissive colour would be added
  // to it, not multiplied: the whole display then shows white.)
  tex.level = strength;
  m.emissiveTexture = tex;
  m.emissiveColor = B.Color3.Black();
  m.disableLighting = true;
  m.backFaceCulling = false;
  return m;
}

function meshOf(scene: B.Scene, name: string, positions: number[], normals: number[], uvs: number[], indices: number[], mat: B.Material): B.Mesh {
  const mesh = new B.Mesh(name, scene);
  const data = new B.VertexData();
  data.positions = positions;
  data.normals = normals;
  data.uvs = uvs;
  data.indices = indices;
  data.applyToMesh(mesh);
  mesh.material = mat;
  mesh.isPickable = false;
  // They never move.
  mesh.freezeWorldMatrix();
  mesh.doNotSyncBoundingInfo = true;
  return mesh;
}

/** Up to twelve readouts on the wall of a room of radius r round (cx, cz). A screen narrower than the rest shows the left of its picture. */
export function buildWallReadouts(scene: B.Scene, cx: number, cz: number, r: number, screens: WallScreen[]): B.Mesh {
  const tex = new B.DynamicTexture("wallReadouts", { width: COLS * CELL_W, height: ROWS * CELL_H }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const widest = Math.max(...screens.map((s) => s.w));
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  screens.slice(0, COLS * ROWS).forEach((s, i) => {
    const col = i % COLS, row = Math.floor(i / COLS);
    ctx.save();
    ctx.translate(col * CELL_W, row * CELL_H);
    ctx.beginPath();
    ctx.rect(0, 0, CELL_W, CELL_H);
    ctx.clip();
    readout(ctx, i);
    ctx.restore();
    // The picture's top row is the top of the texture.
    const u0 = col / COLS, v1 = 1 - row / ROWS;
    panel(positions, normals, uvs, indices, cx, cz, r, s, [u0, v1 - 1 / ROWS, u0 + (s.w / widest) / COLS, v1]);
  });
  tex.update();
  tex.anisotropicFilteringLevel = 8;
  return meshOf(scene, "wallReadouts", positions, normals, uvs, indices, lit(scene, "wallReadouts", tex, 0.85));
}

const CYAN = "120, 200, 255", AMBER = "255, 176, 72", RED = "255, 84, 64", GREEN = "110, 230, 150";

/** One readout, in a cell CELL_W x CELL_H: a frame, a heading of blocks, and one of eight kinds of picture. The same every time for the same n. */
function readout(ctx: CanvasRenderingContext2D, n: number): void {
  let seed = 101 + n * 7919;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const W = CELL_W, H = CELL_H;
  const main = n % 5 === 3 ? AMBER : CYAN;
  const ink = (c: string, a: number) => `rgba(${c}, ${a})`;

  ctx.fillStyle = "#040a12";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = ink(main, 0.55);
  ctx.lineWidth = 2;
  ctx.strokeRect(7, 7, W - 14, H - 14);
  // Heading: a tab and some words that are only blocks.
  ctx.fillStyle = ink(main, 0.9);
  ctx.fillRect(16, 16, 46, 14);
  let x = 70;
  for (let i = 0; i < 4; i++) {
    const w = 18 + rnd() * 50;
    ctx.fillStyle = ink(main, 0.35 + rnd() * 0.3);
    ctx.fillRect(x, 19, w, 8);
    x += w + 8;
  }
  ctx.fillStyle = ink(rnd() < 0.3 ? RED : GREEN, 0.9);
  ctx.fillRect(W - 34, 16, 18, 14);
  ctx.fillStyle = ink(main, 0.3);
  ctx.fillRect(16, 38, W - 32, 1);
  // Along the foot: ticks.
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = ink(main, i % 5 ? 0.25 : 0.6);
    ctx.fillRect(18 + i * 12, H - 22, 2, i % 5 ? 5 : 9);
  }

  const x0 = 20, y0 = 50, w = W - 40, h = H - 84;
  const words = (bx: number, by: number, rows: number, width: number, colour = main) => {
    for (let r = 0; r < rows; r++) {
      let wx = bx;
      while (wx < bx + width - 20) {
        const ww = 8 + rnd() * 34;
        ctx.fillStyle = ink(rnd() < 0.08 ? AMBER : colour, 0.3 + rnd() * 0.45);
        ctx.fillRect(wx, by + r * 13, Math.min(ww, bx + width - wx), 6);
        wx += ww + 6;
      }
    }
  };
  const grid = (cols: number, rows: number, alpha = 0.14) => {
    ctx.strokeStyle = ink(main, alpha);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= cols; i++) { ctx.moveTo(x0 + (w * i) / cols, y0); ctx.lineTo(x0 + (w * i) / cols, y0 + h); }
    for (let j = 0; j <= rows; j++) { ctx.moveTo(x0, y0 + (h * j) / rows); ctx.lineTo(x0 + w, y0 + (h * j) / rows); }
    ctx.stroke();
  };

  switch (n % 8) {
    case 0: {
      // Bars.
      grid(1, 5);
      const bars = 18;
      for (let i = 0; i < bars; i++) {
        const v = 0.15 + rnd() * 0.8, bw = w / bars - 5;
        ctx.fillStyle = ink(v > 0.85 ? RED : v > 0.7 ? AMBER : main, 0.8);
        ctx.fillRect(x0 + i * (w / bars) + 2, y0 + h * (1 - v), bw, h * v);
      }
      break;
    }
    case 1: {
      // Traces.
      grid(12, 6);
      for (const [c, amp] of [[main, 0.3], [GREEN, 0.18], [AMBER, 0.1]] as const) {
        const f1 = 1 + rnd() * 4, f2 = 5 + rnd() * 9, ph = rnd() * 6, mid = y0 + h * (0.3 + rnd() * 0.4);
        ctx.strokeStyle = ink(c, 0.9);
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= 120; i++) {
          const t = i / 120;
          const y = mid + h * amp * (Math.sin(t * f1 * 6.28 + ph) * 0.7 + Math.sin(t * f2 * 6.28) * 0.3);
          if (i) ctx.lineTo(x0 + t * w, y); else ctx.moveTo(x0 + t * w, y);
        }
        ctx.stroke();
      }
      break;
    }
    case 2: {
      // A plot round a centre, with contacts.
      const cx = x0 + h / 2 + 6, cy = y0 + h / 2, R = h / 2 - 2;
      ctx.strokeStyle = ink(main, 0.4);
      ctx.lineWidth = 1.5;
      for (const k of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(cx, cy, R * k, 0, Math.PI * 2); ctx.stroke(); }
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 6; ctx.moveTo(cx - Math.cos(a) * R, cy - Math.sin(a) * R); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); }
      ctx.stroke();
      const sweep = rnd() * 6.28;
      ctx.fillStyle = ink(main, 0.16);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, sweep, sweep + 0.7); ctx.closePath(); ctx.fill();
      for (let i = 0; i < 9; i++) {
        const a = rnd() * 6.28, d = Math.sqrt(rnd()) * R * 0.95;
        ctx.fillStyle = ink(i < 2 ? RED : i < 4 ? AMBER : GREEN, 0.95);
        ctx.fillRect(cx + Math.cos(a) * d - 3, cy + Math.sin(a) * d - 3, 6, 6);
      }
      words(x0 + h + 26, y0 + 6, Math.floor(h / 13) - 1, w - h - 26);
      break;
    }
    case 3: {
      // Two columns of words.
      words(x0, y0 + 4, Math.floor(h / 13), w / 2 - 12);
      words(x0 + w / 2 + 12, y0 + 4, Math.floor(h / 13), w / 2 - 12);
      ctx.fillStyle = ink(main, 0.3);
      ctx.fillRect(x0 + w / 2, y0, 1, h);
      break;
    }
    case 4: {
      // Dials.
      for (let i = 0; i < 3; i++) {
        const cx = x0 + (w * (i + 0.5)) / 3, cy = y0 + h * 0.42, R = Math.min(w / 6, h * 0.4) - 8, v = 0.2 + rnd() * 0.75;
        ctx.lineWidth = 9;
        ctx.strokeStyle = ink(main, 0.18);
        ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI * 0.75, Math.PI * 2.25); ctx.stroke();
        ctx.strokeStyle = ink(v > 0.8 ? RED : v > 0.6 ? AMBER : main, 0.95);
        ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * v)); ctx.stroke();
        ctx.fillStyle = ink(main, 0.8);
        ctx.fillRect(cx - 16, cy - 5, 32, 10);
        words(cx - R, y0 + h * 0.86, 2, R * 2);
      }
      break;
    }
    case 5: {
      // A hull in outline, in sections, some of them marked.
      const cy = y0 + h / 2, L = w * 0.84, lx = x0 + w * 0.08;
      const half = (t: number) => h * 0.36 * Math.sin(Math.min(1, t * 1.6) * 1.35) * (t > 0.85 ? (1 - t) / 0.15 * 0.5 + 0.5 : 1);
      ctx.strokeStyle = ink(main, 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) { const t = i / 40; ctx.lineTo(lx + t * L, cy - half(t)); }
      for (let i = 40; i >= 0; i--) { const t = i / 40; ctx.lineTo(lx + t * L, cy + half(t)); }
      ctx.closePath();
      ctx.stroke();
      for (let i = 1; i < 9; i++) {
        const t = i / 9, a = lx + t * L;
        ctx.strokeStyle = ink(main, 0.45);
        ctx.beginPath(); ctx.moveTo(a, cy - half(t)); ctx.lineTo(a, cy + half(t)); ctx.stroke();
        if (rnd() < 0.3) {
          ctx.fillStyle = ink(rnd() < 0.4 ? RED : AMBER, 0.35);
          ctx.fillRect(a, cy - half(t), L / 9, half(t) * 2);
        }
      }
      ctx.strokeStyle = ink(main, 0.35);
      ctx.beginPath(); ctx.moveTo(lx, cy); ctx.lineTo(lx + L, cy); ctx.stroke();
      break;
    }
    case 6: {
      // A chart: points, and lines between some of them.
      grid(8, 5, 0.1);
      const pts: [number, number][] = [];
      for (let i = 0; i < 16; i++) pts.push([x0 + 10 + rnd() * (w - 20), y0 + 8 + rnd() * (h - 16)]);
      ctx.strokeStyle = ink(main, 0.45);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 1; i < pts.length; i++) {
        if (rnd() < 0.6) { const q = pts[Math.floor(rnd() * i)]!; ctx.moveTo(pts[i]![0], pts[i]![1]); ctx.lineTo(q[0], q[1]); }
      }
      ctx.stroke();
      for (const [i, p] of pts.entries()) {
        ctx.fillStyle = ink(i === 0 ? AMBER : main, 0.95);
        ctx.beginPath(); ctx.arc(p[0], p[1], i === 0 ? 6 : 2.5 + rnd() * 2.5, 0, Math.PI * 2); ctx.fill();
        if (rnd() < 0.5) { ctx.fillStyle = ink(main, 0.5); ctx.fillRect(p[0] + 8, p[1] - 3, 14 + rnd() * 22, 5); }
      }
      break;
    }
    default: {
      // A table of cells, some hot.
      const cols = 16, rows = 8, cw = w / cols, ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const v = rnd();
          ctx.fillStyle = ink(v > 0.93 ? RED : v > 0.82 ? AMBER : main, 0.12 + v * 0.6);
          ctx.fillRect(x0 + c * cw + 1.5, y0 + r * ch + 1.5, cw - 3, ch - 3);
        }
      }
    }
  }
}
