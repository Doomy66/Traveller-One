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
import { drawRuin, JOB_MARK } from "./ruinmark";
import { kmText, kmBetween } from "../shared/distance";
import { type StarSystem, starShadowAu } from "@planethex/gen/system";
import { AU_KM } from "@planethex/gen/jump";
import { diameterKm } from "@planethex/gen/star";
import { centreOf, isStation, portOf, type Body, type BodyKind } from "../shared/bodies";
import { PORT_INK } from "./inks";
import { INSTALLATION_MARK, type InstallationKind } from "../shared/installations";
import { typing, zoomSlider } from "./html";

/** A body scanned closely enough to count: its dashed ring on the map (not the cyan of a class B port). */
import { BASE_MARK } from "../shared/bases";
const SCANNED_INK = "#c9a6ff";
const CORSAIR_INK = BASE_MARK.corsair.ink;

export type { Body };

export interface SystemViewOptions {
  /** Where the ship is, AU, asked every frame so a trip under way moves it. None for another system's map: no ship, no course line. */
  ship?: () => { x: number; y: number };
  onSelect: (body: Body | null) => void;
  /** Other ships in the system (traffic.ts), asked every frame: which, where, what to call them, and their colour. */
  contacts?: () => { id?: string; x: number; y: number; label: string; colour: string }[];
  /** A ship clicked (its id), or null when a body or nothing was: Piloting's chase (chase.ts). */
  onContact?: (id: string | null) => void;
  /** The ship picked, marked from the start; and the one chased, marked unless a ship or a body is picked. */
  contact?: string | null;
  chased?: string | null;
  /**
   * Courses to draw, asked every frame (chase.ts): the target's predicted track, our intercept, as lines of points
   * (AU); a mark where they meet. Dashed if asked.
   */
  courses?: () => { points: { x: number; y: number }[]; colour: string; dash?: boolean; mark?: { x: number; y: number; label: string } }[];
  /** Keep the view (centre, zoom, turn and tilt) from one drawing of this map to the next: the same key, the same view. */
  keep?: string;
  /**
   * Areas to shade, asked every frame (missionplay.ts): a search area, its centre (AU) and radius (km), cut into
   * patches like a pie, those covered cleared away (the user's choice, 4 December 2026).
   */
  areas?: () => { x: number; y: number; km: number; patches: number; covered: number[]; colour: string; label: string }[];
  /** Prospecting sites a belt's scan found (prospect.ts), asked every frame: where (AU), what to call them, the one the ship is at. */
  sites?: () => { x: number; y: number; label: string; here: boolean }[];
  /** Each belt's field (prospect.ts), a hollow square named beside it; `belt`, its belt's key. */
  fields?: () => { x: number; y: number; label: string; here: boolean; belt: string }[];
  /** The bodies scanned closely enough to count (corsair.ts scannedClosely), by key, asked every frame: a small mark on each. */
  scanned?: () => ReadonlySet<string>;
  /** The bodies with a corsair base we have found (corsair.ts), by key: a violet diamond by each (the user's, 20 December 2026). */
  corsairs?: () => ReadonlySet<string>;
  /** The bodies with ruins we have found (shared/ruins.ts), by key, and whether we have had what was in them: two stones and a lintel by each. */
  ruins?: () => ReadonlyMap<string, boolean>;
  /** The installations the charts mark, by the body each is on or in orbit round: their marks by it, as on the star map. */
  charted?: () => ReadonlyMap<string, readonly InstallationKind[]>;
  /** The bodies a job of ours on foot is to be done on, or in orbit round, by key: a square by each, as on the Planet map (the user's, 2 January 2027: "cant see this listening post I am supposed to raid"). */
  jobs?: () => ReadonlySet<string>;
}

/** The view kept between drawings of a map (SystemViewOptions.keep). */
let kept: { key: string; view: { cx: number; cy: number; scale: number; angle: number; tilt: number }; body?: string } | null = null;
/** A body picked from elsewhere for the map kept as `key`, to be selected when it is next drawn (pickOnMap). */
let pickNext: { key: string; body: string } | null = null;

/** Pick a body on a kept map from another screen (the Sensors Planet tab's list for Piloting: the user's, 21 December 2026). */
export function pickOnMap(key: string, body: string): void {
  if (kept?.key === key) kept = { ...kept, body };
  else pickNext = { key, body };
}
/** A framing asked for the next drawing: the ship and where it is going (AU), both in view. */
let frameNext: { x: number; y: number } | null = null;

/**
 * A recentring on the ship asked for the next drawing of a map with the ship on it (Piloting's): "arrive" zooms to
 * the body she's at, "follow" keeps the zoom the map was left at.
 */
let shipNext: "arrive" | "follow" | null = null;

/** A search area to fill the next drawing of a map that shades them (Piloting's): centre (AU) and radius (km). */
let areaNext: { x: number; y: number; km: number } | null = null;

/**
 * On the next drawing of Piloting's map, glide to the search area the ship has reached, close enough to see its
 * patches (the user's, 12 December 2026: arriving, the map stayed zoomed out on the whole world).
 */
export function frameArea(a: { x: number; y: number; km: number }): void {
  areaNext = a;
  shipNext = null;
}

/** On the next drawing, frame the ship and this point (a course just set: the ship and its destination). */
export function frameCourse(to: { x: number; y: number }): void {
  frameNext = to;
}

/**
 * On the next drawing of Piloting's map, glide to centre on the ship (a fast-forward just ended, the user's
 * 6 December 2026). Arrived (`zoom`): close enough to see the world she is at, if she is at one. Only time skipped
 * (the user's, 12 December 2026: the map rezoomed after every wait): at the zoom it was left at.
 */
export function frameShip(zoom = true): void {
  if (shipNext !== "arrive") shipNext = zoom ? "arrive" : "follow";
}

const COLOUR: Record<BodyKind | "main", string> = {
  world: "#9fd3ff", main: "#7dffb0", giant: "#ffd9a8", belt: "#a0a8b8", moon: "#c4ccd8", highport: "#ffffff",
  // The bases' stations (bases.ts): the navy's red, the scouts' amber.
  naval: "#ff8a6b", scout: "#ffc96b",
};
const SHADOW_FILL = "rgba(255,120,90,0.07)";
const SHADOW_EDGE = "rgba(255,120,90,0.5)";

export function mountSystemView(
  host: HTMLElement, system: StarSystem, bodies: Body[], opts: SystemViewOptions,
): () => void {
  const canvas = document.createElement("canvas");
  host.append(canvas);
  const ctx = canvas.getContext("2d")!;
  const main = bodies.find((b) => b.main);
  // With no ship (another system's map), "the ship" is the main world, for framing only.
  const shipAt = () => opts.ship?.() ?? { x: (main ?? bodies[0])?.x ?? 0, y: (main ?? bodies[0])?.y ?? 0 };
  let ship = shipAt();
  let selected: Body | null = null;
  if (opts.keep && pickNext?.key === opts.keep) { selected = bodies.find((b) => b.key === pickNext!.body) ?? null; pickNext = null; }
  /** The ship picked (a contact's id), and where each contact was drawn this frame (screen px), for clicks. */
  let picked: string | null = opts.contact ?? null;
  let drawnContacts: { id: string; x: number; y: number }[] = [];
  let hover: Body | null = null;
  let raf = 0;
  /** Recentre on the ship at the first frame (frameShip), once the view and the ship's place are known. */
  let wantShip: "arrive" | "follow" | null = null;
  let w = 0, h = 0;

  const maxAu = Math.max(...system.orbits.map((o) => o.au), 1);
  const starKmRadius = diameterKm(system.stars.primary) / 2;

  // The view: the map point at the centre of the screen (AU), pixels per AU,
  // rotation of the plane, and how far it is tilted away from overhead.
  const view = { cx: 0, cy: 0, scale: 1, angle: 0, tilt: 0 };
  // Eased towards these, so zooming and centring glide.
  const goal = { ...view };
  /** Pixels per AU with the whole system in view. */
  const fitScale = () => (Math.min(w, h) * 0.46) / (maxAu * 1.05);
  const fitSystem = () => { goal.cx = 0; goal.cy = 0; goal.scale = fitScale(); };
  /** The closest the map zooms in, pixels per AU. */
  const MAX_SCALE = 5e8;

  // The zoom slider, over the map's top right corner: from half the whole system to as close as the wheel goes, evenly
  // in log space, about the middle of the view; it follows the wheel, a double-click and the keys. The times shown are
  // against the whole system in view.
  const { box: zoomBox, slider: zoomIn, times: zoomOut } = zoomSlider(host);
  const zoomRange = () => { const lo = Math.log(fitScale() / 2), hi = Math.log(MAX_SCALE); return { lo, hi: Math.max(hi, lo + 1) }; };
  let sliding = false;
  zoomIn.addEventListener("pointerdown", () => { sliding = true; });
  zoomIn.addEventListener("pointerup", () => { sliding = false; });
  // At once, as the wheel does: gliding there, the map was still rescaling when the player clicked on what they saw
  // (playtest, 14 December 2026: a gas giant picked just after zooming came out as its neighbour).
  zoomIn.addEventListener("input", () => {
    const { lo, hi } = zoomRange();
    view.scale = goal.scale = Math.exp(lo + (Number(zoomIn.value) / 1000) * (hi - lo));
  });
  const showZoom = () => {
    const { lo, hi } = zoomRange(), z = goal.scale / fitScale();
    if (!sliding && document.activeElement !== zoomIn) zoomIn.value = String(Math.round(((Math.log(goal.scale) - lo) / (hi - lo)) * 1000));
    const text = `×${z < 10 ? z.toFixed(1) : Math.round(z).toLocaleString("en-GB")}`;
    if (zoomOut.textContent !== text) zoomOut.textContent = text;
  };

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
  /**
   * A ring round (x, y), as the path to fill or stroke. One many times the screen's size (zoomed in close: a planet's
   * orbit, a jump shadow) is not drawn whole: the canvas works its whole length out, and at a few million pixels across
   * that took most of a second a frame. Only the part near the screen is made, as a band of the true circle closed off
   * well outside the screen, so filling and stroking it look the same; a screen wholly inside it, a rectangle just
   * outside the screen's edges (filled, the screen; stroked, nothing seen); one nowhere near, nothing.
   */
  const ring = (x: number, y: number, rAu: number) => {
    const [sx, sy] = project(x, y);
    const r = rAu * view.scale, k = Math.max(0.05, Math.cos(view.tilt));
    ctx.beginPath();
    const diag = Math.hypot(w, h);
    if (r < diag * 3) { ctx.ellipse(sx, sy, r, r * k, 0, 0, Math.PI * 2); return; }
    // Worked out with the tilt taken out (y over k), where the ring is a circle.
    const vx = w / 2 - sx, vy = (h / 2 - sy) / k, d = Math.hypot(vx, vy), rv = diag / 2 / k + 20;
    if (d > r + rv) return;
    if (d < r - rv) { ctx.rect(-20, -20, w + 40, h + 40); return; }
    const tc = Math.atan2(vy, vx), span = Math.min(Math.PI, (2.5 * rv) / r), n = 64;
    const at = (a: number, rr: number): [number, number] => [sx + Math.cos(a) * rr, sy + Math.sin(a) * rr * k];
    for (let i = 0; i <= n; i++) { const [px, py] = at(tc - span + (2 * span * i) / n, r); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
    const inner = Math.max(0, r - 4 * rv);
    ctx.lineTo(...at(tc + span, inner));
    ctx.lineTo(...at(tc - span, inner));
    ctx.closePath();
  };

  const resize = () => {
    const r = host.getBoundingClientRect();
    const first = w === 0;
    w = r.width; h = r.height;
    canvas.width = Math.round(w * devicePixelRatio);
    canvas.height = Math.round(h * devicePixelRatio);
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    if (first) {
      if (opts.keep && kept?.key === opts.keep) {
        Object.assign(view, kept.view); Object.assign(goal, kept.view);
        // The body picked when the map was last left, picked again (the user's, 14 December 2026: lost on changing station).
        if (kept.body && !picked) selected = bodies.find((b) => b.key === kept!.body) ?? null;
      }
      else { fitSystem(); Object.assign(view, goal); }
      if (!picked && !selected) picked = opts.chased ?? null;
      // A course just set: glide to show the ship and its destination together, with room round them.
      if (frameNext) {
        const to = frameNext, from = shipAt();
        frameNext = null;
        const au = Math.max(Math.hypot(to.x - from.x, to.y - from.y), 60_000 / AU_KM);
        goal.cx = (to.x + from.x) / 2; goal.cy = (to.y + from.y) / 2;
        goal.scale = (Math.min(w, h) * 0.72) / au;
      }
      if (shipNext && opts.ship) { wantShip = shipNext; shipNext = null; }
      // The area across most of the map, with room round its edge.
      if (areaNext && opts.areas) {
        const a = areaNext;
        areaNext = null;
        goal.cx = a.x; goal.cy = a.y; goal.scale = Math.min(MAX_SCALE, (Math.min(w, h) * 0.4) / (a.km / AU_KM));
      }
    }
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  /** How big a body is drawn: its true size when zoomed in close, a dot otherwise. */
  const sizeOf = (b: Body) => {
    const dot = b.kind === "giant" ? 7 : b.main ? 5 : isStation(b) ? 3.5 : b.kind === "moon" ? 2.5 : 3.5;
    return Math.max(dot, (b.diameterKm / 2 / AU_KM) * view.scale);
  };
  /** A moon or the highport is shown once its orbit is clear of its planet's dot on screen; a main world that is a moon always is (spot). */
  const clearOfParent = (b: Body) => !b.parent || ((b.orbitKm ?? 0) / AU_KM) * view.scale > sizeOf(b.parent) + 6;
  const visible = (b: Body) => b.main || clearOfParent(b);
  /** Where a body is drawn: a main world too near its giant to tell apart, just beside it. */
  const spot = (b: Body): [number, number] => {
    if (clearOfParent(b)) return project(b.x, b.y);
    const [x, y] = project(b.parent!.x, b.parent!.y), beside = sizeOf(b.parent!) + sizeOf(b) + 6;
    return [x + beside * 0.8, y - beside * 0.6];
  };

  /** Which body's name wins a contested spot on the map: lower goes first. */
  const labelRank = (b: Body) =>
    b === selected ? 0 : b === hover ? 1 : b.main ? 2 : isStation(b) ? 3
      : b.kind === "world" || b.kind === "belt" ? 4 : b.kind === "giant" ? 5 : 6;

  const scaleBar = () => {
    // A bar about 120 px long, rounded to a readable distance.
    const km = (120 / view.scale) * AU_KM;
    const steps = [1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8, 1e9, 2e9, 5e9];
    const pick = steps.reduce((a, b) => (Math.abs(b - km) < Math.abs(a - km) ? b : a));
    return { px: (pick / AU_KM) * view.scale, text: kmText(pick) };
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
    showZoom();

    ctx.clearRect(0, 0, w, h);
    // Every dashed line and ring moves along itself, the key's too (the user's, 23 December 2026: they turned only while
    // a body was picked, the line to it having set this for the rest).
    ctx.lineDashOffset = -t * 20;
    // Labels drawn this frame (bodies first), so traffic names keep clear of them.
    const taken: { x: number; y: number; w: number; more: number; label?: string; colour?: string }[] = [];
    ship = shipAt();
    if (wantShip) { centreShip(wantShip === "arrive"); wantShip = null; }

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
      if (r1 < Math.hypot(w, h) * 3) {
        ctx.ellipse(sx, sy, r1, r1 * ct, 0, 0, Math.PI * 2);
        ctx.ellipse(sx, sy, r0, r0 * ct, 0, 0, Math.PI * 2, true);
      } else {
        // Zoomed in close, the band is far bigger than the screen (see ring): the screen tinted if it is in the band.
        const d = Math.hypot(w / 2 - sx, (h / 2 - sy) / Math.max(0.05, ct));
        if (d > r0 && d < r1) ctx.rect(0, 0, w, h);
      }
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
      if (!b.parent || !clearOfParent(b)) continue;
      ring(b.parent.x, b.parent.y, (b.orbitKm ?? 0) / AU_KM);
      ctx.strokeStyle = b.kind === "highport" ? "rgba(255,255,255,0.18)" : b.kind === "naval" ? "rgba(255,138,107,0.2)" : b.kind === "scout" ? "rgba(255,201,107,0.2)" : "rgba(196,204,216,0.18)";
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

    // Bodies. Their names are gathered and placed afterwards, clear of one another.
    const dots: { b: Body; x: number; y: number; r: number }[] = [];
    const labels: { b: Body; x: number; y: number; size: number; port: string | null }[] = [];
    const scannedSet = opts.scanned?.(), corsairSet = opts.corsairs?.(), ruinSet = opts.ruins?.(), jobSet = opts.jobs?.(), chartedSet = opts.charted?.();
    /** A giant answers for those of its moons too close in to show. */
    const answers = (b: Body): string[] => [b.key, ...(b.kind === "giant" ? bodies.filter((m) => m.parent === b && !visible(m)).map((m) => m.key) : [])];
    const jobAndCharted = (b: Body, x: number, y: number, size: number, port: boolean): void => {
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const out = size + (port ? 10 : 7), down = size + (port ? 9 : 7), keys = answers(b);
      // A job on foot: bottom left, clear of the corsairs' diamond and the ruins.
      if (keys.some((k) => jobSet?.has(k))) { ctx.font = "15px Segoe UI Symbol, Segoe UI, sans-serif"; ctx.fillStyle = JOB_MARK.ink; ctx.fillText(JOB_MARK.glyph, x - out, y + down); }
      // What the charts mark there: bottom right, one after another.
      ctx.font = "14px Segoe UI Symbol, Segoe UI, sans-serif";
      for (const [i, kind] of keys.flatMap((k) => chartedSet?.get(k) ?? []).entries()) { ctx.fillStyle = INSTALLATION_MARK[kind].ink; ctx.fillText(INSTALLATION_MARK[kind].glyph, x + out + i * 14, y + down); }
      ctx.textAlign = "start"; ctx.textBaseline = "alphabetic";
    };
    for (const b of bodies) {
      // The dotted ring is the belt: only what is at it is marked, by its field.
      if (b.kind === "belt" && !b.main) { if (jobSet?.has(b.key) || chartedSet?.has(b.key)) { const [x, y] = spot(b); jobAndCharted(b, x, y, 4, false); } continue; }
      if (!visible(b)) continue;
      const [x, y] = spot(b);
      if (x < -400 || y < -400 || x > w + 400 || y > h + 400) continue;
      const size = sizeOf(b);
      ctx.fillStyle = b.main ? COLOUR.main : COLOUR[b.kind];
      if (isStation(b)) {
        // A station: a small square, in its own colour.
        ctx.strokeStyle = COLOUR[b.kind];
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
      // A starport: a ring in its class colour round the body, and the class after its name.
      const port = portOf(b);
      if (port) {
        ctx.strokeStyle = PORT_INK[port] ?? "#9fb3c8";
        ctx.lineWidth = b.main ? 2 : 1.2;
        ctx.beginPath(); ctx.arc(x, y, size + 3.5, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 1;
      }
      // Scanned: a dashed violet ring round the body, outside a starport's ring and the selection's (the user's,
      // 15 December 2026; a small square beside it couldn't be seen).
      if (scannedSet?.has(b.key)) {
        ctx.strokeStyle = SCANNED_INK; ctx.lineWidth = 1.6; ctx.setLineDash([3, 2.5]);
        ctx.beginPath(); ctx.arc(x, y, size + (port ? 8.5 : 4), 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]); ctx.lineWidth = 1;
      }
      // A corsair base found there: a violet diamond, top right, one size at any zoom.
      if (corsairSet?.has(b.key)) {
        ctx.font = "15px Segoe UI Symbol, Segoe UI, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = CORSAIR_INK; ctx.fillText("◆", x + size + (port ? 10 : 7), y - size - (port ? 8 : 6));
        ctx.textAlign = "start"; ctx.textBaseline = "alphabetic";
      }
      // Ruins: top left, clear of the diamond.
      if (ruinSet?.has(b.key)) {
        ctx.font = "bold 14px Segoe UI, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        drawRuin(ctx, x - size - (port ? 10 : 7), y - size - (port ? 8 : 6), ruinSet.get(b.key)!);
        ctx.textAlign = "start"; ctx.textBaseline = "alphabetic";
      }
      jobAndCharted(b, x, y, size, !!port);
      dots.push({ b, x, y, r: size + (port ? 4 : 1) });
      const labelled = b === selected || b === hover || b.main || !!port || b.kind === "giant" || isStation(b)
        || (b.kind === "moon" && ((b.orbitKm ?? 0) / AU_KM) * view.scale > 40);
      if (labelled) labels.push({ b, x, y, size, port });
      if (b === selected) {
        ctx.strokeStyle = "#7dffb0";
        ctx.beginPath(); ctx.arc(x, y, size + 6, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // Body names, placed once every body is drawn so they keep clear of each other: the most important first,
    // each in the first free spot round its body (right, left, above, below, then the right-hand corners).
    // A name with nowhere free is left out, except the body selected, which always keeps its name.
    labels.sort((p, q) => labelRank(p.b) - labelRank(q.b));
    const boxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const hits = (x0: number, y0: number, x1: number, y1: number) =>
      boxes.some((r) => x0 < r.x1 + 3 && x1 > r.x0 - 3 && y0 < r.y1 + 2 && y1 > r.y0 - 2);
    const onDot = (self: Body, x0: number, y0: number, x1: number, y1: number) =>
      dots.some((d) => d.b !== self && d.x + d.r > x0 && d.x - d.r < x1 && d.y + d.r > y0 && d.y - d.r < y1);
    for (const { b, x, y, size, port } of labels) {
      const fs = b.kind === "moon" || isStation(b) ? 11 : 12;
      const nameFont = `${b === selected || b.main ? "600 " : ""}${fs}px Segoe UI, sans-serif`;
      const portFont = `700 ${fs}px Segoe UI, sans-serif`;
      const portText = port ? `${b.main ? "starport " : "port "}${port}` : "";
      ctx.font = nameFont;
      const nameW = ctx.measureText(b.name).width;
      let portW = 0;
      if (port) { ctx.font = portFont; portW = ctx.measureText(portText).width; }
      const lw = nameW + (port ? 6 + portW : 0);
      const asc = fs * 0.8, desc = fs * 0.25;
      // Candidate spots as [left edge, baseline].
      const spots: [number, number][] = [
        [x + size + 6, y + 4],
        [x - size - 6 - lw, y + 4],
        [x - lw / 2, y - size - 5],
        [x - lw / 2, y + size + 4 + asc],
        [x + size + 3, y - size - 3],
        [x + size + 3, y + size + 3 + asc],
      ];
      let at: [number, number] | null = null;
      let loose: [number, number] | null = null; // clear of names, though over another body's dot
      for (const [lx, ly] of spots) {
        const x0 = lx, y0 = ly - asc, x1 = lx + lw, y1 = ly + desc;
        if (hits(x0, y0, x1, y1)) continue;
        if (!onDot(b, x0, y0, x1, y1)) { at = [lx, ly]; break; }
        loose ??= [lx, ly];
      }
      at ??= loose ?? (b === selected ? spots[0]! : null);
      if (!at) continue;
      const [lx, ly] = at;
      boxes.push({ x0: lx, y0: ly - asc, x1: lx + lw, y1: ly + desc });
      taken.push({ x: lx, y: ly, w: lw, more: 0 });
      ctx.font = nameFont;
      ctx.fillStyle = b === selected || b === hover ? "#ffffff" : b.main ? "#e8f6ff" : "rgba(207,232,255,0.75)";
      ctx.fillText(b.name, lx, ly);
      if (port) {
        ctx.font = portFont;
        ctx.fillStyle = PORT_INK[port] ?? "#9fb3c8";
        ctx.fillText(portText, lx + nameW + 6, ly);
      }
    }

    // Belts' names (a belt is its dotted ring, no dot, unless it is the main world): on the ring, in the first free
    // spot of a few round it, clear of the other names; left out while the ring is too small to tell apart.
    {
      const [sx, sy] = project(0, 0), ct = Math.cos(view.tilt);
      ctx.font = "italic 11px Segoe UI, sans-serif";
      for (const b of bodies) {
        // A main-world belt's ring is named by the main world.
        if (b.kind !== "belt" || b.main) continue;
        const r = b.orbit.au * view.scale;
        if (r < 40) continue;
        const lw = ctx.measureText(b.name).width, asc = 9, desc = 3;
        for (const a of [-2.0, -1.15, -2.6, -0.55, 2.3, 0.85, Math.PI / 2, -Math.PI / 2]) {
          const px = sx + r * Math.cos(a), py = sy + r * ct * Math.sin(a);
          const lx = px - lw / 2, ly = py - 5;
          if (lx < 4 || lx + lw > w - 4 || ly - asc < 4 || ly + desc > h - 4) continue;
          if (hits(lx, ly - asc, lx + lw, ly + desc)) continue;
          boxes.push({ x0: lx, y0: ly - asc, x1: lx + lw, y1: ly + desc });
          taken.push({ x: lx, y: ly, w: lw, more: 0 });
          ctx.fillStyle = "rgba(190,198,214,0.8)";
          ctx.fillText(b.name, lx, ly);
          break;
        }
      }
    }

    // Search areas: the patches still to cover shaded, those covered left clear, the rim drawn.
    if (opts.areas) {
      ctx.font = "10px Segoe UI, sans-serif";
      for (const a of opts.areas()) {
        const r = a.km / AU_KM;
        const edge = (k: number) => { const pts: [number, number][] = [project(a.x, a.y)]; const n = 12;
          for (let i = 0; i <= n; i++) { const ang = ((k + i / n) / a.patches) * Math.PI * 2; pts.push(project(a.x + Math.cos(ang) * r, a.y + Math.sin(ang) * r)); }
          return pts; };
        for (let k = 0; k < a.patches; k++) {
          const pts = edge(k);
          ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
          if (!a.covered.includes(k)) { ctx.fillStyle = a.colour; ctx.globalAlpha = 0.16; ctx.fill(); }
          ctx.globalAlpha = 0.5; ctx.strokeStyle = a.colour; ctx.lineWidth = 0.8; ctx.stroke();
        }
        ctx.globalAlpha = 1; ctx.lineWidth = 1;
        const [lx, ly] = project(a.x, a.y + r);
        ctx.fillStyle = a.colour; ctx.fillText(a.label, lx + 4, ly - 4);
      }
    }

    // Each belt's field (where it is scanned for sites: prospect.ts), a small hollow square named beside it (the
    // user's, 10 December 2026), and the prospecting sites found round it, diamonds.
    if (opts.fields) {
      ctx.font = "italic 11px Segoe UI, sans-serif";
      for (const f of opts.fields()) {
        const b = bodies.find((x) => x.key === f.belt);
        if (!b || b.orbit.au * view.scale < 40) continue;
        const [x, y] = project(f.x, f.y);
        if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
        const on = b === selected || f.here;
        ctx.strokeStyle = on ? "rgba(232,236,245,0.95)" : "rgba(190,198,214,0.75)"; ctx.lineWidth = on ? 2 : 1.2;
        ctx.strokeRect(x - 4, y - 4, 8, 8); ctx.lineWidth = 1;
        const lw = ctx.measureText(f.label).width, lx = x + 8, ly = y + 4;
        if (!hits(lx, ly - 9, lx + lw, ly + 3)) {
          boxes.push({ x0: lx, y0: ly - 9, x1: lx + lw, y1: ly + 3 });
          taken.push({ x: lx, y: ly, w: lw, more: 0 });
          ctx.fillStyle = "rgba(190,198,214,0.8)"; ctx.fillText(f.label, lx, ly);
        }
      }
    }
    if (opts.sites) {
      ctx.font = "10px Segoe UI, sans-serif";
      for (const s of opts.sites()) {
        const [x, y] = project(s.x, s.y);
        if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
        ctx.strokeStyle = s.here ? "#ffd27a" : "rgba(255,200,110,0.75)"; ctx.fillStyle = "rgba(255,200,110,0.25)";
        ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 4, y); ctx.closePath(); ctx.fill(); ctx.stroke();
        if (!taken.some((n) => x + 6 < n.x + n.w + 4 && x + 6 + 60 > n.x - 4 && Math.abs(y + 3 - n.y) < 12)) {
          ctx.fillStyle = "rgba(255,214,140,0.9)"; ctx.fillText(s.label, x + 6, y + 3);
        }
      }
    }

    // Other ships: small diamonds, named once zoomed in far enough to tell them apart.
    if (opts.contacts) {
      ctx.font = "10px Segoe UI, sans-serif";
      // Names only where there's room: a ship whose name would overlap one already placed is counted on that
      // one instead ("+2 more"), so a busy lane reads as a few names, not a smear. Every ship keeps its marker.
      const named: { x: number; y: number; w: number; label: string; colour: string; more: number }[] = [];
      const clear = (x: number, y: number, lw: number) => !taken.some((n) => x < n.x + n.w + 4 && x + lw > n.x - 4 && Math.abs(y - n.y) < 12);
      drawnContacts = [];
      for (const c of opts.contacts()) {
        const [cx, cy] = project(c.x, c.y);
        if (c.id && c.id === picked && opts.ship) {
          // The ship picked: ringed, and a line to her from ours.
          const [sx, sy] = project(ship.x, ship.y);
          ctx.strokeStyle = "#ffc96b"; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([5, 6]);
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.setLineDash([]); ctx.lineWidth = 1;
        }
        if (cx < -20 || cy < -20 || cx > w + 20 || cy > h + 20) continue;
        if (c.id) drawnContacts.push({ id: c.id, x: cx, y: cy });
        ctx.fillStyle = c.colour;
        ctx.beginPath(); ctx.moveTo(cx, cy - 3.5); ctx.lineTo(cx + 3.5, cy); ctx.lineTo(cx, cy + 3.5); ctx.lineTo(cx - 3.5, cy); ctx.closePath(); ctx.fill();
        if (view.scale <= 4000) continue;
        const lw = ctx.measureText(c.label).width, x = cx + 6, y = cy + 3;
        const clash = named.find((n) => x < n.x + n.w + 40 && x + lw > n.x - 4 && Math.abs(y - n.y) < 12);
        if (clash) clash.more++;
        // Over a world's or port's name: the marker alone.
        else if (clear(x, y, lw)) named.push({ x, y, w: lw, label: c.label, colour: c.colour, more: 0 });
      }
      ctx.globalAlpha = 0.75;
      for (const n of named) {
        ctx.fillStyle = n.colour;
        ctx.fillText(n.label, n.x, n.y);
        if (n.more) { ctx.fillStyle = "#9fb3c8"; ctx.fillText(` +${n.more} more`, n.x + n.w, n.y); }
      }
      ctx.globalAlpha = 1;
    }

    // Courses (a chase): lines through their points, and a ringed mark where they meet.
    if (opts.courses) {
      ctx.font = "10px Segoe UI, sans-serif";
      for (const c of opts.courses()) {
        if (c.points.length > 1) {
          ctx.strokeStyle = c.colour; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.8;
          if (c.dash) ctx.setLineDash([4, 5]);
          ctx.beginPath();
          c.points.forEach((q, i) => { const [x, y] = project(q.x, q.y); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
          ctx.stroke();
          ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.lineWidth = 1;
        }
        if (c.mark) {
          const [x, y] = project(c.mark.x, c.mark.y);
          ctx.strokeStyle = c.colour; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = c.colour; ctx.fillText(c.mark.label, x + 8, y - 6);
        }
      }
    }

    // The ship, and a line to the body picked; neither on another system's map.
    if (opts.ship) {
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
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // The key, at the bottom left above the scale bar (the user's, 15 December 2026): each mark drawn as on the map.
    {
      const rows: { text: string; draw: (x: number, y: number) => void }[] = [
        { text: "Starport (A green, B blue)", draw: (x, y) => {
          ctx.fillStyle = COLOUR.main; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = PORT_INK.A!; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.stroke(); } },
        ...(opts.scanned ? [{ text: "Scanned", draw: (x: number, y: number) => {
          ctx.fillStyle = COLOUR.world; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = SCANNED_INK; ctx.lineWidth = 1.6; ctx.setLineDash([3, 2.5]); ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); } }] : []),
        ...(corsairSet?.size ? [{ text: "Corsair base (found)", draw: (x: number, y: number) => {
          ctx.font = "13px Segoe UI Symbol, Segoe UI, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillStyle = CORSAIR_INK; ctx.fillText("◆", x, y); ctx.textAlign = "start"; ctx.textBaseline = "alphabetic"; } }] : []),
        ...[false, true].filter((got) => [...(ruinSet?.values() ?? [])].includes(got)).map((got) => ({ text: got ? "Ruins (empty)" : "Ruins (found)", draw: (x: number, y: number) => {
          ctx.font = "bold 13px Segoe UI, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          drawRuin(ctx, x, y, got); ctx.textAlign = "start"; ctx.textBaseline = "alphabetic"; } })),
        ...[...new Set([...(chartedSet?.values() ?? [])].flat())].map((k) => ({ text: INSTALLATION_MARK[k].name, draw: (x: number, y: number) => {
          ctx.font = "13px Segoe UI Symbol, Segoe UI, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillStyle = INSTALLATION_MARK[k].ink; ctx.fillText(INSTALLATION_MARK[k].glyph, x, y); } })),
        ...(jobSet?.size ? [{ text: "Job on foot", draw: (x: number, y: number) => {
          ctx.font = "13px Segoe UI Symbol, Segoe UI, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillStyle = JOB_MARK.ink; ctx.fillText(JOB_MARK.glyph, x, y); } }] : []),
        { text: "Jump shadow", draw: (x, y) => {
          ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fillStyle = SHADOW_FILL; ctx.fill();
          ctx.strokeStyle = SHADOW_EDGE; ctx.lineWidth = 1.2; ctx.setLineDash([2, 3]); ctx.stroke(); ctx.setLineDash([]); } },
      ];
      ctx.font = "11px Segoe UI, sans-serif";
      const rowH = 20, boxW = 18 + 16 + Math.max(...rows.map((r) => ctx.measureText(r.text).width)) + 10, boxH = rows.length * rowH + 8;
      const x0 = 10, y0 = h - 60 - boxH;
      ctx.fillStyle = "rgba(6,12,20,0.75)"; ctx.fillRect(x0, y0, boxW, boxH);
      ctx.strokeStyle = "rgba(111,138,163,0.35)"; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y0 + 0.5, boxW - 1, boxH - 1);
      rows.forEach((r, i) => {
        const cy = y0 + 4 + rowH * i + rowH / 2;
        // Each mark's own font and lines are its own: the words after the ruins' were bold.
        ctx.save(); r.draw(x0 + 16, cy); ctx.restore();
        ctx.lineWidth = 1;
        ctx.fillStyle = "rgba(207,232,255,0.85)"; ctx.fillText(r.text, x0 + 34, cy + 4);
      });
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
    ctx.fillText("To scale. Wheel: zoom · drag: pan · right-drag: rotate and tilt · double-click a body: centre on it · S: ship · A: whole system", 14, h - 16);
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
      const [x, y] = spot(b);
      const d = Math.hypot(x - mx, y - my);
      if (d < bd) { bd = d; best = b; }
    }
    // A belt's field (its square) or one of its sites (a diamond, the belt of the field nearest it), clicked: that belt
    // picked, so Piloting shows the way to them (the user's, 10 December 2026: a main world's belt was picked only at its
    // own place, and the field lies round the ring from it). Nearer than a body's place wins.
    if (opts.fields) {
      const fields = opts.fields().filter((f) => { const b = bodies.find((x) => x.key === f.belt); return b && b.orbit.au * view.scale >= 40; });
      const marks = [...fields.map((f) => ({ x: f.x, y: f.y, belt: f.belt })),
        ...(opts.sites?.() ?? []).map((s) => {
          const f = fields.reduce<(typeof fields)[number] | null>((a, x) => (!a || Math.hypot(x.x - s.x, x.y - s.y) < Math.hypot(a.x - s.x, a.y - s.y) ? x : a), null);
          return f ? { x: s.x, y: s.y, belt: f.belt } : null;
        }).filter((m): m is { x: number; y: number; belt: string } => !!m)];
      for (const m of marks) {
        const [x, y] = project(m.x, m.y), d = Math.hypot(x - mx, y - my);
        if (d < Math.min(bd, 10)) { const b = bodies.find((k) => k.key === m.belt); if (b) { bd = d; best = b; } }
      }
    }
    if (best) return best;
    // A belt is its dotted ring: clicked on the ring (or its place), it is picked.
    const [sx, sy] = project(0, 0), ct = Math.max(0.05, Math.cos(view.tilt));
    for (const b of bodies) {
      if (b.kind !== "belt" || b.main) continue;
      const r = b.orbit.au * view.scale;
      if (r < 40) continue;
      const [px, py] = project(b.x, b.y);
      const along = Math.abs(Math.hypot(mx - sx, (my - sy) / ct) - r);
      if (Math.hypot(px - mx, py - my) < 12 || along < 6) return b;
    }
    return null;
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
    // A belt: room for the prospecting sites along it (prospect.ts: up to three million km off its place).
    if (b.kind === "belt" && !b.main) return 8_000_000;
    return Math.max(b.shadowKm * 2.4, b.kind === "moon" || isStation(b) ? 20000 : 50000);
  };
  const nearestBody = () => bodies.reduce((a, b) => (Math.hypot(b.x - ship.x, b.y - ship.y) < Math.hypot(a.x - ship.x, a.y - ship.y) ? b : a), main ?? bodies[0]!);
  const focusShip = () => {
    // The body the ship is at (the nearest), framed to show its shadow and the ship.
    const near = nearestBody();
    const at = centreOf(near);
    const off = kmBetween(ship, at);
    focus(at.x, at.y, Math.max(reach(at), off * 2.6));
  };

  /** Centre on the ship herself; zoomed (`zoom`) to the body she is at when she is near one, else at the zoom it was. */
  const centreShip = (zoom: boolean) => {
    const near = nearestBody();
    const at = centreOf(near), room = reach(at);
    const off = kmBetween(ship, at);
    goal.cx = ship.x; goal.cy = ship.y;
    if (zoom && off * 2.6 <= room) goal.scale = (Math.min(w, h) * 0.33) / (room / AU_KM);
  };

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
    // A ship under the pointer, nearer than any body: picked for Piloting's chase.
    if (opts.onContact) {
      const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      let best: { id: string; d: number } | null = null;
      for (const c of drawnContacts) { const d = Math.hypot(c.x - mx, c.y - my); if (d < 10 && (!best || d < best.d)) best = { id: c.id, d }; }
      const body = nearest(e);
      const bodyD = body ? Math.hypot(spot(body)[0] - mx, spot(body)[1] - my) : Infinity;
      // A body wins a near tie: ships gather round worlds, and the world must stay clickable.
      if (best && best.d + 4 < bodyD) {
        picked = best.id; selected = null;
        opts.onContact(best.id);
        return;
      }
      picked = null;
      opts.onContact(null);
    }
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
    view.scale = goal.scale = Math.max(1, Math.min(MAX_SCALE, goal.scale * Math.pow(1.0018, -e.deltaY)));
    const [bx, by] = unproject(mx, my);
    view.cx = goal.cx = goal.cx + (ax - bx);
    view.cy = goal.cy = goal.cy + (ay - by);
  }, { passive: false });
  const keys = (e: KeyboardEvent) => {
    if (typing(e) || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "s" || e.key === "S") focusShip();
    if (e.key === "a" || e.key === "A") { fitSystem(); goal.angle = 0; goal.tilt = 0; }
  };
  window.addEventListener("keydown", keys);
  // A body picked again from the kept view: its panel shown, as a click would.
  if (selected) opts.onSelect(selected);
  // Developing: pick a body by key or name from the console, as a click on it would (window.__pickBody("Uakye-2")).
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__pickBody = (key: string) => {
    const b = bodies.find((x) => x.key === key || x.name === key);
    if (b) { selected = b; opts.onSelect(b); }
    return b ? b.key : bodies.map((x) => `${x.key} ${x.name} (${x.kind})`);
  };

  return () => {
    if (opts.keep) kept = { key: opts.keep, view: { ...goal }, ...(selected ? { body: selected.key } : {}) };
    // Taken down before its first frame (the station drawn twice over, as when landing writes the berth too): the
    // recentring still owed goes to the next drawing.
    if (wantShip) shipNext = wantShip;
    cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("keydown", keys); canvas.remove(); zoomBox.remove();
  };
}
