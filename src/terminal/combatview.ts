/**
 * The Weapons station in a fight (docs/design.md, Ship combat): Weapons's range
 * plot (rangeplot.ts) with the fight played out on it, our ship at the centre and
 * theirs on her bearing in the band the fight is at, the system's other traffic
 * faint behind; under it the detailed log of every roll; and beside it the
 * actions open now (with Done) and both ships.
 *
 * Built once and kept while the fight lasts: the terminal redraws a station on
 * every change to the game, which would restart the animations, so the page
 * puts this view's own elements back each time and calls update().
 */
import { hushCost } from "../shared/combat/game";
import { STEP_NAME, outcomeText, MOVE_COST, thrustNow, ammoText, defencesText, type Action, type CombatState, type LogLine, type Side } from "../shared/combat/engine";
import { BANDS, BAND_NAME, LOCATION_NAME, type Band, type Location } from "../shared/combat/ships";
import { drawRings, plotRadius } from "./rangeplot";

/** Where in each band a ship is drawn (km): inside it, nearer the near edge. */
const BAND_KM: Readonly<Record<Band, number>> = { adjacent: 0.4, close: 4, short: 300, medium: 4_500, long: 17_000, veryLong: 36_000, distant: 120_000 };

/** Another ship in the system, from ours (km east and north), drawn faint behind the fight. */
export interface Bystander { id: string; dx: number; dy: number; label: string }

export interface CombatView {
  view: HTMLElement;
  side: HTMLElement;
  update(s: CombatState, actions: Action[]): void;
  dispose(): void;
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);

/** One animation on the plot: what, from which side, how long, and when it began. */
interface Fx { kind: NonNullable<LogLine["fx"]>; side: Side | "both"; ms: number; start: number }

/** The fight's time so far: minutes, with seconds once a dogfight has run. */
const clock = (minutes: number) => { const s = Math.round(minutes * 60); return s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s / 60} minutes`; };

export function mountCombat(onAct: (id: string) => void, onClose: () => void, traffic: () => Bystander[] = () => [], credits: () => number = () => 0,
  hushers: () => { pay: string; threat: string } = () => ({ pay: "", threat: "" })): CombatView {
  const view = document.createElement("section");
  view.className = "view combat-view";
  const canvas = document.createElement("canvas");
  const log = document.createElement("div");
  log.className = "combat-log";
  view.append(canvas, log);
  const side = document.createElement("aside");
  side.className = "side combat-side";

  let state: CombatState | null = null;
  let shown = 0;
  const queue: Fx[] = [];
  let playing: Fx | null = null;
  /** How far off the other ship is drawn (log km), eased towards where the range puts it. */
  let themLog = NaN;
  let raf = 0;

  side.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!b || b.disabled) return;
    if (b.dataset.act === "close") onClose(); else onAct(b.dataset.act!);
  });

  // ---- The plot ----------------------------------------------------------------
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const s = state;
    const w = (canvas.width = canvas.clientWidth * devicePixelRatio), h = (canvas.height = canvas.clientHeight * devicePixelRatio);
    const c = canvas.getContext("2d")!;
    c.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    const W = w / devicePixelRatio, H = h / devicePixelRatio;
    c.fillStyle = "#03070c";
    c.fillRect(0, 0, W, H);
    const bg = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.6);
    bg.addColorStop(0, "#071423"); bg.addColorStop(1, "#02060c");
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    if (!s) return;
    // The range plot: our ship at the centre, the band the fight is at shaded.
    const cx = W / 2, cy = (H - 18) / 2, rMax = Math.min(W, H - 18) / 2 - 24;
    drawRings(c, cx, cy, rMax, BAND_NAME[s.range]);
    // The rest of the system's traffic, faint (the clock is held: they keep their places).
    c.font = "10px Segoe UI, sans-serif";
    c.textAlign = "left";
    for (const b of traffic()) {
      const km = Math.hypot(b.dx, b.dy);
      if (km > 300_000) continue;
      const r = plotRadius(km, rMax), a = Math.atan2(b.dy, b.dx), x = cx + Math.cos(a) * r, y = cy - Math.sin(a) * r;
      c.fillStyle = "rgba(160,190,215,0.3)";
      c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x + 4, y); c.lineTo(x, y + 4); c.lineTo(x - 4, y); c.closePath(); c.fill();
      c.fillStyle = "rgba(160,190,215,0.35)";
      c.fillText(b.label, x + 7, y + 3);
    }
    // Where they are: on their bearing, in their band, nudged by the Thrust banked towards the next band.
    const i = BANDS.indexOf(s.range), cost = MOVE_COST[s.range];
    const frac = Math.max(-0.45, Math.min(0.45, -s.bank / cost / 2));
    const next = BANDS[Math.max(0, Math.min(BANDS.length - 1, i + Math.sign(frac)))]!;
    const goal = s.docked ? Math.log10(0.15) : Math.log10(BAND_KM[s.range]) + Math.abs(frac) * (Math.log10(BAND_KM[next]) - Math.log10(BAND_KM[s.range]));
    if (Number.isNaN(themLog)) themLog = goal;
    themLog += (goal - themLog) * 0.08;
    const bearing = s.bearing ?? ((s.seed % 360) * Math.PI) / 180;
    const rThem = Math.max(18, plotRadius(10 ** themLog, rMax));
    const us = { x: cx, y: cy }, them = { x: cx + Math.cos(bearing) * rThem, y: cy - Math.sin(bearing) * rThem };
    const ship = (p: { x: number; y: number }, colour: string, facing: 1 | -1, name: string, hull: number, max: number) => {
      // Nose towards the other ship.
      const toward = facing === 1 ? -bearing : Math.PI - bearing;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(toward);
      c.fillStyle = colour;
      c.beginPath(); c.moveTo(12, 0); c.lineTo(-8, -7); c.lineTo(-5, 0); c.lineTo(-8, 7); c.closePath(); c.fill();
      c.restore();
      c.fillStyle = "rgba(207,232,255,0.85)";
      c.font = "11px Segoe UI, sans-serif";
      c.textAlign = "center";
      c.fillText(name, p.x, p.y + 26);
      c.fillStyle = "rgba(255,255,255,0.12)";
      c.fillRect(p.x - 22, p.y + 31, 44, 4);
      c.fillStyle = hull / max > 0.6 ? "#7dffb0" : hull / max > 0.3 ? "#ffc96b" : "#ff6b6b";
      c.fillRect(p.x - 22, p.y + 31, 44 * Math.max(0, hull / max), 4);
    };
    ship(us, "#5fd4ff", 1, s.ships.player.name, s.ships.player.hull, s.ships.player.hullMax);
    if (s.outcome !== "pirates destroyed") ship(them, "#ff6b6b", -1, s.ships.pirate.name, s.ships.pirate.hull, s.ships.pirate.hullMax);
    // Missiles in flight: dots along the way, by the rounds still to go.
    for (const v of s.salvos) {
      const from = v.from === "player" ? us : them, to = v.from === "player" ? them : us;
      const total = Math.max(1, v.roundsLeft + 1), t = 1 - v.roundsLeft / total;
      for (let k = 0; k < Math.min(6, v.missiles); k++) {
        c.fillStyle = v.from === "player" ? "#7dffb0" : "#ffb070";
        c.beginPath(); c.arc(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t + (k - 2.5) * 4, 2, 0, Math.PI * 2); c.fill();
      }
    }
    // The animation playing now, one after another from the log.
    if (!playing && queue.length) { playing = queue.shift()!; playing.start = now; }
    if (playing) {
      const f = playing, t = Math.min(1, (now - f.start) / f.ms);
      const shooter = f.side === "player" ? us : them, victim = f.side === "player" ? them : us;
      c.lineWidth = 2;
      if (f.kind === "shot" || f.kind === "hit" || f.kind === "miss") {
        const end = f.kind === "miss" ? { x: victim.x + (victim.x - shooter.x) * 0.15, y: victim.y - 18 } : victim;
        c.strokeStyle = f.side === "player" ? `rgba(125,255,176,${1 - t})` : `rgba(255,120,110,${1 - t})`;
        c.beginPath(); c.moveTo(shooter.x, shooter.y); c.lineTo(shooter.x + (end.x - shooter.x) * Math.min(1, t * 3), shooter.y + (end.y - shooter.y) * Math.min(1, t * 3)); c.stroke();
        if (f.kind === "hit" && t > 0.3) { c.fillStyle = `rgba(255,210,140,${1 - t})`; c.beginPath(); c.arc(victim.x, victim.y, 6 + t * 18, 0, Math.PI * 2); c.fill(); }
      } else if (f.kind === "missile") {
        c.fillStyle = f.side === "player" ? "#7dffb0" : "#ffb070";
        c.beginPath(); c.arc(shooter.x + (victim.x - shooter.x) * t * 0.3, shooter.y + (victim.y - shooter.y) * t * 0.3, 3, 0, Math.PI * 2); c.fill();
      } else if (f.kind === "crit") {
        // A critical hit lands on the side named (the victim).
        const at = f.side === "player" ? us : them;
        c.strokeStyle = `rgba(255,160,60,${1 - t})`;
        c.lineWidth = 3;
        c.beginPath(); c.arc(at.x, at.y, 10 + t * 30, 0, Math.PI * 2); c.stroke();
      } else if (f.kind === "sand" || f.kind === "pd") {
        const at = f.side === "player" ? us : them;
        for (let k = 0; k < 14; k++) {
          const a = k * 2.4, d = 8 + t * 26 * ((k % 3) + 1) / 3;
          c.fillStyle = f.kind === "sand" ? `rgba(200,190,170,${0.8 * (1 - t)})` : `rgba(255,255,180,${1 - t})`;
          c.fillRect(at.x + Math.cos(a) * d + (f.side === "player" ? 18 : -18), at.y + Math.sin(a) * d, 2, 2);
        }
      } else if (f.kind === "end") {
        c.fillStyle = `rgba(255,255,255,${Math.sin(t * Math.PI) * 0.15})`;
        c.fillRect(0, 0, W, H);
      }
      if (t >= 1) playing = null;
    }
    // The steps of the round, and whose part it is.
    c.textAlign = "left";
    c.font = "12px Segoe UI, sans-serif";
    c.fillStyle = "rgba(207,232,255,0.8)";
    const whose = s.step === "hail" ? "" : s.outcome ? "" : ` · ${s.order[s.acting] === "player" ? "our" : "their"} part`;
    c.fillText(s.outcome ? "The fight is over" : s.step === "hail" ? "They hail us" : `${s.dogfight?.on ? "Dogfight · " : ""}Round ${s.round} · ${STEP_NAME[s.step]}${whose} · ${clock(s.minutes)} in`, 12, H - 10);
  };
  raf = requestAnimationFrame(draw);

  // ---- The log -------------------------------------------------------------------
  const rollText = (l: LogLine) => {
    const r = l.roll;
    if (!r) return "";
    const dms = r.dms.map((d) => `${sign(d.dm)} ${esc(d.label)}`).join(" ");
    return `<details><summary>${esc(r.who)}: ${esc(r.what)}${r.target ? ` · ${r.total} against ${r.target}, Effect ${sign(r.effect!)}` : ` · ${r.total}`}</summary>
      <div class="m">2D [${r.dice.join(", ")}]${dms ? ` ${dms}` : ""} = ${r.total}${r.target ? ` · needs ${r.target}+` : ""}</div></details>`;
  };
  const logLine = (l: LogLine) => `<div class="cl ${l.side}${l.fx === "crit" ? " crit" : ""}${l.fx === "end" ? " end" : ""}"><span class="t">${l.round ? `R${l.round} ${STEP_NAME[l.step][0]}` : "—"}</span><span class="x">${esc(l.text)}${rollText(l)}</span></div>`;

  // ---- The side panel: where things stand, and what can be done ------------------
  const shipPanel = (s: CombatState, who: Side) => {
    const sh = s.ships[who], ours = who === "player";
    const crits = (Object.entries(sh.crits) as [Location, number][]).filter(([, v]) => v > 0);
    const mounts = sh.mounts.map((m) => `${esc(m.label)}${m.state !== "ok" ? ` <span class="loss">${m.state}</span>` : ""}${ammoText(m) ? ` <span class="m">${esc(ammoText(m))}</span>` : ""}`).join("<br>");
    const defences = defencesText(sh), held = s.tractor && s.tractor.by !== who;
    return `<div class="cship ${who}"><p class="world"><b>${esc(sh.name)}</b> <span class="m">${esc(sh.type)}, ${sh.tons} t</span></p>
      <dl><dt>Hull</dt><dd>${sh.hull} of ${sh.hullMax}</dd><dt>Armour</dt><dd>${sh.armour}</dd>
        <dt>Thrust</dt><dd>${thrustNow(s, who)}${ours && s.turns.player.evade ? ` <span class="m">${s.turns.player.evade} kept to dodge</span>` : ""}</dd>
        <dt>Lock</dt><dd>${s.locks[who] ? `on ${ours ? "them" : "us"}` : "none"}</dd>
        ${mounts ? `<dt>Weapons</dt><dd>${mounts}</dd>` : ""}
        ${defences ? `<dt>Defences</dt><dd>${esc(defences)}</dd>` : ""}
        ${held ? `<dt>Held</dt><dd><span class="loss">in ${ours ? "their" : "our"} tractor beam</span></dd>` : ""}
        ${sh.radLost && Math.floor(sh.radLost) ? `<dt>Radiation</dt><dd><span class="loss">DM−${Math.floor(sh.radLost)} to everything</span></dd>` : ""}
        ${crits.length ? `<dt>Damage</dt><dd>${crits.map(([k, v]) => `<span class="loss">${LOCATION_NAME[k]} ${v}</span>`).join(", ")}</dd>` : ""}
        ${ours && sh.down?.length ? `<dt>Down</dt><dd><span class="loss">${sh.down.map(esc).join(", ")}</span></dd>` : ""}</dl></div>`;
  };
  // A lawful ship that yielded to us: her crew can be paid off or threatened so she doesn't report it (combat/game.ts hushCrew).
  const hushHtml = (s: CombatState) => {
    if (s.outcome !== "yielded" || s.by !== "player" || !s.lawful) return "";
    if (s.hush) return `<p class="m">${s.hush.ok ? "She won't report the attack, though any distress call that got out and any ship that saw still count." : "Her crew will talk."}</p>`;
    const cost = hushCost(s), poor = cost > credits(), who = hushers();
    return `<p>So she doesn't report it, one try, against her captain's 2D+1:</p>
      <p><button type="button" class="small" data-act="hush:pay" ${poor ? `disabled title="The account has Cr${credits().toLocaleString()}"` : ""}>Pay her crew off · Cr${cost.toLocaleString()}</button>
        <span class="m">${esc(who.pay)}, +2 for paying</span></p>
      <p><button type="button" class="small" data-act="hush:threat">Threaten them</button>
        <span class="m">${esc(who.threat)}</span></p>
      <p class="m">Her distress call, if she ran, and other ships that saw still count.</p>`;
  };
  const button = (a: Action) => `<button type="button" class="${a.id === "done" ? "act" : a.id === "surrender" ? "small danger" : a.group === "react" ? "act react" : "small"}" data-act="${esc(a.id)}" ${a.disabled ? `disabled title="${esc(a.disabled)}"` : ""}>${esc(a.label)}${a.detail ? `<span class="m">${esc(a.detail)}</span>` : ""}</button>`;

  const update = (s: CombatState, acts: Action[]) => {
    state = s;
    // New log lines: shown, and their animations queued.
    if (s.log.length < shown) { shown = 0; log.innerHTML = ""; }
    const fresh = s.log.slice(shown);
    shown = s.log.length;
    if (fresh.length) {
      log.insertAdjacentHTML("beforeend", fresh.map(logLine).join(""));
      log.scrollTop = log.scrollHeight;
      for (const l of fresh) if (l.fx && l.fx !== "move") queue.push({ kind: l.fx, side: l.side, ms: l.fx === "end" ? 900 : l.fx === "crit" ? 700 : 450, start: 0 });
    }
    const incoming = s.pending?.salvo
      ? `${s.salvos.find((v) => v.id === s.pending!.salvo)?.missiles ?? ""} missiles closing on us`
      : s.pending ? `Their ${s.ships.pirate.mounts.find((m) => m.id === s.pending!.mount)?.groups[s.pending.group ?? 0]?.label.toLowerCase() ?? "guns"} fires${s.pending.called ? `, aimed at our ${LOCATION_NAME[s.pending.called].toLowerCase()}` : ""}` : "";
    const who = s.pending ? `${incoming}: react?` : s.outcome ? "" : s.step === "hail" ? "They hail us" : s.order[s.acting] === "player" ? `${STEP_NAME[s.step]} step: our move` : `${STEP_NAME[s.step]} step: their move`;
    const groups = { react: acts.filter((a) => a.group === "react"), step: acts.filter((a) => a.group === "step"), always: acts.filter((a) => a.group === "always") };
    side.innerHTML = `<h2>Weapons <span class="red-alert">Red alert</span></h2>
      <p class="combat-range">${esc(BAND_NAME[s.range])} range${s.docked ? ", docked" : ""}${s.dogfight?.on ? ` · dogfight: ${s.dogfight.winner === "player" ? `we have the edge (+2${s.dogfight.margin ? `, +${s.dogfight.margin} next round` : ""})` : s.dogfight.winner === "pirate" ? "they have the edge (−2 to us)" : "even"}` : ""}${s.salvos.length ? ` · ${s.salvos.map((v) => `${v.missiles} missile${v.missiles === 1 ? "" : "s"} ${v.from === "player" ? "outbound" : "inbound"}${v.roundsLeft > 0 ? ` (${v.roundsLeft})` : ""}`).join(", ")}` : ""}</p>
      ${s.outcome ? `<div class="event court"><p class="world"><b>${esc(outcomeText(s))}</b></p>${hushHtml(s)}<p><button type="button" class="act" data-act="close">Stand down</button></p></div>` : ""}
      ${who ? `<h3>${esc(who)}</h3>` : ""}
      <div class="combat-actions">
        ${groups.react.map(button).join("")}
        ${groups.step.map(button).join("")}
        ${groups.always.length ? `<div class="always">${groups.always.map(button).join("")}</div>` : ""}
      </div>
      ${shipPanel(s, "player")}${shipPanel(s, "pirate")}`;
  };

  return {
    view, side, update,
    dispose() { cancelAnimationFrame(raf); },
  };
}
