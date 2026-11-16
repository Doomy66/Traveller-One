/**
 * The Astrogation star map, drawn from the PlanetHex universe with no hexes.
 *
 * The hexes are still underneath: each system sits at its hex's centre (nudged
 * a little so the map doesn't read as a grid), and jump range and routes are
 * counted in hexes by PlanetHex's own rule. Polities show as soft territory
 * rather than hex borders, and the X-boat network as faint lines.
 *
 * Drag to pan, wheel to zoom, click a system to plot a course to it.
 */
import type { Universe, World } from "../shared/universe";
import { parsecs } from "../shared/universe";
import { subsectorLetter } from "@planethex/location";

export interface StarMapOptions {
  jump: number;
  /** The plotted course, here first, or null for none. */
  onSelect: (target: World | null, course: World[] | null) => void;
}

export interface StarMap {
  dispose(): void;
  /** Choose a destination (as a click on it would), centring the map on it if asked. */
  select(target: World | null, centre?: boolean): void;
  /** The ship moved: recentre and redraw. */
  setHere(here: World): void;
}

const ROOT3 = Math.sqrt(3);

/** Where a hex's system is drawn, in hex-radius units. */
function placeOf(w: World): [number, number] {
  const { col, row } = w.hex;
  // A small, fixed nudge per hex so the systems don't line up like a grid.
  const h = hash(w.at);
  const jx = ((h & 0xff) / 255 - 0.5) * 0.36;
  const jy = (((h >> 8) & 0xff) / 255 - 0.5) * 0.36;
  return [1.5 * (col - 1) + jx, ROOT3 * (row - 1 + (col % 2 === 0 ? 0.5 : 0)) + jy];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Star colour by spectral class. */
const SPECTRAL: Record<string, string> = {
  O: "#9db4ff", B: "#aabfff", A: "#cad7ff", F: "#f6f3ff", G: "#fff1c8", K: "#ffd29a", M: "#ffb079",
};

/** Territory colours; the big four of the Marches get colours people expect. */
function polityColour(code: string): string | null {
  if (!code || code === "Na" || code.startsWith("Na")) return null;
  if (code.startsWith("Im")) return "70,130,255";
  if (code.startsWith("Zh")) return "255,80,90";
  if (code.startsWith("Sw")) return "240,200,70";
  if (code.startsWith("Da")) return "90,220,140";
  const h = hash(code);
  return `${100 + (h & 0x7f)},${100 + ((h >> 7) & 0x7f)},${100 + ((h >> 14) & 0x7f)}`;
}

/** Fewest jumps from a to b, each within `jump` parsecs, or null. */
export function plotCourse(u: Universe, a: World, b: World, jump: number): World[] | null {
  if (a === b) return [a];
  const prev = new Map<World, World>([[a, a]]);
  let frontier = [a];
  while (frontier.length) {
    const next: World[] = [];
    for (const w of frontier) {
      for (const n of u.worlds) {
        if (prev.has(n) || parsecs(w, n) > jump) continue;
        prev.set(n, w);
        if (n === b) {
          const path = [b];
          for (let p = w; p !== a; p = prev.get(p)!) path.unshift(p);
          path.unshift(a);
          return path;
        }
        next.push(n);
      }
    }
    frontier = next;
  }
  return null;
}

/** Where the map was looking when last closed, so a redraw does not lose it. */
let lastView: { at: string; cx: number; cy: number; scale: number } | null = null;

export function mountStarMap(host: HTMLElement, u: Universe, start: World, opts: StarMapOptions): StarMap {
  const canvas = document.createElement("canvas");
  host.append(canvas);
  const ctx = canvas.getContext("2d")!;
  // Everything that only changes when the view does is drawn here once.
  const layer = document.createElement("canvas");
  const lctx = layer.getContext("2d")!;

  let here = start;
  let target: World | null = null;
  let course: World[] | null = null;
  let hover: World | null = null;
  let dirty = true;
  let raf = 0;
  let w = 0, h = 0;

  // View: the map point at the centre of the screen and pixels per hex radius;
  // kept from the last time the map was shown from the same place.
  let [cx, cy] = placeOf(here);
  let scale = 30;
  if (lastView && lastView.at === here.at) ({ cx, cy, scale } = lastView);
  const toScreen = (x: number, y: number): [number, number] => [w / 2 + (x - cx) * scale, h / 2 + (y - cy) * scale];
  const places = new Map(u.worlds.map((world) => [world, placeOf(world)]));
  const screenOf = (world: World) => { const [x, y] = places.get(world)!; return toScreen(x, y); };

  const resize = () => {
    const r = host.getBoundingClientRect();
    const dpr = devicePixelRatio;
    w = r.width; h = r.height;
    for (const c of [canvas, layer]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (scale === 30) scale = Math.min(w / 13, h / 19); // about a subsector across
    dirty = true;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // Territory: a soft blob per world, drawn small and scaled up so it blurs.
  const territory = document.createElement("canvas");
  {
    const px = 6; // pixels per hex radius on the territory canvas
    const [maxX, maxY] = [1.5 * 32 + 2, ROOT3 * 41 + 2];
    territory.width = Math.ceil(maxX * px);
    territory.height = Math.ceil(maxY * px);
    const t = territory.getContext("2d")!;
    for (const world of u.worlds) {
      const c = polityColour(world.allegiance);
      if (!c) continue;
      const [x, y] = places.get(world)!;
      const g = t.createRadialGradient(x * px + px, y * px + px, 0, x * px + px, y * px + px, 2.6 * px);
      g.addColorStop(0, `rgba(${c},0.2)`);
      g.addColorStop(1, `rgba(${c},0)`);
      t.fillStyle = g;
      t.fillRect(x * px - 2 * px, y * px - 2 * px, 6 * px, 6 * px);
    }
  }

  const drawLayer = () => {
    const c = lctx;
    c.clearRect(0, 0, w, h);

    // Backdrop nebulae, fixed to the screen.
    for (const [fx, fy, rad, col] of [[0.72, 0.28, 0.65, "60,40,110"], [0.18, 0.82, 0.5, "20,80,110"]] as const) {
      const g = c.createRadialGradient(w * fx, h * fy, 0, w * fx, h * fy, w * rad);
      g.addColorStop(0, `rgba(${col},0.22)`);
      g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }

    // Territory, stretched to the view.
    const [ox, oy] = toScreen(-1, -1);
    c.imageSmoothingEnabled = true;
    c.drawImage(territory, ox, oy, (territory.width / 6) * scale, (territory.height / 6) * scale);

    // Subsector names, large and faint, when zoomed out far enough to need them.
    if (scale < 40) {
      c.textAlign = "center";
      c.font = `600 ${Math.max(14, scale * 0.9)}px Segoe UI, sans-serif`;
      c.fillStyle = "rgba(160,190,230,0.13)";
      for (const [letter, name] of u.subsectorNames) {
        const i = letter.charCodeAt(0) - 65;
        const [x, y] = toScreen(1.5 * ((i % 4) * 8 + 3.5), ROOT3 * (Math.floor(i / 4) * 10 + 4.75));
        c.fillText(name.toUpperCase(), x, y);
      }
    }

    // X-boat routes.
    c.strokeStyle = "rgba(170,210,255,0.22)";
    c.lineWidth = 1;
    c.beginPath();
    for (const r of u.routes) {
      if (r.kind !== "xboat") continue;
      const a = u.byHex.get(r.from), b = u.byHex.get(r.to);
      if (!a || !b) continue;
      const [ax, ay] = screenOf(a), [bx, by] = screenOf(b);
      c.moveTo(ax, ay); c.lineTo(bx, by);
    }
    c.stroke();

    // Jump range around the ship: a soft disc, not a ring of hexes.
    const [hx, hy] = screenOf(here);
    const jr = ROOT3 * scale * (opts.jump + 0.45);
    const range = c.createRadialGradient(hx, hy, jr * 0.2, hx, hy, jr);
    range.addColorStop(0, "rgba(95,212,255,0.10)");
    range.addColorStop(0.92, "rgba(95,212,255,0.06)");
    range.addColorStop(1, "rgba(95,212,255,0)");
    c.fillStyle = range;
    c.beginPath(); c.arc(hx, hy, jr, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(95,212,255,0.35)";
    c.setLineDash([4, 8]);
    c.beginPath(); c.arc(hx, hy, jr, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);

    // Systems.
    const labels = scale > 22;
    for (const world of u.worlds) {
      const [x, y] = screenOf(world);
      if (x < -60 || y < -60 || x > w + 60 || y > h + 60) continue;
      const d = parsecs(here, world);
      const near = d <= opts.jump;
      const p = world.profile;
      const col = SPECTRAL[world.stars.primary.spectral] ?? "#ffffff";
      const size = (p.starport === "A" ? 4.4 : p.starport === "B" ? 3.8 : p.starport === "X" ? 2.2 : 3.1) * Math.min(1.4, Math.max(0.6, scale / 34));
      const g = c.createRadialGradient(x, y, 0, x, y, size * 5);
      g.addColorStop(0, col + (near ? "cc" : "70"));
      g.addColorStop(1, col + "00");
      c.fillStyle = g;
      c.beginPath(); c.arc(x, y, size * 5, 0, Math.PI * 2); c.fill();
      c.fillStyle = col;
      c.globalAlpha = near ? 1 : 0.7;
      c.beginPath(); c.arc(x, y, size * 0.62, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1;
      if (world.zone === "A" || world.zone === "R") {
        c.strokeStyle = world.zone === "A" ? "rgba(255,190,80,0.75)" : "rgba(255,80,80,0.85)";
        c.beginPath(); c.arc(x, y, size * 3, 0, Math.PI * 2); c.stroke();
      }
      if (world.pbg.gasGiants > 0) {
        c.fillStyle = "rgba(200,220,255,0.65)";
        c.beginPath(); c.arc(x + size * 2.4, y - size * 2.1, Math.max(1.2, size * 0.38), 0, Math.PI * 2); c.fill();
      }
      if (labels || near) {
        c.font = `${Math.max(10, Math.min(14, scale * 0.34))}px Segoe UI, sans-serif`;
        c.textAlign = "center";
        c.fillStyle = near ? "#cfe8ff" : "rgba(160,190,215,0.62)";
        c.fillText(world.name, x, y + size * 2 + Math.max(10, scale * 0.36));
      }
    }
    c.textAlign = "start";
  };

  const draw = (now: number) => {
    if (dirty) { drawLayer(); dirty = false; }
    const t = now / 1000;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(layer, 0, 0, w, h);

    // The plotted course.
    if (course && course.length > 1) {
      ctx.strokeStyle = course.length === 2 ? "#5fd4ff" : "#ffc96b";
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -t * 24;
      ctx.beginPath();
      course.forEach((s, i) => { const [x, y] = screenOf(s); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      for (const s of course.slice(1, -1)) {
        const [x, y] = screenOf(s);
        ctx.strokeStyle = "rgba(255,201,107,0.8)";
        ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
      }
    }

    for (const s of [hover, target]) {
      if (!s) continue;
      const [x, y] = screenOf(s);
      ctx.font = "600 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(s.name, x, y - 14);
      ctx.textAlign = "start";
    }

    // The ship pulses.
    const [hx, hy] = screenOf(here);
    const p = (Math.sin(t * 2.5) + 1) / 2;
    ctx.strokeStyle = `rgba(255,255,255,${0.4 + p * 0.5})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(hx, hy, 10 + p * 4, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1;

    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);

  const nearest = (e: MouseEvent): World | null => {
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best: World | null = null, bd = Math.max(10, scale * 0.7);
    for (const s of u.worlds) {
      const [x, y] = screenOf(s);
      const d = Math.hypot(x - mx, y - my);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  };

  let drag: { x: number; y: number; moved: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (drag && e.buttons & 1) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX; drag.y = e.clientY;
      cx -= dx / scale; cy -= dy / scale;
      dirty = true;
      return;
    }
    hover = nearest(e);
    canvas.style.cursor = hover ? "pointer" : "grab";
  });
  canvas.addEventListener("pointerup", (e) => {
    const wasDrag = drag && drag.moved > 5;
    drag = null;
    if (wasDrag) return;
    const s = nearest(e);
    target = s && s !== here ? s : null;
    course = target ? plotCourse(u, here, target, opts.jump) : null;
    opts.onSelect(target, course);
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    // Zoom about the pointer.
    const wx = cx + (mx - w / 2) / scale, wy = cy + (my - h / 2) / scale;
    scale = Math.min(140, Math.max(5, scale * Math.pow(1.0015, -e.deltaY)));
    cx = wx - (mx - w / 2) / scale; cy = wy - (my - h / 2) / scale;
    dirty = true;
  }, { passive: false });

  return {
    dispose() { lastView = { at: here.at, cx, cy, scale }; cancelAnimationFrame(raf); ro.disconnect(); canvas.remove(); },
    select(s, centre = false) {
      target = s && s !== here ? s : null;
      course = target ? plotCourse(u, here, target, opts.jump) : null;
      if (target && centre) [cx, cy] = places.get(target)!;
      dirty = true;
      opts.onSelect(target, course);
    },
    setHere(next) {
      here = next;
      [cx, cy] = placeOf(here);
      target = null; course = null;
      dirty = true;
    },
  };
}

/** The subsector a world is in, by letter. */
export function letterOf(w: World): string {
  return subsectorLetter(w.hex);
}
