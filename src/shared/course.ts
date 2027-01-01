/**
 * Setting a course (travel.ts has the flying): the rules on whether the ship may go, and the law, traffic control and
 * the Pilot checks as she sets out. For Piloting's buttons and Sensors' alike.
 */
import { findOf } from "./contactid";
import { type GameState } from "./game";
import { atStarport, atBaseStation } from "./bases";
import type { CrewMember } from "./crew";
import { LOCAL_KM, LANDING_HOURS, DOCKING_HOURS, bodyAt, changeCourse, startTrip, positionOf, destination, fastForwardTrip, type Location, type Trip, progress, isPort, isBerthed } from "./travel";
import { type World, type Universe } from "./universe";
import { type Body } from "./bodies";
import { SHIP, hullAirDMs, hullAir } from "./ship";
import { exiledFrom, departureLaw } from "./trade/contraband";
import { liftoffSettled, systemNow, systemAtStart } from "./whereabouts";
import { pilotCheck, WILD_LANDING, LANDING, UNHURRIED, DOCKING, pilotDMs } from "./piloting";
import { wildLanding, onWater, riskText, wildRisk } from "./landing";
import { lawBarsWild } from "./refuel";
import { landsFor } from "./sitejobs";
import { d6 } from "./rules";
import { parseUwp } from "@planethex/planet";
import { travelLabel } from "@planethex/gen/travel";
import { holdsShip, busyText, carried, courtFirst } from "./tasks";
import { logged } from "./shiplog";
import { driveOut, unpowered } from "./upkeep";
import { tanksDry } from "./gameclock";
import { fastForwarding } from "./fastforward";
import { newCourse, setOff } from "./arrive";
import { baseAccess } from "./marque";
import { trafficControl } from "./traffic";
import { nobodyAboard } from "./missionplay";
import { baseHostile } from "./basedefence";
import { baseEmpty } from "./corsair";
import { corsairsHate, corsairToll } from "./corsairstanding";
import { cr } from "./text";
import { leaveHer } from "./escort";
import { safeConductAt } from "./missions";

/** A passenger's complaint holds the ship in port until the captain answers it at Comms (the user's, 14 December 2026). */
export const COMPLAINT_HOLDS = "A passenger's complaint waits at Comms: refund or refuse it before leaving port";

export const complaintHolds = (g: GameState): boolean => !!g.ship.paxComplaint && !g.ship.trip && atStarport(g.ship.loc);

/** Why she can't fly at all: carried aboard a rescue ship, or nobody aboard alive (sos.ts; crew.ts dead). */
export const cantFly = (g: GameState, crew: readonly CrewMember[]): string | null =>
  carried(g) ?? (crew.length && !crew.some((m) => !m.dead && !m.away) ? "Nobody aboard is alive to fly her: hire a crew at a starport (Admin)" : null);

/**
 * Why the ship can't set a course to `to` now, or null if she can: the one list of the rules, for Piloting's and
 * Sensors' buttons (greyed, the reason in the tooltip) and for courseTo itself (the user's pick 5a, 15 December 2026:
 * setCourse held only some of them, the rest only greyed buttons, and the buttons' two copies had drifted apart).
 */
export function courseBlock(g: GameState, crew: readonly CrewMember[], to: Location, here: World, bodies: readonly Body[], u?: Universe): string | null {
  const trip = g.ship.trip;
  if (g.ship.jump) return "In Jump Space";
  if (g.ship.combat) return "In a fight: the ship manoeuvres at Sensors";
  if (g.ship.stuck && !trip && g.ship.loc.mode === "landed") return onWater(g) ? "Holed: pump her out first" : "Stuck fast: dig her free first";
  if (trip) {
    // Mid-docking or landing (a short hop to a berth), not keeping station on a ship or closing on her.
    if (trip.km < LOCAL_KM && !trip.escort && !trip.path) return "Docking or landing: wait until it's done";
  } else {
    const court = courtFirst(g);
    if (court) return court;
    if (holdsShip(g)) return `Busy: ${busyText(g)}`;
  }
  const still = driveOut(g);
  if (still) return `${still}: ${unpowered(g) === "fuel" ? "she needs fuel first" : "repair it at Engineering first"}`;
  // Berthed, the port's power runs her; away from it there would be nothing for the plant.
  if (tanksDry(g)) return "The tanks are dry: take on fuel first (Engineering)";
  if (complaintHolds(g)) return COMPLAINT_HOLDS;
  const fly = cantFly(g, crew);
  if (fly) return fly;
  // A base's station (bases.ts): restricted, open to those who served or hold the power's letter of marque.
  if (atBaseStation(to)) { const a = baseAccess(g, here, to.body, crew, u); if (!a.ok) return a.why; }
  if (g.ship.raid) return "Our people are out on the raid";
  if (to.spot?.base && !to.spot.raid && baseHostile(g, here.at)) return `The corsair base won't have us: ${corsairsHate(g) ? "the corsairs hate us" : "its ships are out after us"}`;
  const toll = to.spot?.base && !to.spot.raid && !baseEmpty(g, here.at) ? corsairToll(g) : 0;
  if (toll > g.ship.credits) return `The corsairs dislike us, and want a ${cr(toll)} toll to land: the account has ${cr(g.ship.credits)}`;
  // The law on landing in the wilds (refuel.ts lawBarsWild), but for a corsair base's own field.
  // And a job on foot we have taken there: its patron sees to it (sitejobs.ts landsFor).
  if (to.mode === "landed" && to.site && !to.spot?.base && !landsFor(g, here.at, to)) { const barred = lawBarsWild(bodyAt(to, bodies)); if (barred) return barred; }
  const toPort = isPort(to, bodies);
  // Safe conduct to a base of the job's own (missions.ts safeConductAt) still lets us in there (the user's, 18 December 2026).
  if (toPort && exiledFrom(g, here) && !(atBaseStation(to) && safeConductAt(g, here.at, to.body))) return `Exiled from ${here.name}: its traffic control turns the ship away`;
  if (toPort && g.ship.dark) return "Running dark: traffic control won't clear a ship with its transponder off (switch it on at Sensors)";
  return null;
}

/**
 * Set a course from where the ship is to `to`. Under way already, a change of course from where she is now; the law on
 * leaving port, traffic control, and the Pilot checks for landing, lifting off a tilted ship and docking, as the trip
 * sets out. `aim`: where it goes (AU), or missing if the port's search ended in court and she stays. A string: why not.
 */
export function courseTo(g0: GameState, crew: readonly CrewMember[], u: Universe, to0: Location): { g: GameState; aim?: { x: number; y: number } } | string {
  const { here, system, bodies } = systemAtStart(g0, u), loc = g0.ship.loc;
  // Nobody is home at a base we have taken (ground/raid.ts).
  const to: Location = to0.spot?.base && baseEmpty(g0, here.at) ? { ...to0, spot: { ...to0.spot, raid: true } } : to0;
  // Set out: the trip plays in real time, and settles at the destination when it ends.
  // A jump being plotted is finished on the way. Under way already: a change of course, from where the ship is now.
  let gNow = g0;
  const tNow = gNow.ship.trip;
  // The buttons' own rules (courseBlock), checked again here: a button drawn before a court case or a task began is
  // still on the screen until it redraws.
  { const why = courseBlock(gNow, crew, to, here, bodies, u); if (why) return `${why}.`; }
  // The ship in our charge, her drive out: she waits here while we fetch spares in her system (escort.ts).
  gNow = leaveHer(gNow);
  // Leaving port with an informer behind: the port police search the ship first (contraband.ts).
  if (!tNow && atStarport(loc)) {
    const searched = departureLaw(gNow, u);
    if (searched?.ship.court) return { g: searched };
    if (searched) gNow = searched;
  }
  let trip = tNow ? changeCourse(tNow, to, system, bodies) : startTrip(loc, to, system, bodies);
  // Docking at a base's station: cleared in on the word of whoever gives the ship access (bases.ts).
  if (atBaseStation(to)) {
    const a = baseAccess(gNow, here, to.body, crew, u);
    if (!a.ok) return `${bodyAt(to, bodies).name}: ${a.why}.`;
    // At a naval base the Navy's law, and any inspection, is rolled once she is in (contraband.ts lawArrives), as a starport's is.
    const name = bodyAt(to, bodies).name;
    trip = { ...trip, tcLog: `${name} cleared us in to dock, on the word of ${a.by}.`, ...(to.body === "naval" ? { lawDue: name } : {}) };
  }
  // Docking or landing at a starport: traffic control answers now, and a hold for a berth lengthens the trip.
  else if (isPort(to, bodies)) {
    const tc = trafficControl(gNow, u, to, bodies);
    if (tc) {
      const extra = tc.hold * 3_600_000;
      trip = { ...trip, tcLog: tc.log, hours: trip.hours + tc.hold, realMs: trip.realMs + extra,
        ...(tc.hold ? { berthHold: tc.hold, pad: tc.hold } : {}) };
    }
    // The law: rolled once she is in (contraband.ts lawArrives, in arrivals), checked on the first arrival in a
    // visit, searched if that goes badly or she is inspected.
    trip = { ...trip, lawDue: true };
  }
  // A failed check's extra time, in game hours and in real time alike (as the berth hold above): game hours alone ran
  // the clock fast through the trip, and the HUD took it for a fast-forward.
  const longer = (t: typeof trip, h: number) => ({ hours: t.hours + h, realMs: t.realMs + h * 3_600_000, pad: (t.pad ?? 0) + h });
  // Lifting off a tilted ship (landing.ts): Routine (6+) with the tilt's DM; a failure costs an hour and a hull point.
  const tilted = loc.mode === "landed" && gNow.ship.tilt && !tNow ? pilotCheck(gNow, crew, LANDING, [{ label: "ship tilted", dm: -gNow.ship.tilt }, ...hullAirDMs(atmOf(gNow, u, loc.body))]) : null;
  if (tilted) trip = { ...trip, check: tilted.text, liftoff: true, ...(tilted.ok ? {} : { damage: 1, ...longer(trip, 1) }) };
  // On a hop to another landing it is settled as she goes, the trip's check being the landing's.
  if (tilted && to.mode === "landed") { gNow = { ...gNow, ship: liftoffSettled(gNow.ship, trip, gNow.date) }; const { check: _c, liftoff: _l, damage: _d, ...rest } = trip; trip = rest; }
  // Landing at a starport is a Pilot check, rolled now: a failure costs an hour and a hull point (piloting.ts).
  // On unprepared ground (a Wild Refuel) it is Average (8+); at a site marked on the Planet map, as the ground there
  // makes it (landing.ts: Average, Difficult or Very Difficult, CRB p152), and its Effect goes on the Companion's
  // Wilderness Landing table (p92). A corsair base's pad, or a safe site the sensors found round the mark, is an
  // ordinary landing, as at a starport.
  if (to.mode === "landed") {
    const m = gNow.ship.mark;
    const found = !!to.spot && (!!to.spot.safe || (!!m?.site && m.x === to.spot.x && m.y === to.spot.y));
    const wild = !!to.site && !to.spot?.base && !found;
    // A partially streamlined hull in thick air: DM-2 (Core p152, ship.ts hullAir).
    const air = hullAirDMs(atmOf(gNow, u, to.body));
    const c = wild ? pilotCheck(gNow, crew, to.spot?.target ?? WILD_LANDING, air) : pilotCheck(gNow, crew, LANDING, [UNHURRIED, ...air]);
    if (wild) {
      const on = to.spot && m && m.x === to.spot.x && m.y === to.spot.y ? (m.iced ? "ice" as const : m.water ? "water" as const : undefined) : undefined;
      const w = wildLanding(d6() + d6() + c.effect, on === "water"), per100 = Math.max(1, Math.round(SHIP.tons / 100));
      const damage = w.hullDice ? Array.from({ length: w.hullDice * per100 }, d6).reduce((a, b) => a + b, 0) : 0;
      if (on) trip = { ...trip, to: { ...trip.to, spot: { ...to.spot!, on } } };
      trip = { ...trip, check: c.text, wild: w, ...(damage ? { damage } : {}) };
    } else trip = { ...trip, check: c.text, ...(c.ok ? {} : { damage: 1, ...longer(trip, 1) }) };
  }
  if (to.spot?.base && !to.spot.raid && corsairToll(gNow)) trip = { ...trip, toll: corsairToll(gNow) };
  // Docking at the highport: Routine (6+) Pilot (Core p152); a failure, a second approach (house rule).
  if (to.mode === "docked") {
    const c = pilotCheck(gNow, crew, DOCKING);
    // After a tilted lift-off, its roll is kept beside the docking's: the hull point and the hour it cost explained.
    trip = { ...trip, check: [trip.liftoff ? trip.check : "", c.text].filter(Boolean).join(" "), docking: true, ...(c.ok ? {} : longer(trip, 0.5)) };
  }
  const next = tNow ? newCourse(gNow, trip) : setOff(gNow, trip);
  // Another course gives up on any ship we had targeted: the chase and the target both end. Not leaving a berth, the
  // start of going after her (N1's playtest: undocking gave up on the target).
  const berth = !tNow && isBerthed(loc);
  const { chase: _ended, target: aimed, ...rest } = next.ship, dropped = berth ? undefined : aimed, ship = berth && aimed ? { ...rest, target: aimed } : rest;
  // Nothing to give up on, where she was a wreck, or there's nobody aboard her (playtest, 16 December 2026: stripped, and "Gave up on" her).
  const over = !!dropped && (findOf(dropped.id) !== null || !!nobodyAboard(gNow, dropped.id));
  return { aim: positionOf(to, system, bodies), g: { ...next, ship: { ...ship, ...(dropped && !over && !(ship.prizes ?? []).some((p) => dropped.name.endsWith(p.name)) ? { log: logged(next, `Gave up on the ${dropped.name}.`) } : {}) } } };
}

/**
/** What a landing on unprepared ground on a body risks with this crew, in words (landing.ts wildRisk). */
export const wildRiskOn = (g: GameState, crew: readonly CrewMember[], u: Universe, body: string, target: number = WILD_LANDING): string =>
  riskText(wildRisk(pilotDMs(g, crew, hullAirDMs(atmOf(g, u, body))).dms.reduce((t, x) => t + x.dm, 0), target));
/** The Atmosphere code of a body in the system she is in (0 if it has none, or isn't found). */
function atmOf(g: GameState, u: Universe, key: string | undefined): number {
  const b = key ? systemNow(g, u).bodies.find((x) => x.key === key) : undefined;
  return b?.uwp ? parseUwp(b.uwp)?.atmosphere ?? 0 : 0;
}

/**
 * Why the ship can't land on a body anywhere it likes, or null if it can: no ground (a belt, a gas giant), or air
 * an unstreamlined hull can't land in (as at a starport: canLand; a partially streamlined one can, ship.ts hullAir).
 */
export function cannotLandOn(b: Body): string | null {
  if (!b.seed || !b.uwp || b.kind === "giant" || b.kind === "belt" || b.kind === "highport" || parseInt(b.uwp[1] ?? "0", 16) === 0) return `${b.name} has no ground to land on`;
  const atm = parseUwp(b.uwp)?.atmosphere ?? 0;
  const air = hullAir(atm);
  if (!air.can) return air.why!;
  return null;
}

/**
 * Under way, a fresh trip to the same place from where the ship is now, the clock settled to now (as a change of course
 * does). An encounter's work (encounters.ts spend) lengthens the trip by its hours: done to a trip part-flown, that
 * stretched it under the ship, which slid back along her course, and back in time too if it was being fast-forwarded.
 * A rendezvous or station-keeping (chase.ts) keeps its own course. What is left of the hours that aren't flying (Trip.pad)
 * is still to come.
 */
export function restartTrip(g: GameState, u: Universe): GameState {
  const t = g.ship.trip;
  if (!t || t.path || t.escort || t.follow || progress(t) >= 1) return g;
  const { system, bodies } = systemAtStart(g, u), fresh = changeCourse(t, t.to, system, bodies);
  const pad = (t.pad ?? 0) * (1 - progress(t)), { head: _h, ...was } = t;
  // At the same Thrust it is the same course, with as long to go as it had.
  const hours = t.thrust === undefined || t.thrust === SHIP.thrust ? t.hours * (1 - progress(t)) : fresh.hours + pad;
  return newCourse(g, { ...was, ...fresh, hours, realMs: Math.round(hours * 3_600_000), pad }, false);
}

/**
 * The manoeuvre drive damaged on the way (a fight, a breakdown): the rest of the trip worked out again at the Thrust she
 * has now, so she arrives later, as the same course set afresh would have her (the user's, 16 December 2026: the speed
 * shown changed, not the arrival). Null if nothing changes: not the final landing or docking hour, where the drive
 * isn't what takes the time, nor a short hop on the thrusters. Being fast-forwarded, she still is. At Thrust 0 she
 * stops instead (tick.ts outThere).
 */
export function thrustChanged(g: GameState, u: Universe): GameState | null {
  const t = g.ship.trip;
  if (!t || t.thrust === undefined || t.thrust === SHIP.thrust || SHIP.thrust === 0) return null;
  if (t.path || t.escort || t.follow || t.km < LOCAL_KM) return null;
  const left = t.hours * (1 - progress(t));
  if (left <= (t.to.mode === "landed" ? LANDING_HOURS : t.to.mode === "docked" ? DOCKING_HOURS : 0) + (t.pad ?? 0) * (1 - progress(t))) return null;
  const r = restartTrip(g, u), n = r.ship.trip!;
  if (n === t) return null;
  const trip: Trip = fastForwarding(g).trip ? fastForwardTrip(n) ?? n : n;
  const { bodies } = systemAtStart(g, u);
  return { ...r, ship: { ...r.ship, trip, log: logged(r, `Thrust ${SHIP.thrust} now, not ${t.thrust}: ${destination(t.to, bodies)} in ${travelLabel(trip.hours)}, not ${travelLabel(left)}.`) } };
}
