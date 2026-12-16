/**
 * Weapons's range plot: the ship at the centre and the contacts around it out
 * to the edge of Distant range (300,000 km, High Guard), on a log scale from
 * 100 m so those alongside and those far off both show. Rings mark the Core
 * Rulebook's range bands (p160). Click a contact to pick it. A fight is drawn
 * on the same plot (combatview.ts), with these rings and this scale.
 */

import { kmText, VERY_LONG_KM } from "../shared/distance";

/** A contact as the plot shows it: where it is from the ship (km, east and north), and how to draw it. */
export interface PlotContact {
  id: string;
  dx: number;
  dy: number;
  label: string;
  colour: string;
  /** A mission's own ship: where ships sit on top of one another, hers is the dot on top, the name first, and the first picked. */
  first?: boolean;
}

/** Each band's outer edge (Core p160): Adjacent to 1 km, Close to 10, and so on out to Distant. */
export const RINGS: readonly { name: string; km: number }[] = [
  { name: "Adjacent", km: 1 }, { name: "Close", km: 10 }, { name: "Short", km: 1_250 }, { name: "Medium", km: 10_000 },
  { name: "Long", km: 25_000 }, { name: "Very Long", km: VERY_LONG_KM }, { name: "Distant", km: 300_000 },
];
export const MAX_KM = 300_000, MIN_KM = 0.1;

/** km from the ship to plot radius, px (log scale from MIN_KM). */
export const plotRadius = (km: number, rMax: number) => (Math.log10(Math.max(MIN_KM, km) / MIN_KM) / Math.log10(MAX_KM / MIN_KM)) * rMax;

/** The rings and cross-hairs, round (cx, cy); the weapons' working ranges (Medium and Long) a little brighter, and one band shaded. */
export function drawRings(ctx: CanvasRenderingContext2D, cx: number, cy: number, rMax: number, shade?: string): void {
  ctx.font = "10px Segoe UI, sans-serif";
  ctx.textAlign = "left";
  for (const [i, b] of RINGS.entries()) {
    const r = plotRadius(b.km, rMax);
    if (b.name === shade) {
      const r0 = i ? plotRadius(RINGS[i - 1]!.km, rMax) : 0;
      ctx.fillStyle = "rgba(255,107,107,0.07)";
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.arc(cx, cy, r0, 0, Math.PI * 2, true); ctx.fill();
    }
    ctx.strokeStyle = b.name === "Medium" || b.name === "Long" ? "rgba(255,138,122,0.45)" : "rgba(95,212,255,0.25)";
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = b.name === shade ? "#ff9a9a" : "rgba(160,190,215,0.7)";
    // Labels up one line from the centre, each just inside its ring: the rings are at least 14 px apart there, more
    // than a label is tall, so they stack without overlapping (fanned at different angles, the long ones collided).
    const at = (78 * Math.PI) / 180;
    ctx.fillText(`${b.name} ${kmText(b.km)}`, cx + r * Math.cos(at) + 4, cy - r * Math.sin(at) + 11);
  }
  ctx.strokeStyle = "rgba(95,212,255,0.12)";
  ctx.beginPath(); ctx.moveTo(cx - rMax, cy); ctx.lineTo(cx + rMax, cy); ctx.moveTo(cx, cy - rMax); ctx.lineTo(cx, cy + rMax); ctx.stroke();
}

export function mountRangePlot(host: HTMLElement, contacts: () => PlotContact[], onSelect: (id: string | null) => void): { select(id: string | null): void; dispose(): void } {
  const canvas = document.createElement("canvas");
  canvas.className = "rangeplot";
  host.append(canvas);
  const ctx = canvas.getContext("2d")!;
  let selected: string | null = null, raf = 0, w = 0, h = 0, drawn: { id: string; x: number; y: number; first: boolean }[] = [];

  const radius = plotRadius;

  const draw = () => {
    const box = canvas.getBoundingClientRect();
    if (box.width !== w || box.height !== h) {
      w = box.width; h = box.height;
      canvas.width = Math.round(w * devicePixelRatio); canvas.height = Math.round(h * devicePixelRatio);
    }
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, rMax = Math.min(w, h) / 2 - 28;
    // Not laid out yet (hidden, or no room): nothing to draw, but keep the loop going (a throw here stopped it for good).
    if (rMax <= 0) { raf = requestAnimationFrame(draw); return; }
    drawRings(ctx, cx, cy, rMax);
    // The ship.
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(cx, cy - 6); ctx.lineTo(cx + 4, cy + 4); ctx.lineTo(cx - 4, cy + 4); ctx.closePath(); ctx.fill();
    // The contacts.
    drawn = [];
    // Contacts' names nudged down where they would land on one already written (ships alongside one another).
    const labelled: { x: number; y: number; w: number }[] = [];
    // A mission's ships first (their names on top of a stack), their dots drawn last (on top of the others').
    const shown = contacts().filter((c) => Math.hypot(c.dx, c.dy) <= MAX_KM).sort((a, b) => Number(!!b.first) - Number(!!a.first));
    const at = (c: PlotContact) => { const r = radius(Math.hypot(c.dx, c.dy), rMax), a = Math.atan2(c.dy, c.dx); return { x: cx + Math.cos(a) * r, y: cy - Math.sin(a) * r }; };
    for (const c of [...shown].reverse()) {
      const { x, y } = at(c);
      drawn.push({ id: c.id, x, y, first: !!c.first });
      ctx.fillStyle = c.colour;
      ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y); ctx.closePath(); ctx.fill();
      if (c.id === selected) {
        ctx.strokeStyle = "#7dffb0"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
        ctx.lineWidth = 1;
      }
    }
    for (const c of shown) {
      const { x, y } = at(c);
      ctx.fillStyle = "rgba(207,232,255,0.8)";
      const lw = ctx.measureText(c.label).width;
      let ly = y + 4;
      for (let k = 0; k < 8 && labelled.some((o) => Math.abs(o.y - ly) < 11 && x + 8 < o.x + o.w && o.x < x + 8 + lw); k++) ly += 12;
      labelled.push({ x: x + 8, y: ly, w: lw });
      ctx.fillText(c.label, x + 8, ly);
    }
    if (!drawn.length) {
      ctx.fillStyle = "rgba(160,190,215,0.7)"; ctx.font = "12px Segoe UI, sans-serif";
      ctx.fillText("No ships within 300,000 km", cx - 80, cy + 30);
    }
    raf = requestAnimationFrame(draw);
  };
  canvas.addEventListener("click", (e) => {
    const box = canvas.getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    let bestD = 14;
    for (const d of drawn) bestD = Math.min(bestD, Math.hypot(d.x - x, d.y - y));
    // Ships on top of one another (within a few pixels of the nearest): a mission's first, then each click on the
    // stack picks the next of them.
    const stack = drawn.filter((d) => Math.hypot(d.x - x, d.y - y) <= bestD + 3).sort((a, b) => Number(b.first) - Number(a.first));
    const i = stack.findIndex((d) => d.id === selected);
    const best = stack.length ? stack[i < 0 ? 0 : (i + 1) % stack.length]!.id : null;
    selected = best;
    onSelect(best);
  });
  raf = requestAnimationFrame(draw);
  return {
    select(id) { selected = id; },
    dispose() { cancelAnimationFrame(raf); canvas.remove(); },
  };
}
