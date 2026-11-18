/**
 * Plotting and making a jump, with the rolls (rules.ts has the procedure),
 * and where the ship comes out.
 */
import type { Universe, World } from "./universe";
import { systemOfWorld, parsecs } from "./universe";
import { bodiesOf, bodyByKey, type Body } from "./bodies";
import { starportOf } from "./starport";
import { starShadowAu } from "@planethex/gen/system";
import { AU_KM } from "@planethex/gen/jump";
import { bestFor, skillOf, type CrewMember } from "./crew";
import { check, describeCheck, d6, spanD, jumpOutcome } from "./rules";
import { addDays, type Jump } from "./game";
import type { Location } from "./travel";

/** The bodies of a system a ship can aim a jump at: worlds, gas giants and moons. */
export function jumpTargets(u: Universe, w: World, date: string): Body[] {
  const { system, names } = systemOfWorld(u, w, date);
  return bodiesOf(system, names, starportOf(w.uwp, w.seed).highport)
    .filter((b) => b.kind === "world" || b.kind === "giant" || b.kind === "moon" || (b.kind === "belt" && b.main));
}

/** The astrogator plots the jump: Easy (4+) Astrogation, EDU, -1 per parsec. 1D x 10 minutes, as a span: up to an hour. */
export function plotJump(parsecsToGo: number, crew: readonly CrewMember[], crewDM = 0): { ok: boolean; text: string; minutes: number; who: string } {
  // The best of the astrogators (skill and EDU), or whoever can best stand in.
  const a = bestFor(crew, ["astrogator", "pilot-astrogator", "astrogator-engineer"], "Astrogation", undefined, "EDU", "astrogation");
  const c = check(`Astrogation (${a?.name ?? "nobody"})`, 4, [
    { label: "skill", dm: skillOf(a, "Astrogation") },
    { label: "EDU", dm: a?.dm.EDU ?? 0 },
    { label: "parsecs", dm: -parsecsToGo },
    { label: "crew unpaid", dm: crewDM },
  ]);
  return { ok: c.success, text: describeCheck(c), minutes: spanD(1) * 10, who: a?.name ?? "nobody" };
}

/** Who makes the jump-drive check: the best of the engineers (skill and EDU), or whoever can best stand in. */
export function jumpEngineer(crew: readonly CrewMember[]): CrewMember | undefined {
  return bestFor(crew, ["engineer", "astrogator-engineer"], "Engineer", "j-drive", "EDU", "engineering");
}

/**
 * The engineer diverts power and the ship jumps: the rolls are made now and
 * decide where it will emerge, a week later.
 */
export function makeJump(u: Universe, from: World, to: World, targetKey: string, date: string, insideShadow: boolean,
  crew: readonly CrewMember[], extra: { label: string; dm: number }[] = [], crewDM = 0): { hours: number; arrival: Jump["arrival"] } {
  const e = jumpEngineer(crew);
  const power = check(`Engineer (j-drive) (${e?.name ?? "nobody"})`, 8, [
    { label: "skill", dm: skillOf(e, "Engineer", "j-drive") },
    { label: "EDU", dm: e?.dm.EDU ?? 0 },
    { label: "crew unpaid", dm: crewDM },
  ]);
  const jump = check("Jump", 8, [
    { label: "power Effect", dm: power.effect },
    ...(insideShadow ? [{ label: "inside 100 diameters", dm: -4 }] : []),
    ...extra,
  ]);
  const outcome = jumpOutcome(jump.total);
  // 148 + 6D hours (CRB), the dice as spans of time rather than whole hours.
  const hours = 148 + spanD(6);
  const days = Math.floor(hours / 24);
  const arrive = addDays(date, days);
  const checks = [describeCheck(power), describeCheck(jump).replace(/, (success|failure) \(Effect [^)]*\)$/, ` → ${outcome}`)];

  if (outcome === "accurate") {
    const targets = jumpTargets(u, to, arrive);
    const t = bodyByKey(targets, targetKey) ?? targets[0]!;
    return { hours, arrival: { at: to.at, loc: { mode: "clear", body: targetKey }, outcome, checks,
      summary: `Accurate jump: emerged at ${to.name}, on the edge of ${t.name}'s jump shadow.` } };
  }
  if (outcome === "inaccurate") {
    const { loc, summary } = scatter(u, to, targetKey, arrive);
    return { hours, arrival: { at: to.at, loc, outcome, checks, summary: `Inaccurate jump: ${summary}` } };
  }
  // Misjump: 1D x 1D parsecs in a random direction, to whatever system lies about there.
  const distance = d6() * d6();
  const near = u.worlds.filter((w) => w !== from && Math.abs(parsecs(from, w) - distance) <= 1);
  const anywhere = u.worlds.filter((w) => w !== from && parsecs(from, w) <= distance);
  const pool = near.length ? near : anywhere.length ? anywhere : [to];
  const lost = pool[Math.floor(Math.random() * pool.length)]!;
  const { loc, summary } = scatter(u, lost, "main", arrive);
  return { hours, arrival: { at: lost.at, loc, outcome, checks,
    summary: `Misjump! ${distance} parsecs off course, at ${lost.name}: ${summary}` } };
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
