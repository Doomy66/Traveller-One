/**
 * What a fight on foot's attacks look like from above (the user's, 25 December 2026): beams, streaks, slashes and blasts,
 * drawn over the deck for as long as they last. What each one is comes from the fight (ground/fight.ts Fx); the colours of
 * a beam are ship combat's (bridge/pirate.ts), ours blue and theirs red. ground3d.ts draws the same in three dimensions.
 */
import type { Fighter, Fx } from "../shared/ground/fight";
import { inAir, METRES, OPEN, WALL, type Field } from "../shared/ground/field";
import { mixedUnit } from "../shared/seeded";
import { line, metres } from "../shared/ground/sight";

/** One to draw: when it starts and how long it lasts, ms; whether it is ours; the squares a blast reached. */
export interface Shown extends Fx { start: number; lasts: number; ours: boolean; /** Whoever fired is out of our sight: only the last of it is seen. */ unseen: boolean; reach: number[] }

/** Somebody to draw: where, in what colour and with what on them; `ring` for whose turn it is or the target, `hollow` where one was last seen, `blip` somebody the ship's sensors show, whom nobody of ours can see; `gone` out of the fight. */
export interface Mark { f: Fighter; at: number; fill: string; text: string; ring?: string; hollow?: true; blip?: true; gone?: true; small?: boolean; /** What ours is called, and the colour they wear, to tell them apart by; the chance of hitting an enemy. */ name?: string; band?: string; odds?: string }
/** Somebody the ship's sensors show, in either view and in the key: a diamond with a dot in it, `r` from the middle to each point. */
export function drawBlip(c: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string): void {
  c.save();
  c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath();
  c.fillStyle = "rgba(2, 6, 12, 0.75)"; c.fill(); c.strokeStyle = colour; c.lineWidth = Math.max(1.5, r * 0.2); c.lineJoin = "round"; c.stroke();
  c.beginPath(); c.arc(x, y, r * 0.28, 0, 7); c.fillStyle = colour; c.fill();
  c.restore();
}
/** Every edge between two squares of a level that is a wall or a door, once: its ends in squares, what it is (WALL, or a door's id), and the squares either side (-1 for none). */
export interface Edge { x0: number; y0: number; x1: number; y1: number; what: number; a: number; b: number }
export function edgesOn(f: Field, level: number): Edge[] {
  const out: Edge[] = [];
  for (const c of f.squares) if (c.level === level) for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
    const j = f.at(level, c.x + dx, c.y + dy), what = j < 0 ? WALL : f.between(c.i, j);
    if (what === OPEN || (j >= 0 && (dx < 0 || dy < 0))) continue;
    const x = c.x + (dx > 0 ? 1 : 0), y = c.y + (dy > 0 ? 1 : 0);
    out.push({ x0: x, y0: y, x1: x + (dx ? 0 : 1), y1: y + (dx ? 1 : 0), what, a: c.i, b: j });
  }
  return out;
}
/** Which side of its mark a miss goes by. */
export const missedBy = (x: Shown): 1 | -1 => (Math.floor(x.start) % 2 ? 1 : -1);

/** How long each lasts, ms, and the gap between those in one go (full auto, everybody in a blast). */
const LASTS: Readonly<Record<Fx["how"], number>> = { laser: 420, stun: 380, plasma: 560, slug: 300, pellets: 260, rocket: 300, thrown: 380, blow: 280, blast: 650 }, GAP = 90;
/** What is let off by some new lines of the log, in order: a blast once, however many it caught, when whatever carried it lands. */
export function staged(f: Field, shut: Parameters<typeof line>[1], news: readonly Fx[], now: number, ours: (id: string) => boolean, seen: (id: string) => boolean): Shown[] {
  const out: Shown[] = [], blasts = new Set<string>();
  let at = now;
  const reach = (from: number, r: number) => f.squares.filter((s) => s.level === f.squares[from]!.level && metres(f, from, s.i) <= r && (s.i === from || !!line(f, shut, from, s.i))).map((s) => s.i);
  const goOff = (x: Fx, start: number) => {
    const key = `${x.by}|${x.to}`;
    if (blasts.has(key)) return;
    blasts.add(key);
    out.push({ ...x, how: "blast", from: x.to, start, lasts: LASTS.blast, ours: ours(x.by), unseen: false, reach: reach(x.to, x.blast!) });
  };
  for (const x of news) {
    if (x.how === "blast") { goOff(x, at); continue; }
    out.push({ ...x, start: at, lasts: LASTS[x.how] + 60 * ((x.rounds ?? 1) - 1), ours: ours(x.by), unseen: !ours(x.by) && !seen(x.by), reach: [] });
    if (x.blast) goOff(x, at + LASTS[x.how]); else at += GAP;
  }
  return out;
}
/** What a shot or a blast left on the floor, or on a wall (`wall`: which way it faces): where, in squares, how big, and when it was made. A blast's goes no further than the blast did. */
export interface Scar { level: number; x: number; y: number; r: number; burn: boolean; at: number; wall?: [number, number]; reach?: number[] }
/** Where a shot that missed goes: past its mark to one side, into a wall or down to the floor a few metres on. */
function strays(f: Field, shut: Parameters<typeof line>[1], x: Shown, jitter: number): Pick<Scar, "x" | "y" | "wall"> | null {
  const a = f.squares[x.from]!, b = f.squares[x.to]!, far = Math.hypot(b.x - a.x, b.y - a.y);
  if (!far) return null;
  const ux = (b.x - a.x) / far, uy = (b.y - a.y) / far, side = missedBy(x) * 0.36 + jitter, STEP = 0.08;
  let px = b.x + 0.5 - uy * side, py = b.y + 0.5 + ux * side, at = f.at(b.level, Math.floor(px), Math.floor(py));
  if (at < 0) return null;
  const stopped = (j: number) => { const e = j < 0 ? WALL : f.between(at, j); return e !== OPEN && !(e >= 0 && shut.open[e]); };
  for (let gone = 0; gone < 2.6 + jitter * 3; gone += STEP) {
    const nx = px + ux * STEP, ny = py + uy * STEP, cx = Math.floor(nx) - Math.floor(px), cy = Math.floor(ny) - Math.floor(py), open = f.rooms[f.squares[at]!.room]!.open;
    if (cx) { const j = f.at(b.level, Math.floor(nx), Math.floor(py)); if (stopped(j)) return j < 0 && open ? null : { x: cx > 0 ? Math.floor(nx) : Math.floor(px), y: py, wall: [-cx, 0] }; at = j; }
    if (cy) { const j = f.at(b.level, Math.floor(nx), Math.floor(ny)); if (stopped(j)) return j < 0 && open ? null : { x: nx, y: cy > 0 ? Math.floor(ny) : Math.floor(py), wall: [0, -cy] }; at = j; }
    px = nx; py = ny;
  }
  return { x: px, y: py };
}
/** The marks one leaves behind it. */
export function scarsOf(f: Field, shut: Parameters<typeof line>[1], x: Shown): Scar[] {
  if (inAir(f, x.to) || x.how === "stun" || x.how === "thrown" || x.how === "blow" || x.how === "rocket") return [];
  const b = f.squares[x.to]!, at = x.start + x.lasts * 0.6, level = b.level;
  if (x.how === "blast") return [{ level, x: b.x + 0.5, y: b.y + 0.5, r: (x.blast! / METRES) * 0.6, burn: true, at, reach: x.reach }];
  if (x.hit) return x.how === "plasma" ? [{ level, x: b.x + 0.5, y: b.y + 0.5, r: 0.8, burn: true, at }] : [];
  const n = x.how === "pellets" ? 5 : Math.min(6, x.rounds ?? 1), spread = x.how === "pellets" ? 0.4 : n > 1 ? 0.55 : 0;
  return Array.from({ length: n }, (_, i) => strays(f, shut, x, (mixedUnit(`${x.start}|${i}`) - 0.5) * spread)).flatMap((p) => (p ? [{ ...p, level, r: x.how === "plasma" ? 0.7 : x.how === "laser" ? 0.16 : 0.07, burn: x.how === "laser" || x.how === "plasma", at }] : []));
}
/** One drawn on the deck. `X` and `Y` turn squares into the canvas's pixels, `k` to a square. */
export function drawScar(c: CanvasRenderingContext2D, s: Scar, X: (x: number) => number, Y: (y: number) => number, k: number, f: Field): void {
  const x = X(s.x), y = Y(s.y), r = Math.max(1.5, s.r * k);
  c.save();
  if (s.reach) { c.beginPath(); for (const i of s.reach) { const q = f.squares[i]!; c.rect(X(q.x), Y(q.y), k + 0.5, k + 0.5); } c.clip(); }
  if (s.burn) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(6, 5, 4, 0.9)"); g.addColorStop(0.5, "rgba(14, 10, 8, 0.65)"); g.addColorStop(1, "rgba(20, 14, 10, 0)");
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    // Streaks thrown out from the middle of a blast.
    if (s.reach) { c.strokeStyle = "rgba(8, 6, 5, 0.4)"; c.lineCap = "round"; for (let n = 0; n < 16; n++) { const u = mixedUnit(`${s.x}|${s.y}|${n}`), v = mixedUnit(`${s.x}|${s.y}|${n}v`), a = (n + u) * (Math.PI / 8); c.lineWidth = Math.max(1, k * (0.05 + 0.1 * v)); c.beginPath(); c.moveTo(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45); c.lineTo(x + Math.cos(a) * r * (0.8 + 0.5 * v), y + Math.sin(a) * r * (0.8 + 0.5 * v)); c.stroke(); } }
  } else { c.fillStyle = "rgba(210, 215, 220, 0.45)"; c.beginPath(); c.arc(x, y, r * 1.5, 0, 7); c.fill(); c.fillStyle = "#050506"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
  c.restore();
}

/** The way somebody would go if they were sent: its squares, how many of its steps they can do this turn, what it comes to in a few words, and whether they would be covered at the end of it. */
export interface Trace { way: number[]; reach: number; text: string; safe: "none" | "some" | "all" | "empty" }
const SAFE = { none: "#ff8a7a", some: "#ffc96b", all: "#7dffb0", empty: "#e8f2f8" } as const;
/** It drawn over the deck: `place` as drawFx's, `k` a square's size there. */
export function drawTrace(c: CanvasRenderingContext2D, t: Trace, k: number, place: (i: number) => [number, number] | null): void {
  const at = t.way.map(place), run = (from: number, to: number) => { c.beginPath(); let on = false; for (let i = from; i <= to; i++) { const p = at[i]; if (!p) { on = false; continue; } if (on) c.lineTo(...p); else c.moveTo(...p); on = true; } c.stroke(); };
  c.save(); c.lineCap = c.lineJoin = "round";
  for (const [wide, dark] of [[5, true], [2.5, false]] as const) {
    c.lineWidth = wide; c.setLineDash([]); c.strokeStyle = dark ? "rgba(2, 6, 12, 0.7)" : "#b8ff5c"; run(0, t.reach);
    if (t.reach < t.way.length - 1) { c.setLineDash([2, 6]); c.strokeStyle = dark ? "rgba(2, 6, 12, 0.5)" : "rgba(214, 232, 245, 0.75)"; run(t.reach, t.way.length - 1); }
  }
  c.setLineDash([]);
  const end = at[t.reach];
  if (end) {
    const r = Math.max(5, Math.min(12, k * 0.3)), colour = SAFE[t.safe];
    c.lineWidth = 2.5; c.strokeStyle = colour; c.fillStyle = "rgba(2, 6, 12, 0.6)"; c.beginPath(); c.arc(end[0], end[1], r, 0, 7); c.fill(); c.stroke();
    c.font = "600 12px Segoe UI, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    const w = c.measureText(t.text).width + 14, y = end[1] + r + 15;
    c.fillStyle = "rgba(2, 6, 12, 0.88)"; c.strokeStyle = colour; c.lineWidth = 1; c.beginPath(); c.roundRect(end[0] - w / 2, y - 10, w, 20, 5); c.fill(); c.stroke();
    c.fillStyle = colour; c.fillText(t.text, end[0], y + 0.5);
  }
  c.restore();
}

/** When the last of them is over. */
export const doneBy = (list: readonly Shown[]): number => list.reduce((t, x) => Math.max(t, x.start + x.lasts), 0);

const BEAM = { ours: "140, 204, 255", theirs: "255, 84, 48" }, FIRE = "255, 214, 130";
/** Draw them as they are at a time. `place` gives a square's middle on the canvas, or null if it isn't on the level shown; `k`, a square's size. */
export function drawFx(c: CanvasRenderingContext2D, list: readonly Shown[], now: number, k: number, place: (i: number) => [number, number] | null): void {
  c.lineCap = "round";
  for (const x of list) {
    const t = (now - x.start) / x.lasts, b = place(x.to), a = place(x.from);
    if (t < 0 || t >= 1 || !b || !a) continue;
    const beam = x.ours ? BEAM.ours : BEAM.theirs, dx = b[0] - a[0], dy = b[1] - a[1], far = Math.hypot(dx, dy) || 1, ux = dx / far, uy = dy / far;
    // A miss goes by to one side, and on past.
    const side = x.hit ? 0 : missedBy(x) * k * 0.4, over = x.hit ? 0 : k * 2.2, ex = b[0] + ux * over - uy * side, ey = b[1] + uy * over + ux * side;
    const from = x.unseen ? 0.75 : Math.min(0.3, (k * 0.45) / far), at = (p: number): [number, number] => [a[0] + (ex - a[0]) * p, a[1] + (ey - a[1]) * p];
    const stroke = (p: number, q: number, colour: string, wide: number) => { const m = at(Math.max(from, p)), n = at(Math.max(from, Math.min(1, q))); c.strokeStyle = colour; c.lineWidth = wide; c.beginPath(); c.moveTo(...m); c.lineTo(...n); c.stroke(); };
    const glow = (px: number, py: number, r: number, colour: string, alpha: number) => { const g = c.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`); g.addColorStop(0.35, `rgba(${colour}, ${alpha * 0.85})`); g.addColorStop(1, `rgba(${colour}, 0)`); c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill(); };
    const muzzle = (r: number, p: number) => { if (!x.unseen && p < 0.35) glow(...at(from), r, FIRE, 1 - p / 0.35); };
    const struck = (p: number, colour: string) => { if (x.hit && p > 0) glow(b[0], b[1], k * (0.5 + 0.5 * p), colour, 1 - p); };
    if (x.how === "laser") {
      const on = 1 - t * t;
      stroke(0, 1, `rgba(${beam}, ${0.3 * on})`, Math.max(5, k * 0.42)); stroke(0, 1, `rgba(${beam}, ${0.9 * on})`, Math.max(2.2, k * 0.15)); stroke(0, 1, `rgba(255, 255, 255, ${on})`, Math.max(1, k * 0.05));
      struck(t, beam);
    } else if (x.how === "stun") {
      // Rings along the way.
      for (let n = 0; n < 4; n++) { const p = t * 1.5 - n * 0.13; if (p < from || p > 1) continue; const [px, py] = at(p); c.strokeStyle = `rgba(190, 150, 255, ${1 - t * 0.6})`; c.lineWidth = 2; c.beginPath(); c.arc(px, py, k * (0.12 + 0.3 * p), 0, 7); c.stroke(); }
      struck(Math.max(0, t * 1.5 - 0.7), "190, 150, 255");
    } else if (x.how === "plasma") {
      const p = Math.min(1, t * 1.8);
      stroke(p - 0.35, p, `rgba(120, 255, 170, ${0.6 * (1 - t)})`, k * 0.3);
      if (p < 1) glow(...at(Math.max(from, p)), k * 0.6, "120, 255, 170", 1); else struck((t - 0.55) / 0.45, "120, 255, 170");
      muzzle(k * 0.9, t);
    } else if (x.how === "slug" || x.how === "pellets") {
      const n = x.rounds ?? 1, each = x.lasts - 60 * (n - 1), fan = x.how === "pellets" ? [-0.09, -0.045, 0, 0.045, 0.09] : [0];
      for (let r = 0; r < n; r++) {
        const p = ((now - x.start) - 60 * r) / each;
        if (p < 0 || p > 1) continue;
        const go = Math.min(1, p * 2.4);
        for (const s of fan) { c.save(); c.translate(a[0], a[1]); c.rotate(s); c.translate(-a[0], -a[1]); if (go < 1) { stroke(go - 0.4, go, `rgba(${FIRE}, 0.95)`, Math.max(1.6, k * 0.09)); stroke(0, go, `rgba(${FIRE}, 0.22)`, 1); } c.restore(); }
        muzzle(k * 0.75, p); if (go >= 1) struck((p - 0.42) / 0.58, FIRE);
      }
    } else if (x.how === "rocket" || x.how === "thrown") {
      const p = t, lift = x.how === "thrown" ? Math.sin(Math.PI * p) * Math.min(k * 2, far * 0.2) : 0, [px, py] = at(Math.max(from, p));
      if (x.how === "rocket") { stroke(p - 0.4, p, "rgba(225, 225, 225, 0.45)", k * 0.22); glow(px, py, k * 0.5, FIRE, 1); muzzle(k, t); } else { c.fillStyle = "#e8f2f8"; c.beginPath(); c.arc(px, py - lift, Math.max(2.5, k * 0.14), 0, 7); c.fill(); }
    } else if (x.how === "blow") {
      const turn = Math.atan2(uy, ux), mx = a[0] + dx * 0.65, my = a[1] + dy * 0.65, sweep = -1.1 + 2.2 * Math.min(1, t * 1.6);
      c.strokeStyle = `rgba(235, 245, 255, ${1 - t})`; c.lineWidth = Math.max(2, k * 0.13); c.beginPath(); c.arc(mx - ux * k * 0.5, my - uy * k * 0.5, k * 0.75, turn - 1.1, turn + sweep); c.stroke();
      struck(t, "255, 120, 90");
    } else {
      // A blast: everywhere it reaches, spreading from its middle, and nothing behind a wall.
      const r = (x.blast! / METRES) * k, front = Math.min(1, t * 3), fade = 1 - t;
      c.save(); c.beginPath();
      for (const i of x.reach) { const p = place(i); if (p) c.rect(p[0] - k / 2, p[1] - k / 2, k + 0.5, k + 0.5); }
      c.clip();
      const g = c.createRadialGradient(b[0], b[1], 0, b[0], b[1], Math.max(1, r * front));
      g.addColorStop(0, `rgba(255, 250, 225, ${fade})`); g.addColorStop(0.45, `rgba(255, 176, 66, ${0.85 * fade})`); g.addColorStop(0.85, `rgba(220, 70, 24, ${0.6 * fade})`); g.addColorStop(1, "rgba(90, 24, 10, 0)");
      c.fillStyle = g; c.beginPath(); c.arc(b[0], b[1], r * front, 0, 7); c.fill();
      c.strokeStyle = `rgba(255, 236, 190, ${0.7 * fade * (1 - front * 0.5)})`; c.lineWidth = 2; c.stroke();
      c.restore();
    }
  }
}
/** How far up a square in the air is drawn, in squares. */
export const AIR_LIFT = 0.45;
export const lifted = (f: Field, i: number): number => (inAir(f, i) ? AIR_LIFT : 0);
