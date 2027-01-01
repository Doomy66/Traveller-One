/**
 * The crew as time and the voyage treat them: hurt in a landing, healing, the cold of a ship without power, years
 * aboard, and leaving when they aren't paid. Each takes the game and the crew and gives both back (tick.ts puts them
 * in the save), or null when nothing has changed.
 */

import { cr, possessive, plural } from "./text";
import { logWith } from "./logarchive";
import { type GameState } from "./game";
import { asPost, rolesText, type CrewMember, payUnsalaried } from "./crew";
import { d6, dice } from "./rules";
import { applyWounds, firstAid, healCrew, mending, careFor, surgeonFor, placesFor, wound, markDead, deathOf, deathLine, withDeaths, type Death } from "./injury";
import { estateOfTheDead, stakeOf, SHARE_CR, canLeave, holdingOf, ownCash, takesAlong, worth, memberKey, rekeyMember, syncPooled } from "./funds";
import { newlyDead } from "./fights";
import { mortgageState, settleIfPaid } from "./mortgage";
import { contractFrom, contractPaid, contractPay, moraleDM, payState, crewLeaves, tallyOf } from "./payroll";
import { type Universe } from "./universe";
import { dayOf, addDays } from "./calendar";
import { atStarport, navalHospital } from "./bases";
import { atCorsairBase } from "./corsair";
import { hereOf } from "./whereabouts";
import { SHIP } from "./ship";
import { PAX_LIFE, sendSos } from "./sos";
import { ageNow, termsDue, termPension, termsOf, AGEING_FROM, ANAGATHICS_CR, serveTerm, type TermPlan, type AnagathicsPay } from "./ageing";
import { hashByChar, rng, diceFrom } from "./seeded";
import { withHud, alertIf, type HudLine } from "./hudlines";
import { now, powerOn } from "./gameclock";
import { logged, loggedOn, logDate, loggedInOrder } from "./shiplog";
import { stopFastForward } from "./fastforward";
import { booked } from "./books";

/** The game and the crew after something has happened to them. */
export interface Both { g: GameState; crew: CrewMember[] }

/**
 * Crew hurt in a rough wilderness landing (landing.ts, Companion p92): the table's dice of damage to each of them
 * (strapped in), the dead's shares and credits seen to as after a fight, and first aid as the dust settles.
 */
export function hurtInLanding(g: GameState, crew: CrewMember[]): Both | null {
  const h = g.ship.hurt;
  if (!h) return null;
  // Those aboard: not a prize crew sailing another ship (playtest, 14 December 2026: hurt in our landing on Iron).
  const hits = crew.filter((m) => !m.dead && !m.away).map((m) => ({ name: m.name, dmg: dice(h.dice) }));
  const { hurt: _done, ...ship } = g.ship;
  return crewHurt({ ...g, ship }, crew, hits, h.how, true);
}

/** Crew hurt at once: the wounds, the dead's shares and credits seen to, first aid where it helps (`aid`), all in the log and on the HUD. */
export function crewHurt(g: GameState, crew: CrewMember[], hits: readonly { name: string; dmg: number }[], how: string, aid: boolean): Both {
  const w = applyWounds(crew, hits, g.date, how);
  let after = estateOfTheDead(g, newlyDead(crew, w.crew), mortgageState(g).paidOff);
  const fa = aid ? firstAid(w.crew, hits, after.date, dice, moraleDM(after)) : { crew: w.crew, lines: [] };
  const lines = [...w.lines, ...fa.lines];
  after = withHud({ ...after, ship: { ...after.ship, log: logWith(after.ship.log, ...lines.map((l) => `${logDate(after)} ${l}`).reverse()) } }, [...w.lines.map((l) => ({ alert: l })), ...fa.lines]);
  return { g: withDeaths(after, w.deaths), crew: fa.crew };
}

/**
 * The wounded heal as the days pass (injury.ts): medical care at a starport (docked or landed), natural healing
 * elsewhere, a day at a time; anyone fully healed is noted in the log.
 */
export function healed(g: GameState, crew: CrewMember[], u: Universe): Both | null {
  // With the power out (sos.ts) nobody heals, medical bay or not: it is dark too.
  if (g.ship.powerOut || !crew.some((m) => m.wounds && !m.dead)) return null;
  const port = hospitalAt(g, crew, u);
  const roll = (who: string, day: number) => (hashByChar(`${who}|${day}|heal`) % 6) + 1;
  // Aboard, a medical bay takes three patients a bay, the worst hurt first.
  const heal = (list: readonly CrewMember[], to: string, at: string | null) => { const x = careBy(g, crew, at); return healCrew(list, to, x.care, roll, x.surgeon, x.places); };
  // The days under way, up to the trip's or jump's end, at the ship's own care; the rest where she is now.
  const under = g.ship.cameIn && port ? heal(crew, g.ship.cameIn, null) : null;
  const here = heal(under?.crew ?? crew, g.date, port);
  const r = here ? { crew: here.crew, lines: [...(under?.lines ?? []), ...here.lines] } : under;
  if (!r) return null;
  // Whoever isn't mending is said, with the reason, once until they do (the user's, 28 December 2026: one lay unconscious for weeks and nobody said why).
  const stuck = r.crew.flatMap((m) => { const x = outlook(g, r.crew, u, m); return x?.stuck ? [{ name: m.name, text: x.text }] : []; }), told = g.ship.unmending ?? [];
  const news = stuck.filter((x) => !told.includes(x.name)).map((x) => `${x.name} is ${x.text}.`), { unmending: _u, ...ship } = g.ship, next: GameState = stuck.length || told.length ? { ...g, ship: { ...ship, ...(stuck.length ? { unmending: stuck.map((x) => x.name) } : {}) } } : g;
  const lines = [...r.lines, ...news], after = lines.length ? { ...next, ship: { ...next.ship, log: logged(next, ...lines) } } : next;
  return { crew: r.crew, g: news.length ? withHud(after, news.map((l) => ({ alert: l }))) : after };
}
/** The class of the hospital the ship is at, or null: a starport's (docked or landed); or, docked at a naval base with ex-Navy aboard, its advanced one, care as at class A (bases.ts). */
const hospitalAt = (g: GameState, crew: readonly CrewMember[], u: Universe): string | null => (navalHospital(g, [...crew]) ? "A" : !g.ship.trip && atStarport(g.ship.loc) ? hereOf(u, g).uwp[0] ?? "X" : null);
/** Who treats the wounded there, or aboard: a medical bay takes three patients a bay, the worst hurt first. */
const careBy = (g: GameState, crew: readonly CrewMember[], port: string | null) => ({ care: careFor(port, SHIP.medicalBays, crew), surgeon: surgeonFor(port, SHIP.medicalBays, crew, moraleDM(g)), places: placesFor(port, SHIP.medicalBays) });
/** How somebody's wounds are doing, where the ship is now (injury.ts mending). */
export function outlook(g: GameState, crew: readonly CrewMember[], u: Universe, m: CrewMember): { text: string; stuck: boolean } | null {
  if (!m.wounds || m.dead) return null;
  if (g.ship.powerOut) return { text: "not mending: the power is out", stuck: true };
  const { care, surgeon, places } = careBy(g, crew, hospitalAt(g, crew, u));
  return mending(m, crew, care, surgeon, places);
}

/**
 * The power aboard (sos.ts). Once the plant's fuel is gone and it fails, low passengers die as their berths go cold,
 * and everyone else aboard takes 1D damage a day (no healing: the medical bay is dark too) until it is back: the dead
 * stay aboard (crew.ts dead), the passengers die together once their days add up to PAX_LIFE. With nobody left alive
 * and no SOS sent, the ship's computer sends it. Null: nothing new.
 */
export function powerTick(g: GameState, crew: CrewMember[], u: Universe): Both | null {
  const po = g.ship.powerOut, live = now(g);
  const logOf = (x: GameState, lines: readonly string[]) => loggedOn(x, live.date, ...[...lines].reverse());
  if (powerOn(live)) {
    if (!po) return null;
    const { powerOut: _p, ...ship } = g.ship;
    // Healing starts again from today: the days without power healed nobody.
    const line = "The power is back on.";
    return { crew: crew.map((m) => (m.wounds && !m.dead ? { ...m, wounds: { ...m.wounds, since: live.date } } : m)),
      g: withHud({ ...g, ship: { ...ship, log: logOf(g, [line]) } }, [line]) };
  }
  const today = dayOf(live.date);
  if (!po) {
    const low = (g.ship.passengers ?? []).filter((p) => p.passage === "low").reduce((t, p) => t + p.count, 0);
    const lines = ["The power plant's fuel is gone, and the power has failed: no heat, no air scrubbers, no medical bay. Everyone aboard takes 1D damage a day until it is back."];
    if (low) lines.push(`The low berths went cold with it: the ${plural(low, "low passenger")} in them died.`);
    const passengers = (g.ship.passengers ?? []).filter((p) => p.passage !== "low");
    return { crew, g: stopFastForward(withHud({ ...g, ship: { ...g.ship, passengers, powerOut: { since: live.date, day: today, pax: 0 }, log: logOf(g, lines) } }, lines)) };
  }
  if (today <= po.day) return null;
  // Each day's lines dated that day: a fast-forward can pass several between ticks.
  const lines: HudLine[] = [], dated: string[] = [], deaths: Death[] = [];
  let c = [...crew], pax = po.pax, passengers = g.ship.passengers ?? [];
  for (let d = po.day + 1; d <= today; d++) {
    const date = addDays(po.since, d - dayOf(po.since)), took: string[] = [], day: string[] = [];
    c = c.map((m) => {
      if (m.dead || m.away) return m;
      const dmg = d6(), w = wound(m, dmg, date);
      if (w.dead) { const x = deathOf(m, "by the cold and the foul air, the power gone", date); deaths.push(x); day.push(deathLine(x)); return markDead(m, date); }
      took.push(`${m.name} ${dmg}`);
      return w.m;
    });
    if (took.length) day.unshift(`Day ${d - dayOf(po.since)} without power: ${took.join(", ")} damage.`);
    const n = passengers.reduce((t, p) => t + p.count, 0);
    if (n) { pax += d6(); if (pax >= PAX_LIFE) { day.push(`The ${plural(n, "passenger")} aboard died of the cold and the foul air.`); passengers = []; } }
    lines.push(...day.map((l) => alertIf(deaths.some((x) => deathLine(x) === l), l)));
    dated.push(...day.map((l) => `${date} ${l}`));
  }
  const killed = newlyDead(crew, c), paxDied = passengers.length < (g.ship.passengers ?? []).length;
  let next: GameState = { ...g, ship: { ...g.ship, passengers, powerOut: { ...po, day: today, pax } } };
  const allDead = killed.length > 0 && !c.some((m) => !m.dead && !m.away);
  next = { ...next, ship: { ...next.ship, log: logWith(next.ship.log, ...dated.reverse()) } };
  if (killed.length) next = estateOfTheDead(next, killed, mortgageState(next).paidOff);
  next = withDeaths(next, deaths);
  const hud = [...lines];
  if (allDead && !next.ship.sos) {
    // Nobody left to send it: the ship's computer does, when no one answers it (house rule: never stuck for good).
    const here = hereOf(u, next);
    const s = sendSos(next, u, here, d6);
    if (typeof s !== "string") { next = s.g; hud.push(`With nobody left alive, the ship's computer sent the SOS itself. ${s.lines[0]}`); }
  }
  if (allDead) {
    const line = `No one aboard is left alive.${next.ship.sos ? ` The ${next.ship.sos.rescuer} will still carry her to ${next.ship.sos.port}: hire a new crew there (Admin).` : ""}`;
    next = { ...next, ship: { ...next.ship, log: logOf(next, [line]) } };
    hud.push(line);
  }
  return { crew: c, g: killed.length || paxDied ? stopFastForward(withHud(next, hud)) : withHud(next, hud) };
}

/** Why the account can't let one of the crew go now: their stake in the ship, or their pay to the end of their three months; or null. */
export const whyStay = (g: GameState, m: CrewMember): string | null => {
  if (!canLeave(g, m)) return cantGo(g, m);
  const due = contractPay(g, m), all = due + takesAlong(g, m);
  return due && g.ship.credits < all ? `${m.name} can't be let go: they are owed ${cr(due)}, their pay to the end of their three months on ${m.contract}${all > due ? `, and ${cr(all - due)} of their own` : ""}, and the account holds ${cr(Math.max(0, Math.round(g.ship.credits)))}.` : null;
};
/** Why a stakeholder can't be let go or replaced: their shares, and what the account holds. */
const cantGo = (g: GameState, m: CrewMember) => {
  const n = stakeOf(g, m), pot = worth(g, holdingOf(g, m));
  return `${m.name} can't be let go: their ${plural(n, "ship share")} in the paid-off ship must be paid out as they leave, ${cr(n * SHARE_CR)}${pot ? ` (and their part of the account, ${cr(pot)})` : ""}, and the account holds ${cr(Math.max(0, Math.round(g.ship.credits)))}.`;
};

/**
 * Crew who want to leave (walking off unpaid, or having asked before), at a starport. They go, taking what they
 * pooled, unless they hold a stake in the paid-off ship the account can't pay out (the user's rule, 22 November
 * 2026): then they stay aboard refusing duty, still drawing their pay, until it can (crew.ts refusing).
 */
function leavers(g: GameState, crew: CrewMember[], u: Universe, wanting: readonly CrewMember[], why: string, unpaid = false): Both | null {
  const here = hereOf(u, g).name;
  const going: CrewMember[] = [], staying = new Map<CrewMember, CrewMember>();
  let owed = 0;
  for (const m of wanting) {
    if (canLeave(g, m, owed)) { going.push(m); owed += takesAlong(g, m); }
    else if (!m.refusing) staying.set(m, { ...m, refusing: g.date });
  }
  if (!going.length && !staying.size) return null;
  const lines = [
    ...going.map((m) => `${m.name} (${rolesText(m)}) ${m.refusing ? `left at ${here}, the account able to pay out their ship shares at last` : `walked off at ${here}: ${why}`}.`),
    ...[...staying.keys()].map((m) => `${m.name} (${rolesText(m)}) wants to leave (${why}), but the account can't pay out their ${plural(stakeOf(g, m), "ship share")} (${cr(stakeOf(g, m) * SHARE_CR)}): they stay aboard, refusing duty, on full pay, until it can.`),
  ];
  // Walking off unpaid, they go without their pay (crewLeaves): their part of the arrears counted so far goes with them
  // (payroll.ts tallyPay keeps the rest at what was owed when each pay day fell due).
  const a = g.ship.payArrears, forfeit = unpaid && a ? tallyOf(going, a) : 0;
  const payArrears = a && forfeit ? { ...a, cr: Math.max(0, a.cr - forfeit) } : a;
  return { crew: crew.filter((m) => !going.includes(m)).map((m) => staying.get(m) ?? m),
    g: { ...g, ship: { ...g.ship, payArrears, log: loggedInOrder(g, ...lines) } } };
}

/**
 * Unpaid crew (house rule): arriving at a starport with two or more months' pay
 * owed, each crew member rolls 2D + the months owed and on 12+ walks off,
 * leaving without their pay (payroll.ts crewLeaves).
 */
export function walkOff(g: GameState, crew: CrewMember[], u: Universe): Both | null {
  if (!crew.length) return null;
  const months = payState(g, crew).months;
  if (months < 2) return null;
  const roll2d = (who: CrewMember) => diceFrom(rng(who.name, who.upp, g.date, g.at, "walkoff")).roll(2);
  // Not anyone off with a prize, who isn't here to go; and the last of them stays, as nobody can let them go (letCrewGo).
  const here = crew.filter((m) => !m.dead && !m.away);
  const wanting = here.filter((m) => crewLeaves(roll2d(m), months));
  if (wanting.length && wanting.length === here.length) wanting.shift();
  if (!wanting.length) return null;
  return leavers(g, crew, u, wanting, `${months} months' pay owed`, true);
}

/** Those refusing duty, at a starport: they go if the account can now pay out their stake in the ship. */
export function refusersLeave(g: GameState, crew: CrewMember[], u: Universe): Both | null {
  const here = crew.filter((m) => !m.dead && !m.away), waiting = here.filter((m) => m.refusing);
  if (waiting.length && waiting.length === here.length) waiting.shift();
  return waiting.length ? leavers(g, crew, u, waiting, "still wanting to leave") : null;
}

/** What one of the crew's terms aboard came to. */
export interface TermServed { name: string; lines: string[]; died: boolean }

/**
 * Every term aboard ended, seen to at once (ageing.ts serveTerm), in crew order: anagathics paid for those who roll
 * for ageing (the ship's account, or their own cash while it lasts), an ageing crisis's care from the account if it
 * can (else they die: their shares and credits seen to as for anyone killed, funds.ts estateOfTheDead). Records
 * changed in UPP or age keep their money and stake (funds.ts rekeyMember), and the log has a line for each. `after` puts
 * it on the crew as they are once the rolls are in.
 */
export async function termsServed(g0: GameState, due: { m: CrewMember; plan: TermPlan }[], pay: AnagathicsPay): Promise<{ results: TermServed[]; after: (crew: CrewMember[]) => Both }> {
  let g = g0;
  let credits = g.ship.credits;
  const results: TermServed[] = [], dead: CrewMember[] = [], moved: [string, string][] = [];
  const changed = new Map<CrewMember, CrewMember>();
  for (const { m: was, plan } of due) {
    let m = was, died = false;
    // What of their cash is in the ship's account isn't theirs to spend on drugs.
    const inPot = (was.benefits?.cash ?? 0) - ownCash(g0, was);
    const lines: string[] = [];
    for (let k = termsDue(was, g.date); k > 0 && !died; k--) {
      let ana = false;
      // Their pension for the term's four years, into their own cash first (the user's, 12 December 2026).
      const pension = termPension(m);
      if (pension > 0) {
        m = { ...m, benefits: { ...m.benefits, cash: (m.benefits.cash ?? 0) + pension } };
        lines.push(`Pension for the term: ${cr(pension)} (${cr(pension / 4)} a year) into their own cash.`);
      }
      if (termsOf(m) + 1 >= AGEING_FROM && pay !== "none") {
        const own = Math.max(0, (m.benefits?.cash ?? 0) - inPot);
        if (pay === "ship") { credits -= ANAGATHICS_CR; ana = true; lines.push(`Anagathics for the term: ${cr(ANAGATHICS_CR)} from the ship's account.`); }
        else if (own >= ANAGATHICS_CR) { m = { ...m, benefits: { ...m.benefits, cash: own + inPot - ANAGATHICS_CR } }; ana = true; lines.push(`Anagathics for the term: ${cr(ANAGATHICS_CR)} of their own.`); }
        else lines.push(`No anagathics: ${cr(own)} of their own, short of ${cr(ANAGATHICS_CR)}.`);
      }
      const r = await serveTerm(m, plan, { ship: SHIP.name, anagathics: ana });
      lines.push(...r.lines);
      m = r.m;
      if (r.crisisCr) {
        if (credits >= r.crisisCr) { credits -= r.crisisCr; lines.push(`The ship's account paid the ${cr(r.crisisCr)} for their care.`); }
        else { died = true; lines.push(`The account couldn't pay the ${cr(r.crisisCr)} for their care, and ${was.name} died.`); }
      }
    }
    results.push({ name: was.name, lines, died });
    if (died) dead.push(was);
    else { changed.set(was, m); moved.push([memberKey(was), memberKey(m)]); }
  }
  // The dead stay aboard until replaced (crew.ts dead).
  // By who they are, not by the record in hand: the crew may have been read again since (paid from the bridge), with
  // some of that pay put by.
  const crewAfter = (crew: CrewMember[]) => crew.map((x) => {
    const k = memberKey(x), was = [...changed.keys(), ...dead].find((m) => memberKey(m) === k), m = was && changed.get(was);
    if (!was) return x;
    if (!m) return markDead(x, g0.date);
    const more = (x.benefits?.cash ?? 0) - (was.benefits?.cash ?? 0);
    return more ? { ...m, benefits: { ...m.benefits, cash: Math.max(0, (m.benefits.cash ?? 0) + more) } } : m;
  });
  g = { ...g, ship: { ...g.ship, credits, books: booked(g.ship, "medical", credits - g.ship.credits) } };
  for (const [from, to] of moved) g = rekeyMember(g, from, to);
  if (dead.length) g = withDeaths(estateOfTheDead(g, dead, mortgageState(g).paidOff), dead.map((m) => deathOf(m, "of ageing, their care more than the account could pay", logDate(g), "died")));
  const lines = results.map((x) => `${possessive(x.name)} term${x.lines.filter((l) => /^Term \d+/.test(l)).length > 1 ? "s" : ""} aboard: ${x.lines.join(" ")}`);
  g = { ...g, ship: { ...g.ship, log: loggedInOrder(g, ...lines) } };
  return { results, after: (crew) => ({ g, crew: crewAfter(crew) }) };
}

/**
 * Crew on Cr0 in a post the crew table now pays (crew.ts payUnsalaried: a scientist, before the house rule of
 * 2026-11-27 gave them Cr4,000) are put on their post's salary, and the log says so.
 */
export function postsPaid(g: GameState, crew: CrewMember[]): { g: GameState; crew: CrewMember[] } | null {
  const r = payUnsalaried(crew);
  if (!r) return null;
  const lines = r.who.map((w) => `${w.name} now draws ${cr(w.salary)} every four weeks as ${w.post}: the post had no salary before.`);
  return { crew: r.crew, g: { ...g, ship: { ...g.ship, log: logged(g, ...lines) } } };
}

/** The crew's pooled benefits brought into line with who is aboard and the settings. */
export function pooledInLine(g: GameState, crew: CrewMember[]): Both {
  // Cashed out while still aboard (pooled credits turned off): what they took is their own cash now, so turning pooling
  // back on buys them in with it.
  const cashedOut = new Map<string, number>();
  const synced = syncPooled(g, crew, cashedOut) ?? g;
  const withCash = (m: CrewMember) => { const took = cashedOut.get(memberKey(m)); return took !== undefined && m.benefits ? { ...m, benefits: { ...m.benefits, cash: took } } : m; };
  const after = cashedOut.size ? crew.map(withCash) : crew, former = synced.ship.formerCrew;
  const paid: GameState = cashedOut.size && former ? { ...synced, ship: { ...synced.ship, formerCrew: former.map((f) => ({ ...f, m: withCash(f.m) })) } } : synced;
  // New hires' shares can cover what is left of the mortgage: settled then, the stakes recorded (mortgage.ts).
  return { g: settleIfPaid(paid) ?? paid, crew: after };
}

// ---- Let go ------------------------------------------------------------------------------

type FormerCrew = NonNullable<GameState["ship"]["formerCrew"]>[number];

/** How long crew let go stay at the port looking for a berth, to be hired back (house rule): four weeks. */
const FORMER_DAYS = 28;

/** Crew let go at this port in the last FORMER_DAYS, still looking for a berth here (ShipState.formerCrew). */
export const formerHere = (g: GameState): FormerCrew[] => (g.ship.formerCrew ?? []).filter((f) => f.at === g.at && !!f.base === atCorsairBase(g) && dayOf(g.date) - dayOf(f.date) <= FORMER_DAYS);

/** Someone let go, or replaced: they stay at the port, and the stale entries go. */
export function withFormer(g1: GameState, m: CrewMember): GameState {
  const kept = (g1.ship.formerCrew ?? []).filter((f) => dayOf(g1.date) - dayOf(f.date) <= FORMER_DAYS);
  return { ...g1, ship: { ...g1.ship, formerCrew: [...kept, { at: g1.at, date: g1.date, m, ...(atCorsairBase(g1) ? { base: true as const } : {}) }] } };
}

/** One of them hired again: off the list. */
export const withoutFormer = (g1: GameState, f: FormerCrew): GameState =>
  ({ ...g1, ship: { ...g1.ship, formerCrew: (g1.ship.formerCrew ?? []).filter((x) => x.m.name !== f.m.name || x.date !== f.date || x.at !== f.at) } });

/**
 * One of them back aboard at `post`: at its pay, as anyone is; the age they are now, their time aboard counted from
 * today; and nothing left of why they went (refusing duty) or of being away.
 */
export function backAboard(g: GameState, m: CrewMember, post: string): { m: CrewMember; g: GameState } {
  const { termsAboard: _t, refusing: _r, away: _a, contract: _c, ...was } = m;
  const placed = (() => { try { return asPost(was, post); } catch { return { ...was, post }; } })();
  const back: CrewMember = { ...placed, posts: [], age: ageNow(m, g.date), joined: g.date, contract: contractFrom(g.date), lookKey: m.lookKey ?? `${m.name}|${m.upp}|${m.age}` };
  return { m: back, g: rekeyMember(g, memberKey(m), memberKey(back)) };
}

/** One of the crew let go at a port, to look for a berth there, or one of the dead given into its care. A string: why not. */
export function letCrewGo(g: GameState, crew: CrewMember[], m: CrewMember, port: string): Both | string {
  if (g.ship.raid) return "Not with a fight on foot under way (Sensors).";
  const stays = m.dead ? null : whyStay(g, m);
  if (stays) return stays;
  // Never an empty ship: she went on trading, flying and fighting with nobody aboard (playtest, 16 December 2026).
  if (!m.dead && !crew.some((x) => x !== m && !x.dead && !x.away)) return `${m.name} is the last of the crew aboard: hire somebody else first.`;
  const line = m.dead ? `${m.name} (${rolesText(m)}), dead since ${m.dead}, given into the care of ${possessive(port)} port.` : `Let ${m.name} go at ${port}.`;
  const said = { ...g, ship: { ...g.ship, log: logged(g, line) } }, next = contractPaid(said, m);
  return { g: m.dead ? next : withFormer(next, m), crew: crew.filter((x) => x !== m) };
}
