/**
 * Plotting and making a jump, with the rolls (rules.ts has the procedure),
 * and where the ship comes out.
 */
import { bodiesFor } from "./bases";
import type { Universe, World } from "./universe";
import { systemOfWorld, parsecs } from "./universe";
import { bodiesOf, bodyByKey, type Body } from "./bodies";
import { starShadowAu } from "@planethex/gen/system";
import { AU_KM } from "@planethex/gen/jump";
import { bestFor, handAt, type CrewMember } from "./crew";
import { chainDM, chance, handDMs, handOf, nobody, type DM, type Hand } from "./skills";
import { check, describeCheck, d6, spanD, hoursText, jumpOutcome } from "./rules";
import { addDays, type Jump } from "./game";
import type { Location } from "./travel";

/** The bodies of a system a ship can aim a jump at: worlds, gas giants and moons. */
export function jumpTargets(u: Universe, w: World, date: string): Body[] {
  const { system, names } = systemOfWorld(u, w, date);
  return bodiesFor(system, names, w)
    .filter((b) => b.kind === "world" || b.kind === "giant" || b.kind === "moon" || (b.kind === "belt" && b.main));
}

/** The astrogator plots the jump: Easy (4+) Astrogation, EDU, -1 per parsec. 1D x 10 minutes, as a span: up to an hour. */
export function plotJump(parsecsToGo: number, crew: readonly CrewMember[], crewDM = 0): { ok: boolean; effect: number; text: string; minutes: number; who: string } {
  // The best of the astrogators (skill and EDU), or whoever can best stand in.
  const a = handAt(crew, ["astrogator", "pilot-astrogator", "astrogator-engineer"], "Astrogation", undefined, "EDU");
  const c = check(`Astrogation (${a.name})`, 4, [
    ...handDMs(a),
    { label: "parsecs", dm: -Math.max(1, parsecsToGo) },
    { label: "crew unpaid", dm: crewDM },
  ]);
  return { ok: c.success, effect: c.effect, text: describeCheck(c), minutes: spanD(1) * 10, who: a.name };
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
export const jumpChance = (dms: readonly DM[]) => chance(dms.reduce((t, d) => t + d.dm, 0), JUMP_TARGET);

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
      summary: outcome === "late" ? `Misjump, failed by 1: emerged at ${to.name}, on the edge of ${t.name}'s jump shadow, but ${hoursText(late)} late.`
        : `Accurate jump: emerged at ${to.name}, on the edge of ${t.name}'s jump shadow.` } };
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
    summary: `Misjump, failed by ${-jump.effect}: ${distance} parsecs off course, at ${lost.name}: ${summary}` } };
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
  let x = target.x + Math.cos(a) * km / AU_KM, y = target.y + Math.sin(a) * km / AU_KM;
  for (const b of bodies) {
    const rAu = b.shadowKm / AU_KM, dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy);
    if (b !== target && rAu > 0 && d < rAu) { x = b.x + (dx / (d || 1)) * rAu * 1.02; y = b.y + (dy / (d || 1)) * rAu * 1.02; }
  }
  const away = Math.hypot(x - target.x, y - target.y) * AU_KM;
  return {
    loc: { mode: "space", body: target.key, x, y },
    summary: `emerged at ${w.name}, ${k * 100} diameters from ${target.name} (${away >= 1e6 ? `${(away / 1e6).toFixed(1)} million` : Math.round(away).toLocaleString()} km), a long flight in.`,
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
  let x = Math.cos(a) * r, y = Math.sin(a) * r;
  // Out of any shadow it would have fallen into.
  for (const b of bodies) {
    const rAu = b.shadowKm / AU_KM;
    const dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy);
    if (rAu > 0 && d < rAu) { x = b.x + (dx / (d || 1)) * rAu * 1.02; y = b.y + (dy / (d || 1)) * rAu * 1.02; }
  }
  r = Math.hypot(x - target.x, y - target.y);
  return {
    loc: { mode: "space", body: target.key, x, y },
    summary: `emerged in the inner system of ${w.name}, ${r.toFixed(2)} AU from ${target.name}.`,
  };
}
