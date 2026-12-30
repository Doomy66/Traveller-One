/**
 * The Weapons station in a fight (docs/design.md, Ship combat): Weapons's range
 * plot (rangeplot.ts) with the fight played out on it, our ship at the centre and
 * theirs on her bearing in the band the fight is at, the system's other traffic
 * faint behind; under it the detailed log of every roll; and beside it the
 * actions open now (with Done) and both ships. A group of theirs is drawn ship
 * by ship, each on her own bearing and at her own range; the one targeted is
 * ringed, and the side panel lists them all with a button to target each.
 *
 * Built once and kept while the fight lasts: the terminal redraws a station on
 * every change to the game, which would restart the animations, so the page
 * puts this view's own elements back each time and calls update().
 */
import { esc, signed, cr, plural } from "../shared/text";
import { canHush, canSpare, hushCost } from "../shared/combat/game";
import { HIJACK_CARGO_PAID } from "../shared/missionplay";
import { STEP_NAME, outcomeText, MOVE_COST, thrustNow, wardThrust, ammoText, defencesText, enemiesOf, boardingBegun, boardingView, weGaveIn, type Action, type CombatState, type LogLine, type Pair, type Side } from "../shared/combat/engine";
import { LOCATION_NAME, mountText, type Location } from "../shared/combat/ships";
import { BAND_NAME, BAND_KM, BANDS } from "../shared/distance";
import { drawRings, plotRadius } from "./rangeplot";

/** Another ship in the system, from ours (km east and north), drawn faint behind the fight. */
export interface Bystander { id: string; dx: number; dy: number; label: string }

export interface CombatView {
  view: HTMLElement;
  side: HTMLElement;
  update(s: CombatState, actions: Action[]): void;
  dispose(): void;
}


/** One animation on the plot: what, from which side, how long, and when it began. */
interface Fx { kind: NonNullable<LogLine["fx"]>; side: Side | "both"; ms: number; start: number; foe?: string; ward?: true }

/** The step on each log line, short: Attack and Actions both start with A. */
const STEP_TAG: Readonly<Record<keyof typeof STEP_NAME, string>> = { hail: "Hail", manoeuvre: "Man", dogfight: "Dog", attack: "Att", actions: "Act", over: "End" };
/** The fight's time so far: minutes, with seconds once a dogfight has run. */
const clock = (minutes: number) => { const s = Math.round(minutes * 60); return s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s / 60} minutes`; };

/** A roll on a log line: who, for what, and the dice and DMs, opened on a click. */
export const rollText = (l: Pick<LogLine, "roll">): string => {
  const r = l.roll;
  if (!r) return "";
  const dms = r.dms.map((d) => `${signed(d.dm)} ${esc(d.label)}`).join(" ");
  return `<details><summary>${esc(r.who)}: ${esc(r.what)}${r.target ? ` · ${r.total} against ${r.target}, Effect ${signed(r.effect!)}` : ` · ${r.total}`}</summary>
    <div class="m">2D [${r.dice.join(", ")}]${dms ? ` ${dms}` : ""} = ${r.total}${r.target ? ` · needs ${r.target}+` : ""}</div></details>`;
};

/** One line of a fight's log; `names` (their ships by key) tags a line with which of theirs it is about, in a group. */
export function fightLine(l: LogLine, names: ReadonlyMap<string, string>): string {
  const tag = names.size > 1 && l.foe && (l.side !== "both" || l.fx === "move") ? `<span class="m">${esc(names.get(l.foe) ?? "")} ·</span> ` : "";
  return `<div class="cl ${l.side}${l.fx === "crit" ? " crit" : ""}${l.fx === "end" ? " end" : ""}"><span class="t">${l.round ? `R${l.round} ${STEP_TAG[l.step]}` : ""}</span><span class="x">${tag}${esc(l.text)}${rollText(l)}</span></div>`;
}

/**
 * The fight aboard as a strip of her compartments (or ours), from the way in to the bridge: those taken lit, the
 * one being fought over marked (the user's, 8 December 2026).
 */
function boardStrip(s: CombatState): string {
  const v = boardingView(s);
  if (!v) return "";
  const cells = v.places.map((p, i) => `<li class="${i < v.at ? "taken" : i === v.at ? "front" : ""}" title="${esc(p)}">${esc(p.replace(/^the /, ""))}</li>`).join("");
  return `<div class="board-strip ${v.ours ? "ours" : "theirs"}"><p class="m">${v.ours ? `Our boarders aboard the ${esc(s.ships.pirate.name)}` : "Boarders aboard us"}: ${plural(v.rounds, "round")} to go</p><ol>${cells}</ol></div>`;
}

/** A boarding just begun: it can be fought out on foot (boardview.ts), or left to the table, as it is by going on. */
function footHtml(s: CombatState): string {
  const b = boardingBegun(s);
  return b ? `<p>${b.ours ? `Our boarders are aboard the ${esc(b.ship.name)}` : "They have boarded us"}. Fight it out on foot, or go on and the quick rule settles it.</p><p><button type="button" class="act" data-act="foot">Fight it out on foot</button></p>` : "";
}

export function mountCombat(onAct: (id: string) => void, onClose: () => void, traffic: () => Bystander[] = () => [], credits: () => number = () => 0,
  hushers: () => { pay: string; threat: string } = () => ({ pay: "", threat: "" }), wantedDead: () => { by: string; /** Whether a prize crew aboard her does as well (a pirate). */ prize: boolean; /** The job is to kill somebody aboard her. */ but: boolean } | null = () => null,
  nobodyThere: () => string | null = () => null): CombatView {
  const view = document.createElement("section");
  view.className = "view combat-view";
  const canvas = document.createElement("canvas");
  const log = document.createElement("div");
  log.className = "combat-log";
  view.append(canvas, log);
  // Where the log is read from. The terminal takes the view out and puts it back on each redraw, which sends a
  // scrolled box back to the top: it goes back to the newest line (where it stays unless scrolled up), or where it was.
  let follow = true, top = 0;
  log.addEventListener("scroll", () => {
    if (!log.isConnected) return;
    top = log.scrollTop;
    follow = log.scrollTop + log.clientHeight >= log.scrollHeight - 24;
  });
  const side = document.createElement("aside");
  side.className = "side combat-side";

  let state: CombatState | null = null;
  let shown = 0;
  const queue: Fx[] = [];
  let playing: Fx | null = null;
  /** How far off each of theirs is drawn (log km), eased towards where her range puts her; and where each was last drawn. */
  const themLog = new Map<string, number>();
  const lastAt = new Map<string, { x: number; y: number; b: number }>();
  let raf = 0;

  /** The ships whose weapons list is opened (shipPanel): kept as the panel is redrawn. */
  const openWeapons = new Set<string>();
  side.addEventListener("toggle", (e) => {
    const d = e.target as HTMLDetailsElement, who = d.dataset?.weapons;
    if (who) { if (d.open) openWeapons.add(who); else openWeapons.delete(who); }
  }, true);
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
    if (rMax <= 0) return; // not laid out yet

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
    // Where each of theirs is: on her bearing, in her band, nudged by the Thrust banked towards the next band.
    const us = { x: cx, y: cy };
    // The ship in our charge (escort.ts): close by us, astern, whatever the range she is at with each of them.
    const ward = s.ward && (!s.ward.fate || s.ward.fate === "clear") ? { x: cx - 46, y: cy + 46 } : null;
    const placeOf = (p: Pair) => {
      const i = BANDS.indexOf(p.range), cost = MOVE_COST[p.range];
      const frac = Math.max(-0.45, Math.min(0.45, -p.bank / cost / 2));
      const next = BANDS[Math.max(0, Math.min(BANDS.length - 1, i + Math.sign(frac)))]!;
      const goal = p.docked ? Math.log10(0.15) : Math.log10(BAND_KM[p.range]) + Math.abs(frac) * (Math.log10(BAND_KM[next]) - Math.log10(BAND_KM[p.range]));
      const was = themLog.get(p.key) ?? goal, at = was + (goal - was) * 0.08;
      themLog.set(p.key, at);
      const b = p.bearing ?? s.bearing ?? ((s.seed % 360) * Math.PI) / 180, r = Math.max(18, plotRadius(10 ** at, rMax));
      const pos = { x: cx + Math.cos(b) * r, y: cy - Math.sin(b) * r, b };
      lastAt.set(p.key, pos);
      return pos;
    };
    const foes = enemiesOf(s), focus = s.focus ?? "e0", group = foes.length > 1 || !!s.fallen?.length;
    const places = new Map(foes.map((p) => [p.key, placeOf(p)] as const));
    const them = places.get(focus) ?? lastAt.get(focus) ?? { x: cx + rMax / 2, y: cy, b: 0 };
    const posOf = (key?: string) => places.get(key ?? focus) ?? lastAt.get(key ?? focus) ?? them;
    const bearing = them.b ?? 0;
    const ship = (p: { x: number; y: number; b?: number }, colour: string, facing: 1 | -1, name: string, hull: number, max: number) => {
      const bearing = p.b ?? (them.b ?? 0);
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
    ship({ ...us, b: bearing }, "#5fd4ff", 1, s.ships.player.name, s.ships.player.hull, s.ships.player.hullMax);
    if (ward) ship({ ...ward, b: bearing }, "#8fe0c0", 1, s.ward!.ship.name, s.ward!.ship.hull, s.ward!.ship.hullMax);
    for (const p of foes) {
      if (p.key === focus && s.outcome === "pirates destroyed") continue;
      const at = places.get(p.key)!;
      ship(at, p.fleeing ? "#ffb070" : "#ff6b6b", -1, p.ship.name, p.ship.hull, p.ship.hullMax);
      // The one in focus (our target, or the one acting) ringed, when there are several.
      if (group && p.key === focus) { c.strokeStyle = "rgba(125,255,176,0.8)"; c.lineWidth = 1.5; c.beginPath(); c.arc(at.x, at.y, 16, 0, Math.PI * 2); c.stroke(); c.lineWidth = 1; }
    }
    // Missiles in flight: dots along the way, by the rounds still to go.
    for (const v of s.salvos) {
      const at = posOf(v.foe), from = v.from === "player" ? us : at, to = v.from === "player" ? at : us;
      const total = Math.max(1, v.roundsLeft + 1), t = 1 - v.roundsLeft / total;
      for (let k = 0; k < Math.min(6, v.missiles); k++) {
        c.fillStyle = v.from === "player" ? "#7dffb0" : "#ffb070";
        c.beginPath(); c.arc(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t + (k - 2.5) * 4, 2, 0, Math.PI * 2); c.fill();
      }
    }
    // The animation playing now, one after another from the log.
    if (!playing && queue.length) { playing = queue.shift()!; playing.start = now; }
    if (playing) {
      const f = playing, t = Math.min(1, (now - f.start) / f.ms), other = posOf(f.foe);
      const ours = (f.ward && ward) || us, shooter = f.side === "player" ? ours : other, victim = f.side === "player" ? other : ours;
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
        const at = f.side === "player" ? ours : other;
        c.strokeStyle = `rgba(255,160,60,${1 - t})`;
        c.lineWidth = 3;
        c.beginPath(); c.arc(at.x, at.y, 10 + t * 30, 0, Math.PI * 2); c.stroke();
      } else if (f.kind === "sand" || f.kind === "pd") {
        const at = f.side === "player" ? ours : other;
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
  // In a group, which of theirs a line is about.
  const names = new Map<string, string>();
  const logLine = (l: LogLine) => fightLine(l, names);

  // ---- The side panel: where things stand, and what can be done ------------------
  const shipPanel = (s: CombatState, who: Side) => {
    const sh = s.ships[who], ours = who === "player";
    const crits = (Object.entries(sh.crits) as [Location, number][]).filter(([, v]) => v > 0);
    const list = sh.mounts.map((m) => `${esc(mountText(m))}${m.state !== "ok" ? ` <span class="loss">${m.state}</span>` : ""}${ammoText(m) ? ` <span class="m">${esc(ammoText(m))}</span>` : ""}`).join("<br>");
    // More than one mount: folded to a count, opened with a click (and kept open or shut as the panel is redrawn).
    // A damaged mount still fires (at DM-1): only disabled and destroyed ones are out of action.
    const out = sh.mounts.filter((m) => m.state === "disabled" || m.state === "destroyed").length;
    const damaged = sh.mounts.filter((m) => m.state === "damaged").length;
    const mounts = sh.mounts.length > 1
      ? `<details data-weapons="${who}"${openWeapons.has(who) ? " open" : ""}><summary>${sh.mounts.length} mounts${out ? `, <span class="loss">${out} out of action</span>` : ""}${damaged ? `, <span class="loss">${damaged} damaged</span>` : ""}</summary>${list}</details>`
      : list;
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
  // A mission's target that struck or lies crippled, wanted destroyed (missionplay.ts scuttleHer): she can be finished where she lies.
  const scuttleHtml = (s: CombatState) => {
    const who = s.outcome ? wantedDead() : null;
    return who ? `<p>${esc(who.by)} wants her destroyed.${who.prize ? " Taken as a prize once we stand down, she counts as well." : " Taking her as a prize doesn't count. Stand down, and she can still be destroyed at Sensors while we stay by her."}</p>
      <p><button type="button" class="small danger" data-act="scuttle">Destroy her</button>
        <span class="m">For the law it is as if she was destroyed in the fight; she can no longer report it, though a distress call may have got out.</span></p>
      <p><button type="button" class="small" data-act="scuttle:off">Let her crew off, then destroy her</button>
        <span class="m">${who.but ? "All but the one we came for go" : "They go"} in her boats. For the law it is as if we had taken her, not killed them, but they will tell of it.${who.prize ? " There is no bounty on them." : ""}</span></p>` : "";
  };
  // A lawful ship that yielded to us: her crew can be paid off or threatened so she doesn't report it (combat/game.ts hushCrew).
  const hushHtml = (s: CombatState) => {
    if (!canHush(s) || s.scuttled) return "";
    const nobody = nobodyThere();
    if (nobody) return `<p class="m">Nobody aboard her to report it: ${esc(nobody)}.</p>`;
    if (s.hush) return `<p class="m">${s.hush.ok ? "She won't report the attack, though any distress call that got out and any ship that saw still count." : "Her crew will talk."}</p>`;
    const cost = hushCost(s), poor = cost > credits(), who = hushers();
    return `<p>So she doesn't report it, one try, against her captain's 2D+1:</p>
      <p><button type="button" class="small" data-act="hush:pay" ${poor ? `disabled title="The account has ${cr(credits())}"` : ""}>Pay her crew off · ${cr(cost)}</button>
        <span class="m">${esc(who.pay)}, +2 for paying</span></p>
      <p><button type="button" class="small" data-act="hush:threat">Threaten them</button>
        <span class="m">${esc(who.threat)}</span></p>
      <p class="m">Her call for help, if it got out, and other ships that saw still count.</p>`;
  };
  // A mission's ship that struck to us: loot her, or take only what the job wants (combat/game.ts spareHer; the user's, 18 December 2026).
  const spareHtml = (s: CombatState) => {
    if (!canSpare(s)) return "";
    const pick = (id: string, label: string, on: boolean) => `<button type="button" class="small" data-act="spare:${id}" ${on ? `disabled title="Chosen"` : ""}>${label}</button>`;
    return `<p>Boarding her as we stand down, ${s.spare ? "we take only what the job wants, and leave her cargo and safe" : "we take her cargo and safe, as much as our hold will carry, with what the job wants"}:</p>
      <p>${pick("loot", "Loot her", !s.spare)} ${pick("job", "Take only what the job wants", !!s.spare)}</p>
      <p class="m">Her goods would be stolen goods aboard.${s.hijack ? ` Cargo left aboard her goes with her, and ${HIJACK_CARGO_PAID} of its worth is paid when she's handed in.` : ""}</p>`;
  };
  const button = (a: Action) => `<button type="button" class="${a.id === "done" ? "act" : a.id === "surrender" ? "small danger" : a.group === "react" ? "act react" : "small"}" data-act="${esc(a.id)}" ${a.disabled ? `disabled title="${esc(a.disabled)}"` : ""}>${esc(a.label)}${a.detail ? `<span class="m">${esc(a.detail)}</span>` : ""}</button>`;

  /** Their ships, in a group: each with her range and state, the one targeted marked; and those out of it. */
  const fleetPanel = (s: CombatState) => {
    const foes = enemiesOf(s), gone = s.fallen ?? [];
    if (foes.length + gone.length < 2) return "";
    const focus = s.focus ?? "e0";
    const how: Record<string, string> = { "pirates destroyed": "destroyed", "pirates disabled": "disabled", "pirates fled": "fled", yielded: "struck", escaped: "lost", taken: "taken" };
    return `<div class="cship pirate"><p class="world"><b>Their ships</b> <span class="m">${foes.length} in the fight</span></p><dl>
      ${foes.map((p) => `<dt>${p.key === focus ? "▶ " : ""}${esc(p.ship.name)}</dt><dd>${esc(p.ship.type)} · ${esc(BAND_NAME[p.range])}${p.docked ? ", docked" : ""} · hull ${p.ship.hull} of ${p.ship.hullMax}${p.fleeing ? ` · <span class="loss">running</span>` : ""}${p.locks.player ? " · locked on" : ""}${p.locks.pirate ? ` · <span class="loss">has a lock on us</span>` : ""}</dd>`).join("")}
      ${gone.map((f) => `<dt><s>${esc(f.ship.name)}</s></dt><dd><span class="m">${esc(f.ship.type)} · ${how[f.outcome] ?? f.outcome}</span></dd>`).join("")}</dl></div>`;
  };

  /** The ship in our charge (escort.ts), or a Navy ship fighting beside us (Ward.ally): how she does, and who is after her. */
  const wardPanel = (s: CombatState) => {
    const w = s.ward;
    if (!w) return "";
    const foes = enemiesOf(s), focus = s.focus ?? "e0", crits = (Object.entries(w.ship.crits) as [Location, number][]).filter(([, v]) => v > 0);
    const after = foes.filter((p) => p.quarry === "ward").map((p) => `${esc(p.ship.name)}, ${esc(BAND_NAME[w.meets[p.key]?.range ?? p.range])}${w.meets[p.key]?.docked ? `, <span class="loss">docked with her</span>` : ""}`);
    const fate = { destroyed: "Destroyed", taken: "Taken by them", clear: "Clear of them all", left: "Left behind with them" };
    return `<div class="cship ward"><p class="world"><b>${esc(w.ship.name)}</b> <span class="m">${w.ally ? "on our side" : "in our charge"} · ${esc(w.ship.type)}, ${w.ship.tons} t</span></p><dl>
      ${w.fate ? `<dt>Now</dt><dd class="${w.fate === "clear" ? "gain" : "loss"}">${fate[w.fate]}</dd>` : `<dt>Hull</dt><dd>${w.ship.hull} of ${w.ship.hullMax}</dd><dt>Thrust</dt><dd>${wardThrust(s)}</dd>
        <dt>Range</dt><dd>${esc(BAND_NAME[w.meets[focus]?.range ?? s.range])}</dd>
        <dt>After her</dt><dd>${after.length ? after.join("<br>") : "nobody"}</dd>
        ${crits.length ? `<dt>Damage</dt><dd>${crits.map(([k, v]) => `<span class="loss">${LOCATION_NAME[k]} ${v}</span>`).join(", ")}</dd>` : ""}`}</dl></div>`;
  };

  const update = (s: CombatState, acts: Action[]) => {
    state = s;
    for (const p of enemiesOf(s)) names.set(p.key, p.ship.name);
    for (const f of s.fallen ?? []) names.set(f.key, f.ship.name);
    // New log lines: shown, and their animations queued.
    if (s.log.length < shown) { shown = 0; log.innerHTML = ""; }
    const fresh = s.log.slice(shown);
    shown = s.log.length;
    if (fresh.length) {
      log.insertAdjacentHTML("beforeend", fresh.map(logLine).join(""));
      follow = true;
      for (const l of fresh) if (l.fx && l.fx !== "move") queue.push({ kind: l.fx, side: l.side, ms: l.fx === "end" ? 900 : l.fx === "crit" ? 700 : 450, start: 0, ...(l.foe ? { foe: l.foe } : {}), ...(l.ward ? { ward: true as const } : {}) });
    }
    log.scrollTop = follow ? log.scrollHeight : top;
    const incoming = s.pending?.salvo
      ? `${s.salvos.find((v) => v.id === s.pending!.salvo)?.missiles ?? ""} missiles closing on us`
      : s.pending ? `Their ${s.ships.pirate.mounts.find((m) => m.id === s.pending!.mount)?.groups[s.pending.group ?? 0]?.label.toLowerCase() ?? "guns"} fires${s.pending.called ? `, aimed at our ${LOCATION_NAME[s.pending.called].toLowerCase()}` : ""}` : "";
    const who = s.pending ? `${incoming}: react?` : s.outcome ? "" : s.step === "hail" ? "They hail us" : s.order[s.acting] === "player" ? `${STEP_NAME[s.step]} step: our move` : `${STEP_NAME[s.step]} step: their move`;
    // Done first (the user's, 4 December 2026), then the reactions and the step's actions.
    const groups = { react: acts.filter((a) => a.group === "react"), step: acts.filter((a) => a.group === "step"), always: acts.filter((a) => a.group === "always"), target: acts.filter((a) => a.group === "target") };
    const several = enemiesOf(s).length > 1;
    side.innerHTML = `<h2>Sensors <span class="red-alert">${s.training ? "Combat training" : "Red alert"}</span></h2>
      <p class="combat-range">${several ? `${esc(s.pending ? "Firing on us" : "Target")}: ${esc(s.ships.pirate.name)} · ` : ""}${esc(BAND_NAME[s.range])} range${s.docked ? ", docked" : ""}${s.dogfight?.on ? ` · dogfight: ${s.dogfight.winner === "player" ? `we have the edge (+2${s.dogfight.margin ? `, +${s.dogfight.margin} next round` : ""})` : s.dogfight.winner === "pirate" ? "they have the edge (−2 to us)" : "even"}` : ""}${s.salvos.length ? ` · ${s.salvos.map((v) => `${plural(v.missiles, "missile")} ${v.from === "player" ? "outbound" : "inbound"}${v.roundsLeft > 0 ? ` (${v.roundsLeft})` : ""}`).join(", ")}` : ""}</p>
      ${boardStrip(s)}${footHtml(s)}
      ${s.outcome ? `<div class="event${weGaveIn(s.outcome) || s.outcome === "destroyed" ? " court" : ""}"><p class="world"><b>${esc(outcomeText(s))}</b></p>${scuttleHtml(s)}${spareHtml(s)}${hushHtml(s)}<p><button type="button" class="act" data-act="close">Stand down</button></p></div>` : ""}
      ${who ? `<h3>${esc(who)}</h3>` : ""}
      <div class="combat-actions">
        ${acts.filter((a) => a.id === "done").map(button).join("")}
        ${groups.react.map(button).join("")}
        ${groups.step.filter((a) => a.id !== "done").map(button).join("")}
        ${groups.target.length ? `<div class="always">${groups.target.map(button).join("")}</div>` : ""}
        ${groups.always.length ? `<div class="always">${groups.always.map(button).join("")}</div>` : ""}
      </div>
      ${shipPanel(s, "player")}${wardPanel(s)}${fleetPanel(s)}${shipPanel(s, "pirate")}`;
  };

  return {
    view, side, update,
    dispose() { cancelAnimationFrame(raf); },
  };
}
