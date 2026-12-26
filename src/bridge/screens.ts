import type { StationId } from "../shared/stations";
import type { GameState } from "../shared/game";
import { type Universe, parsecs } from "../shared/universe";
import { SHIP } from "../shared/ship";
import { jumpProgress, now } from "../shared/gameclock";
import { progress, speedKms } from "../shared/travel";
import { hullLost, jumpDriveWorks, powerNow } from "../shared/upkeep";

/**
 * What each console's screen shows on the bridge itself: a glanceable,
 * animated display. The full interface opens on the terminal.
 */
export type ScreenPainter = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void;

/** What the screens say of the ship, as she is now. */
interface ScreenFacts { jump: boolean; course: string[]; helm: string; messages: string[]; contacts: number; weapons: string; bars: [string, number][] }
let facts: ScreenFacts = { jump: false, course: [], helm: "", messages: [], contacts: 0, weapons: "", bars: [] };
export const showOnScreens = (f: ScreenFacts): void => { facts = f; };

/** Read off the game; `contacts`: how many ships the sensors hold, if it has been counted again. */
export function screenFacts(g: GameState, u: Universe, contacts = facts.contacts): ScreenFacts {
  const s = g.ship, j = s.jump, t = s.trip, to = j?.to ?? s.plot?.to, from = u.byHex.get(g.at), w = to ? u.byHex.get(to) : undefined;
  const fuel = `FUEL  ${Math.round(s.fuel)} t / ${SHIP.fuelCapacity} t`, fight = !!s.combat && !s.combat.outcome;
  const kms = t ? speedKms(t, progress(t)) : 0, thrust = t && kms > 0 ? `THRUST ${SHIP.thrust}G   VEL ${kms < 10 ? kms.toFixed(1) : Math.round(kms)} km/s` : null;
  return {
    jump: !!j, contacts: j ? 0 : contacts,
    course: j ? ["IN JUMP SPACE", `DEST  ${j.to}`, w?.name ?? "", `${Math.ceil(j.hours * (1 - jumpProgress(j)))} h TO GO`, fuel]
      : s.plot && w ? [s.plot.ok ? "JUMP PLOTTED" : "BAD PLOT", `DEST  ${w.at}`, w.name, `DIST  ${from ? parsecs(from, w) : "?"} pc`, fuel]
      : ["NO JUMP PLOTTED", `AT    ${g.at}`, from?.name ?? "", `JUMP-${SHIP.jump} DRIVE`, fuel],
    helm: j ? "IN JUMP SPACE" : thrust ?? (s.loc.mode === "docked" ? "DOCKED" : s.loc.mode === "landed" ? "LANDED" : s.loc.mode === "orbit" ? "IN ORBIT" : "HOLDING"),
    messages: (s.log ?? []).slice(0, 6).map((l) => l.replace(/^\d{3}-\d+ /, "")).reverse(),
    weapons: !SHIP.armed ? "NO WEAPONS" : fight ? "WEAPONS HOT" : "WEAPONS SAFE",
    bars: [["POWER PLANT", SHIP.power ? powerNow(now(g)) / SHIP.power : 0], ["M-DRIVE", SHIP.baseThrust ? SHIP.thrust / SHIP.baseThrust : 0], ["J-DRIVE", jumpDriveWorks(g) ? 1 : 0],
      ["HULL", 1 - hullLost(g) / SHIP.hullPoints], ["FUEL", s.fuel / SHIP.fuelCapacity]],
  };
}
/** A line cut to fit. */
const fit = (l: string, n: number): string => (l.length > n ? `${l.slice(0, n - 1)}…` : l);

/** The unlit glass: a dark teal, so a screen reads as switched on across the bridge. */
const BG = "#0a2632";

function frame(ctx: CanvasRenderingContext2D, w: number, h: number, colour: string, title: string): void {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = colour;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.globalAlpha = 1;
  ctx.fillStyle = colour;
  ctx.font = "600 30px Segoe UI, sans-serif";
  ctx.fillText(title.toUpperCase(), 30, 52);
  ctx.globalAlpha = 0.35;
  ctx.fillRect(30, 64, w - 60, 2);
  ctx.globalAlpha = 1;
}

const astrogation: ScreenPainter = (ctx, w, h, t) => {
  const c = "#5fd4ff";
  frame(ctx, w, h, c, "Astrogation");
  const cx = w * 0.38, cy = h * 0.58;
  ctx.strokeStyle = c;
  for (const r of [60, 120, 180]) {
    ctx.globalAlpha = 0.25;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  }
  const stars = [[-140, -60], [-60, 90], [80, -120], [150, 40], [30, 20], [-170, 120], [190, -40], [110, 140]];
  ctx.globalAlpha = 1;
  for (const [x, y] of stars) {
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(cx + x!, cy + y!, 6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -t * 30;
  ctx.lineWidth = 3;
  // The course, if there is one.
  if (facts.course.length && !facts.course[0]!.startsWith("NO ")) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 30, cy + 20); ctx.lineTo(cx + 150, cy + 40); ctx.stroke(); }
  ctx.setLineDash([]);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c;
  ctx.font = "24px Consolas, monospace";
  facts.course.forEach((l, i) => ctx.fillText(fit(l, 21), w * 0.66, 130 + i * 40));
};

const piloting: ScreenPainter = (ctx, w, h, t) => {
  const c = "#7dffb0";
  frame(ctx, w, h, c, "Helm");
  const cx = w / 2, cy = h * 0.58;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(t * 0.3) * 0.08);
  ctx.strokeStyle = c;
  ctx.lineWidth = 3;
  for (let i = -3; i <= 3; i++) {
    ctx.globalAlpha = i === 0 ? 1 : 0.4;
    const y = i * 40 + Math.sin(t * 0.2) * 12;
    ctx.beginPath(); ctx.moveTo(i === 0 ? -260 : -80, y); ctx.lineTo(i === 0 ? 260 : 80, y); ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "#ffffff";
  ctx.beginPath(); ctx.moveTo(cx - 60, cy); ctx.lineTo(cx - 20, cy); ctx.lineTo(cx, cy + 15); ctx.lineTo(cx + 20, cy); ctx.lineTo(cx + 60, cy); ctx.stroke();
  ctx.fillStyle = c;
  ctx.font = "24px Consolas, monospace";
  ctx.fillText(facts.helm, 30, h - 40);
};

const comms: ScreenPainter = (ctx, w, h, t) => {
  const c = "#ffc96b";
  frame(ctx, w, h, c, "Comms");
  ctx.font = "22px Consolas, monospace";
  // The ship's own log, the newest at the foot; nothing gets through in Jump Space.
  const msgs = facts.jump ? ["NO SIGNAL"] : facts.messages;
  msgs.forEach((m, i) => {
    ctx.fillStyle = c;
    ctx.globalAlpha = i === msgs.length - 1 ? 0.5 + 0.5 * Math.sin(t * 6) : 0.85;
    ctx.fillText(fit(m, Math.floor((w - 60) / 12.2)), 30, 110 + i * 42);
  });
  ctx.globalAlpha = 1;
};

const BLIPS = [[0.4, -0.3], [-0.55, 0.2], [0.15, 0.6], [-0.3, -0.6], [0.7, 0.25], [-0.75, -0.25], [0.1, -0.8], [-0.35, 0.7]] as const;
const sensors: ScreenPainter = (ctx, w, h, t) => {
  const c = "#ff6b6b";
  frame(ctx, w, h, c, "Sensors / Weapons");
  const cx = w / 2, cy = h * 0.58, r = Math.min(w, h) * 0.36;
  ctx.strokeStyle = c;
  ctx.lineWidth = 2;
  for (const f of [0.33, 0.66, 1]) {
    ctx.globalAlpha = 0.3;
    ctx.beginPath(); ctx.arc(cx, cy, r * f, 0, Math.PI * 2); ctx.stroke();
  }
  const a = t * 1.2;
  const g = ctx.createConicGradient ? ctx.createConicGradient(a - 0.8, cx, cy) : null;
  if (g) {
    g.addColorStop(0, "rgba(255,107,107,0)");
    g.addColorStop(0.12, "rgba(255,107,107,0.45)");
    g.addColorStop(0.125, "rgba(255,107,107,0)");
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = c;
  // One blip for each ship in range, as far as there is room.
  for (const [x, y] of BLIPS.slice(0, facts.contacts)) {
    ctx.beginPath(); ctx.arc(cx + x! * r, cy + y! * r, 7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.font = "22px Consolas, monospace";
  ctx.fillText(facts.jump ? "NO SIGNAL" : facts.weapons, 30, h - 36);
};

const engineering: ScreenPainter = (ctx, w, h, t) => {
  const c = "#c99bff";
  frame(ctx, w, h, c, "Engineering");
  ctx.font = "22px Consolas, monospace";
  facts.bars.forEach(([name, v], i) => {
    const y = 110 + i * 48;
    const val = Math.max(0, Math.min(1, v + (v > 0 ? Math.sin(t * 1.3 + i) * 0.01 : 0)));
    ctx.fillStyle = c;
    ctx.fillText(name, 30, y + 18);
    ctx.globalAlpha = 0.25;
    ctx.fillRect(260, y, w - 300, 22);
    ctx.globalAlpha = 1;
    ctx.fillRect(260, y, (w - 300) * val, 22);
  });
};

// The ship's office has no console on the bridge, so no screen.
const admin: ScreenPainter = (ctx, w, h, t) => {
  const c = "#d6dde6";
  frame(ctx, w, h, c, "Admin");
  ctx.fillStyle = c;
  ctx.font = "22px Consolas, monospace";
  const rows = ["CREW ROSTER", "PAYROLL", "MAINTENANCE", "CARGO MANIFEST", "LOG"];
  rows.forEach((r, i) => {
    ctx.globalAlpha = i === Math.floor(t / 2) % rows.length ? 1 : 0.45;
    ctx.fillText(r, 40, 120 + i * 62);
    ctx.fillRect(400, 104 + i * 62, (w - 460) * (0.3 + 0.6 * Math.abs(Math.sin(i * 1.7 + t * 0.2))), 14);
  });
  ctx.globalAlpha = 1;
};

export const SCREENS: Partial<Record<StationId, ScreenPainter>> = { astrogation, piloting, comms, sensors, engineering, admin };
