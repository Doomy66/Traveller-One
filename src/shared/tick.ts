/**
 * The game's tick: what falls due as time passes, in the order it is seen to. The terminal runs it (main.ts), on every
 * write of the game (onGame: settle) and five times a second while it is open (outThere, chaseTick); the bridge
 * only draws what it does. Each step reads the game afresh from `P`, since a write runs the whole of settle again
 * before it returns.
 */

import { honoursDue, levelsNow } from "./honours";
import { kmBetween } from "./distance";
import { noticesLapsed } from "./law";
import { corsairNews } from "./corsairstanding";
import { waitTick } from "./waituntil";
import { ruinsFromScans } from "./ruins";
import { crewUnsaved, writeCrew, readCrew } from "./crewstore";
import { parsecs, type Universe } from "./universe";
import { clockHours } from "./calendar";
import { type GameState } from "./game";
import { type CrewMember, backAboard } from "./crew";
import { applyFaults, driveOut, unpowered, autoPayMaintenance, rollPoorMaintenance, overhaulNotice, tallyUpkeep } from "./upkeep";
import { hurtInLanding, postsPaid, pooledInLine, termsServed, healed, refusersLeave, walkOff, powerTick, type TermServed } from "./crewlife";
import type { TermPlan, AnagathicsPay } from "./ageing";
import { payDay } from "./payroll";
import { hazardsDue } from "./hazards";
import { autoPayMortgage, repossessIfDue } from "./mortgage";
import { hereOf, stopHere, systemNow } from "./whereabouts";
import { springBase } from "./basedefence";
import { baseShips } from "./combat/game";
import { tipStep } from "./tipoff";
import { escortHeld, escortJob, springAmbush, navyEscortHome } from "./escort";
import { parkedUpkeep } from "./fleet";
import { marqueAnswer } from "./marque";
import { forgingDue, lawArrives } from "./trade/contraband";
import { berth, atMarket, deliver } from "./trade/market";
import { bunksFreed } from "./trade/passengers";
import { payClaims, resolveEncounters } from "./encounters";
import { OVERHEARD, rumourAt, withRumour, rumourHud, lostJobs, jobsHere, springTrap, lapseOffers } from "./patrons";
import { stationHere } from "./bases";
import { deliveriesHere, targetsArrived, targetsSailOn, springBait, springRival, pirateAtLarge, overdueJobs, escortLost, jobHonours } from "./missionplay";
import { sosTick } from "./sos";
import { placeFinds, struckGo, chaseStep, holdClear } from "./pursuit";
import { thrustChanged } from "./course";
import { startFight, lawFleet, huntersCome } from "./fights";
import { progress, tripPosition, shipPlace, positionOf, isBerthed } from "./travel";
import { times31 } from "./seeded";
import { storyOver } from "./ending";
import { missionLine, withHud } from "./hudlines";
import { inspectionBlock } from "./tasks";
import { now } from "./gameclock";
import { logged } from "./shiplog";
import { stopFastForward, cancelTasks } from "./fastforward";
import { miningStopped } from "./arrive";
import { writeGame, readGame } from "./store";

/** The game being played: whoever runs the tick holds it, and puts each write's outcome back in it (onGame). */
export interface Play { universe: Universe | null; game: GameState | null; crew: CrewMember[] }

/** What the tick shows on the way: a fight begun, a find put on the sensors and targeted, an encounter's report. */
export interface Screens { fight: () => void; found: (id: string) => void; report: (r: { title: string; lines: string[] }) => void }

/** The game as it now is, held and written (with the crew's record, where that changed too). */
function keep(P: Play, g: GameState, crew?: CrewMember[]): void {
  P.game = g; writeGame(g, crew);
}

/** What a rule came to, put in the save: the crew's record and the game, each only if it changed, in one write. False: nothing did. */
export function put(P: Play, r: { g: GameState; crew?: CrewMember[] } | null): boolean {
  if (!r) return false;
  const crew = r.crew && r.crew !== P.crew ? (P.crew = r.crew) : undefined;
  if (r.g !== P.game) keep(P, r.g, crew);
  else if (crew) writeCrew(r.g.ship.crewSeed, crew);
  return true;
}

/** After every write of the game: hurt crew first, then the dangerous goods, the faults, what is delivered here and what is owed. False: one of the first two was seen to, whose own write has run the rest. */
export function settle(P: Play, on: Screens): boolean {
  if (P.game?.ship.hurt) { landingHurt(P); return false; }
  // The dangerous goods aboard (hazards.ts), before any of them come off her.
  if (P.game && put(P, hazardsDue(P.game, P.crew))) return false;
  applyFaults(P.game!);
  arrivals(P, on);
  fallingDue(P);
  return true;
}

/** Crew hurt in a rough landing seen to (crewlife.ts hurtInLanding). */
export const landingHurt = (P: Play): void => { if (P.game) put(P, hurtInLanding(P.game, P.crew)); };

/** Crew back aboard from a prize or a ship brought in: the crew as they then are, for the game's own write; undefined if nobody is. */
export function crewBack(P: Play, names: readonly string[]): CrewMember[] | undefined {
  return names.length ? (P.crew = backAboard(P.crew, names)) : undefined;
}

/** Bring the crew's pooled benefits into line with who is aboard and the settings, anyone in a post newly paid first. */
export function poolFunds(P: Play): void {
  if (!P.game || !P.crew.length) return;
  put(P, postsPaid(P.game, P.crew));
  put(P, pooledInLine(P.game, P.crew));
}

/** The crew's terms aboard served (crewlife.ts termsServed), put in the save. */
export async function processAgeing(P: Play, due: { m: CrewMember; plan: TermPlan }[], pay: AnagathicsPay): Promise<TermServed[]> {
  const r = await termsServed(P.game!, due, pay);
  put(P, r.after(P.crew));
  poolFunds(P);
  return r.results;
}

/** A pay day come (payroll.ts payDay), as the clock runs. */
export function payday(P: Play): boolean {
  // Paid first, where it is automatic, or a period the account covers is counted as missed (and two in one leap paid as one).
  const t = P.game && (autoPayMaintenance(P.game) ?? tallyUpkeep(P.game));
  if (t) keep(P, t);
  return !!P.game && P.crew.length > 0 && put(P, payDay(P.game, P.crew));
}

/** A wait's end (waituntil.ts waitTick): the bridge watches for it ten times a second, the terminal with the rest, as the bridge may not be open. */
export function waitWatch(P: Play): void {
  const w = P.game && waitTick(P.game);
  if (w) keep(P, w);
}

/** The crew and the game read again: the other window changed the crew's record (paid from the bridge, they put some by). */
export function crewChanged(P: Play): void {
  if (!P.game || crewUnsaved()) return;
  P.game = readGame() ?? P.game; P.crew = readCrew(P.game.ship.crewSeed) ?? P.crew;
}

/** What is owed and due, one at a time (each write runs the rest): the mortgage, the bank, ships laid up, a letter of marque's answer, maintenance; then the wounded heal. */
export function fallingDue(P: Play): void {
  if (!P.game || P.game.ship.jump) return;
  const mortgage = autoPayMortgage(P.game);
  if (mortgage) { keep(P, mortgage); return; }
  const repo = P.universe ? repossessIfDue(P.game, hereOf(P.universe, P.game)) : null;
  if (repo) { keep(P, repo); return; }
  // A ship laid up (fleet.ts): her berthing as it falls due, and the bank taking her past its final demand.
  const laid = parkedUpkeep(P.game);
  if (laid) { keep(P, laid); return; }
  // A letter of marque asked for (marque.ts): its answer, once the time has come.
  const answer = marqueAnswer(P.game);
  if (answer) { keep(P, answer); return; }
  // A corsair base's forger's work done (trade/contraband.ts), wherever we are.
  const forged = forgingDue(P.game);
  if (forged) { keep(P, forged); return; }
  // A naval or scout contact's 10th, 20th or 30th job: the honours it brings (honours.ts), on load as well; a level lost.
  const honoured = P.universe ? honoursDue(P.game, P.universe) ?? levelsNow(P.game, P.universe) : null;
  if (honoured) { keep(P, honoured); return; }
  // The Navy's escort, her trip done (escort.ts).
  const home = navyEscortHome(P.game);
  if (home) { keep(P, home); return; }
  // The jobs out given the service's time, and the Scouts' intelligence (missionplay.ts jobHonours).
  const jobs = P.universe ? jobHonours(P.game, P.universe) : null;
  if (jobs) { keep(P, jobs); return; }
  const lapsed = noticesLapsed(P.game);
  if (lapsed) { keep(P, lapsed); return; }
  const corsairs = corsairNews(P.game);
  if (corsairs) { keep(P, corsairs); return; }
  // Ruins here that a scan from before there were any to find would have shown (ruins.ts).
  const ruins = P.universe ? ruinsFromScans(P.game, P.universe) : null;
  if (ruins) { keep(P, ruins); return; }
  const kept = autoPayMaintenance(P.game);
  if (kept) { keep(P, kept); return; }
  const next = rollPoorMaintenance(P.game);
  if (next) { keep(P, next); }
  // The wounded heal as the days pass (crewlife.ts healed).
  if (P.game && P.universe) put(P, healed(P.game, P.crew, P.universe));
  const bunks = P.game && P.crew.length ? bunksFreed(P.game, P.crew) : null;
  if (bunks) keep(P, bunks);
}

/** What comes of being where she is: the law and the berth, the crew who leave, claims paid, a rumour, jobs done or lost, freight and mail delivered. Then what is out there (outThere). */
export function arrivals(P: Play, on: Screens): void {
  if (!P.game || !P.universe) return;
  // Arrived at a starport: the law there, before anything comes off her.
  if (P.game.ship.lawDue) { keep(P, lawArrives(P.game, P.universe, P.crew)); }
  // Berthing first, on arriving at a starport (and the stay ended on leaving).
  // Arriving: the berth was none, or one left (its week still paid: market.ts berth), and is now one we're at.
  const b0 = P.game.ship.berth, prevAt = b0?.left ? undefined : b0?.at;
  const berthed = berth(P.game, P.universe);
  if (berthed) {
    keep(P, berthed);
    const b1 = berthed.ship.berth;
    // Arriving at a starport: those refusing duty go if their shares can now be paid out; then the unpaid may walk off.
    if (b1 && !b1.left && b1.at !== prevAt) {
      if (put(P, refusersLeave(P.game, P.crew, P.universe))) poolFunds(P);
      if (put(P, walkOff(P.game, P.crew, P.universe))) poolFunds(P);
      // Salvage claims from this system registered with the starport, and paid (encounters.ts payClaims).
      const paid = payClaims(P.game, P.universe);
      if (paid) { keep(P, paid); }
      // A rumour overheard on arriving (patrons.ts, the user's rule: one in three), up on the HUD in its own colour.
      const here = hereOf(P.universe, P.game);
      const seed = `${P.game.ship.crewSeed}|${here.at}|${P.game.date}|overheard`;
      const r = (times31(seed) % 1000) / 1000 < OVERHEARD ? rumourAt(P.universe, P.game, here, seed) : null;
      if (r) { P.game = withHud(withRumour(P.game, r), [rumourHud(r)]); keep(P, { ...P.game, ship: { ...P.game.ship, log: logged(P.game, `Overheard at ${here.name}: ${r.text}`) } }); }
    }
  }
  // A patron's job done here (patrons.ts): paid on time, nothing late; a job whose cargo or passenger is gone, lost.
  const lost = lostJobs(P.game);
  if (lost) { keep(P, lost); }
  // A job's cargo or passenger comes off the ship like any other: not while customs or the police are aboard. A
  // dispatch, data or a report has nothing to bring off, and is handed over at once.
  if (atMarket(P.game) || stationHere(P.game)) {
    const jobs = jobsHere(P.game, hereOf(P.universe, P.game), stationHere(P.game) ?? "port", !!inspectionBlock(P.game), (at) => P.universe!.byHex.get(at));
    if (jobs) { keep(P, withHud(jobs.g, jobs.lines)); }
  }
  const next = deliver(P.game, P.universe);
  if (next) { keep(P, next); }
  // A mission's delivery away from the patron (missionplay.ts): a cargo, data or a person handed over, a hijacked ship
  // handed in, her prize crew back aboard.
  const dl = deliveriesHere(P.game, hereOf(P.universe, P.game));
  if (dl) { keep(P, withHud(dl.g, dl.lines.map(missionLine)), crewBack(P, dl.back)); }
  outThere(P, on);
}

/**
 * Stranded (sos.ts): the rescue's progress, then the power as it fails and comes back (crewlife.ts powerTick).
 */
function rescueTick(P: Play): void {
  if (!P.game || !P.universe || P.game.ship.jump) return;
  // The clock as it runs (gameclock.ts now): a fast-forward moves it, and burns the plant's fuel, before the state's own
  // date settles at its end, so a week's wait would pass the power failing by.
  const due = sosTick(P.game, P.universe, now(P.game).date);
  // Set down at the port: the clock first moved on to now, and anything waited through is over, so the port's bills and
  // news are dated from today (the corners run: two weeks' berthing at once).
  const r = due?.arrived ? sosTick(cancelTasks(P.game, () => true), P.universe) : due;
  if (r) {
    const from = P.game.at;
    let g = stopFastForward(withHud(r.g, r.lines));
    // Carried to another system, it is as if we had jumped: offers lapse, and a ship in our charge who can't come so far is left behind.
    if (g.at !== from) {
      const p = escortJob(g), a = P.universe.byHex.get(from), b = P.universe.byHex.get(g.at);
      g = lapseOffers(g);
      if (p && a && b && (p.mission.escort.waits || parsecs(a, b) > p.mission.escort.jump)) g = escortLost(g, p.id, p.mission.escort.waits ? "abandoned" : "too far");
      // The Navy's escort was to see us through a jump of our own.
      if (g.ship.navyEscort) { const { navyEscort: _left, ...ship } = g.ship; g = { ...g, ship }; }
    }
    keep(P, g);
  }
  put(P, powerTick(P.game, P.crew, P.universe));
  if (P.game) put(P, hazardsDue(P.game, P.crew));
}

/**
 * Whether the encounters found are being written now. That write runs settle again, and this with it: in a long
 * fast-forward an hour goes by quicker than a write, so each looked for the next hour's inside the last until the
 * stack ran out (found 16 December 2026 with five months in prison). The hours are worked through here instead, one
 * encounter after another, up to now.
 */
let encounterWrite = false;

/**
 * What is out there, and what becomes of the ship herself between ports: finds, a drive knocked out, a rescue, a target
 * come in, the overhaul notice, a trap sprung, then encounters as game time passes (encounters.ts). Each comes up at its
 * own hour, live or fast-forwarded; when one needs the captain (a fight, or an event to answer), a fast-forward stops there.
 */
export function outThere(P: Play, on: Screens): void {
  // Nothing more happens to a ship whose story has ended (playtest: destroyed, and a second hunter still hailed).
  if (!P.game || !P.universe || P.game.ship.pausedAt !== undefined || storyOver(P.game)) return;
  // Our place clear of the jump shadows, fixed once we are there, so it doesn't move as the bodies do (pursuit.ts holdClear).
  const held = holdClear(P.game, P.universe!);
  if (held) { keep(P, held); }
  // A find just met (encounters.ts Derelict): on the sensors where we were.
  const placed = placeFinds(P.game, P.universe!);
  if (placed) {
    // One targeted is picked at Sensors too, so her panel is up there (the user's, 13 December 2026: targeted, but nothing shown).
    const aimed = placed.ship.target;
    if (aimed && aimed !== P.game.ship.target) on.found(aimed.id);
    keep(P, placed);
  }
  // Those that struck to us and were left behind are on their way (pursuit.ts struckGo).
  const off = struckGo(P.game, P.universe!);
  if (off) { keep(P, off); }
  // A pirate we were sent after who struck, and is no longer ours to take: she is at large again (missionplay.ts).
  const loose = pirateAtLarge(P.game);
  if (loose) { keep(P, loose); }
  // The manoeuvre drive knocked out under way (battle damage, a breakdown): she can't hold her course, and stops where
  // she is, adrift; no longer under way, the crew can work on the drive (the user's, 14 December 2026: still flying
  // at Thrust 0).
  const still = P.game.ship.trip && !P.game.ship.combat && !P.game.ship.event ? driveOut(now(P.game)) : null;
  if (still) {
    const s = stopHere(P.game, P.universe!), dry = unpowered(now(P.game)) === "fuel";
    P.game = { ...s, ship: { ...s.ship, log: logged(s, `${still}: she can't hold her course, and drifts where she is until ${dry ? "there is fuel aboard (an SOS at Piloting)" : "it's repaired (Engineering)"}.`) } };
    writeGame(P.game);
  }
  // The ship in our charge can't go on (escort.ts): we stop with her.
  else if (P.game.ship.trip && !P.game.ship.combat && !P.game.ship.event && escortHeld(P.game, false)) {
    const s = stopHere(P.game, P.universe!);
    keep(P, { ...s, ship: { ...s.ship, log: logged(s, `We stopped. ${escortHeld(P.game, false)}.`) } });
  }
  // Damaged but still driving: the trip worked out again at the Thrust she has left (course.ts thrustChanged).
  else if (P.game.ship.trip && !P.game.ship.combat && !P.game.ship.event) {
    const slower = thrustChanged(P.game, P.universe!);
    if (slower) { keep(P, slower); }
  }
  // Stranded (sos.ts): the rescue as the days pass, and the power failing with the plant's fuel. Carried aboard the
  // rescue ship, nothing out here meets her.
  rescueTick(P);
  if (P.game.ship.sos?.aboard) return;
  // A mission's target ship come into the system (missionplay.ts targetsArrived): any fast-forward stops there, and
  // the bridge pings (the user's, 12 December 2026).
  // Those past the end of their routes sail on (missionplay.ts targetsSailOn), first, so she can be placed.
  const sail = P.universe ? targetsSailOn(P.game, P.universe) : null;
  if (sail) { keep(P, sail); }
  const tin = targetsArrived(P.game, now(P.game));
  if (tin) { keep(P, tin); }
  // The annual overhaul four weeks off (upkeep.ts overhaulNotice): once a year, the clock stopped and the bridge pinging.
  const ohn = overhaulNotice(P.game);
  if (ohn) { keep(P, stopFastForward(ohn)); }
  // A patron's betrayal (patrons.ts, roll 66): arrived in the system the job was for, out in space, the ambush is sprung.
  if (!P.game.ship.combat && !isBerthed(P.game.ship.loc)) {
    const t = springTrap(P.game) ?? springBait(P.game);
    if (t) { keep(P, miningStopped(P.game, startFight(t.g, P.crew, P.universe!, t.seed, { cause: t.cause, surprise: true }))); on.fight(); return; }
    // A pirate who found the lost ship with us turns on us (missionplay.ts): pirates, so the fight is lawful.
    const rv = springRival(P.game);
    if (rv) { keep(P, miningStopped(P.game, startFight(rv.g, P.crew, P.universe!, rv.seed, { cause: rv.cause, called: rv.name, range: "medium" }))); on.fight(); return; }
  }
  // A corsair base's ships come out for us (basedefence.ts), under way or not, but not at a berth.
  if (!P.game.ship.combat && !P.game.ship.jump && !P.game.ship.event && !P.game.ship.court && !P.game.ship.raid && (P.game.ship.trip || P.game.ship.baseRoused?.from || !isBerthed(P.game.ship.loc))) {
    const b = springBase(P.game, hereOf(P.universe!, P.game));
    if (b?.fight) { const { seed, ...how } = b.fight; keep(P, miningStopped(P.game, startFight(b.g, P.crew, P.universe!, seed, { ...how, these: baseShips(b.g, P.crew, how.danger) }))); on.fight(); return; }
    if (b) { keep(P, b.g); }
    // Whoever is waiting for the ship in our charge (escort.ts): they see what they are up against first.
    const w = springAmbush(P.game);
    if (w) {
      keep(P, miningStopped(P.game, startFight(w.g, P.crew, P.universe!, w.seed, { cause: w.cause, atH: w.atH, wary: true, strike: true, ...(w.raiders ? { foe: "raiders" as const, orders: true } : {}) })));
      if (P.game.ship.combat) { on.fight(); return; }
    }
  }
  // Word of a rich cargo (tipoff.ts): the warning in port, the roll as she leaves, and those waiting for her.
  for (let i = 0; i < 3 && !P.game.ship.combat; i++) {
    const t = tipStep(P.game, P.crew, P.universe!);
    if (!t) break;
    if (!t.fight) { keep(P, t.g); continue; }
    keep(P, miningStopped(P.game, startFight(t.g, P.crew, P.universe!, t.fight.seed, { cause: "Pirates, told what we carry", atH: t.fight.atH, want: t.fight.want })));
    if (P.game.ship.combat) { on.fight(); return; }
  }
  // A Navy job let down is remembered on the day it falls due, handed in or not (missionplay.ts).
  const lb = overdueJobs(P.game);
  if (lb) { keep(P, lb.g, crewBack(P, lb.back)); }
  if (encounterWrite) return;
  while (nextEncounter(P, on));
}

/** The next encounter up to now, if there is one (encounters.ts), kept in the save. False: nothing more is waiting. */
function nextEncounter(P: Play, on: Screens): boolean {
  if (!P.game || !P.universe || P.game.ship.pausedAt !== undefined || storyOver(P.game)) return false;
  const met = resolveEncounters(P.game, now(P.game), P.universe, (g, at, kind, ship) => startFight(g, P.crew, P.universe!, Math.floor(at), { atH: at, ...(
    kind === "hostile" ? { foe: "raiders", wary: true, ...(ship ? { ships: [{ name: ship, weight: 1 }] } : {}) }
    : kind === "arrest" ? { foe: "patrol", cause: "The system patrol, come to arrest us (we're on the watch lists)", ...lawFleet(g, P.universe!) }
    : kind === "hunters" ? huntersCome(g, P.universe!) : { wary: true }) }),
    // How far from the main world she was at the encounter's hour: the highport's DM counts only near it
    // (encounters.ts NEAR_PORT_KM). A trip's state keeps its start's clock, so her progress then is from that (a
    // fast-forward flies on hours past it before the terminal sees it: the review, 10 December 2026).
    (g, atH) => {
      const { system, bodies } = systemNow(g, P.universe!), t = g.ship.trip;
      const p = t ? (t.hours > 0 ? Math.min(progress(t), Math.max(0, (atH - clockHours(g)) / t.hours)) : 1) : 0;
      const at = t ? tripPosition(t, p, system, bodies) : shipPlace(g.ship.loc, system, bodies);
      const main = positionOf({ mode: "orbit", body: "main" }, system, bodies);
      return kmBetween(at, main);
    });
  if (!met) return false;
  // An encounter that needs the captain stops any fast-forward there (the game goes on in real time; it doesn't pause, unless it is a fight).
  // One only logged (a sighting, a flare...) lets it run on. One that needs the captain stops any mining too, the ore
  // dug so far stowed (arrive.ts miningStopped).
  P.game = met.happened ? miningStopped(P.game, stopFastForward(met.state, false, met.at)) : met.state;
  // A collision's report, shown at Piloting until it is dismissed.
  if (met.notice) on.report(met.notice);
  encounterWrite = true;
  try { writeGame(P.game); } finally { encounterWrite = false; }
  if (P.game.ship.combat) on.fight();
  return met.happened || !!met.more;
}

/** The chase as time passes (chaseStep), written if it has moved on. */
export function chaseTick(P: Play): void {
  const next = P.game && P.universe ? chaseStep(P.game, P.crew, P.universe) : null;
  if (next) { keep(P, next); }
}
