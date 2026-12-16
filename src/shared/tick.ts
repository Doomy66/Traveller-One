/**
 * The game's tick: what falls due as time passes, in the order it is seen to. The terminal runs it (main.ts), on every
 * write of the game (onGame: settle) and five times a second while it is open (encounterTick, chaseTick); the bridge
 * only draws what it does. Each step reads the game afresh from `P`, since a write runs the whole of settle again
 * before it returns.
 */

import { type Universe } from "./universe";
import { clockHours } from "./calendar";
import { writeGame, readGame, crewUnsaved, withHud, inspectionBlock, now, stopFastForward, storyOver, logged, miningStopped, type GameState } from "./game";
import { writeCrew, readCrew, type CrewMember } from "./crew";
import { applyFaults, autoPayMaintenance, rollPoorMaintenance, overhaulNotice } from "./upkeep";
import { hurtInLanding, backAboard, postsPaid, pooledInLine, termsServed, healed, refusersLeave, walkOff, powerTick, type TermServed } from "./crewlife";
import type { TermPlan, AnagathicsPay } from "./ageing";
import { autoPay } from "./payroll";
import { autoPayMortgage, repossessIfDue } from "./mortgage";
import { hereOf, stopHere, nowSystem } from "./whereabouts";
import { parkedUpkeep } from "./fleet";
import { oldMarqueAsk, marqueAnswer } from "./marque";
import { lawArrives } from "./trade/contraband";
import { berth, atMarket, deliver } from "./trade/market";
import { payClaims, resolveEncounters } from "./encounters";
import { OVERHEARD, rumourAt, withRumour, rumourHud, lostJobs, jobsHere, springTrap } from "./patrons";
import { LOG_CAP } from "./logarchive";
import { stationHere } from "./bases";
import { deliveriesHere, targetsArrived, springBait, springRival, lateNavyTick } from "./missionplay";
import { sosTick } from "./sos";
import { placeFinds, chaseStep } from "./pursuit";
import { SHIP } from "./ship";
import { thrustChanged } from "./course";
import { startFight, lawFleet } from "./fights";
import { progress, tripPosition, shipPlace, positionOf } from "./travel";
import { AU_KM } from "@planethex/gen/jump";
import { times31 } from "./seeded";

/** The game being played: whoever runs the tick holds it, and puts each write's outcome back in it (onGame). */
export interface Play { universe: Universe | null; game: GameState | null; crew: CrewMember[] }

/** What the tick shows on the way: a fight begun, a find put on the sensors and targeted, an encounter's report. */
export interface Screens { fight: () => void; found: (id: string) => void; report: (r: { title: string; lines: string[] }) => void }

/** What a rule came to, put in the save: the crew's record and the game, each only if it changed, in one write. False: nothing did. */
export function put(P: Play, r: { g: GameState; crew: CrewMember[] } | null): boolean {
  if (!r) return false;
  const crew = r.crew !== P.crew ? (P.crew = r.crew) : undefined;
  if (r.g !== P.game) { P.game = r.g; writeGame(r.g, crew); }
  else if (crew) writeCrew(r.g.ship.crewSeed, crew);
  return true;
}

/** After every write of the game: hurt crew first, then the faults, what is delivered here and what is owed. False: hurt crew were seen to, whose own write has run the rest. */
export function settle(P: Play, on: Screens): boolean {
  if (P.game?.ship.hurt) { landingHurt(P); return false; }
  applyFaults(P.game!);
  deliverHere(P, on);
  upkeep(P);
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

/** A pay day come with auto-pay on (payroll.ts autoPay): paid, and the crew read again. */
export function payDay(P: Play, pay: number): boolean {
  if (!autoPay(P.game!, pay, (crew) => { P.crew = crew as CrewMember[]; })) return false;
  crewPaid(P); // the game's write comes back through onGame
  return true;
}

/**
 * The crew read again: a pay day put some of their pay by in their own cash, straight on the stored record (payroll.ts
 * putByPay). The game too: paid while starting up, before onGame is listening, the next look at the pay saw it unpaid
 * and paid it again from the same state.
 */
export function crewPaid(P: Play): void {
  if (!P.game || crewUnsaved()) return;
  P.game = readGame() ?? P.game; P.crew = readCrew(P.game.ship.crewSeed) ?? P.crew;
}

/** Maintenance: paid automatically if the setting says so, else the Poor Maintenance rolls for periods skipped. */
export function upkeep(P: Play): void {
  if (!P.game || P.game.ship.jump) return;
  const mortgage = autoPayMortgage(P.game);
  if (mortgage) { P.game = mortgage; writeGame(mortgage); return; }
  const repo = P.universe ? repossessIfDue(P.game, hereOf(P.universe, P.game)) : null;
  if (repo) { P.game = repo; writeGame(repo); return; }
  // A ship laid up (fleet.ts): her berthing as it falls due, and the bank taking her past its final demand.
  const laid = parkedUpkeep(P.game);
  if (laid) { P.game = laid; writeGame(laid); return; }
  // A letter of marque asked for (marque.ts): its answer, once the time has come.
  const moved = oldMarqueAsk(P.game);
  if (moved) { P.game = moved; writeGame(moved); return; }
  const answer = marqueAnswer(P.game);
  if (answer) { P.game = answer; writeGame(answer); return; }
  if (autoPayMaintenance(P.game)) return;
  const next = rollPoorMaintenance(P.game);
  if (next) { P.game = next; writeGame(next); }
  // The wounded heal as the days pass (crewlife.ts healed).
  if (P.game && P.universe) put(P, healed(P.game, P.crew, P.universe));
}

/** Freight and mail for this world: delivered and paid for on arrival at its starport. */
export function deliverHere(P: Play, on: Screens): void {
  if (!P.game || !P.universe) return;
  // Arrived at a starport: the law there, before anything comes off her.
  if (P.game.ship.lawDue) { P.game = lawArrives(P.game, P.universe, P.crew); writeGame(P.game); }
  // Berthing first, on arriving at a starport (and the stay ended on leaving).
  // Arriving: the berth was none, or one left (its week still paid: market.ts berth), and is now one we're at.
  const b0 = P.game.ship.berth, prevAt = typeof b0 === "string" ? b0 : b0?.left ? undefined : b0?.at;
  const berthed = berth(P.game, P.universe);
  if (berthed) {
    P.game = berthed;
    writeGame(berthed);
    const b1 = berthed.ship.berth;
    // Arriving at a starport: those refusing duty go if their shares can now be paid out; then the unpaid may walk off.
    if (b1 && typeof b1 === "object" && !b1.left && b1.at !== prevAt) {
      if (put(P, refusersLeave(P.game, P.crew, P.universe))) poolFunds(P);
      if (put(P, walkOff(P.game, P.crew, P.universe))) poolFunds(P);
      // Salvage claims from this system registered with the starport, and paid (encounters.ts payClaims).
      const paid = payClaims(P.game, P.universe);
      if (paid) { P.game = paid; writeGame(paid); }
      // A rumour overheard on arriving (patrons.ts, the user's rule: one in three), up on the HUD in its own colour.
      const here = hereOf(P.universe, P.game);
      const seed = `${P.game.ship.crewSeed}|${here.at}|${P.game.date}|overheard`;
      const r = (times31(seed) % 1000) / 1000 < OVERHEARD ? rumourAt(P.universe, P.game, here, seed) : null;
      if (r) { P.game = withHud(withRumour(P.game, r), [rumourHud(r)]); P.game = { ...P.game, ship: { ...P.game.ship, log: [`${P.game.date} Overheard at ${here.name}: ${r.text}`, ...(P.game.ship.log ?? [])].slice(0, LOG_CAP) } }; writeGame(P.game); }
    }
  }
  // A patron's job done here (patrons.ts): paid on time, nothing late; a job whose cargo or passenger is gone, lost.
  const lost = lostJobs(P.game);
  if (lost) { P.game = lost; writeGame(lost); }
  // A job's cargo or passenger comes off the ship like any other: not while customs or the police are aboard. A
  // dispatch, data or a report has nothing to bring off, and is handed over at once.
  if (atMarket(P.game) || stationHere(P.game)) {
    const jobs = jobsHere(P.game, hereOf(P.universe, P.game), stationHere(P.game) ?? "port", !!inspectionBlock(P.game), (at) => P.universe!.byHex.get(at));
    if (jobs) { P.game = withHud(jobs.g, jobs.lines); writeGame(P.game); }
  }
  const next = deliver(P.game, P.universe);
  if (next) { P.game = next; writeGame(next); }
  // A mission's delivery away from the patron (missionplay.ts): a cargo, data or a person handed over, a hijacked ship
  // handed in, her prize crew back aboard.
  const dl = deliveriesHere(P.game, hereOf(P.universe, P.game));
  if (dl) { P.game = withHud(dl.g, dl.lines.map((l) => `Mission: ${l}`)); writeGame(P.game, crewBack(P, dl.back)); }
  encounterTick(P, on);
}

/**
 * Stranded (sos.ts): the rescue's progress, then the power as it fails and comes back (crewlife.ts powerTick).
 */
function rescueTick(P: Play): void {
  if (!P.game || !P.universe || P.game.ship.jump) return;
  // The clock as it runs (game.ts now): a fast-forward moves it, and burns the plant's fuel, before the state's own
  // date settles at its end, so a week's wait would pass the power failing by.
  const r = sosTick(P.game, P.universe, now(P.game).date);
  if (r) { P.game = stopFastForward(withHud(r.g, r.lines)); writeGame(P.game); }
  put(P, powerTick(P.game, P.crew, P.universe));
}

/**
 * Space encounters as game time passes (encounters.ts): each comes up at its
 * own hour, live or fast-forwarded; when one needs the captain (a fight, or an event to answer), a fast-forward stops there.
 */
export function encounterTick(P: Play, on: Screens): void {
  // Nothing more happens to a ship whose story has ended (playtest: destroyed, and a second hunter still hailed).
  if (!P.game || !P.universe || P.game.ship.pausedAt !== undefined || storyOver(P.game)) return;
  // A find just met (encounters.ts Derelict): on the sensors where we were.
  const placed = placeFinds(P.game, P.universe!);
  if (placed) {
    // One targeted is picked at Sensors too, so her panel is up there (the user's, 13 December 2026: targeted, but nothing shown).
    const aimed = placed.ship.target;
    if (aimed && aimed !== P.game.ship.target) on.found(aimed.id);
    P.game = placed; writeGame(placed);
  }
  // The manoeuvre drive knocked out under way (battle damage, a breakdown): she can't hold her course, and stops where
  // she is, adrift; no longer under way, the crew can work on the drive (the user's, 14 December 2026: still flying
  // at Thrust 0).
  if (SHIP.thrust === 0 && P.game.ship.trip && !P.game.ship.combat && !P.game.ship.event) {
    const s = stopHere(P.game, P.universe!);
    P.game = { ...s, ship: { ...s.ship, log: logged(s, "The manoeuvre drive is out (Thrust 0): she can't hold her course, and drifts where she is until it's repaired (Engineering).") } };
    writeGame(P.game);
  }
  // Damaged but still driving: the trip worked out again at the Thrust she has left (course.ts thrustChanged).
  else if (P.game.ship.trip && !P.game.ship.combat && !P.game.ship.event) {
    const slower = thrustChanged(P.game, P.universe!);
    if (slower) { P.game = slower; writeGame(slower); }
  }
  // Stranded (sos.ts): the rescue as the days pass, and the power failing with the plant's fuel. Carried aboard the
  // rescue ship, nothing out here meets her.
  rescueTick(P);
  if (P.game.ship.sos?.aboard) return;
  // A mission's target ship come into the system (missionplay.ts targetsArrived): any fast-forward stops there, and
  // the bridge pings (the user's, 12 December 2026).
  const tin = targetsArrived(P.game, now(P.game));
  if (tin) { P.game = stopFastForward(tin); writeGame(P.game); }
  // The annual overhaul four weeks off (upkeep.ts overhaulNotice): once a year, the clock stopped and the bridge pinging.
  const ohn = overhaulNotice(P.game, now(P.game));
  if (ohn) { P.game = stopFastForward(ohn); writeGame(P.game); }
  // A patron's betrayal (patrons.ts, roll 66): arrived in the system the job was for, out in space, the ambush is sprung.
  if (!P.game.ship.combat && P.game.ship.loc.mode !== "docked" && P.game.ship.loc.mode !== "landed") {
    const t = springTrap(P.game) ?? springBait(P.game);
    if (t) { P.game = miningStopped(P.game, startFight(stopFastForward(t.g), P.crew, P.universe!, t.seed, { cause: t.cause, surprise: true })); writeGame(P.game); on.fight(); return; }
    // A pirate who found the lost ship with us turns on us (missionplay.ts): pirates, so the fight is lawful.
    const rv = springRival(P.game);
    if (rv) { P.game = miningStopped(P.game, startFight(stopFastForward(rv.g), P.crew, P.universe!, rv.seed, { cause: rv.cause, range: "medium" })); writeGame(P.game); on.fight(); return; }
  }
  // A Navy job let down is remembered on the day it falls due, handed in or not (missionplay.ts).
  const lb = lateNavyTick(P.game);
  if (lb) { P.game = lb.g; writeGame(lb.g); }
  const met = resolveEncounters(P.game, now(P.game), P.universe, (g, hour, kind, ship) => startFight(g, P.crew, P.universe!, hour,
    kind === "hostile" ? { foe: "raiders", ...(ship ? { ships: [{ name: ship, weight: 1 }] } : {}) }
    : kind === "arrest" ? { foe: "patrol", cause: "The system patrol, come to arrest us (we're on the watch lists)", ...lawFleet(g, P.universe!) }
    : kind === "hunters" ? { foe: "hunters", cause: "Pirate hunters, sent after us", ...lawFleet(g, P.universe!) } : {}),
    // How far from the main world she was at the encounter's hour: the highport's DM counts only near it
    // (encounters.ts NEAR_PORT_KM). A trip's state keeps its start's clock, so her progress then is from that (a
    // fast-forward flies on hours past it before the terminal sees it: the review, 10 December 2026).
    (g, atH) => {
      const { system, bodies } = nowSystem(g, P.universe!), t = g.ship.trip;
      const p = t ? (t.hours > 0 ? Math.min(progress(t), Math.max(0, (atH - clockHours(g)) / t.hours)) : 1) : 0;
      const at = t ? tripPosition(t, p, system, bodies) : shipPlace(g.ship.loc, system, bodies);
      const main = positionOf({ mode: "orbit", body: "main" }, system, bodies);
      return Math.hypot(at.x - main.x, at.y - main.y) * AU_KM;
    });
  if (!met) return;
  // An encounter that needs the captain stops any fast-forward there (the game goes on in real time; it doesn't pause, unless it is a fight).
  // One only logged (a sighting, a flare...) lets it run on. One that needs the captain stops any mining too, the ore
  // dug so far stowed (game.ts miningStopped).
  P.game = met.happened ? miningStopped(P.game, stopFastForward(met.state, false, met.at)) : met.state;
  // A collision's report, shown at Piloting until it is dismissed.
  if (met.notice) on.report(met.notice);
  writeGame(P.game);
  if (P.game.ship.combat) on.fight();
}

/** The chase as time passes (chaseStep), written if it has moved on. */
export function chaseTick(P: Play): void {
  const next = P.game && P.universe ? chaseStep(P.game, P.crew, P.universe) : null;
  if (next) { P.game = next; writeGame(next); }
}
