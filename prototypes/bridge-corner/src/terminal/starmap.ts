/**
 * A star map with no hexes drawn. The hexes are still there: positions sit on
 * a Traveller subsector's 8 x 10 hex layout, and jump range is hex distance.
 * The systems here are invented; the game would read them from PlanetHex.
 */

export interface System {
  name: string;
  col: number; // 1-8
  row: number; // 1-10
  port: "A" | "B" | "C" | "D" | "E" | "X";
  uwp: string;
  gasGiant: boolean;
  zone: "" | "A" | "R";
  jx: number; // drawing jitter, in hex widths
  jy: number;
}

function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SYL = ["ka", "ren", "tho", "vel", "mar", "is", "dun", "sel", "or", "qua", "lin", "ash", "tem", "bri", "zo", "nar", "eth", "ul", "cor", "vi"];
const HEXD = "0123456789ABCDEF";

export function makeSubsector(seed = 4417): System[] {
  const rnd = mulberry32(seed);
  const out: System[] = [];
  for (let col = 1; col <= 8; col++) {
    for (let row = 1; row <= 10; row++) {
      if (rnd() > 0.45) continue;
      const n = 2 + Math.floor(rnd() * 2);
      let name = "";
      for (let i = 0; i < n; i++) name += SYL[Math.floor(rnd() * SYL.length)];
      name = name[0]!.toUpperCase() + name.slice(1);
      const ports = ["A", "B", "B", "C", "C", "C", "D", "D", "E", "X"] as const;
      const port = ports[Math.floor(rnd() * ports.length)]!;
      const d = () => HEXD[Math.floor(rnd() * 10)]!;
      out.push({
        name, col, row, port,
        uwp: `${port}${d()}${d()}${d()}${d()}${d()}${d()}-${HEXD[7 + Math.floor(rnd() * 6)]}`,
        gasGiant: rnd() < 0.6,
        zone: rnd() < 0.08 ? "A" : rnd() < 0.02 ? "R" : "",
        jx: (rnd() - 0.5) * 0.3,
        jy: (rnd() - 0.5) * 0.3,
      });
    }
  }
  return out;
}

export function hexLabel(s: { col: number; row: number }): string {
  return `${String(s.col).padStart(2, "0")}${String(s.row).padStart(2, "0")}`;
}

/** Traveller hex distance: columns run down, even columns sit half a hex lower. */
export function hexDistance(a: { col: number; row: number }, b: { col: number; row: number }): number {
  // Offset to cube coordinates, with columns counted from 0 so the lowered
  // (even, 1-based) columns are the odd ones.
  const cube = (c: number, r: number) => {
    const x = c - 1;
    const z = r - Math.floor(x / 2);
    return [x, -x - z, z] as const;
  };
  const [ax, ay, az] = cube(a.col, a.row);
  const [bx, by, bz] = cube(b.col, b.row);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

const PORT_COLOUR: Record<System["port"], string> = {
  A: "#9fe6ff", B: "#7fd0ff", C: "#c9d8e8", D: "#e0c9a0", E: "#d09a7a", X: "#8a7a7a",
};

export interface StarMapOptions {
  jump: number;
  hullTons: number;
  onSelect: (target: System | null, here: System) => void;
}

export function mountStarMap(host: HTMLElement, systems: System[], here: System, opts: StarMapOptions): () => void {
  const canvas = document.createElement("canvas");
  host.append(canvas);
  const ctx = canvas.getContext("2d")!;
  let target: System | null = null;
  let hover: System | null = null;
  let raf = 0;

  // Layout: flat-topped hexes of radius R, never drawn.
  let R = 30, ox = 0, oy = 0;
  const pos = (s: System) => {
    const x = 1.5 * R * (s.col - 1) + s.jx * R * 1.7;
    const y = Math.sqrt(3) * R * (s.row - 1 + (s.col % 2 === 0 ? 0.5 : 0)) + s.jy * R * 1.7;
    return [ox + x, oy + y] as const;
  };

  const resize = () => {
    const r = host.getBoundingClientRect();
    const dpr = window.devicePixelRatio;
    canvas.width = r.width * dpr;
    canvas.height = r.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    R = Math.min(r.width / (1.5 * 7 + 2.6), r.height / (Math.sqrt(3) * 10.5 + 1.2));
    ox = (r.width - 1.5 * R * 7) / 2;
    oy = (r.height - Math.sqrt(3) * R * 9.5) / 2;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const draw = (now: number) => {
    const t = now / 1000;
    const { width: w, height: h } = host.getBoundingClientRect();
    ctx.clearRect(0, 0, w, h);

    // Backdrop: a little nebula and dust, so the map reads as space, not paper.
    const neb = ctx.createRadialGradient(w * 0.7, h * 0.3, 0, w * 0.7, h * 0.3, w * 0.6);
    neb.addColorStop(0, "rgba(60,40,110,0.25)");
    neb.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, w, h);
    const neb2 = ctx.createRadialGradient(w * 0.2, h * 0.8, 0, w * 0.2, h * 0.8, w * 0.5);
    neb2.addColorStop(0, "rgba(20,80,110,0.2)");
    neb2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, w, h);

    // Jump range around the ship, as a soft disc rather than a ring of hexes.
    const [hx, hy] = pos(here);
    const jr = Math.sqrt(3) * R * (opts.jump + 0.5);
    const range = ctx.createRadialGradient(hx, hy, jr * 0.2, hx, hy, jr);
    range.addColorStop(0, "rgba(95,212,255,0.10)");
    range.addColorStop(0.92, "rgba(95,212,255,0.06)");
    range.addColorStop(1, "rgba(95,212,255,0)");
    ctx.fillStyle = range;
    ctx.beginPath(); ctx.arc(hx, hy, jr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(95,212,255,0.35)";
    ctx.setLineDash([4, 8]);
    ctx.beginPath(); ctx.arc(hx, hy, jr, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    // Route to the selected target.
    if (target) {
      const [tx, ty] = pos(target);
      const reach = hexDistance(here, target) <= opts.jump;
      ctx.strokeStyle = reach ? "#5fd4ff" : "#ff8a6b";
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -t * 24;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
    }

    for (const s of systems) {
      const [x, y] = pos(s);
      const d = hexDistance(here, s);
      const inRange = d > 0 && d <= opts.jump;
      const col = PORT_COLOUR[s.port];
      const size = s.port === "A" ? 5 : s.port === "X" ? 2.5 : 3.6;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, size * 5);
      glow.addColorStop(0, col + (inRange || s === here ? "cc" : "66"));
      glow.addColorStop(1, col + "00");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, size * 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = inRange || s === here ? 1 : 0.55;
      ctx.beginPath(); ctx.arc(x, y, size * 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;

      if (s.zone) {
        ctx.strokeStyle = s.zone === "A" ? "rgba(255,190,80,0.7)" : "rgba(255,80,80,0.8)";
        ctx.beginPath(); ctx.arc(x, y, size * 3.2, 0, Math.PI * 2); ctx.stroke();
      }
      if (s.gasGiant) {
        ctx.fillStyle = "rgba(200,220,255,0.6)";
        ctx.beginPath(); ctx.arc(x + size * 2.6, y - size * 2.2, 1.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.font = `${s === hover || s === target ? "600 " : ""}${Math.max(10, R * 0.32)}px Segoe UI, sans-serif`;
      ctx.fillStyle = s === hover || s === target ? "#ffffff" : inRange ? "#cfe8ff" : "rgba(160,190,215,0.6)";
      ctx.textAlign = "center";
      ctx.fillText(s.name, x, y + size * 2 + R * 0.38);
      ctx.textAlign = "start";
    }

    // The ship's position pulses.
    const p = (Math.sin(t * 2.5) + 1) / 2;
    ctx.strokeStyle = `rgba(255,255,255,${0.4 + p * 0.5})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(hx, hy, 10 + p * 4, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1;

    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);

  const nearest = (e: MouseEvent): System | null => {
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best: System | null = null, bd = R * 0.7;
    for (const s of systems) {
      const [x, y] = pos(s);
      const d = Math.hypot(x - mx, y - my);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  };
  canvas.addEventListener("mousemove", (e) => {
    hover = nearest(e);
    canvas.style.cursor = hover ? "pointer" : "default";
  });
  canvas.addEventListener("click", (e) => {
    const s = nearest(e);
    target = s && s !== here ? s : null;
    opts.onSelect(target, here);
  });

  return () => { cancelAnimationFrame(raf); ro.disconnect(); canvas.remove(); };
}
