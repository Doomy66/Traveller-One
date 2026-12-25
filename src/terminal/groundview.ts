/**
 * A fight on foot (shared/ground/) on the screen: the deck from above, as far as our side knows it, whose turn it is and
 * what they can do, and the log. Practice (groundsetup.ts), of which nothing is kept in the game, or a boarding fought out
 * (boardview.ts), which is `real`.
 *
 * Click a square to go there, an enemy to pick them as the target, one of ours to pick whom to help. The enemy's turns,
 * and ours if they are left to it, play themselves, slowly enough to follow where our side can see them.
 */
import { chance, totalDM } from "../shared/skills";
import { esc, plural, signed } from "../shared/text";
import { setPaused } from "../shared/gameclock";
import { writeGame } from "../shared/store";
import { above, inAir, under, WALL, type Field, type Thing } from "../shared/ground/field";
import { able, act, barred, blowDMs, blowWith, fighter, giveUp, hasActed, inHand, initiative, lockedWith, look, overOrUnder, physNow, roundsFor, shotDMs, turnOrder, type Fighter, type Ground, type Hold, type Mode, type Nerve, type Order } from "../shared/ground/fight";
import { ORDERS, playOut, think, toward } from "../shared/ground/brain";
import { alarm, creep, stealthDMs } from "../shared/ground/quiet";
import { doneBy, drawFx, edgesOn, lifted, staged, type Mark, type Shown } from "./groundfx";
import { ground3d, ground3dMade, type Ground3d } from "./ground3d";
import { GROUND_VIEW_KEY } from "../shared/keys";
import { armourOf, diceText, weaponOf } from "../shared/ground/kit";
import { beside, coverAt, line, metres, seenFrom, waysFrom } from "../shared/ground/sight";
import { mixedUnit } from "../shared/seeded";
import { S } from "./session";
import { rollText } from "./combatview";
import { actButton, onButton, writeLive } from "./html";

interface View {
  g: Ground; title: string; aim: string;
  /** Who is picked: an enemy to attack, or one of ours to help. */
  pick: string | null;
  /** Throwing one of these: the next square clicked is where. */
  throwing: string | null;
  /** Before anybody has noticed us: who goes where the next click says (all of them if nobody is named), and where they are going. */
  who: string | null; heading: number | null;
  /** Ours left to fight for themselves. */
  auto: boolean;
  /** Whom the 3D view follows. */
  eye: string | null;
  level: number; zoom: number; dx: number; dy: number;
  /** The game's clock stopped for it, to start again after. */
  held: boolean;
  note: string;
  timer: number; turn: string; orders: number;
  /** The shots and blasts being drawn. */
  fx: Shown[];
  /** The rooms our side knows for what they are: seen into, or the ship is ours. */
  rooms: Set<number>;
  again: () => void;
  real: Real | null;
}
/** A fight that counts: `off`, the way out of it, as a button, what it asks first, and what it does; how it is kept as it goes on; and what comes after it. */
export interface Real { /** The button that leaves it, over. */ home: string; off: { label: string; ask: string; back: boolean }; keep: () => void; done: () => void; after: (won: boolean) => string }
let V: View | null = null, side: HTMLElement | null = null, status: HTMLElement | null = null, leave: () => void = () => {};
const root = document.createElement("div");
root.className = "ground";
root.innerHTML = `<div class="ground-bar"></div><canvas></canvas><canvas class="ground-fx"></canvas><ul class="ground-key"></ul><p class="ground-over"></p>`;
/** Whether the key is showing. */
let keyOpen = true;
const bar = root.querySelector<HTMLElement>(".ground-bar")!, canvas = root.querySelector("canvas")!, over = root.querySelector<HTMLCanvasElement>(".ground-fx")!, over2d = over.getContext("2d")!, key = root.querySelector<HTMLElement>(".ground-key")!, overText = root.querySelector<HTMLElement>(".ground-over")!, ctx = canvas.getContext("2d")!;

/** Whether a fight on foot is on the screen. */
export const groundOn = (): boolean => V !== null && !V.real;
/** The fight on the screen, practice or not. */
export const groundShown = (): Ground["s"] | null => V?.g.s ?? null;
/** A fight that counts, off the screen: over, or its game gone. */
export function dropGround(): void { if (V?.real) { clearTimeout(V.timer); V = null; root.remove(); ground3dMade()?.empty(); } }

export function beginGround(g: Ground, title: string, aim: string, home: boolean, again: () => void, real: Real | null = null): void {
  const held = V?.held ?? false;
  if (V) clearTimeout(V.timer);
  V = { g, title, aim, pick: null, throwing: null, who: null, heading: null, auto: false, eye: null, level: 0, zoom: 1, dx: 0, dy: 0, held, note: "", timer: 0, turn: "", orders: 0, fx: [], rooms: new Set(home ? g.field.rooms.map((r) => r.id) : g.s.goal ? [g.s.goal.room] : []), again, real };
  // A fight between ships holds the clock already, and so does a raid.
  if (!real && S.game && S.game.ship.pausedAt === undefined) { V.held = true; writeGame(setPaused(S.game, true)); }
}
function endGround(): void {
  if (!V) return;
  clearTimeout(V.timer);
  const held = V.held;
  V = null;
  ground3dMade()?.empty();
  if (held && S.game) writeGame(setPaused(S.game, false));
  leave();
}

// ---- In three dimensions ----

/** Whether the 3D view is chosen; and that view, while it is. */
let deep = ((): boolean => { try { return localStorage.getItem(GROUND_VIEW_KEY) === "3d"; } catch { return false; } })();
const three = (): Ground3d | null => (deep ? ground3d(over, { click: clicked, tip }) : null);
/** The canvas of the view chosen put in the page, and the other taken out of it. */
function choose(): void {
  const t = three();
  if (deep && !t) { deep = false; if (V) V.note = "This computer can't show it in 3D."; }
  root.classList.toggle("deep", deep);
  if (t && !t.canvas.isConnected) { canvas.after(t.canvas); requestAnimationFrame(() => t.resize()); } else if (!t) ground3dMade()?.canvas.remove();
  over2d.setTransform(1, 0, 0, 1, 0, 0); over2d.clearRect(0, 0, over.width, over.height);
}

/** Put the fight on the page: the deck in the main view. */
export function mountGround(sheet: HTMLElement): void {
  if (root.parentElement !== sheet) sheet.replaceChildren(root);
  choose();
  requestAnimationFrame(() => { follow(); draw(); step(); });
}
/** The panel beside it and the strip under it. */
export function groundSide(to: HTMLElement, strip: HTMLElement, left: () => void): void {
  if (side !== to) {
    side = to;
    onButton(to, (_, d) => { if (d.gr) button(d.gr); });
    to.addEventListener("change", (e) => { const el = e.target as HTMLSelectElement; if (el.dataset.grPick) picked(el.dataset.grPick, el.value); });
  }
  status = strip; leave = left;
  panels();
}

/** The level somebody at a square is drawn on: those in the air over the ground beneath them. */
const levelAt = (i: number): number => { const f = V!.g.field; return inAir(f, i) ? f.sky!.over : f.squares[i]!.level; };
const mine = (): Fighter | undefined => { const f = V && fighter(V.g, V.g.s.now); return f && f.team === 0 ? f : undefined; };
/** One of ours whose orders are awaited. */
const ordered = (): Fighter | undefined => (V && !V.auto && V.g.s.over === undefined ? mine() : undefined);

// ---- Playing on ----

/** Play whoever isn't waiting for orders: at once where we see nothing of it, else at a pace to follow. */
function step(): void {
  if (!V || !root.isConnected) return;
  clearTimeout(V.timer);
  const { g } = V, s = g.s;
  for (let n = 0; n < 400 && s.over === undefined; n++) {
    const f = fighter(g, s.now);
    if (!f || (f.team === 0 && !V.auto)) break;
    const key = `${s.round}|${f.id}`, lines = s.log.length, at = f.at;
    V.orders = key === V.turn ? V.orders + 1 : 0; V.turn = key;
    const o = able(f) && V.orders < ORDERS ? think(g) : ({ do: "done" } as const);
    if (act(g, o)) act(g, { do: "done" });
    const news = s.log.slice(lines).filter((l) => l.known[0]);
    seen(news);
    if (news.length || (f.at !== at && (f.team === 0 || s.known[0][f.id]?.now))) {
      V.level = levelAt(f.at); V.eye = f.id;
      panels(); draw();
      V.timer = window.setTimeout(step, Math.max(news.length ? Math.max(650, Math.min(1400, doneBy(V.fx) - performance.now())) : 260, three()?.busy() ?? 0));
      return;
    }
  }
  if (s.over !== undefined) V.real?.keep();
  follow(); panels(); draw();
}
/** The shots in some lines of the log, to draw. */
function seen(news: readonly Ground["s"]["log"][number][]): void {
  const { g, fx } = V!, all = news.flatMap((l) => (l.fx ? [l.fx] : []));
  if (!all.length) return;
  const idle = !fx.length, side = (id: string) => fighter(g, id)?.team === 0, list = staged(g.field, g.s, all, performance.now(), side, (id) => !!g.s.known[0][id]?.now), t = three();
  if (t) { V!.fx = list; t.fire(list); return; }
  fx.push(...list);
  if (idle) requestAnimationFrame(effects);
}
/** The shots and blasts, over the deck, until the last is done. */
function effects(now: number): void {
  if (deep) return;
  const w = canvas.width, h = canvas.height, dpr = devicePixelRatio;
  if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
  over2d.setTransform(dpr, 0, 0, dpr, 0, 0); over2d.clearRect(0, 0, over.clientWidth, over.clientHeight);
  if (!V) return;
  V.fx = root.isConnected ? V.fx.filter((x) => x.start + x.lasts > now) : [];
  if (!V.fx.length) return;
  const f = V.g.field, q = shape(f, V.level);
  drawFx(over2d, V.fx, now, q.k, (i) => { const c = f.squares[i]!; return levelAt(i) === V!.level ? [q.x + (c.x + 0.5) * q.k, q.y + (c.y + 0.5 - lifted(f, i)) * q.k] : null; });
  requestAnimationFrame(effects);
}
/** Whose turn it is brought into view, on their level. */
function follow(): void {
  const f = ordered();
  if (V && f && V.turn !== `${V.g.s.round}|${f.id}|ours`) {
    V.real?.keep();
    V.turn = `${V.g.s.round}|${f.id}|ours`; V.level = levelAt(f.at); V.eye = f.id; V.throwing = null;
    // The target kept if they can still be got at, else the easiest shot in sight.
    const foes = V.g.s.fighters.filter((t) => t.team === 1 && !t.down && V!.g.s.known[0][t.id]?.now), w = inHand(f), odds = (t: Fighter) => { const d = w.range ? shotDMs(V!.g, f, t, w) : "blade"; return typeof d === "string" ? -99 - metres(V!.g.field, f.at, t.at) : totalDM(d.dms); };
    if (!foes.some((t) => t.id === V!.pick)) V.pick = foes.sort((a, b) => odds(b) - odds(a))[0]?.id ?? null;
  }
}
/** One order from the player for whose turn it is. */
function order(o: Order): boolean {
  const f = ordered();
  if (!V || !f) return false;
  const lines = V.g.s.log.length, no = act(V.g, o);
  V.note = no ?? "";
  seen(V.g.s.log.slice(lines).filter((l) => l.known[0]));
  return !no;
}
const after = (): void => { panels(); draw(); if (V && !ordered()) V.timer = window.setTimeout(step, 350); else step(); };

/** Nobody has seen us: those picked go on toward a square, six seconds at a time, until they are there or something happens. */
function sneak(to: number): void {
  if (!V) return;
  const was = V.heading;
  V.heading = to; V.note = "";
  if (was === null) onward();
}
function onward(): void {
  if (!V || V.heading === null || !root.isConnected) return;
  const s = V.g.s, us = s.fighters.filter((f) => f.team === 0 && !f.down), who = V.who ? us.filter((f) => f.id === V!.who) : us, lines = s.log.length;
  const now = creep(V.g, V.heading, who.map((f) => f.id));
  seen(s.log.slice(lines).filter((l) => l.known[0]));
  if (who[0]) { V.level = levelAt(who[0].at); V.eye = who[0].id; }
  if (now === null) { panels(); draw(); V.timer = window.setTimeout(onward, Math.max(280, three()?.busy() ?? 0)); return; }
  V.heading = null;
  V.note = now === "seen" ? "They have seen us." : now === "sighted" ? "Somebody comes into sight. They haven't seen us." : now === "won" ? "Nobody is there to stop us." : "";
  if (now === "seen" || now === "won") { after(); return; }
  V.real?.keep(); panels(); draw();
}

/** Walk to a square, opening doors on the way, until there, out of actions, or an enemy comes into sight. */
function goTo(to: number): void {
  const f = ordered();
  if (!V || !f) return;
  if (inAir(V.g.field, f.at)) to = above(V.g.field, to);
  const { g } = V, inSight = () => Object.entries(g.s.known[0]).filter(([, c]) => c.now).map(([id]) => id), before = new Set(inSight());
  for (let i = 0; i < 12 && f.at !== to && ordered() === f; i++) {
    const o = toward(g, f, to);
    if (!o) { if (!i) V.note = f.small || f.big ? "No way there." : "No actions left to walk with."; break; }
    if (!order(o)) break;
    if (inSight().some((id) => !before.has(id))) { V.note = "An enemy comes into sight."; break; }
  }
  after();
}

function button(what: string): void {
  if (!V) return;
  const [verb, arg] = what.split("|") as [string, string | undefined], t = V.pick ?? "";
  if (verb === "leave") { if (V.real) V.real.done(); else endGround(); return; }
  if (verb === "off") { getOff(); return; }
  if (V.g.s.quiet) {
    const s = V.g.s;
    if (verb === "who") V.who = arg || null;
    else if (verb === "strike") { clearTimeout(V.timer); V.heading = null; alarm(V.g, true); after(); return; }
    else if (verb === "back") { clearTimeout(V.timer); V.real?.done(); return; }
    else if (verb === "stop") { clearTimeout(V.timer); V.heading = null; }
    else if (verb === "belts") { for (const f of s.fighters) if (f.team === 0 && f.kit.belt && (!V.who || f.id === V.who)) { const to = overOrUnder(V.g, f, arg === "up"); if (typeof to === "number") f.at = to; else V.note = `${f.name}: ${to}`; } look(V.g, [0]); }
    if (["who", "stop", "belts"].includes(verb)) { panels(); draw(); return; }
  }
  if (verb === "skip") { clearTimeout(V.timer); playOut(V.g, SKIP); after(); return; }
  if (verb === "again") { const f = V.again; endGround(); f(); return; }
  if (verb === "auto") { V.auto = !V.auto; V.turn = ""; if (!V.auto) clearTimeout(V.timer); after(); return; }
  if (verb === "key") { keyOpen = !keyOpen; panels(); draw(); return; }
  if (verb === "view") { deep = !deep; try { localStorage.setItem(GROUND_VIEW_KEY, deep ? "3d" : "above"); } catch { /* no storage */ } V.fx = []; choose(); draw(); return; }
  if (verb === "level") { V.level = Number(arg); draw(); return; }
  if (verb === "throw") { V.throwing = V.throwing === arg ? null : arg!; V.note = V.throwing ? "Click where to throw it." : ""; panels(); draw(); return; }
  const o: Order | null = verb === "shoot" ? { do: "shoot", at: t, mode: arg as Mode, ...(arg === "auto" ? { also: V.g.s.fighters.filter((x) => x.team === 1 && x.id !== t && !x.down).map((x) => x.id) } : {}) }
    : verb === "aim" ? { do: "aim", at: t } : verb === "strike" ? { do: "strike", at: t } : verb === "grapple" ? { do: "grapple", at: t, then: arg as Hold }
    : verb === "door" ? { do: "door", door: Number(arg) } : verb === "stance" ? { do: "stance", stance: arg as Fighter["stance"] } : verb === "aid" ? { do: "aid", who: arg! } : verb === "bind" ? { do: "bind", who: arg! }
    : verb === "away" ? { do: "leave" } : verb === "wait" ? { do: "wait", watch: arg === "watch" } : ["rise", "set", "reload", "hide", "spot", "steady", "lead", "drug", "done"].includes(verb) ? ({ do: verb } as Order) : null;
  if (o) { order(o); after(); }
}
/** Ours called back to the way they came in, or, on our own ship, giving her up. */
function getOff(): void {
  const off = V?.real?.off;
  if (!V || !off || V.g.s.over !== undefined || !confirm(off.ask)) return;
  if (off.back) {
    for (const f of V.g.s.fighters) if (f.team === 0) V.g.s.aims[f.id] = { kind: "leave" };
    V.auto = true; V.note = "Called back: they make for the way out.";
  } else giveUp(V.g, 0);
  V.turn = "";
  after();
}
/** The most rounds "Skip to the end" plays; hardly any fight gets near it. */
const SKIP = 300;
function picked(what: string, value: string): void {
  if (what === "nerve") order({ do: "nerve", nerve: value as Nerve }); else if (what === "arm") order({ do: "ready", arm: Number(value) });
  after();
}

// ---- The panels ----

const NERVES: [Nerve, string][] = [["never", "Never dodge"], ["open", "Dodge when in the open"], ["always", "Always dodge"], ["dive", "Dive behind cover"]];
const HOLDS: [Hold, string, string][] = [["hurt", "Hurt them", "2 and the Effect in damage, armour no help"], ["prone", "Put them down", "Prone on the floor"], ["disarm", "Disarm", "Their weapon knocked away, or taken with an Effect of 6"], ["throw", "Throw", "1D damage and it ends the hold"], ["weapon", "Use what's in hand", "A pistol's or blade's damage"], ["escape", "Break free", "It ends the hold"]];
/** The odds of an attack before they do anything about it, and its DMs on hover. */
const odds = (dms: readonly { label: string; dm: number }[]): string => `${Math.round(chance(totalDM(dms), 8) * 100)}%`;
const working = (dms: readonly { label: string; dm: number }[]): string => `8+ on 2D: ${dms.filter((d) => d.dm).map((d) => `${signed(d.dm)} ${d.label}`).join(", ") || "no DMs"}. They may dodge.`;

/** The panel while nobody has noticed us. */
function quietPanel(): void {
  const { g, who, heading } = V!, s = g.s, us = s.fighters.filter((f) => f.team === 0 && !f.down), foes = s.fighters.filter((f) => f.team === 1 && !f.down && s.known[0][f.id]?.now), belts = us.filter((f) => f.kit.belt && (!who || f.id === who)), up = belts.some((f) => inAir(g.field, f.at));
  const dm = (f: Fighter) => signed(Math.max(-9, totalDM(stealthDMs(g, f))));
  writeLive(side!, `<h2>Sensors</h2><h3>${esc(V!.title)}</h3><p class="note">Nobody has noticed us. Click where to go: there are no turns until we are seen, or strike.</p>
    <p class="m">Whoever comes into a guard's sight risks being seen: their Recon against our Stealth, the clumsiest of ours in view rolling for all, and again within ten metres. Keep behind things, and leave the clumsy behind.</p>
    <h3>Who goes</h3><ul class="ground-team"><li class="${who ? "" : "on"}"><button type="button" class="small${who ? "" : " due"}" data-gr="who|">Everyone</button></li>${us.map((f) => `<li class="${who === f.id ? "on" : ""}"><button type="button" class="small${who === f.id ? " due" : ""}" data-gr="who|${f.id}">${badge(f)}</button> ${esc(f.name)} <span class="m">Stealth DM${dm(f)}${inAir(g.field, f.at) ? " · in the air" : ""}</span></li>`).join("")}</ul>
    <div class="act-grid">${actButton({ label: "Strike first", data: `data-gr="strike"`, why: foes.length ? null : "Nobody in sight to strike at", title: "An ambush: DM+6 to our Initiative in the first round and DM-6 to theirs" }, false, true)}
    ${heading !== null ? actButton({ label: "Stop", data: `data-gr="stop"` }, false, true) : ""}
    ${belts.length ? actButton({ label: up ? "Belts: come down" : "Belts: go up", data: `data-gr="belts|${up ? "down" : "up"}"` }, false, true) : ""}
    ${actButton({ label: "Slip back aboard", data: `data-gr="back"`, title: "Call it off: nobody the wiser" }, false, true)}</div>
    ${foes.length ? `<p class="m">In sight: ${foes.map((f) => esc(f.name)).join(", ")}.</p>` : ""}`);
}

function condition(f: Fighter): string {
  return f.down === "dead" ? "Dead" : f.down === "out" ? "Unconscious" : f.down === "gone" ? "Got away" : f.down === "yielded" ? "Taken" : [f.stunned ? `Stunned, ${plural(f.stunned, "round")}` : "", f.stance === "standing" ? "" : f.stance === "prone" ? "Prone" : "Crouched", f.hidden ? "Hidden" : "", f.grip ? "Grappling" : "", f.spinning ? "Spinning" : "", f.fatigued ? "Fatigued" : "", f.shaken === "routed" ? "Panicking" : f.shaken ? "Shaken" : ""].filter(Boolean).join(", ");
}
function panels(): void {
  if (!V || !side || !status) return;
  const { g } = V, s = g.s, f = ordered(), levels = g.field.levels;
  bar.innerHTML = `${levels.length > 1 ? levels.map((l, i) => `<button type="button" class="small${i === V!.level ? " due" : ""}" data-gr="level|${i}">${esc(l)}</button>`).join("") : ""}<button type="button" class="small" data-gr="view" title="${deep ? "The deck from straight above, as a plan" : "The same fight in three dimensions"}">${deep ? "From above" : "3D view"}</button><button type="button" class="small${keyOpen ? " due" : ""}" data-gr="key">Key</button>`;
  key.hidden = !keyOpen;
  if (keyOpen) writeLive(key, keyHtml());
  overText.textContent = V.note || (deep ? "Drag to move, right-drag to turn, the wheel to zoom" : "");
  const lines = s.log.filter((l) => l.known[0]);
  writeLive(status, `<div class="combat-log ground-log">${lines.slice(-120).reverse().map((l) => `<div class="cl ${/is dead|goes down/.test(l.text) ? "crit" : ""}"><span class="t">${l.round ? `R${l.round}` : ""}</span><span class="x">${esc(l.text)}${rollText(l)}</span></div>`).join("")}</div>`);
  const team = (t: 0 | 1) => s.fighters.filter((x) => x.team === t);
  // Everybody we can see, in the order they act (Core p73); once it is over, everybody we ever saw.
  const there = turnOrder(s).filter((x) => x.team === 0 || (s.over !== undefined ? s.known[0][x.id] : s.known[0][x.id]?.now)), ours = `<h3>Turn order</h3><ul class="ground-team">${there.map((x) => {
    const p = physNow(x), c = condition(x), has = x.team === 0 ? `STR ${Math.max(0, p.STR)} DEX ${Math.max(0, p.DEX)} END ${p.END}` : inHand(x).id === "unarmed" ? "Nothing in hand" : esc(inHand(x).name), acted = !x.down && s.over === undefined && hasActed(s, x);
    return `<li class="${x.team ? "them" : ""}${x.down ? " gone" : acted ? " acted" : ""}${x.id === s.now ? " on" : ""}" title="Initiative ${signed(initiative(s, x))}${acted ? ", acted this round" : ""}"><b class="mark">${badge(x)}</b> ${esc(x.name)} <span class="m">${has}${c ? ` · ${c}` : ""}</span></li>`; }).join("")}</ul>`;
  if (s.quiet && s.over === undefined) { quietPanel(); return; }
  const foot = `<div class="ground-foot">${actButton({ label: V.auto ? "Give the orders" : "Leave them to it", data: `data-gr="auto"`, title: V.auto ? "Take the crew's turns yourself again" : "Our side fights for itself until you take over again" }, true)} ${V.auto ? `${actButton({ label: "Skip to the end", data: `data-gr="skip"`, title: "The rest of it worked out at once, both sides fighting for themselves" }, true)} ` : ""}${V.real ? actButton({ label: V.real.off.label, data: `data-gr="off"` }, true) : actButton({ label: "End the practice", data: `data-gr="leave"` }, true)}</div>`;
  const head = `<h2>Sensors</h2><h3>${esc(V.title)}</h3><p class="note">${esc(V.aim)}</p>`;
  if (s.over !== undefined) {
    const fate = (t: 0 | 1) => { const x = team(t), n = (k: string) => x.filter((y) => y.down === k).length; return `${n("dead")} dead, ${n("out")} out of it, ${n("yielded") ? `${n("yielded")} taken, ` : ""}${n("gone") ? `${n("gone")} got away, ` : ""}${x.filter((y) => !y.down).length} on their feet`; };
    writeLive(side, `${head}<p class="world"><b>${s.over === 0 ? "We won." : s.over === 1 ? "They won." : "Nobody is left standing."}</b> ${plural(s.round, "round")}, ${s.round * 6} seconds.</p><dl><dt>Ours</dt><dd>${fate(0)}</dd><dt>Theirs</dt><dd>${fate(1)}</dd></dl>
      ${V.real ? `<p>${esc(V.real.after(s.over === 0))}</p>${actButton({ label: V.real.home, data: `data-gr="leave"` })}` : `${actButton({ label: "Fight it again", data: `data-gr="again"` })}${actButton({ label: "End the practice", data: `data-gr="leave"` })}<p class="note">Nobody was hurt, and nothing was used up.</p>`}${ours}`);
    return;
  }
  if (!f) { const now = fighter(g, s.now); writeLive(side, `${head}<p class="world">Round ${s.round}. ${now && (now.team === 0 || s.known[0][now.id]?.now) ? `${esc(now.name)}'s turn.` : "The turn of an enemy out of our sight."}</p>${ours}${foot}`); return; }

  const p = physNow(f), w = inHand(f), gun = f.kit.arms[f.hand], a = armourOf(f.kit.armour), locked = lockedWith(g, f), t = fighter(g, V.pick), contact = t && t.team === 1 ? s.known[0][t.id] : undefined;
  const doors = g.field.doors.filter((d) => !d.outer && !s.locked[d.id] && d.between.some((x) => x.includes(f.at)));
  const no = f.big ? null : "No Significant Action left", few = f.small || f.big ? null : "No actions left", cond = condition(f);
  const acts: string[] = [], b = (label: string, data: string, why: string | null, title = "") => acts.push(actButton({ label, data: `data-gr="${data}"`, why, ...(title ? { title } : {}) }, false, true));
  let target = "";
  if (f.spinning) b("Steady themselves", "steady", few);
  else if (f.grip) for (const [h, label, tip] of HOLDS) b(label, `grapple|${h}`, no, tip);
  else {
    if (t && t.team === 1 && contact && !t.down) {
      const d = metres(g.field, f.at, contact.at), close = beside(g.field, s, f.at, t.at) && contact.now, view = line(g.field, s, f.at, contact.at), cover = view && contact.now ? coverAt(g.field, s, f.at, t.at) : null;
      target = `<h3>Target: ${esc(t.name)}</h3><p class="m">${contact.now ? `${g.field.squares[f.at]!.level === g.field.squares[t.at]!.level ? `${d.toFixed(0)} m off${view ? "" : ", out of this one's sight"}` : "On another deck"}${cover ? `, behind ${cover.what}` : ""}. ${inHand(t).id === "unarmed" ? "Nothing in hand" : `${esc(inHand(t).name)}`}${t.kit.armour ? `, ${esc(armourOf(t.kit.armour)!.name)}` : ""}${condition(t) ? `. ${condition(t)}` : ""}.` : `Last seen in round ${contact.round}, ${d.toFixed(0)} m off.`}</p>`;
      if (w.range && w.damage) {
        const short = locked.length && !w.oneHanded ? "Too long for close combat" : locked.length && !locked.includes(t) ? "Locked in close combat" : !view ? "No line of sight" : null;
        const lots = ["single", ...(w.traits.auto ? ["burst", "auto"] : [])] as Mode[];
        for (const m of lots) { const r = contact.now ? shotDMs(g, f, t, w, m) : null, empty = w.magazine && gun!.shots < roundsFor(w, m) ? "Not enough rounds" : null, say = m === "single" ? "Shoot" : m === "burst" ? "Burst" : "Full auto";
          b(`${say}${r && typeof r !== "string" && !short ? ` ${odds(r.dms)}` : ""}`, `shoot|${m}`, no ?? short ?? empty ?? (typeof r === "string" ? r : null), r && typeof r !== "string" ? `${working(r.dms)} ${diceText(w.damage)}${m === "burst" ? ` +${w.traits.auto}` : ""} damage and the Effect.` : "Where they were last seen"); }
        if (!short) b(`Aim${f.aim?.at === t.id ? ` (+${f.aim.n})` : ""}`, "aim", few ?? (contact.now ? null : "They can't be seen"), "DM+1 to the next shot at them, up to +6, as long as nothing else is done");
      }
      if (close) { const x = blowWith(f), dm = blowDMs(g, f, x); b(`Strike ${odds(dm)}`, "strike", no, `${x.name}. ${working(dm)}`); b("Grapple", "grapple|hold", no, "Opposed Melee (unarmed): hold them, then choose what to do with it"); }
    }
    if (gun && w.magazine) b(`Reload (${f.kit.spare[w.id] ?? 0} spare)`, "reload", few ?? (gun.shots >= w.magazine ? "It's full" : (f.kit.spare[w.id] ?? 0) ? null : "No more magazines"));
    for (const [id, n] of Object.entries(f.kit.grenades)) if (n) b(`${V.throwing === id ? "Throw it: click where" : weaponOf(id).name} (${n})`, `throw|${id}`, f.big && f.small ? null : "It takes a Significant and a Minor Action", "Everyone within 9 metres in sight of it");
    for (const x of s.fighters) if (x.team === 1 && x.stunned && !x.down && s.known[0][x.id]?.now && beside(g.field, s, f.at, x.at)) b(`Take ${x.name} prisoner`, `bind|${x.id}`, no, "Stunned: disarmed and tied up, out of the fight");
    for (const x of doors) b(s.open[x.id] ? "Shut the door" : "Open the door", `door|${x.id}`, few);
    const aid = f.kit.medikit ? s.fighters.filter((x) => x.team === 0 && x.fresh && !x.aided && x.down !== "dead" && s.round - x.fresh.round <= 10 && (x === f || x.at === f.at || beside(g.field, s, f.at, x.at))) : [];
    for (const x of aid) b(`First aid for ${x === f ? "themselves" : x.name}`, `aid|${x.id}`, no, "Medic with EDU: the Effect in points, within a minute of the wound, once");
    for (const [st, label] of [["standing", "Stand"], ["crouched", "Crouch"], ["prone", "Lie down"]] as const) if (st !== f.stance) b(label, `stance|${st}`, few);
    if (f.kit.drugs) b("Take combat drugs", "drug", few ?? (f.dosed !== undefined ? "They have already" : null), "In three rounds, for ten minutes: DM+4 to Initiative, a Reaction each round for nothing and 2 off all damage. Then they are fatigued");
    b("Hide", "hide", few ?? (f.hidden ? "They are" : null), "Out of sight behind cover, as long as they don't attack or move");
    b("Look for anyone hiding", "spot", few, "Recon against their Stealth");
    b("Give orders", "lead", no, "Leadership: its Effect in DM+1s for the others' attacks, or DM-1s against us if it goes badly");
    const begun = !f.big || f.small < 1 || f.stride > 0 ? "They've begun their turn" : f.waited ? "The round is ending" : null;
    b("Wait", "wait|", begun, "Act later in the round, after everyone else"); b("Cover", "wait|watch", begun ?? (w.range ? null : "No gun in hand"), "Fire at the first enemy to come into sight this round");
  }
  if (s.exits[0] !== null && (f.at === s.exits[0] || beside(g.field, s, f.at, s.exits[0]))) b(g.field.aboard ? "Leave the ship" : "Back aboard our ship", "away", few, "Out by the way we came in, and out of the fight");
    if (f.kit.belt) { const up = !inAir(g.field, f.at), to = overOrUnder(g, f, up); if (g.field.sky) b(up ? "Up on the grav belt" : "Come down", up ? "rise" : "set", few ?? (typeof to === "string" ? to : null), up ? "Fifteen metres up: 55 metres to a Minor Action, over anything; nothing on the ground is cover from there, and there is none there. The faster either flies, the harder both are to hit" : "Down on the ground under them"); }
  b("End turn", "done", null);
  writeLive(side, `${head}<p class="world"><b>${badge(f)} ${esc(f.name)}</b> <span class="m">Round ${s.round}</span></p>
    <p class="ground-left">${f.big ? `<b>1 Significant Action</b> and ${plural(f.small, "Minor Action")}` : `<b>${plural(f.small, "Minor Action")}</b>`}${f.stride >= 1.5 ? `, ${f.stride.toFixed(1)} m left to walk` : ""}</p>
    <dl><dt>STR, DEX, END</dt><dd>${(["STR", "DEX", "END"] as const).map((k) => `${Math.max(0, p[k])}${p[k] < f.chars[k] ? ` of ${f.chars[k]}` : ""}`).join(", ")}</dd><dt>Armour</dt><dd>${a ? `${esc(a.name)} (+${a.protection})` : "None"}</dd>
      ${cond ? `<dt>Now</dt><dd>${cond}</dd>` : ""}${f.tired ? `<dt>Reactions</dt><dd>DM${signed(-f.tired)} this turn</dd>` : ""}</dl>
    <label class="row">In hand <select data-gr-pick="arm">${f.kit.arms.map((c, i) => { const x = weaponOf(c.weapon); return `<option value="${i}"${i === f.hand ? " selected" : ""}>${esc(x.name)}${x.magazine ? `, ${c.shots} of ${x.magazine}` : ""}</option>`; }).join("")}<option value="-1"${f.hand < 0 ? " selected" : ""}>Bare hands</option></select></label>
    <label class="row">Shot at <select data-gr-pick="nerve">${NERVES.map(([v, l]) => `<option value="${v}"${v === f.nerve ? " selected" : ""}>${l}</option>`).join("")}</select></label>
    ${target}<div class="act-grid">${acts.join("")}</div>${ours}${foot}`);
}

// ---- The deck ----

const C = { lit: "#24506f", dark: "#070f18", goal: "#ffd23f", noise: "#ff4d4d", step: "#b8ff5c", tall: "#8d99a5", low: "#b9793a", furniture: "#c79be8", smoke: "rgba(235, 240, 245, 0.55)", gas: "rgba(150, 255, 170, 0.45)",
  locked: "#ff6b6b", iris: "#7dffb0", door: "#ffc96b", ours: "#5fd4ff", theirs: "#ff8a7a", turn: "#ffffff", target: "#ffc96b" } as const;
type Tile = "rock" | "crag" | "hull" | "step" | "far" | "goal" | "noise" | "tall" | "low" | "furniture" | "smoke" | "gas";
/** A square's symbol, `k` across from (x, y): the deck and its key draw the same ones, each told apart by its shape as well as its colour. */
function tile(c: CanvasRenderingContext2D, what: Tile, x: number, y: number, k: number): void {
  const line = (...p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c[i ? "lineTo" : "moveTo"](x + p[i]! * k, y + p[i + 1]! * k); c.stroke(); };
  const round = (cx: number, cy: number, r: number) => { c.beginPath(); c.arc(x + cx * k, y + cy * k, r * k, 0, 7); };
  c.save();
  c.lineWidth = Math.max(1, k * 0.07); c.lineCap = "round"; c.lineJoin = "round";
  if (what === "step") { c.fillStyle = C.step; round(0.5, 0.5, 0.15); c.fill(); }
  else if (what === "far") { c.strokeStyle = C.step; c.globalAlpha = 0.75; round(0.5, 0.5, 0.12); c.stroke(); }
  else if (what === "goal") { c.strokeStyle = C.goal; c.globalAlpha = 0.4; c.lineCap = "butt"; line(0, 0.5, 0.5, 0); line(0.5, 1, 1, 0.5); }
  else if (what === "noise") { c.strokeStyle = C.noise; c.globalAlpha = 0.8; for (const r of [0.14, 0.27, 0.4]) { c.beginPath(); c.arc(x + 0.28 * k, y + 0.5 * k, r * k, -0.8, 0.8); c.stroke(); } }
  // Machinery: a steel block, crossed. Crates: a box with its lid's planks. Furniture: a seat with its back.
  else if (what === "tall") { c.fillStyle = C.tall; c.fillRect(x + 0.04 * k, y + 0.04 * k, 0.92 * k, 0.92 * k); c.strokeStyle = "#2b343d"; line(0.2, 0.2, 0.8, 0.8); line(0.8, 0.2, 0.2, 0.8); }
  // Rocks: a low boulder, and a peak too big to see over. Our ship: her plating.
  else if (what === "rock") { c.fillStyle = "#7c7466"; c.beginPath(); c.ellipse(x + 0.5 * k, y + 0.58 * k, 0.4 * k, 0.3 * k, 0, 0, 7); c.fill(); }
  else if (what === "crag") { c.fillStyle = "#a59a86"; c.beginPath(); c.moveTo(x + 0.03 * k, y + 0.95 * k); c.lineTo(x + 0.45 * k, y + 0.06 * k); c.lineTo(x + 0.97 * k, y + 0.95 * k); c.closePath(); c.fill(); c.strokeStyle = "#4f4838"; line(0.45, 0.06, 0.55, 0.95); }
  else if (what === "hull") { c.fillStyle = "#5b6b7a"; c.fillRect(x, y, k + 0.5, k + 0.5); }
  else if (what === "low") { c.fillStyle = C.low; c.fillRect(x + 0.1 * k, y + 0.1 * k, 0.8 * k, 0.8 * k); c.strokeStyle = "#4a2c10"; line(0.1, 0.37, 0.9, 0.37); line(0.1, 0.63, 0.9, 0.63); }
  else if (what === "furniture") { c.strokeStyle = C.furniture; line(0.28, 0.2, 0.28, 0.8, 0.72, 0.8, 0.72, 0.2); line(0.28, 0.55, 0.72, 0.55); }
  else { c.fillStyle = what === "smoke" ? C.smoke : C.gas; for (const [cx, cy, r] of [[0.32, 0.6, 0.24], [0.55, 0.42, 0.28], [0.74, 0.62, 0.22]] as const) { round(cx, cy, r); c.fill(); } }
  c.restore();
}
/** How a thing on the ground is drawn. */
const tileOf = (t: Thing): Tile => (t.what === "the ship" ? "hull" : t.what === "a crag" ? "crag" : t.what === "a rock" ? "rock" : t.tall ? "tall" : t.solid ? "low" : "furniture");
const icons = new Map<string, string>();
/** A symbol for the key, as a picture. */
function icon(what: Tile, floor: string): string {
  let url = icons.get(what);
  if (!url) { const c = document.createElement("canvas"), x = c.getContext("2d")!; c.width = c.height = 40; x.fillStyle = floor; x.fillRect(0, 0, 40, 40); tile(x, what, 0, 0, 40); icons.set(what, url = c.toDataURL()); }
  return `<img alt="" src="${url}">`;
}
/** The key's width on the screen, px: the deck is fitted beside it. */
const KEY_WIDTH = 226;
/** What everything on the deck means, in its own colours. */
function keyHtml(): string {
  const disc = (fill: string, text: string, more = "") => `<i class="disc" style="background:${fill};${more}">${text}</i>`, sq = (fill: string) => `<i class="sq" style="background:${fill}"></i>`, door = (fill: string) => `<i class="door" style="background:${fill}"></i>`;
  const rows: [string, string][] = [[disc(C.ours, "1"), "Ours, by number"], [disc(C.ours, "1", `box-shadow:0 0 0 2px #02060c, 0 0 0 4px ${C.turn}`), "Whose turn it is"], [disc(C.theirs, "P2"), "An enemy in sight"], [disc(C.theirs, "P2", `box-shadow:0 0 0 2px #02060c, 0 0 0 4px ${C.target}`), "The target"],
    [disc("transparent", "?", `border:1px dashed ${C.theirs};color:${C.theirs}`), "Where one was last seen"], [disc(C.ours, "×", "opacity:0.4"), "Out of the fight"],
    ...(deep ? [] : [[sq(C.lit), "In our sight now"], [sq(C.dark), "Out of our sight"]] as [string, string][]), [icon("step", C.lit), "One action's walk"], [icon("far", C.lit), "All their actions' walk"], [icon("goal", C.dark), "The objective"], [icon("noise", C.dark), "Shooting heard there"],
    // What can be seen for itself in 3D needs no key there.
    ...(deep ? [] : [[icon("tall", C.dark), "Machinery: blocks way and view"], [icon("low", C.dark), "Crates: cover, block the way"], [icon("furniture", C.dark), "Furniture: cover, slow going"], [icon("smoke", C.lit), "Smoke"], [icon("gas", C.lit), "Gas"]] as [string, string][]),
    ...(!deep && V!.g.field.sky ? [[icon("rock", C.lit), "Rock: cover, blocks the way"], [icon("crag", C.lit), "Crag: blocks way and view"], [icon("hull", C.lit), "Our ship"], [disc(C.ours, "1", "box-shadow:0 5px 0 -1px rgba(0, 0, 0, 0.6), 0 0 0 1px #fff"), "In the air"]] as [string, string][] : []),
    [door(C.door), "Door"], [door(C.iris), "Iris valve"], [door(C.locked), "Locked"], ...(deep ? [] : [[`<i class="door open" style="border-color:${C.door}"></i>`, "Open"]] as [string, string][]), [`<i class="lift" style="color:${C.iris}">▲▼</i>`, "Lift or ladder"]];
  return rows.map(([a, b]) => `<li>${a}<span>${b}</span></li>`).join("");
}
/** Our ship, standing on their field. */
const isShip = (f: Field, i: number): boolean => f.squares[i]!.thing?.what === "the ship";
/** A room's name on the deck, across the widest part of it: on two lines, or left out, if it won't fit. */
function nameRoom(ctx: CanvasRenderingContext2D, f: Field, called: string, squares: readonly number[], k: number, X: (x: number) => number, Y: (y: number) => number): void {
  const rows = new Map<number, number[]>();
  for (const i of squares) { const s = f.squares[i]!; if (s.level === V!.level) rows.set(s.y, [...(rows.get(s.y) ?? []), s.x]); }
  const runs = [...rows].flatMap(([y, xs]) => { const out: { y: number; x: number; n: number }[] = []; for (const x of xs.sort((a, b) => a - b)) { const last = out.at(-1); if (last && last.x + last.n === x) last.n++; else out.push({ y, x, n: 1 }); } return out; });
  if (!runs.length) return;
  // The widest run, nearest the middle of the room of those as wide.
  const mid = [...rows.keys()].reduce((t, y) => t + y, 0) / rows.size, most = Math.max(...runs.map((x) => x.n)), at = runs.filter((x) => x.n === most).sort((a, b) => Math.abs(a.y - mid) - Math.abs(b.y - mid))[0]!;
  const name = roomName(called), words = name.split(" "), size = Math.max(9, Math.min(deep ? 19 : 14, k * 0.5)), wide = at.n * k - 4;
  ctx.font = `600 ${size}px Segoe UI, sans-serif`;
  const cut = Math.ceil(words.length / 2), lines = ctx.measureText(name).width <= wide ? [name] : words.length > 1 && rows.size * k >= size * 2.3 ? [words.slice(0, cut).join(" "), words.slice(cut).join(" ")] : [];
  if (!lines.length || lines.some((l) => ctx.measureText(l).width > wide)) return;
  ctx.lineWidth = 3; ctx.strokeStyle = "rgba(2, 6, 12, 0.8)"; ctx.fillStyle = "rgba(214, 232, 245, 0.85)";
  lines.forEach((l, i) => { const x = X(at.x + at.n / 2), y = Y(at.y + 0.5) + (i - (lines.length - 1) / 2) * size * 1.1; ctx.strokeText(l, x, y); ctx.fillText(l, x, y); });
}
const roomName = (n: string): string => { const x = n.replace(/^(the|an?) /, ""); return x[0]!.toUpperCase() + x.slice(1); };

interface Shape { x: number; y: number; k: number }
/** Where the level sits on the canvas: its corner and a square's size. */
function shape(f: Field, level: number): Shape {
  const W = canvas.clientWidth - (keyOpen ? KEY_WIDTH : 0), H = canvas.clientHeight, m = f.squares.filter((s) => s.level === level);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of m) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x + 1); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y + 1); }
  const k = Math.min((W - 40) / (x1 - x0), (H - 62) / (y1 - y0)) * V!.zoom;
  return { k, x: W / 2 - ((x0 + x1) / 2) * k + V!.dx, y: H / 2 + 13 - ((y0 + y1) / 2) * k + V!.dy };
}
/** What a disc says: our people by their number in the list, the enemy by initial and number ("P2"). */
const badge = (f: Fighter): string => (f.team === 0 ? String(V!.g.s.fighters.indexOf(f) + 1) : f.name.split(/\s+/).map((x) => x[0] ?? "").join("").slice(0, 3).toUpperCase());

/** What our side can see now: everything once it is over. */
const inSight = (): Set<number> => { const { field, s } = V!.g; return s.over !== undefined ? new Set(field.squares.map((x) => x.i)) : seenFrom(field, s, s.fighters.filter((f) => f.team === 0 && able(f)).map((f) => f.at)); };
/** Everybody to draw, the fallen first so the rest are over them. */
function marks(lit: ReadonlySet<number>): Mark[] {
  const { s } = V!.g, over = s.over !== undefined, out: Mark[] = [];
  for (const t of s.fighters) if (t.down && t.down !== "gone" && (t.team === 0 || s.known[0][t.id] || over)) out.push({ f: t, at: t.at, fill: t.team === 0 ? C.ours : C.theirs, text: "\u00d7", gone: true });
  for (const t of s.fighters) {
    if (t.down) continue;
    const c = s.known[0][t.id], ring = t.id === s.now && t.team === 0 ? C.turn : t.id === V!.pick ? C.target : undefined, how = { f: t, text: badge(t), small: t.stance !== "standing", ...(ring ? { ring } : {}) };
    if (t.team === 0) out.push({ ...how, at: t.at, fill: t.stunned ? "#7a93a5" : C.ours });
    else if (c?.now || over) out.push({ ...how, at: t.at, fill: t.stunned ? "#a5807a" : C.theirs });
    else if (c && !lit.has(c.at)) out.push({ ...how, at: c.at, fill: C.theirs, text: "?", hollow: true });
  }
  return out;
}
/** The floor of the level: what is in sight, what they are after, shots heard, and how far whoever's turn it is can walk. */
function floor(ctx: CanvasRenderingContext2D, q: Shape, lit: ReadonlySet<number>): void {
  const { g, level } = V!, { field, s } = g, k = q.k, X = (x: number) => q.x + x * k, Y = (y: number) => q.y + y * k, here = field.squares.filter((x) => x.level === level), f = ordered();
  for (const c of here) {
    const out = deep && field.rooms[c.room]!.open;
    ctx.fillStyle = out ? (lit.has(c.i) ? "#6f6455" : "#1b1814") : lit.has(c.i) ? C.lit : C.dark; ctx.fillRect(X(c.x), Y(c.y), k + 0.5, k + 0.5);
    // Close to, the deck's plates; out of doors, dust and pebbles.
    if (!deep) continue;
    if (out) for (let n = 0; n < 9; n++) { const u = (t: string) => mixedUnit(`${c.i}|${n}|${t}`); ctx.fillStyle = u("c") < 0.5 ? "rgba(0, 0, 0, 0.13)" : "rgba(255, 240, 215, 0.1)"; ctx.beginPath(); ctx.arc(X(c.x + u("x")), Y(c.y + u("y")), k * (0.02 + 0.09 * u("r") ** 3), 0, 7); ctx.fill(); }
    else { ctx.strokeStyle = "rgba(0, 0, 0, 0.35)"; ctx.lineWidth = 1; ctx.strokeRect(X(c.x) + 0.5, Y(c.y) + 0.5, k, k); ctx.strokeStyle = "rgba(200, 230, 255, 0.07)"; ctx.strokeRect(X(c.x) + 2.5, Y(c.y) + 2.5, k - 4, k - 4); }
  }
  // What they are after.
  if (s.goal) { for (const i of field.rooms[s.goal.room]!.squares) { const c = field.squares[i]!; if (c.level === level) tile(ctx, "goal", X(c.x), Y(c.y), k); } }
  // Shots heard: the room they came from.
  for (const n of s.noise[0]) if (n.round >= s.round - 1) { for (const i of field.rooms[n.room]!.squares) { const c = field.squares[i]!; if (c.level === level && !lit.has(i)) tile(ctx, "noise", X(c.x), Y(c.y), k); } }
  // How far they can walk: with one Minor Action, and with all they have left.
  if (f && levelAt(f.at) === level && !V!.throwing && !f.grip) {
    const slow = f.stance === "prone" ? 4 : 1, one = (f.stride >= 1.5 ? f.stride : f.small || f.big ? 6 : 0) / slow, most = (f.stride + 6 * (f.small + (f.big ? 2 : 0))) / slow;
    const foes = barred(g, f), friends = new Set(s.fighters.filter((e) => e.team === 0 && !e.down).map((e) => e.at));
    for (const [i, c] of waysFrom(field, s, f.at, { most, shut: foes, through: true }).cost) { const o = field.squares[under(field, i)]!; if (o.level !== level || friends.has(i)) continue; if (o.thing) continue; ctx.globalAlpha = deep ? 0.6 : 1; tile(ctx, c <= one + 1e-9 ? "step" : "far", X(o.x), Y(o.y), k); ctx.globalAlpha = 1; }
  }
}
/** The rooms' names, once somebody of ours has seen into them, and the ways up and down. */
function names(ctx: CanvasRenderingContext2D, q: Shape): void {
  const { field } = V!.g, k = q.k, X = (x: number) => q.x + x * k, Y = (y: number) => q.y + y * k;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineCap = ctx.lineJoin = "round";
  for (const r of V!.rooms) nameRoom(ctx, field, field.rooms[r]!.name, field.aboard ? field.rooms[r]!.squares : field.rooms[r]!.squares.filter((i) => !isShip(field, i)), k, X, Y);
  if (!field.aboard) nameRoom(ctx, field, "our ship", field.squares.filter((s) => isShip(field, s.i)).map((s) => s.i), k, X, Y);
  for (const l of field.links) for (const i of [l.a, l.b]) { const c = field.squares[i]!; if (c.level !== V!.level) continue; ctx.fillStyle = C.iris; ctx.font = `600 ${Math.max(9, k * 0.7)}px Segoe UI, sans-serif`; ctx.fillText(l.a === i ? "\u25bc" : "\u25b2", X(c.x + 0.5), Y(c.y + 0.5)); }
}

function draw(): void {
  if (!V || !root.isConnected) return;
  const { g } = V, { field, s } = g, level = V.level, lit = inSight(), t = three();
  for (const i of lit) V.rooms.add(field.squares[i]!.room);
  if (t) { t.show({ key: g, field, s, level, lit, people: marks(lit), eye: V.eye, paint: (c, q) => { floor(c, q, lit); names(c, q); } }); return; }
  if (!canvas.clientWidth) return;
  const dpr = devicePixelRatio, w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  const q = shape(field, level), k = q.k, X = (x: number) => q.x + x * k, Y = (y: number) => q.y + y * k, here = field.squares.filter((x) => x.level === level);
  floor(ctx, q, lit);
  for (const c of here) {
    if (!c.thing) continue;
    ctx.globalAlpha = lit.has(c.i) ? 1 : 0.5;
    tile(ctx, tileOf(c.thing), X(c.x), Y(c.y), k);
    ctx.globalAlpha = 1;
  }
  for (const c of s.clouds) { const o = field.squares[c.at]!, r = c.radius / 1.5; for (const x of here) if (x.level === o.level && Math.hypot(x.x - o.x, x.y - o.y) <= r) tile(ctx, c.kind === "smoke" ? "smoke" : "gas", X(x.x), Y(x.y), k); }
  // Walls, and doors, drawn over the walls they meet.
  const stroke = (x0: number, y0: number, x1: number, y1: number) => { ctx.beginPath(); ctx.moveTo(X(x0), Y(y0)); ctx.lineTo(X(x1), Y(y1)); ctx.stroke(); };
  ctx.lineCap = "round";
  for (const { x0, y0, x1, y1, what: e } of edgesOn(field, level)) {
    if (e === WALL) { ctx.strokeStyle = "#8fb4cc"; ctx.lineWidth = Math.max(1.5, k * 0.09); stroke(x0, y0, x1, y1); continue; }
    const d = field.doors[e]!, open = !!s.open[e];
    ctx.strokeStyle = s.locked[e] ? C.locked : d.iris ? C.iris : C.door; ctx.lineWidth = Math.max(2.5, k * 0.17);
    if (open) { stroke(x0, y0, x0 + (x1 - x0) * 0.14, y0 + (y1 - y0) * 0.14); stroke(x1 - (x1 - x0) * 0.14, y1 - (y1 - y0) * 0.14, x1, y1); } else stroke(x0 + (x1 - x0) * 0.08, y0 + (y1 - y0) * 0.08, x1 - (x1 - x0) * 0.08, y1 - (y1 - y0) * 0.08);
  }
  names(ctx, q);
  for (const o of marks(lit)) {
    const c = field.squares[o.at]!, air = inAir(field, o.at); if (levelAt(o.at) !== level) continue;
    const x = X(c.x + 0.5), y = Y(c.y + 0.5) - lifted(field, o.at) * k, r = Math.max(5, k * (o.small ? 0.33 : 0.42));
    // Up on a grav belt: raised, with a shadow on the ground.
    if (air) { ctx.fillStyle = "rgba(0, 0, 0, 0.55)"; ctx.beginPath(); ctx.ellipse(x, Y(c.y + 0.75), r * 0.9, r * 0.45, 0, 0, 7); ctx.fill(); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r + 1, 0, 7); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
    if (o.hollow) { ctx.setLineDash([3, 3]); ctx.strokeStyle = o.fill; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); } else { ctx.globalAlpha = o.gone ? 0.35 : 1; ctx.fillStyle = o.fill; ctx.fill(); ctx.globalAlpha = 1; }
    if (o.ring) { ctx.strokeStyle = o.ring; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 7); ctx.stroke(); }
    ctx.fillStyle = o.hollow ? o.fill : "#02060c"; ctx.font = `700 ${Math.max(7, r * 0.95)}px Segoe UI, sans-serif`; ctx.fillText(o.text, x, y + 0.5);
  }
}

/** What is at a square, in words, for the pointer over it. */
function tip(i: number): string {
  if (!V) return "";
  const c = i >= 0 ? V.g.field.squares[i]! : undefined, who = c && V.g.s.fighters.find((f) => { const at = f.team === 0 ? f.at : V!.g.s.known[0][f.id]?.at; return at !== undefined && under(V!.g.field, at) === i && f.down !== "gone"; });
  return c ? `${who ? `${who.name}, ` : ""}${V.rooms.has(c.room) ? roomName(V.g.field.rooms[c.room]!.name) : "Not seen yet"}${c.thing && V.rooms.has(c.room) ? `: ${c.thing.what}` : ""}` : "";
}
/** A square clicked: where to go, whom to attack, or where to throw. */
function clicked(i: number): void {
  if (!V || i < 0) return;
  const f = ordered(), { s } = V.g;
  if (s.quiet && s.over === undefined) { sneak(i); return; }
  if (V.throwing && f) { const id = V.throwing; V.throwing = null; order({ do: "grenade", id, to: i }); after(); return; }
  const foe = s.fighters.find((x) => x.team === 1 && !x.down && s.known[0][x.id] !== undefined && under(V!.g.field, s.known[0][x.id]!.at) === i);
  if (foe) { V.pick = foe.id; V.note = ""; panels(); draw(); return; }
  if (f && i !== under(V.g.field, f.at)) goTo(i);
}
/** The square at a place on the canvas, or -1. */
function pointed(e: PointerEvent | WheelEvent): number {
  const r = canvas.getBoundingClientRect(), q = shape(V!.g.field, V!.level);
  return V!.g.field.at(V!.level, Math.floor((e.clientX - r.left - q.x) / q.k), Math.floor((e.clientY - r.top - q.y) / q.k));
}
let drag: { x: number; y: number; dx: number; dy: number; moved: boolean } | null = null;
canvas.addEventListener("pointerdown", (e) => { if (!V) return; drag = { x: e.clientX, y: e.clientY, dx: V.dx, dy: V.dy, moved: false }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointermove", (e) => {
  if (!V) return;
  if (drag) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true; if (drag.moved) { V.dx = drag.dx + e.clientX - drag.x; V.dy = drag.dy + e.clientY - drag.y; draw(); } return; }
  canvas.title = tip(pointed(e));
});
canvas.addEventListener("pointerup", (e) => {
  const was = drag; drag = null;
  if (!V || !was || was.moved) return;
  clicked(pointed(e));
});
canvas.addEventListener("wheel", (e) => {
  if (!V) return;
  e.preventDefault();
  const r = canvas.getBoundingClientRect(), a = shape(V.g.field, V.level), mx = e.clientX - r.left, my = e.clientY - r.top, z = Math.max(0.8, Math.min(8, V.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2))), ux = (mx - a.x) / a.k, uy = (my - a.y) / a.k;
  V.zoom = z;
  const b = shape(V.g.field, V.level);
  V.dx += mx - (b.x + ux * b.k); V.dy += my - (b.y + uy * b.k);
  draw();
}, { passive: false });
onButton(bar, (_, d) => { if (d.gr) { button(d.gr); panels(); } });
new ResizeObserver(() => { if (deep) three()?.resize(); draw(); }).observe(root);
