/**
 * Wounds (Core pp78-82): damage comes off END, then STR or DEX (whichever is higher); STR or DEX at 0 is
 * unconscious, all three at 0 dead. Characteristic DMs are worked out again from what is left until healed.
 *
 * Healing (Core p82), by where the ship is (house rule on who gives the care):
 * - a hospital at a class A or B starport: medical care, 3 + END DM + the doctors' Medic 3 a day;
 * - a class C or D starport: medical care, 3 + END DM + the local doctor's Medic 1 a day;
 * - aboard a ship with a medical bay and a medic: medical care at the medic's skill;
 * - anywhere else (most ships have neither): natural healing, 1D + END DM a day of rest.
 * Points go back to STR and DEX first, then END.
 *
 * Crew hits in a fight hurt real people (combat/engine.ts); a hit that would leave nobody alive leaves the last
 * of them clinging on instead (the user's wish: deaths, but not the whole crew).
 */
import type { CrewMember } from "./crew";
import { bestHand, handDMs, skillCheck, checkText } from "./skills";

export type Phys = "STR" | "DEX" | "END";
const PHYS: readonly Phys[] = ["STR", "DEX", "END"];
const EHEX = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** A characteristic's DM (Core p8). */
export function charDM(v: number): number {
  return v <= 0 ? -3 : v <= 2 ? -2 : v <= 5 ? -1 : v <= 8 ? 0 : v <= 11 ? 1 : v <= 14 ? 2 : 3;
}

/** STR, DEX and END as the UPP has them, unhurt. */
export function physOf(m: CrewMember): Record<Phys, number> {
  const at = (i: number) => Math.max(0, EHEX.indexOf((m.upp[i] ?? "0").toUpperCase()));
  return { STR: at(0), DEX: at(1), END: at(2) };
}

/** What is left of each, wounds taken off. */
export function currentPhys(m: CrewMember): Record<Phys, number> {
  const p = physOf(m), w = m.wounds;
  return { STR: p.STR - (w?.STR ?? 0), DEX: p.DEX - (w?.DEX ?? 0), END: p.END - (w?.END ?? 0) };
}

/** Out of it: STR or DEX down to 0. */
export const unconscious = (m: CrewMember) => { const c = currentPhys(m); return c.STR <= 0 || c.DEX <= 0; };

/** The member with their wounds and the DMs that follow from them. */
function withWounds(m: CrewMember, w: Record<Phys, number> | undefined, since: string): CrewMember {
  const p = physOf(m);
  const clean = !w || PHYS.every((k) => (w[k] ?? 0) <= 0);
  const next: CrewMember = { ...m, dm: { ...m.dm } };
  if (clean) delete next.wounds; else next.wounds = { STR: w!.STR, DEX: w!.DEX, END: w!.END, since };
  for (const k of PHYS) next.dm[k] = charDM(p[k] - (clean ? 0 : w![k]));
  return next;
}

/**
 * STR, DEX and END after a hit of `dmg`: END first, then the higher of STR and DEX, then the other. Plain numbers
 * in and out, so the fight (combat/engine.ts) can tell who is down without the crew list.
 */
export function hurtPhys(phys: Readonly<Record<Phys, number>>, dmg: number): Record<Phys, number> {
  const cur = { ...phys };
  let left = Math.max(0, dmg);
  const take = (k: Phys) => { const t = Math.max(0, Math.min(cur[k], left)); cur[k] -= t; left -= t; };
  take("END");
  const [first, second]: Phys[] = cur.STR >= cur.DEX ? ["STR", "DEX"] : ["DEX", "STR"];
  take(first); take(second);
  return cur;
}

/** Out of it (unconscious or dead), by what is left: STR or DEX at 0; dead with all three at 0. */
export const physDown = (c: Readonly<Record<Phys, number>>): "dead" | "out" | null =>
  c.STR <= 0 && c.DEX <= 0 && c.END <= 0 ? "dead" : c.STR <= 0 || c.DEX <= 0 ? "out" : null;

/** Damage to one person: END first, then the higher of STR and DEX, then the other. Returns them, and whether they died. */
export function wound(m: CrewMember, dmg: number, date: string): { m: CrewMember; dead: boolean } {
  const cur = hurtPhys(currentPhys(m), dmg);
  const p = physOf(m);
  const w = { STR: p.STR - cur.STR, DEX: p.DEX - cur.DEX, END: p.END - cur.END };
  return { m: withWounds(m, w, m.wounds?.since ?? date), dead: cur.STR <= 0 && cur.DEX <= 0 && cur.END <= 0 };
}

/**
 * A fight's wounds landed on the crew: each hit on a named person. The dead leave the crew. If that would be all
 * of them, the last to fall survives on a point of END, unconscious. Returns the crew and lines for the log.
 */
export function applyWounds(crew: readonly CrewMember[], hits: readonly { name: string; dmg: number }[], date: string, how = "in the fight"): { crew: CrewMember[]; lines: string[] } {
  let out = [...crew];
  const lines: string[] = [];
  for (const h of hits) {
    const i = out.findIndex((m) => m.name === h.name);
    if (i < 0 || h.dmg <= 0) continue;
    const r = wound(out[i]!, h.dmg, date);
    if (r.dead && out.length > 1) {
      lines.push(`${h.name} (${out[i]!.postName || "crew"}) was killed ${how}.`);
      out = out.filter((_, k) => k !== i);
      continue;
    }
    if (r.dead) {
      // The last one standing: not quite dead.
      const p = physOf(out[i]!);
      out[i] = withWounds(out[i]!, { STR: p.STR, DEX: p.DEX, END: Math.max(0, p.END - 1) }, date);
      lines.push(`${h.name} was all but killed, and clings on.`);
      continue;
    }
    out[i] = r.m;
    lines.push(`${h.name} took ${h.dmg} damage${unconscious(r.m) ? " and is unconscious" : ""}.`);
  }
  return { crew: out, lines };
}

/**
 * First aid for those hurt in a fight (Core p82): an Average (8+) Medic check (EDU) by the best Medic still on their
 * feet (a medikit is taken to be aboard), once for each of the wounded, restoring its Effect in points (at least one).
 * Failed, it restores nothing (house reading: the book's "minimum of one point" taken as a success's). The book gives
 * the minute after the injury; a fight's six-minute rounds leave no such moment, so it is given as the fight ends
 * (house rule). The points go where they do most good: making whole first the characteristic nearest whole, so
 * fewer need surgery (all three damaged) or keep someone down. It treats the fight's injuries only: no more points
 * back than the patient took in it (older wounds are for healing, below). With nobody conscious, nobody gives it.
 * `hits` are the fight's injuries (several to one person are added up); `roll` gives 2D.
 */
export function firstAid(crew: readonly CrewMember[], hits: readonly { name: string; dmg: number }[], date: string, roll: () => number): { crew: CrewMember[]; lines: string[] } {
  let out = [...crew];
  const lines: string[] = [];
  const taken = new Map<string, number>();
  for (const x of hits) if (x.dmg > 0) taken.set(x.name, (taken.get(x.name) ?? 0) + x.dmg);
  for (const [name, dmg] of taken) {
    const i = out.findIndex((m) => m.name === name), m = out[i];
    if (!m?.wounds) continue;
    // Who gives it: the best Medic not out of it, the patient included.
    const awake = out.filter((x) => !unconscious(x));
    if (!awake.length) { lines.push(`Nobody was fit to give ${name} first aid.`); continue; }
    const h = bestHand(awake, { skill: "Medic", stats: ["EDU"] });
    const c = skillCheck(`First aid for ${name} by ${h.name === name ? "themself" : h.name}`, roll(), 8, handDMs(h));
    if (!c.success) { lines.push(`${checkText(c)}: no good.`); continue; }
    const left = { STR: m.wounds.STR, DEX: m.wounds.DEX, END: m.wounds.END };
    const back = Math.min(dmg, Math.max(1, c.effect));
    let pts = back;
    for (const k of (["STR", "DEX", "END"] as Phys[]).filter((x) => left[x] > 0).sort((a, b) => left[a] - left[b])) { const t = Math.min(left[k], pts); left[k] -= t; pts -= t; }
    out[i] = withWounds(m, left, m.wounds.since ?? date);
    lines.push(`${checkText(c)}: ${back - pts} point${back - pts === 1 ? "" : "s"} back.`);
  }
  return { crew: out, lines };
}

/**
 * Healing as days pass (Core p82): each wounded member heals for each whole day since their wounds were last
 * looked at. `care` is the Medic skill of whoever gives medical care (careFor), or null for natural healing;
 * `surgeon` the DM (Medic and EDU) of whoever can operate there (surgeonFor), or null; `roll` gives 1D.
 *
 * - All three physical characteristics damaged: surgery, a day at a time where there is a hospital or sickbay, an
 *   Average (8+) Medic check (EDU): its Effect in points back (at least one), on the characteristic nearest whole, so
 *   one is soon whole again; failed, 3 more points lost, and the margin it failed by (the book's "3+ the Effect",
 *   read so: house rule), from END. Until one is whole again, no medical care, and natural healing is only the END
 *   DM a day (worse with a negative DM).
 * - One or two damaged: medical care, 3 + END DM + the doctor's Medic a day, divided evenly; or natural healing,
 *   1D + END DM a day.
 */
export function healCrew(crew: readonly CrewMember[], date: string, dayOf: (d: string) => number, care: number | null, roll: (who: string, day: number) => number,
  surgeon: number | null = null): { crew: CrewMember[]; lines: string[] } | null {
  const medic = care ?? 0;
  const lines: string[] = [];
  let changed = false;
  const out = crew.map((m) => {
    const w = m.wounds;
    if (!w) return m;
    const from = dayOf(w.since), to = dayOf(date);
    if (to <= from) return m;
    changed = true;
    const left = { STR: w.STR, DEX: w.DEX, END: w.END };
    const phys = physOf(m);
    for (let d = from + 1; d <= to; d++) {
      const endDM = charDM(phys.END - left.END);
      if (left.STR > 0 && left.DEX > 0 && left.END > 0) {
        if (surgeon !== null) {
          const effect = roll(`${m.name}|surgery`, d) + roll(`${m.name}|surgery2`, d) + surgeon - 8;
          if (effect >= 0) {
            // Back, nearest whole first, so that one is whole again as soon as can be.
            let pts = Math.max(1, effect);
            for (const k of (["STR", "DEX", "END"] as Phys[]).sort((a, b) => left[a] - left[b])) { const t = Math.min(left[k], pts); left[k] -= t; pts -= t; }
            lines.push(`${m.name}'s surgery went well (Medic, Effect +${effect}).`);
          } else {
            left.END = Math.min(phys.END, left.END + 3 - effect);
            lines.push(`${m.name}'s surgery went badly (Medic, Effect ${effect}): ${3 - effect} more points lost.`);
          }
        } else if (endDM < 0) left.END = Math.min(phys.END, left.END - endDM);
        else { let pts = endDM; for (const k of ["STR", "DEX", "END"] as Phys[]) { const t = Math.min(left[k], pts); left[k] -= t; pts -= t; } }
        continue;
      }
      let pts = Math.max(0, care !== null ? 3 + endDM + medic : roll(m.name, d) + endDM);
      if (care !== null) {
        // Medical care's points are divided evenly among the damaged characteristics (Core p82): a point to each in
        // turn while any is left.
        while (pts > 0 && (left.STR > 0 || left.DEX > 0 || left.END > 0)) for (const k of ["STR", "DEX", "END"] as Phys[]) if (pts > 0 && left[k] > 0) { left[k]--; pts--; }
      } else for (const k of ["STR", "DEX", "END"] as Phys[]) { const t = Math.min(left[k], pts); left[k] -= t; pts -= t; }
    }
    const next = withWounds(m, left, date);
    if (!next.wounds) lines.push(`${m.name} has recovered from their wounds.`);
    return next;
  });
  return changed ? { crew: out, lines } : null;
}

/**
 * Who gives the wounded medical care where the ship is, as a Medic skill, or null for natural healing: a hospital
 * at a class A or B starport (Medic 3), a doctor at C or D (Medic 1), or aboard, a medical bay and a medic.
 */
export function careFor(port: string | null, medicalBay: boolean, crew: readonly CrewMember[]): number | null {
  if (port === "A" || port === "B") return 3;
  if (port === "C" || port === "D") return 1;
  const medic = bestHand(crew, { skill: "Medic", stats: [] }).level;
  return medicalBay && medic >= 0 ? medic : null;
}

/**
 * Who can operate, as the DM to their surgery check (Medic and EDU), or null: surgery needs a hospital or sickbay
 * (Core p82). A starport's (as careFor: Medic 3 at A and B, 1 at C and D, EDU taken as +0), or aboard, the medical
 * bay and the best Medic.
 */
export function surgeonFor(port: string | null, medicalBay: boolean, crew: readonly CrewMember[]): number | null {
  if (port === "A" || port === "B") return 3;
  if (port === "C" || port === "D") return 1;
  const h = bestHand(crew, { skill: "Medic", stats: ["EDU"] });
  return medicalBay && h.m && h.level >= 0 ? h.dm : null;
}
