/**
 * The fuller missions played out (docs/missions.md; what they are and how they are offered: missions.ts). House
 * rules throughout, the user's, 4 December 2026, unless a book is named.
 *
 * - A mission's contacts (its target ship, the pirates of an anti-piracy area, a lost ship found, a rival searcher)
 *   are put in the traffic by traffic.ts, their ids made and read in contactid.ts, and coloured as mission targets.
 * - Search and rescue: a sweep is the Core's Analysing Sensor Data check (CRB p67): Average (8+) Electronics
 *   (sensors), INT, 1D hours; success covers a patch of the area, Effect 4+ two. A rival sweeps a patch on 2D 8+.
 * - A fight with a mission's own target (or a pirate in an anti-piracy area) ticks off its goals; an attack on a
 *   mission target is the mission's, for a pardon (law.ts).
 * - Reported where the patron was met: paid for the goals met by the due date, however late the report (a goal met
 *   after it, nothing; a trap, nothing), a pardon given for any success, the patron becoming a regular; complete failure, a Naval patron's bar once the ship has left.
 */
import { ruinKept } from "./ruins";
import { shadowId } from "./shadow";
import { siteWhere } from "./sitejobs";
import { patronOf, withPatron } from "./byid";
import { keepingStation } from "./chase";
import { atSensors } from "./scan";
import { missionShipId, missionShipOf } from "./contactid";
import { cap, andList, possessive, cr, plural } from "./text";
import type { GameState } from "./game";
import type { Universe, World } from "./universe";
import { dayOf, addDays, clockHours, PERIOD_DAYS } from "./calendar";
import { pardon, worsened } from "./law";
import { authorityOf, namedAt } from "./polity";
import { SHIP } from "./ship";
import { fillHold, holdRoom } from "./trade/market";
import { dice, times31 } from "./seeded";
import { berthsOf, freeBrig, revive, BASIC_HOLD_TONS, POD_TONS } from "./trade/passengers";
import { characteristicDM } from "@chargen/rules/tables";
import { handDMs, bestHand } from "./skills";
import { check, describeCheck, spanD, hoursText, d6 } from "./rules";
import { repairerFor, repairDM, repairDMs, sparesFree, mendChance, mendSpares } from "./upkeep";
import { moraleDM } from "./payroll";
import { atStarport, servesIn, stationHere, type BaseKind, type Station } from "./bases";
import { aboutAboard, wreckFind, beatenFind, damaged, salvageFind, salvageHours, withFind } from "./encounters";
import { paidForSunk, pirateBounty, takePrize, type PrizeOffer } from "./marque";
import { BAND_KM, kmText, kmBetween } from "./distance";
import { asDisabled, boardAndLoot, cargoLeft, lootPrize, lostOf, transferring } from "./combat/game";
import { kindStats } from "./combat/targets";
import { isHeavyPirate } from "./combat/foes";
import { reportedAt, sailedOn, stillAbout, herGone, herWreck, cargoInHer, goalsEarned, successOf, targetAt, cargoWorth, type HerFault, type Rescue, type TargetShip, type Goal, goalMet, areaRel, navysJob, baseSold, salvageOf, hourText } from "./missions";
import { now } from "./gameclock";
import { escortAfter, escortHeld, escortJob, herAway, herFaults, lostInFight, retaken, withEscort, type Escort } from "./escort";
import { befriend, rumoursKept, payTimes, dropRegular, failJob, lateDelivery, lotMission, markDropped, serviceLetDown, nearestReportBase, regularOf, reportPolity, reportsAt, NOTHING_ABOARD, surveyName, heroDM, stretchJobs, type Patron, type MissionKind } from "./patrons";
import { scoutIntelIn } from "./honours";
import { scoutIntel } from "./corsair";
import { corsairsHearJob, corsairsShun } from "./corsairstanding";
import type { CrewMember } from "./crew";
import { prisonersOf, sheIsBeaten, sheIsDown, theirShips, weGaveIn, type CombatState } from "./combat/engine";
import { tenths, type Passenger, tonsOf } from "./trade/cargo";
import { missionLine, withHud } from "./hudlines";
import { servicesHere } from "./services";
import { carried, courtFirst, doing, addTask, inspectionBlock, paidWhenDone } from "./tasks";
import { logDate, loggedInOrder } from "./shiplog";
import { booked } from "./books";
import { hereOf, systemNow } from "./whereabouts";
import { stopFastForward } from "./fastforward";
import { shipPlace, isBerthed } from "./travel";

/** Mission targets and places, wherever they show (the user's choice, 4 December 2026). */
export const MISSION_COLOUR = "#ffa040";
/** A rival searcher's colour (the user's pick 3a, 12 December 2026): told apart from the mission's own ships. */
export const RIVAL_COLOUR = "#d79cff";
/** The search task's label. */
const SEARCHING = "Searching the area";

/** A patron whose mission was done (in full or in part): called on directly at their world or base. */
export interface Regular { id: string; who: string; title: string; roll: number; at: string; where: string; station?: Station; done: number;
  /** A scout met at a naval base (bases.ts servesIn). */
  service?: "scout";
  /** The day last called on (saves from before kept the 28-day period: oldsaves.ts converts it). */
  calledOn?: string; since: string;
  /** A job done for them since we last called (the user's, 18 December 2026): they may be called on again at once. */
  again?: true;
  /** The honours level already given for this contact (honours.ts honoursDue): 0 to 3. */
  honoured?: number }

/**
 * A mission's target ship come into our system (the user's, 12 December 2026): in from jump, or there when we arrive.
 * Logged and on the HUD (the bridge pings), once for each stop of her route; any fast-forward goes back to the hour she
 * came, and stops there. `n`: the game now (gameclock.ts now). Null if none new.
 */
export function targetsArrived(g: GameState, n: GameState): GameState | null {
  if (g.ship.jump) return null;
  const h = clockHours(n), from = clockHours(g), seen = new Set(g.ship.targetsSeen ?? []);
  let first: { at: number; came: { key: string; line: string }[] } | null = null;
  for (const p of g.ship.patrons ?? []) {
    const t = p.mission.target;
    if (!p.taken || p.done || !t || !stillAbout(p.mission)) continue;
    // Here at some time since the state was kept, by the hour she came (or that, if she was here already).
    const stop = t.route.findIndex((s, i) => s.at === g.at && s.arrive <= h && s.leave > from && !seen.has(`${p.id}|${i}`));
    if (stop < 0) continue;
    const at = Math.max(from, t.route[stop]!.arrive);
    const came = { key: `${p.id}|${stop}`, line: `The ${t.kind === "Unknown" ? "pirate" : t.kind} ${t.name}, the target of ${possessive(p.who)} mission, is in the system: find her at Sensors.` };
    if (!first || at < first.at - 1e-6) first = { at, came: [came] };
    else if (at < first.at + 1e-6) first.came.push(came);
  }
  if (!first) return null;
  const keys = first.came.map((x) => x.key), lines = first.came.map((x) => x.line);
  // Already past her stay with nothing to stop (the app closed meanwhile): nothing to find.
  g = stopFastForward(g, false, first.at);
  // Only the running missions' keys kept.
  const live = (k: string) => (g.ship.patrons ?? []).some((p) => k.startsWith(`${p.id}|`) && p.taken && !p.done);
  const ship = { ...g.ship, targetsSeen: [...(g.ship.targetsSeen ?? []).filter(live), ...keys], log: loggedInOrder(g, ...lines) };
  return withHud({ ...g, ship }, lines.map((l) => ({ alert: l })));
}

/** A job's search, or its target ship, with a change to it. */
const withRescue = (g: GameState, id: string, patch: Partial<Rescue>): GameState =>
  withPatron(g, id, (p) => (p.mission.rescue ? { ...p, mission: { ...p.mission, rescue: { ...p.mission.rescue, ...patch } } } : p));
const withTarget = (g: GameState, id: string, patch: Partial<TargetShip>): GameState =>
  withPatron(g, id, (p) => (p.mission.target ? { ...p, mission: { ...p.mission, target: { ...p.mission.target, ...patch } } } : p));
/** A target that struck to us, about in the traffic again as she was before it (traffic.ts isGone). */
const atLarge = (g: GameState, id: string): GameState => {
  const n = withTarget(g, id, { taken: undefined }), her = missionShipId(id, "target");
  return { ...n, ship: { ...n.ship, gone: (n.ship.gone ?? []).filter((x) => x !== her) } };
};
/**
 * A renowned pirate who struck to us, and then got away before our prize crew were aboard her or she was destroyed (we
 * jumped out, or left her where she lay): still to be hunted. Null if none has.
 */
export function pirateAtLarge(g: GameState): GameState | null {
  if (g.ship.jump || g.ship.combat || g.ship.event) return null;
  for (const p of running(g)) {
    const t = p.mission.target;
    if (t?.goal !== "pirate" || !t.taken || t.destroyed || !(p.mission.goals ?? []).some((x) => x.id === "destroy" && !x.done)) continue;
    if ((g.ship.derelicts ?? []).some((d) => d.at === g.at && d.beaten?.prizeOffer?.name === t.name)) continue;
    const n = atLarge(g, p.id), line = `The pirate ${t.name} got away from us, and is still wanted by ${p.who}.`;
    return withHud({ ...n, ship: { ...n.ship, log: loggedInOrder(n, line) } }, [missionLine(line)]);
  }
  return null;
}
/** What her loss leaves of the job, once she is marked sunk. */
function loss(g: GameState, job: Patron): string {
  const goal = job.mission.target!.goal, how = goal === "destroy" || goal === "pirate" ? "full" : reportOutlook(g, job.id)?.how;
  return `${cap(possessive(job.who))} mission ${how === "full" ? "is done; report it" : how === "partial" ? "has that much done" : how === "late" ? "is done, but late" : "can't now be done"}.`;
}
const targetSunk = (g: GameState, id: string, date: string): GameState => withPatron(withTarget(g, id, { destroyed: date }), id, (p) => tick(p, "destroy", date));
export const tick = (p: Patron, goal: string, date: string): Patron =>
  ({ ...p, mission: { ...p.mission, goals: (p.mission.goals ?? []).map((x) => (x.id === goal && !x.done ? { ...x, done: date } : x)) } });
// Dated the day the count is reached, as tick dates a goal: inTime judges a goal by that, and an undated one by the day
// it is reported (the naval rerun, 15 December 2026: two pirate ships sunk in time went unpaid, reported late).
const count = (p: Patron, goal: string, n: number, date: string): Patron =>
  ({ ...p, mission: { ...p.mission, goals: (p.mission.goals ?? []).map((x) => {
    if (x.id !== goal) return x;
    const have = Math.min(x.need ?? Infinity, (x.have ?? 0) + n);
    return { ...x, have, dated: [...(x.dated ?? []), { date, n: have - (x.have ?? 0) }], ...(!x.done && x.need && have >= x.need ? { done: date } : {}) };
  }) } });

/** A cargo brought in, or part of it: `tons` more handed over, and paid by the ton (missions.ts goalsEarned). */
const tickPart = (p: Patron, goal: string, n: number, date: string, of?: number): Patron => {
  const q = tick(p, goal, date);
  return { ...q, mission: { ...q.mission, goals: (q.mission.goals ?? []).map((x) => { const all = x.tons ?? of;
    return x.id === goal && all ? { ...x, tons: all, got: Math.min(all, (x.got ?? 0) + n) } : x; }) } };
};
const tickCargo = (p: Patron, tons: number, date: string): Patron => tickPart(p, "cargo", tons, date);

/** The tons aboard taken for a mission. */
const jobTons = (g: GameState, id: string): number => tonsOf(g.ship.hold.filter((l) => l.kind === "goods" && l.mission === id));

/** Cargo aboard for jobs that are over and didn't pay for it: no longer the job's. Ours, but it was somebody's, so it counts as stolen (trade/stolen.ts; the user's, 17 December 2026: not handing it over paid its full price). */
const oursNow = (hold: GameState["ship"]["hold"], over: (id: string) => boolean): GameState["ship"]["hold"] =>
  hold.map((l) => { const id = lotMission(l); if (!id || !over(id)) return l; const { mission: _m, ...rest } = l as typeof l & { mission?: string }; return { ...rest, ...(l.kind === "goods" ? { stolen: true } : {}) } as typeof l; });

/** Missions running: taken, not yet reported. */
export const running = (g: GameState): Patron[] => (g.ship.patrons ?? []).filter((p) => p.taken && !p.done && !!p.mission.goals);

/**
 * What the ships in a system are worked out from (traffic.ts contactsIn), as a key to keep them by, the clock at `h`:
 * the watch, a new target, one gone, and what changes the missions' own, so a find or a stop shows at once.
 */
export function contactsKey(g: GameState, h: number): string {
  const jobs = running(g).map((p) => { const m = p.mission, at = m.target ? targetAt(m.target, h) : null;
    return [p.id, m.rescue?.sweeps, m.rescue?.found?.h, m.rescue?.crewed?.length, m.rescue?.rival?.covered.length, m.rescue?.rival?.gone, m.target?.taken, m.target?.destroyed, at?.stop, at?.inJump].join(","); });
  const wrecks = (g.ship.derelicts ?? []).map((d) => `${d.id}${d.place ? "p" : ""}${d.repairable ? "r" : ""}`), tg = g.ship.target;
  return [g.at, Math.floor(h / 6), jobs.join(";"), wrecks.join(","), g.ship.gone?.join(","), shadowId(g), tg && `${tg.id}${tg.track.end.kind}${tg.track.end.at}`].join("|");
}

/** The mission a contact belongs to, if it is running. */
export function jobOfContact(g: GameState, id: string): Patron | undefined {
  const job = missionShipOf(id)?.job;
  return job ? running(g).find((p) => p.id === job) : undefined;
}

/**
 * Why nobody aboard a lost ship (a search's, found) can answer a hail or hail us: her crew dead, frozen in the low
 * berths, or only a beacon there. Null if someone can, or she isn't one.
 */
export function nobodyAboard(g: GameState, id: string): string | null {
  const p = jobOfContact(g, id), r = p?.mission.rescue;
  if (!p || !r?.found || missionShipOf(id)?.part !== "lost") return null;
  if (r.find === "bait") return "only an automatic beacon";
  if (r.crewed) return null;
  if (r.found.dead) return "her crew are lost";
  if ((r.crewOff ?? 0) >= r.ship.crew) return "her crew are aboard us";
  if (r.find === "frozen") return "her crew are frozen in the low berths";
  return null;
}

/** A search's lost ship, found: the mission, or undefined if she isn't one. */
export function lostShipJob(g: GameState, id: string): Patron | undefined {
  const p = jobOfContact(g, id);
  return p?.mission.rescue?.found && missionShipOf(id)?.part === "lost" ? p : undefined;
}

/**
 * What a lost ship's crew say as we close on her: glad to see us, what's broken, and a plea for help. Null when
 * nobody aboard can call (nobodyAboard), our own prize crew is aboard, or she isn't one.
 */
export function rescuePlea(g: GameState, id: string): string | null {
  const p = lostShipJob(g, id), r = p?.mission.rescue;
  if (!p || !r || r.crewed || nobodyAboard(g, id)) return null;
  const f = r.faults ?? [], parts = f.map((x) => HER_FAULT[x.kind]);
  const list = andList(parts);
  const broken = list ? `Our ${list} ${parts.length > 1 ? "are" : "is"} ${f.every((x) => x.destroyed) ? "gone" : "out"}, and we've` : "We've";
  return `"${r.ship.name} here. We see you, thank God. ${broken} been adrift since ${r.lost}. Can you help us?"`;
}

// ---- Search and rescue: the area --------------------------------------------------------

/** The search area's radius, km: wider as the trail goes cold. */
export const areaKm = (r: Rescue) => 25_000 * Math.sqrt(r.patches / 4);
/** Patches still to cover. */
export const uncovered = (r: Rescue) => Array.from({ length: r.patches }, (_, k) => k).filter((k) => !r.covered.includes(k) && !(r.rival?.covered ?? []).includes(k));

/** Why the ship can't sweep the area now, or null. `inArea`: the bridge's word that she is within it. */
export function sweepBlock(g: GameState, p: Patron, inArea: boolean): string | null {
  const r = p.mission.rescue;
  if (!r) return "Not a search";
  if (r.found) return "She has been found";
  if (g.ship.combat) return "In a fight";
  if (g.ship.jump) return "In Jump Space";
  if (g.at !== r.at) return `Only in the ${r.atName} system`;
  if (g.ship.trip) return "Under way";
  if (isBerthed(g.ship.loc)) return "Must be out in space";
  if (!inArea) return "Fly to the search area first";
  if (doing(g, "sweep")) return "Already searching";
  return null;
}

/**
 * Her damage, rolled when a crippled ship is found: 1D faults, Severity 1D-2 (at least 1), destroyed on a 6. Never
 * the hull (the user's pick 2a, 13 December 2026): a ship whose hull is destroyed is gone, so a 6 there is Severity 4.
 */
function faultsOf(id: string): HerFault[] {
  const d = dice(id, "her faults"), n = d.d6(), out: HerFault[] = [];
  const kinds: HerFault["kind"][] = ["mdrive", "power", "jdrive", "sensors", "hull"];
  for (let i = 0; i < n; i++) {
    const kind = kinds[Math.floor(d.random() * kinds.length)]!, die = d.d6();
    const had = out.find((f) => f.kind === kind);
    const gone = die === 6 && kind !== "hull";
    if (had) { had.severity = Math.max(had.severity, Math.max(1, die - 2)); if (gone) had.destroyed = true; continue; }
    out.push({ id: `${id}|${kind}`, kind, severity: Math.max(1, die - 2), ...(gone ? { destroyed: true } : {}) });
  }
  return out;
}

export const HER_FAULT: Record<HerFault["kind"], string> = { mdrive: "manoeuvre drive", power: "power plant", jdrive: "jump drive", sensors: "sensors", hull: "hull" };

/**
 * A sweep of the area (the Core's Analysing Sensor Data check, CRB p67): rolled now, known when its 1D hours are up.
 * Success covers one patch, Effect 4+ two; the rival, once she has come, sweeps one on 2D 8+. If she is in a patch
 * covered, she is found (by whoever covered it first).
 */
export function startSweep(g: GameState, crew: readonly CrewMember[], id: string): { g: GameState; text: string } | string {
  const p = patronOf(g, id), r0 = p?.mission.rescue;
  if (!p || !r0) return "That search is over.";
  const r: Rescue = { ...r0, covered: [...r0.covered], ...(r0.rival ? { rival: { ...r0.rival, covered: [...r0.rival.covered] } } : {}) };
  const d = dice(id, "sweep", r.sweeps);
  const { who, dms } = atSensors(g, crew, ["INT"]);
  const c = check(`Searching the area (${who})`, 8, dms);
  const hours = spanD(1, d.random);
  const left = uncovered(r);
  const ours = c.success ? left.slice(0, c.effect >= 4 ? 2 : 1).map(() => left.splice(Math.floor(d.random() * left.length), 1)[0]!) : [];
  // Nearer patches are searched first in no particular order; she is found if hers is among them.
  r.sweeps += 1;
  r.covered.push(...ours);
  const lines: string[] = [`${describeCheck(c)}: ${ours.length ? `${ours.length} patch${ours.length === 1 ? "" : "es"} of the area covered` : "nothing covered"} in ${hoursText(hours)}.`];
  const h = clockHours(g) + hours;
  let found: Rescue["found"] | undefined;
  if (ours.includes(r.her)) found = { date: g.date, h, by: "us", dead: false };
  // The rival, once she has come: she sweeps too, unless beaten or warned off (−2).
  if (r.rival && r.sweeps > r.rival.after && !r.rival.gone && !found) {
    const first = r.sweeps === r.rival.after + 1;
    if (first) lines.push(`Another ship has come to search: the ${r.rival.name}.`);
    const theirs = uncovered(r);
    if (theirs.length && d.roll(2) >= 8) {
      const k = theirs[Math.floor(d.random() * theirs.length)]!;
      r.rival.covered.push(k);
      if (k === r.her) found = { date: g.date, h, by: "rival", dead: false };
    }
  }
  if (found) {
    // Her awake crew live 2D + 7 days from when we took the job; past it, she is found a wreck (the user's pick 20.1b,
    // 15 December 2026: counted from when she was lost, the crew were nearly always dead by the time we got there).
    const fromH = dayOf(p.taken ?? r.lost) * 24, dead = r.find === "wreck" || (r.find === "crippled" && h > fromH + r.life * 24);
    found.dead = dead;
    r.found = found;
    // Her damage: a crippled ship's, her crew alive or not (a crippled ship whose crew died waiting can still be repaired
    // and crewed home). A wreck is a wreck: she never flies again (the user's, 15 December 2026).
    if (r.find !== "bait" && r.find !== "wreck") r.faults = faultsOf(id);
    const s = r.ship;
    if (found.by === "rival") {
      // The rival found her first: she starts stripping her, and we have 1D hours to get there.
      const strip = d.d6(), reach = 1 + d.d6() / 2;
      if (reach <= strip) {
        lines.push(`The ${r.rival!.name} found the ${s.name} first, but we reached her in ${hoursText(reach)}, before she could strip her${r.rival!.kind === "pirate" ? "; the pirate turns on us" : "; she stands off"}.`);
      } else {
        r.stripped = true;
        r.ship = { ...s, cargo: [] };
        lines.push(`The ${r.rival!.name} found the ${s.name} first and had stripped her before we got there (${hoursText(strip)}): ${r.rival!.kind === "pirate" ? "she is a gutted wreck, her crew dead" : "her cargo is gone and the claim is theirs, the crew with them"}.`);
        found.dead = r.rival!.kind === "pirate" ? true : found.dead;
      }
    } else lines.push(`Found her: the ${s.kind} ${s.name}, ${r.find === "bait" ? "running a distress beacon" : r.find === "wreck" ? "dead in space, her crew lost" : dead ? `crippled, her crew dead${neverMoved(r, p.at) ? `, ${neverMoved(r, p.at)}: she can't be moved, only salvaged` : ": a prize crew can bring her in, or she can be salvaged"}` : r.find === "frozen" ? "crippled, her crew frozen in the low berths" : "crippled, her crew alive"}.`);
    // A wreck is salvaged from Sensors, alongside her (wreckOf, salvageHer; the user's, 12 December 2026: the Piloting
    // pop-up's salvage and the mission's own buttons were two stories of one ship).
    const wreck = wreckOf(id, r, p.at);
    if (wreck) lines.push(`She is ${wreck.hurt}: salvage her from Sensors, once alongside.`);
  }
  const hud = lines.join(" ");
  return { g: addTask(g, { kind: "sweep", label: SEARCHING, hours, hud: true, log: `${logDate(g)} ${hud}`, sweep: { job: id, rescue: r } }), text: `${who} works the sensors: ${hoursText(hours)}.` };
}

/** A lost ship baited by pirates (a patron's trap): the beacon was theirs, and they spring it once she is found. */
export function springBait(g: GameState): { g: GameState; cause: string; seed: number } | null {
  if (g.ship.jump || g.ship.trip || g.ship.combat) return null;
  const p = running(g).find((x) => x.mission.rescue?.find === "bait" && x.mission.rescue.found && x.at && g.at === x.mission.rescue.at);
  if (!p) return null;
  const line = `The ${possessive(p.mission.rescue!.ship.name)} beacon was bait: pirates were waiting, and ${possessive(p.who)} job was a trap.`;
  const g2 = withPatron(g, p.id, (x) => ({ ...x, done: "failed" as const, until: addDays(g.date, 28) }));
  // Whoever set us up is no regular of ours.
  g2.ship = { ...g2.ship, regulars: dropRegular(g2.ship.regulars, p) };
  const seed = times31(p.id);
  return { g: { ...g2, ship: { ...g2.ship, log: loggedInOrder(g, line) } }, cause: "A pirate's trap: the lost ship was bait", seed: seed % 100_000 };
}

/**
 * A rival searcher, by her contact: her job and its rescue, while she is still in it.
 */
export function rivalOf(g: GameState, contactId: string): { p: Patron; r: Rescue } | null {
  const p = missionShipOf(contactId)?.part === "rival" ? jobOfContact(g, contactId) : undefined, r = p?.mission.rescue;
  return p && r?.rival ? { p, r } : null;
}

/** What a rival searcher says, hailed or hailing as we close (the user's pick 1a, 12 December 2026): by her kind. */
export function rivalWords(r: Rescue, name: string, kind: string): string {
  const rv = r.rival!, lost = r.ship.name, hers = r.found?.by === "rival";
  if (rv.kind === "pirate") return hers ? `"She's ours. Come any closer and you join her."` : `"Turn about. Whatever's adrift out here is ours, and so is anyone who gets in the way."`;
  if (rv.kind === "company") return hers ? `"This is the ${kind} ${name}. We have the ${lost}, under our company's contract. Stand off."`
    : `"This is the ${kind} ${name}. Our company holds a contract on the ${lost} and her cargo. Keep clear of our search."`;
  return hers ? `"This is the ${kind} ${name}. We found the ${lost} first, so she's ours. Salvage law's plain enough."`
    : `"This is the ${kind} ${name}. Heard the ${lost} went missing. Salvage law's plain enough: whoever finds her first keeps her."`;
}

/** Warning a rival off the search: talked round, or threatened (Core p71: Persuade covers intimidation). */
export type WarnHow = "warn" | "threaten";

/** Threatened and not cowed, the 2D roll on which she opens fire (none: a company ship never fights). */
export const RIVAL_FIRES: Record<NonNullable<Rescue["rival"]>["kind"], number | null> = { pirate: 7, jumper: 9, company: null };

/**
 * Warning a rival off (the user's, 12 December 2026; house rule, the books have no rule for it). Warned: Persuade with
 * INT or SOC, Average (8+) for a claim-jumper, Difficult (10+) for a company ship (she has a contract) or a pirate;
 * success, she leaves the search; failure, she won't listen again. Threatened (Persuade with STR or SOC, as the
 * Core's Intimidating a Thug, p71): a provocation more than a way to be rid of her. It works only on Very Difficult (12+);
 * otherwise she rolls 2D and opens fire on RIVAL_FIRES (a pirate 7+, a claim-jumper 9+, a company ship never), else
 * ignores us. `outgun` (combat/game.ts outgunning, the fight's own two-to-one test): we outgun her, DM+1 to threaten
 * and DM−1 on her roll to fire; she outguns us, the other way. `fight`: she opens fire on us.
 */
export function warnOffRival(g: GameState, crew: readonly CrewMember[], contactId: string, how: WarnHow, outgun: -1 | 0 | 1 = 0): { g: GameState; text: string; fight: boolean; hail?: string } | string {
  const x = rivalOf(g, contactId);
  if (!x || x.r.rival!.gone) return "She has given up the search already.";
  if (x.r.rival!.deaf) return "She won't hear another word from us.";
  const { p, r } = x, rv = r.rival!;
  const hand = bestHand(crew, how === "warn" ? { skill: "Persuade", stats: ["INT", "SOC"] } : { skill: "Persuade", stats: ["STR", "SOC"] });
  const target = how === "threaten" ? 12 : rv.kind === "jumper" ? 8 : 10;
  const odds = how === "threaten" ? outgun : 0;
  const c = check(`${how === "warn" ? "Warning" : "Threatening"} the ${rv.name} off (${hand.name})`, target, [...handDMs(hand), { label: "crew unpaid", dm: moraleDM(g) },
    { label: odds > 0 ? "we outgun her two to one" : "she outguns us two to one", dm: odds }], "Warning a rival off");
  const fires = RIVAL_FIRES[rv.kind], temper = !c.success && how === "threaten" && fires !== null ? d6() + d6() : 0;
  const fight = fires !== null && temper > 0 && temper - odds >= fires;
  const temperDM = odds ? ` ${odds > 0 ? "−" : "+"}1 ${odds > 0 ? "we outgun her" : "she outguns us"}` : "";
  const said = c.success ? `the ${rv.name} gives up the search for the ${r.ship.name} and sheers off.`
    : fight ? `the ${rv.name} answers with her guns (2D ${temper}${temperDM} vs ${fires}+).`
    : temper ? `the ${rv.name} ignores us and carries on searching (2D ${temper}${temperDM}, opening fire on ${fires}+), and won't hear another word from us.`
    : `the ${rv.name} carries on searching${rv.kind === "company" ? `, and her master says the company will hear of it` : ""}, and won't hear another word from us.`;
  const text = `${describeCheck(c)}: ${said}`;
  const g2 = withRescue(g, p.id, { rival: { ...rv, ...(c.success ? { gone: true } : { deaf: true }) } });
  const hail = rv.kind === "pirate" ? "You were told to turn about. Now you'll learn why." : `Threaten us over the ${r.ship.name}, would you? Let's see you take her.`;
  return { g: { ...g2, ship: { ...g2.ship, log: loggedInOrder(g, text) } }, text, fight, ...(fight ? { hail } : {}) };
}

/** A pirate rival who reached the find with us: she fights (a lawful fight for us). */
export function springRival(g: GameState): { g: GameState; cause: string; name: string; seed: number } | null {
  if (g.ship.jump || g.ship.trip || g.ship.combat) return null;
  const p = running(g).find((x) => { const r = x.mission.rescue; return r?.found?.by === "rival" && !r.stripped && r.rival?.kind === "pirate" && !r.rival.sprung && !r.rival.gone && g.at === r.at; });
  if (!p) return null;
  const r = p.mission.rescue!;
  const g2 = withRescue(g, p.id, { rival: { ...r.rival!, sprung: true } });
  const seed = times31(p.id, 7);
  return { g: g2, cause: `The pirate ${r.rival!.name}, after the ${r.ship.name}`, name: r.rival!.name, seed: seed % 100_000 };
}

/** Whether she can be moved: no destroyed drive or plant, and nothing broken that a trip home needs. */
export function fitToMove(r: Rescue, homeAt0: string): string | null {
  const f = r.faults ?? [], homeAt = r.home ?? homeAt0;
  if (f.some((x) => x.destroyed && (x.kind === "mdrive" || x.kind === "power"))) return "Her drive or power plant is destroyed: she can't be moved";
  const stuck = f.filter((x) => x.kind === "mdrive" || x.kind === "power").map((x) => `her ${HER_FAULT[x.kind]}`);
  if (stuck.length) return `Repair ${stuck.join(" and ")} first (Engineering)`;
  if (homeAt !== r.at && f.some((x) => x.kind === "jdrive" && x.destroyed)) return "Her jump drive is destroyed and home is a jump away: she can't be moved";
  if (homeAt !== r.at && f.some((x) => x.kind === "jdrive")) return "Home is a jump away: repair her jump drive first (Engineering)";
  return null;
}

/** How near we must be stopped to work on her, km (besideBlock): Medium range. */
export const BESIDE_KM = 10_000;

/** The start of besideBlock's answer when we're stopped too far from her: the caller offers an intercept. */
export const TOO_FAR = "Too far from her";

/**
 * Why we can't work on her now (take her crew or cargo off, repair her, put a prize crew aboard), or null: we must be
 * stopped out in space within BESIDE_KM of her, or keeping station on her, 5,000 km off or closer (the user's, 9
 * December 2026: no Close in needed). `km`: how far she is now, where the caller knows (unknown, anywhere in her system
 * will do, as before).
 */
export function besideBlock(g: GameState, p: Patron, km?: number): string | null {
  const r = p.mission.rescue;
  if (!r) return "Not a search";
  const where = `Alongside her in the ${r.atName} system, out in space`;
  if (g.at !== r.at || g.ship.jump) return where;
  const held = carried(g);
  if (held) return held;
  if (g.ship.trip) {
    if (g.ship.target?.id !== missionShipId(p.id, "lost")) return "Under way";
    return keepingStation(g) ? null : "Not beside her yet: the intercept is under way";
  }
  if (isBerthed(g.ship.loc)) return where;
  return km !== undefined && km > BESIDE_KM ? `${TOO_FAR}, ${kmText(km)}: stop within ${kmText(BESIDE_KM)} of her, or intercept her` : null;
}

/**
 * Take her crew aboard: staterooms, then low berths (a frozen crew stays frozen), then the hold as basic passengers.
 * Those there was no room for can be fetched later, once room is made (a crippled ship is only abandoned with all off).
 */
export function takeHerCrew(g: GameState, crew: readonly CrewMember[], id: string): GameState | string {
  const p = patronOf(g, id), r = p?.mission.rescue;
  const off = r?.crewOff ?? 0;
  if (!p || !r || !r.found || r.found.dead || off >= r.ship.crew || r.find === "bait") return "She has nobody to take off.";
  return captivesAboard(g, crew, p, r.ship.crew - off, r.find === "frozen", "rescued", (n) => withRescue(g, id, { crewOff: off + n }), `the ${possessive(r.ship.name)} crew`);
}

/**
 * People taken aboard for a mission (rescued crew, captives): captives in the brigs first (the user's pick 3b,
 * 15 December 2026), then staterooms or low berths, then the hold.
 */
export function captivesAboard(g0: GameState, crew: readonly CrewMember[], p: Patron, n: number, frozen: boolean, what: "rescued" | "captive", after: (n: number) => GameState, who: string): GameState {
  const b = berthsOf(g0, crew);
  const room = holdRoom(g0);
  const brig = what === "captive" ? Math.min(n, freeBrig(g0)) : 0;
  // A frozen crew stays frozen: our low berths, then their own brought across into the hold (POD_TONS each); with no
  // room for those, the rest are woken (the user's, 15 December 2026), each a revival (Core p158: Medic 6+, or they
  // die), and the survivors go to staterooms, then the hold, as any rescued crew.
  const low = Math.min(n - brig, b.freeLow);
  const pods = frozen ? Math.min(n - brig - low, Math.floor(room / POD_TONS)) : 0;
  // Only as many woken as we can house; the rest stay frozen aboard her, to be fetched once room is made.
  const space = b.freeRooms + Math.floor((room - pods * POD_TONS) / BASIC_HOLD_TONS);
  const rest = frozen ? Math.min(n - brig - low - pods, space) : n - brig - low - pods, d = frozen && rest ? dice(p.id, g0.date, g0.hour.toFixed(3), "woken") : null;
  const died = d ? Array.from({ length: rest }, () => !revive(crew, d.roll(2), characteristicDM(d.roll(2)), SHIP.tl, moraleDM(g0))).filter(Boolean).length : 0;
  const awake = rest - died, left = room - pods * POD_TONS;
  const rooms = Math.min(awake, b.freeRooms), inHold = Math.min(awake - rooms, Math.floor(left / BASIC_HOLD_TONS));
  // The dead are off her too: none left to fetch.
  const taken = brig + low + pods + died + rooms + inHold;
  if (!taken) return { ...g0, ship: { ...g0.ship, log: loggedInOrder(g0, `No room for ${who}: no free ${SHIP.brigs ? "brig, " : ""}stateroom, low berth or hold space.`) } };
  const g = after(taken);
  const groups: Passenger[] = [];
  const base = { from: g.at, to: p.at, fare: 0, boarded: g.date, mission: p.id, [what]: true } as const;
  // A second lot taken the same day (the rest of a crew) gets ids of its own.
  const ids = new Set((g.ship.passengers ?? []).map((x) => x.id));
  const idOf = (k: string) => { let id = `${p.id}|${what}|${k}|${g.date}`; for (let i = 2; ids.has(id); i++) id = `${p.id}|${what}|${k}|${g.date}|${i}`; return id; };
  if (brig) groups.push({ ...base, id: idOf("brig"), passage: "basic", count: brig, inBrig: brig });
  if (low) groups.push({ ...base, id: idOf("low"), passage: "low", count: low });
  if (rooms) groups.push({ ...base, id: idOf("room"), passage: "middle", count: rooms });
  if (pods) groups.push({ ...base, id: idOf("pods"), passage: "low", count: pods, inHold: pods });
  if (inHold) groups.push({ ...base, id: idOf("hold"), passage: "basic", count: inHold, inHold });
  const where = n === 1 ? (brig ? "in the brig" : low ? "in a low berth" : rooms ? "in a stateroom" : pods ? "in her own low berth, brought across into our hold" : "in the hold") : [brig ? `${brig} in the brig${SHIP.brigs > 1 ? "s" : ""}` : "", low ? `${low} in low berths` : "", rooms ? `${rooms} in staterooms` : "", pods ? `${pods} in her own low berths, brought across into our hold` : "", inHold ? `${inHold} in the hold` : ""].filter(Boolean).join(", ");
  const woke = frozen && rest ? `; with no room for their low berths, ${rest} woken: ${died ? `${died} didn't survive revival` : "all survived revival"}` : "";
  const line = `Took ${n === 1 ? who : `${taken - died} of ${who}`} aboard (${where || "none"})${woke}${taken < n ? `; no room for ${n - taken} more` : ""}.`;
  return withHud({ ...g, ship: { ...g.ship, passengers: [...(g.ship.passengers ?? []), ...groups], log: loggedInOrder(g, line) } }, [line]);
}

/**
 * Why she can never be moved, or null: a destroyed drive or power plant, or a destroyed jump drive with home a jump
 * away. Only a shipyard replaces a destroyed part (repairHer).
 */
export function neverMoved(r: Rescue, homeAt0: string): string | null {
  const homeAt = r.home ?? homeAt0, gone = (r.faults ?? []).filter((x) => x.destroyed && (x.kind === "mdrive" || x.kind === "power" || (x.kind === "jdrive" && homeAt !== r.at)));
  return gone.length ? `her ${gone.map((x) => HER_FAULT[x.kind]).join(" and ")} destroyed` : null;
}

/**
 * A found lost ship that is a wreck to salvage, her damage: null if she isn't one. Dead, or stripped by a pirate; or
 * crippled past moving with her crew all taken off (the user's pick 1a, 13 December 2026): abandoned, she is a
 * derelict, which "universal law in space permits" to be salvaged (CRB p156), at DM-1 for each destroyed system (at
 * most -6). `homeAt`: where the patron wants her brought, for whether a destroyed jump drive strands her.
 */
export function wreckOf(id: string, r: Rescue, homeAt: string): { dm: number; hurt: string } | null {
  if (!r.found || r.find === "bait") return null;
  if (herWreck(r)) {
    // Crewed and on her way in, she is no wreck to strip.
    if (herGone(r) || r.crewed) return null;
    // Her own damage counts: a crippled ship's destroyed drive was "intact, only cold and dark" (playtest, 18 December 2026).
    const h = damaged(`${id}|wreck`, (r.stripped ? 1 : 0) + (r.faults?.length ?? 0));
    return { dm: h.dm, hurt: h.text };
  }
  const stuck = neverMoved(r, homeAt);
  if (!stuck || r.crewed || (r.crewOff ?? 0) < r.ship.crew) return null;
  const dm = -Math.min(6, (r.faults ?? []).filter((x) => x.destroyed).length);
  return { dm, hurt: `abandoned, ${stuck} (DM${dm} on the Salvage table: a Hazard on 2D ${3 - dm} or less)` };
}

/**
 * Salvage a lost ship found a wreck (encounters.ts salvageFind; the user's picks 2a and 3a, 12 December 2026), once:
 * fuel from her tanks and cargo from her hold besides what the patron said she carried (that is taken with Take her
 * cargo, and a Hazard doesn't lose it); a 12 is a claim, paid at the starport. The caller checks we're alongside.
 */
export function salvageHer(g: GameState, id: string): { g: GameState; text: string; hours: number } | string {
  const p = patronOf(g, id), r = p?.mission.rescue, w = p && r ? wreckOf(id, r, p.at) : null;
  if (!p || !r || !w || r.salvaged) return "She has nothing left to salvage.";
  const st = kindStats(r.ship.kind), held = tonsOf(r.ship.cargo);
  // Its own dice (`|salvage`): a wreck salvaged by the old Piloting pop-up rolled on `|wreck`, and isn't marked salvaged.
  const res = salvageFind(g, { id: `${id}|salvage`, name: `${r.ship.kind} ${r.ship.name}`, dm: w.dm, hurt: w.hurt, fuel: st.fuel, hold: st.hold, value: 0 }, held);
  const hours = salvageHours({ id: `${id}|wreck`, tons: r.ship.tons });
  const g2 = withRescue(res.g, id, { salvaged: true });
  return { g: paidWhenDone(g, g2, "salvage", res.lines[0]!, { kind: "salvage", label: "Salvaging", hours, hud: true }), text: res.lines[0]!, hours };
}

/** Take her cargo off, 1D hours' work (combat/game.ts transferring): as much as the hold will carry, the patron's, not ours to sell. */
export function takeHerCargo(g: GameState, id: string): { g: GameState; text: string; hours: number } | string {
  const p = patronOf(g, id), r = p?.mission.rescue;
  if (!p || !r || !r.found || r.cargoOff || !r.ship.cargo.length) return "She has no cargo to take.";
  const { hold, took, rest } = fillHold(g, r.ship.cargo, (c, tons) => ({ kind: "goods", d66: c.d66, name: c.name, tons, paid: 0, from: r.at, bought: g.date, mission: p.id }));
  if (!took.length) return `No room in the hold for the ${possessive(r.ship.name)} cargo.`;
  // What doesn't fit stays aboard her, to take later or bring in with her (playtest, 13 December 2026: the rest was
  // lost, and the button went).
  const g2 = withRescue({ ...g, ship: { ...g.ship, hold } }, id, { ship: { ...r.ship, cargo: rest }, ...(rest.length ? {} : { cargoOff: true }) });
  const left0 = tonsOf(rest);
  const line = `Took the ${possessive(r.ship.name)} cargo aboard: ${took.join(", ")}${left0 ? `. No room for the other ${tenths(left0)} t: it stays aboard her` : ""}.`;
  const next = transferring({ ...g2, ship: { ...g2.ship, log: loggedInOrder(g2, line) } });
  return { g: next, text: line, hours: next.ship.busy!.tasks.at(-1)!.hours };
}

/** Put a prize crew of two aboard her and bring her home (as a prize is sailed: marque.ts). Returns the crew. */
export function crewHer(g: GameState, crew: readonly CrewMember[], id: string, party: readonly CrewMember[] | null): { g: GameState; crew: CrewMember[] } | string {
  const p = patronOf(g, id), r = p?.mission.rescue;
  if (!p || !r || !r.found || r.crewed || r.find === "wreck" || r.salvaged || r.stripped) return "She isn't ours to bring in.";
  const stuck = fitToMove(r, p.at);
  if (stuck) return `${stuck}.`;
  if (!party) return "Too few crew aboard to spare a prize crew of two.";
  const names = party.map((m) => m.name);
  const g2 = withRescue(g, id, { crewed: names });
  const line = `${names.join(" and ")} went aboard the ${r.ship.name} to bring her in to ${reportedAt(p.station, reportPolity(p), p.where)}. She keeps company with us.`;
  return { g: withHud({ ...g2, ship: { ...g2.ship, log: loggedInOrder(g2, line) } }, [line]), crew: crew.map((m) => (names.includes(m.name) ? { ...m, away: r.ship.name } : m)) };
}

/** Why her damage can't be repaired now (repairHer), or null. `km`: how far off she is (besideBlock). */
export function repairHerBlock(g: GameState, p: Patron, km?: number): string | null {
  const beside = p.mission.escort ? (g.ship.jump ? "Not in Jump Space" : g.ship.combat ? "Not in a fight" : carried(g) ?? (g.ship.trip ? "Not while under way" : null)) : besideBlock(g, p, km);
  return beside ?? (doing(g, "herRepair") ? "Already working on her" : null);
}

/** What of ours a fault of hers is mended as. */
export const herKind = (f: HerFault) => (f.kind === "hull" ? "hull" as const : f.kind === "sensors" ? "power" as const : f.kind);
/** The chance a try mends a fault of hers, as for our own (upkeep.ts mendChance; playtest, 16 December 2026: hers couldn't be tried without spares, and gave no odds). */
export const herChance = (g: GameState, crew: readonly CrewMember[], f: HerFault): number => mendChance(g, repairDM(g, repairerFor(crew, herKind(f)), f.kind === "hull"), f.severity);

/** The yard here mends the ship in our charge, at her owners' cost (escort.ts): all of it, in 1D days. A string: why not. */
export function yardMendsHer(g: GameState, u: Universe, id: string): GameState | string {
  const p = patronOf(g, id), e = p?.mission.escort;
  if (!p || !e?.faults?.length) return "There is nothing to mend";
  const court = courtFirst(g) ?? herAway(g);
  if (court) return court;
  if (!servicesHere(g, u, hereOf(u, g)).yard) return "Only at a shipyard, docked or landed at its starport";
  if (doing(g, "herRepair")) return "Already working on her";
  return addTask(g, { kind: "herRepair", label: `The yard mending the ${e.name}`, hours: 24 * spanD(1, dice(id, g.at, g.date, "yard").random), hud: true, herFix: { job: id },
    log: `${logDate(g)} The shipyard has put the ${e.name} right, at her owners' cost.` });
}

/** Repairing a fault of hers with our crew and spares, as our own are (CRB p159): Average (8+), 1D hours. */
export function repairHer(g: GameState, crew: readonly CrewMember[], id: string, faultId: string, attempt: number): { g: GameState; text: string } | string {
  const p = patronOf(g, id), f = p && herFaults(p.mission).find((x) => x.id === faultId);
  if (!p || !f) return "That has been mended already.";
  if (p.mission.escort?.waits) return `${herAway(g)}.`;
  if (f.destroyed) return "Destroyed: only a shipyard can replace it.";
  const kind = herKind(f);
  const rr = repairerFor(crew, kind);
  const d = dice(g.ship.crewSeed, faultId, "her repair", attempt);
  const hours = spanD(1, d.random);
  const name = rr.who?.name ?? "Nobody", hers = `the ${possessive(p.mission.escort?.name ?? p.mission.rescue?.ship.name ?? "lost ship")} ${HER_FAULT[f.kind]}`, label = `Repairing ${hers}`;
  const c = check(`${label} (${name})`, 8, repairDMs(g, rr, kind === "hull"), "Repairs");
  const span = hoursText(hours);
  if (!c.success) return { g: addTask(g, { kind: "herRepair", label, hours, hud: true, log: `${logDate(g)} ${describeCheck(c)}: ${name} spent ${span} on it and could not fix it.` }), text: `${name} is on it: ${span}.` };
  const need = mendSpares(c.effect, f.severity);
  if (need > sparesFree(g) + 1e-9) return { g: addTask(g, { kind: "herRepair", label, hours, hud: true, log: `${logDate(g)} ${describeCheck(c)}: ${name} found the trouble, but mending it needs ${need} t of spare parts and we had only ${Math.floor(sparesFree(g) * 10) / 10} t of spares to use.` }), text: `${name} is on it: ${span}.` };
  return { g: addTask(g, { kind: "herRepair", label, hours, hud: true, spares: -need, herFix: { job: id, fault: faultId },
    log: `${logDate(g)} ${describeCheck(c)}: ${name} repaired ${hers} in ${span}${need ? `, using ${need} t of spares` : ""}.` }), text: `${name} is on it: ${span}.` };
}

// ---- Fights ------------------------------------------------------------------------------

/** The mission an attack on this contact is part of (for a pardon): an attack on a mission's own target. */
export function missionOfAttack(g: GameState, contact: string | undefined): string | undefined {
  return contact ? jobOfContact(g, contact)?.id : undefined;
}

/**
 * Why we can't jump with a lost ship in our company, or null: a prize crew aboard her and her jump drive out (S1's
 * playtest: she may be crewed with it out when a base in her own system takes her in).
 */
export function lostShipHeld(g: GameState): string | null {
  const r = running(g).map((p) => p.mission.rescue).find((x) => x?.crewed?.length && (x.faults ?? []).some((f) => f.kind === "jdrive"));
  return r ? `${possessive(`The ${r.ship.name}`)} jump drive is out: she can't jump with us. Bring her in here, or repair it first (Engineering)` : null;
}

/** Every running anti-piracy mission whose area a system is in (or whose base's system it is): two may cover the same space. */
export function antiAreasOf(g: GameState, at: string): Patron[] {
  return running(g).filter((p) => p.mission.anti && (p.mission.anti.area.includes(at) || p.mission.anti.base === at));
}

/** How the ship in our charge was lost, for the log. */
const ESCORT_LOST: Record<NonNullable<Escort["lost"]>, string> = {
  destroyed: "was destroyed", taken: "was taken", left: "was left behind with them, and is lost", abandoned: "was left waiting for us, and is lost", "given up": "was given up, and goes no further with us",
  "too far": "can't jump so far as we were carried, and was left behind",
};

/** The ship in our charge is lost (escort.ts): the job has failed. */
export function escortLost(g: GameState, id: string, how: NonNullable<Escort["lost"]>): GameState {
  const p = patronOf(g, id), e = p?.mission.escort;
  if (!p || !e || p.done) return g;
  // Stuck where she lies, her people come off with us; a sound one carries on alone.
  const off = how === "given up" ? escortHeld(g, true) ? `Her crew of ${e.crew} came off with us, to be put down at the next port.` : "She goes on alone." : "";
  return jobLost(g, p, `The ${e.name} ${ESCORT_LOST[how]}: ${possessive(p.who)} job has failed. ${off}`.trim(), (x) => ({ ...x, mission: { ...x.mission, escort: { ...e, lost: how } } }));
}
/** A job failed, with what to say of it in the log and on the HUD. */
function jobLost(g: GameState, p: Patron, line: string, change?: (x: Patron) => Patron): GameState {
  const d = failJob(g, p, change);
  return withHud({ ...d.g, ship: { ...d.g.ship, log: loggedInOrder(d.g, line, ...(d.line ? [d.line] : [])) } }, [{ alert: missionLine(line) }]);
}

/** A job done on foot (ground/siteraid.ts) that can't be tried again: failed. */
export function siteFailed(g: GameState, id: string): GameState {
  const p = patronOf(g, id);
  return !p || p.done ? g : jobLost(g, p, `${possessive(p.who)} job has failed.`);
}

/** The ship in our charge after a fight she was in: lost, or with us still and what she needs mending. */
function escortFought(g: GameState, c: CombatState): GameState {
  const p = escortJob(g), e = p?.mission.escort;
  // The ship beside us may have been the Navy's (escort.ts allyAfter), ours waiting elsewhere.
  if (!p || !e || !c.ward || c.ward.ally || c.outcome === "destroyed") return g;
  const lost = lostInFight(c);
  if (lost) return escortLost(g, p.id, lost);
  const now = escortAfter(e, `${p.id}|${c.seed}`, c.ward.ship), next = withEscort(g, p.id, now);
  const held = escortHeld(next, true), hurt = now.faults?.length ? `The ${e.name} is still with us, damaged: ${andList(now.faults.map((f) => HER_FAULT[f.kind]))}.${held ? ` ${held}.` : ""}` : `The ${e.name} came through it.`;
  const said = retaken(c) ? `With none of them left to sail her off, the boarders aboard the ${e.name} gave her up. ${hurt}` : hurt;
  return withHud({ ...next, ship: { ...next.ship, log: loggedInOrder(next, said) } }, [held ? { alert: said } : said]);
}

/**
 * The job a fight's ship belongs to: the contact she was on the sensors, or a hunted ship that came for us herself, by
 * her name (playtest, 17 December 2026: the pirate we were after, met again by chance and destroyed, went uncounted).
 */
function jobOfFight(g: GameState, c: CombatState): Patron | undefined {
  if (c.contact) return jobOfContact(g, c.contact);
  const names = new Set(theirShips(c).map((x) => x.ship.name));
  return running(g).find((p) => { const t = p.mission.target; return !!t && stillAbout(p.mission) && names.has(t.name); });
}

/** Whether it was her target a fight was with, not a job's other ship. */
const foughtTarget = (job: Patron, c: CombatState): boolean => !c.contact || c.contact === missionShipId(job.id, "target");

/** The first anti-piracy job over this system still wanting captives, and how many more it wants; undefined if none does. */
export function captivesWanted(g: GameState): { job: Patron; n: number } | undefined {
  return antiAreasOf(g, g.at).map((job) => ({ job, n: job.mission.anti!.captives - captivesOf(g, job.id) })).find((x) => x.n > 0);
}

/** So many pirates in our hands handed over for the bounty on each. */
export function handedOver(g: GameState, n: number, seed: string): { g: GameState; bounty: number } {
  const bounty = n > 0 ? n * pirateBounty(seed) : 0;
  return { g: bounty ? { ...g, ship: { ...g.ship, credits: g.ship.credits + bounty, books: booked(g.ship, "bounties", bounty) } } : g, bounty };
}
/** Of `n` pirates in our hands, as many as a job here still wants and we have room for, taken aboard as captives. `seed`: their fight's, for whether one talks. */
export function takeCaptives(g0: GameState, crew: readonly CrewMember[], n: number, seed: number): { g: GameState; taken: number; lines: string[] } {
  const want = captivesWanted(g0);
  if (!want || n <= 0) return { g: g0, taken: 0, lines: [] };
  const g = captivesAboard(g0, crew, want.job, Math.min(want.n, n), false, "captive", () => g0, "the pirate crew as captives");
  const taken = captivesOf(g, want.job.id) - captivesOf(g0, want.job.id), a = want.job.mission.anti!;
  if (!taken) return { g, taken, lines: [] };
  return { taken, ...captiveTalks(g, seed, a.base, a.baseName) };
}

/** A captured pirate may talk, on 4+: the system their base is in (a small extra, the user's). Once from a fight's, and not twice in a day. */
export function captiveTalks(g: GameState, seed: number, at: string, name: string): { g: GameState; lines: string[] } {
  const today = logDate(g), id = `${at}|${today}|captive`;
  if (dice(seed, "talk").d6() < 4 || (g.ship.rumours ?? []).some((x) => x.id === id)) return { g, lines: [] };
  const rumour = { id, heard: today, where: "a captive", kind: "base" as const, about: at, text: `A captive pirate talked: their base is in the ${name} system.` };
  return { g: { ...g, ship: { ...g.ship, rumours: rumoursKept([rumour, ...(g.ship.rumours ?? [])]) } }, lines: [rumour.text] };
}

/** How many of a beaten pirate's crew a job here would have as captives, taken or looted. */
export const captivesIn = (g: GameState, o: PrizeOffer): number => Math.max(0, Math.min(captivesWanted(g)?.n ?? 0, (o.pirates ?? 0) - (o.held ?? 0)));

/** The beaten pirate on offer: the captives a job here still wants taken off her before she is taken or looted (the user's, 17 December 2026: a crew that struck to us couldn't be). */
function captivesOff(g: GameState, crew: readonly CrewMember[]): GameState {
  const ev = g.ship.event, o = ev?.prizeOffer;
  if (!ev || !o?.pirates) return g;
  const r = takeCaptives(g, crew, o.pirates - (o.held ?? 0), o.raid ?? 0);
  if (!r.taken) return r.g;
  return { ...r.g, ship: { ...r.g.ship, event: { ...ev, prizeOffer: { ...o, held: (o.held ?? 0) + r.taken } }, ...(r.lines.length ? { log: loggedInOrder(r.g, ...r.lines) } : {}) } };
}

/** Loot the beaten ship on offer (combat/game.ts lootPrize), any captives a job wants taken off her first. */
export const lootBeaten = (g: GameState, crew: readonly CrewMember[]): GameState => lootPrize(captivesOff(g, crew));

/**
 * A fight over (fights.ts standDown, after closeCombat): its mission goals ticked off. A target destroyed, or yielded
 * and boarded (her cargo, data packet or passenger taken; a hijack offered as a prize); pirates beaten in an
 * anti-piracy area counted, captives taken from one crippled; a rival searcher beaten. Lines for the log.
 */
export function missionAfterFight(g: GameState, c: CombatState, crew: readonly CrewMember[]): GameState {
  const o = asDisabled(c.outcome);
  if (!o || c.training) return g;
  g = escortFought(g, c);
  // Lost to the rest of them (an escort), we take nothing off her, though she had struck (playtest, 16 December 2026).
  // Nor off a ship we jumped or ran away from.
  const lost = o === "destroyed" || o === "jumped" || o === "escaped" || (weGaveIn(c.outcome) && o !== "complied");
  // The day of the fight, not the day a trip under way began (shiplog.ts logDate).
  const today = logDate(g);
  const beaten = sheIsBeaten(c.outcome);
  const lines: string[] = [];
  const job = jobOfFight(g, c);
  // A target ship: by what became of her, not of the last ship in the fight. With an escort she may have struck while
  // her escort fought on and was destroyed (playtest, 14 December 2026: the escort's end marked the hijack's target
  // destroyed, and she was lost).
  const t0 = job?.mission.target;
  const hers = !t0 ? null : c.ships.pirate.name === t0.name ? c.outcome : (c.fallen ?? []).find((f) => f.ship.name === t0.name)?.outcome ?? null;
  const ho = asDisabled(hers);
  if (job?.mission.target && foughtTarget(job, c) && (ho === "pirates destroyed" || (!lost && (ho === "pirates disabled" || ho === "yielded")))) {
    // What her loss leaves of the job, once she's marked sunk (N1's playtest: "has that much done" with nothing done).
    const t = job.mission.target, destroyed = (g1: GameState) => `The ${t.name} is destroyed. ${loss(g1, job)}`;
    if (ho === "pirates destroyed") {
      g = targetSunk(g, job.id, today);
      lines.push(destroyed(g));
    } else {
      // What we came for is taken once: she may strike again (still wanted destroyed).
      const again = !!t.taken;
      let came = !t.cargo && !t.person;
      g = withTarget(g, job.id, { taken: t.taken ?? today });
      // A pirate counts once our prize crew are aboard her (takeBeaten), or she is destroyed (the user's, 17 December 2026: disabled was enough).
      if (t.goal === "pirate" && !c.scuttled) lines.push(`The pirate ${t.name} is beaten: for ${possessive(job.who)} job, put a prize crew aboard her at Sensors, or destroy her.`);
      if (t.cargo && !again) {
        // The cargo wanted goes aboard first: what our boarders took besides makes way for it.
        let hold = [...g.ship.hold];
        const room = () => SHIP.cargoCapacity - tonsOf(hold);
        for (let i = hold.length - 1; i >= 0 && room() < t.cargo.tons; i--) { const l = hold[i]!; if (l.kind === "goods" && (l.stolen || l.marque) && !l.mission && l.bought === today) { hold.splice(i, 1); lines.push(`${l.tons} t of ${l.name} put back aboard her, to make room for the cargo we came for.`); } }
        const tons = Math.max(0, Math.min(t.cargo.tons, Math.floor(room())));
        if (tons) came = true;
        if (tons) hold = [...hold, { kind: "goods", d66: t.cargo.d66, name: t.cargo.name, tons, paid: 0, from: g.at, bought: today, stolen: true, raid: c.seed, mission: job.id }];
        g = { ...g, ship: { ...g.ship, hold } };
        lines.push(tons ? `${tons} t of ${t.cargo.name} taken off the ${t.name} for ${job.who}${tons < t.cargo.tons ? ` (no room for the rest)` : ""}.` : `No room in the hold for the ${t.cargo.name}: make some, and stop her again.`);
      }
      if (t.packet && !again) { g = withTarget(g, job.id, { packetAboard: true }); lines.push(`The data packet is ours: take it to ${t.deliver?.name ?? job.where}.`); }
      if (t.person && !again) { const before = g; g = captivesAboard(g, crew, job, 1, false, "captive", (_n) => { came = true; return before; }, t.person); }
      // Nothing came aboard for want of room: she isn't done with, and can be stopped again.
      if (!again && !came) g = atLarge(g, job.id);
      if (c.scuttled) {
        g = targetSunk(g, job.id, today);
        lines.push(destroyed(g));
      }
      // Boarded: her safe, and what our hold will carry; the rest stays aboard her and goes with her, and the patron pays
      // a share of it when she's handed in (the user's pick 6d, 14 December 2026: it was lost). A fight started before
      // this was kept (no c.hijack) was boarded by combat/game.ts closeCombat already.
      let left: { d66: number; name: string; tons: number }[] = [];
      const her = c.ships.pirate.name === t.name ? c.ships.pirate : (c.fallen ?? []).find((f) => f.ship.name === t.name)?.ship;
      if (t.goal === "ship" && c.hijack && her?.cargo && c.spare) {
        left = cargoLeft(her);
        lines.push(`We left the ${t.name}'s cargo and safe aboard her.${left.length ? ` ${job.who} pays ${HIJACK_CARGO_PAID} of her cargo's worth when she's handed in.` : ""}`);
      } else if (t.goal === "ship" && c.hijack && her?.cargo) {
        const b = boardAndLoot(g, { name: t.name, cargo: cargoLeft(her), purse: her.purse ?? 0, raid: c.seed, ...lostOf(her) });
        g = { ...g, ship: b.ship }; left = b.rest; lines.push(b.line);
      }
      // Not if the fight left her on the sensors as a prize already (combat/game.ts, under a letter of marque).
      // Her own prize, by name: her escort's wreck is from the same fight.
      if (t.goal === "ship" && !(g.ship.derelicts ?? []).some((d) => d.beaten?.prizeOffer?.name === t.name && d.id.startsWith(`${g.at}|${c.seed}|`))) {
        g = withFind(g, beatenFind(g, { id: `${job.id}|hijack`, kind: "salvage", title: `Prize: the ${t.kind} ${t.name}`,
          text: `The ${t.name} is ours. Put a prize crew of two aboard to sail her to ${t.deliver?.name ?? job.where}, where ${possessive(job.who)} people will take her over.`,
          prizeOffer: { name: t.name, type: t.kind, tons: t.tons, value: t.value, condition: 1, cargo: left, purse: 0, raid: c.seed, issuer: job.mission.official ?? "", enemy: "", mission: job.id } },
          { name: t.name, type: t.kind, tons: t.tons }, BAND_KM[c.range]));
        lines.push(`The ${t.name} is ours to take: at Sensors, alongside her.`);
      }
      // Done with her, and nothing more to take: she goes on her way, and the log says so (the pirate run, 18 December
      // 2026: she left the list without a word). One left on the sensors goes as any ship that struck does (pursuit.ts struckGo).
      const after = patronOf(g, job.id);
      if (after && ho === "yielded" && !stillAbout(after.mission) && t.goal !== "ship" && t.goal !== "pirate" && !c.scuttled && !(g.ship.derelicts ?? []).some((d) => d.beaten?.prizeOffer?.name === t.name))
        lines.push(`Done with the ${t.name}, we let her go on her way.`);
    }
  }
  // A rival searcher beaten: she is gone, and so is her threat.
  // Met as herself, or come for us over the find (springRival), when she is known by her name.
  const overFind = !c.contact ? running(g).find((p) => { const rv = p.mission.rescue?.rival; return !!rv?.sprung && !rv.gone && theirShips(c).some((x) => x.ship.name === rv.name && sheIsBeaten(x.outcome ?? null)); })
    : job?.mission.rescue?.rival && c.contact === missionShipId(job.id, "rival") && beaten ? job : undefined;
  if (overFind) {
    const r = overFind.mission.rescue!;
    g = withRescue(g, overFind.id, { rival: { ...r.rival!, gone: true } });
    lines.push(`The ${r.rival!.name} won't trouble the search again.`);
  }
  // Pirates beaten in an anti-piracy area (the lead and any of her group): counted; captives from a crippled one.
  // Two missions over the same space (the user's, 15 December 2026): each ship counts once, to the first still wanting
  // ships, and the captives go to the first still wanting captives. All went to the first, its goal long met.
  const antis = antiAreasOf(g, g.at), downed = [...(c.fallen ?? []).map((f) => f.outcome), c.outcome].filter(sheIsDown).length;
  // The base's own ships, come out for us and beaten: there are that many fewer to hold it (ground/raid.ts prospect).
  if (downed && c.foe === "pirates" && g.ship.baseRoused?.met) g = { ...g, ship: { ...g.ship, baseRoused: { ...g.ship.baseRoused, beaten: (g.ship.baseRoused.beaten ?? 0) + downed } } };
  if (antis.length && (c.foe === "pirates" || (beaten && antis.some((a) => a === job)))) {
    let down = downed;
    for (const a of antis) {
      const goal = (a.mission.goals ?? []).find((x) => x.id === "ships");
      const n = Math.min(down, goal ? Math.max(0, (goal.need ?? 0) - (goal.have ?? 0)) : 0);
      if (!n) continue;
      g = withPatron(g, a.id, (p) => count(p, "ships", n, today));
      lines.push(`${plural(n, "pirate ship")} dealt with for ${a.who}.`);
      down -= n;
    }
    // The flagship beaten (missions.ts AntiPiracy): the base has no other like her.
    const crippled = [...(c.fallen ?? []), { ship: c.ships.pirate, outcome: c.outcome }].some((f) => isHeavyPirate(f.ship.type) && sheIsDown(f.outcome));
    for (const a of antis) if (crippled && a.mission.anti!.flagship && a.mission.anti!.base === g.at) {
      g = withPatron(g, a.id, (p) => ({ ...p, mission: { ...p.mission, anti: { ...p.mission.anti!, flagship: false } } }));
      lines.push("The pirates' flagship is beaten.");
    }
    // Crippled or stormed, some are taken at once; the rest, and a crew that struck to us, when she is taken or looted (captivesOff).
    if (o === "pirates disabled") {
      const r = takeCaptives(g, crew, 2 + Math.floor(dice(c.seed, "captives").d6() / 2), c.seed), her = c.ships.pirate.name;
      g = { ...r.g, ship: { ...r.g.ship, ...(r.g.ship.derelicts ? { derelicts: r.g.ship.derelicts.map((d) => (r.taken && d.fight === c.seed && d.beaten?.prizeOffer?.pirates && d.beaten.prizeOffer.name === her
        ? { ...d, beaten: { ...d.beaten, prizeOffer: { ...d.beaten.prizeOffer, held: r.taken } } } : d)) } : {}) } };
      lines.push(...r.lines);
    }
  }
  // Their boarders aboard us who gave up as their ship went out of the fight (combat/engine.ts), or were taken on foot:
  // our prisoners, captives for a job first (the naval run, 18 December 2026: they vanished), and the rest handed over
  // for the bounty, as those of a corsair base are (the user's, 27 December 2026).
  if (o !== "destroyed" && !weGaveIn(c.outcome)) {
    const gaveUp = [...new Set([...(c.fallen ?? []).map((f) => f.boardFight), c.boardFight])].reduce((t, f) => t + prisonersOf(f), 0);
    if (gaveUp) {
      const r = takeCaptives(g, crew, gaveUp, c.seed), rest = theirShips(c).some((x) => x.kind.foe === "pirates" || x.kind.foe === "vargr") ? gaveUp - r.taken : 0, paid = handedOver(r.g, rest, `${c.seed}|boarders`); g = paid.g; lines.push(...r.lines);
      if (rest) lines.push(`${r.taken ? `The other ${rest === 1 ? "one" : rest}` : rest === 1 ? "The one" : `The ${rest}`} of their boarders in our hands handed over for the bounty, ${cr(paid.bounty)}.`);
      // Paid for already, so not in the bounty on their ship's crew as well.
      const at = (g.ship.derelicts ?? []).findIndex((d) => d.fight === c.seed && d.beaten?.prizeOffer?.pirates);
      if (at >= 0) g = { ...g, ship: { ...g.ship, derelicts: g.ship.derelicts!.map((d, i) => (i === at ? { ...d, beaten: { ...d.beaten!, prizeOffer: { ...d.beaten!.prizeOffer!, held: (d.beaten!.prizeOffer!.held ?? 0) + r.taken + rest } } } : d)) } };
    }
  }
  if (!lines.length) return g;
  return withHud({ ...g, ship: { ...g.ship, log: loggedInOrder(g, ...lines) } }, lines.map(missionLine));
}

/**
 * A mission's target that has struck to us or lies crippled, wanted destroyed (a "destroy" goal not yet met: destroy a ship, an
 * assassination, a cargo stolen and the ship destroyed, a renowned pirate, who may have no jump drive to be taken as a
 * prize): the job, or undefined. She can be destroyed where she lies, on the fight-over screen (the user's, 8 December
 * 2026); no other ship that strikes can.
 */
export function scuttleWanted(g: GameState): Patron | undefined {
  const c = g.ship.combat;
  const o = asDisabled(c?.outcome ?? null);
  if (!c || c.training || (o !== "yielded" && o !== "pirates disabled") || c.scuttled) return undefined;
  const job = jobOfFight(g, c);
  // She's the one last fought, not an escort who fought on after her.
  if (!job?.mission.target || !foughtTarget(job, c) || c.ships.pirate.name !== job.mission.target.name) return undefined;
  return (job.mission.goals ?? []).some((x) => x.id === "destroy" && !x.done) ? job : undefined;
}

/** The job that wants a beaten ship on offer destroyed, neither done by a prize crew nor destroyed yet: not only a renowned pirate (the play-tests, 28 December 2026: a target that struck before her escort was beaten could never be destroyed). */
export const huntedFor = (g: GameState, o: PrizeOffer): Patron | undefined =>
  running(g).find((p) => { const t = p.mission.target; return !!t && t.name === o.name && t.taken && !t.destroyed && (p.mission.goals ?? []).some((x) => x.id === "destroy" && !x.done); });

/** Who leaves a ship to be destroyed when her crew are let off first: all but whoever the job is to kill. */
const letOff = (job: Patron): string => (job.mission.target!.murder ? "all but the one we came for" : "her crew");
/** Destroy her instead, from Sensors (encounters.ts asEvent): for the law, the same as destroying her in the fight (law.ts worsened), or as taking her if her crew are let off (`off`) in her boats first. Her wreck is left. */
export function sinkBeaten(g: GameState, off = false): GameState | string {
  const ev = g.ship.event, o = ev?.prizeOffer, job = o && huntedFor(g, o);
  if (!ev || !o || !job) return "No mission of ours wants her destroyed.";
  const today = logDate(g), line = `${off ? `We let ${letOff(job)} off in her boats, then` : "We"} opened fire on the ${o.name} where she lay: she is destroyed, as ${job.who} wanted. ${loss(targetSunk(g, job.id, today), job)}`;
  const law = worsened({ ...g, ship: { ...g.ship, event: undefined } }, o.raid, off ? "emptied" : "destroyed");
  const next = targetSunk(withFind(law.g, { ...wreckFind(g, `${ev.id}|w`, { ...o, ...aboutAboard(o.tons) }, { stolen: true, raid: o.raid }, BAND_KM.adjacent), aim: true }), job.id, today);
  // Half the bounty on a pirate's crew, as for one destroyed in the fight; not on any held aboard us for a job.
  const sunk = off ? null : paidForSunk(next.ship, o.name, (o.pirates ?? 0) - (o.held ?? 0), ev.id);
  return withHud({ ...next, ship: { ...(sunk?.ship ?? next.ship), log: loggedInOrder(next, line, ...(sunk ? [sunk.line] : []), ...law.lines) } }, [missionLine(line)]);
}

/** Take the beaten ship on offer as a prize (marque.ts takePrize), any captives a job wants taken off her first. A renowned pirate we were sent after is dealt with once our prize crew are aboard her. One stolen, the law hears of (law.ts worsened). */
export function takeBeaten(g: GameState, crew: readonly CrewMember[]): ReturnType<typeof takePrize> {
  const o = g.ship.event?.prizeOffer, taken = takePrize(captivesOff(g, crew), crew);
  if (typeof taken === "string") return taken;
  const law = worsened(taken.g, o?.raid, "stolen"), r = law.lines.length ? { ...taken, g: withHud({ ...law.g, ship: { ...law.g.ship, log: loggedInOrder(law.g, ...law.lines) } }, law.lines) } : taken;
  const job = o && huntedFor(g, o);
  if (job?.mission.target!.goal !== "pirate") return r;
  const line = `The pirate ${o!.name} is taken: report it to ${job.who}.`, next = withPatron(r.g, job.id, (p) => tick(p, "destroy", logDate(g)));
  return { ...r, g: withHud({ ...next, ship: { ...next.ship, log: loggedInOrder(next, line) } }, [missionLine(line)]) };
}

/** Destroy a target that struck to us, as her mission wants: our guns finish her where she lies, her crew let off in her boats first if we will (`off`). */
export function scuttleHer(g: GameState, off = false): GameState | string {
  const job = scuttleWanted(g), c = g.ship.combat;
  if (!job || !c) return "No mission of ours wants her destroyed.";
  const her = c.ships.pirate, text = `${off ? `We let ${letOff(job)} off in her boats, then` : "We"} open fire on the ${her.name} where she lies, helpless: she is destroyed, as ${job.who} wanted.`;
  return { ...g, ship: { ...g.ship, combat: { ...c, scuttled: true, ...(off ? { crewOff: true as const } : {}), ships: { ...c.ships, pirate: { ...her, hull: 0, ...(off ? { crew: { ...her.crew, aboard: 0 } } : {}) } }, log: [...c.log, { round: c.round, step: c.step, side: "player", text, fx: "end" }] } } };
}

/** Captives aboard for a mission. */
export const captivesOf = (g: GameState, id: string) => (g.ship.passengers ?? []).filter((x) => x.mission === id && x.captive).reduce((t, x) => t + x.count, 0);
/** Her crew aboard for a mission. */
export const rescuedOf = (g: GameState, id: string) => (g.ship.passengers ?? []).filter((x) => x.mission === id && x.rescued).reduce((t, x) => t + x.count, 0);

// ---- Reporting ---------------------------------------------------------------------------

/**
 * Where a mission is reported: where the patron was met (their base, or the starport), or a naval or scout base's at any
 * base of its kind and power (patrons.ts reportsAt; `worldOf` to know the world here).
 */
export function reportHere(g: GameState, p: Patron, worldOf?: (at: string) => World | undefined): boolean {
  const place = stationHere(g) ?? (g.ship.loc.mode === "docked" || (g.ship.loc.mode === "landed" && !g.ship.loc.site) ? "port" : null);
  if (g.ship.trip || g.ship.jump || g.ship.raid || !place || inspectionBlock(g)) return false;
  if (g.at === p.at) return place === (p.station ?? "port");
  const here = worldOf?.(g.at);
  return !!here && reportsAt(p, here, place, worldOf);
}

/** A lost ship found past saving: her logs and position pay this share of the award for bringing her in. */
const PAST_SAVING_SHARE = 0.1;

/** What would be delivered on reporting now: goals met by what is aboard. */
function deliveredNow(g: GameState, p: Patron, here: boolean): Patron {
  const m = p.mission;
  let q = p;
  const held = jobTons(g, p.id);
  if (m.rescue) {
    const r = m.rescue;
    if (r.found && r.find !== "bait") q = tick(q, "found", r.found.date);
    // Her crew come home in our ship, or in her own (a prize crew sails her in, and those still aboard her come too).
    // Paid by the head (the user's, 18 December 2026: 3 of 5 brought back had paid in full).
    const inHer = r.crewed && r.found && !r.found.dead && !r.stripped ? Math.max(0, r.ship.crew - (r.crewOff ?? 0)) : 0, heads = rescuedOf(g, p.id) + inHer;
    if (here && heads > 0) q = tickPart(q, "crew", heads, g.date, r.ship.crew);
    const tons = held + (r.crewed && cargoInHer(r) ? tonsOf(r.ship.cargo) : 0);
    if (here && tons) q = tickCargo(q, tons, g.date);
    if (here && r.crewed) q = tick(q, "vessel", g.date);
    // Past saving, on a job for the ship herself (a wreck can't be crewed): her logs and position are worth a tenth of
    // the award, paid as her finding is (the user's pick 20.2c, 15 December 2026: the award could never be earned).
    // Only once she can't be brought in: a wreck, stripped, salvaged, or never to move (a crippled ship whose crew died
    // can still be crewed home). Nobody left aboard her: dead, or taken off (playtest, 16 December 2026: saving four
    // people paid a seventeenth of what leaving them to die did).
    if (!r.crewed && r.want === "vessel" && r.found && (r.found.dead || (r.crewOff ?? 0) >= r.ship.crew) && r.find !== "bait" && (r.find === "wreck" || r.stripped || r.salvaged || !!neverMoved(r, p.at))) q = { ...q, mission: { ...q.mission, goals: (q.mission.goals ?? []).map((x) =>
      x.id === "vessel" && !x.done ? { ...x, pay: Math.round(x.pay * PAST_SAVING_SHARE / 100) * 100, text: `her logs and position: the ${r.ship.name} was past saving`, done: r.found!.date } : x) } };
  }
  if (m.target) {
    const t = m.target;
    if (here && !t.deliver && t.cargo && held) q = tickCargo(q, held, g.date);
    if (here && !t.deliver && t.packetAboard) q = tick(q, "data", g.date);
    if (here && !t.deliver && t.person && captivesOf(g, p.id) > 0) q = tick(q, "person", g.date);
  }
  // Brought away from a place gone to on foot (sitejobs.ts): what we came for, or somebody freed; or whoever led them.
  if (m.site && here) {
    if (m.site.does === "rescue" ? rescuedOf(g, p.id) > 0 : !!m.site.got && m.site.does !== "take") q = tick(q, "site", g.date);
    if (captivesOf(g, p.id) > 0) q = tick(q, "leader", g.date);
  }
  if (m.anti) {
    // Done the day the base was found, not today (playtest: the date moved on to each day we looked). Not one another
    // job has paid for already (missions.ts baseSold).
    const found = (g.ship.corsairs ?? []).find((c) => c.at === m.anti!.base);
    if (found && !baseSold(g, found.at, p.id)) q = tick(q, "base", found.date);
    const captives = here ? captivesOf(g, p.id) : 0;
    if (captives) q = count(q, "captives", captives, g.date);
  }
  return q;
}

/** The goals as they stand now (anything aboard counted as if handed over), for the screens. */
export function goalsNow(g: GameState, p: Patron): Goal[] {
  const was = deliveredNow(g, p, false).mission.goals ?? [];
  let q = deliveredNow(g, p, true);
  // What's aboard for a delivery away from the patron (deliveriesHere), and a prize under our prize crew.
  const t = p.mission.target;
  if (t?.deliver) {
    if (t.cargo && jobTons(g, p.id)) q = tickCargo(q, jobTons(g, p.id), g.date);
    if (t.packetAboard) q = tick(q, "data", g.date);
    if (t.person && captivesOf(g, p.id)) q = tick(q, "person", g.date);
  }
  if ((g.ship.prizes ?? []).some((x) => x.mission === p.id)) q = tick(q, "ship", g.date);
  // Met only by what's aboard: shown as aboard, not done.
  return (q.mission.goals ?? []).map((x) => {
    // Her position, found but not yet reported: the goal says "found and reported", so it isn't ticked until it is
    // (playtest: "✓ her position found and reported at ..." with the day she was found, before any report).
    if (x.id === "found" && goalMet(x) && !p.done) { const { done: _d, ...rest } = x; return { ...rest, aboard: true }; }
    const before = was.find((y) => y.id === x.id);
    if (goalMet(before) || (!goalMet(x) && (x.have ?? 0) === (before?.have ?? 0))) return before ?? x;
    const { done: _, ...rest } = x;
    return { ...rest, ...(before?.done ? { done: before.done } : {}), aboard: true };
  });
}

/**
 * Every mission's goals as the screens show them (missionview.ts). The older jobs (patrons.ts) have one each, in the
 * same shape: a survey's scan, a base hunt's base found, a delivery's cargo, passenger, data or pouch (aboard from
 * the day it's taken until it's delivered).
 */
export function goalsOf(g: GameState, p: Patron): Goal[] {
  const m = p.mission;
  if (m.goals) return p.taken ? goalsNow(g, p) : m.goals;
  const live = !!p.taken && !p.done, since = p.taken ?? g.date;
  const scannedOn = (seed: string) => (live ? (g.ship.scans ?? []).find((x) => x.seed === seed && x.ok && dayOf(x.date) >= dayOf(since)) : undefined);
  // A system survey: every world and moon there, counted off as each is scanned.
  if (m.seeds) {
    const have = m.seeds.filter((s) => scannedOn(s)).length;
    return [{ id: "scan", text: `a Detailed Scan of every world and moon in the ${m.toName} system (Sensors)`, pay: m.pay, need: m.seeds.length, have, all: true }];
  }
  // A Scout job's work there (scoutjobs.ts), done at Piloting.
  if (m.kind === "beacon" || m.kind === "monitor") {
    const text = m.kind === "beacon" ? `the hazard beacon at the ${m.toName} system's jump limit serviced (Piloting)` : `${m.watch} days' watch on ${m.toName} from orbit (Piloting)`;
    return [{ id: m.kind, text, pay: m.pay, ...(live && p.worked ? { done: p.worked } : {}) }];
  }
  if (m.kind === "survey") {
    const s = scannedOn(m.seed ?? "");
    return [{ id: "scan", text: `a Detailed Scan of ${surveyName(m)} (Sensors)`, pay: m.pay, ...(s ? { done: s.date } : {}) }];
  }
  if (m.kind === "hunt") {
    // Found before the job was taken counts, done as it was taken (no scan again: the user's, 6 December 2026).
    const c = live ? (g.ship.corsairs ?? []).find((x) => x.at === m.to) : undefined;
    const done = c ? (dayOf(c.date) >= dayOf(since) ? c.date : since) : undefined;
    return [{ id: "base", text: `the suspected base in the ${m.toName} system found (a Detailed Scan finds it)`, pay: m.pay, ...(done ? { done } : {}) }];
  }
  const what = m.escort ? `the ${m.escort.name} brought safely` : m.kind === "person" ? "the passenger" : m.kind === "data" ? "the data package" : m.kind === "courier" ? "the pouch, unopened," : `the ${m.tons} t${m.danger ? ` of ${m.danger.name}` : ""}`;
  const aboard = live && !m.escort && (NOTHING_ABOARD.has(m.kind) || g.ship.hold.some((l) => lotMission(l) === p.id) || (g.ship.passengers ?? []).some((x) => x.mission === p.id));
  return [{ id: "deliver", text: m.escort ? `${what} to ${m.toName}` : `${what} delivered to ${m.kind === "courier" ? `the ${p.station ?? "naval"} base at ` : ""}${m.toName}`, pay: m.pay, ...(aboard ? { aboard: true } : {}) }];
}

/** Every goal met (a lesser one aside, and nothing only aboard): all that's left is to hand it in. */
export function missionComplete(g: GameState, p: Patron): boolean {
  const gs = goalsOf(g, p).filter((x) => !x.part);
  return gs.length > 0 && gs.every((x) => (!!x.done || (!!x.need && (x.have ?? 0) >= x.need)) && !x.aboard);
}

/** The jobs reported back to the patron, not delivered: a survey, a base hunt, the Scouts' beacon and watch. */
const REPORTED_BACK: ReadonlySet<MissionKind> = new Set<MissionKind>(["survey", "hunt", "beacon", "monitor"]);

/**
 * Where a mission is handed in: to the patron where they were met (the fuller missions by a Report button there,
 * a survey or base hunt on arrival), or a delivery at its destination on arrival.
 */
export function handInOf(p: Patron, worldOf?: (at: string) => World | undefined): { at: string; name: string; station?: Station; who?: string; onArrival: boolean; polity?: string } {
  const m = p.mission;
  if (m.goals || REPORTED_BACK.has(m.kind)) {
    const polity = reportPolity(p, worldOf);
    return { at: p.at, name: p.where, ...(p.station ? { station: p.station } : {}), who: p.who, onArrival: !m.goals, ...(polity ? { polity } : {}) };
  }
  return { at: m.to, name: m.toName, ...(m.kind === "courier" ? { station: p.station ?? "naval" as BaseKind } : {}), onArrival: true };
}

/**
 * Deliveries away from the patron (house rule, the user's): a target's cargo, data or person to the world named, a
 * hijacked ship handed in at its starport under her prize crew. At that world's starport. Null if none.
 */
export function deliveriesHere(g: GameState, here: World): { g: GameState; lines: string[]; back: string[] } | null {
  if (g.ship.trip || g.ship.jump || !atStarport(g.ship.loc) || stationHere(g)) return null;
  // Nothing comes off her while customs are aboard.
  if (inspectionBlock(g)) return null;
  // Under arrest, nothing changes hands before the court has sat: it takes a hijacked ship back (contraband.ts reclaim).
  if (g.ship.court) return null;
  const lines: string[] = [], back: string[] = [];
  // Those aboard for a job now over (fallen due, or given up): ashore here, captives to the port's police.
  // Not running(): that is only the jobs with goals, and a person taken to where they want to go has none.
  const over = (id: string) => { const p = patronOf(g, id); return !p?.taken || !!p.done; }, left = (g.ship.passengers ?? []).filter((x) => x.mission && over(x.mission));
  if (left.length) {
    const n = (what: "rescued" | "captive") => left.filter((x) => x[what]).reduce((t, x) => t + x.count, 0), saved = n("rescued"), held = n("captive");
    const others = left.filter((x) => !x.rescued && !x.captive).reduce((t, x) => t + x.count, 0);
    if (others) lines.push(`${others === 1 ? "The passenger aboard for a job now over goes" : `The ${others} passengers aboard for a job now over go`} ashore at ${here.name}.`);
    if (saved) lines.push(`${saved === 1 ? "The survivor aboard goes" : `The ${saved} survivors aboard go`} ashore at ${here.name}: the job they were aboard for is over.`);
    if (held) lines.push(`${held === 1 ? "The captive aboard is" : `The ${held} captives aboard are`} handed to ${possessive(here.name)} port police: the job they were aboard for is over.`);
    g = { ...g, ship: { ...g.ship, passengers: (g.ship.passengers ?? []).filter((x) => !left.includes(x)) } };
  }
  // A hijacked ship whose job is over, brought to where she was wanted: they take her, and pay nothing.
  for (const z of (g.ship.prizes ?? []).filter((x) => x.mission && over(x.mission))) {
    const job = patronOf(g, z.mission!);
    if (job?.mission.target?.deliver?.at !== here.at) continue;
    back.push(...z.crew);
    lines.push(`The ${z.name} handed in at ${here.name}, ${job.done === "late" ? "too late to be paid for" : "after the job was closed"}: ${possessive(job.who)} people take her over, and her prize crew come back aboard.`);
    g = { ...g, ship: { ...g.ship, prizes: (g.ship.prizes ?? []).filter((x) => x !== z) } };
  }
  for (const p of running(g)) {
    const t = p.mission.target;
    if (!t?.deliver || t.deliver.at !== here.at) continue;
    let q = p;
    const tons = jobTons(g, p.id);
    if (t.cargo && tons) { q = tickCargo(q, tons, g.date); lines.push(`${tons < t.cargo.tons ? `${tons} of the ${t.cargo.tons} t of` : "The"} ${t.cargo.name} handed over at ${here.name} for ${p.who}.`); }
    if (t.packetAboard) { q = tick(q, "data", g.date); lines.push(`The data packet handed over at ${here.name} for ${p.who}.`); }
    if (t.person && captivesOf(g, p.id)) { q = tick(q, "person", g.date); lines.push(`${t.person} handed over at ${here.name} for ${p.who}.`); }
    const prize = (g.ship.prizes ?? []).find((x) => x.mission === p.id);
    // Her cargo goes with her: the patron pays a share of it, as for a cargo retrieved (the user's pick 6d, 14 December 2026).
    const share = prize ? Math.round(cargoWorth(prize.cargo) * HIJACK_CARGO_SHARE / 100) * 100 : 0;
    if (share) g = { ...g, ship: { ...g.ship, credits: g.ship.credits + share, books: booked(g.ship, "missions", share) } };
    if (prize) { q = tick(q, "ship", g.date); back.push(...prize.crew); lines.push(`The ${prize.name} handed in at ${here.name}: ${possessive(p.who)} people take her over, and her prize crew come back aboard.${share ? ` They pay ${cr(share)} for the ${tenths(prize.cargo.reduce((s, x) => s + x.tons, 0))} t of cargo still aboard her.` : ""}`); }
    if (q === p) continue;
    const done = { ...q, mission: { ...q.mission, target: { ...t, packetAboard: false } } };
    g = withPatron(g, p.id, () => done);
    g = { ...g, ship: { ...g.ship,
      hold: g.ship.hold.filter((l) => !(l.kind === "goods" && l.mission === p.id)), passengers: (g.ship.passengers ?? []).filter((x) => x.mission !== p.id),
      prizes: (g.ship.prizes ?? []).filter((x) => x.mission !== p.id) } };
  }
  return lines.length ? { g: { ...g, ship: { ...g.ship, log: loggedInOrder(g, ...lines) } }, lines, back } : null;
}

/** The share of a hijacked ship's cargo the patron pays when she's handed in (the user's pick 6d): a cargo retrieved's quarter. */
export const HIJACK_CARGO_SHARE = 0.25;
/** The same, in words. */
export const HIJACK_CARGO_PAID = `${HIJACK_CARGO_SHARE * 100}%`;

/** The goods in our hold for a mission. */
export const heldFor = (g: GameState, id: string) => g.ship.hold.flatMap((l) => (l.kind === "goods" && l.mission === id ? [{ d66: l.d66, name: l.name, tons: l.tons }] : []));

/**
 * A search and rescue's salvage award, paid by her owners or insurers on reporting (house rule): 5% of her value for
 * the ship brought in where the patron wanted something else, and 5% of her cargo's worth where they didn't want it
 * (in our hold, or still aboard her as she comes in).
 */
export function salvageAward(g: GameState, p: Patron): { ship: number; cargo: number } {
  const r = p.mission.rescue;
  if (!r || !r.found || p.mission.trap || r.find === "bait") return { ship: 0, cargo: 0 };
  const ship = r.want !== "vessel" && r.crewed ? salvageOf(r.ship.value) : 0;
  const inHer = r.crewed && cargoInHer(r) ? r.ship.cargo : [];
  const cargo = r.want !== "cargo" ? salvageOf(cargoWorth([...heldFor(g, p.id), ...inHer])) : 0;
  return { ship, cargo };
}

/**
 * The goals met by the due date (the user's, 9 December 2026: a hijacked ship handed in on the day, and the report to
 * the patron a jump away came after it). Lateness goes by when each goal was met, not when it's reported: a goal met
 * after the due date counts for nothing; one with no date of its own (a count, or delivered on reporting) by today.
 */
function inTime(g: GameState, p: Patron): Patron["mission"] {
  if (!p.due) return p.mission;
  const due = dayOf(p.due), today = dayOf(g.date);
  return { ...p.mission, goals: (p.mission.goals ?? []).map((x) => {
    if ((x.done ? dayOf(x.done) : today) <= due) return x;
    // Of a number, those counted by then still are: two of three pirate ships sunk in time are paid for (and those
    // counted before each was dated, whose day nobody knows).
    const { done: _d, have: _h, got: _g, ...rest } = x, early = (x.have ?? 0) - (x.dated ?? []).reduce((n, y) => n + (dayOf(y.date) <= due ? 0 : y.n), 0);
    return early > 0 ? { ...rest, have: early } : rest;
  }) };
}

/** What a mission would pay if reported now: the goals met by its due date (inTime). */
export const reportPay = (g: GameState, p: Patron): number => goalsEarned(inTime(g, deliveredNow(g, p, true)));

/** Whether a mission reported now would be late: something of it done, but none of it by the due date. */
export function reportLate(g: GameState, p: Patron): boolean {
  if (!p.due || dayOf(g.date) <= dayOf(p.due)) return false;
  // A job with no goals (a transport, a survey, a smuggling run: patrons.ts jobsHere) pays nothing once it's late
  // (playtest: these read "done by its due date" and then paid nothing).
  if (!p.mission.goals) return true;
  const q = deliveredNow(g, p, true);
  return successOf(inTime(g, q)) === "none";
}

/**
 * How a mission would stand if reported now (deliveredNow, as reportMission sees it): full, in part or nothing, and
 * the goals not met. A trap isn't given away. For the Report button's warning (the user's, 9 December 2026: a hijack
 * reported before the ship was handed in, and failed).
 */
export function reportOutlook(g: GameState, id: string): { how: "full" | "partial" | "none" | "late"; missing: string[] } | null {
  const p0 = patronOf(g, id);
  if (!p0 || !p0.taken || p0.done || !p0.mission.goals) return null;
  const m = inTime(g, deliveredNow(g, p0, true));
  // Done, but only after the due date: late, as reportMission closes it, not failed (a lost crew found a day late).
  const late = successOf(m) === "none" && successOf(deliveredNow(g, p0, true).mission) !== "none";
  // Some of a cargo wanted is a goal met, but paid by the ton: the rest is lost with the job (playtest, 30 December 2026: 37 of 60 t reported without a word).
  const short = (m.goals ?? []).filter((x) => x.id === "cargo" && goalMet(x) && x.tons && (x.got ?? 0) < x.tons), how = successOf(m);
  return { how: late ? "late" : how === "full" && short.length ? "partial" : how, missing: [...(m.goals ?? []).filter((x) => !goalMet(x) && !(m.rescue && x.part)).map((x) => x.text), ...short.map((x) => `${tenths(x.tons! - (x.got ?? 0))} of the ${tenths(x.tons!)} t of cargo`)] };
}

/**
 * Report a mission where the patron was met: paid for the goals met by the due date (inTime; nothing for a trap), a
 * pardon for any success where one was offered, the patron a regular; complete failure ends it, and a naval patron's power
 * bars the ship from its naval bases once she has left. Returns the crew back from a ship brought in.
 */
export function reportMission(g: GameState, id: string, worldOf?: (at: string) => World | undefined): { g: GameState; lines: string[]; back: string[] } {
  const p0 = patronOf(g, id);
  if (!p0 || !p0.taken || p0.done || !p0.mission.goals || !reportHere(g, p0, worldOf)) return { g, lines: [], back: [] };
  const p = deliveredNow(g, p0, true), m = inTime(g, p);
  // Late: something done, but nothing of it by the due date (what was done in time is paid, however late the report).
  const late = successOf(m) === "none" && successOf(p.mission) !== "none";
  const how = successOf(m), earned = m.trap || late ? 0 : goalsEarned(m);
  const lines: string[] = [];
  const back = m.rescue?.crewed ?? [];
  if (m.trap) lines.push(`${p.who} is nowhere to be found: the job was a setup all along, and pays nothing.`);
  else if (late) lines.push(`${p.who} won't pay: the mission came in after ${p.due}.`);
  else if (how === "none") lines.push(`Reported to ${p.who}: nothing of the mission was done.`);
  else lines.push(`Reported to ${p.who}: ${how === "full" ? "the mission done" : "the mission done in part"}. ${cr(earned)} paid.`);
  // Late is late, not failed: done, only after the due date (as before, when it went by the report's date).
  const done = late ? "late" as const : how === "full" ? "paid" as const : how === "none" ? "failed" as const : "partial" as const;
  // Her owners' salvage award, whatever the patron pays (house rule).
  const award = salvageAward(g, p0);
  if (award.ship || award.cargo) {
    const r = m.rescue!;
    lines.push(`Her owners pay a salvage award: ${[award.ship ? `${cr(award.ship)} for the ${r.ship.name} brought in` : "", award.cargo ? `${cr(award.cargo)} for her cargo` : ""].filter(Boolean).join(", and ")}.`);
  }
  // Cargo brought for it and paid for goes with the report; unpaid (late, say), it is ours, as when a job runs out (playtest, 16 December 2026: it was taken unpaid).
  const tons = jobTons(g, id), cargoGoal = (m.goals ?? []).find((x) => x.id === "cargo"), cargoPaid = award.cargo > 0 || (earned > 0 && goalMet(cargoGoal));
  if (tons && !cargoPaid) lines.push(`The ${tons} t brought for ${p.who}, not paid for, ${tons === 1 ? "is" : "are"} ours.`);
  else if (earned && cargoGoal?.tons && goalMet(cargoGoal) && (cargoGoal.got ?? cargoGoal.tons) < cargoGoal.tons) lines.push(`${cargoGoal.got} of the ${cargoGoal.tons} t wanted: paid by the ton.`);
  // Those aboard for it leave with the report, said so (the year-long legal run, 15 December 2026: two rescued crews
  // left the ship without a word): a lost ship's crew go ashore, captives are handed over.
  const ashore = rescuedOf(g, id), held = captivesOf(g, id);
  const at = worldOf?.(g.at)?.name;
  if (ashore) lines.push(`${m.rescue ? `The ${possessive(m.rescue.ship.name)}` : "The"} ${ashore === 1 ? "survivor goes" : `${ashore} survivors go`} ashore${at ? ` at ${at}` : ""}.`);
  if (held) lines.push(`${held === 1 ? "The captive is" : `The ${held} captives are`} handed over to ${possessive(p.who)} people.`);
  // A lost ship brought in under our prize crew: said what becomes of her, paid or not (S1's playtest: nothing said).
  if (back.length && m.rescue) lines.push(`The ${m.rescue.ship.name} handed over${award.ship || earned || !late ? "" : ", too late to be paid for"}: ${possessive(p.who)} people take her over, and her prize crew come back aboard.`);
  let next: GameState = { ...g, ship: { ...g.ship, credits: g.ship.credits + earned + award.ship + award.cargo, books: booked(g.ship, "missions", earned + award.ship + award.cargo),
    hold: cargoPaid ? g.ship.hold.filter((l) => !(l.kind === "goods" && l.mission === id)) : oursNow(g.ship.hold, (x) => x === id),
    passengers: (g.ship.passengers ?? []).filter((x) => x.mission !== id),
    patrons: (g.ship.patrons ?? []).map((x) => (x.id === id ? { ...p, done, paid: earned, until: addDays(g.date, 28) } : x)) } };
  // Ruins it was about are ruins like any others now, and what we had out of them, not paid for, is ours.
  const kept = ruinKept(next, p, !m.trap && !late && goalMet((m.goals ?? []).find((x) => x.id === "site")));
  next = kept.g; lines.push(...kept.lines);
  // A pardon for any success (the user's), from the power whose official made the offer.
  if (m.pardon && m.official && how !== "none" && !m.trap && !late) {
    const r = pardon(next, namedAt(m.official, p.where), id, p.who);
    next = withPatron(r.g, id, (x) => ({ ...x, pardoned: true }));
    lines.push(...r.lines);
  }
  // A regular (house rule, the user's): any success; complete failure ends their standing.
  const regs = next.ship.regulars ?? [];
  const mine = regularOf(regs, p);
  if (how !== "none" && !m.trap && !late) {
    const b = befriend(regs, p, g.date);
    next = corsairsHearJob({ ...next, ship: { ...next.ship, regulars: b.regulars } }, p);
    if (b.line) lines.push(b.line);
  } else if (mine && (m.trap || (how === "none" && !late))) {
    // A setup ends it too (playtest: Rhea Lindqvist's job "a setup all along", and she stayed a regular).
    next = { ...next, ship: { ...next.ship, regulars: dropRegular(regs, p) } };
    lines.push(`${p.who} won't be calling on us again.`);
  }
  // Complete failure, for the Navy: remembered on Naval Intelligence's table (patrons.ts navyLetDown). Already, if it
  // fell due with nothing done (overdueJobs).
  if (how === "none" && !late && !m.trap && (navysJob(p) || servesIn(p) === "scout") && m.official && !p.lateBarred) {
    const d = serviceLetDown(next, p);
    next = d.g;
    lines.push(d.line);
  }
  return { g: withHud({ ...next, ship: { ...next.ship, log: loggedInOrder(next, ...lines) } }, lines.map(missionLine)), lines, back };
}

/** Days past its due date that a job with nothing left in it is given up on. */
const GIVEN_UP_DAYS = 28;

/** Whether a job past its due date has nothing left in it: late, it pays nothing, no salvage award waits, and nobody is aboard for it. */
function nothingInIt(g: GameState, p: Patron): boolean {
  const award = salvageAward(g, p);
  return !lateDelivery(p) && reportLate(g, p) && !award.ship && !award.cargo && !(g.ship.passengers ?? []).some((x) => x.mission === p.id);
}

/**
 * The Navy's jobs let down, remembered on the day they fall due, not when they're handed in (the user's, 6 December
 * 2026: a job never handed in was never counted). Naval Intelligence's dispatches, cargoes and reconnaissance, late,
 * and a naval patron's mission with nothing done by then: a failure on its table (patrons.ts navyLetDown). A job late but partly done is still only late, as reporting it would find. The job
 * is over then and there, with nothing to hand in (the user's: it still asked to be reported): any of its cargo aboard
 * is ours to sell or dump, and a mission failed ends the patron's standing as a regular, as reporting it would. A job
 * counted by the first version of this, left open, is closed without counting again. Anyone else's job is over four
 * weeks past its due date, if there is nothing left in it (nothingInIt). Null if none is over.
 */
export function overdueJobs(g: GameState): { g: GameState; lines: string[]; back: string[] } | null {
  const today = dayOf(g.date);
  const lines: string[] = [];
  // The let-down contact's jobs still count with the Navy (patrons.ts navyLetDown's navyServed; N1's playtest: dropped here).
  let navyFails = g.ship.navyFails, regulars = g.ship.regulars, navyServed = g.ship.navyServed;
  const closed = new Set<string>(), dropped: Patron[] = [];
  for (const p of g.ship.patrons ?? []) {
    if (!p.taken || p.done || !p.due || dayOf(p.due) >= today) continue;
    const m = p.mission;
    const auth = m.goals && successOf(inTime(g, deliveredNow(g, p, false))) !== "none" ? null : serviceOf(p);
    if (!auth) {
      if (today - dayOf(p.due) < GIVEN_UP_DAYS || !nothingInIt(g, p)) continue;
      closed.add(p.id);
      const left = dropRegular(regulars, p), was = (regulars ?? []).length > left.length;
      regulars = left;
      lines.push(`${possessive(p.who)} job (${m.text}) fell due on ${p.due}, and is over: unpaid.${was ? ` ${p.who} won't be calling on us again.` : ""}`);
      continue;
    }
    // A delivery or dispatch never made is a failure, not a late one (docs/missions.md: only a complete failure ends a
    // regular's standing; the naval rerun kept a patron whose dispatch never arrived).
    closed.add(p.id);
    if (p.lateBarred) { lines.push(`${possessive(p.who)} job (${m.text}) is over: it fell due on ${p.due}.`); continue; }
    const d = serviceLetDown({ ...g, ship: { ...g.ship, navyFails, regulars, ...(navyServed ? { navyServed } : {}) } }, p);
    navyFails = d.g.ship.navyFails; regulars = d.g.ship.regulars; navyServed = d.g.ship.navyServed; dropped.push(p);
    lines.push(`${possessive(p.who)} job (${m.text}) fell due on ${p.due}${m.goals ? " with none of it done" : ""}, and is over.`, d.line);
  }
  if (!closed.size) return null;
  const patrons = dropped.reduce(markDropped, g.ship.patrons ?? []);
  return shutFailed({ ...g, ship: { ...g.ship, navyFails, patrons, ...(regulars ? { regulars } : {}), ...(navyServed ? { navyServed } : {}) } }, closed, lines);
}
/** Jobs over as failed, with what is to be said of it: their cargo ours, their ruins ruins like any others, and any prize crew aboard a lost ship back with us. */
function shutFailed(g: GameState, closed: ReadonlySet<string>, lines: string[]): { g: GameState; lines: string[]; back: string[] } {
  const patrons = (g.ship.patrons ?? []).map((p) => (closed.has(p.id) ? { ...p, done: "failed" as const, lateBarred: true as const, until: addDays(g.date, 28) } : p));
  // Its cargo, no longer the job's: ours, as stolen goods.
  const hold = oursNow(g.ship.hold, (id) => closed.has(id));
  // Ruins a job was about, as in reportMission.
  for (const p of g.ship.patrons ?? []) if (closed.has(p.id)) { const r = ruinKept(g, p, false); g = r.g; lines.push(...r.lines); }
  // A ship in our charge isn't ours to see in any more.
  for (const p of g.ship.patrons ?? []) if (closed.has(p.id) && p.mission.escort && !p.mission.escort.lost) lines.push(`The ${p.mission.escort.name} goes on without us.`);
  const next = { ...g, ship: { ...g.ship, patrons, hold, log: loggedInOrder(g, ...lines) } };
  // A lost ship's prize crew come back aboard: the owners' people take her from here.
  const back = (g.ship.patrons ?? []).filter((p) => closed.has(p.id)).flatMap((p) => p.mission.rescue?.crewed ?? []);
  return { g: withHud(next, lines.map(missionLine)), lines, back };
}

/** The service whose job it is, to be let down by its failing: a power's Navy or Scouts. */
const serviceOf = (p: Patron): string | null => (p.mission.goals ? ((navysJob(p) || servesIn(p) === "scout") && p.mission.official) || null : p.navy ?? (servesIn(p) === "scout" ? p.polity ?? null : null));
/** Why a job can't be given up just now, or null. */
export const giveUpBlock = (g: GameState): string | null => (g.ship.jump ? "Not in Jump Space" : g.ship.combat ? "Not in a fight" : g.ship.raid ? "Not with our people out there" : null);
/**
 * A job given up (the user's, 30 December 2026: any of them, not escorts alone): failed and unpaid, as one never handed in
 * is when it runs out (overdueJobs), whatever is done of it. Whoever gave it won't call on us again. Those aboard for it
 * go ashore at the next port (deliveriesHere).
 */
export function giveUpJob(g: GameState, id: string): { g: GameState; back: string[] } {
  const p = patronOf(g, id);
  if (!p?.taken || p.done || giveUpBlock(g)) return { g, back: [] };
  if (p.mission.escort) return { g: escortLost(g, id, "given up"), back: [] };
  const regulars = dropRegular(g.ship.regulars, p), let1 = serviceOf(p) ? serviceLetDown(g, p) : { g: { ...g, ship: { ...g.ship, regulars } }, line: (g.ship.regulars ?? []).length > regulars.length ? `${p.who} won't be calling on us again.` : "" };
  return shutFailed(let1.g, new Set([id]), [`We give up ${possessive(p.who)} job (${p.mission.text}): it has failed, and is unpaid.`, ...(let1.line ? [let1.line] : [])]);
}

// ---- Regulars ------------------------------------------------------------------------------

/** The regulars at this world and place (the starport, or a base). */
export function regularsHere(g: GameState, at: string, place: "port" | Station): Regular[] {
  return (g.ship.regulars ?? []).filter((r) => r.at === at && (r.station ?? "port") === place);
}

/**
 * A call on a regular this 28-day period, as its dice fall: how long it takes, and whether there's work (1D 4+, DM+1
 * for each further mission done for them, at most +4; the user's, 13 December 2026) and, failing that, news (1D 4+). Fixed for the period, so the
 * game knows in advance when a regular has nothing for us. `u`: the charts, for hero in the news (heroCallDM).
 */
function callRolls(g: GameState, r: Regular, u?: Universe): { period: number; seed: string; hours: number; work: boolean; news: boolean } {
  // The jobs done in the seed: a call again at once after one (Regular.again) rolls afresh.
  const period = windowOf(g, r), seed = `${r.id}|${anchorOf(r)}|${period}|${r.done}|call`;
  const d = dice(seed);
  const hours = spanD(1, d.random);
  const work = d.d6() + regularDM(r) + heroCallDM(g, r, u) >= 4, news = d.d6() >= 4;
  return { period, seed, hours, work, news };
}

/** Hero in the news at a regular's world (patrons.ts heroDM): DM+1 on their roll for work. 0 without the charts. */
export const heroCallDM = (g: GameState, r: Regular, u?: Universe): number => { const w = u?.byHex.get(r.at); return u && w ? heroDM(g, u, w) : 0; };

/** A regular's DM for having work: +1 for each mission done for them after the first, at most +4. */
export const regularDM = (r: Regular): number => Math.min(4, r.done - 1);

/**
 * What a regular pays, by the missions done for them (house rule, the user's picks 1c 2b, 13 December 2026; the books
 * have no rule): 1 to 2 done x1, 3 to 4 x1.25, 5 to 9 x1.5, 10 or more x2. From 3 done, two jobs are rolled and the
 * better paid is offered.
 */
export function regularPay(done: number): number {
  return done >= 10 ? 2 : done >= 5 ? 1.5 : done >= 3 ? 1.25 : 1;
}

/** A regular's job at their rate (patrons.ts payTimes). */
const atRate = (p: Patron, mult: number): Patron => (mult === 1 ? p : { ...payTimes(p, mult), rate: mult });

/** A regular's work, paid at their rate: one roll (the better of two dropped, the user's, 19 December 2026). */
function regularWork(r: Regular, seed: string, work: (seed: string) => Patron | string | null): Patron | string | null {
  const p = work(seed);
  return p && typeof p !== "string" ? atRate(p, regularPay(r.done)) : p;
}

/**
 * Target ships we hunt sail on past the end of their routes (missions.ts sailedOn): a month ahead of the clock always
 * planned, so the traffic and word of her can place her. Null if none needed more.
 */
export function targetsSailOn(g: GameState, u: Universe): GameState | null {
  const until = clockHours(now(g)) + 30 * 24;
  let more = false;
  const patrons = (g.ship.patrons ?? []).map((p) => {
    const t = p.mission.target;
    if (!p.taken || p.done || !t || !stillAbout(p.mission)) return p;
    const route = sailedOn(u, t, until);
    if (!route) return p;
    more = true;
    return { ...p, mission: { ...p.mission, target: { ...t, route } } };
  });
  return more ? { ...g, ship: { ...g.ship, patrons } } : null;
}

/**
 * Each regular's own 28-day periods (the user's pick 21.2b, 15 December 2026: on the calendar, every regular at a port
 * said "try again from" the same day): counted from the day we last called on them, or, never called on, from the day
 * they became a regular.
 */
const anchorOf = (r: Regular): number => dayOf(r.calledOn ?? r.since);
const windowOf = (g: GameState, r: Regular): number => Math.floor((dayOf(g.date) - anchorOf(r)) / PERIOD_DAYS);
const calledLately = (g: GameState, r: Regular): boolean => r.calledOn !== undefined && !r.again && windowOf(g, r) === 0;

/** The first day of this regular's next 28-day period. */
const nextPeriod = (g: GameState, r: Regular): string => addDays(g.date, anchorOf(r) + (windowOf(g, r) + 1) * PERIOD_DAYS - dayOf(g.date));

/**
 * Whether a regular has nothing more for us this 28-day period (the user's): called on already, or the period's dice
 * give neither work nor news. Their entry greys out.
 */
export function spentThisMonth(g: GameState, r: Regular, u?: Universe): boolean {
  if (calledLately(g, r)) return true;
  const c = callRolls(g, r, u);
  return !c.work && !c.news;
}

/**
 * Why a regular can't be called on now, or null: once in each 28-day period, and not when they have nothing; but again
 * at once after a job done for them (the user's, 18 December 2026). A job declined, or one wanted instead, waits. `goes`: who would make the call (calls.ts whoCalls).
 */
export function callBlock(g: GameState, r: Regular, u?: Universe, goes: CrewMember | "us" | null = "us"): string | null {
  if (calledLately(g, r)) return `Called on already this month: again from ${nextPeriod(g, r)}`;
  if (r.station === "corsair" && corsairsShun(g)) return "The corsairs dislike us: no work from their people for now";
  const c = callRolls(g, r, u);
  if (!c.work && !c.news) return `Nothing for us this month, no work and no news: try again from ${nextPeriod(g, r)}`;
  if (!goes) return "We are out on a call ourselves, and there is nobody free with the skill to make this one";
  return null;
}

/**
 * Call on a regular (house rule, the user's): no check, 1D hours. New work on 1D 4+, DM+1 for each further mission
 * done for them (at most +4), rolled by their own title and paid more the more done (regularPay); else a rumour on 1D 4+, as a Contact passes one on (CRB p91).
 */
export function callOn(g: GameState, r: Regular, work: (seed: string) => Patron | string | null, rumour: (seed: string) => import("./patrons").Rumour | null, u?: Universe, goes: CrewMember | "us" = "us"): GameState {
  const { seed, hours, work: hasWork, news } = callRolls(g, r, u);
  const got = hasWork ? regularWork(r, seed, work) : null;
  const patron = typeof got === "string" ? null : got;
  const heard = patron ? null : news ? rumour(seed) : null;
  // Not up to it (Naval Intelligence): the month's call used all the same (the user's pick 4a, 16 December 2026).
  const text = typeof got === "string" ? `${got}.${heard ? ` They passed on some news: ${heard.text}` : ""}`
    : patron ? `${r.who} has work for us: ${patron.mission.text.toLowerCase()} (Comms, Contacts).`
    : heard ? `${r.who} had no work, but passed on some news: ${heard.text}` : `${r.who} had no work for us this time, and no news.`;
  const g2 = { ...g, ship: { ...g.ship, regulars: (g.ship.regulars ?? []).map((x) => (x.id === r.id ? { ...x, calledOn: g.date, again: undefined } : x)) } };
  return addTask(g2, { kind: "call", label: `Calling on ${r.who}${goes === "us" ? "" : ` (${goes.name})`}`, hours, ...(goes === "us" ? {} : { who: goes.name }), log: `${logDate(g)} ${goes === "us" ? "Called" : `${goes.name} called`} on ${r.who} (${r.title}), ${hoursText(hours)}: ${text}`,
    heard: { ...(patron ? { patron } : {}), ...(heard ? { rumour: heard } : {}), hud: text } });
}

// ---- Honours (honours.ts) ----------------------------------------------------------------

/**
 * What a level risen with the services does for our jobs (tick.ts, every tick, so a save already past one has it on
 * load): the jobs out given the service's time (patrons.ts stretchJobs), and a hero to the Scouts told the polity's
 * corsair bases (corsair.ts scoutIntel). Null if nothing changes.
 */
export function jobHonours(g: GameState, u: Universe): GameState | null {
  const stretched = stretchJobs(g, u), told = scoutIntel(stretched ?? g, u);
  return told ?? stretched;
}

/**
 * The Scouts' word of a target ship (honours.ts scoutIntelIn; the user's, 18 December 2026): where we are a hero to the
 * Scouts in the polity of the stop she is at or bound for, her next stop and when, to the hour, whatever the patron
 * knew. Null otherwise, or once she is dealt with or past her route.
 */
export function scoutWord(g: GameState, u: Universe, p: Patron): string | null {
  const t = p.mission.target;
  if (!t || !p.taken || p.done || !stillAbout(p.mission)) return null;
  const h = clockHours(g), i = t.route.findIndex((s) => s.leave > h), s = t.route[i], w = s && u.byHex.get(s.at);
  if (!s || !w || !scoutIntelIn(g, u, authorityOf(w).id)) return null;
  if (s.arrive > h) return `The Scouts' word: the ${t.name} is due in the ${s.name} system at ${hourText(g, s.arrive)}, and leaves it at ${hourText(g, s.leave)}.`;
  const next = t.route[i + 1];
  return `The Scouts' word: the ${t.name} leaves the ${s.name} system at ${hourText(g, s.leave)}, ${next ? `for the ${next.name} system, due there at ${hourText(g, next.arrive)}` : "her last stop"}.`;
}

// ---- What the screens show --------------------------------------------------------------

/** Where a target ship is now, in words: for the mission's panel. */
export function targetWhere(g: GameState, p: Patron): string {
  const t = p.mission.target;
  if (!t) return "";
  if (t.destroyed) return `Destroyed ${t.destroyed}.`;
  if (t.taken) return `Taken ${t.taken}.`;
  const at = targetAt(t, clockHours(g));
  if (!at) return "Past the last stop of her route: out of reach.";
  return at.stop === 0 && at.inJump ? "Not yet arrived." : "Somewhere on her route.";
}

/** The worlds a running mission is about (to mark on the star map): the area, the lost ship's system, the deliveries. */
export function missionWorlds(g: GameState, u?: Universe): { at: string; why: string }[] {
  const out: { at: string; why: string }[] = [];
  const from = u?.byHex.get(g.ship.jump?.to ?? g.at);
  for (const p of (g.ship.patrons ?? []).filter((x) => x.taken && !x.done)) {
    const m = p.mission;
    // Done, or a delivery with it aboard: where it's handed in. A base's job at the nearest base of its kind and power.
    const h = handInOf(p, u ? (at) => u.byHex.get(at) : undefined);
    const near = h.polity && u && from ? nearestReportBase(u, from, p) : null;
    if (missionComplete(g, p) || (!m.goals && !h.who)) {
      out.push(near ? { at: near.at, why: `Report for ${p.who} at the ${h.station} base at ${near.name} (the nearest)` }
        : { at: h.at, why: h.who ? `Report to ${h.who} at ${h.name}` : m.escort ? `The ${m.escort.name}, brought safely here for ${p.who}` : `Deliver to ${h.name} for ${p.who}` });
      continue;
    }
    if (m.kind === "survey") out.push({ at: m.to, why: m.seeds ? `Detailed Scans of every world and moon in the ${m.toName} system for ${p.who}` : `A Detailed Scan of ${surveyName(m)} for ${p.who}` });
    if (m.kind === "beacon") out.push({ at: m.to, why: `Service the hazard beacon at the jump limit for ${p.who}` });
    if (m.kind === "monitor") out.push({ at: m.to, why: `Keep ${m.watch} days' watch on ${m.toName} from orbit for ${p.who}` });
    if (m.kind === "hunt") out.push({ at: m.to, why: `Find the base in the ${m.toName} system for ${p.who}` });
    if (m.anti) for (const [i, a] of m.anti.area.entries()) out.push({ at: a, why: `Anti-piracy area: ${m.anti.areaNames[i]}` });
    if (m.site) out.push(m.site.got ? { at: near?.at ?? h.at, why: `Report to ${p.who} at ${near?.name ?? h.name}` } : { at: m.site.at, why: `${m.text}: ${m.site.name}, ${siteWhere(m.site)}` });
    if (m.rescue) out.push({ at: m.rescue.at, why: `Search: the ${m.rescue.ship.name}, ${m.rescue.where}` });
    if (m.target) {
      const first = m.target.route[0]!;
      if (!m.target.taken && !m.target.destroyed) out.push({ at: first.at, why: `The ${m.target.name}: due here first` });
      if (m.target.deliver) out.push({ at: m.target.deliver.at, why: `Deliver to ${m.target.deliver.name}` });
    }
  }
  return out;
}

/**
 * The search area's centre (AU) in a system as it is now: by a body, at the main world's jump limit, or between two
 * (`between`: missions.ts betweenRel, the fixed offset from the first body).
 */
export function areaCentre(r: Rescue, bodies: readonly import("./bodies").Body[], rel: { x: number; y: number }): { x: number; y: number } | null {
  const main = bodies.find((x) => x.main) ?? bodies[0];
  const b = r.mode === "clear" ? main : bodies.find((x) => x.key === r.body) ?? main;
  if (!b) return null;
  // Off the body by missions.ts areaRel: where the limit was, or the midpoint, the day she was lost.
  return { x: b.x + rel.x, y: b.y + rel.y };
}

/** Whether the ship (AU) is within a search area: its rim, and a little beyond. */
export function inSearchArea(r: Rescue, centre: { x: number; y: number } | null, ship: { x: number; y: number }): boolean {
  return !!centre && kmBetween(ship, centre) <= areaKm(r) + 5_000;
}

/** The search area the ship is stopped in, still to be searched (centre AU, radius km), for Piloting's map to frame. */
export function searchAreaHere(g: GameState, u: Universe): { x: number; y: number; km: number } | null {
  if (g.ship.trip || g.ship.jump) return null;
  const here = hereOf(u, g), { system, bodies } = systemNow(g, u), at = shipPlace(g.ship.loc, system, bodies);
  for (const p of running(g)) {
    const r = p.mission.rescue;
    if (!r || r.at !== g.at || r.found) continue;
    const c = areaCentre(r, bodies, areaRel(u, here, r));
    if (c && inSearchArea(r, c, at)) return { ...c, km: areaKm(r) };
  }
  return null;
}
