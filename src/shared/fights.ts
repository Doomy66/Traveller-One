/**
 * How a fight begins and ends in the game round it (combat/game.ts and combat/engine.ts have the fight itself): pirates
 * and the law coming for us, our own attacks and hails, warning a rival off, and standing down: the dead and wounded,
 * who saw it, the missions it met, and a jump out of it.
 */
import { withPatron, derelictById } from "./byid";
import { dice } from "./rules";
import { tonsOf } from "./trade/cargo";
import { findOf, missionShipOf } from "./contactid";
import { SHIP } from "./ship";
import { ourShip } from "./combat/ourship";
import { type GameState } from "./game";
import { parsecs, type Universe } from "./universe";
import { clockHours } from "./calendar";
import { authorityOf, chargeAt, lawShips, lawNow, lawless, noQuarter, huntHome, huntersNear, raidsNear, reportAttack, countBeaten } from "./law";
import { hereOf, stopHere, shipShadow, systemNow } from "./whereabouts";
import { jumpReady, engageJump } from "./jumping";
import { jumpFuel } from "./route";
import { escortLost, huntedFor, nobodyAboard, rescuePlea, jobOfContact, warnOffRival, rivalOf, rivalWords, missionOfAttack, missionAfterFight, captiveTalks, type WarnHow } from "./missionplay";
import { rouseBase } from "./basedefence";
import { hiddenBasesNear, pirateDanger } from "./corsair";
import { corsairsHear } from "./corsairstanding";
import type { CrewMember } from "./crew";
import { startPirates, startAttack, outgunning, closeCombat, firedOn, victimOf, fightCircumstance, lawLost, ofTheLaw, foundOut, struckTo, transferring, type PirateStart } from "./combat/game";
import { contrabandAboard } from "./trade/contraband";
import { contactAt, contactsIn, type Contact } from "./traffic";
import { rangeBand, VERY_LONG_KM, bandAt, kmText } from "./distance";
import { beatenOf, dropTarget, struckWaiting } from "./pursuit";
import { coverOf } from "./marque";
import { hullLost, unpowered } from "./upkeep";
import { carried, courtFirst } from "./tasks";
import { roleOf, contactShipOf, contactShip } from "./combat/targets";
import { bestIn, friendlyTransponder, renownAt } from "./honours";
import { callOff } from "./favours";
import { inspectionRisk } from "./combat/inspect";
import { allyAfter, escortHeld, escortJob, navyEscort, wardShip } from "./escort";
import { KIND } from "./kinds";
import { hashByChar, mulberry32 } from "./seeded";
import { HEAVY_TEMPER, KILL_TEMPER, type Temper } from "./combat/foes";
import { callForHelp } from "./combat/distress";
import { identified, recognised, sightDM, type Witness } from "./sensing";
import { outcomeText, prisonersOf, enemiesOf, sheIsBeaten, theirShips, canFire, inRange, type CombatState } from "./combat/engine";
import { estateOfTheDead } from "./funds";
import { mortgageState } from "./mortgage";
import { applyWounds, firstAid, withDeaths, deathOf, deathLine, type Hit } from "./injury";
import { moraleDM } from "./payroll";
import { starportOf } from "./starport";
import { shipAt, tripHours, type Location, isBerthed } from "./travel";
import { AU_KM } from "@planethex/gen/jump";
import { shuffled } from "./seeded";
import { now, later } from "./gameclock";
import { loggedInOrder, loggedOn, logged, logDate } from "./shiplog";
import { servesIn } from "./bases";
import { rumourLine, withHud } from "./hudlines";

/** What every fight starts from, here and now: whether we can jump out and the fuel it takes, whose law it is, and what it wants us for. */
function fightContext(g: GameState, u: Universe): { canJump: boolean; jumpFuel?: number; law?: PirateStart["law"] } {
  const here = hereOf(u, g), charge = chargeAt(g, here, u), next = g.ship.plot ? u.byHex.get(g.ship.plot.to) : undefined, renown = renownAt(g, u, here);
  return { canJump: jumpReady(g, u), ...(next ? { jumpFuel: jumpFuel(parsecs(here, next)) } : {}),
    ...(lawless(here) ? {} : { law: { at: here.at, where: here.name, level: here.profile.law, space: here.allegiance, auth: authorityOf(here), ...(charge ? { charge: { ...charge, bench: { ...charge.bench, renown: bestIn(g, u, charge.bench.auth.id) } } } : {}), ...(renown ? { renown } : {}) } }) };
}

/** A contact with nobody aboard to tell of anything: a find adrift (not a prize whose crew struck to us), a mission's empty ship, or a crew we have silenced. */
function tellsNothing(g: GameState, id: string): boolean {
  if (nobodyAboard(g, id) || g.ship.hushed?.includes(id)) return true;
  const find = findOf(id), d = derelictById(g, find);
  return !!d && !d.beaten?.prizeOffer;
}

/** Pirates attack: the fight starts (the clock held); it is fought at Sensors. */
export function startFight(g: GameState, crew: readonly CrewMember[], u: Universe, extra: number, how: PirateStart = {}): GameState {
  const here = hereOf(u, g), away = (hex: string) => { const h = u.byHex.get(hex); return h ? parsecs(here, h) : 99; };
  // Inspectors never come for a ship with the Navy's friendly transponder in its polity (honours.ts, the user's, 18
  // December 2026): they read it, and the hunt for a ship of our description there goes home.
  if (how.foe === "inspectors" && friendlyTransponder(g, u, here)) {
    const home = huntHome(g, here, away);
    return { ...home, ship: { ...home.ship, log: logged(home, "Pirate hunters came to look us over, read our transponder (a hero to the Navy) and went home.") } };
  }
  // An Admiral's favour calls the inspection off before it starts, under the standing order, when something aboard is at
  // risk (favours.ts callOff; the user's, 18 December 2026): the hunt goes home as for the transponder.
  if (how.foe === "inspectors") {
    const off = inspectionRisk(lawNow(g, authorityOf(here)), g.ship.hold) ? callOff(g, here, "the pirate hunters' inspection called off") : null;
    if (off) return huntHome(off, here, away);
  }
  // What a patrol's search would find: the goods aboard that are contraband here.
  const illegal = contrabandAboard(g, here).map((l) => l.d66);
  return startPirates(g, crew, extra, { ...fightContext(g, u), illegal, danger: pirateDanger(u, here), ...allyNear(g, crew, u, how), ...how });
}

/**
 * The friendly transponder (honours.ts, the user's, 18 December 2026): pirates or raiders come for us in a polity where
 * we are a hero to the Navy, and the nearest of the Navy's ships within Very Long range (a patrol corvette or a system
 * defence boat, not the police nor a tanker, nor one berthed at a port) comes in on our side. Not when a ship is beside
 * us already (one in our charge, or the Navy's escort).
 */
function allyNear(g: GameState, crew: readonly CrewMember[], u: Universe, how: PirateStart): Pick<PirateStart, "ally"> {
  const foe = how.foe ?? "pirates", here = hereOf(u, g);
  if ((foe !== "pirates" && foe !== "raiders") || how.these || wardShip(g) || navyEscort(g) || !friendlyTransponder(g, u, here)) return {};
  const navy = (b: Bystander) => roleOf(b.c.kind) === "patrol" && b.c.kind !== "Police Cutter" && !KIND[b.c.kind].working && ("from" in b.c.place || !isBerthed(b.c.place));
  const b = bystanders(g, crew, u).filter((x) => navy(x) && Math.hypot(x.dx, x.dy) <= VERY_LONG_KM).sort((x, y) => Math.hypot(x.dx, x.dy) - Math.hypot(y.dx, y.dy))[0];
  if (!b) return {};
  const ship = contactShip(b.c, mulberry32(hashByChar(b.id)), "her").ship;
  return { ally: { ship, line: `The ${b.c.kind} ${b.c.name}, ${kmText(Math.hypot(b.dx, b.dy))} off, reads our transponder and comes in on our side.` } };
}

/** Why we can't pick a fight with a contact now, if we can't. */
export function attackBlocked(g: GameState, c: Contact, km: number): string | null {
  if (g.ship.jump) return "In Jump Space";
  const held = carried(g);
  if (held) return held;
  if (g.ship.combat) return "Already in a fight";
  const court = courtFirst(g);
  if (court) return court;
  if (g.ship.event) return "Deal with the encounter first";
  if (!g.ship.trip && isBerthed(g.ship.loc)) return "Not from a berth: lift off or undock first";
  if ((!("from" in c.place) && c.place.mode === "docked") || (g.ship.target?.id === c.id && g.ship.target.docked)) return "She's docked at the highport, under the starport's guns";
  // A mission's lost ship with nobody aboard to answer (a wreck, her crew frozen or taken off), or a find to salvage:
  // nobody to heave to or to fight (the user's, 12 December 2026: a dead wreck "heaved to" and could report us).
  const beaten = beatenOf(g, c);
  if (beaten) return beaten.prizeOffer ? `She has struck to us: take her, ${huntedFor(g, beaten.prizeOffer) ? "destroy her " : ""}or let her go` : "Nobody aboard her to answer: a wreck";
  const nobody = c.derelict ? "a derelict, adrift" : nobodyAboard(g, c.id);
  if (nobody) return `Nobody aboard her to answer: ${nobody}`;
  if (km > VERY_LONG_KM) return `Too far: Very Long range (${kmText(VERY_LONG_KM)}) at most`;
  return null;
}

/** We pick a fight with a contact (combat/targets.ts): the fight starts at her range, the clock held. Null: we can't (attackBlocked). */
export function attackShip(g: GameState, crew: readonly CrewMember[], u: Universe, c: Contact, km: number, how: "demand" | "fire", bearing: number): GameState | null {
  if (attackBlocked(g, c, km)) return null;
  const here = hereOf(u, g);
  // A mission's target (missions.ts): her escort, as many as there are (a trap has more than the patron said); a
  // renowned pirate keeps company.
  const job = jobOfContact(g, c.id), t = job?.mission.target, isTarget = !!t && missionShipOf(c.id)?.part === "target";
  return startAttack(g, crew, c, bandAt(km), how, { ...fightContext(g, u), bearing,
    ...((() => { const m = coverOf(g, u, here, c); return m ? { marque: m } : {}; })()),
    ...(isTarget && job!.mission.official ? { orderedBy: job!.mission.official } : {}),
    ...(isTarget && t!.escort ? { escort: Array.from({ length: t!.escort }, (_, i) => (t!.goal === "pirate" ? "Unknown" : i ? "Police Cutter" : t!.guard ?? (servesIn(job!) === "naval" || job!.mission.official ? "Patrol Corvette" : "Police Cutter")) as Contact["kind"]) } : {}),
    ...(isTarget && t!.goal === "pirate" ? { group: true } : {}), ...(isTarget && t!.goal === "ship" ? { hijack: true } : {}) });
}

/** Who outguns whom two to one at this distance (combat/game.ts outgunning), for a rival threatened. */
export function outgunAt(g: GameState, crew: readonly CrewMember[], c: Contact, km: number): -1 | 0 | 1 {
  const band = rangeBand(km), key = `${c.id}|${band}|${(g.ship.faults ?? []).length}|${hullLost(g)}`;
  // The Sensors panel redraws often: the ships are only built again when the range band or our damage changes.
  if (outgunMemo?.key !== key) outgunMemo = { key, o: outgunning(g, crew, c, bandAt(km)) };
  return outgunMemo.o;
}

/** Why firing on a contact now would be no more than a threat: none of our guns reaches her. Null if one does (missiles always). */
export function noGunReaches(g: GameState, crew: readonly CrewMember[], km: number): string | null {
  const band = bandAt(km), key = `${band}|${(g.ship.faults ?? []).map((f) => f.id).join()}|${unpowered(g)}|${SHIP.name}`;
  if (reachMemo?.key !== key) {
    const us = ourShip(g, crew);
    reachMemo = { key, why: us.mounts.some((m) => canFire(us, m) && m.groups.some((w) => !w.sand && (w.missile || inRange(w, band)))) ? null
      : !us.mounts.length ? "We have no guns" : us.mounts.some((m) => canFire(us, m)) ? "None of our guns reaches her from here" : "None of our guns works" };
  }
  return reachMemo.why;
}

let reachMemo: { key: string; why: string | null } | null = null;

let outgunMemo: { key: string; o: -1 | 0 | 1 } | null = null;

/**
 * Warning a rival searcher off (missionplay.ts warnOffRival): the check, what she says, and if she answers with her
 * guns, the fight begun by her at the range she is. A string: why she can't be.
 */
export function warnShip(g: GameState, crew: readonly CrewMember[], u: Universe, c: Contact, km: number, how: WarnHow, bearing: number): { g: GameState; text: string; fight: boolean } | string {
  if (g.ship.combat) return "Not in a fight.";
  const r = warnOffRival(g, crew, c.id, how, how === "threaten" ? outgunAt(g, crew, c, km) : 0);
  if (typeof r === "string") return r;
  if (!r.fight) {
    // Gone from the search, she's gone from the traffic: any chase of her ends where we are.
    const gone = rivalOf(r.g, c.id)?.r.rival?.gone;
    return { g: gone && r.g.ship.target?.id === c.id ? dropTarget(r.g, u) : r.g, text: r.text, fight: false };
  }
  return { g: startAttack(r.g, crew, c, bandAt(km), "fire", { ...fightContext(r.g, u), bearing, theyOpen: true, ...(r.hail ? { hail: r.hail } : {}) }), text: r.text, fight: true };
}

/** Hailing a contact: her answer, and (if she gives her name) she is identified from then on. */
export function hailShip(g: GameState, crew: readonly CrewMember[], c: Contact, km: number): { g: GameState; text: string } {
  const role = roleOf(c.kind);
  const beaten = beatenOf(g, c);
  const silent = beaten ? (beaten.prizeOffer ? "she has struck to us, and waits on our word" : "she's a wreck, nobody aboard")
    : c.derelict ? "she's a derelict, nobody aboard" : nobodyAboard(g, c.id);
  // A rival searcher answers as who she is (missionplay.ts rivalWords), a pirate with a threat.
  const rival = rivalOf(g, c.id);
  const answer = rival ? rivalWords(rival.r, c.name, c.kind) : role === "pirate" || silent ? null
    : rescuePlea(g, c.id) ? rescuePlea(g, c.id)
    : role === "patrol" ? `"This is the ${c.kind} ${c.name}, ${c.kind === "Fleet Tanker" ? c.mission : "on patrol"}. State your business."`
    : `"This is the ${c.kind} ${c.name}, ${c.mission}. Go ahead."`;
  const who = identified(c, km, g, crew) ? `the ${c.name}` : "an unidentified contact";
  const line = answer ? `Hailed ${who} at ${kmText(km)}: ${answer}` : `Hailed ${who} at ${kmText(km)}: no answer${silent ? `; ${silent}` : ""}.`;
  return { text: answer ?? (silent ? `No answer: ${c.transponder ? "her transponder squawks, but " : ""}${silent}.` : "No answer on any channel."),
    g: { ...g, ship: { ...g.ship, log: logged(g, line),
      ...(answer ? { hailed: [c.id, ...(g.ship.hailed ?? []).filter((x) => x !== c.id)].slice(0, 40) } : {}) } } };
}

/** The heavier ships the law sends once its usual ones have been beaten (law.ts lawShips), for a fight's start. */
export function lawFleet(g: GameState, u: Universe): { ships?: readonly { name: string; weight: number }[]; temper?: Temper; hail?: string } {
  // Warships sent after a ship that has beaten the law's own: they fire everything (foes.ts HEAVY_TEMPER). Their hail says
  // so (playtest, 16 December 2026: "We'd rather take you alive", then 24 missiles a salvo to the end).
  const ships = lawShips(g, hereOf(u, g));
  return ships ? { ships, temper: HEAVY_TEMPER,
    hail: "Your ship is wanted, and we've come in strength. Heave to and surrender now: if we have to open fire, it will be with everything we have." } : {};
}

/**
 * Pirate hunters, as they come: the law to a ship wanted where they find her, or inspectors to one they only have a
 * description of (foes.ts). Sent by an authority that has given up on taking us alive (law.ts noQuarter), they open fire.
 */
export function huntersCome(g: GameState, u: Universe): PirateStart {
  const here = hereOf(u, g), { ships, ...fleet } = lawFleet(g, u);
  if (!chargeAt(g, here, u)) return { foe: "inspectors", cause: "Pirate hunters, after a ship of our description", ...(ships ? { ships } : {}) };
  return { foe: "hunters", cause: "Pirate hunters, sent after us", ...(ships ? { ships } : {}), ...fleet, ...(noQuarter(lawNow(g, authorityOf(here))) ? { temper: KILL_TEMPER, hail: "" } : {}) };
}

/** Those dead in `after` who weren't in `before` (crew.ts dead). */
export const newlyDead = (before: readonly CrewMember[], after: readonly CrewMember[]): CrewMember[] => {
  const was = new Set(before.filter((m) => m.dead).map((m) => m.name));
  return after.filter((m) => m.dead && !was.has(m.name));
};

/**
 * Arrested: taken in under guard to the main world for the court, the hours it takes to fly there from where the fight
 * was (the year-two pirate run: 46 million km in no time). The course set before is over (the year-long pirate run, 15
 * December 2026: an arrested ship flew on to her old destination and the court sat there).
 */
function takenIn(g: GameState, u: Universe): GameState {
  const at = stopHere(g, u), { system, bodies } = systemNow(at, u), to: Location = { mode: "orbit", body: "main" };
  const { chase: _chase, ...ship } = at.ship;
  // A ship that struck to us goes her way: we're under guard, not taking prizes (N1's playtest: one waited to be taken).
  const struck = new Set(struckWaiting(at)), derelicts = (ship.derelicts ?? []).filter((d) => !struck.has(d));
  return later({ ...at, ship: { ...ship, loc: to, ...(ship.derelicts ? { derelicts } : {}) } }, tripHours(at.ship.loc, to, system, bodies));
}

/**
 * Pirates beaten, by whoever began it: the corsairs hear of it (corsairstanding.ts), but not of one `theirs`, a corsair
 * base's own job. Any of them in our hands (a ship crippled, stormed or struck to us, or boarders who gave up) may give
 * away the nearest base we haven't found (the user's, 24 December 2026; the Companion, p172: captured pirates trade what
 * they know for their lives). Not twice from one fight: a job's captives may have talked already (`was`, the rumours before).
 */
function piratesBeaten(g: GameState, c: CombatState, u: Universe, was: GameState["ship"]["rumours"], theirs: boolean): GameState {
  const down = theirShips(c).filter((x) => (x.kind.foe === "pirates" || x.kind.foe === "vargr") && sheIsBeaten(x.outcome));
  if (!down.length || c.outcome === "destroyed") return g;
  const heard = theirs ? g : corsairsHear(g, "beaten"), here = hereOf(u, g);
  const held = down.some((x) => x.outcome !== "pirates destroyed" && !(c.scuttled && x.ship === c.ships.pirate)) || !![...(c.fallen ?? []).map((f) => f.boardFight), c.boardFight].some((f) => prisonersOf(f) > 0);
  if (!held || heard.ship.rumours !== was) return heard;
  const known = new Set([...(g.ship.corsairs ?? []).map((x) => x.at), ...(was ?? []).filter((r) => r.kind === "base").map((r) => r.about)]);
  const base = hiddenBasesNear(u, here).filter((w) => !known.has(w.at)).sort((a, b) => parsecs(here, a) - parsecs(here, b))[0];
  if (!base) return heard;
  const { g: told, lines } = captiveTalks(heard, c.seed, base.at, base.name);
  return lines.length ? withHud({ ...told, ship: { ...told.ship, log: logged(told, ...lines) } }, lines.map((l) => rumourLine("a captive", l))) : told;
}

/** What a fight cost the crew: those lost for good leave it; the rest have their wounds, and first aid as it ends. */
export function casualties(g: GameState, crew0: CrewMember[], o: { lost: ReadonlySet<string>; hits: readonly Hit[]; lostHow: string; how: string }): { g: GameState; crew: CrewMember[] } {
  let after = g, crew = crew0;
  const lost = crew.filter((m) => o.lost.has(m.name));
  if (lost.length) {
    crew = crew.filter((m) => !o.lost.has(m.name));
    after = estateOfTheDead(after, lost, mortgageState(after).paidOff);
    const deaths = lost.map((m) => deathOf(m, o.lostHow, logDate(after), "lost")), lines = deaths.map(deathLine);
    after = withDeaths(after, deaths);
    after = { ...after, ship: { ...after.ship, log: loggedInOrder(after, ...lines) } };
  }
  // Wounds (injury.ts): the dead leave the crew, never all of them.
  if (o.hits.length) {
    const w = applyWounds(crew, o.hits, logDate(after), o.how);
    // The dead's ship shares go to the ship's additional shares (once it is paid off, they just go), and their pooled
    // credits stay as the ship's (funds.ts). They stay aboard, dead, until replaced (crew.ts dead).
    after = estateOfTheDead(after, newlyDead(crew, w.crew), mortgageState(after).paidOff);
    // First aid as the fight ends (injury.ts): within the minute, worst hurt first, best Medic first.
    const fa = firstAid(w.crew, o.hits, logDate(after), dice, moraleDM(after));
    crew = fa.crew;
    after = withDeaths(after, w.deaths);
    after = { ...after, ship: { ...after.ship, log: loggedInOrder(after, ...[...w.lines, ...fa.lines]) } };
  }
  return { g: after, crew };
}

/** How long after a fight with pirate hunters before any others can find us, hours. */
const GRACE_HOURS = 24;

/** The fight stood down at Sensors: its outcome applied; jumped out, the jump made. Both are the caller's to save. */
export function standDown(g0: GameState, crew0: CrewMember[], u: Universe): { g: GameState; crew: CrewMember[] } {
  let crew = crew0;
  const c = g0.ship.combat;
  // Its log kept, to read over afterwards (Sensors' Last fight tab).
  const g: GameState = c ? { ...g0, ship: { ...g0.ship, lastFight: { date: logDate(g0), title: c.outcome ? outcomeText(c) : "Called off",
    ...(c.training ? { training: true } : {}), log: c.log,
    names: Object.fromEntries([...enemiesOf(c).map((p) => [p.key, p.ship.name] as const), ...(c.fallen ?? []).map((f) => [f.key, f.ship.name] as const)]) } } } : g0;
  // Training touches nothing: put away, and that's all (the log kept).
  if (c?.training) { const shut = closeCombat(g); return { g: { ...shut, ship: { ...shut.ship, lastFight: g.ship.lastFight } }, crew }; }
  let after = closeCombat(g);
  // Those lost in a boarding fight (killed, or captured and gone with her: engine.ts loseOurs), and the wounds of the
  // rest; those not on a ship destroyed, where nobody is left to tend or to bury.
  { const lost = new Set(c?.ships.player.lost ?? []), r = casualties(after, crew, { lost, hits: c?.outcome === "destroyed" ? [] : (c?.ships.player.injuries ?? []).filter((h) => !lost.has(h.name)), lostHow: "in the boarding fight", how: "in the fight" }); after = r.g; crew = r.crew; }
  // An attack of ours on a lawful ship (law.ts): who saw, and what the authorities do about it. Jumping out of it is no
  // way round that (the user's, 26 December 2026).
  // Not a ship with nobody aboard (a mission's wreck, called on before that was stopped): no crime, nobody to tell.
  // Each of theirs by her own kind (combat/engine.ts ShipKind): the lawful ones we attacked, a target and her escort.
  // The law come for us and fired on is an attack of ours too (the user's, 15 December 2026: shooting at the police is an
  // offence, whoever started it; and 17 December: at hunters where we are wanted, the same). combat/game.ts ofTheLaw.
  let reported: boolean | undefined, named = !after.ship.dark;
  // A job's attack in its own power's space (the user's, 18 December 2026: a Navy job's target and her escort are often
  // the power's own ships): that power counts it for no law at all, neither the attack nor its law ships beaten.
  const job = c?.by === "player" ? jobOfContact(g0, c.contact ?? "") : undefined, official = job?.mission.official;
  const ownJob = !!official && official === authorityOf(hereOf(u, after)).id;
  const shotLaw = !!c && c.by !== "player" && firedOn(c);
  const lawfulHit = c ? theirShips(c).filter((x) => (c.by === "player" ? x.kind.lawful : shotLaw && ofTheLaw(c, x.kind))) : [];
  if ((c?.by === "player" || shotLaw) && !ownJob && lawfulHit.length && c.outcome && c.outcome !== "destroyed" && !nobodyAboard(after, c.contact ?? "")) {
    const here = hereOf(u, after);
    // One of them left to report it: not destroyed, nor (the last of them) scuttled with her crew aboard, nor any that struck paid off or
    // threatened into silence (combat/game.ts hushCrew).
    const final = c.focus ?? "e0", quiet = new Set(c.hush?.ok ? struckTo(c).map((x) => x.key) : []);
    const left = lawfulHit.filter((x) => x.outcome !== "pirates destroyed" && !(x.key === final && c.scuttled && !c.crewOff) && !quiet.has(x.key));
    // Her call for help, rolled as we attacked her (combat/distress.ts); one of the law's come for us and fired on makes hers now.
    const called = structuredClone(c);
    if (!called.call) callForHelp(called, !!after.ship.dark);
    const { out: distress, named: herWord, sighting } = called.call!;
    const witnesses = bystanders(after, crew, u).filter((b) => b.id !== c.contact && Math.hypot(b.dx, b.dy) <= VERY_LONG_KM && tellsLaw(after, b));
    const tower = towerKm(after, u);
    // Reported to whoever's space it happened in (law.ts): the last attack in their space, for "moving on".
    const auth = authorityOf(here), last = lawNow(after, auth).lastAttack, lastAt = last ? u.byHex.get(last.at) : undefined;
    // An attack on a mission's own target is the mission's (missionplay.ts): a pardon covers it.
    const mission = missionOfAttack(g0, c.contact);
    // Running dark, we are named if she knew us and got word out, or one looking on made us out (sensing.ts recognised).
    const seen = after.ship.dark ? recognised(c.ships.player, witnesses.map((b): Witness => ({ name: `${b.c.kind} ${b.c.name}`, ship: contactShipOf(b.c).ship,
      band: bandAt(Math.hypot(b.dx, b.dy)) })), shuffled(c.seed ^ 0x51ab3c7d)) : null;
    const byHer = herWord && (distress || left.length > 0), tales = [...(distress || left.length ? [sighting] : []), seen?.text];
    // How good a description they can give of us, the best of those who tell of it.
    const looks = [...(distress || left.length ? [c.range] : []), ...witnesses.map((b) => bandAt(Math.hypot(b.dx, b.dy))), ...(tower === null ? [] : [bandAt(tower)])].flatMap((b) => sightDM(b) ?? []);
    // Taken in by the ship we attacked: she knows who we are (playtest, 17 December 2026).
    const heldByHer = !!after.ship.court && !g.ship.court;
    const tale = heldByHer ? "they took us in for it" : byHer ? sighting : seen?.named ? seen.text : tales.filter(Boolean).join("; ");
    named = byHer || !!seen?.named || heldByHer || !after.ship.dark;
    // Firing back at the law of a power our letter of marque is against: the letter covers it, as it would an attack.
    const cover = shotLaw ? coverOf(after, u, here, {}) : null;
    const r = reportAttack(after, { auth, at: here.at, where: here.name, port: starportOf(here.uwp, here.seed).cls, victim: victimOf(c), fight: c.seed,
      survived: left.length > 0, reporters: victimOf(c, left.map((x) => x.key)), distress, witnesses: witnesses.length, ...(tower === null ? {} : { tower: true }), named, ...(tale ? { sighting: tale } : {}), look: looks.length ? Math.max(...looks) : -2, circumstance: fightCircumstance(c), ...(lawfulHit.some((x) => ofTheLaw(c, x.kind)) ? { onLaw: true } : {}), ...(c.marque ? { marque: true, marqueBy: c.marque.issuer } : shotLaw && cover ? { marque: true, marqueBy: cover.issuer } : {}), ...(lastAt ? { parsecs: parsecs(here, lastAt) } : {}), raids: raidsNear(after, auth, here, u),
      lawLevel: here.profile.law, ...(mission ? { mission } : {}), ...(official ? { jobFor: official } : {}), ...(lawless(here) ? { lawless: true } : {}) });
    after = { ...r.g, ship: { ...r.g.ship, log: loggedOn(r.g, logDate(after), ...[...r.lines].reverse()) } };
    reported = r.known;
  }
  // The law's own ships beaten (law.ts countBeaten): held against us where it can name us. An attack of ours, if it was
  // reported and we were named; else (hunters, who had found us) with it on, or a Warning out with our name on it.
  const beaten = c && !c.training ? lawLost(c) : 0, sent = c?.law?.auth;
  if (beaten && sent && !(ownJob && sent.id === official) && (reported === undefined ? !after.ship.dark || !!lawNow(after, sent).warning : reported && named)) after = countBeaten(after, sent, beaten);
  // The missions' goals the fight met (missionplay.ts): a target dealt with, pirates beaten in an area, captives taken.
  if (c && !c.training) after = allyAfter(piratesBeaten(missionAfterFight(escortsLost(after, c), c, crew), c, u, after.ship.rumours, jobOfContact(g0, c.contact ?? "")?.station === "corsair"), c);
  // Goods taken off her as she struck take the same time to bring across as any others (playtest, 17 December 2026: 108 t in no time).
  if (tonsOf(after.ship.hold) > tonsOf(g.ship.hold)) after = transferring(after);
  // An attack of ours in a corsair base's system brings its ships out (basedefence.ts): shots fired, or a ship that struck to us.
  // Not one the base itself gave us the job of (playtest, 17 December 2026).
  const forBase = jobOfContact(g0, c?.contact ?? "");
  if (c?.by === "player" && !(forBase?.station === "corsair" && forBase.at === after.at) && c.outcome !== "destroyed" && (firedOn(c) || c.outcome === "yielded" || c.outcome === "taken")) after = rouseBase(after, hereOf(u, after));
  // A day before any other hunters can find us (the user's, 30 December 2026: three lots came one after another, with no time to plot a jump).
  if (c && c.outcome !== "destroyed" && (c.foe === "hunters" || c.foe === "inspectors")) {
    const w = hereOf(u, after);
    after = { ...after, ship: { ...after.ship, huntersFrom: Math.ceil(clockHours(after) + GRACE_HOURS) } };
    if (!after.ship.court && c.outcome !== "jumped" && huntersNear(after, w, (hex) => { const h = u.byHex.get(hex); return h ? parsecs(w, h) : 99; })) after = { ...after, ship: { ...after.ship, log: logged(after, "More hunters are looking for us near here. We have about a day before they can find us: time to plot a jump and go.") } };
  }
  const plot = g.ship.plot;
  if (after.ship.court && !g.ship.court) {
    // Those who caught us go home; any others keep looking (the user's, 17 December 2026).
    const w = hereOf(u, after);
    if (c && (c.foe === "hunters" || c.foe === "inspectors")) after = huntHome(after, w, (hex) => { const h = u.byHex.get(hex); return h ? parsecs(w, h) : 99; });
    after = takenIn(after, u);
  } else if (c && foundOut(c) && c.law?.auth) {
    // Inspected, and neither held nor let go: they know us now, and they aren't taking prisoners.
    const law = lawNow(after, c.law.auth);
    if (noQuarter(law) && !law.cleared) return { g: startFight(after, crew, u, c.seed % 100_000, { foe: "hunters", cause: "The hunters, who know us now", temper: KILL_TEMPER, hail: "", range: "close",
      these: { pirate: c.ships.pirate, wing: (c.wing ?? []).map((p) => p.ship) } }), crew };
  }
  if (c?.outcome !== "jumped" || !plot) return { g: after, crew };
  const next = u.byHex.get(plot.to);
  if (!next) return { g: after, crew };
  // Jumped out under way: the trip stops where she is, and the jump is made from there.
  if (after.ship.trip) after = stopHere(after, u);
  // The fight checked the fuel as it went; this is the last word before the drive fires.
  const here = hereOf(u, after);
  if (after.ship.fuel < jumpFuel(parsecs(here, next))) return { g: { ...after, ship: { ...after.ship, log: logged(after, "Not enough fuel left to jump.") } }, crew };
  // A ship in our charge waiting for us in this system is lost to us; so is one that stood off from the fight and can't jump.
  const charge = escortJob(after);
  if (charge && (charge.mission.escort.waits || (!c.ward && escortHeld(after, true)))) after = escortLost(after, charge.id, "abandoned");
  // A jump in a hurry is a level harder (Core p171), and a damaged jump drive DM-2 more (p170); inside a jump shadow
  // DM-4, or DM-8 within 10 diameters (Companion p149).
  return { crew, g: engageJump(after, crew, u, here, next, plot.target, { shadow: shipShadow(after, u), extra: [
    { label: "in a hurry, in a fight", dm: -2 },
    ...((c.ships.player.crits.jdrive ?? 0) === 1 ? [{ label: "jump drive damaged", dm: -2 }] : []),
    // A jumpbreaker missile's hit, this round or last (High Guard p37).
    ...(c.jumpbreaker !== undefined && c.jumpbreaker >= c.round - 1 ? [{ label: "jumpbreaker", dm: -8 }] : []),
  ] }) };
}

/**
 * Whether one of the traffic tells the law what she saw: somebody aboard her to tell it, and neither a pirate nor any
 * other outlaw (playtest, 18 December 2026: one running dark was named as "the Unknown Cold Toll"), nor berthed at a
 * port, which sees nothing of a fight out in space (the user's, 18 December 2026).
 */
function tellsLaw(g: GameState, b: Bystander): boolean {
  const berthed = !("from" in b.c.place) && isBerthed(b.c.place);
  return !berthed && roleOf(b.c.kind) !== "pirate" && !tellsNothing(g, b.id);
}

/** How far off the highport is, if it is within Very Long range: its traffic control watches as one onlooker (the user's, 18 December 2026). Null if not. */
function towerKm(g: GameState, u: Universe): number | null {
  if (g.ship.jump) return null;
  const { system, bodies } = systemNow(g, u), port = bodies.find((b) => b.kind === "highport");
  if (!port) return null;
  const at = shipAt(g, system, bodies), km = Math.hypot(port.x - at.x, port.y - at.y) * AU_KM;
  return km <= VERY_LONG_KM ? km : null;
}

/**
 * A mission target's escort destroyed stays destroyed: the job's count of them goes down (playtest, 18 December 2026: one
 * Patrol Corvette came back whole each time we fired on her target). Escorts are named for her (combat/game.ts startAttack).
 */
function escortsLost(g: GameState, c: CombatState): GameState {
  const m = missionShipOf(c.contact ?? "");
  const gone = m?.part === "target" ? theirShips(c).filter((x) => x.outcome === "pirates destroyed" && /\bescort( \d+)?$/.test(x.ship.name)) : [];
  if (!gone.length) return g;
  // The first escort is her guard and the rest Police Cutters (attackOn): with the guard gone, a cutter leads.
  const guardGone = gone.some((x) => /\bescort( 1)?$/.test(x.ship.name));
  return withPatron(g, m!.job, (p) => (p.mission.target ? { ...p, mission: { ...p.mission, target: { ...p.mission.target, escort: Math.max(0, p.mission.target.escort - gone.length),
    ...(guardGone ? { guard: "Police Cutter" } : {}) } } } : p));
}

/** The system's traffic from our ship (km east and north), for the fight's plot: the ship we're fighting left out. Kept for the watch. */
interface Bystander { id: string; c: Contact; dx: number; dy: number; label: string }
let bystanderCache: { key: string; list: Bystander[] } | null = null;

export function bystanders(g: GameState, crew: readonly CrewMember[], u: Universe): Bystander[] {
  if (g.ship.jump) return [];
  const gNow = now(g), key = `${g.at}|${clockHours(gNow).toFixed(2)}|${g.ship.combat?.contact ?? ""}|${(g.ship.hailed ?? []).length}|${g.ship.hailed?.[0] ?? ""}`;
  if (bystanderCache?.key === key) return bystanderCache.list;
  const { here, system, bodies, hr } = systemNow(g, u);
  const at = shipAt(g, system, bodies);
  const list = contactsIn(u, here, bodies, gNow).filter((c) => c.id !== g.ship.combat?.contact).map((c) => {
    const p = contactAt(g, c, system, bodies, hr);
    const dx = (p.x - at.x) * AU_KM, dy = -(p.y - at.y) * AU_KM;
    return { id: c.id, c, dx, dy, label: identified(c, Math.hypot(dx, dy), g, crew) ? c.name : "?" };
  });
  bystanderCache = { key, list };
  return list;
}
