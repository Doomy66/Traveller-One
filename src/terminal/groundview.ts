/**
 * A fight on foot (shared/ground/) on the screen: the deck from above, as far as our side knows it, whose turn it is and
 * what they can do, and the log. Practice (groundsetup.ts), of which nothing is kept in the game, or a boarding fought out
 * (boardview.ts), which is `real`.
 *
 * Click a square to go there, an enemy to pick them as the target, one of ours to pick whom to help. The enemy's turns,
 * and ours if they are left to it, play themselves, slowly enough to follow where our side can see them.
 */
import { chance, totalDM } from "../shared/skills";
import { cap, esc, plural, signed } from "../shared/text";
import { setPaused } from "../shared/gameclock";
import { writeGame } from "../shared/store";
import { above, inAir, under, WALL, type Field, type Thing } from "../shared/ground/field";
import { isAnimal, isRobot } from "../shared/ground/breeds";
import { able, bareOf, barred, bearing, blowDMs, blowWith, borne, byFetch, cantBear, strideOf, twoHanded, carryOn, fighter, frontOf, firstAidDMs, giveUp, hasActed, inBlast, inCloud, inHand, initiative, leadDMs, lockedWith, look, overOrUnder, physNow, roundsFor, shotDMs, spareDMs, steadyOdds, throwDMs, turnOrder, unaware, upClose, type Fighter, type Ground, type Hold, type Mode, type Nerve, type Order, gotIt, halfDown, ourOwn, letCome } from "../shared/ground/fight";
import { ORDERS, playOut, stroll, think, toward } from "../shared/ground/brain";
import { unasked } from "../shared/rolling";
import { waitingBack, allHome, checksText, comeIn, coverShot, creep, doorOn, goOpenly, shownBy, drag as dragOff, hushed, play, stealthDM, strikeFirst, takeDown, takedowns, toDrag, witnesses, type CoverShot, type Takedown } from "../shared/ground/quiet";
import { doneBy, drawBlip, drawFx, drawScar, drawTrace, edgesOn, lifted, scarsOf, staged, type Mark, type Scar, type Shown, type Trace } from "./groundfx";
import { BANDS } from "./groundpeople";
import { floorOf } from "./groundthings";
import { doorSound, fallSound, feet, shotSound } from "./groundsound";
import { soundReady } from "../ui/sound";
import { ground3d, ground3dMade, WALL_HIGH, WALL_LEAST, WALL_MOST, type Ground3d } from "./ground3d";
import { GROUND_CLOSE_KEY, GROUND_VIEW_KEY, GROUND_WALLS_KEY } from "../shared/keys";
import { armourOf, diceText, weaponOf, type Weapon } from "../shared/ground/kit";
import { charted, darkIn, learnt, scanText, shown, watched } from "../shared/ground/scanned";
import { atDoor, beside, coverAt, coverNear, line, metres, seenFrom, waysFrom } from "../shared/ground/sight";
import { mixedUnit } from "../shared/seeded";
import { S } from "./session";
import { rollText } from "./combatview";
import { actButton, onButton, typing, writeLive } from "./html";
import { loadName } from "../shared/ground/things";
import { kitIcons } from "./kiticons";

interface View {
  g: Ground; title: string; aim: string;
  /** Who is picked: an enemy to attack, or one of ours to help. */
  pick: string | null;
  /** Throwing one of these: the next square clicked is where. */
  throwing: string | null;
  /** Before anybody has noticed us: who goes where the next click says (all of them if nobody is named), and where they are going. */
  /** While nobody knows of us: who goes where the next click says, all of them if null; where they are going; and the one of theirs they are creeping up on. */
  who: string[] | null; heading: number | null; stalk: string | null; /** The body whoever is going is to take hold of when they get there. */ grab: string | null;
  /** Ours left to fight for themselves. */
  auto: boolean;
  /** Whom the 3D view follows. */
  eye: string | null;
  level: number; zoom: number; dx: number; dy: number;
  /** The game's clock stopped for it, to start again after. */
  held: boolean;
  note: string;
  timer: number; /** When the next of it comes, by performance.now(). */ due: number; turn: string; orders: number;
  /** The shots and blasts being drawn. */
  fx: Shown[];
  /** What they have done to the place, until it is over; and the square pointed at, and what going there would be. */
  scars: Scar[]; hover: number; trace: Trace | null; hint: string; /** Those of ours a shut door on the way pointed at would show, once open. */ shows: { f: Fighter; share: number }[];
  /** The squares our side knows: seen, laid out by the ship's sensors, or the ship is ours; the rooms they are in; and the squares there is no setting out for yet. */
  known: Set<number>; rooms: Set<number>; dark: ReadonlySet<number>;
  /** The doors standing open, as our side last saw them. */
  ajar: Record<number, true>;
  /** When this one of ours' turn came up, by performance.now(). */
  since: number;
  /** The round last announced. */
  told: number;
  /** An enemy about to be fired on from cover, shown where they come into sight before the roll; and the order they were carrying out. */
  met: (CoverShot & { order: Order }) | null;
  again: () => void | Promise<void>;
  real: Real | null;
}
/** A fight that counts: `off`, the way out of it, as a button, what it asks first, and what it does; how it is kept as it goes on; and what comes after it. */
export interface Real { /** Which fight it is: the same one read again from the save isn't another. */ id: string; /** The button that leaves it, over; and the one that calls it off while nobody knows we are there. */ home: string; slip?: string; /** There is no calling it off: they are coming aboard whatever we do. */ stuck?: true; off: { label: string; ask: string; back: boolean }; /** Whether they have picked something up, to be carried out. */ laden?: () => boolean; /** How what they are there for stands, for whoever is about to leave them to it. */ stands?: () => string; keep: () => void; done: () => void; after: (won: boolean) => string }
let V: View | null = null, side: HTMLElement | null = null, status: HTMLElement | null = null, leave: () => void = () => {};
const root = document.createElement("div");
root.className = "ground";
root.innerHTML = `<div class="ground-bar"><span class="ground-tools"></span><label class="ground-slide" title="How close in: the mouse wheel does the same">Zoom <input class="ground-zoom" type="range" min="0" max="1000" step="1"></label><label class="ground-slide ground-walls" title="How high the walls stand: lower, to see over them">Wall height <input type="range" min="${WALL_LEAST}" max="${WALL_MOST}" step="0.05"></label></div><canvas></canvas><canvas class="ground-fx"></canvas><ul class="ground-key"></ul><p class="ground-over"></p><p class="ground-round" role="status" hidden></p>`;
/** Whether the key is showing. */
let keyOpen = true;
const bar = root.querySelector<HTMLElement>(".ground-tools")!, canvas = root.querySelector("canvas")!, over = root.querySelector<HTMLCanvasElement>(".ground-fx")!, over2d = over.getContext("2d")!, key = root.querySelector<HTMLElement>(".ground-key")!, overText = root.querySelector<HTMLElement>(".ground-over")!, roundText = root.querySelector<HTMLElement>(".ground-round")!, ctx = canvas.getContext("2d")!;

/** Whether a fight on foot is on the screen. */
export const groundOn = (): boolean => V !== null && !V.real;
/** Whether this fight is the one on the screen: it is ahead of the save, which has it as last kept, so a game read again from there mustn't start it over. */
export const groundIs = (id: string): boolean => V?.real?.id === id;
/** A fight that counts, off the screen: over, or its game gone. */
export function dropGround(): void { if (V?.real) { clearTimeout(V.timer); V = null; root.remove(); ground3dMade()?.empty(); } }

export function beginGround(g: Ground, title: string, aim: string, home: boolean, again: () => void | Promise<void>, real: Real | null = null): void {
  const held = V?.held ?? false;
  soundReady();
  if (V) clearTimeout(V.timer);
  V = { g, title, aim, pick: null, throwing: null, who: null, heading: null, stalk: null, grab: null, auto: !!g.s.back && !g.s.quiet && g.s.over === undefined, eye: null, ajar: { ...(g.s.ajar ?? g.s.open) }, since: 0, told: -1, met: null, level: 0, zoom: 1, dx: 0, dy: 0, held, note: "", timer: 0, due: 0, turn: "", orders: 0, fx: [], scars: [], hover: -1, shows: [], trace: null, hint: "", known: new Set(), rooms: new Set(), dark: new Set(), again, real };
  chart(home ? g.field.squares.map((q) => q.i) : [...(g.s.mapped ?? []), ...charted(g)]);
  chart();
  // Picked up again unnoticed (a reload): on the level ours are on.
  const first = g.s.quiet ? g.s.fighters.find((f) => f.team === 0 && !f.down) : undefined;
  if (first) { V.level = levelAt(first.at); V.eye = first.id; }
  // A fight between ships holds the clock already, and so does a raid.
  if (!real && S.game && S.game.ship.pausedAt === undefined) { V.held = true; writeGame(setPaused(S.game, true)); }
}
/** The doors as ours see them now: one swung where nobody of ours could see stays as it was. */
function doorsSeen(lit: ReadonlySet<number>): void {
  const v = V!, { field, s } = v.g, sees = (i: number) => lit.has(i) || (!!s.scan?.cameras && watched(field, i));
  for (const d of field.doors) if (!!s.open[d.id] !== !!v.ajar[d.id] && (s.over !== undefined || d.between.some((p) => p.some(sees)))) { if (s.open[d.id]) v.ajar[d.id] = true; else delete v.ajar[d.id]; }
  if (s.over === undefined) s.ajar = v.ajar;
}
/** What ours see now, or `more`, added to what they know of the place. */
function chart(more: Iterable<number> = inSight()): void {
  const v = V!, { field, s } = v.g;
  if (!learnt(field, v.known, more)) return;
  for (const i of v.known) v.rooms.add(field.squares[i]!.room);
  v.dark = darkIn(field, v.known);
  if (s.over === undefined) s.mapped = [...v.known];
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
const three = (): Ground3d | null => (deep ? ground3d(over, { click: clicked, tip, over: hovering, zoomed: zoomShown }) : null);
/** Whether the 3D view goes in behind whoever fires a big shot. */
let closeUps = ((): boolean => { try { return (localStorage.getItem(GROUND_CLOSE_KEY) ?? (matchMedia("(prefers-reduced-motion: reduce)").matches ? "off" : "on")) !== "off"; } catch { return true; } })();
/** How high its walls stand, m, kept as last left. */
const walls = root.querySelector<HTMLInputElement>(".ground-walls input")!;
walls.value = ((): string => { try { return localStorage.getItem(GROUND_WALLS_KEY) ?? String(WALL_HIGH); } catch { return String(WALL_HIGH); } })();
walls.addEventListener("input", () => { ground3dMade()?.wallHeight(Number(walls.value)); try { localStorage.setItem(GROUND_WALLS_KEY, walls.value); } catch { /* no storage */ } });
/** How close in the view on the screen is, from as far out to as close in as the wheel goes, evenly in log space. */
const zoomer = root.querySelector<HTMLInputElement>(".ground-zoom")!;
/** The least and most the view from above is zoomed. */
const ZOOM_LEAST = 0.8, ZOOM_MOST = 8;
zoomer.addEventListener("input", () => {
  if (!V) return;
  const share = Number(zoomer.value) / 1000, t = three();
  if (t) { t.zoomTo(share); return; }
  // About whoever's turn it is, while they are in view, so they stay there.
  const f = fighter(V.g, V.eye), p = f && levelAt(f.at) === V.level ? spot(f) : null, [mx, my] = middle(), here = !!p && p.x >= 0 && p.y >= 0 && p.x <= mx * 2 && p.y <= my * 2;
  zoomAt(ZOOM_LEAST * (ZOOM_MOST / ZOOM_LEAST) ** share, here ? p.x : mx, here ? p.y : my);
  if (here) { const now = spot(f!); V.dx += now.offX; V.dy += now.offY; draw(); }
});
/** The slider put where the view is. */
function zoomShown(): void { if (V) zoomer.value = String(Math.round(1000 * (three()?.zoomed() ?? Math.log(V.zoom / ZOOM_LEAST) / Math.log(ZOOM_MOST / ZOOM_LEAST)))); }
/** The view from above zoomed, what is at a place on the canvas staying there. */
function zoomAt(zoom: number, mx: number, my: number): void {
  const v = V!, a = shape(v.g.field, v.level), ux = (mx - a.x) / a.k, uy = (my - a.y) / a.k;
  v.zoom = Math.max(ZOOM_LEAST, Math.min(ZOOM_MOST, zoom));
  const b = shape(v.g.field, v.level);
  v.dx += mx - (b.x + ux * b.k); v.dy += my - (b.y + uy * b.k);
  draw();
}

/** The canvas of the view chosen put in the page, and the other taken out of it. */
function choose(): void {
  const t = three();
  if (deep && !t) { deep = false; if (V) V.note = "This computer can't show it in 3D."; }
  root.classList.toggle("deep", deep);
  t?.wallHeight(Number(walls.value));
  if (t && !t.canvas.isConnected) { canvas.after(t.canvas); requestAnimationFrame(() => t.resize()); } else if (!t) ground3dMade()?.canvas.remove();
  over2d.setTransform(1, 0, 0, 1, 0, 0); over2d.clearRect(0, 0, over.width, over.height);
}

/** Put the fight on the page: the deck in the main view. */
export function mountGround(sheet: HTMLElement): void {
  if (root.parentElement !== sheet) sheet.replaceChildren(root);
  choose();
  requestAnimationFrame(() => { follow(); draw();
    // On from where it was: what is waiting its time comes by itself; a walk goes on, or whoever is next.
    if (!V || V.due > performance.now()) return;
    if (V.heading !== null) onward(); else step();
  });
}
/** Go on with it in so many ms. */
function soon(what: () => void, ms: number): void { const v = V!; clearTimeout(v.timer); v.due = performance.now() + ms; v.timer = window.setTimeout(what, ms); }
/** The panel beside it and the strip under it. */
export function groundSide(to: HTMLElement, strip: HTMLElement, left: () => void): void {
  if (side !== to) {
    side = to;
    onButton(to, (_, d) => { if (d.gr && !(ORDERS_OF.has(d.gr.split("|")[0]!) && tooSoon())) button(d.gr); });
    to.addEventListener("change", (e) => { const el = e.target as HTMLSelectElement; if (el.dataset.grPick) picked(el.dataset.grPick, el.value); });
  }
  status = strip; leave = left;
  panels();
}

/** The level somebody at a square is drawn on: those in the air over the ground beneath them. */
const levelAt = (i: number): number => { const f = V!.g.field; return inAir(f, i) ? f.sky!.over : f.squares[i]!.level; };
const mine = (): Fighter | undefined => { const f = V && fighter(V.g, V.g.s.now); return f && f.team === 0 ? f : undefined; };
/** The buttons that are orders; and whether whose turn it is came up only now, so that the second click of a double one was meant for whoever went before. */
const ORDERS_OF: ReadonlySet<string> = new Set(["shoot", "aim", "strike", "grapple", "throw", "door", "stance", "aid", "bind", "lift", "drop", "haul", "loose", "away", "wait", "rise", "set", "reload", "hide", "spot", "steady", "lead", "drug", "done"]), SOON = 350;
const tooSoon = (): boolean => !!V && !V.g.s.quiet && performance.now() - V.since < SOON;
/** One of ours whose orders are awaited. */
const ordered = (): Fighter | undefined => (V && !V.auto && V.g.s.over === undefined ? mine() : undefined);

// ---- Playing on ----

/** The round it was last kept in, playing itself. */
let kept: { of: unknown; round: number } = { of: null, round: 0 };
/** How long an enemy is shown before one of ours fires on them from cover, ms. */
const MET = 1000;
/** Play whoever isn't waiting for orders: at once where we see nothing of it, else at a pace to follow. */
function step(): void {
  if (!V || !root.isConnected) return;
  clearTimeout(V.timer);
  const { g, met } = V, s = g.s;
  V.met = null;
  for (let n = 0; n < 400 && s.over === undefined; n++) {
    const f = fighter(g, s.now);
    if (!f || (f.team === 0 && !V.auto)) break;
    const key = `${s.round}|${f.id}`, lines = s.log.length, at = f.at, heard = listen(f);
    // Left to themselves nobody's orders are waited for, which is when it is kept: kept as each round begins.
    if (V.auto && (kept.of !== s || s.round !== kept.round)) { kept = { of: s, round: s.round }; V.real?.keep(); }
    V.orders = key === V.turn ? V.orders + 1 : 0; V.turn = key;
    const going = n === 0 && met?.id === f.id ? met.order : null, o = going ?? (able(f) && V.orders < ORDERS ? think(g) : ({ do: "done" } as const)), go = () => { if (play(g, o)) play(g, { do: "done" }); };
    // One of ours is about to fire on them from cover: shown first, for a moment, where they come into sight (the user's, 30 December 2026).
    const shot = f.team === 1 && !going ? coverShot(g, o) : null;
    if (shot) { V.met = { ...shot, order: o }; V.level = levelAt(shot.at); V.eye = f.id; panels(); draw(); soon(step, Math.max(MET, three()?.busy() ?? 0)); return; }
    // Left to themselves, they make their own rolls (rolling.ts).
    if (V.auto) unasked(go); else go();
    const news = s.log.slice(lines).filter((l) => l.known[0]);
    seen(news); heard();
    if (news.length || (f.at !== at && (f.team === 0 || s.known[0][f.id]?.now))) {
      V.level = levelAt(f.at); V.eye = f.id;
      panels(); draw();
      soon(step, Math.max(news.length ? Math.max(650, Math.min(1400, doneBy(V.fx) - performance.now())) : 260, three()?.busy() ?? 0));
      return;
    }
  }
  ourTurnAgain();
  if (s.over !== undefined || s.quiet) V.real?.keep();
  follow(); panels(); draw();
}
/** What of a turn our side hears: the feet of somebody in sight, and doors. Asked before it, and played by what it gives back, after. */
function listen(f: Fighter): () => void {
  const { field, s } = V!.g, at = f.at, open = new Set(Object.keys(s.open));
  return () => {
    if (f.at !== at && !inAir(field, f.at) && (f.team === 0 || s.known[0][f.id]?.now)) feet(metres(field, at, f.at) / 1.5, !!s.quiet);
    const now = Object.keys(s.open), swung = [...now.filter((d) => !open.has(d)), ...[...open].filter((d) => !s.open[Number(d)])].map(Number);
    if (swung.length) { const lit = inSight(); if (f.team === 0 || swung.some((d) => field.doors[d]!.between.some((p) => p.some((i) => lit.has(i))))) doorSound(!!s.open[swung[0]!]); }
  };
}
/** The most marks kept on the deck. */
const SCARS = 160;
/** The shots in some lines of the log, to draw and to hear. */
function seen(news: readonly Ground["s"]["log"][number][]): void {
  const { g, fx } = V!, all = news.flatMap((l) => (l.fx ? [l.fx] : [])), fell = news.some((l) => /is dead|goes down/.test(l.text)), now = performance.now();
  if (!all.length) { if (fell) fallSound(0); return; }
  const idle = !fx.length, side = (id: string) => fighter(g, id)?.team === 0, list = staged(g.field, g.s, all, now, side, (id) => !!g.s.known[0][id]?.now), t = three();
  // The shots wait for the camera, if it goes in to see them.
  const wait = t && closeUps ? t.closeUp(list, fell) : 0;
  for (const x of list) { x.start += wait; shotSound(x, (x.start - now) / 1000); }
  if (fell) fallSound((doneBy(list) - now) / 1000 - 0.1);
  V!.scars = [...V!.scars, ...list.flatMap((x) => scarsOf(g.field, g.s, x))].slice(-SCARS);
  window.setTimeout(draw, doneBy(list) - now + 40);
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
/** The middle of the view from above, clear of the key. */
const middle = (): [number, number] => [(canvas.clientWidth - keyWide()) / 2, canvas.clientHeight / 2];
/** Where somebody is on the canvas, and how far that is from being well in view: a whole square in from each edge. */
function spot(f: Fighter): { x: number; y: number; offX: number; offY: number } {
  const { k, x: left, y: top } = shape(V!.g.field, V!.level), c = V!.g.field.squares[f.at]!, x = left + (c.x + 0.5) * k, y = top + (c.y + 0.5) * k, [mx, my] = middle();
  return { x, y, offX: Math.min(Math.max(x, k), mx * 2 - k) - x, offY: Math.min(Math.max(y, k), my * 2 - k) - y };
}
/** Whose turn it is brought into view, on their level. */
function follow(): void {
  const f = ordered();
  if (!V || !f) return;
  const fresh = V.turn !== `${V.g.s.round}|${f.id}|ours`, was = fighter(V.g, V.pick);
  if (fresh) {
    V.real?.keep();
    V.turn = `${V.g.s.round}|${f.id}|ours`; V.since = performance.now(); V.level = levelAt(f.at); V.eye = f.id; V.throwing = null;
    // Looking closer at some other part of the deck: over to them.
    if (!deep && canvas.clientWidth) { const p = spot(f), [x, y] = middle(); if (p.offX || p.offY) { V.dx += x - p.x; V.dy += y - p.y; } }
  }
  // As a turn begins the target is kept if they are still in sight; with none, or one who is down, it is the easiest shot in sight.
  if (fresh || !was || was.down) {
    const foes = V.g.s.fighters.filter((t) => t.team === 1 && !t.down && V!.g.s.known[0][t.id]?.now), odds = (t: Fighter) => { const d = hitDMs(f, t); return d ? totalDM(d) : -99 - metres(V!.g.field, f.at, t.at); };
    if (!foes.some((t) => t.id === V!.pick)) V.pick = foes.sort((a, b) => odds(b) - odds(a))[0]?.id ?? null;
  }
}
/** One order from the player for whose turn it is. */
function order(o: Order): boolean {
  const f = ordered();
  if (!V || !f) return false;
  const lines = V.g.s.log.length, heard = listen(f), no = play(V.g, o);
  V.note = no ?? (V.g.s.quiet ? "Nobody else has noticed." : "");
  ourTurnAgain();
  chart();
  seen(V.g.s.log.slice(lines).filter((l) => l.known[0])); heard();
  return !no;
}
const after = (): void => { if (V && !ordered()) { panels(); draw(); soon(step, Math.max(350, three()?.busy() ?? 0)); } else step(); };

/** Nobody has seen us: those picked go on toward a square, six seconds at a time, until they are there or something happens. */
function sneak(to: number): void {
  if (!V) return;
  if (V.dark.has(to)) { V.note = UNSEEN; words(); return; }
  if (V.who && !V.who.length) { V.note = "Tick who is to go first."; words(); return; }
  const was = V.heading, at = V.g.s.fighters.find((f) => f.team === 1 && !f.down && f.at === to && V!.g.s.known[0][f.id]?.now);
  V.heading = to; V.stalk = at?.id ?? null; V.grab = null; V.note = "";
  if (was === null) onward();
}
/** Turns over, nobody else having noticed: ours are the player's again, whoever was left to it or called back. */
function ourTurnAgain(): void { if (V?.g.s.quiet && (V.auto || V.g.s.back)) { V.auto = false; carryOn(V.g.s); } }
/** Whether somebody of ours is one of those to go. */
const goes = (f: Fighter): boolean => !V!.who || V!.who.includes(f.id);
/** Those picked to go who have fallen: not any more, and everyone if that is all of them. */
function unpicked(): void { if (!V?.who?.length) return; const up = V.who.filter((id) => !fighter(V!.g, id)?.down); if (up.length < V.who.length) V.who = up.length ? up : null; }
function onward(): void {
  if (!V || V.heading === null || !root.isConnected) return;
  unpicked();
  const s = V.g.s, us = s.fighters.filter((f) => f.team === 0 && !f.down), who = us.filter(goes), lines = s.log.length;
  // One of theirs on their rounds is followed, as long as they are in sight.
  const prey = fighter(V.g, V.stalk);
  if (prey && s.known[0][prey.id]?.now) V.heading = prey.at;
  const heard = who[0] ? listen(who[0]) : null, now = creep(V.g, V.heading, who.map((f) => f.id), V.dark);
  if (now === "no way") { V.note = who.length && who.every((f) => inAir(V!.g.field, f.at)) && above(V.g.field, under(V.g.field, V.heading)) < 0 ? ALOFT_YET : "There is no way there that we know of."; V.heading = null; panels(); draw(); return; }
  heard?.(); chart();
  seen(s.log.slice(lines).filter((l) => l.known[0]));
  // Whoever is there first, where they are going to another level: the rest wait at the way till they are taken on.
  const to = V.heading, lead = who.find((f) => f.at === to) ?? who[0], first = lead && lead.at === to && who.some((f) => levelAt(f.at) !== levelAt(to)) ? lead : null;
  if (lead) { V.level = levelAt(lead.at); V.eye = lead.id; }
  const body = fighter(V.g, V.grab), holder = body && who.find((f) => toDrag(V!.g, f) === body);
  const reached = holder ? true : prey && !prey.down && who.some((f) => beside(V!.g.field, s, f.at, prey.at));
  if (now === null && !reached) { panels(); draw(); soon(onward, Math.max(280, three()?.busy() ?? 0)); return; }
  V.heading = null;
  V.note = now === "seen" ? s.log.slice(lines).find((l) => l.known[0] && / has seen | finds |radio check/.test(l.text))?.text ?? "Somebody of theirs knows we are here." : now === "sighted" ? `Somebody comes into sight, and we stop. They haven't seen us.${prey ? " Sneak up again to carry on." : ""}` : now === "won" ? "Nobody is there to stop us." : now === "got" ? (s.fetch!.charge ? "The charge is set, and nobody knows it. Back to the way in." : s.fetch!.who ? `${s.fetch!.what} is with us, and nobody knows it. Back to the way in, all of us.` : `We have ${s.fetch!.what}, and nobody knows it. Back to the way in.`) : "";
  if (holder && now !== "seen" && now !== "won") { V.grab = null; dragOff(V.g, holder); V.note = dragNote(body.name); }
  if (V.stalk && prey && reached && (now === null || now === "there")) V.note = `Within reach of ${prey.name}, who hasn't noticed. Take them down with the buttons on the right.`;
  if (now === "there" && first) V.note = `${first.name} is there. Click on from there, and the rest follow.`;
  if (now === "seen" || now === "won") { after(); return; }
  V.real?.keep(); panels(); draw();
}

/** Staying put while the guards go their rounds, a minute at most: until somebody comes into sight, or a radio check is overheard. */
const LURK = 10;
function lurk(left = LURK): void {
  if (!V?.g.s.quiet || !root.isConnected) return;
  const s = V.g.s, us = s.fighters.filter((f) => f.team === 0 && !f.down), lines = s.log.length;
  if (!us.length) return;
  const now = creep(V.g, us[0]!.at, [], V.dark), said = s.log.slice(lines).filter((l) => l.known[0]);
  chart(); seen(said);
  if (now === "seen" || now === "won") { V.note = said.find((l) => / has seen | finds |radio check/.test(l.text))?.text ?? "Somebody of theirs knows we are here."; after(); return; }
  const check = said.find((l) => /radio check/.test(l.text)), stop = check ? check.text : now === "sighted" ? "Somebody comes into sight. They haven't seen us." : now === "got" ? `We have ${s.fetch!.what}, and nobody knows it.` : left <= 1 ? "A minute goes by." : "";
  if (stop) { V.note = stop; V.real?.keep(); }
  panels(); draw();
  if (!stop) soon(() => lurk(left - 1), 280);
}

/** Said of a square nobody knows a way to. */
const UNSEEN = "Nobody has seen what is there yet.";
/** Said of a place under the ground, or up a floor, to somebody in the air. */
const ALOFT_YET = "They're in the air. They must come down first.";
/** Walk to a square, opening doors on the way, until there, out of actions, or an enemy comes into sight. */
function goTo(to: number): void {
  const f = ordered();
  if (!V || !f) return;
  if (inAir(V.g.field, f.at)) { to = above(V.g.field, to); if (to < 0) { V.note = ALOFT_YET; words(); return; } }
  if (V.dark.has(to)) { V.note = UNSEEN; words(); return; }
  const { g } = V, sighted = () => Object.entries(g.s.known[0]).filter(([, c]) => c.now).map(([id]) => id), before = new Set(sighted());
  for (let i = 0; i < 12 && f.at !== to && ordered() === f; i++) {
    const was = f.at;
    const o = toward(g, f, to, V.dark);
    if (!o) { if (!i) V.note = f.small || f.big ? "No way there." : "No actions left to walk with."; break; }
    if (!order(o)) break;
    // Stopped at the first step: not tried again and again till they have nothing left.
    if (o.do === "move" && f.at === was && able(f)) { V.note = "Something is in the way."; break; }
    if (sighted().some((id) => !before.has(id))) { V.note = `An enemy comes into sight. ${f.big ? "They can still attack." : "No attack left this turn: they walked too far for one."}`; if (!sighted().includes(V.pick ?? "")) V.pick = sighted().find((id) => !before.has(id))!; break; }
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
    // Whoever was walking stops there: the next click is for those picked now.
    if (["who", "tick", "hush", "drag"].includes(verb)) { clearTimeout(V.timer); V.heading = null; }
    if (verb === "who") { V.who = arg ? [arg] : null; const f = fighter(V.g, arg ?? null); if (f) { V.level = levelAt(f.at); V.eye = f.id; } }
    else if (verb === "tick" || verb === "hush") {
      const us = ourOwn(s).filter((f) => !f.down), now = us.filter(goes).map((f) => f.id);
      V.who = verb === "hush" ? us.filter((f) => stealthDM(V!.g, f) >= 0).map((f) => f.id) : now.includes(arg!) ? now.filter((id) => id !== arg) : [...now, arg!];
      if (V.who.length === us.length) V.who = null;
    }
    else if (verb === "stalk") { const f = fighter(V.g, arg ?? null); if (f) { clearTimeout(V.timer); V.heading = null; sneak(f.at); } return; }
    else if (verb === "strike") { clearTimeout(V.timer); V.heading = null; if (s.fighters.some((f) => f.team === 1 && !f.down && s.known[0][f.id]?.now)) strikeFirst(V.g); else goOpenly(V.g); after(); return; }
    else if (verb === "take") { const t = downs()[Number(arg)]; if (t) quietly(t); return; }
    else if (verb === "drag") { const f = fighter(V.g, arg ?? null); if (f) { dragOff(V.g, f); V.who = f.drags ? [f.id] : null; V.level = levelAt(f.at); V.eye = f.id; V.note = f.drags ? dragNote(fighter(V.g, f.drags)!.name) : ""; } }
    else if (verb === "fetch") { const [id, by] = arg!.split(",") as [string, string], b = fighter(V.g, id); if (b) { clearTimeout(V.timer); V.heading = null; V.who = [by]; V.heading = b.at; V.stalk = null; V.grab = id; V.note = ""; onward(); } return; }
    else if (verb === "back") { if (s.placing && !confirm("Leave them to it? They come without us, and the job has failed.")) return; clearTimeout(V.timer); V.real?.done(); return; }
    else if (verb === "come") { const no = nobodyThere(); if (no && !confirm(`${no} Let them come all the same?`)) return; clearTimeout(V.timer); V.heading = null; V.who = null; letCome(V.g); after(); return; }
    else if (verb === "stop") { clearTimeout(V.timer); V.heading = null; }
    else if (verb === "lurk") { clearTimeout(V.timer); lurk(); return; }
    else if (verb === "home") { V.who = null; if (s.exits[0] !== null) sneak(s.exits[0]); return; }
    else if (verb === "in") {
      const f = fighter(V.g, arg ?? null);
      if (!f) return;
      clearTimeout(V.timer); V.heading = null; V.who = null;
      V.note = comeIn(V.g, f) ?? `${f.name} is in with us.`; V.real?.keep(); chart(); panels(); draw(); return;
    }
    else if (verb === "way") { clearTimeout(V.timer); V.heading = null; sneak(Number(arg)); return; }
    else if (verb === "belts") { for (const f of s.fighters) if (f.team === 0 && able(f) && f.kit.belt && goes(f)) { const to = overOrUnder(V.g, f, arg === "up"); if (typeof to === "number") { f.at = to; delete f.drags; } else V.note = `${f.name}: ${to}`; } look(V.g, [0]); }
    if (["who", "tick", "hush", "stop", "belts", "drag"].includes(verb)) { panels(); draw(); return; }
  }
  if (verb === "skip") { clearTimeout(V.timer); V.met = null; unasked(() => playOut(V!.g, SKIP)); after(); return; }
  if (verb === "again") { const f = V.again; endGround(); void Promise.resolve(f()).then(() => leave()); return; }
  if (verb === "auto") { if (!V.auto && V.real && !confirm(handOver())) return; V.auto = !V.auto; carryOn(V.g.s); V.turn = ""; if (!V.auto) clearTimeout(V.timer); after(); return; }
  if (verb === "key") { keyOpen = !keyOpen; panels(); draw(); return; }
  if (verb === "view") { deep = !deep; try { localStorage.setItem(GROUND_VIEW_KEY, deep ? "3d" : "above"); } catch { /* no storage */ } V.fx = []; choose(); draw(); return; }
  if (verb === "close") { closeUps = !closeUps; try { localStorage.setItem(GROUND_CLOSE_KEY, closeUps ? "on" : "off"); } catch { /* no storage */ } panels(); return; }
  if (verb === "next") { nextTarget(); return; }
  if (verb === "level") { V.level = Number(arg); draw(); return; }
  if (verb === "throw") { V.throwing = V.throwing === arg ? null : arg!; V.note = V.throwing ? "Click a dotted square to throw it there, or Esc to keep it." : ""; panels(); draw(); return; }
  const o: Order | null = verb === "shoot" ? { do: "shoot", at: t, mode: arg as Mode, ...(arg === "auto" ? { also: V.g.s.fighters.filter((x) => x.team === 1 && x.id !== t && !x.down && !x.stunned).map((x) => x.id) } : {}) }
    : verb === "aim" ? { do: "aim", at: t } : verb === "strike" ? { do: "strike", at: t } : verb === "grapple" ? { do: "grapple", at: t, then: arg as Hold }
    : verb === "door" ? { do: "door", door: Number(arg) } : verb === "stance" ? { do: "stance", stance: arg as Fighter["stance"] } : verb === "aid" ? { do: "aid", who: arg! } : verb === "lift" ? { do: "lift", who: arg! } : verb === "drop" ? { do: "drop" } : verb === "haul" ? { do: "haul", who: arg! } : verb === "loose" ? { do: "loose" } : verb === "bind" ? { do: "bind", who: arg! }
    : verb === "away" ? { do: "leave" } : verb === "wait" ? { do: "wait", watch: arg === "watch" } : ["rise", "set", "reload", "hide", "spot", "steady", "lead", "drug", "done"].includes(verb) ? ({ do: verb } as Order) : null;
  if (o) { order(o); after(); }
}
/** The next enemy in sight picked as the target, the likeliest hit first. */
function nextTarget(): void {
  const f = ordered();
  if (!V || !f) return;
  const { g } = V, at = g.field, foes = g.s.fighters.filter((t) => t.team === 1 && !t.down && g.s.known[0][t.id]?.now).map((t) => ({ t, d: hitDMs(f, t) })).sort((a, b) => (b.d ? totalDM(b.d) : -99) - (a.d ? totalDM(a.d) : -99) || metres(at, f.at, a.t.at) - metres(at, f.at, b.t.at));
  if (!foes.length) { V.note = "Nobody in sight."; panels(); return; }
  V.pick = foes[(foes.findIndex((x) => x.t.id === V!.pick) + 1) % foes.length]!.t.id; V.note = "";
  const i = levelAt(fighter(g, V.pick)!.at); if (i !== V.level) V.level = i;
  panels(); draw();
}
/** What they would hit them with: the gun in their hand, if it can be used on them, or a blow. */
function hitWith(f: Fighter, t: Fighter): Weapon { const w = inHand(f), locked = lockedWith(V!.g, f); return w.range && w.damage && (!locked.length || (w.oneHanded && locked.includes(t))) ? w : blowWith(f); }
/** The DMs of whoever's turn it is to hit somebody with what is in their hand, or null if they can't be got at now. */
function hitDMs(f: Fighter, t: Fighter, w = hitWith(f, t)): readonly { label: string; dm: number }[] | null {
  const { g } = V!;
  if (w.range) { const d = shotDMs(g, f, t, w); return typeof d === "string" ? null : [...d.dms, ...spareDMs(g, f)]; }
  return beside(g.field, g.s, f.at, t.at) ? [...blowDMs(g, f, w, t), ...spareDMs(g, f)] : null;
}
/** What each key does on the player's own turn, as the button it stands for; two, where the first may not be there. */
const KEYS: Readonly<Record<string, string[]>> = { n: ["next"], s: ["shoot|single", "strike"], b: ["shoot|burst"], a: ["aim"], t: ["strike"], r: ["reload"], c: ["stance|standing"], x: ["stance|prone"], e: ["done"], v: ["view"] };
const KEY_OF: Readonly<Record<string, string>> = { "shoot|single": "S", "shoot|burst": "B", aim: "A", strike: "T", reload: "R", "stance|standing": "C", "stance|prone": "X", done: "E" };
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && V?.throwing && root.isConnected) { V.throwing = null; V.note = ""; panels(); draw(); return; }
  const does = KEYS[e.key.toLowerCase()];
  if (!V || !does || !root.isConnected || e.ctrlKey || e.altKey || e.metaKey || e.repeat || typing(e)) return;
  if (does[0] === "view" || does[0] === "next") { button(does[0]); panels(); return; }
  if (!ordered() || tooSoon()) return;
  // The button's own word for whether it can be done, and why not.
  const found = does.map((d) => side?.querySelector<HTMLButtonElement>(`button[data-gr="${d}"]`)).filter((b): b is HTMLButtonElement => !!b), b = found.find((x) => !x.disabled) ?? found[0];
  if (b && !b.disabled) button(b.dataset.gr!); else { V.note = b?.title ? `${b.title}.` : does[0] === "shoot|single" ? "Nobody to shoot at." : "Not now."; words(); }
});
/** What there is nobody of ours to hold, or to look after, as those who want it are let come; null if somebody is there. */
function nobodyThere(): string | null {
  const { field, s } = V!.g, ward = fighter(V!.g, s.ward), room = s.goal?.room ?? (ward ? field.squares[under(field, ward.at)]!.room : undefined);
  if (room === undefined || ourOwn(s).some((f) => able(f) && field.squares[under(field, f.at)]!.room === room)) return null;
  const { name } = field.rooms[room]!;
  return s.goal ? `None of ours is in ${name}, the room they are coming for. If a round ends with them in it and nobody of ours there, it is lost.` : `None of ours is with ${ward!.name}, in ${name}.`;
}
/** How it stands, asked before ours are left to fight for themselves (the user's, 27 December 2026): both sides, what we came for, and what ours will do. */
function handOver(): string {
  const { g, real } = V!, s = g.s, ours = ourOwn(s), theirs = s.fighters.filter((f) => f.team === 1 && s.known[0][f.id]), n = (l: readonly Fighter[], k: string) => l.filter((f) => f.down === k).length;
  const list = (...parts: [number, string][]) => parts.filter(([x]) => x).map(([x, w]) => `${x} ${w}`).join(", ") || "none", on = ours.filter((f) => !f.down), hurt = on.filter((f) => f.hurt.STR + f.hurt.DEX + f.hurt.END > 0).length;
  const back = halfDown(s), left = n(ours, "out");
  return [
    `Leave them to it? Round ${s.round}.`,
    `Ours: ${list([on.length, `on their feet${hurt ? ` (${hurt} of them hurt)` : ""}`], [left, "unconscious"], [n(ours, "yielded"), "taken"], [n(ours, "dead"), "dead"], [n(ours, "gone"), "away"])}.\nTheirs, that we have seen: ${list([theirs.filter((f) => !f.down).length, "on their feet"], [n(theirs, "out"), "unconscious"], [n(theirs, "yielded"), "taken"], [n(theirs, "dead"), "dead"], [n(theirs, "gone"), "got away"])}.`,
    real?.stands?.() ?? "",
    `They fight for themselves until you press Give the orders. ${back ? `Half of ours are down, so the rest will make for the way out${left ? `. They pick up ${left === 1 ? "the one" : `whoever they can of the ${left}`} who can't walk only with no enemy in sight` : ""}.`
      : `${s.back ? "They have been called back, and carry on with what they came for." : "They go on with what they came for."}${s.fallBack ? " Once half of ours are down, the rest make for the way out, picking up those they can who can't walk, but only with no enemy in sight." : ""}`}`,
  ].filter(Boolean).join("\n\n");
}
/** Ours called back to the way they came in, or, on our own ship, giving her up. */
function getOff(): void {
  const off = V?.real?.off;
  if (!V || !off || V.g.s.over !== undefined || !confirm(off.ask)) return;
  if (off.back) {
    for (const f of V.g.s.fighters) if (f.team === 0) V.g.s.aims[f.id] = { kind: "leave" };
    V.g.s.back = true; V.auto = true; V.note = "Called back: they make for the way out.";
  } else giveUp(V.g, 0);
  V.turn = "";
  after();
}
/** The most rounds "Skip to the end" plays; hardly any fight gets near it. */
const SKIP = 300;
function picked(what: string, value: string): void {
  const done = what === "nerve" ? order({ do: "nerve", nerve: value as Nerve }) : what === "arm" ? order({ do: "ready", arm: Number(value) }) : true;
  after();
  // Refused, the list goes back to what is in their hand: the panel, no different, isn't drawn again.
  const f = ordered(), list = done || what !== "arm" ? null : side?.querySelector<HTMLSelectElement>("select[data-gr-pick=arm]");
  if (f && list) list.value = String(f.hand);
}

// ---- The panels ----

const NERVES: [Nerve, string][] = [["never", "Never dodge"], ["open", "Dodge when in the open"], ["always", "Always dodge"], ["dive", "Dive behind cover"]];
const HOLDS: [Hold, string, string][] = [["hurt", "Hurt them", "2 and the Effect in damage, armour no help"], ["prone", "Put them down", "Prone on the floor"], ["disarm", "Disarm", "Their weapon knocked away, or taken with an Effect of 6"], ["throw", "Throw", "1D damage and it ends the hold"], ["weapon", "Use what's in hand", "A pistol's or blade's damage"], ["escape", "Break free", "It ends the hold"]];
/** What takes a Minor Action. */
const MINOR: ReadonlySet<string> = new Set(["aim", "reload", "door", "stance", "drug", "hide", "spot", "rise", "set"]);
/** The odds of an attack before they do anything about it, and its DMs on hover. */
const odds = (dms: readonly { label: string; dm: number }[], steady = 1): string => `${Math.round(chance(totalDM(dms), 8) * steady * 100)}%`;
/** What zero gravity does to it, to say: "" where it makes no odds. */
const drift = (f: Fighter, w: Weapon): string => { const p = steadyOdds(V!.g, f, w); return p < 1 ? ` Zero gravity: ${Math.round(p * 100)}% to keep steady, or it misses and sets them spinning.` : ""; };
const working = (dms: readonly { label: string; dm: number }[]): string => `8+ on 2D: ${dms.filter((d) => d.dm).map((d) => `${signed(d.dm)} ${d.label}`).join(", ") || "no DMs"}. They may dodge.`;

/** The ways to take somebody down from where we stand, worked out once for as long as nobody moves. */
let downsFor = "", downsNow: Takedown[] = [];
function downs(): Takedown[] {
  const { g, who } = V!, s = g.s, key = `${s.quiet?.tick}|${s.round}|${who}|${s.fighters.map((f) => `${f.at}${f.down ?? ""}`).join()}`;
  // Not while they are walking: it takes as long as a step does, with several about.
  if (V!.heading !== null) return [];
  if (key !== downsFor) { downsFor = key; downsNow = takedowns(g, who); }
  return downsNow;
}
/** One of theirs taken down, or not: turns begin only if they are still on their feet, or somebody saw. */
function quietly(t: Takedown): void {
  if (!V) return;
  clearTimeout(V.timer); V.heading = null;
  const lines = V.g.s.log.length, name = fighter(V.g, t.at)!.name, no = takeDown(V.g, t);
  V.note = no ?? (V.g.s.quiet ? `${name} is down, and nobody else has noticed.` : ""); V.pick = t.at; V.level = levelAt(fighter(V.g, t.by)!.at); V.eye = t.by;
  seen(V.g.s.log.slice(lines).filter((l) => l.known[0]));
  after();
}
/** The buttons for them, the likeliest for each of theirs first. */
function downButtons(): string {
  const { g } = V!, list = downs(), of = (id: string) => fighter(g, id)!;
  if (!list.length) return "";
  return `<h3>Take down</h3><div class="act-grid">${list.slice(0, 6).map((t, i) => {
    const by = of(t.by), at = of(t.at), arm = by.kit.arms[t.arm], what = t.how === "hold" ? "Grab" : t.how === "shoot" ? "Shoot" : "Strike", w = witnesses(g, t);
    return actButton({ label: `${what} ${esc(badge(at))} ${Math.round(t.odds * 100)}%`, data: `data-gr="take|${i}"`, title: `${by.name}, ${t.how === "hold" ? `getting hold of ${at.name}: they can't call anyone while held` : `with ${(t.how === "shoot" ? weaponOf(arm!.weapon) : blowWith({ ...by, hand: t.arm })).name.toLowerCase()}, to put ${at.name} out of it at once`}${w.length ? `. In sight or hearing of ${w.map((x) => x.name).join(" and ")}` : ""}` }, false, true);
  }).join("")}</div><p class="m">The odds are of putting them down at once, or getting a hold. If it doesn't, they fight, and call the others as soon as they have a turn.${list.some((t) => witnesses(g, t).length) ? ` <span class="bad">Somebody would see or hear it.</span>` : ""}</p>`;
}
/** What to do with a body once somebody has hold of it. */
const dragNote = (name: string): string => `Click where to drag ${name}: at half speed, and out of the others' sight.`;
/** Bodies: to drag, or let go of, for whoever is beside one; and for the rest, the nearest of those ticked sent to take hold of it (the user's, 28 December 2026: "i didnt see options for dragging bodies"). */
function bodies(us: readonly Fighter[]): string {
  const { g, who } = V!, done = new Set<string>(), hands = us.filter((f) => able(f) && goes(f) && !f.drags && !inAir(g.field, f.at));
  const here = us.filter((f) => able(f) && (!who || who.includes(f.id))).sort((a, b) => Number(!!b.drags) - Number(!!a.drags)).map((f) => {
    const b = f.drags ? fighter(g, f.drags) : toDrag(g, f);
    if (!b || done.has(b.id)) return "";
    done.add(b.id);
    return actButton({ label: f.drags ? `Let go of ${esc(badge(b))}` : `Drag ${esc(badge(b))} away`, data: `data-gr="drag|${f.id}"`, title: f.drags ? `${f.name} leaves ${b.name} there` : `${f.name} drags ${b.name} out of sight, at half speed. Any of theirs who finds a body raises the alarm` }, false, true);
  }).join("");
  const far = g.s.fighters.filter((b) => b.team === 1 && b.down && b.down !== "gone" && !done.has(b.id) && V!.known.has(b.at)).flatMap((b) => {
    const by = hands.map((f) => ({ f, m: levelAt(f.at) === levelAt(b.at) ? metres(g.field, f.at, b.at) : 1e6 })).sort((x, y) => x.m - y.m)[0];
    return by ? [{ b, ...by }] : [];
  }).sort((x, y) => x.m - y.m).slice(0, 4).map(({ b, f }) => actButton({ label: `Go and drag ${esc(badge(b))}`, data: `data-gr="fetch|${b.id},${f.id}"`, title: `${f.name} goes to ${b.name}'s body and takes hold of it. Then click where to drag it` }, false, true)).join("");
  return here || far ? `<h3>Bodies</h3><p class="m">Any of theirs who finds one raises the alarm. Drag it where they won't look.</p><div class="act-grid">${here}${far}</div>` : "";
}
/** The ways up and down that ours know of on the level they are on, nearest first: the square at the other end, whether it is down, and from which room. */
function waysOn(at: number): { to: number; down: boolean; room: string; m: number }[] {
  const { g: { field }, known } = V!, level = levelAt(at);
  return field.links.flatMap((l) => ([[l.a, l.b], [l.b, l.a]] as const).filter(([x, y]) => levelAt(x) === level && known.has(x) && known.has(y))
    .map(([x, y]) => ({ to: y, down: (x === l.a) !== !!l.up, room: field.rooms[field.squares[x]!.room]!.name, m: Math.round(metres(field, under(field, at), x)) }))).sort((a, b) => a.m - b.m);
}
/** Whether a way from this level goes towards another one, rather than back the way we came: `to` can be reached from its far end without this level. */
function goesTo(way: { to: number }, at: number, to: number): boolean {
  const seen = new Set([levelAt(way.to)]);
  for (const l of seen) for (const k of V!.g.field.links) for (const [x, y] of [[k.a, k.b], [k.b, k.a]] as const) if (levelAt(x) === l && levelAt(y) !== at) seen.add(levelAt(y));
  return seen.has(to);
}
/** What to do next, in so many words, while nobody knows of us (the user's, 28 December 2026: "dont understand what to do"). */
function nextStep(us: readonly Fighter[]): string {
  const { g, known, who } = V!, { field, s } = g, lead = us.find(goes) ?? us[0];
  if (!lead) return "";
  if (who && !who.length) return "Tick who is to go.";
  if (gotIt(s)) return allHome(g) ? "Done. Slip away with the last button below." : "Now get out with it: Everybody back, below.";
  // One of ours where it is, and one of theirs there too: nobody can pick it up under their nose.
  const by = (f: Fighter) => able(f) && !f.shaken && field.squares[f.at]!.room === s.goal!.room && byFetch(g, f.at);
  const beside1 = s.fetch && !s.fetch.by && s.goal && us.some(by) ? s.fighters.find((f) => f.team === 1 && s.known[0][f.id]?.now && by(f)) : undefined;
  if (beside1) return `${beside1.name} is right by ${s.fetch!.who ? "whoever we came for" : "what we came for"}, so nobody can get to it: take them down quietly, or strike first.`;
  const room = s.goal ? field.rooms[s.goal.room]! : null, at = levelAt(lead.at);
  // Somewhere on another level that nobody has seen: how to get to one.
  if (room && room.level !== at && !field.squares.some((q) => q.room === s.goal!.room && known.has(q.i))) return `${cap(room.name)} isn't on this level. ${waysOn(lead.at).some((x) => goesTo(x, at, room.level)) ? "Take one of the ways to another, marked ▼ and ▲ on the map: the buttons below go by them. " : waysOn(lead.at).length ? "The ways we know of only lead back: look round this level for another. " : "Find a way to another. "}Then click on from there.`;
  return "";
}
/** The panel while nobody has noticed us. */
function quietPanel(): void {
  const { g, who, heading } = V!, s = g.s, us = s.fighters.filter((f) => f.team === 0 && !f.down), foes = s.fighters.filter((f) => f.team === 1 && !f.down && s.known[0][f.id]?.now), belts = us.filter((f) => f.kit.belt && goes(f)), up = belts.some((f) => inAir(g.field, f.at));
  const team = (more: (f: Fighter) => string) => `<ul class="ground-team"><li class="${who ? "" : "on"}"><button type="button" class="small${who ? "" : " due"}" data-gr="who|">Everyone</button>${s.placing || !us.some((f) => stealthDM(g, f) >= 0) || us.every((f) => stealthDM(g, f) >= 0) ? "" : ` <button type="button" class="small" data-gr="hush" title="Those with a Stealth DM of 0 or better">Only the quiet ones</button>`}</li>${us.map((f) => `<li class="${goes(f) ? "on" : ""}"><button type="button" class="tick" role="checkbox" aria-checked="${goes(f)}" aria-label="${esc(f.name)} goes" data-gr="tick|${f.id}">${goes(f) ? "☑" : "☐"}</button><button type="button" class="small${goes(f) ? " due" : ""}" data-gr="who|${f.id}" title="Only ${esc(f.name)}">${badge(f)}</button> ${esc(f.name)} ${kitIcons(f.kit)} <span class="m">${[more(f), inAir(g.field, f.at) ? "in the air" : ""].filter(Boolean).join(" · ")}</span></li>`).join("")}</ul>`;
  const out = s.fighters.filter((f) => f.outside), stealth = (f: Fighter) => `Stealth DM${signed(stealthDM(g, f))}`;
  const lead = us.find(goes) ?? us[0], party = us.filter(goes), them = party.length === us.length ? "Everyone" : party.length === 1 ? party[0]!.name : `The ${party.length} ticked`, hunt = heading !== null || s.placing ? "" : foes.filter((f) => !party.some((x) => beside(g.field, s, x.at, f.at))).slice(0, 3).map((f) => actButton({ label: `Sneak up on ${esc(badge(f))}`, data: `data-gr="stalk|${f.id}"`, title: `${them}, to within reach of ${f.name}` }, false, true)).join(""), ways = !lead || s.placing ? "" : waysOn(lead.at).slice(0, 4).map((w) => actButton({ label: `Go ${w.down ? "down" : "up"}: ${esc(w.room)}, ${w.m} m`, data: `data-gr="way|${w.to}"`, title: `${them} to the way ${w.down ? "down" : "up"} there, and one through it first` }, false, true)).join("");
  const wait = [actButton({ label: "Wait", data: `data-gr="lurk"`, why: heading !== null ? "Stop them first" : null, title: "Everyone stays where they are for a minute while the guards go their rounds, or until something happens" }, false, true),
    s.exits[0] !== null ? actButton({ label: "Everybody back", data: `data-gr="home"`, why: allHome(g) ? "Everyone is by the way in" : null, title: "All of us back to the way in, round whatever guards we know of can see if there is a way" }, false, true) : ""].join("");
  const stop = heading !== null ? actButton({ label: "Stop", data: `data-gr="stop"` }, false, true) : "", lift = belts.length ? actButton({ label: up ? "Belts: come down" : "Belts: go up", data: `data-gr="belts|${up ? "down" : "up"}"` }, false, true) : "";
  // Holding a place: nobody has come for it yet.
  if (s.placing) {
    writeLive(side!, `<h2>Sensors</h2><h3>${esc(V!.title)}</h3><p class="note">They aren't here yet. Pick somebody, and click where they should be. There are no turns until you let them come.</p>
      <p class="note">${esc(V!.aim)}</p>
      <p class="m">Cover with a view of the doors is best, and somebody on each way in. Shut doors hold them up and hide you.</p>
      <h3>Who goes</h3>${team((f) => (f.id === s.ward ? "to be kept safe" : roomOf(g, f.at)))}
      <div class="act-grid">${actButton({ label: "Let them come", data: `data-gr="come"`, title: "Everybody is where they should be" }, false, true)}${stop}${lift}${V!.real?.stuck ? "" : actButton({ label: V!.real?.slip ?? "Leave them to it", data: `data-gr="back"`, title: "They come without us, and the job has failed" }, false, true)}</div>`);
    return;
  }
  const back = waitingBack(g, party.map((f) => f.id));
  writeLive(side!, `<h2>Sensors</h2><h3>${esc(V!.title)}</h3><p class="note">Nobody has noticed us, so there are no turns yet.</p>
    <p class="note">${esc(V!.aim)}</p>
    ${nextStep(us) ? `<p><b>Next:</b> ${esc(nextStep(us))}</p>` : ""}
    ${scanNote()}
    <p class="m">Whoever comes into a guard's sight risks being seen: their Recon against our Stealth, the clumsiest of ours in view rolling for all, and again within ten metres. Keep behind things, and keep the clumsy back. ${wild() ? "Animals don't tell each other." : `Whoever has seen us tells the others ${s.quiet!.radio ? "by radio, all at once" : "by shouting, to thirty metres"}, given a turn to do it.`}</p>${s.quiet!.calls ? `<p class="m">${esc(checksText(s.quiet!))}</p>` : ""}
    <h3>Who moves</h3><p class="m">Tick who sneaks ahead, then click the map where they are to go. Those by the way in who aren't ticked wait out of sight, and join in if the alarm goes; anywhere else they can be seen.</p>${team((f) => `${stealth(f)}${back.includes(f.id) ? " · out of sight" : ""}`)}${out.length ? `<h3>Left outside: ${out.length}</h3><ul class="ground-team">${out.map((f) => `<li class="gone"><b class="mark">${badge(f)}</b> ${esc(f.name)} ${kitIcons(f.kit)} <span class="m">${stealth(f)}</span> <button type="button" class="small swap" data-gr="in|${f.id}">Bring in</button></li>`).join("")}</ul>` : ""}
    ${downButtons()}
    ${bodies(us)}
    <div class="act-grid">${hunt}${ways}${actButton({ label: foes.length ? "Strike first" : "Go in fighting", data: `data-gr="strike"`, title: foes.length ? "Everyone at once, and never mind the noise. An ambush: DM+6 to our Initiative in the first round and DM-6 to theirs" : "No more sneaking: everybody takes turns from here on" }, false, true)}
    ${stop}
    ${wait}
    ${lift}
    ${actButton({ label: V!.real?.slip ?? "Slip back aboard", data: `data-gr="back"`, title: gotIt(s) ? "Away with it done: nobody the wiser" : "Call it off: nobody the wiser", why: (gotIt(s) || V!.real?.laden?.()) && !allHome(g) ? "Everyone back to the way in first" : null }, false, true)}</div>
    ${foes.length ? `<p class="m">In sight: ${foes.map((f) => `${esc(badge(f))} ${esc(f.name)}${s.quiet!.asleep.includes(f.id) ? ", asleep" : ""}`).join("; ")}.</p>` : ""}`);
}

/** The room somebody is in, by name. */
const roomOf = (g: Ground, i: number): string => g.field.rooms[g.field.squares[under(g.field, i)]!.room]!.name;
/** Whether it is animals we are up against. */
const wild = (): boolean => V!.g.s.fighters.some((f) => f.team === 1 && isAnimal(f));
/** Whether ours know every square there is, but for the sky. */
const allKnown = (): boolean => { const { field } = V!.g; return field.squares.every((q) => V!.known.has(q.i) || inAir(field, q.i)); };
/** What the ship's sensors go on telling us, under what we are there for. */
const scanNote = (): string => { const x = V!.g.s.scan; return x || !allKnown() ? `<p class="m">${esc([x ? scanText(x, !!V!.g.field.deep) : "", x?.cameras || (x?.plan === "all" && !V!.g.field.deep) || allKnown() ? "" : "The rest of the plan fills in as our people see it: go up to a door, or just past it, to look beyond."].filter(Boolean).join(" "))}</p>` : ""; };

/** One of somebody's own characteristics as it stands, and what battle dress adds: "8 +6". */
const statText = (f: Fighter, k: "STR" | "DEX" | "END", of = ""): string => { const n = Math.max(0, physNow(f)[k]), b = k === "END" ? 0 : armourOf(f.kit.armour)?.boost?.[k]; return `${n}${of}${b ? `${of ? "," : ""} +${b}` : ""}`; };
function condition(f: Fighter): string {
  return f.down === "dead" ? (isRobot(f) ? "Wrecked" : "Dead") : f.down === "out" ? "Unconscious" : f.outside ? "Left outside" : f.down === "gone" ? "Got away" : f.down === "yielded" ? "Taken" : [f.stunned ? `Stunned, ${plural(f.stunned, "round")}` : "", f.stance === "prone" ? "Prone" : "", f.watch && f.team === 0 ? "On cover" : "", f.hidden ? "Hidden" : "", f.grip ? "Grappling" : "", f.bears ? `Carrying ${fighter(V!.g, f.bears)?.name}` : "", f.spinning ? "Spinning" : "", f.fatigued ? "Fatigued" : "", f.shaken === "routed" ? (isAnimal(f) ? "Driven off" : "Panicking") : f.shaken ? "Shaken" : "", f.team === 1 && V!.g.s.calm?.asleep.includes(f.id) ? "Asleep" : unaware(V!.g.s, f) ? "Hasn't noticed" : ""].filter(Boolean).join(", ");
}
/** Whether there is anything to show of a level: some of it known, or somebody there by the ship's sensors or by the noise. */
function levelKnown(i: number): boolean {
  const { g, known } = V!, { field, s } = g, told = shown(g), rooms = [...told.rooms, ...s.noise[0].map((n) => n.room)];
  return i === V!.level || [...known].some((q) => field.squares[q]!.level === i) || told.people.some((f) => levelAt(f.at) === i) || rooms.some((r) => field.rooms[r]!.level === i);
}
/** The line at the foot of the deck: where going to the square pointed at would leave them, else what just happened. */
function words(): void { if (V) overText.textContent = [V.note, V.hint].filter(Boolean).join(" ") || (deep ? "Drag to move, right-drag to turn, the wheel to zoom" : "Drag to move, the wheel to zoom"); }
function panels(): void {
  if (!V || !side || !status) return;
  // The panel is written afresh at each order: a button the keyboard was on is still the one it is on.
  const el = document.activeElement, at = el instanceof HTMLElement ? [side, bar].find((x) => x.contains(el)) : undefined, { gr, grPick } = at ? (el as HTMLElement).dataset : ({} as DOMStringMap);
  written();
  if (at && (gr || grPick)) at.querySelector<HTMLElement>(gr ? `button[data-gr="${CSS.escape(gr)}"]` : `[data-gr-pick="${CSS.escape(grPick!)}"]`)?.focus({ preventScroll: true });
}
function written(): void {
  if (!V || !side || !status) return;
  unpicked();
  const { g } = V, s = g.s, f = ordered(), levels = g.field.levels;
  writeLive(bar, `${levels.length > 1 ? levels.map((l, i) => !levelKnown(i) ? "" : `<button type="button" class="small${i === V!.level ? " due" : ""}" data-gr="level|${i}">${esc(l)}</button>`).join("") : ""}<button type="button" class="small" data-gr="view" title="${deep ? "The deck from straight above, as a plan" : "The same fight in three dimensions"}">${deep ? "From above" : "3D view"}</button>${deep ? `<button type="button" class="small${closeUps ? " due" : ""}" data-gr="close" aria-pressed="${closeUps}" title="${closeUps ? "The camera goes in behind whoever fires a big shot" : "The camera stays where it is, however big the shot"}">Close-ups</button>` : ""}<button type="button" class="small${keyOpen ? " due" : ""}" data-gr="key">Key</button>`);
  key.hidden = !keyOpen;
  if (keyOpen) writeLive(key, keyHtml());
  words();
  const lines = s.log.filter((l) => l.known[0]);
  writeLive(status, `<div class="combat-log ground-log">${lines.slice(-120).reverse().map((l) => `<div class="cl ${/is dead|goes down/.test(l.text) ? "crit" : ""}"><span class="t">${l.round ? `R${l.round}` : ""}</span><span class="x">${esc(l.text)}${rollText(l)}</span></div>`).join("")}</div>`);
  const team = (t: 0 | 1) => s.fighters.filter((x) => x.team === t);
  // Everybody we can see, in the order they act (Core p73); once it is over, everybody we ever saw.
  const there = turnOrder(s).filter((x) => x.team === 0 || (s.over !== undefined ? s.known[0][x.id] : s.known[0][x.id]?.now)), ours = `<h3>Turn order</h3><ul class="ground-team">${there.map((x) => {
    const c = condition(x), has = x.team === 0 ? `STR ${statText(x, "STR")} DEX ${statText(x, "DEX")} END ${statText(x, "END")}` : x.hand < 0 ? "Nothing in hand" : esc(inHand(x).name), acted = !x.down && s.over === undefined && !unaware(s, x) && hasActed(s, x);
    return `<li class="${x.team ? "them" : ""}${x.down ? " gone" : acted ? " acted" : ""}${x.id === s.now ? " on" : ""}" title="Initiative ${signed(initiative(s, x))}${acted ? ", acted this round" : ""}"><b class="mark">${badge(x)}</b>${deep && bandOf(x) ? `<i class="band" style="background:${bandOf(x)}" title="The colour they wear"></i>` : ""} ${esc(x.name)}${x.team === 0 ? ` ${kitIcons(x.kit)}` : ""} <span class="m">${has}${c ? ` · ${c}` : ""}</span></li>`; }).join("")}</ul>`;
  if (s.quiet && s.over === undefined) { quietPanel(); return; }
  const foot = `<div class="ground-foot">${actButton({ label: V.auto ? "Give the orders" : "Leave them to it", data: `data-gr="auto"`, title: V.auto ? "Take the crew's turns yourself again" : "Our side fights for itself until you take over again" }, true)} ${V.auto ? `${actButton({ label: "Skip to the end", data: `data-gr="skip"`, title: "The rest of it worked out at once, both sides fighting for themselves" }, true)} ` : ""}${V.real ? actButton({ label: V.real.off.label, data: `data-gr="off"` }, true) : actButton({ label: "End the practice", data: `data-gr="leave"` }, true)}</div>`;
  const head = `<h2>Sensors</h2><h3>${esc(V.title)}</h3>${s.over === undefined ? `<p class="note">${esc(V.aim)}</p>${scanNote()}` : ""}`;
  if (s.over !== undefined) {
    const fate = (t: 0 | 1) => { const x = team(t), n = (k: string) => x.filter((y) => y.down === k).length; return `${n("dead")} dead, ${n("out")} out of it, ${n("yielded") ? `${n("yielded")} taken, ` : ""}${n("gone") ? `${n("gone")} got away, ` : ""}${x.filter((y) => !y.down).length} on their feet`; };
    writeLive(side, `${head}<p class="world"><b>${s.over === 0 ? "We won." : s.over === 1 ? "They won." : "Nobody is left standing."}</b> ${plural(s.round, "round")}, ${s.round * 6} seconds.</p><dl><dt>Ours</dt><dd>${fate(0)}</dd><dt>Theirs</dt><dd>${fate(1)}</dd></dl>
      ${V.real ? `<p>${esc(s.over === "nobody" ? "Nobody is left standing on either side. Ours are got back, those who live." : V.real.after(s.over === 0))}</p>${actButton({ label: V.real.home, data: `data-gr="leave"` })}` : `${actButton({ label: "Fight it again", data: `data-gr="again"` })}${actButton({ label: "End the practice", data: `data-gr="leave"` })}<p class="note">Nobody was hurt, and nothing was used up.</p>`}${ours}`);
    return;
  }
  if (!f) { const now = fighter(g, s.now); writeLive(side, `${head}<p class="world">Round ${s.round}. ${V.met && now ? `${esc(now.name)} comes into sight, and ${esc(fighter(g, V.met.by)!.name)} fires from cover.` : now && (now.team === 0 || s.known[0][now.id]?.now) ? `${esc(now.name)}'s turn.` : "The turn of an enemy out of our sight."}</p>${ours}${foot}`); return; }

  const p = physNow(f), w = inHand(f), gun = f.kit.arms[f.hand], a = armourOf(f.kit.armour), locked = lockedWith(g, f), t = fighter(g, V.pick), contact = t && t.team === 1 ? s.known[0][t.id] : undefined;
  const doors = g.field.doors.filter((d) => !d.outer && !s.locked[d.id] && atDoor(g.field, s, d, f.at));
  const no = f.big ? null : "No Significant Action left", few = f.small || f.big ? null : "No actions left", cond = condition(f);
  const acts: string[] = [], b = (label: string, data: string, not: string | null, tip = "") => { const why = not ?? twoHanded(f, data.split("|")[0] as Order["do"]); const title = why === null && f.big && !f.small && MINOR.has(data.split("|")[0]!) ? `${tip ? `${tip.replace(/\.$/, "")}. ` : ""}It takes their Significant Action` : tip; acts.push(actButton({ label: `${label}${KEY_OF[data] ? `<kbd>${KEY_OF[data]}</kbd>` : ""}`, data: `data-gr="${data}"`, why, ...(title ? { title } : {}) }, false, true)); };
  let target = "";
  if (f.spinning) b("Steady themselves", "steady", few);
  else if (f.grip) for (const [h, label, tip] of HOLDS) b(label, `grapple|${h}`, no ?? (h === "disarm" && fighter(g, f.grip)!.hand < 0 ? "Nothing in their hand" : h === "weapon" && !(upClose(f).damage && upClose(f).id !== "unarmed") ? "Nothing in hand to use this close" : h === "weapon" && upClose(f).magazine && !gun?.shots ? "It's empty" : null), tip);
  else {
    if (t && t.team === 1 && contact && !t.down) {
      const d = metres(g.field, f.at, contact.at), close = beside(g.field, s, f.at, t.at) && contact.now, view = line(g.field, s, f.at, contact.at), cover = view && contact.now ? coverAt(g.field, s, f.at, t.at) : null, front = view && contact.now && w.range && !w.traits.blast ? frontOf(g, f, t) : undefined;
      target = `<h3>Target: ${esc(t.name)}<button type="button" class="small" data-gr="next" title="The next enemy in sight">Next<kbd>N</kbd></button></h3><p class="m">${contact.now ? `${g.field.squares[f.at]!.level === g.field.squares[t.at]!.level ? `${d.toFixed(0)} m off${view ? "" : ", out of this one's sight"}` : `On another ${g.field.aboard ? "deck" : "level"}`}${cover ? `, behind ${cover.what}` : ""}. ${front ? `${esc(front.name)} is in front, and takes any shot unless 10+ on 2D. ` : ""}${inHand(t).id === "unarmed" ? "Nothing in hand" : `${esc(inHand(t).name)}`}${t.kit.armour ? `, ${esc(armourOf(t.kit.armour)!.name)}` : ""}${condition(t) ? `. ${condition(t)}` : ""}.` : `Last seen in round ${contact.round}, ${d.toFixed(0)} m off.`}</p>`;
      if (w.range && w.damage) {
        const short = locked.length && !w.oneHanded ? "Too long for close combat" : locked.length && !locked.includes(t) ? "Locked in close combat" : !view ? "No line of sight" : null;
        const lots = ["single", ...(w.traits.auto ? ["burst", "auto"] : [])] as Mode[];
        for (const m of lots) { const shot = contact.now ? shotDMs(g, f, t, w, m) : null, r = shot && typeof shot !== "string" ? { dms: [...shot.dms, ...spareDMs(g, f)] } : shot, empty = w.magazine && gun!.shots < roundsFor(w, m) ? "Not enough rounds" : null, say = m === "single" ? "Shoot" : m === "burst" ? "Burst" : "Full auto";
          b(`${say}${r && typeof r !== "string" && !short ? ` ${odds(r.dms, steadyOdds(g, f, w))}` : ""}`, `shoot|${m}`, no ?? short ?? empty ?? (typeof r === "string" ? r : null), r && typeof r !== "string" ? `${working(r.dms)} ${m === "auto" ? `${w.traits.auto} attacks, ${roundsFor(w, m)} rounds, shared among the enemies in sight within 6 metres of one another, but not those stunned; each ` : ""}${diceText(w.damage)}${m === "burst" ? ` +${w.traits.auto}` : ""} damage and the Effect.${m !== "single" && f.aim?.at === t.id ? " Aiming doesn't count for it." : ""}${w.traits.blast ? ` Everyone within ${w.traits.blast} metres of them is caught, ours too.` : ""}${drift(f, w)}` : "Where they were last seen"); }
        if (!short) b(`Aim${f.aim?.at === t.id ? ` (+${f.aim.n})` : ""}`, "aim", few ?? (!contact.now ? "They can't be seen" : f.aim?.at === t.id && f.aim.n >= 6 ? "As steady as it gets" : null), "DM+1 to the next shot at them, up to +6, as long as nothing else is done");
      }
      if (close) { const x = blowWith(f), dm = [...blowDMs(g, f, x, t), ...spareDMs(g, f)]; b(`Strike ${odds(dm, steadyOdds(g, f, x))}`, "strike", no, `${x.name}. ${working(dm)}${drift(f, x)}`); b("Grapple", "grapple|hold", no, "Opposed Melee (unarmed): hold them, then choose what to do with it"); }
    }
    if (gun && w.magazine) b(`Reload (${f.kit.spare[w.id] ?? 0} spare)`, "reload", few ?? (gun.shots >= w.magazine ? "It's full" : (f.kit.spare[w.id] ?? 0) ? null : `No more ${loadName(w.id)}s`));
    for (const [id, n] of Object.entries(f.kit.grenades)) if (n) b(`${V.throwing === id ? "Throw it: click where" : weaponOf(id).name} (${n})`, `throw|${id}`, locked.length ? "Locked in close combat" : f.big && f.small ? null : "It takes a Significant and a Minor Action", "Everyone within 9 metres in sight of it");
    for (const x of s.fighters) if (x.team === 1 && x.stunned && !x.down && s.known[0][x.id]?.now && beside(g.field, s, f.at, x.at)) b(`Take ${esc(x.name)} prisoner`, `bind|${x.id}`, no, "Stunned: disarmed and tied up, out of the fight");
    for (const x of doors) { const side1 = doors.length > 1 ? doorSide(g.field, x, f.at) : ""; b(`${s.open[x.id] ? "Shut" : "Open"} the door${side1 ? `, ${side1}` : ""}`, `door|${x.id}`, few, side1 ? "As the deck is drawn from above" : ""); }
    const load = borne(g, f);
    if (load) b(`Put ${esc(load.name)} down`, "drop", null, `${bearing(g.field, f, load).kg} kg with all they have on. It leaves one hand free: nothing that takes two${bearing(g.field, f, load).slow ? `, half as far at a time and DM${signed(bearing(g.field, f, load).dm)} to everything` : ""}`);
    else for (const x of s.fighters) if (x.team === 0 && x.down === "out" && (x.at === f.at || beside(g.field, s, f.at, x.at))) { const w = bearing(g.field, f, x); b(`Carry ${esc(x.name)}`, `lift|${x.id}`, no ?? cantBear(g, f, x), `Over a shoulder, ${w.kg} kg with all they have on, one hand left free${w.slow ? `. More than three times what they can carry: half as far at a time, and DM${signed(w.dm)} to everything` : ""}`); }
    // A body only matters while some of theirs haven't noticed.
    if (f.drags) b(`Let go of ${esc(badge(fighter(g, f.drags)!))}`, "loose", null, "It costs nothing. So does attacking, which lets go too");
    else if (s.calm?.unaware?.some((id) => !fighter(g, id)!.down)) { const x = toDrag(g, f); if (x) b(`Drag ${esc(badge(x))} away`, `haul|${x.id}`, few ?? (load ? "They are carrying somebody" : locked.length ? "Locked in close combat" : null), `Take hold of ${x.name}, then walk at half speed. Any of the others who finds a body raises the alarm`); }
    const aid = f.kit.medikit ? s.fighters.filter((x) => x.team === 0 && x.fresh && !x.aided && x.down !== "dead" && x.down !== "gone" && s.round - x.fresh.round <= 10 && (x === f || x.at === f.at || beside(g.field, s, f.at, x.at))) : [];
    for (const x of aid) b(`First aid for ${x === f ? "themselves" : esc(x.name)} ${odds(firstAidDMs(g, f))}`, `aid|${x.id}`, no, "Medic with EDU: the Effect in points, within a minute of the wound, once");
    for (const [st, label] of [["standing", "Stand"], ["prone", "Lie down"]] as const) if ((st === "prone") !== (f.stance === "prone") && !inAir(g.field, f.at)) b(label, `stance|${st}`, few ?? (f.bears && st === "prone" ? "Not with somebody over a shoulder" : null));
    if (f.kit.drugs) b("Take combat drugs", "drug", few ?? (f.dosed !== undefined ? "They have already" : null), "In three rounds, for ten minutes: DM+4 to Initiative, a Reaction each round for nothing and 2 off all damage. Then they are fatigued");
    b("Hide", "hide", few ?? (locked.length ? "Locked in close combat" : f.hidden ? "They are" : !coverNear(g.field, f.at) ? "Nothing to hide behind" : null), "Out of sight behind cover, as long as they don't attack or move");
    b("Look for anyone hiding", "spot", few, "Recon against their Stealth");
    b(`Give orders${s.orders[0] ? ` (${s.orders[0]} left)` : ""}`, "lead", no, `${Math.round(chance(totalDM(leadDMs(g, f)), 9) * 100)}% to do some good. Leadership: its Effect in DM+1s for the others' attacks, or DM-1s against us if it goes badly`);
    const ending = f.waited ? "The round is ending" : null;
    b("Wait", "wait|", ending, "Last in the round, with whatever actions they have left"); b("Cover", "wait|watch", !f.big ? "No Significant Action left" : !w.range ? "No gun in hand" : w.magazine && !gun?.shots ? "It's empty" : null, "Ends their turn. Until their next one, they fire at the first enemy to come into sight");
  }
  const free = !f.grip && !f.spinning;
  if (free && s.exits[0] !== null && (f.at === s.exits[0] || beside(g.field, s, f.at, s.exits[0]))) b(g.field.squares.some((q) => isShip(g.field, q.i)) ? "Back aboard our ship" : g.field.rooms.some((r) => r.kind === "bridge") ? "Leave the ship" : "Leave by the way in", "away", few, "Out by the way we came in, and out of the fight");
  if (free && f.kit.belt) { const up = !inAir(g.field, f.at), to = overOrUnder(g, f, up); if (g.field.sky) b(up ? "Up on the grav belt" : "Come down", up ? "rise" : "set", few ?? (typeof to === "string" ? to : null), up ? "Fifteen metres up: 55 metres to a Minor Action, over anything; nothing on the ground is cover from there, and there is none there. The faster either flies, the harder both are to hit" : to === under(g.field, f.at) ? "Down on the ground under them" : "Down on the nearest open ground, by the way in if they are over a roof"); }
  b("End turn", "done", null);
  writeLive(side, `${head}<p class="world"><b>${badge(f)} ${esc(f.name)}</b> <span class="m">Round ${s.round}</span></p>
    ${s.calm ? `<p class="note">${s.fighters.some((x) => x.team === 1 && !x.down && !unaware(s, x)) ? "The others haven't noticed." : "None of them has noticed us."} ${wild() ? "Animals don't tell each other: only what they see and hear for themselves rouses them." : `${s.calm.radio ? "Whoever has can tell them all by radio" : "Whoever has can shout to those within thirty metres"}, given a turn; held in a grapple they can't.`} ${w.range && !hushed(gun) ? "A shot from this gun would tell everyone." : "Keep it quiet: only those close by would hear."}</p>` : ""}
    <p class="ground-left">${f.big ? `<b>1 Significant Action</b> and ${plural(f.small, "Minor Action")}` : `<b>${plural(f.small, "Minor Action")}</b>`}${f.stride >= 1.5 ? `, ${f.stride.toFixed(1)} m left to walk` : ""}</p>
    ${V.throwing ? `<p class="soon">${esc(V.note || "Click a dotted square to throw it there.")}</p>` : f.stance === "prone" ? `<p class="soon">Lying down: they crawl, a quarter of the walk to an action. Stand up to go further.</p>` : ""}
    <dl><dt>STR, DEX, END</dt><dd>${(["STR", "DEX", "END"] as const).map((k) => statText(f, k, p[k] < f.chars[k] ? ` of ${f.chars[k]}` : "")).join(", ")}</dd><dt>Armour</dt><dd>${a ? `${esc(a.name)} (+${a.protection})` : "None"}</dd>
      ${cond ? `<dt>Now</dt><dd>${cond}</dd>` : ""}${f.tired ? `<dt>Reactions</dt><dd>DM${signed(-f.tired)} this turn</dd>` : ""}</dl>
    <label class="row" title="Something else in hand takes a Minor Action, or the Significant one if that is all they have left. Bare hands, or claws, take none.">In hand <select data-gr-pick="arm">${f.kit.arms.map((c, i) => { const x = weaponOf(c.weapon); return `<option value="${i}"${i === f.hand ? " selected" : ""}>${esc(x.name)}${x.magazine ? `, ${c.shots} of ${x.magazine}` : ""}</option>`; }).join("")}<option value="-1"${f.hand < 0 ? " selected" : ""}>${f.built ? esc(bareOf(f).name) : "Bare hands"}</option></select></label>
    <label class="row" title="Bullets and blows alike. Each attack dodged is DM-1 on whatever they do next (Core p75), and on dodging again.">Attacked <select data-gr-pick="nerve">${NERVES.map(([v, l]) => `<option value="${v}"${v === f.nerve ? " selected" : ""}>${l}</option>`).join("")}</select></label>
    ${target}<div class="act-grid">${acts.join("")}</div>${ours}${foot}`);
}

// ---- The deck ----

const C = { lit: "#24506f", dark: "#070f18", goal: "#ffd23f", noise: "#ff4d4d", step: "#b8ff5c", tall: "#8d99a5", low: "#b9793a", furniture: "#c79be8", smoke: "rgba(235, 240, 245, 0.55)", gas: "rgba(150, 255, 170, 0.45)",
  locked: "#ff6b6b", iris: "#7dffb0", door: "#ffc96b", ours: "#5fd4ff", theirs: "#ff8a7a", turn: "#ffffff", target: "#ffc96b" } as const;
type Tile = "blip" | "busy" | "rock" | "crag" | "hull" | "step" | "far" | "goal" | "noise" | "tall" | "low" | "furniture" | "smoke" | "gas";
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
  else if (what === "blip") drawBlip(c, x + 0.5 * k, y + 0.5 * k, 0.36 * k, C.theirs);
  // Somebody in this room: the trace of a mind at work.
  else if (what === "busy") { c.strokeStyle = C.theirs; c.globalAlpha = 0.6; line(0.08, 0.5, 0.3, 0.5, 0.42, 0.2, 0.58, 0.8, 0.7, 0.5, 0.92, 0.5); }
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
  if (!url) { const c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true })!; c.width = c.height = 40; x.fillStyle = floor; x.fillRect(0, 0, 40, 40); tile(x, what, 0, 0, 40); icons.set(what, url = c.toDataURL()); }
  return `<img alt="" src="${url}">`;
}
/** The key's width on the screen, px: the deck is fitted beside it. */
const KEY_WIDTH = 226;
/** What it takes off the deck: nothing in a window too narrow to spare it. */
const keyWide = (): number => (keyOpen && canvas.clientWidth >= 520 ? KEY_WIDTH : 0);
/** What everything on the deck means, in its own colours. */
function keyHtml(): string {
  const disc = (fill: string, text: string, more = "") => `<i class="disc" style="background:${fill};${more}">${text}</i>`, sq = (fill: string) => `<i class="sq" style="background:${fill}"></i>`, door = (fill: string) => `<i class="door" style="background:${fill}"></i>`;
  const scan = V!.g.s.scan, stands = new Set(V!.g.field.squares.flatMap((q) => (q.thing ? [tileOf(q.thing)] : [])));
  const rows: [string, string][] = [[disc(C.ours, "1"), "Ours, by number"], [disc(C.ours, "1", `box-shadow:0 0 0 2px #02060c, 0 0 0 4px ${C.turn}`), "Whose turn it is"], ...(deep ? [] : [[`<i class="disc low" style="background:${C.ours}">1</i>`, "Lying down"]] as [string, string][]), [disc(C.theirs, "P2"), "An enemy in sight"], [disc(C.theirs, "P2", `box-shadow:0 0 0 2px #02060c, 0 0 0 4px ${C.target}`), "The target"],
    ...(scan && (scan.cameras || scan.open || scan.minds === "each") ? [[icon("blip", C.dark), scan.cameras ? "Somebody on our cameras" : "Somebody the ship's sensors show"]] as [string, string][] : []), ...(scan?.minds === "rooms" ? [[icon("busy", C.dark), "Somebody in there, by the ship's sensors"]] as [string, string][] : []),
    [disc("transparent", "?", `border:1px dashed ${C.theirs};color:${C.theirs}`), "Where one was last seen"], [disc("#a5807a", "P2"), "Stunned: can be taken prisoner"], [disc(C.ours, "×", "opacity:0.4"), "Out of the fight"],
    ...(deep ? [] : [[sq(C.lit), "In our sight now"], [sq(C.dark), "Known, out of our sight"]] as [string, string][]), [icon("step", C.lit), "Walk there and still attack"], [icon("far", C.lit), "Walk there, with no attack after"], [icon("goal", C.dark), "The objective"], [icon("noise", C.dark), "Shooting heard there"],
    // What can be seen for itself in 3D needs no key there.
    ...(deep ? [] : [[icon("tall", C.dark), "Tall things: block way and view"], [icon("low", C.dark), "Low things: cover, block the way"], [icon("furniture", C.dark), "Furniture: cover, slow going"], [icon("smoke", C.lit), "Smoke"], [icon("gas", C.lit), "Gas"]] as [string, string][]),
    ...(!deep && stands.has("rock") ? [[icon("rock", C.lit), "Rock: cover, blocks the way"], [icon("crag", C.lit), "Crag: blocks way and view"]] as [string, string][] : []), ...(!deep && stands.has("hull") ? [[icon("hull", C.lit), "Our ship"]] as [string, string][] : []),
    ...(!deep && V!.g.field.sky ? [[disc(C.ours, "1", "box-shadow:0 5px 0 -1px rgba(0, 0, 0, 0.6), 0 0 0 1px #fff"), "In the air"]] as [string, string][] : []),
    [door(C.door), "Door"], [door(C.iris), "Iris valve"], [`<i style="color:${C.locked}">╫</i>`, "Locked"], ...(deep ? [] : [[`<i class="door open" style="border-color:${C.door}"></i>`, "Open"]] as [string, string][]), [`<i class="lift" style="color:${C.iris}">▲▼</i>`, "Lift or ladder"], [`<i><kbd>N</kbd></i>`, "Next target. The other keys are on their buttons"]];
  return rows.map(([a, b]) => `<li>${a}<span>${b}</span></li>`).join("");
}
/** Which side of somebody a door is, on the plan. */
function doorSide(f: Field, d: Field["doors"][number], at: number): string {
  // In the doorway, the way through it; beside it, the way to it.
  const p = d.between.find((x) => x.includes(at)), a = f.squares[at]!, b = f.squares[p ? (p[0] === at ? p[1] : p[0]) : d.between.flat().sort((x, y) => metres(f, at, x) - metres(f, at, y))[0]!];
  return !b ? "" : b.x < a.x ? "left" : b.x > a.x ? "right" : b.y < a.y ? "top" : "bottom";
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

/** The most a square is drawn across before zooming in, px: a deck of a few squares isn't blown up to fill the page. */
const BIGGEST = 60;
interface Shape { x: number; y: number; k: number }
/** Where the level sits on the canvas: its corner and a square's size. */
function shape(f: Field, level: number): Shape {
  const W = canvas.clientWidth - keyWide(), H = canvas.clientHeight, m = f.squares.filter((s) => s.level === level);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of m) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x + 1); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y + 1); }
  const k = Math.max(3, Math.min((W - 40) / (x1 - x0), (H - 62) / (y1 - y0), BIGGEST)) * V!.zoom;
  return { k, x: W / 2 - ((x0 + x1) / 2) * k + V!.dx, y: H / 2 + 13 - ((y0 + y1) / 2) * k + V!.dy };
}
/** What a disc says: our people by their number in the list, the enemy by initial and number ("P2"). */
const badge = (f: Fighter): string => (f.team === 0 ? String(V!.g.s.fighters.indexOf(f) + 1) : `${f.name.split(/\s+/).filter((x) => !/^\d+$/.test(x)).map((x) => x[0] ?? "").join("").slice(0, 2).toUpperCase()}${/\d+$/.exec(f.name)?.[0] ?? ""}`);

/** The colour one of ours wears over their armour in the 3D view. */
const bandOf = (f: Fighter): string | undefined => (f.team === 0 && f.kit.armour ? BANDS[V!.g.s.fighters.indexOf(f) % BANDS.length] : undefined);

/** What our side can see now: everything once it is over. */
function inSight(): Set<number> {
  const { field, s } = V!.g, from = s.fighters.filter((f) => f.team === 0 && able(f)).map((f) => f.at);
  // Kept while nobody has moved and no door has: a big place takes 75 ms to look over, and it is drawn at every square the pointer crosses.
  const key = `${s.over ?? ""}|${from.join()}|${Object.keys(s.open).filter((d) => s.open[Number(d)]).join()}`;
  if (looked.field !== field || looked.key !== key) looked = { field, key, lit: s.over !== undefined ? new Set(field.squares.map((x) => x.i)) : seenFrom(field, s, from) };
  return looked.lit;
}
let looked: { field: unknown; key: string; lit: Set<number> } = { field: null, key: "", lit: new Set() };
/** What is written by one of theirs who knows nothing of us. */
const dozing = (t: Fighter): string | undefined => { const { s } = V!.g, q = s.quiet ?? s.calm; return q?.asleep.includes(t.id) ? "Asleep" : unaware(s, t) ? "Unaware" : undefined; };
/** Everybody to draw, the fallen first so the rest are over them. */
function marks(lit: ReadonlySet<number>): Mark[] {
  const { s } = V!.g, over = s.over !== undefined, out: Mark[] = [], turn = ordered(), told = new Set(shown(V!.g).people), met = V!.met;
  for (const t of s.fighters) if (t.down && t.down !== "gone" && (t.team === 0 || s.known[0][t.id] || over)) out.push({ f: t, at: t.team === 0 || over ? t.at : s.known[0][t.id]!.at, fill: t.team === 0 ? C.ours : C.theirs, text: "\u00d7", gone: true });
  for (const t of s.fighters) {
    if (t.down) continue;
    const c = s.known[0][t.id], ring = (t.id === s.now && t.team === 0) || t.id === met?.by ? C.turn : t.id === met?.id ? C.target : t.id === V!.pick || V!.shows.some((x) => x.f === t) ? C.target : undefined, how = { f: t, text: badge(t), low: t.stance === "prone", ...(ring ? { ring } : {}) };
    if (t.team === 0) out.push({ ...how, at: t.at, fill: t.stunned ? "#7a93a5" : C.ours, name: t.name.split(/\s+/)[0]!, ...(bandOf(t) ? { band: bandOf(t)! } : {}) });
    else if (t.id === met?.id) out.push({ ...how, at: met.at, fill: C.theirs });
    else if (c?.now || over) { const w = c?.now && turn && hitWith(turn, t), d = w ? hitDMs(turn!, t, w) : null; out.push({ ...how, at: t.at, fill: t.stunned ? "#a5807a" : C.theirs, ...(d ? { odds: odds(d, steadyOdds(V!.g, turn!, w as Weapon)) } : {}), ...(!over && (t.stunned || dozing(t)) ? { name: t.stunned ? "Stunned" : dozing(t)! } : {}) }); }
    else if (told.has(t)) out.push({ ...how, at: t.at, fill: C.theirs, text: "", hollow: true, blip: true, ...(s.scan!.minds === "each" && dozing(t) === "Asleep" ? { name: "Asleep" } : {}) });
    else if (c && !lit.has(c.at)) out.push({ ...how, at: c.at, fill: C.theirs, text: "?", hollow: true });
  }
  // Whoever is held there, until we get to them.
  const held = s.fetch?.by || s.fetch?.lost ? undefined : s.fetch?.who;
  if (held && !s.fighters.includes(held) && V!.known.has(held.at)) out.push({ f: held, at: held.at, fill: C.ours, text: "!", hollow: true, name: held.name });
  return out;
}
/** The floor of the level: what is in sight, what they are after, shots heard, and how far whoever's turn it is can walk. */
function floor(ctx: CanvasRenderingContext2D, q: Shape, lit: ReadonlySet<number>): void {
  const { g, level, known } = V!, { field, s } = g, k = q.k, X = (x: number) => q.x + x * k, Y = (y: number) => q.y + y * k, here = field.squares.filter((x) => x.level === level && known.has(x.i)), f = ordered();
  /** A sign over what we know of a room out of sight, or one of them where it is if we know nothing of it. */
  const over = (room: number, what: Tile, some: (c: Field["squares"][number]) => boolean = () => true) => {
    const all = field.rooms[room]!.squares.map((i) => field.squares[i]!).filter((c) => c.level === level), mine = all.filter((c) => known.has(c.i));
    for (const c of mine.length ? mine.filter((c) => !lit.has(c.i) && some(c)) : all.slice(all.length >> 1, (all.length >> 1) + 1)) tile(ctx, what, X(c.x), Y(c.y), k);
  };
  for (const c of here) {
    const look = deep ? floorOf(V!.rooms.has(c.room) ? field.rooms[c.room]!.kind : "", !!field.rooms[c.room]!.open) : null, out = look?.rough;
    ctx.fillStyle = look ? (lit.has(c.i) ? look.lit : look.dark) : lit.has(c.i) ? C.lit : C.dark; ctx.fillRect(X(c.x), Y(c.y), k + 0.5, k + 0.5);
    // Close to, the deck's plates; out of doors, dust and pebbles.
    if (!deep) continue;
    if (out) for (let n = 0; n < 9; n++) { const u = (t: string) => mixedUnit(`${c.i}|${n}|${t}`); ctx.fillStyle = u("c") < 0.5 ? "rgba(0, 0, 0, 0.13)" : "rgba(255, 240, 215, 0.1)"; ctx.beginPath(); ctx.arc(X(c.x + u("x")), Y(c.y + u("y")), k * (0.02 + 0.09 * u("r") ** 3), 0, 7); ctx.fill(); }
    else { ctx.strokeStyle = "rgba(0, 0, 0, 0.35)"; ctx.lineWidth = 1; ctx.strokeRect(X(c.x) + 0.5, Y(c.y) + 0.5, k, k); ctx.strokeStyle = "rgba(200, 230, 255, 0.07)"; ctx.strokeRect(X(c.x) + 2.5, Y(c.y) + 2.5, k - 4, k - 4); }
  }
  const now = performance.now();
  for (const x of V!.scars) if (x.level === level && x.at <= now && !(deep && x.wall)) drawScar(ctx, x, X, Y, k, field);
  // What they are after.
  if (gotIt(s) && s.exits[0] !== null) { const o = field.squares[s.exits[0]]!; if (o.level === level) for (const c of here) if (Math.hypot(c.x - o.x, c.y - o.y) < 2) tile(ctx, "goal", X(c.x), Y(c.y), k); }
  if (s.goal) for (const c of here) if (c.room === s.goal.room && byFetch(g, c.i)) tile(ctx, "goal", X(c.x), Y(c.y), k);
  // The rooms the ship's sensors have somebody in.
  if (s.over === undefined) for (const r of shown(g).rooms) over(r, "busy", (c) => !c.thing && (c.x + 2 * c.y) % 4 === 0);
  // Shots heard: the room they came from.
  for (const n of s.noise[0]) if (n.round >= s.round - 1) over(n.room, "noise");
  // Where a grenade in hand can be thrown.
  if (f && V!.throwing) { ctx.globalAlpha = deep ? 0.6 : 1; for (const c of here) if (known.has(c.i) && !c.thing && !noThrow(f, c.i)) tile(ctx, "step", X(c.x), Y(c.y), k); ctx.globalAlpha = 1; }
  // How far they can walk: with their Significant Action still to come, so that they can attack from there, and with all they have left (the user's, 28 December 2026).
  if (f && levelAt(f.at) === level && !V!.throwing && !f.grip) {
    const pace = strideOf(g, f), acts = f.small + (f.big ? 2 : 0), reach = (n: number) => (f.stride + pace * n) / (f.stance === "prone" ? 4 : 1), one = f.big ? reach(f.small) : 0, most = reach(acts);
    const foes = new Set([...barred(g, f), ...V!.dark]), friends = new Set(s.fighters.filter((e) => e.team === 0 && !e.down).map((e) => e.at));
    for (const [i, c] of waysFrom(field, s, f.at, { most, shut: foes, through: true }).cost) { const o = field.squares[under(field, i)]!; if (o.level !== level || friends.has(i) || !known.has(o.i)) continue; if (o.thing) continue; ctx.globalAlpha = deep ? 0.6 : 1; tile(ctx, c <= one + 1e-9 ? "step" : "far", X(o.x), Y(o.y), k); ctx.globalAlpha = 1; }
  }
}
/** The rooms' names, once somebody of ours has seen into them, and the ways up and down. */
function names(ctx: CanvasRenderingContext2D, q: Shape): void {
  const { known } = V!, { field } = V!.g, k = q.k, X = (x: number) => q.x + x * k, Y = (y: number) => q.y + y * k;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineCap = ctx.lineJoin = "round";
  for (const r of V!.rooms) nameRoom(ctx, field, field.rooms[r]!.name, field.rooms[r]!.squares.filter((i) => known.has(i) && (field.aboard || !isShip(field, i))), k, X, Y);
  if (!field.aboard) nameRoom(ctx, field, "our ship", field.squares.filter((s) => isShip(field, s.i)).map((s) => s.i), k, X, Y);
  for (const l of field.links) for (const i of [l.a, l.b]) { const c = field.squares[i]!; if (c.level !== V!.level || !known.has(i)) continue; ctx.fillStyle = C.iris; ctx.font = `600 ${Math.max(14, k * 0.9)}px Segoe UI, sans-serif`; ctx.fillText((l.a === i) === !!l.up ? "\u25b2" : "\u25bc", X(c.x + 0.5), Y(c.y + 0.5)); }
}

/** How long a new round is announced for, ms (the user's, 30 December 2026). */
const ROUND_SHOWN = 3000;
let roundTimer = 0;
/** A new round popped up over the map (the user's, 31 December 2026: "too easy to miss" anywhere else); nothing while sneaking, or once it is over. */
function announce(): void {
  const { s } = V!.g, round = s.quiet || s.over !== undefined ? 0 : s.round;
  if (round === V!.told) return;
  V!.told = round;
  clearTimeout(roundTimer);
  roundText.hidden = !round;
  if (!round) return;
  roundText.textContent = `Round ${round}`;
  roundTimer = window.setTimeout(() => { roundText.hidden = true; }, ROUND_SHOWN);
}
function draw(): void {
  if (!V || !root.isConnected) return;
  announce();
  const { g, known } = V, { field, s } = g, level = V.level, lit = inSight(), t = three();
  chart(lit); doorsSeen(lit);
  plan();
  if (t) { const now = performance.now(); t.show({ key: g, field, s, open: V.ajar, level, lit, known: V.known, people: marks(lit), eye: V.eye ?? (s.quiet ? s.fighters.find((f) => f.team === 0)?.id ?? null : null), trace: V.trace, pits: V.scars.filter((x) => x.wall && x.level === level && x.at <= now), paint: (c, q) => { floor(c, q, lit); names(c, q); } }); t.aimed(grenadeOver()); zoomShown(); return; }
  zoomShown();
  if (!canvas.clientWidth) return;
  const dpr = devicePixelRatio, w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  const q = shape(field, level), k = q.k, X = (x: number) => q.x + x * k, Y = (y: number) => q.y + y * k, here = field.squares.filter((x) => x.level === level && known.has(x.i));
  floor(ctx, q, lit);
  for (const c of here) {
    if (!c.thing) continue;
    ctx.globalAlpha = lit.has(c.i) ? 1 : 0.5;
    tile(ctx, tileOf(c.thing), X(c.x), Y(c.y), k);
    ctx.globalAlpha = 1;
  }
  for (const c of s.clouds) for (const x of here) if (inCloud(g, c, x.i)) tile(ctx, c.kind === "smoke" ? "smoke" : "gas", X(x.x), Y(x.y), k);
  // Where a grenade in hand would reach, thrown at the square pointed at.
  ctx.fillStyle = "rgba(255, 140, 60, 0.32)";
  for (const i of grenadeOver()) { const x = field.squares[i]!; ctx.fillRect(X(x.x), Y(x.y), k, k); }
  // Walls, and doors, drawn over the walls they meet.
  const stroke = (x0: number, y0: number, x1: number, y1: number) => { ctx.beginPath(); ctx.moveTo(X(x0), Y(y0)); ctx.lineTo(X(x1), Y(y1)); ctx.stroke(); };
  ctx.lineCap = "round";
  for (const { x0, y0, x1, y1, what: e, a, b } of edgesOn(field, level)) {
    if (!known.has(a) && !known.has(b)) continue;
    if (e === WALL) { ctx.strokeStyle = "#8fb4cc"; ctx.lineWidth = Math.max(1.5, k * 0.09); stroke(x0, y0, x1, y1); continue; }
    const d = field.doors[e]!, open = !!V.ajar[e];
    ctx.strokeStyle = s.locked[e] ? C.locked : d.iris ? C.iris : C.door; ctx.lineWidth = Math.max(2.5, k * 0.17);
    if (open) { stroke(x0, y0, x0 + (x1 - x0) * 0.14, y0 + (y1 - y0) * 0.14); stroke(x1 - (x1 - x0) * 0.14, y1 - (y1 - y0) * 0.14, x1, y1); } else stroke(x0 + (x1 - x0) * 0.08, y0 + (y1 - y0) * 0.08, x1 - (x1 - x0) * 0.08, y1 - (y1 - y0) * 0.08);
    // Barred across, for whoever can't tell its colour.
    if (s.locked[e]) { const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, ax = (y1 - y0) * 0.22, ay = (x1 - x0) * 0.22; for (const o of [-0.13, 0.13]) stroke(mx - ax + (x1 - x0) * o, my - ay + (y1 - y0) * o, mx + ax + (x1 - x0) * o, my + ay + (y1 - y0) * o); }
  }
  names(ctx, q);
  for (const o of marks(lit)) {
    const c = field.squares[o.at]!, air = inAir(field, o.at); if (levelAt(o.at) !== level) continue;
    const x = X(c.x + 0.5), y = Y(c.y + 0.5) - lifted(field, o.at) * k, r = Math.max(5, k * 0.42);
    // Lying down: long and low, where the rest are round (the user's, 28 December 2026).
    const body = (more: number) => { ctx.beginPath(); if (o.low) ctx.roundRect(x - r * 1.3 - more, y - r * 0.62 - more, (r * 1.3 + more) * 2, (r * 0.62 + more) * 2, r * 0.62 + more); else ctx.arc(x, y, r + more, 0, 7); };
    // Up on a grav belt: raised, with a shadow on the ground.
    if (air) { ctx.fillStyle = "rgba(0, 0, 0, 0.55)"; ctx.beginPath(); ctx.ellipse(x, Y(c.y + 0.75), r * 0.9, r * 0.45, 0, 0, 7); ctx.fill(); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r + 1, 0, 7); ctx.stroke(); }
    if (o.blip) drawBlip(ctx, x, y, Math.max(8, r), o.fill);
    body(0);
    if (o.blip) { /* drawn */ } else if (o.hollow) { ctx.setLineDash([3, 3]); ctx.strokeStyle = o.fill; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); } else { ctx.globalAlpha = o.gone ? 0.35 : 1; ctx.fillStyle = o.fill; ctx.fill(); ctx.globalAlpha = 1; }
    if (o.ring) { ctx.strokeStyle = o.ring; ctx.lineWidth = 2; body(3); ctx.stroke(); }
    ctx.fillStyle = o.hollow ? o.fill : "#02060c"; ctx.font = `700 ${Math.max(7, r * (o.text.length > 2 ? 0.75 : 0.95))}px Segoe UI, sans-serif`; ctx.fillText(o.text, x, y + 0.5);
    const said = o.f.team === 1 || o.hollow ? o.name : o.f.stunned && !o.gone ? "Stunned" : undefined;
    if (said) { ctx.font = "600 11px Segoe UI, sans-serif"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(2, 6, 12, 0.9)"; ctx.fillStyle = "#cfe6f5"; ctx.strokeText(said, x, y + r + 8); ctx.fillText(said, x, y + r + 8); }
    if (o.odds) { ctx.font = "700 11px Segoe UI, sans-serif"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(2, 6, 12, 0.9)"; ctx.fillStyle = "#ffe2a8"; ctx.strokeText(o.odds, x, y - r - 8); ctx.fillText(o.odds, x, y - r - 8); }
  }
  if (V.trace) drawTrace(ctx, V.trace, k, (i) => { const c = field.squares[i]!; return levelAt(i) === level ? [X(c.x + 0.5), Y(c.y + 0.5 - lifted(field, i))] : null; });
}

/** Why the grenade in hand can't be thrown to a square, or null. */
function noThrow(f: Fighter, i: number): string | null {
  const { g: { field, s }, throwing } = V!;
  return !line(field, s, f.at, i) ? `${f.name} can't see that square, so can't throw there.` : metres(field, f.at, i) > weaponOf(throwing!).range * 4 ? "That is too far to throw." : null;
}
/** The squares we know that a grenade in hand would reach, thrown at the square pointed at. */
function grenadeOver(): number[] {
  if (!V?.throwing || V.hover < 0 || !ordered()) return [];
  const { g, hover, known } = V, w = weaponOf(V.throwing);
  return g.field.squares.filter((x) => known.has(x.i) && inBlast(g, hover, x.i, w)).map((x) => x.i);
}
/** The pointer over another square. */
function hovering(i: number): void {
  if (!V || i === V.hover) return;
  V.hover = i;
  // Once a frame, however many squares it has crossed: a big place takes a while to look over.
  asked ||= requestAnimationFrame(() => {
    asked = 0;
    if (!V) return;
    const t = three();
    if (t) { plan(); t.trace(V.trace); t.aimed(grenadeOver()); } else draw();
    words();
  });
}
let asked = 0;
/** The square of the ground somebody is marked on, by what ours have seen; none where the ship's sensors show them somewhere else now. */
function markedAt(x: Fighter): number | undefined {
  const { g } = V!, c = g.s.known[0][x.id], at = x.team === 0 ? x.at : c && (c.now || !shown(g).people.includes(x)) ? c.at : undefined;
  // Last seen on a square ours can see now, and not there: nothing is drawn (marks), so nobody is there to pick.
  return at === undefined || (x.team !== 0 && !c?.now && inSight().has(at)) ? undefined : under(g.field, at);
}
/** What going to the square pointed at would be for whoever's turn it is: the way, the actions, and who could see them there. */
function plan(): void {
  const v = V!, f = ordered(), { field, s } = v.g, i = v.hover, q = i >= 0 ? field.squares[i] : undefined;
  v.trace = null; v.hint = ""; v.shows = [];
  if (f && q && v.throwing && !s.quiet) {
    const w = weaponOf(v.throwing), far = metres(field, f.at, i) > w.range * 4, caught = s.fighters.filter((x) => !x.down && (x.team === 0 || s.known[0][x.id]?.now) && inBlast(v.g, i, x.at, w)), of = (t: 0 | 1) => caught.filter((x) => x.team === t).map(badge).join(", ");
    v.hint = !line(field, s, f.at, i) ? "No line of sight there." : far ? "Too far to throw." : `${odds([...throwDMs(v.g, f, w, i), ...spareDMs(v.g, f)], steadyOdds(v.g, f, w))} to land it there.${of(1) ? ` In reach of it: ${of(1)}.` : ""}${of(0) ? ` Ours in reach of it: ${of(0)}!` : ""}`;
    return;
  }
  if (q && s.quiet && !s.placing && v.heading === null && !v.dark.has(i)) {
    // Who would be seen from beyond a shut door on the way, once it is open.
    const by = fighter(v.g, v.who?.[0]) ?? s.fighters.filter((x) => x.team === 0 && !x.down && x.id !== s.ward).sort((a, b) => metres(field, a.at, i) - metres(field, b.at, i))[0], d = by && !inAir(field, by.at) ? doorOn(v.g, by, i, v.dark) : null;
    if (by && d) {
      v.shows = shownBy(v.g, by, d);
      v.hint = v.shows.length ? `There is a shut door on the way. If ${badge(by)} opens it as we stand, somebody in the room behind could see ${v.shows.map((x) => `${badge(x.f)} from ${x.share > 0.995 ? "all" : `${Math.max(1, Math.round(x.share * 100))}%`} of it`).join(", ")}.` : "There is a shut door on the way. As we stand, opening it would show nobody.";
    }
  }
  if (!f || !q || s.quiet || f.grip || f.spinning || i === under(field, f.at) || (q.thing?.solid && !inAir(field, f.at)) || s.fighters.some((x) => !x.down && markedAt(x) === i)) return;
  if (v.dark.has(i)) { v.hint = UNSEEN; return; }
  if (inAir(field, f.at) && above(field, i) < 0) { v.hint = ALOFT_YET; return; }
  const p = stroll(v.g, f, inAir(field, f.at) ? above(field, i) : i, v.dark);
  if (p.way.length < 2) { v.hint = "No way there."; return; }
  if (!p.reach) { v.hint = "No actions left to walk with."; return; }
  const end = p.way[p.reach]!, all = p.reach === p.way.length - 1, then = { open: { ...s.open, ...Object.fromEntries(p.doors.map((d) => [d, true as const])) }, locked: s.locked };
  // Only of those we can see: anybody else is a surprise.
  const foes = s.fighters.filter((x) => x.team === 1 && !x.down && s.known[0][x.id]?.now).map((x) => ({ x, sees: !!line(field, then, x.at, end), cover: coverAt(field, then, x.at, end) }));
  const open = foes.filter((e) => e.sees && !e.cover), behind = foes.filter((e) => e.sees && e.cover), hid = foes.filter((e) => !e.sees), who = (l: typeof foes) => l.map((e) => badge(e.x)).join(", ");
  const cost = p.acts ? plural(p.acts, "action") : "No action", safe = !foes.length ? "empty" : !open.length ? "all" : open.length < foes.length ? "some" : "none";
  v.trace = { way: p.way, reach: p.reach, safe, text: `${all ? cost : `${cost}, part way`}${!foes.length ? "" : !open.length ? (behind.length ? " · cover" : " · out of sight") : open.length < foes.length ? ` · open to ${open.length} of ${foes.length}` : " · in the open"}` };
  v.hint = [`${cost}${p.big ? ", with no attack after" : ""}${p.doors.length ? `, with ${plural(p.doors.length, "door")} to open` : ""}${all ? "" : ", and that is only part of the way"}.`,
    behind.length ? `Cover from ${behind.map((e) => `${badge(e.x)} (${e.cover!.what})`).join(", ")}.` : "", open.length ? `In the open to ${who(open)}.` : "", hid.length ? `Out of sight of ${who(hid)}.` : ""].filter(Boolean).join(" ");
}
/** What is at a square, in words, for the pointer over it. */
function tip(i: number): string {
  if (!V) return "";
  const c = i >= 0 ? V.g.field.squares[i]! : undefined, who = c && V.g.s.fighters.find((f) => f.down !== "gone" && markedAt(f) === i);
  const told = c && !who && V.g.s.over === undefined ? shown(V.g) : null, word = !told ? "" : told.people.some((f) => under(V!.g.field, f.at) === i) ? `Somebody, by ${V.g.s.scan!.cameras ? "our cameras" : "the ship's sensors"}, ` : told.rooms.has(c!.room) ? "Somebody in there, by the ship's sensors: " : "";
  return c ? `${who ? `${who.name}, ` : word}${V.known.has(i) ? roomName(V.g.field.rooms[c.room]!.name) : "Not seen yet"}${c.thing && V.known.has(i) ? `: ${c.thing.what}` : ""}` : "";
}
/** A square clicked: where to go, whom to attack, or where to throw. */
function clicked(i: number): void {
  if (!V || i < 0) return;
  const f = ordered(), { s } = V.g;
  if (s.quiet && s.over === undefined) { sneak(i); return; }
  if (f && tooSoon()) return;
  // Nowhere they could throw to: said so, and it is still in their hand (the user's report, 28 December 2026: it asked for a click, and ignored it).
  if (V.throwing && f) { const no = noThrow(f, i); if (no) { V.note = `${no} Click a dotted square, or Esc to keep it.`; panels(); draw(); return; } }
  if (V.throwing && f) { const id = V.throwing; V.throwing = null; order({ do: "grenade", id, to: i }); after(); return; }
  const foe = s.fighters.find((x) => x.team === 1 && !x.down && markedAt(x) === i);
  if (foe) { V.pick = foe.id; V.note = ""; panels(); draw(); return; }
  if (f && i !== under(V.g.field, f.at)) goTo(i);
}
/** The square at a place on the canvas, or -1. */
function pointed(e: PointerEvent | WheelEvent): number {
  const r = canvas.getBoundingClientRect(), q = shape(V!.g.field, V!.level);
  return V!.g.field.at(V!.level, Math.floor((e.clientX - r.left - q.x) / q.k), Math.floor((e.clientY - r.top - q.y) / q.k));
}
let drag: { x: number; y: number; dx: number; dy: number; moved: boolean } | null = null;
canvas.addEventListener("pointerdown", (e) => { if (!V || e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, dx: V.dx, dy: V.dy, moved: false }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointermove", (e) => {
  if (!V) return;
  if (drag) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true; if (drag.moved) { V.dx = drag.dx + e.clientX - drag.x; V.dy = drag.dy + e.clientY - drag.y; draw(); } return; }
  const i = pointed(e);
  canvas.title = tip(i); hovering(i);
});
canvas.addEventListener("pointerleave", () => hovering(-1));
canvas.addEventListener("pointerup", (e) => {
  const was = drag; drag = null;
  if (!V || !was || was.moved) return;
  clicked(pointed(e));
});
canvas.addEventListener("wheel", (e) => {
  if (!V) return;
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  zoomAt(V.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
onButton(bar, (_, d) => { if (d.gr) { button(d.gr); panels(); } });
new ResizeObserver(() => { if (deep) three()?.resize(); draw(); }).observe(root);
