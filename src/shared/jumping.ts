/**
 * Plotting and making a jump, with the rolls (rules.ts has the procedure),
 * and where the ship comes out.
 */
import { possessive, plural } from "./text";
import { kmText, kmBetween } from "./distance";
import { bodiesFor } from "./bases";
import { type Universe, type World, systemOfWorld, parsecs } from "./universe";
import { bodiesOf, bodyByKey, type Body } from "./bodies";
import { starShadowAu, type StarSystem } from "@planethex/gen/system";
import { AU_KM } from "@planethex/gen/jump";
import { bestFor, handAt, type CrewMember } from "./crew";
import { rollFor } from "./rolling";
import { chainDM, chance, handDMs, handOf, nobody, skillCheck, type DM, type Hand, totalDM } from "./skills";
import { check, dice, describeCheck, d6, spanD, hoursText, jumpOutcome } from "./rules";
import { type Jump, type GameState } from "./game";
import { addDays } from "./calendar";
import { tripHours, type Location } from "./travel";
import { SHIP } from "./ship";
import { maintState, jumpDriveWorks, jumpPowerShort } from "./upkeep";
import { moraleDM } from "./payroll";
import { skipping, huntCheck } from "./mortgage";
import { readSettings, paceMs } from "./settings";
import { lapseOffers } from "./patrons";
import { hereOf } from "./whereabouts";
import { jumpFuel, jumpRange } from "./route";
import { addTask, fromNow } from "./tasks";
import { clockUp, now } from "./gameclock";
import { logDate, logged } from "./shiplog";
import { withHud } from "./hudlines";
import { startJump, cancelTasks } from "./fastforward";

/** The longest week a jump on time takes (148 + 6D hours). */
export const LONG_JUMP_HOURS = 184;
/** Whether the tanks, less a jump's `need`, can run dry before she is out of Jump Space: no power on the way, and adrift where she arrives (upkeep.ts unpowered). */
export const arrivesDry = (g: GameState, need: number): boolean => g.ship.fuel - need <= LONG_JUMP_HOURS * SHIP.plantFuelPerHour && SHIP.plantFuelPerHour > 0;

/** The bodies of a system a ship can aim a jump at: worlds, gas giants and moons. */
export function jumpTargets(u: Universe, w: World, date: string): Body[] {
  const { system, names } = systemOfWorld(u, w, date);
  return bodiesFor(system, names, w)
    .filter((b) => b.kind === "world" || b.kind === "giant" || b.kind === "moon" || (b.kind === "belt" && b.main));
}

/**
 * How far out a place we are bound for is, by days at our Thrust: from where we are, or from the main world with what to
 * aim the jump at instead (said for every job and rumour since 30 December 2026, not only those on foot). Null if it is
 * no great way, or we don't know the system.
 */
export function farOut(g: GameState, u: Universe, at: string, is: (b: Body) => boolean): string | null {
  const w = u.byHex.get(at);
  if (!w) return null;
  const { system, names } = systemOfWorld(u, w, g.date), bodies = bodiesFor(system, names, w), b = bodies.find(is);
  if (!b || b.main) return null;
  const here = g.at === at && !g.ship.jump && !g.ship.trip, days = Math.ceil(tripHours(here ? g.ship.loc : { mode: "orbit", body: "main" }, { mode: "orbit", body: b.key }, system, bodies) / 24 - 1e-9);
  if (days < 2) return null;
  return here ? `${b.name} is ${days} days from where we are, at our Thrust.` : `${b.name} is ${days} days from the main world at our Thrust${jumpTargets(u, w, g.date).some((x) => x.key === b.key) ? `: aim the jump at ${b.name} itself` : ""}.`;
}

/** The astrogator plots the jump: Easy (4+) Astrogation, EDU, -1 per parsec. 1D x 10 minutes, as a span: 5 to 65 minutes. */
export function plotJump(parsecsToGo: number, crew: readonly CrewMember[], crewDM = 0, had?: number): { ok: boolean; effect: number; text: string; minutes: number; who: string; roll: number } {
  // The best of the astrogators (skill and EDU), or whoever can best stand in.
  const a = handAt(crew, ["astrogator", "pilot-astrogator", "astrogator-engineer"], "Astrogation", undefined, "EDU");
  const name = `Astrogation (${a.name})`, dms = [
    ...handDMs(a),
    { label: "parsecs", dm: -Math.max(1, parsecsToGo) },
    { label: "crew unpaid", dm: crewDM },
  ], roll = had ?? rollFor(name, 4, dms, dice(2)), c = skillCheck(name, roll, 4, dms);
  return { ok: c.success, effect: c.effect, text: describeCheck(c), minutes: spanD(1) * 10, who: a.name, roll };
}

/** Who makes the jump-drive check: the best of the engineers (skill and EDU), or whoever can best stand in. */
export function jumpEngineer(crew: readonly CrewMember[]): CrewMember | undefined {
  return bestFor(crew, ["engineer", "astrogator-engineer"], "Engineer", "j-drive", "EDU");
}

/** The jump's check (Core p157): Easy (4+) Engineer (j-drive), EDU. */
export const JUMP_TARGET = 4;

/**
 * The jump's DMs: the engineer's hand, the plot's task chain DM (from its Effect), DM-4 still within the
 * 100-diameter limit and DM-8 within 10 (Companion p149; `shadow`, true being 1), the conditions (unrefined fuel,
 * maintenance behind, a hurry in a fight...), and unpaid crew.
 */
export function jumpDMs(crew: readonly CrewMember[], plotEffect: number, shadow: boolean | 0 | 1 | 2, extra: readonly DM[] = [], crewDM = 0): { hand: Hand; dms: DM[] } {
  const depth = shadow === true ? 1 : shadow || 0;
  const e = jumpEngineer(crew);
  const hand = e ? handOf(e, { skill: "Engineer", spec: "j-drive", stats: ["EDU"] }) : nobody("Engineer");
  return { hand, dms: [
    ...handDMs(hand),
    { label: "the plot (task chain)", dm: chainDM(plotEffect) },
    ...(depth === 2 ? [{ label: "inside 10 diameters", dm: -8 }] : depth ? [{ label: "inside 100 diameters", dm: -4 }] : []),
    ...extra,
    { label: "crew unpaid", dm: crewDM },
  ] };
}

/** The chance (0 to 1) the jump goes right, with these DMs. */
export const jumpChance = (dms: readonly DM[]) => chance(totalDM(dms), JUMP_TARGET);

/**
 * The jump drive fires and the ship jumps: the check is made now and decides where it will emerge, a week later
 * (Core p157). `plotEffect`: the Effect of the plot's Astrogation check, passed on as a task chain DM.
 */
export function makeJump(u: Universe, from: World, to: World, targetKey: string, date: string, insideShadow: boolean | 0 | 1 | 2,
  crew: readonly CrewMember[], extra: { label: string; dm: number }[] = [], crewDM = 0, plotEffect = 0, hour = 0): { hours: number; arrival: Jump["arrival"] } {
  const { hand, dms } = jumpDMs(crew, plotEffect, insideShadow, extra, crewDM);
  const jump = check(`Engineer (j-drive) (${hand.name})`, JUMP_TARGET, dms);
  const outcome = jumpOutcome(jump.effect);
  // 148 + 6D hours (CRB), the dice as spans of time rather than whole hours; 1D days more for a jump failed by 1.
  const late = outcome === "late" ? spanD(1) * 24 : 0;
  const hours = 148 + spanD(6) + late;
  // The day she comes out, from the hour she jumped (`hour`): from 20:00, 150 hours is a week on, not six days.
  const days = Math.floor((hour + hours) / 24);
  const arrive = addDays(date, days);
  const checks = [describeCheck(jump).replace(/, (success|failure) \(Effect [^)]*\)$/, (m) => `${m} → ${outcome === "accurate" ? "on target" : outcome === "late" ? "a misjump: late" : outcome === "astray" ? "a misjump: astray" : "a misjump"}`)];

  if (outcome === "accurate" || outcome === "late") {
    const targets = jumpTargets(u, to, arrive);
    const t = bodyByKey(targets, targetKey) ?? targets[0]!;
    return { hours, arrival: { at: to.at, loc: { mode: "clear", body: targetKey }, outcome, checks,
      summary: outcome === "late" ? `Misjump, failed by 1: emerged at ${to.name}, on the edge of ${possessive(t.name)} jump shadow, but ${hoursText(late)} late.`
        : `Accurate jump: emerged at ${to.name}, on the edge of ${possessive(t.name)} jump shadow.` } };
  }
  if (outcome === "astray") {
    const { loc, summary } = offTarget(u, to, targetKey, arrive, d6());
    return { hours, arrival: { at: to.at, loc, outcome, checks, summary: `Misjump, failed by 2: ${summary}` } };
  }
  // Misjump: 1D x 1D parsecs in a random direction, to whatever system lies about there.
  const distance = d6() * d6();
  const near = u.worlds.filter((w) => w !== from && Math.abs(parsecs(from, w) - distance) <= 1);
  const anywhere = u.worlds.filter((w) => w !== from && parsecs(from, w) <= distance);
  const pool = near.length ? near : anywhere.length ? anywhere : [to];
  const lost = pool[Math.floor(Math.random() * pool.length)]!;
  const { loc, summary } = scatter(u, lost, "main", arrive);
  return { hours, arrival: { at: lost.at, loc, outcome, checks,
    summary: `Misjump, failed by ${-jump.effect}: thrown ${plural(parsecs(from, lost), "parsec")} from ${from.name}, to ${lost.name}: ${summary}` } };
}

/**
 * Out of any jump shadow a jump would have come out in, the star's or a body's: a shadow drops a ship out at its edge.
 * Straight out from each in turn, and round again, as clear of one can be inside the next.
 */
function pushedClear(p: { x: number; y: number }, system: StarSystem, bodies: readonly Body[]): { x: number; y: number } {
  const shadows = [...bodies.map((b) => ({ x: b.x, y: b.y, r: b.shadowKm / AU_KM })), { x: 0, y: 0, r: starShadowAu(system) }];
  let { x, y } = p;
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (const s of shadows) {
      const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy);
      // A hair inside is at the edge (100 diameters exactly, by the roll).
      if (s.r <= 0 || d >= s.r * 0.999) continue;
      x = s.x + (d ? dx / d : 1) * s.r * 1.02; y = s.y + (dy / (d || 1)) * s.r * 1.02;
      moved = true;
    }
    if (!moved) break;
  }
  return { x, y };
}

/**
 * A jump failed by 2 (Core p157): at the target system, `k` x 100 diameters from the target world, in a random
 * direction, pushed clear of any other jump shadow it would have fallen into.
 */
function offTarget(u: Universe, w: World, targetKey: string, date: string, k: number): { loc: Location; summary: string } {
  const { system, names } = systemOfWorld(u, w, date);
  const bodies = bodiesOf(system, names, false);
  const target = bodyByKey(bodies, targetKey) ?? bodyByKey(bodies, "main") ?? bodies[0]!;
  const km = k * target.shadowKm, a = Math.random() * Math.PI * 2;
  const at = { x: target.x + Math.cos(a) * km / AU_KM, y: target.y + Math.sin(a) * km / AU_KM };
  const { x, y } = pushedClear(at, system, bodies), away = kmBetween({ x, y }, target), pushed = kmBetween({ x, y }, at) > km * 0.05;
  return {
    loc: { mode: "space", body: target.key, x, y },
    summary: `emerged at ${w.name}, ${pushed ? `dropped out at the edge of a jump shadow ${kmText(away)} from ${target.name}` : `${k * 100} diameters from ${target.name} (${kmText(away)})`}, a long flight in.`,
  };
}

/**
 * Somewhere in the inner system, clear of every jump shadow (a shadow drops a
 * ship out of jump space at its edge), a long flight from the target.
 */
function scatter(u: Universe, w: World, targetKey: string, date: string): { loc: Location; summary: string } {
  const { system, names } = systemOfWorld(u, w, date);
  const bodies = bodiesOf(system, names, false);
  const target = bodyByKey(bodies, targetKey) ?? bodyByKey(bodies, "main") ?? bodies[0]!;
  const orbitAu = (target.parent ?? target).orbit.au;
  const starAu = starShadowAu(system);
  let r = Math.max(starAu * 1.05, orbitAu * (0.3 + Math.random() * 1.4));
  const a = Math.random() * Math.PI * 2;
  const { x, y } = pushedClear({ x: Math.cos(a) * r, y: Math.sin(a) * r }, system, bodies);
  r = Math.hypot(x - target.x, y - target.y);
  return {
    loc: { mode: "space", body: target.key, x, y },
    summary: `emerged in the inner system of ${w.name}, ${r.toFixed(2)} AU from ${target.name}.`,
  };
}

/** The body a jump is aimed at, named when it isn't the main world ("" when it is). */
export function aimNameOf(u: Universe, w: World, key: string, date: string): string {
  if (key === "main") return "";
  const b = bodyByKey(jumpTargets(u, w, date), key);
  return b ? `${b.name}${b.kind === "giant" ? " (gas giant)" : b.kind === "moon" ? " (moon)" : ""}` : "";
}

/**
 * The conditions on a jump of so many tons of fuel (CRB p157): refined fuel if there's enough of it; if not, the
 * unrefined goes first, and any of it in the jump (unrefined alone, or a mix) is DM-2; DM-1 a month behind on
 * maintenance. Whether the jump uses refined fuel alone, for the tanks after.
 */
export function jumpConditions(g: GameState, used: number): { dms: { label: string; dm: number }[]; pure: boolean; unrefined: number } {
  const unrefined = Math.min(g.ship.fuel, g.ship.unrefined ?? 0);
  const pure = g.ship.fuel - unrefined >= used - 1e-6;
  const behind = maintState(g).months;
  return { pure, unrefined, dms: [
    ...(pure ? [] : [{ label: unrefined >= used ? "unrefined fuel" : "unrefined fuel in the mix", dm: -2 }]),
    ...(behind ? [{ label: "maintenance behind", dm: -behind }] : []),
  ] };
}

/**
 * Why nobody can start a jump now, whatever the drive says, or null: something waits on the captain that can't be
 * answered from Jump Space, where the clock would stand still for it for good.
 */
export function jumpBlock(g: GameState): string | null {
  return g.ship.event ? "Something is waiting for your answer (Piloting)" : g.ship.raid ? "Not with a fight on foot under way (Sensors)" : g.ship.court ? "The court must be heard first (Piloting)" : null;
}

/**
 * Jump now, from here to the next system, aimed at a body there. The rolls are made now; where the
 * ship comes out is decided, and seen a week later.
 */
export function engageJump(g: GameState, crew: readonly CrewMember[], u: Universe, here: World, next: World, aim: string,
  hurry: { extra?: { label: string; dm: number }[]; shadow?: 0 | 1 | 2 } = {}): GameState {
  // The tanks as they are this moment (the idle clock has been refining); work under way (jumping out of a fight) goes on
  // from now, its hours so far in the date.
  const work = g.ship.trip ? undefined : g.ship.busy, at = now(g);
  const gNow = work ? { ...at, ship: { ...at.ship, busy: fromNow(work) } } : clockUp(g);
  const used = jumpFuel(parsecs(here, next));
  const { dms, pure, unrefined } = jumpConditions(gNow, used);
  // The plot's Effect goes on to the jump as a task chain DM (CRB p157).
  const j = makeJump(u, here, next, aim, gNow.date, hurry.shadow ?? 0, crew, [...(hurry.extra ?? []), ...dms], moraleDM(gNow), gNow.ship.plot?.effect ?? 0, gNow.hour);
  // Skipping on debts (Core p153): whether the bank's tracers find the ship where she comes out, rolled now with the rest.
  let skip = gNow.ship.skip;
  if (skipping(gNow)) {
    skip ??= { from: here.at, name: SHIP.name, refit: gNow.ship.refitValue ?? 0 };
    const at = u.byHex.get(j.arrival.at) ?? next, from = u.byHex.get(skip.found ?? skip.from) ?? here;
    const h = huntCheck({ ...gNow, ship: { ...gNow.ship, skip } }, from, at, parsecs(from, at), d6() + d6());
    j.arrival = { ...j.arrival, checks: [...j.arrival.checks, h.text], ...(h.found ? { hunted: true } : {}) };
  } else skip = undefined;
  const { plot: _used, skip: _s, ...rest0 } = gNow.ship;
  const rest = { ...rest0, ...(skip ? { skip } : {}) };
  // Skip through jump space (Settings, on by default): the week plays in about fifteen seconds, as the HUD's fast-forward
  // would; the clock still moves on by all of it, and the way in and out are seen as ever.
  const jump0 = startJump(next.at, j.arrival, j.hours);
  const st = readSettings(), jump = st.skipJump || st.fastMode ? { ...jump0, realMs: paceMs(15_000) } : jump0;
  const ship = { ...rest, fuel: gNow.ship.fuel - used, unrefined: pure ? unrefined : Math.max(0, unrefined - used), jump: { ...jump, aim: aimNameOf(u, next, aim, gNow.date) || undefined } };
  // Offers neither taken nor declined lapse as she jumps (patrons.ts lapseOffers).
  return lapseOffers({ ...gNow, ship });
}

/**
 * Whether the ship could jump out of a fight now: a plot ready, the jump drive working and the fuel for it. Under
 * way too, in a fight only (the user's, 9 December 2026: most fights find her flying somewhere): the trip stops where
 * she is as the drive fires (afterFight). Inside a world's jump shadow it may still try, at DM-4, or DM-8 within 10 diameters (Companion p149).
 */
export function jumpReady(g: GameState, u: Universe): boolean {
  const plot = g.ship.plot;
  if (!plot || !plot.ok || !jumpDriveWorks(g) || jumpPowerShort(g)) return false;
  const next = u.byHex.get(plot.to);
  if (!next) return false;
  // Plotted before a ship with a shorter jump came into our charge: further than she can come with us.
  const pc = parsecs(hereOf(u, g), next);
  return pc <= jumpRange(g) && g.ship.fuel >= jumpFuel(pc);
}

/** Plot the jump to `next`, aimed at a body of it; `dest`: the world the course goes on to. */
export function plotTo(g0: GameState, crew: readonly CrewMember[], u: Universe, here: World, next: World, aim: string, dest: string | undefined): GameState {
  // A plot already under way (to somewhere else) is dropped for this one.
  const g = cancelTasks(g0, (t) => t.kind === "plot");
  // On the way somewhere, one roll for each jump all the way: plotted again it comes out the same (the user's, 26
  // December 2026: it takes no time there, and could be had again until it was good).
  const t = g.ship.trip, had = t?.plots?.[next.at];
  const p = plotJump(parsecs(here, next), crew, moraleDM(g0), had);
  const plot = { to: next.at, dest, target: aim, ok: p.ok, check: p.text, effect: p.effect };
  const a = aimNameOf(u, next, aim, g.date), where = `${next.name}${a ? `, ${a}` : ""}`;
  // On the way somewhere it is done on the way; otherwise it takes 1D x 10 minutes (5 to 65), in real time.
  const line = `${p.who} plotted the jump to ${where}${had === undefined ? "" : " again"}: ${p.ok ? "a good plot" : "the plot is bad"}${had === undefined ? "" : ", on the same roll until this trip is over"}.`;
  const said = (s: GameState) => (p.ok ? s : withHud(s, [{ alert: line }]));
  return t ? said({ ...g, ship: { ...g.ship, trip: { ...t, plots: { ...t.plots, [next.at]: p.roll } }, plot, log: logged(g, line) } })
    : addTask(g, { kind: "plot", label: `Plotting the jump to ${where}`, hours: p.minutes / 60, plot, onTheWay: true, ...(p.ok ? {} : { hud: true, alert: true }), log: `${logDate(g)} ${line}` });
}
