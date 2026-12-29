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
import { rollFor } from "./rolling";
import { bestHand, ehexDigit, handDMs, handOf, skillCheck, checkText, chance } from "./skills";
import { dayOf } from "./calendar";
import type { GameState } from "./game";
import { partyText, possessive, plural } from "./text";

export type Phys = "STR" | "DEX" | "END";
const PHYS: readonly Phys[] = ["STR", "DEX", "END"];

/** A characteristic's DM (Core p8). */
export function charDM(v: number): number {
  return v <= 0 ? -3 : v <= 2 ? -2 : v <= 5 ? -1 : v <= 8 ? 0 : v <= 11 ? 1 : v <= 14 ? 2 : 3;
}

/** STR, DEX and END as the UPP has them, unhurt. */
export function physOf(m: CrewMember): Record<Phys, number> {
  const at = (i: number) => ehexDigit(m.upp[i]);
  return { STR: at(0), DEX: at(1), END: at(2) };
}

/** What is left of each, wounds taken off. */
export function currentPhys(m: CrewMember): Record<Phys, number> {
  const p = physOf(m), w = m.wounds;
  return { STR: p.STR - (w?.STR ?? 0), DEX: p.DEX - (w?.DEX ?? 0), END: p.END - (w?.END ?? 0) };
}

/** Out of it: STR or DEX brought down to 0. Somebody rolled or aged to 0 with no wound to it is only that weak: they were out cold in every fight and at work the rest of the time (playtest, 29 December 2026). */
export const unconscious = (m: CrewMember) => { const c = currentPhys(m); return (["STR", "DEX"] as const).some((k) => c[k] <= 0 && (m.wounds?.[k] ?? 0) > 0); };

/** The member with their wounds and the DMs that follow from them. */
export function withWounds(m: CrewMember, w: Record<Phys, number> | undefined, since: string): CrewMember {
  const p = physOf(m);
  const clean = !w || PHYS.every((k) => (w[k] ?? 0) <= 0);
  const next: CrewMember = { ...m, dm: { ...m.dm } };
  // Never more than there is to lose: a characteristic edited down, or aged, under old wounds.
  const lost = (k: Phys) => (clean ? 0 : Math.min(p[k], w![k]));
  if (clean) delete next.wounds; else next.wounds = { STR: lost("STR"), DEX: lost("DEX"), END: lost("END"), since };
  for (const k of PHYS) next.dm[k] = charDM(p[k] - lost(k));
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

/**
 * A wound as a fight leaves it: the points lost, END first (hurtPhys), or, from a fight on foot, just where each went
 * (`spread`), as its own rounds settled that. `raw`: how much of it had no first
 * aid in the fight, where some did.
 */
export interface Hit { name: string; dmg: number; spread?: Record<Phys, number>; raw?: number }
/** What is left after a hit. */
export const afterHit = (phys: Readonly<Record<Phys, number>>, h: Pick<Hit, "dmg" | "spread">): Record<Phys, number> =>
  h.spread ? { STR: Math.max(0, phys.STR - h.spread.STR), DEX: Math.max(0, phys.DEX - h.spread.DEX), END: Math.max(0, phys.END - h.spread.END) } : hurtPhys(phys, h.dmg);

/** Out of it (unconscious or dead), by what is left: STR or DEX at 0; dead with all three at 0. */
export const physDown = (c: Readonly<Record<Phys, number>>): "dead" | "out" | null =>
  c.STR <= 0 && c.DEX <= 0 && c.END <= 0 ? "dead" : c.STR <= 0 || c.DEX <= 0 ? "out" : null;

/**
 * Dead (crew.ts dead): kept on the roster until replaced, every point of STR, DEX and END gone (so nothing counts them
 * as able), off their console, on no pay.
 */
export function markDead(m: CrewMember, date: string): CrewMember {
  const p = physOf(m);
  const { seat: _s, ...rest } = withWounds(m, { STR: p.STR, DEX: p.DEX, END: p.END }, m.wounds?.since ?? date);
  return { ...rest, dead: date, salary: 0 };
}

/** Damage to one person: END first, then the higher of STR and DEX, then the other. Returns them, and whether they died. */
export function wound(m: CrewMember, dmg: number, date: string, spread?: Hit["spread"]): { m: CrewMember; dead: boolean } {
  const cur = afterHit(currentPhys(m), { dmg, ...(spread ? { spread } : {}) });
  const p = physOf(m);
  const w = { STR: p.STR - cur.STR, DEX: p.DEX - cur.DEX, END: p.END - cur.END };
  return { m: withWounds(m, w, m.wounds?.since ?? date), dead: cur.STR <= 0 && cur.DEX <= 0 && cur.END <= 0 };
}

/**
 * A crew member killed: who, at what post, how ("in the fight") and when. Its line in the log is deathLine. `fate` where
 * it wasn't that: `died` of ageing (the log has it in the line for their term), or `lost` in a boarding fight, killed or
 * captured and gone with the other ship.
 */
export interface Death { date: string; name: string; post: string; how: string; fate?: "died" | "lost" }
export const deathOf = (m: CrewMember, how: string, date: string, fate?: Death["fate"]): Death => ({ date, name: m.name, post: m.postName || "crew", how, ...(fate ? { fate } : {}) });
export const deathLine = (d: Death): string => `${d.name} (${d.post}) ${d.fate === "died" ? "died" : `was ${d.fate ?? "killed"}`} ${d.how}.`;
/** The state with them among the last deaths kept, for the bridge's notice. */
export const withDeaths = (g: GameState, deaths: readonly Death[]): GameState => (deaths.length ? { ...g, ship: { ...g.ship, deaths: [...(g.ship.deaths ?? []), ...deaths].slice(-Math.max(20, deaths.length)) } } : g);

/**
 * A fight's wounds landed on the crew: each hit on a named person. The dead stay aboard, marked dead (markDead), until
 * replaced. If that would be all of them, the last to fall survives on a point of END, unconscious. Returns the crew,
 * lines for the log and the dead.
 */
export function applyWounds(crew: readonly CrewMember[], hits: readonly Hit[], date: string, how = "in the fight"): { crew: CrewMember[]; lines: string[]; deaths: Death[] } {
  let out = [...crew];
  const lines: string[] = [], deaths: Death[] = [];
  for (const h of hits) {
    const i = out.findIndex((m) => m.name === h.name);
    if (i < 0 || h.dmg <= 0 || out[i]!.dead) continue;
    const r = wound(out[i]!, h.dmg, date, h.spread);
    if (r.dead && out.filter((m) => !m.dead).length > 1) {
      const d = deathOf(out[i]!, how, date);
      deaths.push(d);
      lines.push(deathLine(d));
      out[i] = markDead(out[i]!, date);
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
  // A whole ship's company hurt at once: the dead and the worst hurt by name, the rest by the count (playtest, 16 December
  // 2026: 206 lines for a rough landing).
  const took = lines.filter((l) => /took \d+ damage\.$/.test(l));
  if (took.length > 12) {
    const all = hits.filter((h) => took.some((l) => l.startsWith(`${h.name} took`))).map((h) => h.dmg);
    return { crew: out, lines: [...lines.filter((l) => !took.includes(l)), `${took.length} aboard were hurt, taking ${Math.min(...all)} to ${Math.max(...all)} damage each.`], deaths };
  }
  return { crew: out, lines, deaths };
}

/** First aid must be begun within a minute of the injury (Core p82): ten six-second rounds. */
const FIRST_AID_ROUNDS = 10;

/**
 * First aid for those hurt at once, in a fight or a landing (Core p82): an Average (8+) Medic check (EDU), taking 1D
 * rounds (Core p74: six seconds each), restoring its Effect in points (at least one); a medikit is taken to be aboard.
 * It must be begun within one minute of the injury, so not everyone may get it. The worst hurt (most points lost) go
 * first, the best Medic takes the first of them, the next best the next, and so on down the crew; each takes the worst
 * still waiting as they finish (the user's order, 2026-11-24). Anyone conscious and on duty gives it, untrained at
 * DM-3, the wounded included and to themselves. A failed attempt restores nothing (house reading: the book's "minimum
 * of one point" taken as a success's) and may be tried again, by whoever is free next, while the minute lasts; a
 * success can't be repeated. Anyone brought round by it lends a hand from then on. The points go where they do most
 * good: making whole first the characteristic nearest whole, so fewer need surgery (all three damaged) or keep someone
 * down. It treats this injury only: no more points back than the patient took in it (older wounds are for healing,
 * below). The book gives the minute after the injury; a fight's six-minute rounds leave no such moment, so the minute
 * is the one after it ends (house rule).
 * `hits` are the injuries (several to one person are added up); `roll(n)` gives nD; `morale` the crew's DM for pay owed
 * (payroll.ts moraleDM).
 */
export function firstAid(crew: readonly CrewMember[], hits: readonly Hit[], date: string, roll: (n: number) => number, morale = 0): { crew: CrewMember[]; lines: string[] } {
  let out = [...crew];
  const lines: string[] = [];
  const taken = new Map<string, number>();
  for (const x of hits) { const n = x.raw ?? x.dmg; if (n > 0) taken.set(x.name, (taken.get(x.name) ?? 0) + n); }
  const lost = (m: CrewMember) => (m.wounds ? m.wounds.STR + m.wounds.DEX + m.wounds.END : 0);
  const member = (name: string) => out.find((m) => m.name === name);
  // The wounded, worst first; each can be started on from `from` (the end of a failed attempt).
  // Not the dead: there's no first aid for them.
  const waiting = [...taken.keys()].filter((n) => member(n)?.wounds && !member(n)?.dead)
    .map((name, i) => ({ name, i, from: 0 }))
    .sort((a, b) => lost(member(b.name)!) - lost(member(a.name)!) || taken.get(b.name)! - taken.get(a.name)! || a.i - b.i);
  if (!waiting.length) return { crew: out, lines };
  // Those who can give it, best first, each free from `free` rounds in.
  const way = { skill: "Medic", stats: ["EDU"] } as const;
  // Those aboard: not a prize crew away on another ship.
  const medics = out.filter((m) => !unconscious(m) && !m.refusing && !m.dead && !m.away).map((m) => ({ name: m.name, free: 0, dm: handOf(m, way).dm }));
  const order = () => medics.sort((a, b) => a.free - b.free || b.dm - a.dm);
  while (waiting.length) {
    order();
    const medic = medics[0];
    if (!medic) break;
    // The worst hurt they can start on now, or the first to be ready if none is.
    let k = waiting.findIndex((x) => x.from <= medic.free);
    if (k < 0) { medic.free = Math.min(...waiting.map((x) => x.from)); continue; }
    if (medic.free >= FIRST_AID_ROUNDS) break;
    const p = waiting.splice(k, 1)[0]!, start = medic.free, took = roll(1);
    medic.free = start + took;
    const i = out.findIndex((m) => m.name === p.name), m = out[i]!;
    const h = handOf(out.find((x) => x.name === medic.name)!, way);
    const dms = [...handDMs(h), ...(morale ? [{ label: "crew unpaid", dm: morale }] : [])];
    const c = skillCheck(medic.name === p.name ? `First aid by ${p.name} on their own wounds` : `First aid for ${p.name} by ${medic.name}`, rollFor(`First aid for ${medic.name === p.name ? "their own wounds" : p.name} (${medic.name})`, 8, dms, roll(2), "First aid"), 8, dms);
    if (!c.success) {
      lines.push(`${checkText(c)}: no good.`);
      p.from = medic.free;
      k = waiting.findIndex((x) => lost(member(x.name)!) < lost(m));
      waiting.splice(k < 0 ? waiting.length : k, 0, p);
      continue;
    }
    const left = { STR: m.wounds!.STR, DEX: m.wounds!.DEX, END: m.wounds!.END };
    const back = Math.min(taken.get(p.name)!, Math.max(1, c.effect));
    let pts = back;
    for (const s of PHYS.filter((x) => left[x] > 0).sort((a, b) => left[a] - left[b])) { const t = Math.min(left[s], pts); left[s] -= t; pts -= t; }
    const was = unconscious(m);
    out[i] = withWounds(m, left, m.wounds!.since ?? date);
    lines.push(`${checkText(c)}: ${plural(back - pts, "point")} back.`);
    // Brought round, they help with the rest.
    if (was && !unconscious(out[i]!) && !out[i]!.refusing) medics.push({ name: p.name, free: medic.free, dm: handOf(out[i]!, way).dm });
  }
  for (const p of waiting) lines.push(medics.length ? `Nobody reached ${p.name} within the minute: no first aid.` : `Nobody was fit to give ${p.name} first aid.`);
  // A whole ship's company hurt (a rough landing with 43 aboard wrote 130 lines): said in one.
  if (lines.length > 12) {
    const better = out.filter((m) => taken.has(m.name) && (lost(m) ?? 0) < (lost(crew.find((x) => x.name === m.name)!) ?? 0)).length;
    return { crew: out, lines: [`First aid for ${taken.size} hurt: ${better} better for it${waiting.length ? `, ${waiting.length} not reached within the minute` : ""}.`] };
  }
  return { crew: out, lines };
}

/**
 * Healing as days pass (Core p82): each wounded member heals for each whole day since their wounds were last
 * looked at. `care` is the Medic skill of whoever gives medical care (careFor), or null for natural healing;
 * `surgeon` the DM (Medic and EDU, and the medical bay's) of whoever can operate there (surgeonFor), or null;
 * `places` how many can have care or surgery on a day (a medical bay's three a bay: High Guard p62; a starport's
 * hospital or doctor takes everyone); `roll` gives 1D.
 *
 * - All three physical characteristics damaged: surgery, a day at a time where there is a hospital or sickbay, an
 *   Average (8+) Medic check (EDU): its Effect in points back (at least one), on the characteristic nearest whole, so
 *   one is soon whole again; failed, 3 more points lost, and the margin it failed by (the book's "3+ the Effect",
 *   read so: house rule), from END. Until one is whole again, no medical care, and natural healing is only the END
 *   DM a day (worse with a negative DM).
 * - One or two damaged: medical care, 3 + END DM + the doctor's Medic a day (or what natural healing would give, where
 *   that comes to nothing: house rule, or END 0 under a Medic 0 never mended), divided evenly; or natural healing,
 *   1D + END DM a day.
 * With fewer places than wounded, the worst hurt (most points lost) have them each day, as first aid takes them
 * (house rule); the rest heal naturally that day.
 */
export function healCrew(crew: readonly CrewMember[], date: string, care: number | null, roll: (who: string, day: number) => number,
  surgeon: number | null = null, places = Infinity): { crew: CrewMember[]; lines: string[] } | null {
  const medic = care ?? 0;
  const lines: string[] = [];
  const to = dayOf(date);
  const healing = crew.map((m, i) => ({ m, i, from: m.wounds ? dayOf(m.wounds.since) : to, left: { STR: m.wounds?.STR ?? 0, DEX: m.wounds?.DEX ?? 0, END: m.wounds?.END ?? 0 }, phys: physOf(m) }))
    // The dead don't heal.
    .filter((h) => h.m.wounds && !h.m.dead && h.from < to);
  if (!healing.length) return null;
  const lost = (h: (typeof healing)[number]) => h.left.STR + h.left.DEX + h.left.END;
  for (let d = Math.min(...healing.map((h) => h.from)) + 1; d <= to; d++) {
    const today = healing.filter((h) => h.from < d && lost(h) > 0);
    if (!today.length) { if (healing.every((h) => lost(h) <= 0)) break; continue; }
    // The places for care or surgery go to the worst hurt.
    const placed = new Set([...today].sort((a, b) => lost(b) - lost(a) || a.i - b.i).slice(0, places));
    for (const h of today) {
      const { m, left, phys } = h, inCare = placed.has(h);
      const endDM = charDM(phys.END - left.END);
      if (left.STR > 0 && left.DEX > 0 && left.END > 0) {
        if (surgeon !== null && inCare) {
          const effect = roll(`${m.name}|surgery`, d) + roll(`${m.name}|surgery2`, d) + surgeon - 8;
          if (effect >= 0) {
            // Back, nearest whole first, so that one is whole again as soon as can be.
            let pts = Math.max(1, effect);
            for (const k of (["STR", "DEX", "END"] as Phys[]).sort((a, b) => left[a] - left[b])) { const t = Math.min(left[k], pts); left[k] -= t; pts -= t; }
            lines.push(`${possessive(m.name)} surgery went well (Medic, Effect +${effect}).`);
          } else {
            const worse = Math.min(phys.END, left.END + 3 - effect) - left.END;
            left.END += worse;
            lines.push(`${possessive(m.name)} surgery went badly (Medic, Effect ${effect}): ${worse ? `${plural(worse, "more point")} lost` : "no worse for it, but no better"}.`);
          }
        } else if (endDM < 0) left.END = Math.min(phys.END, left.END - endDM);
        else { let pts = endDM; for (const k of ["STR", "DEX", "END"] as Phys[]) { const t = Math.min(left[k], pts); left[k] -= t; pts -= t; } }
        continue;
      }
      const cared = care !== null && inCare;
      let pts = Math.max(0, cared ? 3 + endDM + medic : 0, !cared || 3 + endDM + medic < 1 ? roll(m.name, d) + endDM : 0);
      if (cared) {
        // Medical care's points are divided evenly among the damaged characteristics (Core p82): a point to each in
        // turn while any is left.
        while (pts > 0 && (left.STR > 0 || left.DEX > 0 || left.END > 0)) for (const k of ["STR", "DEX", "END"] as Phys[]) if (pts > 0 && left[k] > 0) { left[k]--; pts--; }
      } else for (const k of ["STR", "DEX", "END"] as Phys[]) { const t = Math.min(left[k], pts); left[k] -= t; pts -= t; }
    }
  }
  const out = [...crew], well: string[] = [];
  for (const h of healing) {
    const next = withWounds(h.m, h.left, date);
    if (!next.wounds) well.push(h.m.name);
    out[h.i] = next;
  }
  if (well.length) lines.push(`${partyText(well)} ${well.length === 1 ? "has" : "have"} recovered from their wounds.`);
  return { crew: out, lines };
}

/** How somebody's wounds are doing where the ship is (healCrew's rules): in words, and whether they aren't mending at all. Null with none. `places` go to the worst hurt of `crew`. */
export function mending(m: CrewMember, crew: readonly CrewMember[], care: number | null, surgeon: number | null, places: number): { text: string; stuck: boolean } | null {
  if (!m.wounds || m.dead) return null;
  const { STR, DEX, END } = m.wounds, lost = STR + DEX + END, all = (x: CrewMember) => (x.wounds && !x.dead ? x.wounds.STR + x.wounds.DEX + x.wounds.END : 0), endDM = charDM(physOf(m).END - END);
  const cared = crew.filter((x) => x !== m && all(x) > lost).length < places, days = (rate: number) => plural(Math.max(1, Math.ceil(lost / rate)), "day");
  if (STR > 0 && DEX > 0 && END > 0) {
    const need = "STR, DEX and END are all hurt, so it takes surgery";
    if (surgeon !== null && cared) { const pc = Math.round(chance(surgeon, 8) * 100); return { text: `${need}: ${pc === 100 ? "it will be done here within the day" : `${pc}% a day to go well here, and worse if it doesn't`}`, stuck: false }; }
    const where = surgeon !== null ? "the places here are taken by those worse hurt" : "a starport of class A to D has a hospital, or a medical bay will do with somebody good enough to operate";
    return endDM > 0 ? { text: `${need}, or ${days(endDM)} or so of rest: ${where}`, stuck: false } : { text: `${endDM < 0 ? "getting worse" : "not mending"}: ${need}, and ${where}`, stuck: true };
  }
  const rest = [1, 2, 3, 4, 5, 6].reduce((t, d) => t + Math.max(0, d + endDM), 0) / 6, rate = care !== null && cared ? Math.max(3 + endDM + care, 3 + endDM + care < 1 ? rest : 0) : rest;
  return rate <= 0 ? { text: "not mending: their END is too low to heal without a doctor", stuck: true } : { text: `mending${care !== null && cared ? " with a doctor's care" : ""}, about ${days(rate)}`, stuck: false };
}

/** A medical bay treats up to three patients for each one aboard (High Guard p62: four tons each). */
export const BAY_PLACES = 3;
/** And gives DM+1 to Medic checks made in it (High Guard p62). */
export const BAY_DM = 1;

/**
 * The least DM our own medic operates at (house rule, the corners run: a marine with Medic 0 operated daily at 42%, and
 * made everyone worse): better than even on the 8+, or the wounded wait for a hospital.
 */
const BAY_SURGERY_DM = 1;

/** How many of the wounded can have care or surgery a day where the ship is: everyone at a starport; aboard, three a medical bay. */
export function placesFor(port: string | null, medicalBays: number): number {
  return port && "ABCD".includes(port) ? Infinity : medicalBays * BAY_PLACES;
}

/**
 * Who gives the wounded medical care where the ship is, as a Medic skill, or null for natural healing: a hospital
 * at a class A or B starport (Medic 3), a doctor at C or D (Medic 1), or aboard, a medical bay and a medic who is
 * conscious and on duty.
 */
export function careFor(port: string | null, medicalBays: number, crew: readonly CrewMember[]): number | null {
  if (port === "A" || port === "B") return 3;
  if (port === "C" || port === "D") return 1;
  const medic = bestHand(crew.filter((m) => !unconscious(m)), { skill: "Medic", stats: [] }).level;
  return medicalBays > 0 && medic >= 0 ? medic : null;
}

/**
 * Who can operate, as the DM to their surgery check (Medic and EDU), or null: surgery needs a hospital or sickbay
 * (Core p82). A starport's (as careFor: Medic 3 at A and B, 1 at C and D, EDU taken as +0), or aboard, the medical
 * bay and the best Medic conscious and on duty, with the bay's DM+1 (High Guard p62).
 */
export function surgeonFor(port: string | null, medicalBays: number, crew: readonly CrewMember[], morale = 0): number | null {
  if (port === "A" || port === "B") return 3;
  if (port === "C" || port === "D") return 1;
  // Aboard, the ship's own medic: unpaid, the crew's morale DM (payroll.ts moraleDM) too.
  const h = bestHand(crew.filter((m) => !unconscious(m)), { skill: "Medic", stats: ["EDU"] });
  const dm = h.dm + BAY_DM + morale;
  return medicalBays > 0 && h.m && h.level >= 0 && dm >= BAY_SURGERY_DM ? dm : null;
}
