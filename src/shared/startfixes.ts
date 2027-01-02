/**
 * Old saves put right as the terminal starts: the few fixes that need the charts or the crew (oldsaves.ts has the rest).
 */
import { cap, cr } from "./text";
import { aboutAboard, WRECK_DM, WRECK_TEXT, derelictOf, withFind } from "./encounters";
import type { Play } from "./tick";
import type { Universe } from "./universe";
import type { GameState } from "./game";
import { writeGame } from "./store";
import { berthed, now } from "./gameclock";
import { withoutCopies, datedCrew } from "./crew";
import { writeCrew } from "./crewstore";
import { dayOf, clockHours, addDays } from "./calendar";
import { putByPay, paidPayDays } from "./payroll";
import { logWith } from "./logarchive";
import { repairCashOut } from "./oldsaves";
import { attacksOf, laidUpWithout, lawNow, withLaw, withoutAttacks, authorityOf, stored, powerName, type Offence } from "./law";
import { logged } from "./shiplog";
import { namedPolities } from "./oldpolities";
import { STOCKED, stocked as stockedLocker } from "./ground/locker";
import { CREDITED, creditedCrew } from "./ground/company";
import { tasksLeft } from "./tasks";
import { cancelTasks } from "./fastforward";
import type { MarqueAsk } from "./marque";
import { ENEMIES } from "./polity";
import { timed, payTimes, FAR_SURVEY, FAR_SURVEY_RAISE, WATCH_DAY_CR, type Patron } from "./patrons";

/** In ship.repaired once the raids nobody was left to name us for are off our record (nobodyNamedUs). */
const UNNAMED_RAIDS = "raids with nobody left to name us";
/** A place we took with nobody of theirs getting away, and a Warning for it because "somebody there knew our faces" (siteraid.ts, until 2 January 2027): off the record, by what the log has of it. */
function nobodyNamedUs(g0: GameState): GameState {
  let g: GameState = { ...g0, ship: { ...g0.ship, repaired: [...(g0.ship.repaired ?? []), UNNAMED_RAIDS] } };
  for (const p of g0.ship.patrons ?? []) {
    const s = p.mission.site;
    if (s?.does !== "take" || !s.got || !s.enemy) continue;
    const day = (g0.ship.log ?? []).filter((l) => l.startsWith(`${s.got} `)), taken = day.find((l) => l.includes(`${cap(s.name)} `) && l.includes(" is taken: "));
    if (!taken || taken.includes("got away") || !day.some((l) => l.includes("somebody there knew our faces"))) continue;
    const mine = (o: Offence): boolean => o.mission === p.id && o.crime === "raid", law = lawNow(g, s.enemy);
    if (!attacksOf(law).some(mine)) continue;
    g = laidUpWithout(withLaw(g, s.enemy, withoutAttacks(law, g.date, mine)), s.enemy, mine);
    g = { ...g, ship: { ...g.ship, log: logged(g, `Nobody got away from ${s.name} to name us, so nothing stands against us for it: what ${powerName(s.enemy)} had on us for the raid is withdrawn.`) } };
  }
  return g;
}

/** The game put right with the charts to hand, before anything reads where she is. */
export function gameFixes(P: Play, u: Universe): void {
  const keep = (g: GameState) => { P.game = g; writeGame(g); };
  // A single record of the law goes to the authority where it began (law.ts).
  if (P.game!.ship.law) keep(migrateLaw(P.game!, u));
  // Polities kept by the map's codes, now by name (oldpolities.ts).
  const named = namedPolities(P.game!, u);
  if (named) keep(named);
  // A letter of marque asked for before 0.1.10 (oldMarqueAsk).
  const asked = oldMarqueAsk(P.game!);
  if (asked) keep(asked);
  // A watch on offer from when they were 1D weeks for Cr30,000 each (oldWatch).
  const offers = P.game!.ship.patrons;
  if (offers?.some((p) => oldWatch(p))) keep({ ...P.game!, ship: { ...P.game!.ship, patrons: offers.map((p) => (oldWatch(p) ? timed(u, P.game!, oldWatch(p)!) : p)) } });
  if (!P.game!.ship.repaired?.includes(UNNAMED_RAIDS)) keep(nobodyNamedUs(P.game!));
  // Distant planets' surveys from when they paid twice, not three times: offers and jobs taken alike, once.
  if (!P.game!.ship.repaired?.includes(FAR_SURVEYS_RAISED)) keep(farSurveysRaised(P.game!));
  // A find waited on the captain as an encounter; now she is on the sensors (encounters.ts Derelict), and targeted.
  const ev = P.game!.ship.event;
  if (ev?.kind === "salvage" && !ev.prizeOffer) {
    const { event: _e, ...ship } = P.game!.ship, what = ev.title.replace(/^Salvage: /, "");
    keep(withFind({ ...P.game!, ship }, { ...derelictOf(ev.id, P.game!.date, P.game!.at, /pod/i.test(what) ? null : { what }), aim: true }));
  }
  // A beaten ship's wreck was an encounter of its own, its turrets sold one by one: now a derelict like any other (encounters.ts wreckFind).
  const finds = P.game!.ship.derelicts;
  if (finds?.some((d) => d.beaten && !d.beaten.prizeOffer)) keep({ ...P.game!, ship: { ...P.game!.ship, derelicts: finds.map(({ beaten, ...d }) => (!beaten || beaten.prizeOffer ? { ...d, ...(beaten ? { beaten } : {}) }
    : { ...d, what: "a wreck", dm: WRECK_DM, hurt: WRECK_TEXT, ...aboutAboard(d.tons), loot: { stolen: true as const } })) } });
  // Docking or landing didn't drop the target: berthed, with no chase under way, she goes.
  if (P.game!.ship.target && !P.game!.ship.chase && berthed(P.game!)) { const { target: _t, ...ship } = P.game!.ship; keep({ ...P.game!, ship }); }
  // A chase from before targets were kept (chase.ts): dropped; any course it set is flown to its end.
  if (P.game!.ship.chase && !("stage" in P.game!.ship.chase)) { const { chase: _old, ...ship } = P.game!.ship; keep({ ...P.game!, ship }); }
}

/** In ship.repaired once a game's distant surveys have had their pay raised (farSurveysRaised). */
const FAR_SURVEYS_RAISED = "distant survey pay";

/** The distant planets' surveys on offer or taken, at today's pay (the user's, 23 December 2026), the log saying so for those taken. */
export function farSurveysRaised(g: GameState): GameState {
  const old = (p: Patron) => p.mission.text === FAR_SURVEY && !p.done;
  const patrons = g.ship.patrons?.map((p) => (old(p) ? payTimes(p, FAR_SURVEY_RAISE) : p));
  const log = (patrons ?? []).filter((p) => old(p) && p.taken).reduce((l, p) => logWith(l, `${now(g).date} ${p.who} raised the pay for the survey of ${p.mission.toName} to ${cr(p.mission.pay)}.`), g.ship.log);
  return { ...g, ship: { ...g.ship, ...(patrons ? { patrons } : {}), ...(log ? { log } : {}), repaired: [...(g.ship.repaired ?? []), FAR_SURVEYS_RAISED] } };
}

/** In ship.repaired once a game from before pay was put by (payroll.ts PUT_BY) has had it for the pay days already paid. */
const PUT_BY_BACKDATED = "pay put by";

/** The crew put right, the stored record having been read (`P.crew`); `stored` is false for one just rolled. */
export function crewFixes(P: Play, stored: boolean): void {
  const seed = P.game!.ship.crewSeed;
  if (stored) {
    const once = withoutCopies(P.crew);
    if (once.length !== P.crew.length) { P.crew = once; writeCrew(seed, P.crew); }
    // When each came aboard: crew from before it was kept date from the oldest record in the save (the account's
    // first entry, or the log's oldest line).
    const firsts = [P.game!.ship.ledger?.[0]?.date, P.game!.ship.log?.at(-1)?.slice(0, 8)].filter((d): d is string => !!d && /^\d{3}-\d{4}$/.test(d));
    const oldest = firsts.sort((x, y) => dayOf(x) - dayOf(y))[0] ?? P.game!.date;
    const dated = datedCrew(P.crew, P.game!.date, oldest);
    if (dated) { P.crew = dated; writeCrew(seed, P.crew); }
  }
  // A fifth of each salary put by in the crew's own mustering-out cash (payroll.ts PUT_BY, the user's, 12 December
  // 2026), for the pay days paid before that came in, each since they came aboard: once, in a game from before then.
  if (!P.game!.ship.repaired?.includes(PUT_BY_BACKDATED)) {
    const g = P.game!, since = P.crew.map((m) => m.joined).filter((d): d is string => !!d).sort((x, y) => dayOf(x) - dayOf(y))[0] ?? g.date;
    const by = putByPay(P.crew, paidPayDays(g.ship.payDue, since)), kept = by?.kept ?? 0;
    if (by) P.crew = by.crew;
    const line = `${g.date} A fifth of the crew's pay is now put by in their mustering-out cash each pay day; for the pay days since they came aboard, ${cr(kept)} in all.`;
    P.game = { ...g, ship: { ...g.ship, repaired: [...(g.ship.repaired ?? []), PUT_BY_BACKDATED], ...(kept ? { log: logWith(g.ship.log, line) } : {}) } };
    writeGame(P.game, by?.crew);
  }
  const r = P.crew.length ? repairCashOut(P.game!, P.crew) : null;
  if (r) {
    const crew = r.crew !== P.crew ? (P.crew = r.crew) : undefined;
    P.game = r.g;
    writeGame(P.game, crew);
  }
  // The jobs on foot done before each of the crew had a record of them (ground/company.ts), once.
  if (P.crew.length && !P.game!.ship.repaired?.includes(CREDITED)) {
    P.crew = creditedCrew(P.game!, P.crew);
    P.game = { ...P.game!, ship: { ...P.game!.ship, repaired: [...(P.game!.ship.repaired ?? []), CREDITED] } };
    writeGame(P.game, P.crew);
  }
  // What a ship's locker holds as she is delivered (ground/locker.ts, the user's, 25 December 2026): once, in a new game or an old one.
  if (P.crew.length && !P.game!.ship.repaired?.includes(STOCKED)) { P.game = stockedLocker(P.game!, P.crew, stored); writeGame(P.game); }
}

/**
 * A watch still on offer from before they were 2D days at WATCH_DAY_CR each (the user's, 23 December 2026: 35 days and
 * four jumps for Cr285,000), on the new terms: two days for each of its weeks, paid as those days are now, and the time
 * allowed shorter by as much. None for any other job, or one already taken. Told by its pay: any on the new terms has more.
 */
export function oldWatch(p: Patron): Patron | undefined {
  const m = p.mission;
  if (m.kind !== "monitor" || !m.watch || p.taken || p.done || m.pay >= m.watch * WATCH_DAY_CR) return undefined;
  const weeks = m.watch / 7, watch = weeks * 2, { span, ...rest } = p;
  return { ...rest, mission: { ...m, watch, days: (span ?? m.days) - (m.watch - watch), pay: m.pay + watch * WATCH_DAY_CR - weeks * 30_000 } };
}

/**
 * An old save's single record of the law: it goes to the authority where it began (the last attack, else where
 * hunters were sent, else here).
 */
export function migrateLaw(g: GameState, u: Universe): GameState {
  const old = g.ship.law;
  if (!old) return g;
  const at = old.lastAttack?.at ?? old.hunters?.[0]?.near ?? g.at, w = u.byHex.get(at) ?? u.byHex.get(g.at);
  const { law: _gone, ...ship } = g.ship;
  void _gone;
  const moved = { ...g, ship };
  return w ? withLaw(moved, authorityOf(w), { ...old, ...(stored(moved, authorityOf(w).id) ?? {}) }) : moved;
}

/**
 * A letter asked for under 0.1.10, when the answer was a task that held the ship in port: made an answer to come
 * (marqueAnswer) at the same hour, the task dropped so she can leave, and the letter (if granted) held back till then.
 * Null if there is no such task.
 */
export function oldMarqueAsk(g: GameState): GameState | null {
  const b = g.ship.busy;
  const t = b && tasksLeft(b).find((k) => k.kind === "marque" && k.left > 0);
  if (!t) return null;
  const sp = (t.log ?? "").indexOf(" "), asked = sp > 0 ? t.log!.slice(0, sp) : g.date, line = sp > 0 ? t.log!.slice(sp + 1) : "";
  const ok = / granted us a letter of marque/.test(line);
  const m = g.ship.marque;
  const issuer = ok && m ? m.issuer : Object.entries(g.ship.marqueTried ?? {}).find(([, d]) => d === asked)?.[0];
  const dropped = cancelTasks(g, (k) => k === b!.tasks.find((x) => x.kind === "marque" && x.startH === t.startH));
  if (!issuer || !line) return dropped;
  const n = now(g), dueH = clockHours(n) + t.left, due = addDays(n.date, Math.floor((n.hour + t.left) / 24));
  const { marque: _m, marqueTried, ...ship } = dropped.ship;
  const tried = { ...marqueTried };
  if (!ok) delete tried[issuer];
  const marqueAsked: MarqueAsk = { issuer, name: ok && m ? m.name : powerName(issuer), against: ok && m ? m.against : [...(ENEMIES[issuer] ?? [])],
    at: g.at, asked, due, dueH, ok, line };
  return { ...dropped, ship: { ...ship, ...(ok || !m ? {} : { marque: m }), ...(Object.keys(tried).length ? { marqueTried: tried } : {}), marqueAsked } };
}
