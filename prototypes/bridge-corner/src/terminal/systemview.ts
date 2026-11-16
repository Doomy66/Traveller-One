/**
 * The Piloting view of the system the ship is in, from PlanetHex: the star or
 * stars, every orbit and what is in it, gas giants' moons, the main world's
 * highport, where each is at this moment, and the jump shadows.
 *
 * Everything is to scale. A world's shadow is a million km or so, too small to
 * see with the whole system in view; zoom in on the world and it is there.
 * Moons and the highport likewise appear once zoomed in far enough to tell
 * them from what they orbit. There is no one jump point: anywhere outside the
 * shadows the ship is in will do, so only the shadows are drawn.
 *
 * Wheel: zoom about the pointer. Drag: pan. Right-drag (or Shift-drag):
 * rotate and tilt. Double-click a body: centre on it. Click: select.
 */
import type { StarSystem, SystemNames, Orbit, Moon } from "@planethex/gen/system";
import type { JumpPoint } from "../shared/travel";
import { AU_KM, kmLabel, jumpShadowKm } from "@planethex/gen/jump";
import { positionAu, starShadowAu, ordinalOf, worldName, beltName, worldIn, worldSettings, moonKey } from "@planethex/gen/system";
import { planetDetail } from "@planethex/gen/detail";
import { diameterKm } from "@planethex/gen/star";

export type BodyKind = "world" | "giant" | "belt" | "moon" | "highport";

export interface Body {
  kind: BodyKind;
  /** The orbit round the star: the body's own, or its planet's for a moon or the highport. */
  orbit: Orbit;
  name: string;
  /** Position at this moment, AU, star at the origin. */
  x: number;
  y: number;
  /** Its own jump shadow's reach (100 diameters), km, or 0 for a belt or a station. */
  shadowKm: number;
  /** Its diameter, km, or 0 for a belt or a station. */
  diameterKm: number;
  /** The main world (or the main belt). */
  main: boolean;
  uwp?: string;
  /** For a moon or the highport: what it orbits, and how far out, km. */
  parent?: Body;
  orbitKm?: number;
  moon?: Moon;
}

export interface SystemViewOptions {
  /** The main world's orbit, where the ship is when in orbit. */
  mainOrbit: number;
  /** The nearest place clear of the shadows the ship is in, where it goes to jump. */
  clear: JumpPoint;
  /** Where the ship is. */
  place: "orbit" | "jumpPoint";
  onSelect: (body: Body | null) => void;
}

const COLOUR: Record<BodyKind | "main", string> = {
  world: "#9fd3ff", main: "#7dffb0", giant: "#ffd9a8", belt: "#a0a8b8", moon: "#c4ccd8", highport: "#ffffff",
};
const SHADOW_FILL = "rgba(255,120,90,0.07)";
const SHADOW_EDGE = "rgba(255,120,90,0.5)";

/** A number from 0 to 1 from a string, the same every time. */
function unit(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/**
 * The bodies of the system at this moment: PlanetHex's orbits, the gas giants'
 * moons, and the main world's highport where it has one.
 *
 * PlanetHex gives each giant's moons and their profiles but not where they
 * orbit, so the game spaces them out from the giant at a few giant-diameters
 * each and turns them with the clock, closer ones faster. The highport sits
 * in synchronous orbit, about 6.6 world radii out, turning with the world.
 */
export function bodiesOf(system: StarSystem, names: SystemNames, highport = false): Body[] {
  const planets: Body[] = system.orbits
    .filter((o) => o.content.kind !== "empty")
    .map((o) => {
      const p = positionAu(system, o.index);
      const ord = ordinalOf(system, o.index);
      const c = o.content;
      const name = names.worlds.get(o.index)
        ?? (ord.kind === "belt" ? beltName(names.system, ord.n) : worldName(names.system, ord.n));
      const held = worldIn(c);
      const diameter = c.kind === "giant" ? c.diameterKm
        : c.kind === "world" && held ? planetDetail(held.seed, held.uwp, worldSettings(system, o.index)).diameterKm ?? 0 : 0;
      const kind: BodyKind = c.kind === "giant" ? "giant" : c.kind === "belt" ? "belt" : "world";
      return {
        kind, orbit: o, name, x: p.x, y: p.y, diameterKm: diameter,
        shadowKm: diameter > 0 ? jumpShadowKm(diameter) : 0,
        main: held?.main ?? false,
        ...(held ? { uwp: held.uwp } : {}),
      };
    });

  const extras: Body[] = [];
  for (const giant of planets) {
    const c = giant.orbit.content;
    if (c.kind !== "giant") continue;
    c.moons.forEach((moon, k) => {
      const spread = unit(`${moon.seed}:orbit`);
      const orbitKm = giant.diameterKm * (2 + 2.2 * k + 1.2 * spread);
      // Io is 421,700 km out from Jupiter, about three Jupiter-diameters, and goes round in 1.77 days.
      const periodDays = 1.77 * Math.pow(orbitKm / (giant.diameterKm * 3), 1.5);
      const a = unit(`${moon.seed}:where`) * Math.PI * 2 + (system.atDay / periodDays) * Math.PI * 2;
      const d = planetDetail(moon.seed, moon.uwp, worldSettings(system, giant.orbit.index)).diameterKm ?? 0;
      const letter = String.fromCharCode(97 + k);
      extras.push({
        kind: "moon", orbit: giant.orbit, parent: giant, orbitKm, moon, uwp: moon.uwp, main: false,
        name: names.moons.get(moonKey(giant.orbit.index, moon.index)) ?? `${giant.name}${letter}`,
        x: giant.x + (Math.cos(a) * orbitKm) / AU_KM, y: giant.y + (Math.sin(a) * orbitKm) / AU_KM,
        diameterKm: d, shadowKm: d > 0 ? jumpShadowKm(d) : 0,
      });
    });
  }

  const main = planets.find((b) => b.main);
  if (highport && main && main.kind === "world") {
    const m = system.mainWorld;
    const detail = planetDetail(m.seed, m.uwp, worldSettings(system));
    const orbitKm = (main.diameterKm / 2) * 6.6;
    const a = ((system.atDay * 24) / detail.rotationHours) * Math.PI * 2 + unit(`${m.seed}:highport`) * Math.PI * 2;
    extras.push({
      kind: "highport", orbit: main.orbit, parent: main, orbitKm, main: false, name: `${main.name} Highport`,
      x: main.x + (Math.cos(a) * orbitKm) / AU_KM, y: main.y + (Math.sin(a) * orbitKm) / AU_KM,
      diameterKm: 0, shadowKm: 0,
    });
  }
  return [...planets, ...extras];
}

export function mountSystemView(
  host: HTMLElement, system: StarSystem, bodies: Body[], opts: SystemViewOptions,
): () => void {
  const canvas = document.createElement("canvas");
  host.append(canvas);
  const ctx = canvas.getContext("2d")!;
  const main = bodies.find((b) => b.main);
  const port = bodies.find((b) => b.kind === "highport");
  const clear = opts.clear;
  // In orbit the ship is at the highport where there is one, else at the world.
  const ship = opts.place === "jumpPoint" || !main ? { x: clear.x, y: clear.y } : port ?? main;
  let selected: Body | null = null;
  let hover: Body | null = null;
  let raf = 0;
  let w = 0, h = 0;

  const maxAu = Math.max(...system.orbits.map((o) => o.au), 1);
  const starKmRadius = diameterKm(system.stars.primary) / 2;

  // The view: the map point at the centre of the screen (AU), pixels per AU,
  // rotation of the plane, and how far it is tilted away from overhead.
  const view = { cx: 0, cy: 0, scale: 1, angle: 0, tilt: 0 };
  // Eased towards these, so zooming and centring glide.
  const goal = { ...view };
  const fitSystem = () => { goal.cx = 0; goal.cy = 0; goal.scale = (Math.min(w, h) * 0.46) / (maxAu * 1.05); };

  /** Map (AU) to screen. */
  const project = (x: number, y: number): [number, number] => {
    const dx = x - view.cx, dy = y - view.cy;
    const c = Math.cos(view.angle), s = Math.sin(view.angle);
    const rx = dx * c - dy * s, ry = dx * s + dy * c;
    return [w / 2 + rx * view.scale, h / 2 + ry * view.scale * Math.cos(view.tilt)];
  };
  /** Screen to map (AU), on the plane. */
  const unproject = (sx: number, sy: number): [number, number] => {
    const rx = (sx - w / 2) / view.scale, ry = (sy - h / 2) / (view.scale * Math.cos(view.tilt));
    const c = Math.cos(-view.angle), s = Math.sin(-view.angle);
    return [view.cx + rx * c - ry * s, view.cy + rx * s + ry * c];
  };
  /** A circle on the plane, as the ellipse it is on screen. */
  const ring = (x: number, y: number, rAu: number) => {
    const [sx, sy] = project(x, y);
    const r = rAu * view.scale;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r, r * Math.cos(view.tilt), 0, 0, Math.PI * 2);
  };

  const resize = () => {
    const r = host.getBoundingClientRect();
    const first = w === 0;
    w = r.width; h = r.height;
    canvas.width = Math.round(w * devicePixelRatio);
    canvas.height = Math.round(h * devicePixelRatio);
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    if (first) { fitSystem(); Object.assign(view, goal); }
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  /** How big a body is drawn: its true size when zoomed in close, a dot otherwise. */
  const sizeOf = (b: Body) => {
    const dot = b.kind === "giant" ? 7 : b.main ? 5 : b.kind === "highport" ? 3.5 : b.kind === "moon" ? 2.5 : 3.5;
    return Math.max(dot, (b.diameterKm / 2 / AU_KM) * view.scale);
  };
  /** A moon or the highport is shown once its orbit is clear of its planet's dot on screen. */
  const visible = (b: Body) =>
    !b.parent || ((b.orbitKm ?? 0) / AU_KM) * view.scale > sizeOf(b.parent) + 6;

  const scaleBar = () => {
    // A bar about 120 px long, rounded to a readable distance.
    const km = (120 / view.scale) * AU_KM;
    const steps = [1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8, 1e9, 2e9, 5e9];
    const pick = steps.reduce((a, b) => (Math.abs(b - km) < Math.abs(a - km) ? b : a));
    return { px: (pick / AU_KM) * view.scale, text: kmLabel(pick) };
  };

  let last = performance.now();
  const draw = (now: number) => {
    const t = now / 1000;
    const k = 1 - Math.pow(0.0005, Math.min(0.1, (now - last) / 1000));
    last = now;
    // Glide towards the goal; zoom in log space so big zooms feel even.
    view.cx += (goal.cx - view.cx) * k;
    view.cy += (goal.cy - view.cy) * k;
    view.scale = Math.exp(Math.log(view.scale) + (Math.log(goal.scale) - Math.log(view.scale)) * k);
    view.angle += (goal.angle - view.angle) * k;
    view.tilt += (goal.tilt - view.tilt) * k;

    ctx.clearRect(0, 0, w, h);

    // The star's jump shadow.
    const starShadow = starShadowAu(system);
    ring(0, 0, starShadow);
    ctx.fillStyle = SHADOW_FILL; ctx.fill();
    ctx.strokeStyle = SHADOW_EDGE; ctx.setLineDash([3, 6]); ctx.stroke(); ctx.setLineDash([]);

    // The habitable zone, as a faint green band.
    const zone = system.orbits.filter((o) => o.habitable);
    if (zone.length) {
      const [sx, sy] = project(0, 0);
      const r0 = zone[0]!.au * 0.92 * view.scale, r1 = zone[zone.length - 1]!.au * 1.08 * view.scale;
      const ct = Math.cos(view.tilt);
      ctx.fillStyle = "rgba(125,255,176,0.05)";
      ctx.beginPath();
      ctx.ellipse(sx, sy, r1, r1 * ct, 0, 0, Math.PI * 2);
      ctx.ellipse(sx, sy, r0, r0 * ct, 0, 0, Math.PI * 2, true);
      ctx.fill();
    }

    // Orbits round the star.
    for (const o of system.orbits) {
      ring(0, 0, o.au);
      if (o.content.kind === "belt") {
        ctx.setLineDash([2, 5]); ctx.strokeStyle = "rgba(180,190,210,0.45)"; ctx.lineWidth = 3;
      } else {
        ctx.strokeStyle = o.content.kind === "empty" ? "rgba(125,255,176,0.05)" : "rgba(125,255,176,0.16)";
      }
      ctx.stroke();
      ctx.setLineDash([]); ctx.lineWidth = 1;
    }

    // The star or stars: true size once zoomed in that far, never smaller than a glow.
    {
      const [sx, sy] = project(0, 0);
      const sr = Math.max(9, (starKmRadius / AU_KM) * view.scale);
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 2.6);
      g.addColorStop(0, "#fffbe8");
      g.addColorStop(0.35, "rgba(255,230,170,0.9)");
      g.addColorStop(1, "rgba(255,200,120,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy, sr * 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,140,110,0.6)";
      ctx.font = "11px Segoe UI, sans-serif";
      const [lx, ly] = project(starShadow * 0.71, -starShadow * 0.71);
      ctx.fillText("star's jump shadow", lx + 4, ly - 4);
      if (system.stars.companion) {
        ctx.fillStyle = "rgba(255,190,140,0.9)";
        ctx.beginPath(); ctx.arc(sx + sr * 1.6, sy - sr * 1.2, Math.max(3, sr * 0.4), 0, Math.PI * 2); ctx.fill();
      }
    }

    // Moons' and the highport's orbits round their planets, once they can be told apart.
    for (const b of bodies) {
      if (!b.parent || !visible(b)) continue;
      ring(b.parent.x, b.parent.y, (b.orbitKm ?? 0) / AU_KM);
      ctx.strokeStyle = b.kind === "highport" ? "rgba(255,255,255,0.18)" : "rgba(196,204,216,0.18)";
      ctx.stroke();
    }

    // Jump shadows of worlds, giants and moons, to scale. Left out while one
    // would fit inside the body's own dot: it shows once there is something to see.
    for (const b of bodies) {
      if (b.shadowKm === 0 || !visible(b)) continue;
      if ((b.shadowKm / AU_KM) * view.scale <= sizeOf(b) + 3) continue;
      ring(b.x, b.y, b.shadowKm / AU_KM);
      // Moons' shadows overlap round a giant: outline only, and fainter.
      if (b.kind !== "moon") { ctx.fillStyle = SHADOW_FILL; ctx.fill(); }
      ctx.strokeStyle = b.kind === "moon" ? "rgba(255,120,90,0.22)" : SHADOW_EDGE;
      ctx.setLineDash([2, 4]); ctx.stroke(); ctx.setLineDash([]);
    }

    // Bodies.
    for (const b of bodies) {
      if (b.kind === "belt" && !b.main) continue; // the dotted ring is the belt
      if (!visible(b)) continue;
      const [x, y] = project(b.x, b.y);
      if (x < -400 || y < -400 || x > w + 400 || y > h + 400) continue;
      const size = sizeOf(b);
      ctx.fillStyle = b.main ? COLOUR.main : COLOUR[b.kind];
      if (b.kind === "highport") {
        // A station: a small square.
        ctx.strokeStyle = COLOUR.highport;
        ctx.strokeRect(x - size, y - size, size * 2, size * 2);
      } else {
        ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill();
      }
      // A giant's moons as hint dots while they are too close in to show.
      if (b.kind === "giant") {
        const hidden = bodies.filter((m) => m.parent === b && !visible(m)).length;
        for (let i = 0; i < hidden; i++) {
          const a = t * 0.4 + i * 2.1, d = size + 5 + i * 2;
          ctx.fillStyle = "rgba(220,230,255,0.7)";
          ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.3, 0, Math.PI * 2); ctx.fill();
        }
      }
      const labelled = b === selected || b === hover || b.main || b.kind === "giant" || b.kind === "highport"
        || (b.kind === "moon" && ((b.orbitKm ?? 0) / AU_KM) * view.scale > 40);
      if (labelled) {
        ctx.font = `${b === selected ? "600 " : ""}${b.kind === "moon" || b.kind === "highport" ? 11 : 12}px Segoe UI, sans-serif`;
        ctx.fillStyle = b === selected || b === hover ? "#ffffff" : "rgba(207,232,255,0.75)";
        ctx.fillText(b.name, x + size + 6, y + 4);
      }
      if (b === selected) {
        ctx.strokeStyle = "#7dffb0";
        ctx.beginPath(); ctx.arc(x, y, size + 6, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // The ship.
    const [px, py] = project(ship.x, ship.y);
    const pulse = (Math.sin(t * 2.5) + 1) / 2;
    ctx.strokeStyle = `rgba(255,255,255,${0.45 + pulse * 0.5})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(px, py, 12 + pulse * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1;
    if (selected) {
      const [tx, ty] = project(selected.x, selected.y);
      ctx.strokeStyle = "#7dffb0";
      ctx.setLineDash([8, 7]);
      ctx.lineDashOffset = -t * 20;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Scale bar and help.
    const bar = scaleBar();
    ctx.strokeStyle = "rgba(207,232,255,0.7)";
    ctx.beginPath();
    ctx.moveTo(14, h - 44); ctx.lineTo(14 + bar.px, h - 44);
    ctx.moveTo(14, h - 48); ctx.lineTo(14, h - 40);
    ctx.moveTo(14 + bar.px, h - 48); ctx.lineTo(14 + bar.px, h - 40);
    ctx.stroke();
    ctx.font = "11px Segoe UI, sans-serif";
    ctx.fillStyle = "rgba(207,232,255,0.8)";
    ctx.fillText(bar.text, 20 + bar.px, h - 40);
    ctx.fillStyle = "rgba(111,138,163,0.85)";
    ctx.fillText("To scale. Red rings are jump shadows. Wheel: zoom · drag: pan · right-drag: rotate and tilt · double-click a body: centre on it · S: ship · A: whole system", 14, h - 16);
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);

  // ---- Input -----------------------------------------------------------------

  const nearest = (e: MouseEvent): Body | null => {
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best: Body | null = null, bd = 18;
    for (const b of bodies) {
      if (!visible(b) || (b.kind === "belt" && !b.main)) continue;
      const [x, y] = project(b.x, b.y);
      const d = Math.hypot(x - mx, y - my);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };

  /** Centre on a point and zoom so `km` fills about a third of the view. */
  const focus = (x: number, y: number, km: number) => {
    goal.cx = x; goal.cy = y;
    goal.scale = (Math.min(w, h) * 0.33) / (km / AU_KM);
  };
  /** How much room a body needs around it: its moons' orbits where it has moons, else its shadow. */
  const reach = (b: Body) => {
    const moons = bodies.filter((m) => m.parent === b && m.kind === "moon");
    if (moons.length) return Math.max(...moons.map((m) => (m.orbitKm ?? 0) * 2.6));
    return Math.max(b.shadowKm * 2.4, b.kind === "moon" || b.kind === "highport" ? 20000 : 50000);
  };
  const focusShip = () => { if (main) focus(main.x, main.y, reach(main)); };

  let drag: { x: number; y: number; moved: number; rotate: boolean } | null = null;
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, moved: 0, rotate: e.button === 2 || e.shiftKey };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (drag && e.buttons) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.rotate) {
        goal.angle += dx * 0.006;
        goal.tilt = Math.max(0, Math.min(1.25, goal.tilt + dy * 0.004));
      } else {
        // Pan: move the centre by the drag, in map units.
        const [ax, ay] = unproject(w / 2, h / 2), [bx, by] = unproject(w / 2 - dx, h / 2 - dy);
        goal.cx += bx - ax; goal.cy += by - ay;
        view.cx = goal.cx; view.cy = goal.cy;
      }
      return;
    }
    hover = nearest(e);
    canvas.style.cursor = hover ? "pointer" : "grab";
  });
  canvas.addEventListener("pointerup", (e) => {
    const clicked = drag && drag.moved < 5 && !drag.rotate;
    drag = null;
    if (!clicked) return;
    selected = nearest(e);
    opts.onSelect(selected);
  });
  canvas.addEventListener("dblclick", (e) => {
    const b = nearest(e);
    if (b) focus(b.x, b.y, reach(b));
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    // Zoom about the pointer: keep the map point under it where it is.
    const [ax, ay] = unproject(mx, my);
    view.scale = goal.scale = Math.max(1, Math.min(5e8, goal.scale * Math.pow(1.0018, -e.deltaY)));
    const [bx, by] = unproject(mx, my);
    view.cx = goal.cx = goal.cx + (ax - bx);
    view.cy = goal.cy = goal.cy + (ay - by);
  }, { passive: false });
  const keys = (e: KeyboardEvent) => {
    if (e.key === "s" || e.key === "S") focusShip();
    if (e.key === "a" || e.key === "A") { fitSystem(); goal.angle = 0; goal.tilt = 0; }
  };
  window.addEventListener("keydown", keys);

  return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("keydown", keys); canvas.remove(); };
}
