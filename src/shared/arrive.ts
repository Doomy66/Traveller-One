/**
 * What comes of things as their time ends: a trip arrived, a jump emerged from, a task done. And setting off, which ends
 * what was under way.
 */
import { rumoursKept } from "./patrons";
import { type GameState } from "./game";
import { now, later, idle, jumpProgress } from "./gameclock";
import { liftoffSettled } from "./whereabouts";
import { clockHours, dayOf } from "./calendar";
import { prospectAfter } from "./prospect";
import { SHIP } from "./ship";
import { logWith } from "./logarchive";
import { withHud, type HudLine, alertIf, hullLoss } from "./hudlines";
import type { Lot } from "./trade/cargo";
import { shaken } from "./trade/dangers";
import { endTaskNow, fastAgain } from "./fastforward";
import { inDateOrder, doneOn, loggedInOrder } from "./shiplog";
import type { ShipState } from "./shipstate";
import { type Task, fromNow, busyHours, tasksEnd, type Busy, addTask, POLICE_SEARCH, CUSTOMS, THOROUGH } from "./tasks";
import { type Trip, progress, fastForwardTrip, isBerthed } from "./travel";
import { readSettings } from "./settings";
import { gameNow } from "./clock";
import { spanD } from "./rules";
import type { Court } from "./law";
import { cr, possessive } from "./text";
import { shuffled, diceFrom } from "./seeded";
import type { LandingMark } from "./landing";
import { writeGame } from "./store";
import { baseSearched } from "./scan";
import { landingsSearched } from "./sitejobs";
import { booked } from "./books";
import { atStarport } from "./bases";
import { shadowFrom } from "./shadow";
import { escortArrives, rejoinHer, withoutFault } from "./escort";

/**
 * Background work at the belt (`at`, `body`) held back by work at its field: a new field ends the old one's sites, so
 * it waits while the ship mines one, scans the field, or travels to a site (the review, 10 December 2026: ending
 * mid-mining lost the site's panel and its name in the log, a scan ending later brought the old sites back, and a trip
 * arrived at a site that was gone).
 */
function heldByWork(g: GameState, at: string, body: string): boolean {
  const here = (a: string, b: string) => a === at && b === body;
  return (g.ship.busy?.tasks ?? []).some((k) => (k.prospect?.kind === "mine" && here(k.prospect.at, k.prospect.body))
      || (k.prospect?.kind === "scan" && here(k.prospect.scan.at, k.prospect.scan.body)))
    || (!!g.ship.trip?.to.rock && g.at === at && g.ship.trip.to.body === body);
}

/**
 * Background work ended by now: its results on the ship, its log line kept and on the HUD (added to what is there); null
 * if none has ended. A new field waits for work at the old one to end (heldByWork).
 */
export function backgroundDone(g: GameState): GameState | null {
  const jobs = g.ship.background ?? [];
  if (!jobs.length) return null;
  const at = now(g), t = clockHours(at);
  const done = jobs.filter((j) => j.until <= t + 1e-6 && !(j.prospect?.kind === "field" && heldByWork(g, j.prospect.at, j.prospect.body)));
  if (!done.length) return null;
  const rest = jobs.filter((j) => !done.includes(j));
  const lines = done.filter((j) => j.log).map((j) => j.log!);
  const pa = prospectAfter(g.ship, done.map((j) => ({ label: j.label, startH: 0, hours: 0, ...(j.prospect ? { prospect: j.prospect } : {}) })), at.date, g.at, SHIP.hullPoints);
  const { background: _jobs, ...ship } = g.ship;
  const s: GameState = { ...g, ship: { ...ship, ...(pa?.ship ?? {}), ...(rest.length ? { background: rest } : {}),
    log: logWith(g.ship.log, ...(pa?.log ?? []), ...lines.map((l) => `${at.date} ${l}`)) } };
  return withHud(s, [...done.filter((j) => j.hud && j.log).map((j) => j.log!), ...(pa?.hud ?? [])]);
}

/** The hold less what the law seized: by good and where it was stowed. */
export function seized(hold: Lot[], seize: readonly string[] | undefined): Lot[] {
  const s = new Set(seize ?? []);
  return s.size ? hold.filter((l) => !(l.kind === "goods" && s.has(`${l.d66}|${l.hidden ?? "hold"}`))) : hold;
}

/**
 * An encounter that needs the captain (a hail, a fight, a distress call, a find) stops any mining at its hour (the
 * user's, 14 December 2026, design question 8: the work had run on to its planned end, the encounter forgotten). The
 * ore dug so far goes into the hold first, where pirates can take it, as the Stop button would put it; the mining's lines
 * go below the encounter's in the log, as they came before it. The captain sets the drills going again. `before`: the
 * game before the encounter, `g` with it.
 */
export function miningStopped(before: GameState, g: GameState): GameState {
  const k = (g.ship.busy?.tasks ?? []).find((t) => t.prospect?.kind === "mine");
  if (!k) return g;
  const ended = endTaskNow(g, "mine", () => "");
  const done = settled(ended);
  if (!done) return ended;
  const old = new Set(before.ship.log ?? []), mid = new Set(g.ship.log ?? []);
  const met = (g.ship.log ?? []).filter((l) => !old.has(l)), metSet = new Set(met);
  const log = done.ship.log ?? [];
  const mined = log.filter((l) => !mid.has(l)), rest = log.filter((l) => mid.has(l) && !metSet.has(l));
  return { ...done, ship: { ...done.ship, log: logWith(inDateOrder(rest, mined), ...met) } };
}

/**
 * The ship's scans with those of finished tasks recorded (dated `date`), the latest of each world kept, any hidden
 * corsair base they found (corsair.ts), and ships scanned: none if none finished.
 */
function scansAfter(ship: ShipState, done: readonly Task[], date: string): Pick<ShipState, "scans" | "corsairs" | "scanned"> {
  // Ships scanned (sensing.ts scanShip).
  const ships = done.flatMap((k) => (k.shipScan ? [k.shipScan] : [])), seen = ship.scanned ?? [];
  const scanned = ships.length ? { scanned: [...ships, ...seen.filter((s) => !ships.some((x) => x.id === s.id))].slice(0, 40) } : {};
  // A world searched well enough for a hidden base stays searched, whatever a later scan makes of it.
  const was = (seed: string) => (ship.scans ?? []).find((s) => s.seed === seed);
  const now = done.filter((k) => k.scan).map((k) => {
    // A scan made again that fails leaves the one before it standing while that still holds (28 days, scan.ts
    // SCAN_DAYS): scanning again for a closer look (the user's, 6 December 2026) can't lose the settlements.
    const prev = was(k.scan!.seed);
    if (!k.scan!.ok && prev?.ok && dayOf(date) - dayOf(prev.date) <= 28) return prev;
    const deep = !!k.scan!.deep || baseSearched(prev);
    return { seed: k.scan!.seed, date, ok: k.scan!.ok, ...(k.scan!.deep !== undefined || deep ? { deep } : {}) };
  });
  if (!now.length) return scanned;
  const found = done.flatMap((k) => (k.scan?.base ? [{ ...k.scan.base, date }] : []))
    .filter((b) => !(ship.corsairs ?? []).some((c) => c.at === b.at && c.seed === b.seed));
  const ruins = done.flatMap((k) => (k.scan?.ruin ? [{ ...k.scan.ruin, date }] : [])).filter((r) => !(ship.ruins ?? []).some((x) => x.id === r.id));
  return { ...scanned, ...(ruins.length ? { ruins: [...(ship.ruins ?? []), ...ruins] } : {}), scans: [...now, ...(ship.scans ?? []).filter((s) => !now.some((x) => x.seed === s.seed))].slice(0, 200),
    ...(found.length ? { corsairs: [...(ship.corsairs ?? []), ...found] } : {}) };
}

/**
 * The last hour nothing more is looked for in (encounters.ts): she was in Jump Space, or in port, until `g`'s clock.
 * Without it the three days before were rolled on arriving, and hunters at 4% an hour found her 95% of the time (the
 * second outlaw run).
 */
const searchedTo = (g: GameState): number => Math.floor(clockHours(g));

/**
 * Set out on a trip. Work that can be finished on the way (plotting, a belt's scan) is:
 * its results land now, its log line says it was finished on the way, and the
 * clock first moves on by the time it had run.
 */
export function setOff(g: GameState, trip0: Trip): GameState {
  const trip = paced(trip0);
  const b = g.ship.busy;
  // Leaving port, nobody has been looking for her in space meanwhile.
  const out = isBerthed(g.ship.loc);
  if (!b) return { ...g, ship: { ...g.ship, trip, ...(out ? { encounterHour: searchedTo(now(g)) } : {}) } };
  const ran = Math.min(busyHours(b), tasksEnd(b));
  const moved = later(g, ran);
  const plot = [...b.tasks].reverse().find((k) => k.plot)?.plot;
  const { busy: _done, ...ship } = moved.ship;
  // A belt's scan is done on the way too, like a world's: its sites recorded, as its log line says (the review, 10
  // December 2026: they were logged and lost).
  const pa = prospectAfter(ship, b.tasks.filter((k) => k.prospect?.kind === "scan"), moved.date, g.at, SHIP.hullPoints);
  const hud = [...hudOf(b.tasks), ...(pa?.hud ?? [])], away: GameState = { ...moved, ship: { ...ship, ...(pa?.ship ?? {}), ...(plot ? { plot } : {}), ...scansAfter(ship, b.tasks, moved.date), trip, ...(out ? { encounterHour: searchedTo(moved) } : {}),
    ...paidFor(ship, b.tasks, moved.date),
    log: inDateOrder([...(pa?.log ?? []), ...(g.ship.log ?? [])], b.tasks.filter((k) => k.log).map((k) => doneOn(k.startH + k.hours > ran ? k.log!.replace(/\.$/, "; finished on the way.") : k.log!, moved.date))) } };
  return hud.length ? withHud(away, hud, true) : away;
}

/**
 * Swap the trip under way for another (travel.ts changeCourse): the clock
 * first moves on by the time flown so far, with the fuel burnt meanwhile.
 */
export function newCourse(g: GameState, trip: Trip, pace = true): GameState {
  const t = g.ship.trip;
  const moved = t ? later(g, t.hours * progress(t)) : g;
  return { ...moved, ship: { ...(t && !trip.liftoff ? liftoffSettled(moved.ship, t, moved.date) : moved.ship), trip: pace ? paced(trip) : trip } };
}

/**
 * The next part of a chase, `trip` given the hour it starts at: begun from the clock as it stands, any scan under way
 * running on beside it. Set off as for a new trip, the clock ran on between working out her course and joining it
 * (playtest, 17 December 2026: 28,000 km out of station after a Detailed scan).
 */
export function flyOn(g: GameState, trip: (hour: number) => Trip): GameState {
  const b = g.ship.busy, { busy: _b, idleSince: _i, ...ship } = now(g).ship, at: GameState = { ...now(g), ship };
  return { ...at, ship: { ...ship, ...(b ? { busy: fromNow(b) } : {}), trip: paced(trip(clockHours(at))) } };
}

/**
 * A manoeuvre as it starts: fast-forwarded at once with the Fast-forward manoeuvres setting on, else in real time.
 * Keeping station beside a ship (an escort trip without a closing leg) is a day of holding, not a manoeuvre: never.
 */
function paced(trip: Trip): Trip {
  const s = readSettings();
  if ((!s.fastManoeuvres && !s.fastMode) || (trip.escort && !trip.escort.off1)) return trip;
  return fastForwardTrip(trip) ?? trip;
}

/** A trip that has finished playing, settled: the ship at its destination and the clock moved on. */
export function settled(g: GameState): GameState | null {
  const s = settle(g);
  if (!s || !idle(s) || s.ship.idleSince !== undefined) return s;
  // Idle from when the trip, jump or tasks ended, not from now: settled late (the app closed meanwhile), the real time
  // between went missing, and pay days and the like didn't come round (clockUp moves the clock on from here).
  const j = g.ship.jump, t = g.ship.trip, b = g.ship.busy;
  const busyEnd = (bb: Busy) => {
    const end = tasksEnd(bb);
    if (bb.ffUntil === undefined || end <= bb.ffUntil) return bb.originReal + ((end - bb.originH) / bb.rate) * 3_600_000;
    return bb.originReal + ((bb.ffUntil - bb.originH) / bb.rate) * 3_600_000 + (end - bb.ffUntil) * 3_600_000;
  };
  const ended = j ? j.realStart + j.realMs : t ? t.realStart + t.realMs : b ? busyEnd(b) : undefined;
  return ended === undefined || !Number.isFinite(ended) ? s : { ...s, ship: { ...s.ship, idleSince: Math.min(gameNow(), ended) } };
}

/** What the HUD says of work done, where it says anything. */
const hudOf = (done: readonly Task[]): HudLine[] => done.filter((k) => k.hud && k.log).map((k) => alertIf(k.alert || (k.condition ?? 0) < 0, k.log!));

function settle(g: GameState): GameState | null {
  const j = g.ship.jump;
  if (j) {
    if (jumpProgress(j) < 1) return null;
    // Out of jump space, wherever the rolls put the ship. The clock moves on first, so the week's
    // fuel burn and refining are kept (taking the ship from before it would undo them).
    const moved = later(g, j.hours);
    // A ship we had targeted (chase.ts) was in the system we left: she goes from our list with it.
    // A new visit: the port police check her again (lawSeen), she may be inspected again (inspected), and a corsair base here has nothing against her yet (baseRoused).
    const { jump: _done, target: _t, chase: _c, lawSeen: _seen, inspected: _inspected, baseRoused: _base, ...ship } = moved.ship;
    const a = j.arrival;
    // Arrivals kept (the last 40), for skipping on debts (mortgage.ts); found by the bank's tracers, they know where she is.
    const arrivals = [{ at: a.at, date: moved.date, hour: moved.hour }, ...(ship.arrivals ?? [])].slice(0, 40);
    const found = a.hunted ? { hunted: { at: a.at, date: moved.date }, skip: { ...(ship.skip ?? { from: g.at, name: SHIP.name }), found: a.at } } : {};
    // A dangerous cargo from before they were named: on 2D of 2 in a jump it does the hull 1D damage, seeded by the jump. The rest: hazards.ts.
    const hazard = ship.hold.some((l) => l.kind === "freight" && l.dangerous && !l.hazard) ? jumpHazard(j.seed) : 0;
    const hazardLine = hazard ? `The dangerous cargo broke loose in jump: ${hullLoss(hazard)}.` : "";
    const log0 = a.hunted ? [`${moved.date} The bank's tracers have found the ship at this system: berthing at any starport here, she will be repossessed.`, ...(ship.log ?? [])] : (ship.log ?? []);
    const { shocks } = shaken(ship, ship.hold, "jump");
    return escortArrives(withHud({
      ...moved, at: a.at,
      // Work carried through the jump, or begun in it: what it had of the week is in the date already.
      ship: { ...ship, ...(ship.busy ? { busy: fromNow(ship.busy, j.hours * (1 - jumpProgress(j, ship.busy.originReal))) } : {}), ...found, arrivals, cameIn: moved.date, encounterHour: searchedTo(moved), loc: a.loc, lastJump: { outcome: a.outcome, summary: a.summary, checks: a.checks }, ...(shocks ? { shocks } : {}),
        ...(hazard ? { condition: Math.max(0, ship.condition - hazard / SHIP.hullPoints) } : {}),
        // The jump in the log too, not only on the HUD (the user's playtest, 14 December 2026: plotted, then nothing
        // until the landing at the far end).
        log: logWith(log0, ...(hazard ? [`${moved.date} ${hazardLine}`] : []), `${moved.date} ${a.summary}`) },
    }, [a.summary, ...a.checks, ...(hazardLine ? [{ alert: hazardLine }] : []), ...(a.hunted ? ["The bank's tracers have found us here: berth at a starport in this system and the ship is repossessed."] : [])], true));
  }
  const b = g.ship.busy;
  // A trip with tasks begun on the way (a detailed scan): the trip settles when it ends, whatever the tasks are doing
  // (a 50-minute scan held a 20-second docking at 100% for 50 minutes, the fast-forward doing nothing).
  const tripOver = !!g.ship.trip && progress(g.ship.trip) >= 1;
  if (b && !tripOver) {
    // Tasks that have ended: their fuel goes in the tanks. When the last ends, the clock moves on.
    const h = busyHours(b);
    const done = b.tasks.filter((k) => k.startH + k.hours <= h);
    if (!done.length) return null;
    const sum = (f: (k: Task) => number | undefined) => done.reduce((s, k) => s + (f(k) ?? 0), 0);
    const rest = b.tasks.filter((k) => !done.includes(k));
    // When the last is done the clock moves on, burning the plant's fuel; the results land after that. Done during a
    // trip, the trip's own time covers it: the clock moves when the trip settles (counted here too, it moved twice).
    const at = rest.length || g.ship.trip ? g : later(g, tasksEnd(b));
    // The day the last of them ended, for the log: with more still to do, or a trip under way, the stored date is the day it all began.
    // Counted back from now, as the tasks' clock may have begun well into a trip.
    const when = rest.length || g.ship.trip ? later(now(g), Math.min(0, Math.max(...done.map((k) => k.startH + k.hours)) - h)).date : at.date;
    const fixed = new Set([...done.map((k) => k.fixFault), ...done.flatMap((k) => k.fixFaults ?? [])].filter(Boolean));
    const plot = [...done].reverse().find((k) => k.plot)?.plot;
    // A search on arrival over: what it found, and any seizure and case for the court.
    const found = done.flatMap((k) => k.found?.log ?? []), seize = done.flatMap((k) => k.found?.seize ?? []);
    // A routine inspection that found something (trade/inspection.ts): seized now, the case heard once they have been through the whole ship.
    const more = done.find((k) => k.found?.court && k.found.more)?.found;
    const court = done.find((k) => k.found?.court && !k.found.more)?.found?.court;
    const searchOn = (s: GameState): GameState => (more ? addTask(s, { kind: "customs", label: THOROUGH, hours: more.more!, found: { log: [caseLine(more.court!)], court: more.court! } }) : s);
    const results: Partial<ShipState> = {
      fuel: Math.min(SHIP.fuelCapacity, at.ship.fuel + sum((k) => k.fuel)),
      unrefined: Math.max(0, (at.ship.unrefined ?? 0) + sum((k) => k.unrefined)),
      spares: Math.max(0, Math.round((g.ship.spares + sum((k) => k.spares)) * 10) / 10),
      condition: Math.min(1, g.ship.condition + sum((k) => k.condition)),
      ...paidFor(g.ship, done, when),
      faults: (g.ship.faults ?? []).filter((f) => !fixed.has(f.id)),
      log: inDateOrder([...found.map((l) => `${when} ${l}`).reverse(), ...(g.ship.log ?? [])], done.filter((k) => k.log).map((k) => doneOn(k.log!, when))),
      ...(court ? { court } : {}),
      ...(seize.length ? { hold: seized(g.ship.hold, seize) } : {}),
      ...(plot ? { plot } : {}),
      ...scansAfter(g.ship, done, when),
      ...(done.some((k) => k.kind === "dig") ? { stuck: false } : {}),
      ...heardAfter(g.ship, done),
      ...markAfter(g.ship.mark, done),
      ...missionAfter(g.ship, done, when),
    };
    // The crew's own work (a repair, a skim) done: its outcome on the HUD, in place of the last action's.
    // Prospecting done (prospect.ts): a belt's sites, a survey, the ore mined and what went wrong.
    const pa = prospectAfter({ ...g.ship, ...results } as ShipState, done, when, g.at, SHIP.hullPoints);
    Object.assign(results, landingsSearched({ ...g.ship, ...results } as ShipState, done));
    if (done.some((k) => k.kind === "skim")) Object.assign(results, { shocks: shaken(g.ship, g.ship.hold, "skim").shocks });
    if (pa) Object.assign(results, pa.ship, { log: logWith(results.log, ...pa.log) });
    const hudDone: HudLine[] = [...hudOf(done), ...done.flatMap((k) => (k.heard?.hud ? [k.heard.hud] : [])), ...found, ...(pa?.hud ?? [])];
    const shown = (s: GameState) => (hudDone.length ? withHud(s, hudDone, true) : s);
    if (rest.length) return searchOn(shown({ ...g, ship: { ...g.ship, ...results, busy: { ...b, tasks: rest } } }));
    const { busy: _done, ...ship } = at.ship;
    return searchOn(shown({ ...at, ship: { ...ship, ...results } }));
  }
  const t = g.ship.trip;
  if (!t || progress(t) < 1) return null;
  // The clock first, then the ship as it is after it (the trip's fuel burn and refining kept).
  const moved = later(g, t.hours);
  // Docked or landed, we have given up on any ship we had targeted (chase.ts): she leaves our list.
  const berthing = isBerthed(t.to);
  const { trip: _done, ...ship0 } = berthing ? (({ target: _t, chase: _c, ...rest }) => rest)(moved.ship) : moved.ship;
  // Tasks begun on the way, still running: their clock counted from now, as the trip's time is in the date already
  // (the hours they ran during the trip would otherwise move the clock again when they end).
  const ship1 = ship0.busy ? { ...ship0, busy: fromNow(ship0.busy) } : ship0;
  // Making port with something out of a ruin aboard: somebody takes an interest (shadow.ts).
  const ship: ShipState = berthing && atStarport(t.to) ? { ...ship1, shadow: shadowFrom(moved) } : ship1;
  // A landing's Pilot check: logged, and a failure has knocked the hull about.
  const w = t.wild, lost = t.damage ? hullLoss(t.damage) : "";
  const checkLine = !t.check ? "" : w ? `Landing: ${t.check}. 2D + Effect ${w.result} on the Wilderness Landing table: ${w.text}${lost ? `, ${lost}` : ""}${w.tilt ? ` (DM-${w.tilt} to lift off)` : ""}.`
    : `${t.docking ? "Docking" : t.liftoff ? "Lift-off" : "Landing"}: ${t.check}${t.damage ? `; ${t.liftoff ? "a scraping lift-off" : "a hard landing"}, ${lost}` : t.docking && /failure/.test(t.check) ? "; a missed approach, half an hour lost" : ""}.`;
  let log = t.check ? logWith(ship.log, `${moved.date} ${checkLine}`) : ship.log;
  if (t.tcLog) log = logWith(log, `${moved.date} ${t.tcLog}`);
  // A corsair base's toll, from a ship it dislikes (corsairstanding.ts).
  const toll = Math.min(t.toll ?? 0, Math.max(0, ship.credits));
  if (toll) log = logWith(log, `${moved.date} The corsairs, who dislike us, took a ${cr(toll)} toll to let us land.`);
  // The law on arrival (trade/contraband.ts): checked, searched, and anything found seized for the court.
  if (t.law) log = logWith(log, ...t.law.log.map((l) => `${moved.date} ${l}`).reverse());
  // What a search finds waits for its end (the search's or customs' task, below); with neither, it is known now.
  const searching = !!t.law?.searchHours || !!t.customs;
  const found = t.law && (t.law.after?.length || t.law.court) ? { log: t.law.after ?? [], ...(t.law.court ? { court: t.law.court } : {}), ...(t.law.seize?.length ? { seize: t.law.seize } : {}) } : undefined;
  const known = found && !searching ? found : undefined;
  if (known) log = logWith(log, ...known.log.map((l) => `${moved.date} ${l}`).reverse());
  const hold = seized(ship.hold, known?.seize);
  const condition = t.damage ? Math.max(0, ship.condition - t.damage / SHIP.hullPoints) : ship.condition;
  // Lifting off leaves any tilt behind; a wild landing may leave her tilted, stuck, and the crew hurt (landing.ts).
  const { tilt: _tilt, stuck: _stuck, ...rest } = ship;
  const ground = t.to.mode === "landed" ? { ...(w?.tilt ? { tilt: w.tilt } : {}), ...(w?.stuck ? { stuck: true } : {}),
    ...(w?.hurtDice ? { hurt: { dice: w.hurtDice, how: `in the landing (${w.text})` } } : {}) } : {};
  // A hard landing, or a crash, shakes what is in the hold (hazards.ts).
  const jolt = t.docking || t.liftoff ? null : w?.stuck ? "crash" : w?.hurtDice || t.damage ? "hard" : null, { shocks } = jolt ? shaken(ship, ship.hold, jolt) : ship;
  let arrived: GameState = rejoinHer({ ...moved, ship: { ...rest, ...ground, ...(shocks ? { shocks } : {}), loc: t.to, cameIn: moved.date, condition, log, hold, ...(known?.court ? { court: known.court } : {}),
    ...(toll ? { credits: ship.credits - toll, books: booked(ship, "berthing", -toll) } : {}),
    ...(t.lawDue ? { lawDue: t.lawDue } : {}) } });
  // On the HUD, in place of the last action's: the landing's Pilot check, and the law's checks on arrival.
  arrived = withHud(arrived, [
    ...(t.check ? [alertIf(t.damage, checkLine)] : []),
    ...(t.law?.log ?? []),
    ...(known?.log ?? []),
  ], true);
  const pending = found && searching ? { found } : {};
  if (t.law?.searchHours) arrived = addTask(arrived, { kind: "police", label: POLICE_SEARCH, hours: t.law.searchHours, ...pending });
  // Customs inspect the ship once it is in: the ship can't leave until they are done, and nothing comes off her (underInspection).
  // Their 1 + 1D hours seeded by the trip: both windows settle it (watchTrips), and an unseeded roll had them write
  // different times, the HUD and the hold on the ship flipping between them.
  return t.customs ? addTask(arrived, { kind: "customs", label: CUSTOMS, hours: 1 + spanD(1, seededUnit(t.realStart / 1000)), ...(t.law?.searchHours ? {} : pending) }) : arrived;
}

/** A case to be heard once a search is over. */
export const caseLine = (c: Court): string => `They finished with the ship: the case over ${c.what} goes before ${possessive(c.where)} court.`;

/**
 * The law on arriving at a starport (contraband.ts lawArrives), rolled once she is in: its lines in the log and on the
 * HUD; what a search finds is known when it is over (the police search's task, or customs' already aboard), else at once.
 */
export function withArrivalLaw(g: GameState, law: NonNullable<Trip["law"]>): GameState {
  const customs = (g.ship.busy?.tasks ?? []).find((k) => k.kind === "customs");
  const searching = !!law.searchHours || !!law.customsHours || !!customs;
  const found = law.after?.length || law.court ? { log: law.after ?? [], ...(law.court ? { court: law.court } : {}), ...(law.seize?.length ? { seize: law.seize } : {}), ...(law.more ? { more: law.more } : {}) } : undefined;
  const now = found && !searching ? found : undefined;
  const lines = [...law.log, ...(now?.log ?? [])];
  let out: GameState = { ...g, ship: { ...g.ship, hold: seized(g.ship.hold, now?.seize), ...(now?.court ? { court: now.court } : {}),
    log: loggedInOrder(g, ...lines) } };
  if (lines.length) out = withHud(out, lines);
  if (!searching || (!found && !law.by)) return out;
  const told = { ...(found ? { found } : {}), ...(law.by ? { search: law.by } : {}) };
  if (law.searchHours) return addTask(out, { kind: "police", label: POLICE_SEARCH, hours: law.searchHours, ...told });
  if (law.customsHours) return addTask(out, { kind: "customs", label: law.whole ? THOROUGH : CUSTOMS, hours: law.customsHours, ...told });
  // Customs already aboard: what they find is known when they are done.
  const b = out.ship.busy!;
  return { ...out, ship: { ...out.ship, busy: { ...b, tasks: b.tasks.map((k) => (k === customs ? { ...k, ...told } : k)) } } };
}

/** A dangerous cargo in jump (patrons.ts): 1D hull points on 2D of 2, else 0; seeded by the jump's own seed. */
function jumpHazard(seed: number): number {
  const { d6 } = diceFrom(seededUnit(seed));
  return d6() + d6() === 2 ? d6() : 0;
}

/** A run of numbers from 0 to 1 from a seed that is a number from 0 to 1 itself, or a time: the same seed, the same run. */
const seededUnit = (seed: number): (() => number) => shuffled(Math.floor(seed * 1_000_003));

/** Asking round done (patrons.ts): the rumour heard (newest first; patrons.ts rumoursKept) and the patron met. */
function heardAfter(ship: ShipState, done: readonly Task[]): Partial<ShipState> {
  const rumours = done.flatMap((k) => (k.heard?.rumour ? [k.heard.rumour] : []));
  // Each patron's id unique: takeJob finds the job by it, so two alike would take one job with the other's terms.
  const ids = new Set((ship.patrons ?? []).map((p) => p.id));
  const patrons = done.flatMap((k) => [k.heard?.patron, k.heard?.also].filter((p) => !!p)).map((p) => {
    let id = p.id;
    for (let n = 2; ids.has(id); n++) id = `${p.id}#${n}`;
    ids.add(id);
    return id === p.id ? p : { ...p, id };
  });
  return { ...(rumours.length ? { rumours: rumoursKept([...rumours, ...(ship.rumours ?? [])]) } : {}),
    ...(patrons.length ? { patrons: [...(ship.patrons ?? []), ...patrons] } : {}) };
}

/** Work paid for now it is done (tasks.ts paidWhenDone). */
function paidFor(ship: ShipState, done: readonly Task[], when: string): Partial<ShipState> {
  const paid = done.flatMap((k) => (k.pays ? [k.pays] : []));
  if (!paid.length) return {};
  const after = paid.reduce<ShipState>((s, p) => ({ ...s, credits: s.credits + p.cr, books: booked(s, p.kind, p.cr, undefined, when) }), ship);
  return { credits: after.credits, books: after.books };
}

/**
 * Missions' tasks done (missionplay.ts): a sweep's search as it now stands (and a wreck to work), a fault of hers mended,
 * a Scout job's work there (scoutjobs.ts), dated `when`.
 */
function missionAfter(ship: ShipState, done: readonly Task[], when: string): Partial<ShipState> {
  const sweeps = done.filter((k) => k.sweep), fixes = done.filter((k) => k.herFix), worked = new Set(done.flatMap((k) => (k.worked ? [k.worked.job] : [])));
  if (!sweeps.length && !fixes.length && !worked.size) return {};
  // What a crew goal says once her crew are found dead.
  const NONE_LEFT = ": none is left alive";
  const patrons = (ship.patrons ?? []).map((p) => {
    let q = p;
    for (const k of sweeps) if (k.sweep!.job === p.id) {
      const now = q.mission.rescue?.rival, was = k.sweep!.rescue;
      // A rival warned or driven off while the sweep ran stays so: the sweep has her as she was when it began.
      const r = was.rival && now ? { ...was, rival: { ...was.rival, ...(now.gone ? { gone: now.gone } : {}), ...(now.deaf ? { deaf: now.deaf } : {}), ...(now.sprung ? { sprung: now.sprung } : {}) } } : was;
      const dead = r.find === "wreck" || (r.find !== "bait" && !!r.found?.dead) || (r.stripped && r.rival?.kind === "pirate");
      // Her crew found dead: the goal says so, rather than asking for them still (the corners run).
      const goals = dead ? q.mission.goals?.map((x) => (x.id === "crew" && !x.done && !x.text.endsWith(NONE_LEFT) ? { ...x, text: `${x.text}${NONE_LEFT}` } : x)) : q.mission.goals;
      q = { ...q, mission: { ...q.mission, ...(goals ? { goals } : {}), rescue: r } };
    }
    for (const k of fixes) if (k.herFix!.job === p.id) q = withoutFault(q, k.herFix!.fault);
    if (worked.has(p.id)) q = { ...q, worked: when };
    return q;
  });
  const event = !ship.event ? sweeps.find((k) => k.sweep!.event)?.sweep!.event : undefined;
  return { patrons, ...(event ? { event } : {}) };
}

/** A landing site search done (landing.ts): what it found, on the mark it was made round (if that is still the mark). */
function markAfter(mark: LandingMark | undefined, done: readonly Task[]): Partial<ShipState> {
  const s = [...done].reverse().find((k) => k.siteSearch)?.siteSearch;
  if (!mark || !s || mark.x !== s.x || mark.y !== s.y) return {};
  const { site: _s, none: _n, ...m } = mark;
  return { mark: { ...m, searches: (mark.searches ?? 0) + 1, ...(s.far ? { site: s.far } : { none: s.none ?? "no safe site" }) } };
}

/**
 * While a trip is under way: call `tick` a few times a second, and settle the
 * trip when it ends. Both windows run this. The terminal's tick finds what happens on the way (tick.ts outThere), so it
 * is called once more before the trip is settled: in Fast mode a trip is over between two ticks, and everything on the
 * way was passed by (playtest, 16 December 2026: a mission's target came and went in one wait). The bridge, whose tick
 * finds nothing, leaves the settling to the terminal for `grace` ms.
 */
export function watchTrips(get: () => GameState | null, tick: (g: GameState) => void, grace = 0): void {
  let lastIdleTick = 0, over: GameState | null = null, overAt = 0;
  setInterval(() => {
    const g = get();
    if (!g || g.ship.pausedAt !== undefined) return;
    // Background work ended (prospecting for a field): whatever else is under way, idle or not.
    const bg = backgroundDone(g);
    if (bg) { writeGame(bg); return; }
    if (idle(g)) {
      // The idle clock: shown ticking once a second; kept (written) once a game hour has passed,
      // so pay days and the like come round. A state from before the clock ran gets it started.
      if (g.ship.idleSince === undefined || gameNow() - g.ship.idleSince > 3_600_000) { writeGame(g); return; }
      if (gameNow() - lastIdleTick > 1000) { lastIdleTick = gameNow(); tick(g); }
      return;
    }
    // Fast mode: anything put back to its own pace (an encounter stopping a fast-forward, a fight's end) is
    // fast-forwarded again, so nothing is ever waited for.
    const fast = fastAgain(g);
    if (fast) { writeGame(fast); return; }
    if (!settled(g)) { tick(g); return; }
    if (over !== g) { over = g; overAt = performance.now(); }
    tick(g);
    // Stopped short by something on the way: not over after all.
    const still = get();
    if (still !== g || performance.now() - overAt < grace) return;
    const done = settled(g);
    if (done) writeGame(done);
  }, 200);
}
