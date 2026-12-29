/**
 * The chase as it is flown (chase.ts has its sums): a ship or a find targeted, intercepted and closed in on, and what
 * that comes to as time passes (chaseStep). Each takes the game and gives the game back, or says why it can't be done.
 */
import { derelictById } from "./byid";
import { findContactId, findOf, isShadow, missionShipId, missionShipOf } from "./contactid";
import { kmText, VERY_LONG_KM, kmBetween } from "./distance";
import { spanD } from "./rules";
import { type Path, type Trip, pathTrip, pathState, escortState, nearestBody, LOCAL_KM, shipAt, clearKept, isBerthed } from "./travel";
import { spot, stopHere, systemNow, hereOf, ourState, contactNow } from "./whereabouts";
import { type Target, type Chase, closeHours, CLOSE_KM, undockedTarget, trackOf, intercept, nervousHail, keepingStation } from "./chase";
import { type Vec, trackEnd, trackState } from "./track";
import { gameNow } from "./clock";
import { type GameState } from "./game";
import type { Universe } from "./universe";
import { BESIDE_KM, TOO_FAR, rivalOf, rescuePlea, rivalWords, nobodyAboard } from "./missionplay";
import { type Contact, goneWith, isGone, jumpedOut, contactAt, contactsIn } from "./traffic";
import type { PendingEvent, Derelict } from "./encounters";
import { AU_KM } from "@planethex/gen/jump";
import type { CrewMember } from "./crew";
import type { StarSystem } from "@planethex/gen/system";
import { type Body, bodyByKey, centreOf } from "./bodies";
import type { Patron } from "./patrons";
import { travelLabel } from "@planethex/gen/travel";
import { times31 } from "./seeded";
import { dayOf } from "./calendar";
import { holdsShip, busyText, carried, courtFirst } from "./tasks";
import { later, now } from "./gameclock";
import { logDate, logged } from "./shiplog";
import { stopFastForward } from "./fastforward";
import { withHud } from "./hudlines";
import { setOff, flyOn, newCourse } from "./arrive";
import { identified, classAndName } from "./sensing";
import { shadowRuns } from "./shadow";

/** A part of the intercept, as a trip: from `t0` hours into it, `hours` long. */
function interceptPart(path: Path, t0: number, hours: number): Trip {
  const part = { ...path, t0 }, total = path.total ?? hours;
  return pathTrip(spot(path.frame, pathState(part, total, 0).p), spot(path.frame, pathState(part, total, hours).p), part, hours);
}

/** Keeping station on her from game hour `h0`, `off` from her, until her course ends (a day at a time); or closing in, from `off` to `to`. */
function escortTrip(tg: Target, h0: number, off: Vec, to?: Vec): Trip {
  const closing = to ? closeHours(Math.hypot(off[0] - to[0], off[1] - to[1]) + CLOSE_KM) : 0;
  const hours = Math.max(0.01, Math.min(trackEnd(tg.track) - h0, to ? closing : 24));
  const escort: NonNullable<Trip["escort"]> = { track: tg.track, t0: h0, off0: off, ...(to ? { off1: to, closeHours: closing } : {}) };
  const a = escortState(escort, 0).p, b = escortState(escort, hours).p;
  return { from: spot(tg.track.frame, a), to: spot(tg.track.frame, b), hours, realStart: gameNow(), realMs: Math.round(hours * 3_600_000), km: Math.hypot(b[0] - a[0], b[1] - a[1]), escort };
}

/** Keeping station a kilometre off a lost ship we're to work on: the chase ends and we stop beside her (she is adrift). */
export function stopBeside(g: GameState, u: Universe): GameState {
  if (!g.ship.trip?.escort || !g.ship.chase || !g.ship.target || missionShipOf(g.ship.target.id)?.part !== "lost") return g;
  const km = Math.hypot(...g.ship.chase.off), s = stopHere(g, u), { chase: _c, target: tg, ...ship } = s.ship;
  return { ...s, ship: { ...ship, log: logged(s, `Stopped beside the ${tg!.name}, ${km <= CLOSE_KM * 1.5 ? "a kilometre" : `${kmText(km)}`} off.`) } };
}

/**
 * Why we can't work on a find now (salvage her, crew her), or null: stopped out in space within BESIDE_KM of her, or
 * keeping station on her (as a lost ship, missionplay.ts besideBlock).
 */
export function besideFind(g: GameState, id: string, km: number): string | null {
  if (g.ship.jump) return "In Jump Space";
  const held = carried(g);
  if (held) return held;
  if (g.ship.combat) return "Not in a fight";
  if (g.ship.trip) {
    if (g.ship.target?.id !== id) return "Under way: stop beside her, or intercept her";
    return keepingStation(g) ? null : "Not beside her yet: the intercept is under way";
  }
  if (isBerthed(g.ship.loc)) return "Out in space, alongside her";
  return km > BESIDE_KM ? `${TOO_FAR}, ${kmText(km)}: within ${kmText(BESIDE_KM)}, or intercept her` : null;
}

/** Keeping station on a find: stopped where we are, beside her, before the work (as stopBeside for a lost ship). */
export function stopByFind(g: GameState, u: Universe): GameState {
  if (!g.ship.trip?.escort || !g.ship.chase || !g.ship.target || findOf(g.ship.target.id) === null) return g;
  const s = stopHere(g, u), { chase: _c, target: tg, ...ship } = s.ship;
  return { ...s, ship: { ...ship, log: logged(s, `Stopped beside the ${tg!.name}.`) } };
}

/** A ship beaten in a fight, on the sensors (encounters.ts beatenFind): the encounter she is, or undefined. */
export function beatenOf(g: GameState, c: Contact): PendingEvent | undefined {
  return derelictById(g, c.derelict)?.beaten;
}

/** Our place clear of the jump shadows fixed, the first moment we are there (travel.ts clearKept). Null: nothing to fix. */
export function holdClear(g: GameState, u: Universe): GameState | null {
  if (g.ship.trip || g.ship.jump || g.ship.loc.mode !== "clear" || g.ship.loc.rel) return null;
  const { system, bodies } = systemNow(g, u), loc = clearKept(g.ship.loc, system, bodies);
  return loc === g.ship.loc ? null : { ...g, ship: { ...g.ship, loc } };
}

/** Finds met while under way, or a wreck left after a rescue (encounters.ts): put on the sensors near where we are now. */
export function placeFinds(g0: GameState, u: Universe): GameState | null {
  const open = (g0.ship.derelicts ?? []).filter((d) => !d.place && d.at === g0.at);
  if (!open.length || g0.ship.jump) return null;
  // One the fight left us beside: we stop where we are, beside her. Still keeping station on her as she was, we flew
  // on along the course she had been on and left her behind (the user's, 13 December 2026: 1.3 days back to her).
  // Any course: one under way when the pirates came for us flew on without her and left her behind (the user's
  // playtest, 14 December 2026: "alongside" her, and 43M km off).
  const aiming = open.some((d) => d.aim) && !!g0.ship.trip;
  const g = aiming ? stopHere(g0, u) : holdClear(g0, u) ?? g0;
  const { system, bodies } = systemNow(g, u), t = g.ship.trip;
  const at = shipAt(g, system, bodies);
  // Stopped in space: kept from the same body as the ship, so the two stay together as the bodies orbit.
  // Clear of the jump shadows, or in orbit, we keep pace with our own body too (playtest, 17 December 2026: 2.9 million km behind us).
  // ("main" is the main world's own key: found by name it was never there, and the nearest body was taken instead.)
  const own = !t ? bodyByKey(bodies, g.ship.loc.body) : undefined;
  const near = own ? centreOf(own) : nearestBody(at.x, at.y, bodies).body;
  const derelicts = (g.ship.derelicts ?? []).map((d) => {
    if (d.place || d.at !== g.at) return d;
    // A few thousand km off, at a bearing of her own: Medium range, to be closed on.
    const h = times31(d.id), ang = ((h % 360) * Math.PI) / 180, off = d.near ?? 3_000 + (h % 2_000);
    const { aim: _a, ...rest } = d;
    return { ...rest, place: { frame: near.key, p: [(at.x - near.x) * AU_KM + Math.cos(ang) * off, (at.y - near.y) * AU_KM + Math.sin(ang) * off] as [number, number] } };
  });
  // One the fight left us beside (combat/game.ts): targeted where she lies, adrift (traffic.ts has her so on the sensors).
  const aimed = open.find((d) => d.aim), placed = aimed && derelicts.find((d) => d.id === aimed.id)?.place;
  const target: Target | undefined = aimed && placed ? { id: findContactId(aimed.id), at: g.at, name: aimed.name, kind: aimed.kind, tons: aimed.tons, transponder: false,
    derelict: aimed.id, ...(aimed.design ? { design: aimed.design } : {}),
    mission: aimed.beaten?.prizeOffer ? "struck to us" : "a wreck, adrift",
    track: { frame: placed.frame, legs: [{ t0: 0, t1: Infinity, p0: placed.p, v0: [0, 0], a: [0, 0] }], end: { kind: "stay", at: Infinity } } } : undefined;
  if (!target) return { ...g, ship: { ...g.ship, derelicts } };
  // Any chase of another ship ends here too (one we were after when these pirates came for us): left running, it sent
  // us on after her as soon as we stopped.
  const { chase: _c, ...ship } = g.ship;
  return { ...g, ship: { ...ship, derelicts, target, log: logged(g, (aimed!.near ?? 0) < 1 ? `Alongside the ${aimed!.name}, a few hundred metres off: targeted, to deal with at Sensors.`
    // Left at the range the fight ended at: not "alongside" (playtest, 14 December 2026: "Alongside ..., 120,000 km off").
    : `Stopped with the ${aimed!.name} ${kmText(aimed!.near!)} off, where the fight ended: targeted, to close on and deal with at Sensors.`) } };
}

/**
 * A ship that struck to us waits on our word while we are within 50,000 km of her. Left, she is on her way in 1D hours;
 * too badly hurt to fly, she is helped in after 1D days (the user's, 17 December 2026: she lay there for ever, to be
 * robbed twice). Null: nothing has changed.
 */
export function struckGo(g: GameState, u: Universe): GameState | null {
  const waiting = struckWaiting(g);
  if (!waiting.length || g.ship.jump || g.ship.combat || g.ship.event) return null;
  const { system, bodies, hr } = systemNow(g, u), at = shipAt(g, system, bodies), gone: string[] = [], lines: string[] = [];
  let changed = false;
  const derelicts = (g.ship.derelicts ?? []).flatMap((d) => {
    const km = waiting.includes(d) ? struckKm(d, at, bodies) : undefined;
    if (km === undefined) return [d];
    if (km <= VERY_LONG_KM) {
      if (d.leaves === undefined) return [d];
      changed = true;
      const { leaves: _l, ...still } = d;
      return [still];
    }
    if (d.leaves === undefined) { changed = true; return [{ ...d, leaves: hr + spanD(1) * (d.crippled ? 24 : 1) }]; }
    if (hr < d.leaves) return [d];
    changed = true;
    gone.push(findContactId(d.id));
    lines.push(d.crippled ? `Help came out for the ${d.name}, and towed her in.` : `The ${d.name}, left to herself, got under way and is gone.`);
    return [];
  });
  if (!changed) return null;
  const s = g.ship.target && gone.includes(g.ship.target.id) ? dropTarget(g, u) : g;
  return { ...s, ship: { ...s.ship, derelicts, ...(lines.length ? { log: logged(s, ...lines) } : {}) } };
}

/** Ships that struck to us in this system, still on the sensors where the fight left them. */
export const struckWaiting = (g: GameState): Derelict[] => (g.ship.derelicts ?? []).filter((d) => d.at === g.at && d.beaten?.prizeOffer && d.place);

/** Km from us (`at`, AU) to a ship that struck, where she lies; undefined if what she lies by isn't in the system. */
function struckKm(d: Derelict, at: { x: number; y: number }, bodies: readonly Body[]): number | undefined {
  const b = bodies.find((x) => x.key === d.place!.frame);
  return b ? Math.hypot((at.x - b.x) * AU_KM - d.place!.p[0], (at.y - b.y) * AU_KM - d.place!.p[1]) : undefined;
}

/** Ships that struck to us within Very Long range of us (as struckGo has it): near enough to read our transponder. */
export function struckNear(g: GameState, u: Universe): Derelict[] {
  const waiting = struckWaiting(g);
  if (!waiting.length || g.ship.jump) return [];
  const { system, bodies } = systemNow(g, u), at = shipAt(g, system, bodies);
  return waiting.filter((d) => (struckKm(d, at, bodies) ?? Infinity) <= VERY_LONG_KM);
}

/** Whether we know who our target is, from where we are (her course over, from where it ended). */
function knowHer(g: GameState, crew: readonly CrewMember[], u: Universe, tg: Target): boolean {
  const { system, bodies, hr } = systemNow(g, u), her = trackState(tg.track, Math.min(hr, trackEnd(tg.track)))?.p, us = ourState(g, system, bodies, tg.track.frame).p;
  return identified(tg, her ? Math.hypot(her[0] - us[0], her[1] - us[1]) : Infinity, g, crew);
}

/**
 * The target and the chase as time passes (chase.ts): her course ending (she docks, lands or jumps), and each part
 * of the chase handing on to the next as it ends: within range (the time skip has stopped there: the first part
 * of the intercept ends exactly then), beside her (keeping station), closed in, or hailed. Null: nothing has changed.
 */
export function chaseStep(g: GameState, crew: readonly CrewMember[], u: Universe): GameState | null {
  const tg = g.ship.target;
  // Keeping station on a ship no longer ours to follow (taken as a prize, run off or a wreck: the fight's end drops
  // her, combat/game.ts): we stop where we are.
  if (!tg && g.ship.trip?.escort && !g.ship.combat && !g.ship.jump) return stopHere(g, u);
  if (!tg || g.ship.combat || g.ship.jump) return null;
  // In another system: she's no longer ours to follow (a save from before jumping dropped her).
  if (g.at !== tg.at) {
    const { target: _t, chase: _c, ...ship } = g.ship;
    return { ...g, ship };
  }
  const { hr } = systemNow(g, u);
  const known = knowHer(g, crew, u, tg);
  const who = known ? `The ${tg.name}` : "The ship we were following", her = known ? `the ${tg.name}` : "the ship";
  // Her course is over: she has docked, landed or jumped out. Gone from the list, and the chase with her.
  if (hr > trackEnd(tg.track) || isGone(g, tg.id)) {
    const end = tg.track.end;
    const text = isGone(g, tg.id) ? "" : end.kind === "jump" ? `${who} jumped out at the limit.` : end.kind === "dock" ? `${who} docked at ${end.where ?? "the highport"}.` : `${who} landed.`;
    const base = g.ship.trip?.escort ? stopHere(g, u) : g;
    const { target: _t, chase: _c, ...ship } = base.ship;
    // Jumped out, she is gone from the traffic too, though her stay there runs on (the second outlaw run: ships robbed after they had jumped).
    const left = end.kind === "jump" && !isGone(g, tg.id) ? { gone: goneWith(ship.gone, jumpedOut(tg.id, dayOf(logDate(g)))) } : {};
    return { ...base, ship: { ...ship, ...left, ...(text ? { log: logged(base, text) } : {}) } };
  }
  // Lying docked or in orbit: once she leaves, her new course is hers, and a chase follows her on it (pick 13c).
  if (tg.docked || tg.track.end.kind === "stay") {
    const left = setsOut(g, crew, u, tg, hr);
    if (left) return left;
  }
  const ch = g.ship.chase;
  if (!ch || g.ship.trip) return null;
  // The part under way has ended: on to the next.
  if (ch.stage === "to-range" && ch.path && ch.hours !== undefined && ch.rangeAt !== undefined) {
    const trip = interceptPart(ch.path, ch.rangeAt, ch.hours - ch.rangeAt);
    // Both where they were at the planned hour: a tick late with time running fast is most of a million km of hers (the
    // second outlaw run: "within range, 857,121 km").
    const km = Math.hypot(...((): Vec => { const her = trackState(tg.track, ch.start === undefined ? hr : ch.start + ch.rangeAt!), us = pathState({ ...ch.path!, t0: 0 }, ch.hours!, ch.rangeAt!).p; return her ? [us[0] - her.p[0], us[1] - her.p[1]] : [0, 0]; })());
    return flyOn({ ...g, ship: { ...g.ship, chase: { ...ch, stage: "to-meet" }, log: logged(g, `${known ? who : "The ship we're chasing"} is within range, ${kmText(km)}: closing to keep station beside her. Hail her at Sensors.`) } }, () => trip);
  }
  if (ch.stage === "to-meet") {
    return flyOn({ ...g, ship: { ...g.ship, chase: { ...ch, stage: "alongside" }, log: logged(g, `Alongside ${her}, keeping station ${kmText(Math.hypot(...ch.off))} off. Close in (Sensors or Piloting), or hail her at Sensors.`) } }, (h) => escortTrip(tg, h, ch.off));
  }
  if (ch.stage === "closing") {
    // Closed in: a kilometre off, or (she got nervous) part of the way, where she hails us.
    return flyOn({ ...g, ship: { ...g.ship, chase: { ...ch, stage: ch.hail ? "hailed" : "close" }, log: logged(g, ch.hail ? `${who} hails us as we close: ${ch.hail}` : `Closed in on ${her}, a kilometre off.`) } }, (h) => escortTrip(tg, h, ch.off));
  }
  // Keeping station (alongside, close, or waiting on our answer to her hail): another day of it.
  return flyOn(g, (h) => escortTrip(tg, h, ch.off));
}

/** When a target lying still was last looked for in the traffic: once a game ten minutes is enough. */
let lastLook = "", lastHour = NaN;

/**
 * A target docked when we targeted her (pick 13c), or in orbit (playtest, 16 December 2026: a pirate targeted on her way
 * in stayed for ever): the traffic, without her fixed course in it, says whether she has left. If she has, her course is
 * taken up from now, and a chase on her (keeping station, or on the way there) sets a fresh intercept, so we follow her;
 * gone from the traffic altogether, she is dropped. Null while she's still there.
 */
function setsOut(g: GameState, crew: readonly CrewMember[], u: Universe, tg: Target, hr: number): GameState | null {
  const look = `${tg.id}|${Math.floor(hr * 6)}`;
  if (look === lastLook) return null;
  const since = lastLook.startsWith(`${tg.id}|`) ? lastHour : NaN;
  lastLook = look; lastHour = hr;
  const { system, bodies } = systemNow(g, u);
  const { target: _t, ...free } = g.ship, g0 = { ...now(g), ship: free };
  const seen = (h: number) => contactsIn(u, hereOf(u, g), bodies, later(g0, h - hr)).find((x) => x.id === tg.id);
  const leaving = (x: Contact | undefined): x is Contact => !!x && "from" in x.place && (!!tg.docked || x.place.to.mode === "clear");
  let c = seen(hr), at = hr;
  // Under way now or gone, looked at hours apart (a fast-forward or a day's wait; playtests, 18 and 19 December 2026:
  // she was found near the jump point): when she set out, an hour at a time since the last look, then to ten minutes.
  if (Number.isFinite(since) && (!c || leaving(c))) {
    for (let h = since + 1; h < hr; h += 1) { const x = seen(h); if (leaving(x)) { c = x; at = h; break; } }
    for (let m = Math.max(since, at - 1) + 1 / 6; m < at - 1e-6; m += 1 / 6) { const x = seen(m); if (leaving(x)) { c = x; at = m; break; } }
  }
  // Found later than she left: the clock goes back to then, so we stop, and follow her, from where she set out.
  if (at < hr - 1e-6) g = stopFastForward(g, true, at);
  const known = knowHer(g, crew, u, tg), who = known ? `The ${tg.name}` : "The ship we're watching";
  // Her leaving stops a fast-forward or a Wait until, with a HUD alert (the user's, 19 December 2026: waiting for a
  // ship to leave dock ran on past it).
  const told = (x: GameState, line: string) => withHud(stopFastForward({ ...x, ship: { ...x.ship, log: logged(x, line) } }), [{ alert: line }]);
  if (!c) {
    const base = g.ship.trip?.escort ? stopHere(g, u) : g, { target: _g, chase: _c, ...ship } = base.ship;
    return findOf(tg.id) !== null ? { ...base, ship } : told({ ...base, ship }, `${who} has gone: she is no longer on the sensors.`);
  }
  if (!("from" in c.place) || (!tg.docked && c.place.to.mode !== "clear")) return null;
  const leaves = tg.docked ? "undocks from the highport" : "leaves orbit";
  const moved = undockedTarget(g, tg, c, trackOf(c, system, bodies, at, (x, h) => contactAt(g, x, system, bodies, h)));
  if (!g.ship.chase) return told(moved, `${who} ${leaves}, ${c.mission}.`);
  const chased = chaseTarget(moved, u);
  if (typeof chased === "string") {
    const { chase: _c, ...ship } = moved.ship;
    const base = g.ship.trip?.escort ? stopHere({ ...moved, ship }, u) : { ...moved, ship };
    return told(base, `${who} ${leaves}, ${c.mission}: we can't follow (${chased.toLowerCase()}).`);
  }
  return told(chased, `${who} ${leaves}, ${c.mission}: we follow her.`);
}

/** Target a ship: her course fixed from now on (chase.ts trackOf). */
function targetShip(g: GameState, c: Contact, system: StarSystem, bodies: Body[], hr: number): GameState {
  const runs = isShadow(c.id) && !c.track, frame = shipFrame(g, system, bodies);
  const track = runs ? shadowRuns(now(g), system, bodies, hr, frame, ourState(g, system, bodies, frame))
    : trackOf(c, system, bodies, hr, (x, h) => contactAt(g, x, system, bodies, h));
  const tg: Target = { id: c.id, at: g.at, name: c.name, kind: c.kind, tons: c.tons, transponder: c.transponder, mission: c.mission, track, ...(c.fleet ? { fleet: c.fleet } : {}), ...(c.danger !== undefined ? { danger: c.danger } : {}),
    ...(c.derelict ? { derelict: c.derelict } : {}), ...(c.design ? { design: c.design } : {}),
    ...(!("from" in c.place) && c.place.mode === "docked" && !c.track ? { docked: true } : {}) };
  // Seen, the ship that follows us is off, and leaves us be until we next make port.
  const { shadow: _s, ...ship } = g.ship;
  return { ...g, ship: { ...(runs ? ship : g.ship), target: tg } };
}
/** The body nearest us, to keep a course by. */
const shipFrame = (g: GameState, system: StarSystem, bodies: readonly Body[]): string => { const at = shipAt(g, system, bodies); return nearestBody(at.x, at.y, bodies).body.key; };

/** Set an intercept on the target: the first part to where she comes within range (or all of it, if she's within range already). */
function chaseTarget(g: GameState, u: Universe): GameState | string {
  const tg = g.ship.target!;
  const { system, bodies, hr } = systemNow(g, u);
  const us = ourState(g, system, bodies, tg.track.frame);
  const ic = intercept(tg.track, hr, us.p, us.v);
  if ("why" in ic) return ic.why;
  const first = ic.rangeAt > 0.01 && ic.rangeAt < ic.hours - 0.01;
  const trip = first ? interceptPart(ic.path, 0, ic.rangeAt) : interceptPart(ic.path, 0, ic.hours);
  const chase: Chase = { stage: first ? "to-range" : "to-meet", path: ic.path, hours: ic.hours, start: hr, rangeAt: ic.rangeAt, off: ic.off };
  const next = g.ship.trip ? newCourse(g, trip) : setOff(g, trip);
  return { ...next, ship: { ...next.ship, chase } };
}

/**
 * Close in on her from keeping station: to a kilometre off, unless she hails us on the way (nervous, or a lost ship's
 * crew calling for help). `answered`: her hail has been answered, so straight in; and so she goes if she has hailed us already,
 * and we close in all the same (the play-tests, 29 December 2026: stopped at 2,000 km, a demand lost its DM for being close).
 */
export function closeIn(g: GameState, u: Universe, answered = false): GameState {
  const tg = g.ship.target!, { hail: _h, ...ch } = g.ship.chase!, heard = answered || ch.stage === "hailed" || ch.stage === "close";
  // A lost ship's crew always call (missionplay.ts rescuePlea); nobody aboard her to get nervous if they're dead,
  // frozen or taken off (nobodyAboard).
  // Nor aboard a find, a derelict or a beaten ship.
  // A rival searcher always has her say (missionplay.ts rivalWords).
  const rival = rivalOf(g, tg.id);
  const hail = heard ? null : rescuePlea(g, tg.id) ?? (rival ? rivalWords(rival.r, tg.name, tg.kind) : nobodyAboard(g, tg.id) || findOf(tg.id) !== null ? null : nervousHail(tg, !!g.ship.dark, Math.random));
  const d = Math.hypot(...ch.off), out: Vec = d > 0 ? [ch.off[0] / d, ch.off[1] / d] : [1, 0];
  // She hails before we're in close: at about two thousand km.
  const to: Vec = hail ? [out[0] * Math.min(d, 2_000), out[1] * Math.min(d, 2_000)] : [out[0] * CLOSE_KM, out[1] * CLOSE_KM];
  const { hr } = systemNow(g, u);
  const moved = newCourse(g, escortTrip(tg, hr, ch.off, to));
  return { ...moved, ship: { ...moved.ship, chase: { ...ch, stage: "closing", off: to, ...(hail ? { hail } : {}) }, log: logged(moved, `Closing in on the ${tg.name}.`) } };
}

/** How far a lost ship found on a search is from ours now, km (missionplay.ts besideBlock); undefined if she isn't here. */
export function herKm(g: GameState, u: Universe, p: Patron): number | undefined {
  if (g.ship.jump || p.mission.rescue?.at !== g.at) return undefined;
  const { system, bodies, hr } = systemNow(g, u);
  const c = contactsIn(u, hereOf(u, g), bodies, now(g)).find((x) => x.id === missionShipId(p.id, "lost"));
  if (!c) return undefined;
  const us = shipAt(g, system, bodies);
  return kmBetween(us, contactAt(g, c, system, bodies, hr));
}

/** A lost ship found on a search, too far off to work on: targeted and intercepted in one (missionplay.ts besideBlock). */
export function interceptHer(g: GameState, crew: readonly CrewMember[], u: Universe, pid: string): GameState | string {
  if (g.ship.combat) return "In a fight";
  const c = contactNow(g, u, missionShipId(pid, "lost"));
  if (!c) return "She is no longer in the traffic";
  const blocked = chaseBlocked(g);
  if (blocked) return blocked;
  const { system, bodies, hr } = systemNow(g, u);
  const t = targetShip(g, c, system, bodies, hr), r = chaseTarget(t, u);
  if (typeof r === "string") return r;
  return interceptSet(r, crew, u);
}

/** A find on the sensors (a derelict, a pod), targeted and intercepted in one: the Close in on its notice. */
export function interceptFind(g: GameState, crew: readonly CrewMember[], u: Universe, id: string): GameState | string {
  if (g.ship.combat) return "In a fight";
  const { system, bodies, hr } = systemNow(g, u);
  const c = contactsIn(u, hereOf(u, g), bodies, now(g)).find((x) => x.derelict === id);
  if (!c) return "She is no longer on the sensors";
  const blocked = chaseBlocked(g);
  if (blocked) return blocked;
  const r = chaseTarget(targetShip(g, c, system, bodies, hr), u);
  if (typeof r === "string") return r;
  return interceptSet(r, crew, u);
}

/** Why the ship can't set off after another now, or null (the chase controls). */
export function chaseBlocked(g: GameState): string | null {
  const t = g.ship.trip, loc = g.ship.loc;
  return g.ship.combat ? "In a fight: the ship manoeuvres at Sensors"
    : carried(g) ?? (!t ? courtFirst(g) : null) ?? (!t && holdsShip(g) ? `Busy: ${busyText(g)}`
    : t && t.km < LOCAL_KM && !t.escort && !t.path ? "Docking or landing: wait until it's done"
    : !t && isBerthed(loc) ? "From a berth: lift off or undock first"
    : null);
}

/** Target a ship in the traffic by id, and say so in the log. */
export function targetHer(g: GameState, crew: readonly CrewMember[], u: Universe, id: string): GameState | string {
  // Another ship targeted: any chase of the last one ends here (the second outlaw run: the new one took over her chase).
  if (g.ship.chase && g.ship.target?.id !== id) g = dropTarget(g, u);
  const c = contactNow(g, u, id);
  if (!c) return "That ship is no longer in the traffic";
  const { system, bodies, hr } = systemNow(g, u);
  const next = targetShip(g, c, system, bodies, hr);
  // Her class as the sensors give it: a ship running dark is no "Unknown" once known.
  const who = knowHer(next, crew, u, next.ship.target!) ? `the ${classAndName(next.ship.target!)}` : "an unidentified ship";
  return { ...next, ship: { ...next.ship, log: logged(next, `Targeted ${who}: her course is plotted, and ${isShadow(id) ? "she's running from us, for the jump limit" : "she's in our list until she docks, lands or jumps"}.`) } };
}

/** The ship targeted, as the log may call her: by name once we know it. */
const calledNow = (g: GameState, crew: readonly CrewMember[], u: Universe): string => (knowHer(g, crew, u, g.ship.target!) ? `the ${g.ship.target!.name}` : "the unidentified ship");

/** The log's line for an intercept just set. */
function interceptSet(r: GameState, crew: readonly CrewMember[], u: Universe): GameState {
  return { ...r, ship: { ...r.ship, log: logged(r, `Set an intercept on ${calledNow(r, crew, u)}: beside her in ${travelLabel(r.ship.chase!.hours!)}.`) } };
}

/** Intercept the ship targeted. */
export function interceptTarget(g: GameState, crew: readonly CrewMember[], u: Universe): GameState | string {
  const r = chaseTarget(g, u);
  return typeof r === "string" ? r : interceptSet(r, crew, u);
}

/** Stopped where we are if the course was the chase's own; any other course flies on. */
function offHerCourse(g: GameState, u: Universe): GameState {
  return g.ship.trip && (g.ship.trip.path || g.ship.trip.escort) ? stopHere(g, u) : g;
}

/** Caught up with her: the encounter is played where we are. */
export const meetHer = (g: GameState): GameState => (g.ship.chase ? { ...g, ship: { ...g.ship, chase: { ...g.ship.chase, stage: "close" } } } : g);

/** Break off the chase: she's given up with it. */
export function breakOffChase(g: GameState, crew: readonly CrewMember[], u: Universe): GameState {
  const s = offHerCourse(g, u), { chase: _c, target: tg, ...ship } = s.ship;
  return { ...s, ship: { ...ship, log: logged(s, `Broke off the chase${tg ? ` of ${calledNow(g, crew, u)}` : ""}.`) } };
}

/** Drop the target, and any chase of her with it. */
export function dropTarget(g: GameState, u: Universe): GameState {
  const s = offHerCourse(g, u), { chase: _c, target: _t, ...ship } = s.ship;
  return { ...s, ship };
}

/** She hailed us as we closed in, and we let her go. */
export function letHerGo(g: GameState, u: Universe): GameState {
  const s = g.ship.trip ? stopHere(g, u) : g, name = g.ship.target?.name ?? "ship";
  const { chase: _c, target: _t, ...ship } = s.ship;
  return { ...s, ship: { ...ship, log: logged(s, `We let the ${name} go.`) } };
}

/** A lost ship's crew hailed us, and we're here to help: straight in. */
export function answerHer(g: GameState, u: Universe): GameState {
  return closeIn({ ...g, ship: { ...g.ship, log: logged(g, `Answered the ${g.ship.target?.name ?? "ship"}: we're here to help.`) } }, u, true);
}
