import type { StationId } from "../shared/stations";

/**
 * What each console's screen shows on the bridge itself: a glanceable,
 * animated display. The full interface opens on the terminal.
 */
export type ScreenPainter = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void;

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
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 30, cy + 20); ctx.lineTo(cx + 150, cy + 40); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c;
  ctx.font = "24px Consolas, monospace";
  const lines = ["JUMP-2 PLOTTED", "DEST  0304", "DIST  2 pc", "FUEL  40 t / 41 t", `CALC  ${Math.min(100, Math.floor((t * 7) % 140))}%`];
  lines.forEach((l, i) => ctx.fillText(l, w * 0.66, 130 + i * 40));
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
  ctx.fillText(`THRUST 1G   VEL ${(812 + Math.sin(t) * 3).toFixed(0)} km/s`, 30, h - 40);
};

const comms: ScreenPainter = (ctx, w, h, t) => {
  const c = "#ffc96b";
  frame(ctx, w, h, c, "Comms");
  ctx.font = "22px Consolas, monospace";
  const msgs = [
    "HIGHPORT TRAFFIC: hold at beacon 3",
    "BROKER: 12 t electronics, Cr 4,100/t",
    "FREIGHT: 2 lots to 0304, 30 t",
    "PASSAGE: 3 middle, 1 high",
    "X-BOAT: mail packet waiting",
    "CUSTOMS: manifest received",
  ];
  const start = Math.floor(t / 2) % msgs.length;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = c;
    ctx.globalAlpha = i === 5 ? 0.5 + 0.5 * Math.sin(t * 6) : 0.85;
    ctx.fillText(msgs[(start + i) % msgs.length]!, 30, 110 + i * 42);
  }
  ctx.globalAlpha = 1;
};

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
  for (const [x, y] of [[0.4, -0.3], [-0.55, 0.2], [0.15, 0.6]]) {
    ctx.beginPath(); ctx.arc(cx + x! * r, cy + y! * r, 7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.font = "22px Consolas, monospace";
  ctx.fillText("WEAPONS SAFE", 30, h - 36);
};

const engineering: ScreenPainter = (ctx, w, h, t) => {
  const c = "#c99bff";
  frame(ctx, w, h, c, "Engineering");
  const sys = [["POWER PLANT", 0.82], ["M-DRIVE", 0.35], ["J-DRIVE", 0.05], ["SENSORS", 0.6], ["LIFE SUPPORT", 0.9]] as const;
  ctx.font = "22px Consolas, monospace";
  sys.forEach(([name, v], i) => {
    const y = 110 + i * 48;
    const val = Math.max(0, Math.min(1, v + Math.sin(t * 1.3 + i) * 0.03));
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
