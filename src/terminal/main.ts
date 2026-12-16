import { booked, BOOK_KINDS, type BookKind } from "../shared/game";
import { LOG_CAP, LOG_KEEP, archivedLog, searchArchive } from "../shared/logarchive";
import { chance as chance2D, handOf, handDMs, nobody, UNTRAINED, untrainedDM, untrainedText, jackOf, bookStats, augmentedSkill } from "../shared/skills";
import { type Prize, marqueNow, marqueHere, marqueHand, applyForMarque, marqueAnswer, oldMarqueAsk, coverOf, coverText, prizeBar, prizeCrewFrom, takePrize, crewFind, prizeCourtHere, prizeAward, prizeWorth, condemnPrize, cargoBase, powerName, powers, standingDM, MARQUE_FEE, PRIZE_SHARE, type PrizeOffer } from "../shared/marque";
import { STATIONS, station, SISTER_APPS, type SisterApp, type StationId } from "../shared/stations";
import { fetchGameSectors, galaxyHome, rehomeGalaxy, joinKeptSectors, forgetFetchedSectors, refreshFetchedSectors, GALAXY_REV_KEY, unpublishedOf, replaceableSectors, ownSectors, sourceSectorOf, replaceSector } from "../shared/universe";
import { loadUniverse, parsecs, subsectorOfWorld, systemOfWorld, fromText, universeFrom, subsectorKey, subsectorChoices, storeUniverse, pickUniverse, UNIVERSE_REV_KEY, type Universe, type World } from "../shared/universe";
import { DESIGNS, readShipChoice, writeShipChoice, shipOf, SHIP_KEY, hullAir, hullAirDMs } from "../shared/ship";
import { parseImperialDate } from "@planethex/traveller";
import { charGenFiles } from "../shared/chargen-export";
import { termsDue, termsOf, ageNow, ageingRolls, termPension, ownAnagathics, defaultPlan, tablesFor, serveTerm, termEnds, aimOptions, aimedPlan, skillLevel, CAREER_CHOICES, SKILL_CHOICES, LOSE_ORDERS, ANAGATHICS_CR, DOSES_A_TERM, DOSE_CR, AGEING_FROM, TERM_DAYS, type TermPlan, type AnagathicsPay } from "../shared/ageing";
import { writeGame, onGame, later, whenOf, watchTrips, startJump, jumpProgress, startState, newGame, saveGameText, loadGameText, savedHome, readGame, GAME_KEY, defaultStart, startLoc, beginGame, sectorMissing, SHIP, type GameState } from "../shared/game";
import { maintState, payMaintenance, overhaul, overhaulNotice, hasShipyard, rollPoorMaintenance, autoPayMaintenance, jumpDriveWorks, repairsAt, powerNow, jumpPowerNeed, jumpPowerShort, applyFaults, repairerFor, repairerText, repairDM, repair, repairHull, hullTeam, hullHours, hullLost, buySpares, sellSpares, chance, SPARES_PRICE, SPARES_RESALE, replaceAtYard, replacePrice, replaceDays, repairChance, yardRepairQuote, yardRepair, hoursText, sparesFree } from "../shared/upkeep";
import { roundRing, clearOf, clearFrom, clearSpot, nearestBody, clearHere, shadowDepth, positionOf, tripHours, describe, destination, manoeuvre, bodyAt, samePlace, startTrip, changeCourse, progress, tripPosition, tripVelocity, pathTrip, pathState, escortState, shipPlace, heldInShadow, LOCAL_KM, ORBIT_KM, type Location, type Path, type Trip } from "../shared/travel";
import { CHASE_RANGE_KM, CLOSE_KM, intercept, trackOf, closeHours, nervousHail, undockedTarget, type Target, type Chase } from "../shared/chase";
import { trackEnd, trackState, type Vec } from "../shared/track";
import { lurk, LURKING } from "../shared/lurk";
import { gameNow } from "../shared/clock";
import { bodyByKey, isStation, portOf } from "../shared/bodies";
import { atBaseStation, atStarport, baseAccess, baseWorkDM, basesAt, bodiesFor, dockedBase, navalHospital, stationHere, SURPLUS_PRICE } from "../shared/bases";
import { seatsFor, rollFor, roleStation, FILL_ORDER, type SeatId } from "../shared/looks";
import { shipyardAt, newListing, tradeIn, buyShip, QUIRKS, stepComputer, type QuirkId, type Listing, fileListing, cannotBuild, designText, paymentFor, noTradeIn, holdWontFit, secondLoan } from "../shared/shipyard";
import { laidUpShip, type ParkedShip, secondShipTerms, buySecondShip, reclaimTerms, reclaimShip, parkedSale, noSale, sellParked, parkedUpkeep, daysLaidUp, BERTH_DAYS, LAY_UP_DAYS, deliveryTerms, orderDelivery } from "../shared/fleet";
import { maintenanceCost, lifeSupportCost, upkeepCost } from "../shared/upkeep";
import { mortgageDueNow, mortgageState, loanShip, settleIfPaid, payMortgage, payoffAmount, payOffMortgage, autoPayMortgage, MORTGAGE_PAYMENTS, surchargeAt, contractsRefused, bankPort, refinance, refinanceTerms, repossessIfDue, freshMortgage, skipping, huntCheck, DEMAND_DAYS } from "../shared/mortgage";
import { portraitOf, portraitStage } from "./portrait";
import { shipView } from "./shipview";
import { fuelOptions, fuelAt, portFuelOf, wildWater, ftu, type FuelOption } from "../shared/refuel";
import { logDate, logged, clockHours, storyOver, endText, addDays, addTask, endTaskNow, miningStopped, fastForwardNext, fastForwardTo, tasksLeft, refineRate, holdsShip, setOff, newCourse, clockUp, cancelTasks, cargoAtCost, setPaused, stopFastForward, now, berthed, withHud, inspectionBlock, laidUp, loanParked, allScannedLine, fastForwarding, baseSearched } from "../shared/game";
import { openWaitPicker } from "../shared/waituntil";
import { jumpTargets, plotJump, makeJump, jumpEngineer, jumpDMs, jumpChance } from "../shared/jumping";
import { readCrew, rollCrew, rosterOf, giveRole, takeRole, rolesOf, rolesText, standardRoles, levelFor, postStat, postStatOf, skillChips, skillStatOf, statScore, shipEquity, shareCount, withoutCopies, writeCrew, payUnsalaried, rollApplicants, fromSaved, updatedFrom, datedCrew, aboardText, poolKey, weekOf, readPool, hireDM, writePool, skillOf, applicantCount, beltersAt, BELTER, rollLeaning, leanFor, forPost, HAND_SKILLS, type CrewMember } from "../shared/crew";
import { askingRound, handSearchers, handsHere, lookForHand, withoutFound, type HandAsk } from "../shared/hands";
import { EXPERT_SKILLS, EXPERT_LEVELS, canRunExperts, expertsOwned, expertsRunning, expertOffers, buyExpert, expertDoes } from "../shared/expert";
import { payState, payCrew, autoPay, owedText, moraleDM, crewLeaves, putByPay, paidPayDays, CREW_KEY } from "../shared/payroll";
import { portAt, periodOf, atMarket, canTrade, marketOf, purchasePct, prospects, crewBroker, localBroker, dealerAt, cargoTons, buy, sell, sellAll, sellAllValue, glutDM, saleValue, resaleBlock, setLocalBroker, routesFrom, loadFreight, boardingBlock, deliver, berth, trafficControl, board, payFine, PERISHABLE, prospectAt, crewDealerAt, laneDM, LANES, expectedSpoil, spoiledPct, dump, dumpCost, inSpace, goodGuide, FREIGHT_DAYS, tipDM, type Prospect, type Route } from "../shared/trade/market";
import { pilotCheck, LANDING, DOCKING, WILD_LANDING, UNHURRIED } from "../shared/piloting";
import { skimRun } from "../shared/skimming";
import { routeLabel } from "../shared/trade/fartrader";
import { mountRangePlot } from "./rangeplot";
import { logLine } from "./logicons";
import { watchActIcons } from "./acticons";
import { mountCombat, fightLine, type CombatView } from "./combatview";
import { foeOf, type FoeId } from "../shared/combat/foes";
import { startPirates, startAttack, startTraining, combatAct, combatActions, hushCrew, hushHand, closeCombat, resumeCombat, type PirateStart, type Training } from "../shared/combat/game";
import { roleOf } from "../shared/combat/targets";
import { fightCircumstance, firedOn, lootPrize, outgunning, victimOf } from "../shared/combat/game";
import { possessive, reportAttack, piracySeverity, violenceOf, circumstanceOf, lawNow, lawIds, type Authority, beatenFalls, watchText, watchElsewhere, lawShips, LAW_TIERS, authorityOf, migrateLaw, nameDM, nameText, portLawOf, portSecurityOf, wantedLookup } from "../shared/law";
import { playerShip, marinesOnDuty, BAND_NAME, type Band } from "../shared/combat/ships";
import { siteHere, planMining, miningTask, mineBlock, beltScanRoll, beltScanOf, scanHolds, newSites, chainDM, chainText, prospectsWord, replaceDrones, CLOSE_TARGET,
  prospectRoll, newFieldArc, fieldFromArc, fieldOf, fieldLoc, fieldPlace, beltNameOf, PACES, type Site, type BeltScan, type Pace } from "../shared/prospect";
import { kitOf, sitesOnMap, fieldsOnMap, sitePilotHtml, beltPilotHtml, beltScanCheck, beltMainHtml, prospectHtml, dronesHtml, sitePlace } from "./prospectview";
import { critEffect, thrustNow, repairable, outcomeText, enemiesOf, theirShips, ammoText, defencesText, type CombatState } from "../shared/combat/engine";
import { warheadOf } from "../shared/combat/ordnance";
import { LOCATIONS, LOCATION_NAME } from "../shared/combat/ships";
import { resolveEncounters, answerDistress, salvage, salvageDM, ignoreEvent, salvageDerelict, leaveFind, derelictOf, withFind, claimFind, claimWorth, payClaims, salvageHours, asEvent, type PendingEvent } from "../shared/encounters";
import {
  lawArrives, wantedAt, navyWantedAt, navalTrafficControl, departureLaw, exiledFrom, checkChance, searchChance, compartmentsOf, stow, sentenceText, serve, hasBlackMarket, contactAt, finding, dealing, streetwise,
  briber, fixerBriber, doctorable, doctorLists, baseDoctoring, doctorAtBase, arrangePolice, arrangedAt, policeCost, bribeLawDM, DOCTORING, ARRANGING,
  fixerAt, lookForSupplier, searchParty, streetwiseOf, hireFixer, blackDealer, blackMarketOf, blackPurchasePct, blackSaleValue, buyBlack, sellBlack, blackProspects, blackProspectAt,
  isContraband, contrabandAboard, FIXER, portSupplierDM, supplierTries, supplierDM,
} from "../shared/trade/contraband";
import { trafficHour, isGone, contactsIn, contactPosition, identified, trafficOf, rangeBand, kmBetween, sensorOperator, shipName, type Contact } from "../shared/traffic";
import { PASSAGES, PASSAGE_NAME, LUGGAGE_TONS, berthsOf, stewardsOf, aboard, inBrigs, reviveChance, type Passage } from "../shared/trade/passengers";
import { paxRepText, paxRepDM, answerComplaint } from "../shared/trade/paxevents";
import { GOODS, CODE_NAMES, banOf, type Good } from "../shared/trade/tables";
import { dayOf, savedWorldOf } from "../shared/universe";
import { readSettings, writeSettings, SETTINGS_KEY, type Settings } from "../shared/settings";
import { JUMP_STYLES, paceMs } from "../shared/settings";
import { BRIDGES, COCKPIT_BELOW, LARGE_FROM, SPARE_SEATS, bridgeForShip, bridgeOf } from "../shared/bridges";
import { SHARE_CR, syncPooled, holdingOf, worth, pooledShares, crewPooledShares, crewPart, unitValue, sharesLeft, memberKey, moveFunds, stakeOf, canLeave, estateOfTheDead, rekeyMember } from "../shared/funds";
import { parseUwp } from "@planethex/planet";
import { starportOf } from "../shared/starport";
import { mountStarMap, plotCourse } from "./starmap";
import { fuelPlanFor, plotFuelledCourse, routeStopsOf, ROUTE_TARGET_KEY } from "../shared/route";
import { softwareOffers, buySoftware, softwareAboard, bandwidthUsed, worldTL, runningSoftware, setSoftwareOn, runSoftwareAt, SOFTWARE_DOES, type ForSale } from "../shared/software";
import { fitOf, moveMount, quoteRefit, orderRefit, computersFor, CAT_LABEL, MOUNT_KINDS, MOUNTS, TURRET_WEAPON_KINDS, TURRET_WEAPONS, BARBETTE_KINDS, BARBETTES, SENSOR_GRADES, SENSORS, type Fit, type RefitContext } from "../shared/refit";
import type { BarbetteWeapon, MountKind, TurretWeapon } from "@shipdesign/rules/index";
import { parse as parseDesign, serialise as serialiseDesign } from "@shipdesign/io/save";
import { sendSos, sosTick, sosTerms, sosHud, strandedWhy, powerOn, plantHoursLeft, PAX_LIFE } from "../shared/sos";
import { applyWounds, firstAid, healCrew, careFor, placesFor, surgeonFor, currentPhys, physOf, unconscious, markDead, wound } from "../shared/injury";
import { mountSystemView, frameCourse, frameShip, frameArea, type Body } from "./systemview";
import { planetDetail } from "@planethex/gen/detail";
import { uwpBreakdown } from "@planethex/gen/describe";
import { worldSettings, periodDaysOf } from "@planethex/gen/system";
import { starsLabel } from "@planethex/gen/star";
import { AU_KM, kmLabel } from "@planethex/gen/jump";
import { kmText } from "../shared/distance";
import { scanOf, sensorKinds, SENSOR_NAME } from "../shared/scan";
import { helpHtml, helpContents } from "./help";
import { aboutHtml, aboutWire } from "./about";
import { planetHtml, drawPlanetMap, planetShown, planetHere, planetSideHtml, bodiesHtml, showScans, notesOf, probeSpot, baseOf, showFoundBases, placesOf, type ScanView, type LandingView } from "./planetview";
import { hiddenBaseBody, BASE_EFFECT, atCorsairBase, scanAdds, scannedClosely, baseRumourDisproved } from "../shared/corsair";
import { landingTarget, wildLanding, siteFound, SITE_SEARCH, DIG_DAYS_DICE, TARGET_NAME, type LandingMark, type LandingTarget } from "../shared/landing";
import { d6, check, describeCheck, spanD } from "../shared/rules";
import { portFeature, portEvent, portEffects, shipyardLacking, nexusBulkDM, NEXUS_BULK_TONS, type PortEffects } from "../shared/ports";
import { patronOf, patronsNow, missionText, cannotTake, takeJob, declineJob, lapseOffers, jobsHere, lostJobs, springTrap, rumourAt, withRumour, rumourHud, patronAt, navalPatronAt, navalStanding, corsairPatronAt, workHand, workTries, workKey, workDM, OVERHEARD, WORK_TARGET, CONTACT_DAYS, TIP_DM, type Patron } from "../shared/patrons";
import { missionViews, baseMark } from "./missionview";
import { MISSION_COLOUR, jobOfContact, missionOfAttack, missionAfterFight, deliveriesHere, reportMission, lateNavyTick, springBait, springRival, running,
  startSweep, sweepBlock, takeHerCrew, takeHerCargo, crewHer, repairHer, fitToMove, besideBlock, HER_FAULT, areaCentre, inSearchArea, areaKm, uncovered, regularsHere, callBlock, spentThisMonth, callOn, regularDM, regularPay,
  missionWorlds, goalsOf, nobodyAboard, targetsArrived, salvageHer, BESIDE_KM, TOO_FAR, lostShipJob, rescuePlea, scuttleWanted, scuttleHer, reportOutlook, rivalOf, rivalWords, warnOffRival, RIVAL_COLOUR, RIVAL_FIRES, type WarnHow } from "../shared/missionplay";
import { targetAt, hourNow, areaRel } from "../shared/missions";
import { worldScan, lastScan } from "../shared/scan";
import { travelLabel, hoursToStop } from "@planethex/gen/travel";
import { S } from "./session";

/**
 * The terminal: one station at a time. On a second monitor it is its own
 * window; with one monitor the bridge shows it in an overlay (embedded=1).
 */
const params = new URLSearchParams(location.search);
const embedded = params.get("embedded") === "1";
const tabs = document.getElementById("tabs")!;
const content = document.getElementById("content")!;
/** What the universe's loading is doing (a first run fetches the sector: universe.ts), shown until it is read. */
let universeNote = "Reading the universe…";
const closeBtn = document.getElementById("close") as HTMLButtonElement;
const where = document.getElementById("where")!;
const pauseBtn = document.getElementById("pause") as HTMLButtonElement;
const togglePause = () => { if (S.game) writeGame(setPaused(S.game, S.game.ship.pausedAt === undefined)); };
pauseBtn.addEventListener("click", togglePause);
// Wait until a date and time (waituntil.ts): the picker over the terminal.
const waitBtn = document.getElementById("waituntil") as HTMLButtonElement;
waitBtn.addEventListener("click", () => openWaitPicker(document, () => S.game, (g) => { S.game = g; writeGame(g); }));
document.getElementById("shipname")!.innerHTML = `${esc(SHIP.type.toUpperCase())} <b>${esc(SHIP.name.toUpperCase())}</b>`;
// A new ship or universe, chosen in either window: start again from it.
window.addEventListener("storage", (e) => { if (e.key === SHIP_KEY || e.key === UNIVERSE_REV_KEY) location.reload(); });
// The whole galaxy grown by the bridge (universe.ts growGalaxy): the new sectors joined here in place, and the station
// drawn again if it shows the map (Astrogation) or picks places from it (Settings).
window.addEventListener("storage", (e) => {
  if (e.key !== GALAXY_REV_KEY || !S.universe) return;
  void joinKeptSectors(S.universe).then((joined) => { if (joined.length && (current === "astrogation" || current === "settings")) show(current); });
});
/** In the header, from every station: pay owed, with a button to pay it; on a line of its own under the bar (the user's). */
const payBadge = document.createElement("div");
payBadge.id = "paydue";
payBadge.hidden = true;
where.closest("header")!.append(payBadge);

let unmount: (() => void) | null = null;
/**
 * Out of sight (the pop-up closed, or the terminal's window, whose closing only hides it): the terminal still runs the
 * game's rules (watchTrips and onGame, below), but its station is taken down, so nothing is drawn (the star map and
 * the ship view draw every frame). The station is put back as it was when it is seen again.
 */
let asleep = embedded && (window.frameElement as HTMLElement | null)?.checkVisibility?.() === false;
function setAsleep(on: boolean): void {
  if (on === asleep) return;
  asleep = on;
  show(current);
}

/**
 * A fight begun, or an event waiting on the captain (a distress call, a salvage), while the terminal is out of sight: it
 * opens itself at the station that answers it, Sensors for a fight, Piloting for an event (the user's, 15 December
 * 2026). Once for each: closed again while it lasts, it stays closed.
 */
let calledFor: Tab | null = null;
function callCaptain(g: GameState): void {
  const need: Tab | null = g.ship.combat && !g.ship.combat.outcome ? "gunnery" : g.ship.event ? "piloting" : null;
  if (need === calledFor) return;
  calledFor = need;
  if (!need || !asleep) return;
  if (embedded) parent.postMessage({ openStation: need }, "*");
  else window.traveller?.openTerminal(need, true);
}
/** Called a few times a second while a trip is under way, to update the panel's countdown. */
let tickPanel: (() => void) | null = null;
/** A station, or the Settings tab. */
type Tab = StationId | "settings";
let current: Tab | null = null;

for (const s of STATIONS) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.station = s.id;
  b.style.setProperty("--c", s.colour);
  b.innerHTML = `${s.label}<span class="key">${s.key}</span>`;
  b.addEventListener("click", () => switchTo(s.id));
  tabs.append(b);
}
{
  // Settings: not a station, so the bridge view stays where it is.
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.station = "settings";
  b.className = "settings";
  b.style.setProperty("--c", "#9fb3c8");
  b.innerHTML = `Settings<span class="key">0</span>`;
  b.addEventListener("click", () => show("settings"));
  tabs.append(b);
}
// Each big action button's icon, by what it does (acticons.ts).
watchActIcons(document.body);

/** The player changed station here: show it, and turn the bridge view to its console. */
function switchTo(id: StationId): void {
  show(id);
  if (embedded) parent.postMessage({ lookAt: id }, "*");
  else window.traveller?.stationShown(id);
}

/** Whether the station being shown was just opened (not redrawn in place). */
let freshShow = true;

/**
 * Show a station. Redrawing the one already shown (after a purchase, a tick
 * of the clock) keeps where each of its panels was scrolled to.
 */
function show(id: Tab | null): void {
  freshShow = id !== current;
  // The ship picked at Piloting (on its map, or targeted) is the one picked at Sensors, and back again (the user's,
  // 14 December 2026: a ship targeted at Piloting wasn't targeted at Sensors).
  if (id === "gunnery" && current === "piloting" && S.game) {
    const tg = S.game.ship.target, pick = pilotContact ?? (tg?.at === S.game.at ? tg.id : null);
    if (pick) gunTarget = pick;
  } else if (id === "piloting" && current === "gunnery" && gunTarget) pilotContact = gunTarget;
  if (freshShow) heldMessage = null;
  const scrollers = "section, aside";
  const kept = id === current ? [...content.querySelectorAll<HTMLElement>(scrollers)].map((e) => e.scrollTop) : [];
  showStation(id);
  if (heldMessage) putMessage(heldMessage.text, heldMessage.bad);
  if (kept.length) [...content.querySelectorAll<HTMLElement>(scrollers)].forEach((e, i) => { if (kept[i]) e.scrollTop = kept[i]!; });
}

function showStation(id: Tab | null): void {
  current = id;
  tickPanel = null;
  unmount?.();
  unmount = null;
  content.className = "";
  content.innerHTML = "";
  for (const b of tabs.querySelectorAll<HTMLButtonElement>("button")) {
    b.setAttribute("aria-current", String(b.dataset.station === id));
  }
  if (asleep) return;
  if (!id) {
    content.className = "standby";
    content.textContent = "Standby · choose a station on the bridge";
    return;
  }
  if (id === "settings") {
    content.style.setProperty("--c", "#9fb3c8");
    unmount = settingsPanel();
    return;
  }
  content.style.setProperty("--c", station(id).colour);
  const ended = S.game?.ship.ended;
  if (ended) {
    content.className = "standby";
    // A court's sentence names the court; a fight, the system it was fought in (playtest: "1626's court" for a ship destroyed).
    content.innerHTML = `<div>${esc(endText(ended, (hex) => S.universe?.byHex.get(hex)?.name))}. The ship's story ends here.<br>
      <span class="m">Start a new game, or load a saved one, under Settings (0).</span></div>`;
    return;
  }
  const repo = S.game?.ship.repossessed;
  if (repo) {
    content.className = "standby";
    content.innerHTML = `<div>The bank repossessed the ship at ${esc(repo.where)} on ${repo.date}.<br>
      <span class="m">It sold for Cr${repo.sale.toLocaleString()} against Cr${repo.debt.toLocaleString()} owed. Choose another ship under Settings (0) to go on.</span></div>`;
    return;
  }
  if (S.game?.ship.jump && S.universe) {
    // Nothing to do at any station in jump space but wait.
    content.className = "standby";
    const to = S.universe.byHex.get(S.game.ship.jump.to);
    content.innerHTML = `<div>In Jump Space · emerging at ${esc(to?.name ?? S.game.ship.jump.to)}<br><span id="jumpleft"></span></div>`;
    tickPanel = () => {
      const el = content.querySelector("#jumpleft"), j = S.game?.ship.jump;
      if (el && j) el.textContent = `${Math.round(j.hours * (1 - jumpProgress(j)))} hours to go`;
    };
    tickPanel();
    return;
  }
  if (!S.universe || !S.game) {
    content.className = "standby";
    content.textContent = universeNote;
    return;
  }
  unmount = PANELS[id]();
}

// ---- The universe and where the ship is ----------------------------------

// For checking portraits while developing.
if (import.meta.env.DEV) (window as unknown as { __portrait: unknown }).__portrait = (i: number) => portraitOf(S.crew[i]!);
if (import.meta.env.DEV) (window as unknown as { __portraitStage: unknown }).__portraitStage = portraitStage;

/** Who works a station, and their skill for it, for the station's panel. */
const STATION_POST: Partial<Record<StationId, { posts: string[]; skill: string; spec?: string; label: string; stat?: Stat; also?: { skill: string; spec?: string; label: string; stat: Stat } }>> = {
  astrogation: { posts: ["astrogator", "pilot-astrogator"], skill: "Astrogation", label: "Astrogation" },
  piloting: { posts: ["pilot", "pilot-astrogator", "captain-pilot"], skill: "Pilot", spec: "spacecraft", label: "Pilot (spacecraft)" },
  comms: { posts: ["steward", "administrator", "captain"], skill: "Broker", label: "Comms" },
  // Sensors and the guns share the console: both skills shown.
  gunnery: { posts: ["gunner"], skill: "Electronics", spec: "sensors", label: "Electronics (sensors)", stat: "INT", also: { skill: "Gunner", spec: "turret", label: "Gunner (turret)", stat: "DEX" } },
  engineering: { posts: ["engineer", "astrogator-engineer"], skill: "Engineer", spec: "j-drive", label: "Engineer (j-drive)" },
};

type Stat = keyof CrewMember["dm"];
/** A characteristic's DM as postStat writes it ("INT +1"), but shown at +0 too, so the console says which counts. */
const statDM = (m: CrewMember, stat: Stat) => { const v = m.dm[stat] ?? 0; return `${stat} ${v >= 0 ? "+" : "−"}${Math.abs(v)}`; };

function atStation(id: StationId): string {
  const p = STATION_POST[id];
  if (!p) return "";
  // Whoever sits in this console's chair on the bridge (looks.ts decides, for both windows).
  const i = seatsFor(S.crew)[id];
  const m = i === undefined ? undefined : S.crew[i];
  // Anyone at a spare console working as this station.
  const seats = seatsFor(S.crew), spareCount = SPARE_SEATS[bridgeOf(SHIP, readSettings().bridge)].length;
  const helpers = Array.from({ length: spareCount }, (_, n) => seats[`spare${n}`]).filter((k): k is number => k !== undefined && roleStation(S.crew[k]!) === id).map((k) => S.crew[k]!);
  const also = helpers.length ? `<p class="note">Also at a spare console: ${helpers.map((h) => esc(h.name)).join(", ")}.</p>` : "";
  if (!m) return `<h3>At the console</h3><p class="note">Nobody sits at this station's own console.</p>${also}`;
  const lv = skillOf(m, p.skill, p.spec), lv2 = p.also ? skillOf(m, p.also.skill, p.also.spec) : 0;
  return `<h3>At the console</h3><p class="world"><b>${esc(m.name)}</b> <span class="uwp">${m.upp}</span></p>
    <dl><dt>${esc(p.label)}</dt><dd>${lv < 0 ? "untrained" : lv}${(() => { const t = p.stat ? statDM(m, p.stat) : postStat(m, m.post); return t ? ` <span class="m">${t}</span>` : ""; })()}</dd>${p.also ? `<dt>${esc(p.also.label)}</dt><dd>${lv2 < 0 ? "untrained" : lv2}${statDM(m, p.also.stat) ? ` <span class="m">${statDM(m, p.also.stat)}</span>` : ""}</dd>` : ""}<dt>Post</dt><dd>${esc(rolesText(m))}</dd></dl>${also}`;
}

function hereOf(u: Universe, g: GameState): World {
  return u.byHex.get(g.at)!;
}

// A function, not a const, so the header can use it before this line runs.
function esc(t: string): string {
  return t.replace(/[&<>"]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;"));
}

/** A world's profile read out position by position, by PlanetHex. */
function worldInfo(u: Universe, w: World): string {
  const { system } = systemOfWorld(u, w, S.game!.date, S.game!.hour);
  const detail = planetDetail(w.seed, w.uwp, worldSettings(system));
  const rows = uwpBreakdown(w.uwp, detail) ?? [];
  const allegiance = u.allegianceNames.get(w.allegiance) ?? w.allegiance;
  const zone = w.zone === "A" ? "Amber" : w.zone === "R" ? "Red" : "";
  return `
    <p class="world"><b>${esc(w.name)}</b> <span class="uwp">${w.uwp}</span>
      ${zone ? `<span class="zone ${w.zone}">${zone} zone</span>` : ""}</p>
    <p class="where">${w.at} · ${esc(subsectorOfWorld(u, w))} · ${esc(allegiance)}</p>
    ${(() => {
      // Foreven's unknown worlds and the like: what PlanetHex made up because the published map has nothing.
      const un = unpublishedOf(u, w), what = un.name && un.profile ? "name and profile" : un.name ? "name" : un.profile ? "profile" : "";
      return what ? `<p class="m">Not on the published map: the ${what} rolled by PlanetHex.</p>` : "";
    })()}
    <dl>
      ${rows.map((r) => `<dt>${r.label}</dt><dd>${r.digit} <span class="m">${esc(r.meaning)}</span></dd>`).join("")}
      <dt>Trade</dt><dd>${w.trade.map((t) => `<span title="${esc(t.label)}">${t.code}</span>`).join(" ") || "—"}</dd>
      <dt>Stars</dt><dd>${starsLabel(w.stars)}</dd>
      <dt>Gas giants</dt><dd>${w.pbg.gasGiants}</dd>
      ${w.bases ? `<dt>Bases</dt><dd>${w.bases}</dd>` : ""}
    </dl>`;
}

/**
 * Where this ship can refuel (refuel.ts fuelAt): at the body `key` in the system (the Arrive at choice: "main" for
 * the main world), or with no key, anywhere in it. Refined where it is sold; otherwise what there is of Unrefined
 * (a port that sells it), Wild Refuelling (water or ice where wildWater allows it: hydrographics 1+, no good port,
 * Law Level under 6, a hull that can land in its air) and Gas Giant (one to skim, with fuel scoops); or No Fuel.
 */
function refuel(w: World, key?: string): string {
  const u = S.universe!, date = S.game!.date, { system } = systemOfWorld(u, w, date), bodies = jumpTargets(u, w, date);
  const at = key === undefined ? bodies : [bodyByKey(bodies, key)].filter((b): b is NonNullable<typeof b> => !!b);
  const lacks = portFeature(w)?.lacks;
  const has = new Set(at.flatMap((b) => fuelAt(b, system, lacks)));
  const here = has.has("Refined") ? "Refined" : (["Unrefined", "Wild Refuelling", "Gas Giant"] as const).filter((x) => has.has(x)).join(", ") || "No Fuel";
  if (key === undefined || has.has("Refined")) return here;
  // Aimed at one body: what the rest of the system offers, and where, so a gas giant past the main world isn't missed.
  const where = new Map<string, string[]>();
  for (const b of bodies) {
    if (at.includes(b)) continue;
    for (const f of fuelAt(b, system, lacks)) if (!has.has(f)) where.set(f, [...(where.get(f) ?? []), b.name]);
  }
  const named = (n: string[]) => n.length > 2 ? `${n.slice(0, 2).join(", ")} and ${n.length - 2} more` : n.join(" and ");
  const others = (["Refined", "Unrefined", "Wild Refuelling", "Gas Giant"] as const).filter((f) => where.has(f)).map((f) => `${f} (${named(where.get(f)!)})`);
  const unscooped = !SHIP.fuelScoops && bodies.some((b) => b.kind === "giant") ? "a gas giant, but no fuel scoops to skim it" : "";
  const elsewhere = [...others, ...(unscooped ? [unscooped] : [])].join(", ");
  return elsewhere ? `${here} · elsewhere in the system: ${elsewhere}` : here;
}

// ---- Astrogation ---------------------------------------------------------

/** The destination chosen at Astrogation, kept across the redraws a plot or a tick of the clock cause. */
let astroTarget: string | null = null;
/** A place picked elsewhere (a mission's, on Contacts) for Astrogation to open on, once. */
let astroFocus: string | null = null;
/**
 * The body chosen in the "Arrive at" list, for the system the next jump goes to (a cancel redraws the page). Kept by
 * that system, not the course's end: on a course, a gas giant picked to skim at one stop is not the aim at the next.
 */
let astroAim: { at: string; key: string; since: string } | null = null;

/** The last arrival, as a mark: an aim picked before it is stale (playtest: a gas giant picked on day 203 was still the aim on 336). */
const lastArrival = (g: GameState) => { const a = g.ship.arrivals?.[0]; return a ? `${a.at}|${a.date}` : ""; };

/** The body a jump is aimed at, named when it isn't the main world ("" when it is). */
function aimNameOf(u: Universe, w: World, key: string, date: string): string {
  if (key === "main") return "";
  const b = bodyByKey(jumpTargets(u, w, date), key);
  return b ? `${b.name}${b.kind === "giant" ? " (gas giant)" : b.kind === "moon" ? " (moon)" : ""}` : "";
}

/** Fuel for a jump of so many parsecs: a tenth of the hull a parsec. */
const jumpFuel = (pc: number) => Math.round(0.1 * SHIP.tons * pc);

/**
 * The conditions on a jump of so many tons of fuel (CRB p157): refined fuel if there's enough of it; if not, the
 * unrefined goes first, and any of it in the jump (unrefined alone, or a mix) is DM-2; DM-1 a month behind on
 * maintenance. Whether the jump uses refined fuel alone, for the tanks after.
 */
function jumpConditions(g: GameState, used: number): { dms: { label: string; dm: number }[]; pure: boolean; unrefined: number } {
  const unrefined = Math.min(g.ship.fuel, g.ship.unrefined ?? 0);
  const pure = g.ship.fuel - unrefined >= used - 1e-6;
  const behind = maintState(g).months;
  return { pure, unrefined, dms: [
    ...(pure ? [] : [{ label: unrefined >= used ? "unrefined fuel" : "unrefined fuel in the mix", dm: -2 }]),
    ...(behind ? [{ label: "maintenance behind", dm: -behind }] : []),
  ] };
}

/**
 * Jump now, from here to the next system, aimed at a body there. The rolls are made now; where the
 * ship comes out is decided, and seen a week later.
 */
function engageJump(g: GameState, u: Universe, here: World, next: World, aim: string,
  hurry: { extra?: { label: string; dm: number }[]; shadow?: 0 | 1 | 2 } = {}): GameState {
  // The tanks as they are this moment (the idle clock has been refining).
  const gNow = clockUp(g);
  const used = jumpFuel(parsecs(here, next));
  const { dms, pure, unrefined } = jumpConditions(gNow, used);
  // The plot's Effect goes on to the jump as a task chain DM (CRB p157).
  const j = makeJump(u, here, next, aim, gNow.date, hurry.shadow ?? 0, S.crew, [...(hurry.extra ?? []), ...dms], moraleDM(gNow), gNow.ship.plot?.effect ?? 0, gNow.hour);
  // Skipping on debts (Core p153): whether the bank's tracers find the ship where she comes out, rolled now with the rest.
  let skip = gNow.ship.skip;
  if (skipping(gNow)) {
    skip ??= { from: here.at, name: SHIP.name, refit: gNow.ship.refitValue ?? 0 };
    const at = u.byHex.get(j.arrival.at) ?? next, from = u.byHex.get(skip.found ?? skip.from) ?? here;
    const h = huntCheck({ ...gNow, ship: { ...gNow.ship, skip } }, from, at, parsecs(from, at), Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6) + 2);
    j.arrival = { ...j.arrival, checks: [...j.arrival.checks, h.text], ...(h.found ? { hunted: true } : {}) };
  } else skip = undefined;
  const { plot: _used, skip: _s, ...rest0 } = gNow.ship;
  const rest = { ...rest0, ...(skip ? { skip } : {}) };
  // Skip through jump space (Settings, on by default): the week plays in about fifteen seconds, as the HUD's fast-forward
  // would; the clock still moves on by all of it, and the way in and out are seen as ever.
  const jump0 = startJump(next.at, j.arrival, j.hours);
  const st = readSettings(), jump = st.skipJump || st.fastMode ? { ...jump0, realMs: paceMs(15_000) } : jump0;
  const ship = { ...rest, fuel: gNow.ship.fuel - used, unrefined: pure ? unrefined : Math.max(0, unrefined - used), jump: { ...jump, aim: aimNameOf(u, next, aim, gNow.date) || undefined } };
  // Offers neither taken nor declined lapse as she jumps (patrons.ts lapseOffers).
  return lapseOffers({ ...gNow, ship });
}

/**
 * Whether the ship could jump out of a fight now: a plot ready, the jump drive working and the fuel for it. Under
 * way too, in a fight only (the user's, 9 December 2026: most fights find her flying somewhere): the trip stops where
 * she is as the drive fires (afterFight). Inside a world's jump shadow it may still try, at DM-4, or DM-8 within 10 diameters (Companion p149).
 */
function jumpReady(g: GameState): boolean {
  const u = S.universe, plot = g.ship.plot;
  if (!u || !plot || !plot.ok || !jumpDriveWorks(g) || jumpPowerShort(g)) return false;
  const next = u.byHex.get(plot.to);
  return !!next && g.ship.fuel >= jumpFuel(parsecs(hereOf(u, g), next));
}

/** What every fight starts from, here and now: whether we can jump out and the fuel it takes, and whose law it is. */
function fightContext(g: GameState, u: Universe): { canJump: boolean; jumpFuel?: number; law: { at: string; where: string; level: number; auth: Authority } } {
  const here = hereOf(u, g), next = g.ship.plot ? u.byHex.get(g.ship.plot.to) : undefined;
  return { canJump: jumpReady(g), ...(next ? { jumpFuel: jumpFuel(parsecs(here, next)) } : {}), law: { at: here.at, where: here.name, level: here.profile.law, auth: authorityOf(here, u) } };
}

/** A contact with nobody aboard to see anything: a find adrift (not a prize whose crew struck to us), or a mission's empty ship. */
function emptyHulk(g: GameState, id: string): boolean {
  if (nobodyAboard(g, id)) return true;
  const d = id.startsWith("d|") ? (g.ship.derelicts ?? []).find((x) => `d|${x.id}` === id) : undefined;
  return !!d && !(d.beaten?.prizeOffer || d.beaten?.pirate?.prize);
}

/** Pirates attack: the fight starts (the clock held); it is fought at Sensors. */
function startFight(g: GameState, extra: number, how: PirateStart = {}): GameState {
  const u = S.universe;
  // What a patrol's search would find: the goods aboard that are contraband here.
  const illegal = u ? contrabandAboard(g, hereOf(u, g)).map((l) => l.d66) : [];
  return startPirates(g, S.crew, extra, { ...(u ? fightContext(g, u) : { canJump: jumpReady(g) }), illegal, ...how });
}

/** A mission's own contact (missionplay.ts). */
const missionContact = (g: GameState, c: Contact) => !!c.job && !!jobOfContact(g, c.id);

/**
 * Nearest first, by the km shown; at the same range a mission's own ship first (ships alongside one another: the
 * user's, 9 December 2026, a data packet's courier listed under two pinnaces on the same spot, and the pinnaces hailed).
 */
const byRange = (g: GameState) => (a: { c: Contact; km: number }, b: { c: Contact; km: number }) =>
  Math.round(a.km) - Math.round(b.km) || Number(missionContact(g, b.c)) - Number(missionContact(g, a.c)) || a.km - b.km;

/**
 * A contact's colour on the Piloting map and the Sensors plot: unidentified red, the law blue, one our letter of
 * marque covers green (marque.ts coverOf), the rest pale.
 */
function contactColour(g: GameState, u: Universe, here: World, c: Contact, known: boolean): string {
  // A mission's own contact (missionplay.ts): always in the mission colour, so it can be told from innocent traffic.
  if (missionContact(g, c)) return rivalOf(g, c.id) ? RIVAL_COLOUR : MISSION_COLOUR;
  // A find to salvage (encounters.ts Derelict): salvage's own colour.
  if (c.derelict) return DERELICT_COLOUR;
  return !known ? "#ff8a7a" : coverOf(g, u, here, c) ? "#7dff8a" : /Police|Patrol|Defence/.test(c.kind) ? "#5fd4ff" : "#cfe8ff";
}

/** What changes the missions' contacts (missionplay.ts): kept in the traffic cache's key, so a find or a stop shows at once. */
function missionKey(g: GameState): string {
  const h = hourNow(g);
  return running(g).map((p) => { const m = p.mission, at = m.target ? targetAt(m.target, h) : null;
    return [p.id, m.rescue?.sweeps, m.rescue?.found?.h, m.rescue?.crewed?.length, m.rescue?.rival?.covered.length, m.target?.taken, m.target?.destroyed, at?.stop, at?.inJump].join(","); }).join(";")
    + `|${(g.ship.derelicts ?? []).map((d) => `${d.id}${d.place ? "p" : ""}${d.repairable ? "r" : ""}`).join(",")}`;
}

/** Why we can't pick a fight with a contact now, if we can't. */
function attackBlocked(g: GameState, c: Contact, km: number): string | null {
  if (g.ship.jump) return "In Jump Space";
  if (g.ship.combat) return "Already in a fight";
  if (g.ship.court) return "The court must be heard first";
  if (g.ship.event) return "Deal with the encounter first";
  if (!g.ship.trip && (g.ship.loc.mode === "docked" || g.ship.loc.mode === "landed")) return "Not from a berth: lift off or undock first";
  if (!("from" in c.place) && c.place.mode === "docked") return "She's docked at the highport, under the starport's guns";
  // A mission's lost ship with nobody aboard to answer (a wreck, her crew frozen or taken off), or a find to salvage:
  // nobody to heave to or to fight (the user's, 12 December 2026: a dead wreck "heaved to" and could report us).
  const beaten = beatenOf(g, c);
  if (beaten) return beaten.prizeOffer || beaten.pirate?.prize ? "She has struck to us: take her, or let her go" : "Nobody aboard her to answer: a wreck";
  const nobody = c.derelict ? "a derelict, adrift" : nobodyAboard(g, c.id);
  if (nobody) return `Nobody aboard her to answer: ${nobody}`;
  if (km > 50_000) return "Too far: Very Long range (50,000 km) at most";
  return null;
}

/** We pick a fight with a contact (combat/targets.ts): the fight starts at her range, the clock held; it is fought at Sensors. */
function attackContact(c: Contact, km: number, how: "demand" | "fire", bearing: number): void {
  const g = S.game, u = S.universe;
  if (!g || !u || attackBlocked(g, c, km)) return;
  const band = rangeBand(km), here = hereOf(u, g);
  const range = (band === "Very Long" ? "veryLong" : band.toLowerCase()) as Band;
  // A mission's target (missions.ts): her escort, as many as there are (a trap has more than the patron said); a
  // renowned pirate keeps company.
  const job = jobOfContact(g, c.id), t = job?.mission.target, isTarget = !!t && c.id === `m|${job!.id}|t`;
  writeGame(startAttack(g, S.crew, c, range, how, { ...fightContext(g, u), bearing,
    ...((() => { const m = coverOf(g, u, here, c); return m ? { marque: m } : {}; })()),
    ...(isTarget && t!.escort ? { escort: Array.from({ length: t!.escort }, (_, i) => (i ? "Police Cutter" : t!.guard ?? (job!.station === "naval" || job!.mission.official ? "Patrol Corvette" : "Police Cutter")) as Contact["kind"]) } : {}),
    ...(isTarget && t!.goal === "pirate" ? { group: true } : {}), ...(isTarget && t!.goal === "ship" ? { hijack: true } : {}) }));
  switchTo("gunnery");
}

/** Who outguns whom two to one at this distance (combat/game.ts outgunning), for a rival threatened. */
function outgunAt(g: GameState, c: Contact, km: number): -1 | 0 | 1 {
  const band = rangeBand(km), key = `${c.id}|${band}|${(g.ship.faults ?? []).length}|${hullLost(g)}`;
  // The Sensors panel redraws often: the ships are only built again when the range band or our damage changes.
  if (outgunMemo?.key !== key) outgunMemo = { key, o: outgunning(g, S.crew, c, (band === "Very Long" ? "veryLong" : band.toLowerCase()) as Band) };
  return outgunMemo.o;
}
let outgunMemo: { key: string; o: -1 | 0 | 1 } | null = null;

/**
 * Warning a rival searcher off (missionplay.ts warnOffRival): the check, and if she answers with her guns, the fight
 * begun by her at the range she is.
 */
function warnRival(c: Contact, km: number, how: WarnHow, bearing: number): void {
  const g = S.game, u = S.universe;
  if (!g || !u || g.ship.combat) return;
  const r = warnOffRival(g, S.crew, c.id, how, how === "threaten" ? outgunAt(g, c, km) : 0);
  if (!r.text) return;
  gunHail = { id: c.id, text: r.text };
  if (!r.fight) {
    // Gone from the search, she's gone from the traffic: any chase of her ends where we are.
    const gone = rivalOf(r.g, c.id)?.r.rival?.covered.includes(-2);
    if (gone && r.g.ship.target?.id === c.id) {
      const s = r.g.ship.trip && (r.g.ship.trip.path || r.g.ship.trip.escort) ? stopHere(r.g) : r.g;
      const { chase: _c, target: _t, ...ship } = s.ship;
      writeGame({ ...s, ship });
    } else writeGame(r.g);
    return;
  }
  const band = rangeBand(km);
  const range = (band === "Very Long" ? "veryLong" : band.toLowerCase()) as Band;
  writeGame(startAttack(r.g, S.crew, c, range, "fire", { ...fightContext(r.g, u), bearing, theyOpen: true, ...(r.hail ? { hail: r.hail } : {}) }));
  switchTo("gunnery");
}

/** Hailing a contact: her answer, and (if she gives her name) she is identified from then on. */
function hailContact(c: Contact, km: number): void {
  const g = S.game!;
  const role = roleOf(c.kind);
  const beaten = beatenOf(g, c);
  const silent = beaten ? (beaten.prizeOffer || beaten.pirate?.prize ? "she has struck to us, and waits on our word" : "she's a wreck, nobody aboard")
    : c.derelict ? "she's a derelict, nobody aboard" : nobodyAboard(g, c.id);
  // A rival searcher answers as who she is (missionplay.ts rivalWords), a pirate with a threat.
  const rival = rivalOf(g, c.id);
  const answer = rival ? rivalWords(rival.r, c.name, c.kind) : role === "pirate" || silent ? null
    : role === "patrol" ? `"This is the ${c.kind} ${c.name}, ${c.kind === "Fleet Tanker" ? c.mission : "on patrol"}. State your business."`
    : `"This is the ${c.kind} ${c.name}, ${c.mission}. Go ahead."`;
  const who = identified(c, g, S.crew) ? `the ${c.name}` : "an unidentified contact";
  const line = answer ? `Hailed ${who} at ${Math.round(km).toLocaleString()} km: ${answer}` : `Hailed ${who} at ${Math.round(km).toLocaleString()} km: no answer${silent ? `; ${silent}` : ""}.`;
  gunHail = { id: c.id, text: answer ?? (silent ? `No answer: her transponder squawks, but ${silent}.` : "No answer on any channel.") };
  writeGame({ ...g, ship: { ...g.ship, log: logged(g, line),
    ...(answer ? { hailed: [c.id, ...(g.ship.hailed ?? []).filter((x) => x !== c.id)].slice(0, 40) } : {}) } });
}

/** Whether the ship is clear of the jump shadows: at a body's jump limit, or at a point in space (after an intercept, or a misjump) outside them all. */
function shipClear(g: GameState): boolean {
  const loc = g.ship.loc, u = S.universe;
  if (loc.mode !== "space") return loc.mode === "clear";
  if (!u) return true;
  const here = hereOf(u, g), { system, names } = systemOfWorld(u, here, g.date, g.hour);
  return clearHere(loc, system, bodiesFor(system, names, here));
}

/** How deep in the jump shadows the ship is: 0 clear, 1 inside 100 diameters (DM-4), 2 inside 10 (DM-8; docked, landed or in orbit). */
function shipShadow(g: GameState): 0 | 1 | 2 {
  const loc = g.ship.loc, u = S.universe;
  if (shipClear(g)) return 0;
  if (loc.mode !== "space" || !u) return 2;
  const here = hereOf(u, g), { system, names } = systemOfWorld(u, here, g.date, g.hour);
  return shadowDepth(loc, system, bodiesFor(system, names, here));
}

/** The search area the ship is stopped in, still to be searched (centre AU, radius km), for Piloting's map to frame. */
function searchAreaHere(g: GameState): { x: number; y: number; km: number } | null {
  const u = S.universe;
  if (!u || g.ship.trip || g.ship.jump) return null;
  const here = hereOf(u, g), { system, bodies } = nowSystem(g), at = shipPlace(g.ship.loc, system, bodies);
  for (const p of running(g)) {
    const r = p.mission.rescue;
    if (!r || r.at !== g.at || r.found) continue;
    const c = areaCentre(r, bodies, areaRel(u, here, r));
    if (c && inSearchArea(r, c, at)) return { ...c, km: areaKm(r) };
  }
  return null;
}

/** The system as it is now, for the chase's sums: its bodies, and the game hour. */
function nowSystem(g: GameState): { system: import("@planethex/gen/system").StarSystem; bodies: Body[]; hr: number } {
  const u = S.universe!, here = hereOf(u, g), gNow = now(g), { system, names } = systemOfWorld(u, here, gNow.date, gNow.hour);
  return { system, bodies: bodiesFor(system, names, here), hr: trafficHour(gNow, dayOf) };
}

/** Where our ship is and how fast it's going: km and km/h from a frame body. */
function ourState(g: GameState, system: import("@planethex/gen/system").StarSystem, bodies: Body[], frame: string): { p: Vec; v: Vec } {
  const F = positionOf({ mode: "orbit", body: frame }, system, bodies), t = g.ship.trip;
  const at = t ? tripPosition(t, progress(t), system, bodies) : shipPlace(g.ship.loc, system, bodies);
  return { p: [(at.x - F.x) * AU_KM, (at.y - F.y) * AU_KM], v: t ? tripVelocity(t, progress(t), system, bodies) : [0, 0] };
}

/** A point in open space by a body, kept by it as it moves (km from it). */
const spot = (frame: string, p: Vec): Location => ({ mode: "space", body: frame, rel: { x: p[0] / AU_KM, y: p[1] / AU_KM } });

/** A part of the intercept, as a trip: from `t0` hours into it, `hours` long. */
function interceptPart(path: Path, t0: number, hours: number): Trip {
  const part = { ...path, t0 }, total = path.total ?? hours;
  return pathTrip(spot(path.frame, pathState(part, total, 0).p), spot(path.frame, pathState(part, total, hours).p), part, hours);
}

/** Keeping station on her from game hour `h0`, `off` from her, until her course ends (a day at a time); or closing in, from `off` to `to`. */
function escortTrip(tg: Target, h0: number, off: Vec, to?: Vec): Trip {
  const closing = to ? closeHours(Math.hypot(off[0] - to[0], off[1] - to[1]) + CLOSE_KM) : 0;
  const hours = Math.max(0.01, Math.min(trackEnd(tg.track) - h0, to ? closing : 24));
  const escort: NonNullable<Trip["escort"]> = { track: tg.track, t0: h0, off0: off, ...(to ? { off1: to, closeHours: closing } : {}) };
  const a = escortState(escort, 0).p, b = escortState(escort, hours).p;
  return { from: spot(tg.track.frame, a), to: spot(tg.track.frame, b), hours, realStart: gameNow(), realMs: Math.round(hours * 3_600_000), km: Math.hypot(b[0] - a[0], b[1] - a[1]), escort };
}

/** Keeping station a kilometre off a lost ship we're to work on: the chase ends and we stop beside her (she is adrift). */
function stopBeside(g: GameState): GameState {
  if (!g.ship.trip?.escort || !g.ship.chase || !g.ship.target?.id.endsWith("|w")) return g;
  const km = Math.hypot(...g.ship.chase.off), s = stopHere(g), { chase: _c, target: tg, ...ship } = s.ship;
  return { ...s, ship: { ...ship, log: chaseLog(s, `Stopped beside the ${tg!.name}, ${km <= CLOSE_KM * 1.5 ? "a kilometre" : `${Math.round(km).toLocaleString()} km`} off.`) } };
}

/** A mission's own ship picked on Piloting or Sensors (missionplay.ts): what can be done with her there, and her mission on Contacts. */
function missionShipHtml(g: GameState, c: Contact): string {
  const j = c.job ? jobOfContact(g, c.id) : undefined;
  if (!j) return "";
  const lost = c.id.slice(`m|${j.id}|`.length).split("|")[0] === "w", r = j.mission.rescue;
  const acts = lost ? missionViews({ g, crew: S.crew, esc, place: (_at, name) => esc(name), onRoute: () => false, herKm: (p) => herKm(g, p) }).herActs(j) : "";
  const fix = lost && r?.found && !r.crewed && (r.faults ?? []).some((f) => !f.destroyed)
    ? ` Her damage is repaired from <button type="button" class="link" data-goto="engineering">Engineering</button>.` : "";
  return `<h3>${esc(j.who)}'s mission</h3>${acts}<p class="m">The mission in full: <button type="button" class="link" data-mopen="${esc(j.id)}">Comms, Contacts</button>.${fix}</p>`;
}

/**
 * Salvage work begun alongside a find (encounters.ts salvageDerelict, missionplay.ts salvageHer): what came of it on the
 * HUD, and the hours it takes fast-forwarded, as a search is.
 */
function salvageWork(r: { g: GameState; text: string; hours: number }): void {
  if (!r.text) return;
  const k = r.hours > 0 ? r.g.ship.busy?.tasks[r.g.ship.busy.tasks.length - 1] : undefined;
  // On the HUD too, as the bridge shows what came of things (a salvage only put a Hazard there).
  const g = (r.g.ship.hud ?? []).includes(r.text) ? r.g : withHud(r.g, [r.text]);
  writeGame(k && !fastForwarding(g).busy && !g.ship.combat ? fastForwardTo(g, k.startH + k.hours) : g);
  showMessage(r.text, false, true);
}

/** Salvage's colour on the plots: a find adrift (encounters.ts Derelict). */
const DERELICT_COLOUR = "#d8c08a";

/**
 * Why we can't work on a find now (salvage her, crew her), or null: stopped out in space within BESIDE_KM of her, or
 * keeping station on her (as a lost ship, missionplay.ts besideBlock).
 */
function besideFind(g: GameState, id: string, km: number): string | null {
  if (g.ship.jump) return "In Jump Space";
  if (g.ship.combat) return "Not in a fight";
  if (g.ship.trip) {
    if (g.ship.target?.id !== id) return "Under way: stop beside her, or intercept her (Chase, above)";
    const st = g.ship.chase?.stage;
    return g.ship.trip.escort && (st === "alongside" || st === "closing" || st === "close" || st === "hailed") ? null : "Not beside her yet: the intercept is under way";
  }
  if (g.ship.loc.mode === "docked" || g.ship.loc.mode === "landed") return "Out in space, alongside her";
  return km > BESIDE_KM ? `${TOO_FAR}, ${Math.round(km).toLocaleString()} km: within ${BESIDE_KM.toLocaleString()} km, or intercept her (Chase, above)` : null;
}

/** Keeping station on a find: stopped where we are, beside her, before the work (as stopBeside for a lost ship). */
function stopByFind(g: GameState): GameState {
  if (!g.ship.trip?.escort || !g.ship.chase || !g.ship.target?.id.startsWith("d|")) return g;
  const s = stopHere(g), { chase: _c, target: tg, ...ship } = s.ship;
  return { ...s, ship: { ...ship, log: chaseLog(s, `Stopped beside the ${tg!.name}.`) } };
}

/** A ship beaten in a fight, on the sensors (encounters.ts beatenFind): the encounter she is, or undefined. */
function beatenOf(g: GameState, c: Contact): PendingEvent | undefined {
  return c.derelict ? (g.ship.derelicts ?? []).find((x) => x.id === c.derelict)?.beaten : undefined;
}

/**
 * What an encounter worked from Sensors came to (a beaten ship's wreck or prize, encounters.ts asEvent): the lines it
 * logged, and the hours of the work it started, for salvageWork.
 */
function eventWork(before: GameState, after: GameState): { g: GameState; text: string; hours: number } {
  const old = before.ship.log ?? [], log = after.ship.log ?? [];
  const added = old.length ? log.slice(0, Math.max(0, log.indexOf(old[0]!))) : log;
  const had = new Set((before.ship.busy?.tasks ?? []).map((x) => x.startH + "|" + x.label));
  const started = (after.ship.busy?.tasks ?? []).filter((x) => !had.has(x.startH + "|" + x.label));
  return { g: after, text: added.map((l) => l.replace(/^\d{3}-\d{4} /, "")).reverse().join(" "), hours: started.length ? Math.max(...started.map((x) => x.hours)) : 0 };
}

/** What a prize on offer carries (the user's, 15 December 2026): her hold, lot by lot, and her safe. */
function holdNote(o: PrizeOffer): string {
  const lots = o.cargo.map((x) => `${x.tons} t of ${x.name}`), all = lots.length > 1 ? `${lots.slice(0, -1).join(", ")} and ${lots.at(-1)}` : lots[0];
  return `<p class="m">Her hold: ${esc(all ?? (o.looted ? "emptied" : "empty"))}. Her safe: ${o.purse ? `Cr${o.purse.toLocaleString()}` : o.looted ? "emptied" : "empty"}.</p>`;
}

/** A prize on offer, for its panel: the prize crew who would sail her, and what she and her cargo are worth. */
function prizeNote(o: PrizeOffer, party: readonly CrewMember[]): string {
  const tons = o.cargo.reduce((t, x) => t + x.tons, 0), base = Math.round(o.cargo.reduce((t, x) => t + cargoBase(x), 0));
  return `<p class="m">Prize crew: ${esc(party.map((m) => m.name).join(" and "))}. She's worth about Cr${prizeWorth(o.value, o.condition).toLocaleString()} to a prize court, and her cargo (${tons} t) about Cr${Math.round(base * PRIZE_SHARE).toLocaleString()} (${Math.round(PRIZE_SHARE * 100)}% of its Cr${base.toLocaleString()} at base prices)${o.purse ? `; her safe's Cr${o.purse.toLocaleString()} is ours now` : ""}${o.pirates ? `; her ${o.pirates} crew go for the bounty now, and she to any starport` : ""}.</p>`;
}

/** A find picked at Sensors (encounters.ts Derelict; the user's, 12 December 2026): salvage her, or leave her be. */
function derelictHtml(g: GameState, c: Contact, km: number): string {
  const d = c.derelict ? (g.ship.derelicts ?? []).find((x) => x.id === c.derelict) : undefined;
  if (!d) return "";
  const why = besideFind(g, c.id, km);
  const dis = (w: string | null) => (w ? `disabled title="${esc(w)}"` : "");
  // A ship beaten in a fight: her wreck to strip, or a prize to take (or, under a letter, to loot), as at Piloting before.
  if (d.beaten) {
    const ev = d.beaten, o = ev.prizeOffer, note = why ? `<p class="note">${esc(why)}.</p>` : "";
    const head = `<h3>${esc(ev.title)}</h3><p class="m">${esc(ev.text)}</p>`;
    if (o) {
      const pw = why ?? prizeBar(g, S.crew, o), party = prizeCrewFrom(S.crew);
      return `${head}<div class="acts"><button type="button" class="act" data-beatprize="${esc(d.id)}" ${dis(pw)}>Take her as a prize</button>
        <button type="button" class="act" data-beatloot="${esc(d.id)}" ${dis(why ?? (o.looted ? "Looted already" : null))}>Loot her</button>
        <button type="button" class="small" data-beatleave="${esc(d.id)}">Let her go</button></div>
        ${holdNote(o)}${pw ? `<p class="note">${esc(pw)}.</p>` : prizeNote(o, party!)}`;
    }
    const prize = !!ev.pirate?.prize;
    return `${head}<div class="acts"><button type="button" class="act" data-beatwork="${esc(d.id)}" ${dis(why)}>${prize ? "Take her as a prize" : "Salvage her"}</button>
      <button type="button" class="small" data-beatleave="${esc(d.id)}">${prize ? "Let her go" : "Leave her"}</button></div>${note}`;
  }
  if (d.repairable) {
    const crewWhy = why ?? prizeBar(g, S.crew), party = prizeCrewFrom(S.crew);
    return `<h3>Salvage: the ${esc(d.name.toLowerCase())}</h3>
      <p class="m">She can be repaired: crew her home and sell her at a starport (about Cr${prizeWorth(d.value, 1 + d.dm / 10).toLocaleString()}), or claim her, Cr${claimWorth(d).toLocaleString()} paid once the claim is registered at the starport here.</p>
      <div class="acts"><button type="button" class="act" data-findcrew="${esc(d.id)}" ${dis(crewWhy)}>Crew her home</button>
      <button type="button" class="act" data-findclaim="${esc(d.id)}">Claim her</button>
      <button type="button" class="small" data-findleave="${esc(d.id)}">Leave her</button></div>
      ${crewWhy ? `<p class="note">${esc(crewWhy)}.</p>` : party ? `<p class="m">Prize crew: ${esc(party.map((m) => m.name).join(" and "))}.</p>` : ""}`;
  }
  return `<h3>Salvage: the ${esc(d.name.toLowerCase())}</h3>
    <p class="m">${esc(d.what.charAt(0).toUpperCase() + d.what.slice(1))}, ${esc(d.hurt)}.${d.pod ? "" : ` Her tanks hold up to ${d.fuel} t and her hold ${d.hold} t: the most the Salvage table's fuel and cargo can come to.`}</p>
    <div class="acts"><button type="button" class="act" data-findwork="${esc(d.id)}" ${dis(why)}>${d.pod ? "Take it aboard · 1 hour" : `Salvage her · ${hoursText(salvageHours(d))}`}</button>
    <button type="button" class="small" data-findleave="${esc(d.id)}">Leave her</button></div>
    ${why ? `<p class="note">${esc(why)}.</p>` : `<p class="note">The Salvage table (Core p156): once, 2D ${(() => { const dm = salvageDM(d); return `DM${dm >= 0 ? "+" : ""}${dm}${dm > 0 ? ", at least 5" : ""}`; })()}, D3 rolls on 8+; a Hazard ends the work and damages us. A 12 on a ship: she can be repaired.</p>`}`;
}

/** The buttons derelictHtml draws. */
function wireDerelict(root: HTMLElement): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-findwork], button[data-findleave], button[data-findclaim], button[data-findcrew], button[data-beatwork], button[data-beatloot], button[data-beatprize], button[data-beatleave]")) b.addEventListener("click", () => {
    if (b.disabled || !S.game || !S.universe) return;
    const d = b.dataset, g0 = S.game, u = S.universe;
    // A beaten ship: put back as the encounter she was, and worked as one (encounters.ts asEvent).
    const beat = d.beatwork ?? d.beatloot ?? d.beatprize;
    if (beat) {
      const g1 = asEvent(stopByFind(g0), beat);
      if (!g1) return;
      try {
        if (d.beatwork) salvageWork(eventWork(g1, salvage(g1, u)));
        else if (d.beatloot) salvageWork(eventWork(g1, lootPrize(g1)));
        else { const r = takePrize(g1, S.crew); S.crew = r.crew; writeCrew(r.g.ship.crewSeed, S.crew); salvageWork(eventWork(g1, r.g)); }
      } catch (err) { showMessage(errText(err)); }
      return;
    }
    // Left or claimed, an intercept of her ends where we are.
    if (d.beatleave) { const g1 = asEvent(stopByFind(g0), d.beatleave); if (g1) writeGame(ignoreEvent(g1)); return; }
    if (d.findwork) salvageWork(salvageDerelict(stopByFind(g0), d.findwork));
    else if (d.findleave) writeGame(leaveFind(stopByFind(g0), d.findleave));
    else if (d.findclaim) writeGame(claimFind(stopByFind(g0), d.findclaim));
    else if (d.findcrew) {
      try { const r = crewFind(stopByFind(g0), S.crew, d.findcrew); S.crew = r.crew; writeCrew(r.g.ship.crewSeed, S.crew); writeGame(r.g); } catch (err) { showMessage(errText(err)); }
    }
  });
}

/** Finds met while under way, or a wreck left after a rescue (encounters.ts): put on the sensors near where we are now. */
function placeFinds(g0: GameState): GameState | null {
  const open = (g0.ship.derelicts ?? []).filter((d) => !d.place && d.at === g0.at);
  if (!open.length || !S.universe || g0.ship.jump) return null;
  // One the fight left us beside: we stop where we are, beside her. Still keeping station on her as she was, we flew
  // on along the course she had been on and left her behind (the user's, 13 December 2026: 1.3 days back to her).
  // Any course: one under way when the pirates came for us flew on without her and left her behind (the user's
  // playtest, 14 December 2026: "alongside" her, and 43M km off).
  const aiming = open.some((d) => d.aim) && !!g0.ship.trip;
  const g = aiming ? stopHere(g0) : g0;
  const { system, bodies } = nowSystem(g), t = g.ship.trip;
  const at = t ? tripPosition(t, progress(t), system, bodies) : shipPlace(g.ship.loc, system, bodies);
  // Stopped in space: kept from the same body as the ship, so the two stay together as the bodies orbit.
  const own = !t && g.ship.loc.mode === "space" ? bodies.find((b) => b.key === g.ship.loc.body) : undefined;
  const near = own ?? nearestBody(at.x, at.y, bodies).body;
  const derelicts = (g.ship.derelicts ?? []).map((d) => {
    if (d.place || d.at !== g.at) return d;
    // A few thousand km off, at a bearing of her own: Medium range, to be closed on.
    let h = 0;
    for (const ch of d.id) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
    const ang = ((h % 360) * Math.PI) / 180, off = d.near ?? 3_000 + (h % 2_000);
    const { aim: _a, ...rest } = d;
    return { ...rest, place: { frame: near.key, p: [(at.x - near.x) * AU_KM + Math.cos(ang) * off, (at.y - near.y) * AU_KM + Math.sin(ang) * off] as [number, number] } };
  });
  // One the fight left us beside (combat/game.ts): targeted where she lies, adrift (traffic.ts has her so on the sensors).
  const aimed = open.find((d) => d.aim), placed = aimed && derelicts.find((d) => d.id === aimed.id)?.place;
  const target: Target | undefined = aimed && placed ? { id: `d|${aimed.id}`, at: g.at, name: aimed.name, kind: aimed.kind, tons: aimed.tons, transponder: false,
    mission: aimed.beaten?.prizeOffer || aimed.beaten?.pirate?.prize ? "struck to us" : "a wreck, adrift",
    track: { frame: placed.frame, legs: [{ t0: 0, t1: Infinity, p0: placed.p, v0: [0, 0], a: [0, 0] }], end: { kind: "stay", at: Infinity } } } : undefined;
  if (!target) return { ...g, ship: { ...g.ship, derelicts } };
  // Any chase of another ship ends here too (one we were after when these pirates came for us): left running, it sent
  // us on after her as soon as we stopped.
  const { chase: _c, ...ship } = g.ship;
  // Picked at Sensors too, so her panel is up there (the user's, 13 December 2026: targeted, but nothing shown).
  gunTarget = target.id;
  return { ...g, ship: { ...ship, derelicts, target, log: chaseLog(g, (aimed!.near ?? 0) < 1 ? `Alongside the ${aimed!.name}, a few hundred metres off: targeted, to deal with at Sensors.`
    // Left at the range the fight ended at: not "alongside" (playtest, 14 December 2026: "Alongside ..., 120,000 km off").
    : `Stopped with the ${aimed!.name} ${Math.round(aimed!.near!).toLocaleString()} km off, where the fight ended: targeted, to close on and deal with at Sensors.`) } };
}

/** The buttons missionShipHtml draws. */
function wireMissionShip(root: HTMLElement): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-takecrew], button[data-takecargo], button[data-crewher], button[data-mopen], button[data-goto], button[data-herintercept], button[data-salvageher]")) b.addEventListener("click", () => {
    if (b.disabled) return;
    const d = b.dataset, g0 = S.game!;
    if (d.herintercept) { const r = interceptHer(g0, d.herintercept); if (typeof r === "string") showMessage(r); else writeGame(r); }
    else if (d.takecrew) writeGame(takeHerCrew(stopBeside(g0), S.crew, d.takecrew));
    else if (d.takecargo) writeGame(takeHerCargo(stopBeside(g0), d.takecargo));
    else if (d.salvageher) salvageWork(salvageHer(stopBeside(g0), d.salvageher));
    else if (d.crewher) {
      const party = prizeCrewFrom(S.crew);
      if (!party) return;
      const r = crewHer(stopBeside(g0), S.crew, d.crewher, party);
      S.crew = r.crew; writeCrew(r.g.ship.crewSeed, S.crew); writeGame(r.g);
    } else if (d.mopen) { commsPanel = "black"; missionPick = d.mopen; switchTo("comms"); }
    else if (d.goto) switchTo(d.goto as StationId);
  });
}

/** Stop where we are, in open space, the clock moved on by what was flown. */
function stopHere(g: GameState): GameState {
  const t = g.ship.trip;
  if (!t || !S.universe) return g;
  const { system, bodies } = nowSystem(g), at = tripPosition(t, progress(t), system, bodies), moved = later(g, t.hours * progress(t));
  // Stopped by a ship we were chasing or keeping station on: placed from the body her position is kept from, so the
  // two don't drift apart as the bodies orbit (the user's wreck, 12 December 2026: 1.4 million km off in 5 hours).
  const tf = g.ship.target?.track?.frame;
  const near = (tf ? bodies.find((b) => b.key === tf) : undefined) ?? nearestBody(at.x, at.y, bodies).body;
  const { trip: _done, ...ship } = moved.ship;
  return { ...moved, ship: { ...ship, loc: { mode: "space", body: near.key, x: at.x, y: at.y, rel: { x: at.x - near.x, y: at.y - near.y } } } };
}

const chaseLog = logged;

/**
 * The target and the chase as time passes (chase.ts): her course ending (she docks, lands or jumps), and each part
 * of the chase handing on to the next as it ends: within range (the time skip has stopped there: the first part
 * of the intercept ends exactly then), beside her (keeping station), closed in, or hailed.
 */
const chaseTick = () => {
  const g = S.game, u = S.universe, tg = g?.ship.target;
  // Keeping station on a ship no longer ours to follow (taken as a prize, run off or a wreck: the fight's end drops
  // her, combat/game.ts): we stop where we are.
  if (g && u && !tg && g.ship.trip?.escort && !g.ship.combat && !g.ship.jump) {
    S.game = stopHere(g);
    writeGame(S.game);
    return;
  }
  if (!g || !u || !tg || g.ship.combat || g.ship.jump) return;
  // In another system: she's no longer ours to follow (a save from before jumping dropped her).
  if (g.at !== tg.at) {
    const { target: _t, chase: _c, ...ship } = g.ship;
    S.game = { ...g, ship };
    writeGame(S.game);
    return;
  }
  const { hr } = nowSystem(g);
  const known = identified({ id: tg.id, transponder: tg.transponder } as Contact, g, S.crew);
  const who = known ? `The ${tg.name}` : "The ship we were following", her = known ? `the ${tg.name}` : "the ship";
  // Her course is over: she has docked, landed or jumped out. Gone from the list, and the chase with her.
  if (hr > trackEnd(tg.track) || isGone(g, tg.id)) {
    const end = tg.track.end;
    const text = isGone(g, tg.id) ? "" : end.kind === "jump" ? `${who} jumped out at the limit.` : end.kind === "dock" ? `${who} docked at ${end.where ?? "the highport"}.` : `${who} landed.`;
    const base = g.ship.trip?.escort ? stopHere(g) : g;
    const { target: _t, chase: _c, ...ship } = base.ship;
    S.game = { ...base, ship: { ...ship, ...(text ? { log: chaseLog(base, text) } : {}) } };
    writeGame(S.game);
    return;
  }
  // Docked when we targeted her: once she undocks, her new course is hers, and a chase follows her on it (pick 13c).
  if (tg.docked) {
    const left = undockedFrom(g, tg, hr);
    if (left) { S.game = left; writeGame(S.game); return; }
  }
  const ch = g.ship.chase;
  if (!ch || g.ship.trip) return;
  // The part under way has ended: on to the next.
  let next: GameState | null = null;
  if (ch.stage === "to-range" && ch.path && ch.hours !== undefined && ch.rangeAt !== undefined) {
    const trip = interceptPart(ch.path, ch.rangeAt, ch.hours - ch.rangeAt);
    const km = Math.hypot(...((): Vec => { const her = trackState(tg.track, hr), us = pathState({ ...ch.path!, t0: 0 }, ch.hours!, ch.rangeAt!).p; return her ? [us[0] - her.p[0], us[1] - her.p[1]] : [0, 0]; })());
    next = setOff({ ...g, ship: { ...g.ship, chase: { ...ch, stage: "to-meet" }, log: chaseLog(g, `${known ? who : "The ship we're chasing"} is within range, ${Math.round(km).toLocaleString()} km: closing to keep station beside her. Hail her at Sensors.`) } }, trip);
  } else if (ch.stage === "to-meet") {
    next = setOff({ ...g, ship: { ...g.ship, chase: { ...ch, stage: "alongside" }, log: chaseLog(g, `Alongside ${her}, keeping station ${Math.round(Math.hypot(...ch.off)).toLocaleString()} km off. Close in (Sensors or Piloting), or hail her at Sensors.`) } }, escortTrip(tg, hr, ch.off));
  } else if (ch.stage === "closing") {
    // Closed in: a kilometre off, or (she got nervous) part of the way, where she hails us.
    next = setOff({ ...g, ship: { ...g.ship, chase: { ...ch, stage: ch.hail ? "hailed" : "close" }, log: chaseLog(g, ch.hail ? `${who} hails us as we close: ${ch.hail}` : `Closed in on ${her}, a kilometre off.`) } }, escortTrip(tg, hr, ch.off));
  } else {
    // Keeping station (alongside, close, or waiting on our answer to her hail): another day of it.
    next = setOff(g, escortTrip(tg, hr, ch.off));
  }
  S.game = next;
  writeGame(S.game);
};

/** The game hour a docked target was last looked for in the traffic: once a game ten minutes is enough. */
let dockedLook = -1;

/**
 * A target docked when we targeted her (pick 13c): the traffic, without her fixed course in it, says whether she has
 * left. If she has, her course is taken up from now, and a chase on her (keeping station off the highport, or on the
 * way there) sets a fresh intercept, so we follow her. Null while she's still docked, or isn't in the traffic.
 */
function undockedFrom(g: GameState, tg: Target, hr: number): GameState | null {
  const slot = Math.floor(hr * 6);
  if (slot === dockedLook) return null;
  dockedLook = slot;
  const u = S.universe!, { system, bodies } = nowSystem(g);
  const { target: _t, ...free } = g.ship;
  const c = contactsIn(u, hereOf(u, g), bodies, { ...now(g), ship: free }, dayOf).find((x) => x.id === tg.id);
  if (!c || (!("from" in c.place) && c.place.mode === "docked")) return null;
  const moved = undockedTarget(g, tg, c, trackOf(c, system, bodies, hr, (x, h) => contactPosition(x, (l) => positionOf(l, system, bodies), h)));
  const known = identified({ id: tg.id, transponder: tg.transponder } as Contact, g, S.crew);
  const who = known ? `The ${tg.name}` : "The ship we're watching";
  if (!g.ship.chase) return { ...moved, ship: { ...moved.ship, log: chaseLog(moved, `${who} undocks from the highport, ${c.mission}.`) } };
  const chased = chaseTarget(moved);
  if (typeof chased === "string") {
    const { chase: _c, ...ship } = moved.ship;
    const base = g.ship.trip?.escort ? stopHere({ ...moved, ship }) : { ...moved, ship };
    return { ...base, ship: { ...base.ship, log: chaseLog(base, `${who} undocks from the highport, ${c.mission}: we can't follow (${chased.toLowerCase()}).`) } };
  }
  return { ...chased, ship: { ...chased.ship, log: chaseLog(chased, `${who} undocks from the highport, ${c.mission}: we follow her.`) } };
}

/** Target a ship: her course fixed from now on (chase.ts trackOf). */
function targetShip(g: GameState, c: Contact, system: import("@planethex/gen/system").StarSystem, bodies: Body[], hr: number): GameState {
  const track = trackOf(c, system, bodies, hr, (x, h) => contactPosition(x, (l) => positionOf(l, system, bodies), h));
  const tg: Target = { id: c.id, at: g.at, name: c.name, kind: c.kind, tons: c.tons, transponder: c.transponder, mission: c.mission, track, ...(c.fleet ? { fleet: c.fleet } : {}),
    ...(!("from" in c.place) && c.place.mode === "docked" && !c.track ? { docked: true } : {}) };
  return { ...g, ship: { ...g.ship, target: tg } };
}

/** Set an intercept on the target: the first part to where she comes within range (or all of it, if she's within range already). */
function chaseTarget(g: GameState): GameState | string {
  const tg = g.ship.target!;
  const { system, bodies, hr } = nowSystem(g);
  const us = ourState(g, system, bodies, tg.track.frame);
  const ic = intercept(tg.track, hr, us.p, us.v);
  if ("why" in ic) return ic.why;
  const first = ic.rangeAt > 0.01 && ic.rangeAt < ic.hours - 0.01;
  const trip = first ? interceptPart(ic.path, 0, ic.rangeAt) : interceptPart(ic.path, 0, ic.hours);
  const chase: Chase = { stage: first ? "to-range" : "to-meet", path: ic.path, hours: ic.hours, start: hr, rangeAt: ic.rangeAt, off: ic.off };
  const next = g.ship.trip ? newCourse(g, trip) : setOff(g, trip);
  return { ...next, ship: { ...next.ship, chase } };
}

/**
 * Close in on her from keeping station: to a kilometre off, unless she hails us on the way (nervous, or a lost ship's
 * crew calling for help). `answered`: her hail has been answered, so straight in.
 */
function closeIn(g: GameState, answered = false): GameState {
  const tg = g.ship.target!, { hail: _h, ...ch } = g.ship.chase!;
  // A lost ship's crew always call (missionplay.ts rescuePlea); nobody aboard her to get nervous if they're dead,
  // frozen or taken off (nobodyAboard).
  // A rival searcher always has her say (missionplay.ts rivalWords).
  const rival = rivalOf(g, tg.id);
  const hail = answered ? null : rescuePlea(g, tg.id) ?? (rival ? rivalWords(rival.r, tg.name, tg.kind) : nobodyAboard(g, tg.id) ? null : nervousHail(tg, !!g.ship.dark, Math.random));
  const d = Math.hypot(...ch.off), u: Vec = d > 0 ? [ch.off[0] / d, ch.off[1] / d] : [1, 0];
  // She hails before we're in close: at about two thousand km.
  const to: Vec = hail ? [u[0] * Math.min(d, 2_000), u[1] * Math.min(d, 2_000)] : [u[0] * CLOSE_KM, u[1] * CLOSE_KM];
  const { hr } = nowSystem(g);
  const moved = newCourse(g, escortTrip(tg, hr, ch.off, to));
  return { ...moved, ship: { ...moved.ship, chase: { ...ch, stage: "closing", off: to, ...(hail ? { hail } : {}) }, log: chaseLog(moved, `Closing in on the ${tg.name}.`) } };
}

/** A ship in the traffic here now, by id. */
function contactNow(g: GameState, id: string): Contact | undefined {
  const u = S.universe;
  if (!u || g.ship.jump) return undefined;
  const { bodies } = nowSystem(g);
  return contactsIn(u, hereOf(u, g), bodies, now(g), dayOf).find((c) => c.id === id);
}

/** How far a lost ship found on a search is from ours now, km (missionplay.ts besideBlock); undefined if she isn't here. */
function herKm(g: GameState, p: Patron): number | undefined {
  const u = S.universe;
  if (!u || g.ship.jump || p.mission.rescue?.at !== g.at) return undefined;
  const { system, bodies, hr } = nowSystem(g);
  const c = contactsIn(u, hereOf(u, g), bodies, now(g), dayOf).find((x) => x.id === `m|${p.id}|w`);
  if (!c) return undefined;
  const t = g.ship.trip, us = t ? tripPosition(t, progress(t), system, bodies) : shipPlace(g.ship.loc, system, bodies);
  return kmBetween(us, contactPosition(c, (l) => positionOf(l, system, bodies), hr));
}

/** A lost ship found on a search, too far off to work on: targeted and intercepted in one (missionplay.ts besideBlock). */
function interceptHer(g: GameState, pid: string): GameState | string {
  if (g.ship.combat) return "In a fight";
  const c = contactNow(g, `m|${pid}|w`);
  if (!c) return "She is no longer in the traffic";
  const blocked = chaseBlocked(g);
  if (blocked) return blocked;
  const { system, bodies, hr } = nowSystem(g);
  const t = targetShip(g, c, system, bodies, hr), r = chaseTarget(t);
  if (typeof r === "string") return r;
  return { ...r, ship: { ...r.ship, log: chaseLog(r, `Set an intercept on the ${c.name}: beside her in ${travelLabel(r.ship.chase!.hours!)}.`) } };
}

/** A find on the sensors (a derelict, a pod), targeted and intercepted in one: the Close in on its notice. */
function interceptFind(g: GameState, id: string): GameState | string {
  if (g.ship.combat) return "In a fight";
  const u = S.universe;
  if (!u) return "The map isn't loaded";
  const { system, bodies, hr } = nowSystem(g);
  const c = contactsIn(u, hereOf(u, g), bodies, now(g), dayOf).find((x) => x.derelict === id);
  if (!c) return "She is no longer on the sensors";
  const blocked = chaseBlocked(g);
  if (blocked) return blocked;
  const r = chaseTarget(targetShip(g, c, system, bodies, hr));
  if (typeof r === "string") return r;
  return { ...r, ship: { ...r.ship, log: chaseLog(r, `Set an intercept on the ${c.name}: beside her in ${travelLabel(r.ship.chase!.hours!)}.`) } };
}

/** Why the ship can't set off after another now, or null (the chase controls). */
function chaseBlocked(g: GameState): string | null {
  const t = g.ship.trip, loc = g.ship.loc;
  return g.ship.combat ? "In a fight: the ship manoeuvres at Sensors"
    : g.ship.court && !t ? "The court must be heard first"
    : !t && holdsShip(g) ? `Busy: ${busyText(g)}`
    : t && t.km < LOCAL_KM && !t.escort && !t.path ? "Docking or landing: wait until it's done"
    : !t && (loc.mode === "docked" || loc.mode === "landed") ? "From a berth: lift off or undock first"
    : null;
}

/**
 * The chase controls for a ship, on Piloting and on Sensors alike (the user's, 9 December 2026: dealing with a ship
 * meant going back and forth between the two): target her; then intercept, close in, break off or drop her.
 */
function chaseHtml(g: GameState, c: Contact): string {
  const tg = g.ship.target, isTarget = tg?.id === c.id && tg.at === g.at;
  if (!isTarget) return `<button type="button" class="act" data-target="${esc(c.id)}">Target her</button>
    <p class="m">Her course from now on is fixed: she stays in our list, where she is, until she docks, lands or jumps out, or we drop her or set another course.</p>`;
  const { system, bodies, hr } = nowSystem(g);
  const when = (h: number) => whenOf(later(now(g), Math.max(0, h - hr)));
  const ch = g.ship.chase, end = tg!.track.end, stage = ch?.stage;
  const ends = end.kind === "jump" ? `She jumps out at the limit ${when(end.at)}.` : end.kind === "dock" ? `She docks at ${esc(end.where ?? "the highport")} ${when(end.at)}.`
    : end.kind === "land" ? `She lands ${when(end.at)}.` : tg!.docked ? "She's docked at the highport. An intercept keeps station off the highport: nothing can be done to her while she's docked, and when she undocks we follow her."
    : "She stays where she is.";
  let act = "";
  if (!ch) {
    const blocked = chaseBlocked(g), us = ourState(g, system, bodies, tg!.track.frame), ic = blocked ? null : intercept(tg!.track, hr, us.p, us.v);
    const cant = blocked ?? (ic && "why" in ic ? ic.why : null);
    act = cant ? `<button type="button" class="act" disabled title="${esc(cant)}">No intercept possible</button><p class="loss">${esc(cant)}.</p>`
      : `<button type="button" class="act" data-intercept="1">Intercept · ${travelLabel((ic as { hours: number }).hours)}</button>
         <p class="m">${(ic as { rangeAt: number }).rangeAt > 0 ? `Within range (${CHASE_RANGE_KM.toLocaleString()} km) ${when(hr + (ic as { rangeAt: number }).rangeAt)}: a time skip stops there. ` : ""}Beside her, matching her course, ${when(hr + (ic as { hours: number }).hours)}.</p>`;
  } else if (stage === "to-range") act = `<p>Intercepting: within range ${when((ch.start ?? hr) + (ch.rangeAt ?? 0))} (a time skip stops there), beside her ${when((ch.start ?? hr) + (ch.hours ?? 0))}.</p>`;
  else if (stage === "to-meet") act = `<p>Within range, closing to keep station beside her: there ${when((ch.start ?? hr) + (ch.hours ?? 0))}.</p>`;
  else if (stage === "alongside") act = `<p>Keeping station on her, ${kmLabel(Math.hypot(...ch.off))} off.</p>
    <button type="button" class="act" data-closein="1">Close in · ${travelLabel(closeHours(Math.hypot(...ch.off)))}</button>
    <p class="m">To a kilometre off. She may not like it, and hail us.</p>`;
  else if (stage === "closing") act = `<p>Closing in on her.</p>`;
  else if (stage === "close") act = `<p>A kilometre off her, keeping station.</p>`;
  else if (stage === "hailed") act = `<p>She has hailed us: answer above.</p>`;
  return `${act}<p class="m">${ends}</p>
    ${ch ? `<button type="button" class="small" data-chaseoff="1">Break off the chase</button>` : `<button type="button" class="small" data-targetdrop="1">Drop the target</button>`}
    <p class="m">Setting any other course gives her up too.</p>`;
}

/** She hailed us as we closed in: our answer, on Piloting and Sensors alike. */
function hailHtml(g: GameState): string {
  const ch = g.ship.chase, tg = g.ship.target;
  if (ch?.stage !== "hailed" || !tg) return "";
  // A lost ship found (missionplay.ts): her crew want rescuing, not an encounter.
  if (lostShipJob(g, tg.id)) return `<div class="event"><p class="world"><b>The ${esc(tg.name)} hails us</b></p><p>${esc(ch.hail ?? "")}</p>
    <button type="button" class="act" data-answer="help">We're here to help · close in</button>
    <p class="m">To a kilometre off her. Then take her crew or cargo aboard, or put a prize crew aboard to bring her in.</p></div>`;
  return `<div class="event"><p class="world"><b>The ${esc(tg.name)} hails us</b></p><p>${esc(ch.hail ?? "")}</p>
    <button type="button" class="small" data-answer="letgo">Let her go</button> <button type="button" class="act" data-answer="encounter">Begin the encounter</button>
    <p class="m">Letting her go ends the chase here. The encounter is at Sensors: hail her, demand she heave to, or open fire.</p></div>`;
}

/**
 * The buttons chaseHtml and hailHtml draw. `after` redraws the panel; `onIntercept` follows an intercept just set
 * (Piloting frames the course); `onEncounter` follows our choosing the encounter (Piloting goes to Sensors).
 */
function wireChase(root: HTMLElement, after: () => void, onIntercept?: (g: GameState) => void, onEncounter?: () => void): void {
  const act = (f: (g: GameState) => GameState | string) => {
    if (S.game!.ship.combat) return;
    const r = f(S.game!);
    if (typeof r === "string") { showMessage(r); return; }
    writeGame(r);
    after();
  };
  const on = (sel: string, f: (b: HTMLButtonElement) => void) => { for (const b of root.querySelectorAll<HTMLButtonElement>(sel)) b.addEventListener("click", () => { if (!b.disabled) f(b); }); };
  on("button[data-target]", (b) => act((g) => {
    const c = contactNow(g, b.dataset.target!);
    if (!c || !S.universe) return "That ship is no longer in the traffic";
    const { system, bodies, hr } = nowSystem(g);
    const next = targetShip(g, c, system, bodies, hr);
    const who = identified(c, g, S.crew) ? `the ${c.kind} ${c.name}` : "an unidentified ship";
    return { ...next, ship: { ...next.ship, log: chaseLog(next, `Targeted ${who}: her course is plotted, and she's in our list until she docks, lands or jumps.`) } };
  }));
  on("button[data-intercept]", () => act((g) => {
    const r = chaseTarget(g);
    if (typeof r === "string") return r;
    onIntercept?.(r);
    return { ...r, ship: { ...r.ship, log: chaseLog(r, `Set an intercept on the ${r.ship.target!.name}: beside her in ${travelLabel(r.ship.chase!.hours!)}.`) } };
  }));
  on("button[data-closein]", () => act((g) => closeIn(g)));
  on("button[data-chaseoff]", () => act((g) => {
    const s = g.ship.trip && (g.ship.trip.path || g.ship.trip.escort) ? stopHere(g) : g;
    const { chase: _c, target: tg, ...ship } = s.ship;
    return { ...s, ship: { ...ship, log: chaseLog(s, `Broke off the chase${tg ? ` of the ${tg.name}` : ""}.`) } };
  }));
  on("button[data-targetdrop]", () => act((g) => {
    const s = g.ship.trip && (g.ship.trip.path || g.ship.trip.escort) ? stopHere(g) : g;
    const { chase: _c, target: _t, ...ship } = s.ship;
    return { ...s, ship };
  }));
  on("button[data-answer]", (b) => {
    const how = b.dataset.answer;
    if (how === "help") act((g) => closeIn({ ...g, ship: { ...g.ship, log: chaseLog(g, `Answered the ${g.ship.target?.name ?? "ship"}: we're here to help.`) } }, true));
    else if (how === "letgo") act((g) => {
      const s = g.ship.trip ? stopHere(g) : g, name = g.ship.target?.name ?? "ship";
      const { chase: _c, target: _t, ...ship } = s.ship;
      return { ...s, ship: { ...ship, log: chaseLog(s, `We let the ${name} go.`) } };
    });
    else if (how === "encounter") {
      const g = S.game!, tg = g.ship.target, ch = g.ship.chase;
      if (!tg || !ch) return;
      writeGame({ ...g, ship: { ...g.ship, chase: { ...ch, stage: "close" } } });
      gunTarget = tg.id;
      if (onEncounter) onEncounter(); else after();
    }
  });
}

/** The heavier ships the law sends once its usual ones have been beaten (law.ts lawShips), for a fight's start. */
function lawFleet(g: GameState, tier?: number): { ships?: { name: string; weight: number }[]; temper?: { holdAt: number; stopAt: number; breakOff: number } } {
  // Warships sent after a ship that has beaten the law's own: they fire everything, and stop only when she surrenders.
  // A tier (Test combat): 0 the usual ships, 1 to 3 the heavier ones.
  const ships = tier !== undefined ? (tier > 0 ? LAW_TIERS[tier - 1]! : null) : S.universe ? lawShips(g, hereOf(S.universe, g)) : null;
  return ships ? { ships, temper: { holdAt: 0, stopAt: 0, breakOff: 0.2 } } : {};
}

/** Combat training's choices (Sensors): who they are, how it starts, the range, their crews and their ships. Kept while the game runs. */
const TRAIN_FOES: [FoeId, string][] = [["pirates", "Pirates"], ["vargr", "Vargr corsairs"], ["raiders", "Raiders"], ["zhodani", "A Zhodani patrol"],
  ["swordWorlds", "A Sword Worlds patrol"], ["rebels", "Rebels"], ["terrorists", "Terrorists"], ["patrol", "The system patrol"], ["hunters", "Pirate hunters"],
  ["merchant", "A merchant: runs, and yields when hurt"]];
const trainPick: { foe: FoeId; start: Training["start"]; range: string; chosen: boolean; rows: { design: string; count: number }[]; group: "" | "force" | "none"; tier: number; skill: string } =
  { foe: "pirates", start: "hail", range: "", chosen: false, rows: [{ design: "Free Trader", count: 1 }], group: "", tier: 0, skill: "" };

/** The Combat training sheet (Sensors): drawn when something on it changes, not on the panel's timer. */
function trainingHtml(): string {
  const p = trainPick, law = p.foe === "patrol" || p.foe === "hunters";
  const opt = (v: string, label: string, on: string) => `<option value="${esc(v)}" ${v === on ? "selected" : ""}>${esc(label)}</option>`;
  const sizes: [string, (t: number) => boolean][] = [["Small craft and fighters", (t) => t < 100], ["Ships", (t) => t >= 100 && t <= 2000], ["Capital ships", (t) => t > 2000]];
  const designs = (on: string) => sizes.map(([l, f]) => `<optgroup label="${l}">${DESIGNS.filter((d) => f(d.tons)).map((d) => opt(d.name, `${d.name} · ${d.tons.toLocaleString()} t`, on)).join("")}</optgroup>`).join("");
  const total = p.rows.reduce((t, r) => t + r.count, 0);
  const starts: [Training["start"], string][] = [["hail", "They hail us"], ["trap", "A trap: they spring it at Close, catching us unawares"], ["demand", "We call on them to heave to"], ["fire", "We open fire without warning"]];
  const tiers: [string, string][] = [["0", "Their usual ones"], ["1", "Escorts and a mercenary cruiser"], ["2", "Frigates and a battle cruiser"], ["3", "A light cruiser"]];
  const skills: [string, string][] = [["", "As theirs would be"], ["0", "Green (skill 0)"], ["1", "Trained (skill 1)"], ["2", "Veterans (skill 2)"], ["3", "Elite (skill 3)"]];
  return `<h3 class="top">Combat training</h3>
    <p class="note">A simulation: the ${esc(SHIP.name)} as she is now (her hull, damage, crew and software) against whoever is chosen. Nothing in it touches the game: no damage, wounds, fuel, ammunition, money, cargo or law is kept, and no time passes. There's no jumping out of it.</p>
    <fieldset><legend>Them</legend>
      <label class="row">Who they are <select id="tr-foe">${TRAIN_FOES.map(([v, l]) => opt(v, l, p.foe)).join("")}</select></label>
      <label class="row">How it starts <select id="tr-start">${starts.map(([v, l]) => opt(v, l, p.start)).join("")}</select></label>
      <label class="row">Range <select id="tr-range">${opt("", p.start === "trap" ? "Close" : "Medium", p.range)}${(["adjacent", "close", "short", "medium", "long", "veryLong", "distant"] as Band[]).map((b) => opt(b, BAND_NAME[b], p.range)).join("")}</select></label>
      <label class="row">Their crews <select id="tr-skill">${skills.map(([v, l]) => opt(v, l, p.skill)).join("")}</select></label>
    </fieldset>
    <fieldset><legend>Their ships</legend>
      <label class="row"><input type="radio" name="tr-ships" value="come" ${p.chosen ? "" : "checked"}> As they'd come</label>
      ${p.chosen ? "" : `<label class="row">Group <select id="tr-group">${opt("", "As the dice and our strength say", p.group)}${opt("force", "A group, whatever our strength", p.group)}${opt("none", "One ship only", p.group)}</select></label>
        ${law ? `<label class="row">Their ships <select id="tr-tier">${tiers.map(([v, l]) => opt(v, l, String(p.tier))).join("")}</select></label>` : ""}`}
      <label class="row"><input type="radio" name="tr-ships" value="chosen" ${p.chosen ? "checked" : ""}> These ships</label>
      ${p.chosen ? `${p.rows.map((r, i) => `<div class="row inline-row">
          <select data-tr-design="${i}">${designs(r.design)}</select>
          <input type="number" min="1" max="12" value="${r.count}" data-tr-count="${i}" style="width:4em" aria-label="How many">
          ${p.rows.length > 1 ? `<button type="button" class="small" data-tr-del="${i}" title="Take this line out">×</button>` : ""}</div>`).join("")}
        ${p.rows.length < 6 && total < 12 ? `<button type="button" class="small" id="tr-add">Add another design</button>` : ""}
        <p class="m">${total} ship${total === 1 ? "" : "s"}, 12 at most. Small craft come as fighters (a pilot and gunners, nobody to board with); ships with crews to board.</p>` : ""}
    </fieldset>
    <p><button type="button" class="act" id="tr-go">Start training</button></p>`;
}

/** Combat training's sheet wired once (Sensors): each change kept, and the sheet drawn again. */
function wireTraining(sheet: HTMLElement, redraw: () => void): void {
  sheet.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement, p = trainPick;
    if (el.id === "tr-foe") { p.foe = el.value as FoeId; p.tier = 0; }
    else if (el.id === "tr-start") p.start = el.value as Training["start"];
    else if (el.id === "tr-range") p.range = el.value;
    else if (el.id === "tr-skill") p.skill = el.value;
    else if (el.id === "tr-group") p.group = el.value as "" | "force" | "none";
    else if (el.id === "tr-tier") p.tier = Number(el.value);
    else if (el.name === "tr-ships") p.chosen = el.value === "chosen";
    else if (el.dataset.trDesign) p.rows[Number(el.dataset.trDesign)]!.design = el.value;
    else if (el.dataset.trCount) {
      // Twelve ships at most in all, not twelve a line: the other lines' ships count against it.
      const i = Number(el.dataset.trCount), others = p.rows.reduce((t, r, j) => t + (j === i ? 0 : r.count), 0);
      p.rows[i]!.count = Math.max(1, Math.min(12 - others, Math.round(Number(el.value)) || 1));
    }
    else return;
    redraw();
  });
  sheet.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.id === "tr-add") { trainPick.rows.push({ design: trainPick.rows.at(-1)?.design ?? "Free Trader", count: 1 }); redraw(); }
    else if (b.dataset.trDel) { trainPick.rows.splice(Number(b.dataset.trDel), 1); redraw(); }
    else if (b.id === "tr-go") startTrainingNow();
  });
}

/** Combat training begins (combat/game.ts startTraining): fought at Sensors like any fight. */
function startTrainingNow(): void {
  if (!S.game || S.game.ship.combat) return;
  const p = trainPick;
  writeGame(startTraining(S.game, S.crew, { foe: p.foe, start: p.start, ...(p.range ? { range: p.range as Band } : {}),
    ...(p.chosen ? { ships: p.rows.map((r) => ({ ...r })) } : { ...(p.group ? { group: p.group } : {}), ...(p.tier ? { tier: p.tier } : {}) }),
    ...(p.skill !== "" ? { skill: Number(p.skill) } : {}) }, Date.now() % 1_000_000));
  switchTo("gunnery");
}

/** Developing (window.__pirates() in the console): a real fight now, as an encounter would start one. */
function devFight(): void {
  if (!S.game || S.game.ship.combat || S.game.ship.jump) return;
  const seed = Date.now() % 100_000;
  const trap = Math.random() < 1 / 3;
  const hostile: FoeId | null = !trap && Math.random() < 0.5 ? "raiders" : null;
  writeGame(trap ? startFight(S.game, seed, { range: "close", cause: "A pirate's trap (test)", surprise: true })
    : hostile ? startFight(S.game, seed, { foe: hostile, cause: `${foeOf(hostile).label} (test)` })
    : startFight(S.game, seed, { cause: "Pirates (test)" }));
  switchTo("gunnery");
}

/** Those dead in `after` who weren't in `before` (crew.ts dead). */
const newlyDead = (before: readonly CrewMember[], after: readonly CrewMember[]): CrewMember[] => {
  const was = new Set(before.filter((m) => m.dead).map((m) => m.name));
  return after.filter((m) => m.dead && !was.has(m.name));
};

/** The fight stood down at Sensors: its outcome applied; jumped out, the jump made. */
function standDown(g0: GameState): GameState {
  const c = g0.ship.combat;
  // Its log kept, to read over afterwards (Sensors' Last fight tab).
  const g: GameState = c ? { ...g0, ship: { ...g0.ship, lastFight: { date: g0.date, title: c.outcome ? outcomeText(c) : "Called off",
    ...(c.training ? { training: true } : {}), log: c.log,
    names: Object.fromEntries([...enemiesOf(c).map((p) => [p.key, p.ship.name] as const), ...(c.fallen ?? []).map((f) => [f.key, f.ship.name] as const)]) } } } : g0;
  // Training touches nothing: put away, and that's all (the log kept).
  if (c?.training) { const shut = closeCombat(g); return { ...shut, ship: { ...shut.ship, lastFight: g.ship.lastFight } }; }
  let after = closeCombat(g);
  // Those lost in a boarding fight (killed, or captured and gone with her: engine.ts loseOurs) leave the crew first.
  const lostNames = new Set(c?.ships.player.lost ?? []);
  const lost = S.crew.filter((m) => lostNames.has(m.name));
  if (lost.length) {
    S.crew = S.crew.filter((m) => !lostNames.has(m.name));
    after = estateOfTheDead(after, lost, mortgageState(after).paidOff);
    writeCrew(after.ship.crewSeed, S.crew);
    const lines = lost.map((m) => `${m.name} (${m.postName || "crew"}) was lost in the boarding fight.`);
    after = { ...after, ship: { ...after.ship, log: [...lines.map((l) => `${logDate(after)} ${l}`).reverse(), ...(after.ship.log ?? [])].slice(0, LOG_CAP) } };
  }
  // The fight's wounds on the crew (injury.ts): the dead leave it, never all of them.
  const hits = (c?.ships.player.injuries ?? []).filter((h) => !lostNames.has(h.name));
  if (hits.length) {
    const w = applyWounds(S.crew, hits, after.date);
    // The dead's ship shares go to the ship's additional shares (once it is paid off, they just go), and their pooled
    // credits stay as the ship's (funds.ts). They stay aboard, dead, until replaced (crew.ts dead).
    after = estateOfTheDead(after, newlyDead(S.crew, w.crew), mortgageState(after).paidOff);
    // First aid as the fight ends (injury.ts): within the minute, worst hurt first, best Medic first.
    const fa = firstAid(w.crew, hits, after.date, (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 6) + 1).reduce((a, b) => a + b, 0), moraleDM(after));
    const r = { crew: fa.crew, lines: [...w.lines, ...fa.lines] };
    S.crew = r.crew;
    writeCrew(after.ship.crewSeed, S.crew);
    after = { ...after, ship: { ...after.ship, log: [...r.lines.map((l) => `${logDate(after)} ${l}`).reverse(), ...(after.ship.log ?? [])].slice(0, LOG_CAP) } };
  }
  // An attack of ours on a lawful ship (law.ts): who saw, and what the authorities do about it.
  // Not a ship with nobody aboard (a mission's wreck, called on before that was stopped): no crime, nobody to tell.
  // Each of theirs by her own kind (combat/engine.ts ShipKind): the lawful ones we attacked, a target and her escort.
  // The patrol come for us and fired on is an attack of ours too (the user's, 15 December 2026: shooting at the police
  // is an offence, whoever started it; review 4.3a had it add nothing).
  const shotLaw = !!c && c.by !== "player" && firedOn(c);
  const lawfulHit = c ? theirShips(c).filter((x) => (c.by === "player" ? x.kind.lawful : shotLaw && x.kind.foe === "patrol")) : [];
  if ((c?.by === "player" || shotLaw) && lawfulHit.length && c.outcome && c.outcome !== "jumped" && S.universe && !nobodyAboard(after, c.contact ?? "")) {
    const u = S.universe, here = hereOf(u, after);
    // One of them left to report it: not destroyed, nor (the last of them) scuttled, paid off or threatened into
    // silence (combat/game.ts hushCrew).
    const final = c.focus ?? "e0";
    const survived = lawfulHit.some((x) => x.outcome !== "pirates destroyed" && !(x.key === final && (c.scuttled || c.hush?.ok)));
    // A ship destroyed may still have got a distress call off: her Comms (2D+1, 8+) against our sensor operator's jamming.
    // So may one we silenced afterwards, if she ran first (a merchant calls for help as she runs).
    let distress = false;
    if (c.outcome === "pirates destroyed" || c.scuttled || (c.hush?.ok && c.fleeing)) {
      let x = (c.seed ^ 0x9e3779b9) >>> 0;
      const d = () => { x = (Math.imul(x ^ (x >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; return Math.floor((x / 4294967296) * 6) + 1; };
      const hers = d() + d() + 1, ours = d() + d() + c.ships.player.crew.sensors.dm + c.ships.player.sensorDM;
      distress = hers >= 8 && hers > ours;
    }
    const witnesses = bystanders(after).filter((b) => b.id !== c.contact && Math.hypot(b.dx, b.dy) <= 50_000 && !emptyHulk(after, b.id)).length;
    // Reported to whoever's space it happened in (law.ts): the last attack in their space, for "moving on".
    const auth = authorityOf(here, u), last = lawNow(after, auth).lastAttack, lastAt = last ? u.byHex.get(last.at) : undefined;
    // An attack on a mission's own target is the mission's (missionplay.ts): a pardon covers it.
    const mission = missionOfAttack(g0, c.contact);
    // Firing back at the patrol of a power our letter of marque is against: the letter covers it, as it would an attack.
    const cover = shotLaw ? coverOf(after, u, here, {}) : null;
    const r = reportAttack(after, { auth, at: here.at, where: here.name, port: starportOf(here.uwp, here.seed).cls, victim: victimOf(c),
      survived, distress, witnesses, named: !after.ship.dark, circumstance: fightCircumstance(c), ...(lawfulHit.some((x) => x.kind.foe === "patrol") ? { onLaw: true } : {}), ...(c.marque ? { marque: true, marqueBy: c.marque.issuer } : shotLaw && cover ? { marque: true, marqueBy: cover.issuer } : {}), ...(lastAt ? { parsecs: parsecs(here, lastAt) } : {}),
      lawLevel: here.profile.law, ...(mission ? { mission } : {}) });
    after = { ...r.g, ship: { ...r.g.ship, log: [...r.lines.map((l) => `${logDate(after)} ${l}`).reverse(), ...(r.g.ship.log ?? [])].slice(0, LOG_CAP) } };
  }
  // The missions' goals the fight met (missionplay.ts): a target dealt with, pirates beaten in an area, captives taken.
  if (c && !c.training) after = missionAfterFight(after, c, S.crew);
  const plot = g.ship.plot, u = S.universe;
  if (c?.outcome !== "jumped" || !plot || !u) return after;
  const next = u.byHex.get(plot.to);
  if (!next) return after;
  // Jumped out under way: the trip stops where she is, and the jump is made from there.
  if (after.ship.trip) after = stopHere(after);
  // The fight checked the fuel as it went; this is the last word before the drive fires.
  const here = hereOf(u, after);
  if (after.ship.fuel < jumpFuel(parsecs(here, next))) return { ...after, ship: { ...after.ship, log: [`${logDate(after)} Not enough fuel left to jump.`, ...(after.ship.log ?? [])] } };
  // A jump in a hurry is a level harder (Core p171), and a damaged jump drive DM-2 more (p170); inside a jump shadow
  // DM-4, or DM-8 within 10 diameters (Companion p149).
  return engageJump(after, u, here, next, plot.target, { shadow: shipShadow(after), extra: [
    { label: "in a hurry, in a fight", dm: -2 },
    ...((c.ships.player.crits.jdrive ?? 0) === 1 ? [{ label: "jump drive damaged", dm: -2 }] : []),
    // A jumpbreaker missile's hit, this round or last (High Guard p37).
    ...(c.jumpbreaker !== undefined && c.jumpbreaker >= c.round - 1 ? [{ label: "jumpbreaker", dm: -8 }] : []),
  ] });
}

function astrogation(): () => void {
  const u = S.universe!, here = hereOf(u, S.game!);
  const view = document.createElement("section");
  view.className = "view";
  const side = document.createElement("aside");
  side.className = "side";
  content.append(view, side);

  const fuelPerJump = (pc: number) => Math.round(0.1 * SHIP.tons * pc);
  const g0 = S.game!;
  const isClear = shipClear(g0) && !g0.ship.trip, depth = isClear ? 0 : shipShadow(g0);
  const grounded = g0.ship.loc.mode === "docked" || g0.ship.loc.mode === "landed";
  // Where in the next system the jump is aimed (set for each course drawn, below): the main world unless chosen otherwise.
  const running = (g0.ship.busy?.tasks ?? []).find((t) => t.plot)?.plot;
  let aim = "main";

  const aimName = (w: World, key: string, date: string): string => aimNameOf(u, w, key, date);

  // The find box's suggestions, made once and kept out of the side panel. Rebuilt with the panel, as they were, every
  // pick tore down thousands of options under the open dropdown, and Chromium took half a minute over it (the whole
  // galaxy has thousands of worlds): the terminal hung on clicking a suggestion.
  const worldList = document.createElement("datalist");
  worldList.id = "worlds";
  worldList.innerHTML = [...u.worlds].sort((a, b) => a.name.localeCompare(b.name)).map((w) => `<option value="${esc(w.name)}">${w.at}</option>`).join("");
  view.append(worldList);

  const render = (target: World | null, course: World[] | null) => {
    astroTarget = target?.at ?? null;
    // Shared with the bridge, for the rumours on the route (route.ts routeStopsOf).
    try { if (astroTarget) localStorage.setItem(ROUTE_TARGET_KEY, astroTarget); else localStorage.removeItem(ROUTE_TARGET_KEY); } catch { /* no storage */ }
    let plot = `<p class="note">Click a system, or find one by name, to plot a course. Drag to pan, wheel to zoom.</p>`;
    // With a course: the next jump's card (its aim and its Plot or Jump button), shown first, and the stops on the way.
    let card = "", stops = "";
    if (target) {
      const d = parsecs(here, target);
      if (!course) {
        // Why not: a gap too wide to jump, or nowhere to refuel on the way.
        const anyCourse = plotCourse(u, here, target, SHIP.jump);
        plot = `<dl><dt>Distance</dt><dd>${d} pc</dd></dl><p class="note">No course: ${anyCourse
          ? `the jumps are short enough, but the ship can't refuel on the way (${anyCourse.length - 1} jumps, through systems with no starport fuel${SHIP.fuelScoops ? " or gas giant" : ""}${SHIP.fuelScoops ? "" : "; this ship has no fuel scoops to skim gas giants"}).`
          : `there is a gap wider than Jump-${SHIP.jump} on the way.`}</p>`;
      } else {
        const legs = course.slice(1).map((s, i) => ({ to: s, pc: parsecs(course[i]!, s) }));
        const next = legs[0]!;
        // A body picked in the list for this system wins, so a redraw never undoes the choice; then a plot to it, under
        // way or made (so its Cancel button stays with it); else the main world, or at a stop on the way whose port sells
        // no fuel, a gas giant to skim (the user's, 29 November 2026). Only for this system: an aim picked or plotted for
        // the stop before isn't carried on to the next.
        const giant = legs.length > 1 && SHIP.fuelScoops && !portFuelOf(next.to) ? jumpTargets(u, next.to, g0.date).find((b) => b.kind === "giant") : undefined;
        // Picked only for the next jump: once a jump has been made since, it's forgotten.
        if (astroAim && astroAim.since !== lastArrival(g0)) astroAim = null;
        aim = (astroAim?.at === next.to.at ? astroAim.key : null)
          ?? (running?.to === next.to.at ? running.target : null)
          ?? (g0.ship.plot?.to === next.to.at ? g0.ship.plot.target : null) ?? giant?.key ?? "main";
        if (!jumpTargets(u, next.to, g0.date).some((b) => (b.main ? "main" : b.key) === aim)) aim = "main";
        const need = fuelPerJump(next.pc);
        const plotted = g0.ship.plot && g0.ship.plot.to === next.to.at && g0.ship.plot.target === aim ? g0.ship.plot : null;
        const enough = S.game!.ship.fuel >= need;
        const plotting = (S.game!.ship.busy?.tasks ?? []).find((t) => t.plot);
        plot = `
          <dl><dt>Distance</dt><dd>${d} pc</dd>
            <dt>Jumps</dt><dd>${legs.length}, about ${legs.length} week${legs.length > 1 ? "s" : ""}</dd></dl>`;
        // Each stop on the way, the destination last: opened, the system's details and its map; the next one open.
        stops = `<h3>Stops</h3><ol class="stops">${legs.map((l, i) => `<li><details${i === 0 ? " open" : ""}>
            <summary><b>${esc(l.to.name)}</b>${l.to === target ? " (destination)" : ""} <span class="m">J-${l.pc} · ${fuelPerJump(l.pc)} t · refuel: ${refuel(l.to, "main")}</span></summary>
            ${worldInfo(u, l.to)}
            <button type="button" class="small viewstop" data-at="${l.to.at}">View ${esc(l.to.name)}'s system map</button>
          </details></li>`).join("")}</ol>`;
        card = `
          <div class="nextjump">
          <h3>Next jump</h3>
          <p class="world"><b>J-${next.pc} to ${esc(next.to.name)}</b> <span class="m">${need} t fuel${legs.length > 1 ? ` · 1 of ${legs.length}` : ""}</span></p>
          <label class="m" for="aim">Arrive at</label>
          <select id="aim" class="aim">${jumpTargets(u, next.to, g0.date).map((b) =>
            `<option value="${b.main ? "main" : b.key}" ${((b.main ? "main" : b.key) === aim) ? "selected" : ""}>${esc(b.name)}${b.main ? " (main world)" : b.kind === "giant" ? " (gas giant)" : b.kind === "moon" ? " (moon)" : ""}</option>`).join("")}
          </select>
          <p class="m">Fuel there: ${refuel(next.to, aim)}</p>
          ${(() => {
            // Not the main world: how far it is from there to the port, at our Thrust (playtest: 19 days from Hefry-2, with passengers and a deadline aboard).
            if (aim === "main") return "";
            const bs = jumpTargets(u, next.to, g0.date), b = bodyByKey(bs, aim), m = bs.find((x) => x.main);
            if (!b || !m || !SHIP.thrust) return "";
            const h = hoursToStop(Math.hypot(b.x - m.x, b.y - m.y) * AU_KM, SHIP.thrust);
            return h >= 24 ? `<p class="loss">${esc(b.name)} is ${travelLabel(h)} from ${esc(m.name)} at Thrust ${SHIP.thrust} (as the two lie today).</p>` : "";
          })()}
          ${plotted ? `<p class="roll ${plotted.ok ? "ok" : "bad"}">${esc(plotted.check)}</p>` : ""}
          ${!enough ? `<p class="loss">Not enough fuel for this jump: it needs ${need} t and the tanks hold ${Math.round(S.game!.ship.fuel)} t. The course can be plotted; buy fuel at Engineering, or skim or take on water at Piloting, before jumping.</p>` : ""}
          ${plotting && plotting.plot!.to === next.to.at && plotting.plot!.target === aim
              ? `<button type="button" class="act" disabled>${esc(plotting.label)}…</button>
                 <button type="button" class="small" id="cancelplot">Cancel the plot</button>
                 <p class="note">Under way: ${esc(busyText(S.game!))}. The bridge HUD can fast-forward it.</p>`
            : plotting
              ? `<button type="button" class="act" id="plot">Plot this instead</button>
                 <p class="note">${esc(plotting.label)} is under way; this stops it and plots the jump here instead.</p>`
            : !plotted || !plotted.ok
              ? `<button type="button" class="act" id="plot">${plotted ? "Plot again" : "Plot the jump"}</button>
                 <details class="why"><summary>Why?</summary><p class="note">Easy (4+) Astrogation, EDU, ${next.pc} parsec${next.pc > 1 ? "s" : ""}: DM −${Math.max(1, next.pc)}. Takes up to an hour (1D × 10 minutes). Its Effect carries into the jump's check (a task chain).</p></details>`
              : cantFly(S.game!)
                ? `<button type="button" class="act" data-icon="✨" disabled>Can't jump</button><p class="note">${esc(cantFly(S.game!)!)}.</p>`
              : S.game!.ship.combat
                ? `<button type="button" class="act" data-icon="✨" disabled>Red alert: jump from Sensors</button>
                   <p class="note">In a fight, <b>Jump out</b> is on the fight's panel at Sensors, with Surrender: the engineer's action in the Actions step, under way or not.</p>`
              : g0.ship.trip
                ? `<button type="button" class="act" data-icon="✨" disabled>Under way</button>
                   <p class="note">Plotted. Jump once the ship has arrived or stopped (Piloting).</p>`
                : S.game!.ship.busy
                  ? `<button type="button" class="act" data-icon="✨" disabled>Busy: ${esc(busyText(S.game!))}</button>`
                : !enough
                  ? `<button type="button" class="act" data-icon="✨" disabled>Not enough fuel: need ${need} t</button>`
                : !jumpDriveWorks(S.game!)
                  ? `<button type="button" class="act" data-icon="✨" disabled>Jump drive disabled</button>
                     <p class="note">Poor maintenance broke it. Repair it at Engineering.</p>`
                : jumpPowerShort(S.game!)
                  ? `<button type="button" class="act" data-icon="✨" disabled>Not enough power</button>
                     <p class="note">${esc(jumpPowerShort(S.game!)!)}. Repair the power plant at Engineering.</p>`
                  // Docked or landed: no jump from a berth or the ground (the books are silent; a house rule). Inside a
                  // jump shadow in space: a last resort (Companion p149, DM-4 within 100 diameters, DM-8 within 10), kept
                  // out of the way behind a closed line, the way out being to travel clear first.
                  : !isClear
                    ? `<button type="button" class="act" data-icon="✨" disabled>Clear the jump shadow first</button>
                       <p class="note">${grounded ? `${g0.ship.loc.mode === "docked" ? "Docked" : "Landed"}: a ship jumps only out in space. ` : ""}Travel clear of the jump shadows at Piloting, 100 diameters out, then jump from there.</p>
                       ${grounded ? "" : `<details class="desperate"><summary>Jump from here anyway</summary><div class="shadow-warn"><span class="icon" aria-hidden="true">⚠️</span><p><b>Inside ${depth === 2 ? "10" : "100"} diameters.</b> The jump drive's check is at DM−${depth === 2 ? 8 : 4} (${Math.round(jumpChance(jumpDMs(S.crew, plotted.effect ?? 0, depth, jumpConditions(S.game!, need).dms, moraleDM(S.game!)).dms) * 100)}% on target), and a failure is a misjump: days late, far from the target, or parsecs off course. Spacers try it only in the most desperate circumstances.</p></div>
                         <button type="button" class="small danger" id="jump" data-shadow="${depth}">Jump inside ${depth === 2 ? "10" : "100"} diameters (DM−${depth === 2 ? 8 : 4}) to ${esc([next.to.name, aimName(next.to, aim, g0.date)].filter(Boolean).join(", "))}</button></details>`}`
                  : `<button type="button" class="act" id="jump">Jump to ${esc([next.to.name, aimName(next.to, aim, g0.date)].filter(Boolean).join(", "))}</button>
                   <details class="why"><summary>Why?</summary><p class="note">${(() => {
                     const j = jumpDMs(S.crew, plotted.effect ?? 0, 0, jumpConditions(S.game!, need).dms, moraleDM(S.game!));
                     const shown = j.dms.filter((x) => x.dm !== 0).map((x) => `${x.dm >= 0 ? "+" : "−"}${Math.abs(x.dm)} ${x.label}`).join(", ");
                     return `The jump: Easy (4+) Engineer (j-drive), ${esc(j.hand.name)}: ${esc(shown)}. ${Math.round(jumpChance(j.dms) * 100)}% to arrive on target. Failed by 1, 1D days late; by 2, 1D × 100 diameters from the target; worse, a misjump of 1D × 1D parsecs.`;
                   })()}</p></details>`}
          </div>`;
      }
    }
    const file = u.path.split(/[\\/]/).pop() ?? "";
    // With a destination picked, it and the course come first, the current system below them.
    // With a course plotted, the current system folds away below it.
    const currentHtml = `${card ? `<details class="fold"><summary>Current system: ${esc(here.name)}</summary>` : "<h3>Current system</h3>"}${worldInfo(u, here)}
      <h3>Fuel</h3>
      <dl><dt>In tanks</dt><dd>${Math.round(S.game!.ship.fuel)} of ${SHIP.fuelCapacity} t</dd><dt>In this system</dt><dd>${refuel(here)}</dd>
        <dt>Credits</dt><dd>Cr${S.game!.ship.credits.toLocaleString()}</dd></dl>
      <p class="note">Buy fuel at Engineering, docked or landed at a starport; skim a gas giant or take on water in the wilds at Piloting.</p>${card ? "</details>" : ""}`;
    const courseHtml = `<h3>Course</h3>
      <input type="search" id="find" class="find" list="worlds" placeholder="Find a system by name or hex" autocomplete="off">
      ${target ? missionWorlds(S.game!, u).filter((m) => m.at === target.at).map((m) => `<p class="mission-note">Mission: ${esc(m.why)}</p>`).join("") : ""}${target ? (() => { const why = wantedLookup(S.game!, u)(target); return why ? `<p class="wanted-note">⚠ Wanted here: ${esc(why)}. Its ports will try to arrest us.</p>` : ""; })() : ""}${plot}${stops}`;
    side.innerHTML = `
      <h2>Astrogation</h2>
      ${atStation("astrogation")}
      ${card}
      ${g0.ship.lastJump ? `<details class="fold"><summary>Last jump: ${esc(g0.ship.lastJump.summary)}</summary>
        ${g0.ship.lastJump.checks.map((c) => `<p class="roll">${esc(c)}</p>`).join("")}</details>` : ""}
      ${card ? `${courseHtml}${currentHtml}`
        : target ? `<h3>Destination</h3>${worldInfo(u, target)}<button type="button" class="small" id="viewsys">View its system map</button>${courseHtml}${currentHtml}` : `${courseHtml}${currentHtml}`}
      <p class="note">${esc(u.name)}, read from ${esc(file)}. No hex grid is drawn; jumps are still counted in hexes.</p>`;
    const find = side.querySelector<HTMLInputElement>("#find")!;
    const go = () => {
      const q = find.value.trim().toLowerCase();
      if (!q) return;
      const w = u.worlds.find((x) => x.name.toLowerCase() === q || x.at === q)
        ?? u.worlds.find((x) => x.name.toLowerCase().startsWith(q))
        ?? u.worlds.find((x) => x.name.toLowerCase().includes(q));
      if (w) map.select(w, true);
      else { find.setCustomValidity("No system by that name"); find.reportValidity(); }
    };
    find.addEventListener("change", go);
    find.addEventListener("keydown", (e) => { find.setCustomValidity(""); if (e.key === "Enter") go(); });
    side.querySelector<HTMLButtonElement>("#viewsys")?.addEventListener("click", () => { if (target) { pilotView = target.at === S.game!.at ? null : target.at; switchTo("piloting"); } });
    // A stop on the course: its system map, at Piloting.
    for (const b of side.querySelectorAll<HTMLButtonElement>(".viewstop")) b.addEventListener("click", () => {
      const at = b.dataset.at!;
      pilotView = at === S.game!.at ? null : at; switchTo("piloting");
    });
    side.querySelector<HTMLSelectElement>("#aim")?.addEventListener("change", (e) => {
      aim = (e.target as HTMLSelectElement).value;
      astroAim = course?.[1] ? { at: course[1].at, key: aim, since: lastArrival(S.game!) } : null;
      render(target, course);
    });
    side.querySelector<HTMLButtonElement>("#cancelplot")?.addEventListener("click", () => {
      writeGame(cancelTasks(S.game!, (t) => !!t.plot));
    });
    side.querySelector<HTMLButtonElement>("#plot")?.addEventListener("click", () => {
      // A plot already under way (to somewhere else) is dropped for this one.
      const next = course![1]!, g = cancelTasks(S.game!, (t) => !!t.plot);
      const p = plotJump(parsecs(here, next), S.crew, moraleDM(S.game!));
      const plot = { to: next.at, dest: target?.at, target: aim, ok: p.ok, check: p.text, effect: p.effect };
      longCourseTo = course!.length > 2 ? target?.at ?? null : longCourseTo === target?.at ? longCourseTo : null;
      const a = aimName(next, aim, g.date), where = `${next.name}${a ? `, ${a}` : ""}`;
      // On the way somewhere it is done on the way; otherwise it takes up to an hour (1D x 10 minutes), in real time.
      writeGame(g.ship.trip ? { ...g, ship: { ...g.ship, plot } }
        : addTask(g, { label: `Plotting the jump to ${where}`, hours: p.minutes / 60, plot, onTheWay: true, log: `${logDate(g)} ${p.who} plotted the jump to ${where}: ${p.ok ? "a good plot" : "the plot is bad"}.` }));
    });
    side.querySelector<HTMLButtonElement>("#jump")?.addEventListener("click", (e) => {
      // Inside a jump shadow (Companion p149): DM-4, or DM-8 within 10 diameters, asked first with the odds.
      const depth = Number((e.currentTarget as HTMLElement).dataset.shadow ?? 0) as 0 | 1 | 2;
      if (depth) {
        const g1 = S.game!, next = course![1]!, j = jumpDMs(S.crew, g1.ship.plot?.effect ?? 0, depth, jumpConditions(g1, jumpFuel(parsecs(here, next))).dms, moraleDM(g1));
        if (!confirm(`Jump from inside ${depth === 2 ? 10 : 100} diameters?

The Engineer (j-drive) check is at DM-${depth === 2 ? 8 : 4}: ${Math.round(jumpChance(j.dms) * 100)}% to arrive on target. Failed by 1, 1D days late; by 2, 1D x 100 diameters from the target; worse, a misjump of 1D x 1D parsecs.`)) return;
      }
      writeGame(engageJump(S.game!, u, here, course![1]!, aim, { shadow: depth }));
    });
  };
  // Courses go only where the fuel allows, refuelling at ports that sell it or gas giants the ship can skim.
  const map = mountStarMap(view, u, here, { jump: SHIP.jump, onSelect: render, fuel: fuelPlanFor(S.game!), marks: () => missionWorlds(S.game!, u), corsairs: () => S.game!.ship.corsairs ?? [], wanted: () => wantedLookup(S.game!, u) });
  // Opened afresh with a plot made or under way, the system it was plotted for; redrawn in place,
  // the destination chosen before the redraw (if the ship has not moved off since).
  const plotNow = (S.game!.ship.busy?.tasks ?? []).find((t) => t.plot)?.plot ?? S.game!.ship.plot;
  const plotHex = plotNow ? plotNow.dest ?? plotNow.to : null;
  const keptHex = astroFocus ?? (freshShow ? plotHex : null) ?? astroTarget ?? plotHex;
  astroFocus = null;
  const kept = keptHex ? u.byHex.get(keptHex) ?? null : null;
  if (kept && kept !== here) map.select(kept); else render(null, null);
  return () => map.dispose();
}

// ---- Piloting --------------------------------------------------------------

/** The ship picked on Piloting's map (a contact's id), kept while the station is redrawn. */
let pilotContact: string | null = null;

/** Another system Piloting is showing (a hex), looked at from afar; null for the ship's own. */
let pilotView: string | null = null;

/** The find-a-system box on Piloting: view another system's map, or come back. */
function systemFinder(): string {
  return `<p class="finder"><input type="search" id="sysfind" class="find" list="sysworlds" placeholder="View another system's map" autocomplete="off">
    <datalist id="sysworlds">${[...S.universe!.worlds].sort((a, b) => a.name.localeCompare(b.name)).map((w) => `<option value="${esc(w.name)}">${w.at}</option>`).join("")}</datalist></p>`;
}
function wireSystemFinder(root: HTMLElement): void {
  const find = root.querySelector<HTMLInputElement>("#sysfind");
  if (!find) return;
  const go = () => {
    const q = find.value.trim().toLowerCase();
    if (!q) return;
    const u = S.universe!;
    const w = u.worlds.find((x) => x.name.toLowerCase() === q || x.at === q)
      ?? u.worlds.find((x) => x.name.toLowerCase().startsWith(q)) ?? u.worlds.find((x) => x.name.toLowerCase().includes(q));
    if (!w) { find.setCustomValidity("No system by that name"); find.reportValidity(); return; }
    pilotView = w.at === S.game!.at ? null : w.at;
    show("piloting");
  };
  find.addEventListener("change", go);
  find.addEventListener("keydown", (e) => { find.setCustomValidity(""); if (e.key === "Enter") go(); });
}

/**
 * Another system's map, looked at from afar (from the find box, or from
 * Astrogation's destination): its bodies, starport and gas giants, where they
 * will be today; nothing here can be flown to.
 */
function systemBrowser(w: World): () => void {
  const u = S.universe!, g = S.game!, here = hereOf(u, g);
  const { system, names } = systemOfWorld(u, w, g.date, g.hour);
  const view = document.createElement("section");
  view.className = "view";
  const side = document.createElement("aside");
  side.className = "side";
  content.append(view, side);
  const port = starportOf(w.uwp, w.seed);
  const bodies = bodiesFor(system, names, w);
  const KIND: Record<string, string> = { world: "World", belt: "Asteroid belt", moon: "Moon", highport: "Orbital starport", naval: "Naval station, restricted", scout: "Scout station, restricted" };
  const render = (sel: Body | null) => {
    const info = sel ? (() => {
      const c = sel.orbit.content;
      const kind = sel.kind === "giant" && c.kind === "giant" ? (c.large ? "Large gas giant" : "Small gas giant") : KIND[sel.kind] ?? sel.kind;
      const moons = bodies.filter((m) => m.parent === sel && m.kind === "moon");
      const p = portOf(sel);
      return `<p class="world"><b>${esc(sel.name)}</b>${sel.uwp ? ` <span class="uwp">${sel.uwp}</span>` : ""}</p>
        <dl><dt>Type</dt><dd>${kind}${sel.parent ? ` <span class="m">of ${esc(sel.parent.name)}</span>` : ""}</dd>
          ${sel.parent ? `<dt>Orbit</dt><dd>${kmLabel(sel.orbitKm ?? 0)} from ${esc(sel.parent.name)}</dd>` : `<dt>Orbit</dt><dd>${sel.orbit.au.toFixed(2)} AU, year ${Math.round(periodDaysOf(system, sel.orbit.au))} days</dd>`}
          ${sel.diameterKm ? `<dt>Diameter</dt><dd>${kmLabel(sel.diameterKm)}</dd>` : ""}
          ${p ? `<dt>Port</dt><dd>${p}</dd>` : ""}
          ${moons.length ? `<dt>Moons</dt><dd>${moons.map((m) => esc(m.name)).join(", ")}</dd>` : ""}
          ${sel.kind === "giant" ? `<dt>Fuel</dt><dd>can be skimmed</dd>` : ""}${scannedRow(sel)}</dl>`;
    })() : `<p class="note">Click a world, gas giant or moon for what is there.</p>`;
    side.innerHTML = `<h2>Piloting</h2>
      <div class="event"><p class="world"><b>Viewing ${esc(w.name)}</b> <span class="m">${w.at} · ${esc(subsectorOfWorld(u, w))} · ${parsecs(here, w)} pc away</span></p>
        <p class="m">Its map as it will be today. The ship is at ${esc(here.name)}.</p>
        <button type="button" class="small" id="backhere">Back to ${esc(here.name)}</button></div>
      ${systemFinder()}
      <h3>System</h3>
      <p class="world"><b>${esc(names.system)}</b> <span class="uwp">${starsLabel(system.stars)}</span></p>
      <dl><dt>Bodies</dt><dd>${system.orbits.filter((o) => o.content.kind !== "empty").length} in ${system.orbits.length} orbits</dd>
        <dt>Gas giants</dt><dd>${system.placed.gasGiants}, ${bodies.filter((m) => m.kind === "moon").length} moons</dd>
        <dt>Belts</dt><dd>${system.placed.belts}</dd></dl>
      <h3>Starport</h3>
      <dl><dt>Class</dt><dd>${port.cls} <span class="m">${port.quality}</span></dd>
        <dt>Highport</dt><dd>${port.highport ? "yes" : port.cls === "X" ? "—" : "no, downport only"}</dd>
        <dt>Fuel</dt><dd>${port.fuel}${lackNote(w, "fuel")}</dd><dt>Shipyard</dt><dd>${port.shipyard}${lackNote(w, "shipyard")}</dd></dl>
      <h3>${sel ? "Selected" : "Bodies"}</h3>${info}`;
    side.querySelector<HTMLButtonElement>("#backhere")!.addEventListener("click", () => { pilotView = null; show("piloting"); });
    wireSystemFinder(side);
  };
  render(null);
  // No ship in this system: none is drawn, and no line to the body picked.
  return mountSystemView(view, system, bodies, { onSelect: render });
}

/**
 * A body's detailed scan (scan.ts), on Piloting's panel for it or for the ship where she is (`named`, the body named):
 * when, if it has been scanned; nothing if not.
 */
function scannedRow(b: Body, named = false): string {
  const g = S.game!, s = b.seed ? lastScan(g.ship.scans, b.seed, g.date) : null;
  // A survey of this body (patrons.ts): who wants it, until it's done.
  const job = b.seed ? (g.ship.patrons ?? []).find((p) => p.taken && !p.done && p.mission.kind === "survey" && p.mission.seed === b.seed) : undefined;
  const wanted = job && !goalsOf(g, job).every((x) => x.done) ? `<dt>Mission</dt><dd class="mission-note">${named ? `${esc(b.name)}: ` : ""}a Detailed Scan for ${esc(job.who)} (Sensors)</dd>` : "";
  if (!s?.ok) return wanted;
  return `${wanted}<dt>Scanned</dt><dd>${named ? `${esc(b.name)}, ` : ""}${s.date} <span class="m">${s.holds ? `settlements on the Planet map until ${s.until}` : "out of date now"}</span></dd>`;
}

/** The site the ship is holding at (prospect.ts), on Sensors' Belt tab: survey, mining and the hold. */
function siteHtmlNow(g: GameState): string {
  if (g.ship.trip) return "";
  return sitePilotHtml(g, S.crew, kitOf(g, S.crew), SHIP.cargoCapacity - cargoTons(g),
    holdsShip(g) && !(g.ship.busy?.tasks ?? []).some((t) => t.prospect) ? busyText(g) : null);
}

/** Its buttons: a day's mining, or until the hold is full; stopping it. */
function wireSite(side: HTMLElement): void {
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-mine]")) b.addEventListener("click", () => {
    const g0 = S.game!, h = siteHere(g0);
    if (!h) return;
    const kit = kitOf(g0, S.crew), room = SHIP.cargoCapacity - cargoTons(g0), why = mineBlock(kit, h.site, room);
    if (why) { showMessage(`${why}.`); return; }
    const r = planMining({ g: now(g0), crew: S.crew, scan: h.scan, site: h.site, kit, days: Number(b.dataset.mine), room, closed: !!g0.ship.loc.closed, crewDM: moraleDM(g0), leaveCommon: !g0.ship.keepCommon, leaveUncommon: !!g0.ship.leaveUncommon,
      pilot: (extra) => pilotCheck(g0, S.crew, CLOSE_TARGET, extra) });
    // Mining starts fast-forwarded, as lying in wait does (the user's, 9 December 2026): a day or a month of it is only waiting.
    const g1 = addTask(g0, miningTask(r, h.site.name)), k = g1.ship.busy?.tasks.find((t) => t.prospect?.kind === "mine");
    writeGame(k && !fastForwarding(g1).busy ? fastForwardTo(g1, k.startH + k.hours) : g1);
  });
  side.querySelector<HTMLInputElement>("#leave-common")?.addEventListener("change", (e) => {
    const { keepCommon: _k, ...ship } = S.game!.ship;
    writeGame({ ...S.game!, ship: (e.target as HTMLInputElement).checked ? ship : { ...ship, keepCommon: true } });
  });
  side.querySelector<HTMLInputElement>("#leave-uncommon")?.addEventListener("change", (e) => {
    const { leaveUncommon: _u, ...ship } = S.game!.ship;
    writeGame({ ...S.game!, ship: (e.target as HTMLInputElement).checked ? { ...ship, leaveUncommon: true } : ship });
  });
  side.querySelector<HTMLButtonElement>("#mine-stop")?.addEventListener("click", () => {
    const k = (S.game!.ship.busy?.tasks ?? []).find((t) => t.prospect?.kind === "mine");
    if (k) writeGame(endTaskNow(S.game!, k.label, () => ""));
  });
}

/**
 * A Travel to button on Sensors' Belt tab, as Piloting's would be (out in space there is no port, base or law to mind):
 * a change of course when under way, held back while busy or before the court; a word where she is already. `data`:
 * the button's attribute, read back by its handler.
 */
function courseButton(to: Location, label: string, data: string): string {
  const u = S.universe!, g = S.game!, here = hereOf(u, g), { system, names } = systemOfWorld(u, here, g.date, g.hour);
  const bodies = bodiesFor(system, names, here), trip = g.ship.trip;
  // Greyed with the reason in its tooltip only (data-quiet): repeated under every row of the site table it was clutter
  // (the user's, 10 December 2026).
  const off = (why: string) => `<button type="button" class="small" disabled data-quiet title="${esc(why)}">${label}</button>`;
  const on = (hours: number) => `<button type="button" class="small" ${data}>${label} · ${travelLabel(hours)}</button>`;
  if (trip && samePlace(trip.to, to, bodies)) return `<span class="m">Under way to it</span>`;
  if (!trip && samePlace(g.ship.loc, to, bodies)) return `<span class="m">Here</span>`;
  const why = courseBlock(g, to, here, bodies);
  if (why) return off(why);
  return on(trip ? changeCourse(trip, to, system, bodies).hours : tripHours(g.ship.loc, to, system, bodies));
}

/**
 * The belt's log, one line an event (the user's, 10 December 2026: a line for every roll of every day couldn't be
 * followed): a mining run, a scan, a prospecting, each said short, its dice behind a click on it.
 */
function beltLogHtml(g: GameState, belt: string): string {
  // Only the belt's own work: a main-world belt shares the system's name, which most of the log mentions. A mining run's
  // day-by-day checks follow its line (the log is newest first), and go with it.
  const checks = /^\S+ (Mining drones|Laser drill|Closing in on the rock)/, work = /for sites|along the belt|Prospecting |[Mm]ining /;
  const events: { line: string; rolls: string[] }[] = [];
  let ours = false;
  for (const l of g.ship.log ?? []) {
    if (l.includes(belt) && work.test(l)) { ours = true; if (events.length >= 25) break; events.push({ line: l, rolls: [] }); }
    else if (checks.test(l)) { if (ours) events[events.length - 1]!.rolls.push(l.replace(/^\S+ /, "")); }
    else ours = false;
  }
  // "Macene Belt field 4" is "field 4" here: the panel is the belt's.
  const local = (t: string) => t.split(`${belt} Belt field`).join("field");
  const short = (t: string, rolls: string[]): string => {
    // A mining run: "20 hours 34 minutes mining Site E, Macene Belt field 4: 25.9 t: 1 t Radioactives, 24.9 t Crystals &
    // Gems; 148.1 t of Common Ore left on the rock (Site E is mined out)."
    const mine = /^(.+?) mining (.+?), [^:]+: (.+?)(?:; [\d.]+ t of .+? left on the rock)?(?: \((.+)\))?\.$/.exec(t);
    if (mine) {
      const [, time, site, ore, why] = mine, rich = ore!.replace(/^([\d.]+ t): (.+)$/, "$1 ($2)");
      return `Mined ${site}, ${time}: ${rich}${why ? `; ${why.replace(`${site} is `, "")}` : ""}.`;
    }
    // A check and what came of it: "What (who): 2D … vs 8+, success (Effect +1): the result; more."
    const chk = /^(.+?): (2D .+? vs \d+\+, [^:]+?): (.+)$/.exec(t);
    if (chk) {
      rolls.unshift(`${chk[2]}.`);
      // A prospecting's Effect is on its own line in the dice: "found field 4, 0.02 AU from …, Effect +1 → DM+2 to its scan".
      const [first, ...more] = chk[3]!.replace(/\.$/, "").replace(/, (Effect [^;]*? to its scan)/, (_m, e: string) => { rolls.push(`${e}.`); return ""; }).split("; ");
      if (more.length) rolls.push(`${more.join("; ")}.`);
      return `${chk[1]}: ${first}.`;
    }
    return t;
  };
  const items = events.map(({ line, rolls }) => {
    const m = /^(\S+) (.*)$/.exec(line), date = m?.[1] ?? "", all = [...rolls].reverse(), text = local(short(m?.[2] ?? line, all));
    const head = `<span class="m">${esc(date)}</span> ${esc(text)}`;
    return all.length ? `<li><details><summary>${head}</summary><ul class="rolls">${all.map((r) => `<li>${esc(local(r))}</li>`).join("")}</ul></details></li>` : `<li>${head}</li>`;
  });
  return `<h3>Log</h3>${items.length ? `<ol class="log belt-log">${items.join("")}</ol><p class="note">Newest first; click a line for its dice. The full log is in Admin.</p>` : `<p class="note">Nothing yet at ${esc(belt)}.</p>`}`;
}

/** Where a belt's site is, to travel to: by its field (`scan`'s), or by the belt's own place for a scan from before fields. */
const siteLoc = (belt: Body, s: Site, scan?: BeltScan): Location => {
  const p = sitePlace(belt, s, scan?.arc);
  return { mode: "space", body: belt.key, x: p.x, y: p.y, rel: s.rel, rock: s.id, ...(scan?.arc !== undefined ? { field: { arc: scan.arc, name: scan.belt } } : {}) };
};

/** A passenger's complaint holds the ship in port until the captain answers it at Comms (the user's, 14 December 2026). */
const COMPLAINT_HOLDS = "A passenger's complaint waits at Comms: refund or refuse it before leaving port";
const complaintHolds = (g: GameState): boolean => !!g.ship.paxComplaint && !g.ship.trip && atStarport(g.ship.loc);

/** Why she can't fly at all: carried aboard a rescue ship, or nobody aboard alive (sos.ts; crew.ts dead). */
const cantFly = (g: GameState): string | null =>
  g.ship.sos?.aboard ? `Aboard the ${g.ship.sos.rescuer}, being carried to ${g.ship.sos.port} (due ${g.ship.sos.due})`
  : S.crew.length && !S.crew.some((m) => !m.dead && !m.away) ? "Nobody aboard is alive to fly her: hire a crew at a starport (Admin)" : null;

/**
 * Why the ship can't set a course to `to` now, or null if she can: the one list of the rules, for Piloting's and
 * Sensors' buttons (greyed, the reason in the tooltip) and for setCourse itself (the user's pick 5a, 15 December 2026:
 * setCourse held only some of them, the rest only greyed buttons, and the buttons' two copies had drifted apart).
 */
function courseBlock(g: GameState, to: Location, here: World, bodies: readonly Body[]): string | null {
  const trip = g.ship.trip;
  if (g.ship.jump) return "In Jump Space";
  if (trip) {
    // Mid-docking or landing (a short hop to a berth), not keeping station on a ship or closing on her.
    if (trip.km < LOCAL_KM && !trip.escort && !trip.path) return "Docking or landing: wait until it's done";
  } else {
    if (g.ship.court) return "The court must be heard first";
    if (holdsShip(g)) return `Busy: ${busyText(g)}`;
  }
  if (SHIP.thrust === 0) return "The manoeuvre drive is out (Thrust 0): repair it at Engineering first";
  if (complaintHolds(g)) return COMPLAINT_HOLDS;
  const fly = cantFly(g);
  if (fly) return fly;
  // A base's station (bases.ts): restricted, open to those who served or hold the power's letter of marque.
  if (atBaseStation(to)) { const a = baseAccess(g, here, to.body, S.crew); if (!a.ok) return a.why; }
  const toPort = to.mode === "docked" || (to.mode === "landed" && !to.site && !!portOf(bodyAt(to, bodies)));
  if (toPort && exiledFrom(g, here)) return `Exiled from ${here.name}: its traffic control turns the ship away`;
  if (toPort && g.ship.dark) return "Running dark: traffic control won't clear a ship with its transponder off (switch it on at Sensors)";
  return null;
}

/** Stranded (sos.ts): Piloting's SOS, with what a rescue would take; once sent, how it stands. */
const sosHtml = (g: GameState): string => {
  if (!S.universe) return "";
  const s = g.ship.sos;
  if (s) { const h = sosHud(g)!; return `<h3>SOS</h3><p>${esc(h.line)}.</p>${h.warn ? `<p class="loss">${esc(h.warn)}</p>` : ""}`; }
  const here = hereOf(S.universe, g), why = strandedWhy(g, here);
  if (!why) return "";
  const t = sosTerms(S.universe, here);
  if (t.why || !t.port) return `<h3>Stranded</h3><p>${esc(why)}.</p><p class="m">${esc(t.why ?? "")}</p>`;
  const alive = S.crew.some((m) => !m.dead && !m.away), soonest = 4 + t.leg, latest = 9 + t.leg, left = plantHoursLeft(g);
  const crs = (n: number) => `Cr${n.toLocaleString()}`;
  const lasts = left === Infinity ? "" : left < 48 ? `${Math.floor(left)} hours` : `${Math.floor(left / 24)} days`;
  return `<h3>Stranded</h3><p>${esc(why)}.</p>
    <p>An SOS registers the ship with the transport company at ${esc(t.port.name)}, the nearest class A starport${t.dist ? ` (${t.dist} parsec${t.dist === 1 ? "" : "s"})` : ", in this system"}: that takes 1D+3 days. Then the ${t.tons.toLocaleString()} t ship they send takes ${t.leg} days to reach us, and ${t.leg} more to carry us there. Alongside in ${soonest} to ${latest} days.</p>
    <dl><dt>Her crew</dt><dd>${t.crew}: ${crs(t.wages)}</dd><dt>Life support</dt><dd>${crs(t.lifeSupport)}</dd>
      <dt>Fuel</dt><dd>${crs(t.fuel)} <span class="m">there and back</span></dd><dt>Company's fee</dt><dd>${crs(t.fee)}</dd>
      <dt>In all</dt><dd><b>${crs(t.cost)}</b>${g.ship.credits < t.cost ? ` <span class="loss">the account holds ${crs(g.ship.credits)}: it goes into debt</span>` : ""}</dd></dl>
    ${g.ship.powerOut ? `<p class="loss">The power is out already, since ${esc(g.ship.powerOut.since)}: everyone aboard takes 1D damage a day until she comes, and few last ten days of it.</p>`
      : lasts && left < latest * 24 ? `<p class="loss">The plant's fuel lasts ${lasts}${left < soonest * 24 ? ": it runs out before the rescue can come" : ": the rescue may come after it runs out"}. Then the power fails, and everyone aboard takes 1D damage a day until she comes: few last ten days of it.</p>` : lasts ? `<p class="m">The plant's fuel lasts ${lasts}.</p>` : ""}
    <p><button type="button" class="act danger" id="sos-send" ${alive ? "" : `disabled title="Nobody aboard is alive to send it"`}>Send an SOS</button></p>
    <p class="m">While we wait, the mortgage, salaries and maintenance still fall due, cargo and passengers' deadlines still run, and pirates may still find us.</p>`;
};

/**
 * Set a course from where the ship is to `to`: Piloting's buttons, and a belt's sites on Sensors' Belt tab. Under way
 * already, a change of course from where she is now; the law on leaving port, traffic control, and the Pilot checks
 * for landing, lifting off a tilted ship and docking, as the trip sets out.
 */
function setCourse(to: Location): void {
  const u = S.universe!, here = hereOf(u, S.game!), { system, names } = systemOfWorld(u, here, S.game!.date, S.game!.hour);
  const bodies = bodiesFor(system, names, here), loc = S.game!.ship.loc;
  // Set out: the trip plays in real time, and settles at the destination when it ends.
  // A jump being plotted is finished on the way. Under way already: a change of course, from where the ship is now.
  let gNow = S.game!;
  const tNow = gNow.ship.trip;
  // The buttons' own rules (courseBlock), checked again here: a button drawn before a court case or a task began is
  // still on the screen until it redraws.
  { const why = courseBlock(gNow, to, here, bodies); if (why) { showMessage(`${why}.`); return; } }
  // Leaving port with an informer behind: the port police search the ship first (contraband.ts).
  if (!tNow && atStarport(loc)) {
    const searched = departureLaw(gNow, u);
    if (searched?.ship.court) { writeGame(searched); return; }
    if (searched) gNow = searched;
  }
  let trip = tNow ? changeCourse(tNow, to, system, bodies) : startTrip(loc, to, system, bodies);
  // Docking at a base's station: cleared in on the word of whoever gives the ship access (bases.ts).
  if (atBaseStation(to)) {
    const a = baseAccess(gNow, here, to.body, S.crew);
    if (!a.ok) { showMessage(`${bodyAt(to, bodies).name}: ${a.why}.`); return; }
    // A naval base's own traffic control may have the Navy inspect her (contraband.ts navalTrafficControl); the Navy's
    // law is rolled once she is in (lawArrives), as a starport's is.
    const name = bodyAt(to, bodies).name, ntc = to.body === "naval" ? navalTrafficControl(gNow, u, name) : null;
    trip = { ...trip, tcLog: (ntc?.log ?? `${name} cleared us in to dock.`).replace(/ to dock/, ` to dock, on the word of ${a.by}`),
      ...(ntc?.customs ? { customs: true } : {}), ...(ntc ? { lawDue: name } : {}) };
  }
  // Docking or landing at a starport: traffic control answers now, and a hold for a berth lengthens the trip.
  else if (to.mode === "docked" || (to.mode === "landed" && !to.site && portOf(bodyAt(to, bodies)))) {
    const tc = trafficControl(gNow, u);
    if (tc) {
      const extra = tc.hold * 3_600_000;
      trip = { ...trip, tcLog: tc.log, hours: trip.hours + tc.hold, realMs: trip.realMs + extra,
        ...(tc.hold ? { berthHold: tc.hold } : {}), ...(tc.customs ? { customs: true } : {}) };
    }
    // The law: rolled once she is in (contraband.ts lawArrives, in deliverHere), checked on the first arrival in a
    // visit, searched if that goes badly or customs come aboard.
    trip = { ...trip, lawDue: true };
  }
  // A failed check's extra time, in game hours and in real time alike (as the berth hold above): game hours alone ran
  // the clock fast through the trip, and the HUD took it for a fast-forward.
  const longer = (t: typeof trip, h: number) => ({ hours: t.hours + h, realMs: t.realMs + h * 3_600_000 });
  // Landing at a starport is a Pilot check, rolled now: a failure costs an hour and a hull point (piloting.ts).
  // On unprepared ground (a Wild Refuel) it is Average (8+); at a site marked on the Planet map, as the ground there
  // makes it (landing.ts: Average, Difficult or Very Difficult, CRB p152), and its Effect goes on the Companion's
  // Wilderness Landing table (p92). A corsair base's pad, or a safe site the sensors found round the mark, is an
  // ordinary landing, as at a starport.
  if (to.mode === "landed") {
    const m = gNow.ship.mark;
    const found = !!to.spot && !!m?.site && m.x === to.spot.x && m.y === to.spot.y;
    const wild = !!to.site && !to.spot?.base && !found;
    // A partially streamlined hull in thick air: DM-2 (Core p152, ship.ts hullAir).
    const air = hullAirDMs(atmOf(gNow, to.body));
    const c = wild ? pilotCheck(gNow, S.crew, to.spot?.target ?? WILD_LANDING, air) : pilotCheck(gNow, S.crew, LANDING, [UNHURRIED, ...air]);
    if (wild) {
      const w = wildLanding(d6() + d6() + c.effect), per100 = Math.max(1, Math.round(SHIP.tons / 100));
      const damage = w.hullDice ? Array.from({ length: w.hullDice * per100 }, d6).reduce((a, b) => a + b, 0) : 0;
      trip = { ...trip, check: c.text, wild: w, ...(damage ? { damage } : {}) };
    } else trip = { ...trip, check: c.text, ...(c.ok ? {} : { damage: 1, ...longer(trip, 1) }) };
  }
  // Lifting off a tilted ship (landing.ts): Routine (6+) with the tilt's DM; a failure costs an hour and a hull point.
  if (loc.mode === "landed" && to.mode !== "landed" && gNow.ship.tilt && !tNow) {
    const c = pilotCheck(gNow, S.crew, LANDING, [{ label: "ship tilted", dm: -gNow.ship.tilt }, ...hullAirDMs(atmOf(gNow, loc.body))]);
    trip = { ...trip, check: c.text, liftoff: true, ...(c.ok ? {} : { damage: 1, ...longer(trip, 1) }) };
  }
  // Docking at the highport: Routine (6+) Pilot (Core p152); a failure, a second approach (house rule).
  if (to.mode === "docked") {
    const c = pilotCheck(gNow, S.crew, DOCKING);
    // After a tilted lift-off, its roll is kept beside the docking's: the hull point and the hour it cost explained.
    trip = { ...trip, check: [trip.liftoff ? trip.check : "", c.text].filter(Boolean).join(" "), docking: true, ...(c.ok ? {} : longer(trip, 0.5)) };
  }
  // Show the ship and where it's going, both in view, as the course is set.
  frameCourse(positionOf(to, system, bodies));
  const next = tNow ? newCourse(gNow, trip) : setOff(gNow, trip);
  // Another course gives up on any ship we had targeted: the chase and the target both end.
  const { chase: _ended, target: dropped, ...ship } = next.ship;
  writeGame({ ...next, ship: { ...ship, ...(dropped ? { log: chaseLog(next, `Gave up on the ${dropped.name}.`) } : {}) } });
}

function piloting(): () => void {
  // Looking at another system's map: the browser, not the ship's own.
  if (pilotView && pilotView !== S.game!.at) {
    const other = S.universe!.byHex.get(pilotView);
    if (other) return systemBrowser(other);
  }
  pilotView = null;
  const u = S.universe!, here = hereOf(u, S.game!);
  const { system, names } = systemOfWorld(u, here, S.game!.date, S.game!.hour);
  const view = document.createElement("section");
  view.className = "view";
  const side = document.createElement("aside");
  side.className = "side";
  content.append(view, side);

  const port = starportOf(here.uwp, here.seed);
  const bodies = bodiesFor(system, names, here);
  const main = bodies.find((b) => b.main);
  const highport = bodies.find((b) => b.kind === "highport");
  const g = S.game!;
  const loc = g.ship.loc;
  const at = bodyAt(loc, bodies);
  // The body the ship is round: the main world when docked at its highport.
  const round = loc.mode === "docked" && at.parent ? at.parent : at;
  const trip = g.ship.trip;
  const shipAt = shipPlace(loc, system, bodies);
  // Where the ship is drawn: moving along the trip while one is under way.
  const shipNow = () => (trip ? tripPosition(trip, progress(trip), system, bodies) : shipAt);
  const kmFromShip = (b: Body) => Math.hypot(b.x - shipAt.x, b.y - shipAt.y) * AU_KM;
  const thrust = `${SHIP.thrust} G`;

  /** A button that takes the ship somewhere, with how long it takes. */
  const go = (to: Location, label: string) => {
    const toPort = to.mode === "docked" || (to.mode === "landed" && !to.site && !!portOf(bodyAt(to, bodies)));
    // Where she is, or already bound: nothing to set.
    if (trip ? samePlace(trip.to, to, bodies) : samePlace(loc, to, bodies)) return "";
    const why = courseBlock(g, to, here, bodies);
    if (why) return `<button type="button" class="act" disabled title="${esc(why)}">${label}</button>`;
    // Wanted at this starport or naval base (contraband.ts wantedAt, navyWantedAt): a warning icon, and why in the tooltip.
    const wanted = atBaseStation(to) ? (to.body === "naval" ? navyWantedAt(g, here) : null) : toPort ? wantedAt(g, u, here) : null;
    const warn = wanted ? ` data-icon="⚠️" title="${esc(wanted)}"` : "";
    // Under way: a change of course from where she is now.
    if (trip) return `<button type="button" class="act" data-mode="${to.mode}" data-body="${to.body}"${posAttrs(to)}${placeAttrs(to)}${warn}>${label} · ${travelLabel(changeCourse(trip, to, system, bodies).hours)}</button>`;
    const hours = tripHours(loc, to, system, bodies);
    return `<button type="button" class="act" data-mode="${to.mode}" data-body="${to.body}"${posAttrs(to)}${placeAttrs(to)}${warn}>${label} · ${travelLabel(hours)}</button>`;
  };
  /**
   * Under way inside a jump shadow, and not already bound out of them: out to the nearest clear point from where the
   * ship is now, killing her speed first like any change of course.
   */
  const clearUnderWay = (): string => {
    if (!trip || trip.to.mode === "clear") return "";
    const end = positionOf(trip.to, system, bodies), endClear = clearFrom(system, bodies, end.x, end.y);
    if (!endClear.inside.length && !endClear.insideStar) return "";
    const p = shipNow(), c = clearFrom(system, bodies, p.x, p.y);
    if (!c.inside.length && !c.insideStar) return "";
    return go(clearSpot(c, bodies), "Travel clear of the jump shadows");
  };
  /**
   * A point in open space, on the button: held to a body (its offset), or fixed in the system (clear of the star's
   * shadow: travel.ts clearSpot). Without them she would arrive at the body's centre (Ficant, 140-1116).
   */
  const posAttrs = (to: Location) => to.rel ? ` data-rx="${to.rel.x}" data-ry="${to.rel.y}"`
    : to.mode === "space" && to.x !== undefined && to.y !== undefined ? ` data-x="${to.x}" data-y="${to.y}"` : "";
  /** Landing in the wilds: where, on the button (read back by the handler below). */
  const placeAttrs = (to: Location) => `${to.rock ? ` data-rock="${esc(to.rock)}"` : ""}${to.field ? ` data-farc="${to.field.arc}" data-fname="${esc(to.field.name)}"` : ""}${to.site ? ` data-site="${to.site}"` : ""}${to.spot ? ` data-sx="${to.spot.x}" data-sy="${to.spot.y}" data-st="${to.spot.target}"${to.spot.base ? ` data-sb="1"` : ""}` : ""}`;
  /** A landing site marked on the Planet map (landing.ts), on a body of this system: land there. */
  const markHere = (): string => {
    const m = g.ship.mark;
    // The corsair bases found in this system (corsair.ts), whether or not one is marked: their landing fields.
    const bases = (g.ship.corsairs ?? []).filter((c) => c.at === here.at && c.x !== undefined && c.y !== undefined && bodyByKey(bodies, c.body)
      && !(m?.base && m.at === c.at && m.body === c.body) && !cannotLandOn(bodyByKey(bodies, c.body)!))
      .map((c) => go({ mode: "landed", body: c.body, site: "spot", spot: { x: c.x!, y: c.y!, target: 6, base: true } }, `Land at the corsair base on ${esc(c.name)} (${TARGET_NAME[6]})`)).join("");
    if (!m || m.at !== here.at || !bodyByKey(bodies, m.body)) return bases;
    return bases + go({ mode: "landed", body: m.body, site: "spot", spot: { x: m.x, y: m.y, target: m.target, ...(m.base ? { base: true } : {}) } },
      `Land at ${m.base ? "the corsair base" : m.site ? "the safe site the sensors found" : "the marked site"} on ${esc(m.name)} (${TARGET_NAME[m.base || m.site ? 6 : m.target]})`);
  };
  /** Wild Refuel (refuel.ts): land in the wilds on a world with water and pump it aboard, or melt its ice. */
  const wildHtml = (b: Body): string => {
    const w = wildWater(b, system, !(b.main && portFeature(here)?.lacks === "fuel"));
    if (!w) return "";
    if ("why" in w) return `<button type="button" class="act" disabled title="${esc(w.why)}">Wild refuelling: land on ${esc(b.name)}</button><p class="note">${esc(w.why)}.</p>`;
    const ice = w.kind === "ice", n = ftu();
    return `${go({ mode: "landed", body: b.key, site: ice ? "ice" : "shore" }, `Wild refuelling: land on ${esc(b.name)}${ice ? "'s ice" : ""}`)}
      <p class="note">${ice ? `Land out on ${esc(b.name)}'s frozen sea and melt the ice: about ${Math.round(3.5 * n)} t an hour (1D an hour${n > 1 ? ` for each of ${n} transfer units` : ""})`
        : `Land on dry ground at the shoreline and pump water aboard: about ${6 * n} t an hour (3D3 an hour${n > 1 ? ` for each of ${n} transfer units` : ""})`}, unrefined. Setting down on unprepared ground is an Average (8+) Pilot check, its Effect on the Wilderness Landing table (Companion p92): a bad one tilts the ship, hurts the crew, or crashes her.</p>`;
  };
  const wildOk = (b: Body) => { const w = wildWater(b, system, !(b.main && portFeature(here)?.lacks === "fuel")); return !!w && "kind" in w; };
  /** The Wild Refuel button for the quick actions, without its note; nothing once landed there. */
  const wildHere = (b: Body | null | undefined) => {
    if (!b || (loc.mode === "landed" && loc.site && loc.body === b.key)) return "";
    const ice = (wildWater(b, system, !(b.main && portFeature(here)?.lacks === "fuel")) as { kind: string }).kind === "ice";
    return go({ mode: "landed", body: b.key, site: ice ? "ice" : "shore" }, `Wild refuelling: land on ${esc(b.name)}${ice ? "'s ice" : ""}`);
  };
  const canLand = (b: Body) => {
    if (!portOf(b)) return false;
    // No downport at the main world (ports.ts, a feature): ships dock at the highport.
    if (b.main && portFeature(here)?.noDownport) return false;
    const atm = parseUwp(b.uwp ?? "")?.atmosphere ?? 0;
    return hullAir(atm).can;
  };

  const KIND: Record<string, string> = { world: "World", belt: "Asteroid belt", moon: "Moon", highport: "Orbital starport", naval: "Naval station, restricted", scout: "Scout station, restricted" };
  /** Docking at the bases' stations (bases.ts), each its own button. */
  const baseDocks = () => bodies.filter((b) => b.kind === "naval" || b.kind === "scout").map((b) => go({ mode: "docked", body: b.key }, `Dock at ${esc(b.name)}`)).join("");
  const bodyInfo = (b: Body): string => {
    const c = b.orbit.content;
    const dist = kmFromShip(b);
    const kind = b.kind === "giant" && c.kind === "giant" ? (c.large ? "Large gas giant" : "Small gas giant") : KIND[b.kind] ?? b.kind;
    const moons = bodies.filter((m) => m.parent === b && m.kind === "moon");
    const p = portOf(b);
    const actions = [
      !isStation(b) ? go({ mode: "orbit", body: b.key }, b.kind === "belt" ? `Go to ${esc(b.name)}` : `Orbit ${esc(b.name)}`) : "",
      canLand(b) ? go({ mode: "landed", body: b.key }, `Land at ${esc(b.name)} starport`) : "",
      (b.kind === "highport" || (b.main && highport)) ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport!.name)}`) : "",
      b.kind === "naval" || b.kind === "scout" ? go({ mode: "docked", body: b.key }, `Dock at ${esc(b.name)}`) : "",
      wildHtml(b),
    ].join("");
    return `
      <p class="world"><b>${esc(b.name)}</b>${b.uwp ? ` <span class="uwp">${b.uwp}</span>` : ""}</p>
      <dl>
        <dt>Type</dt><dd>${kind}${b.parent ? ` <span class="m">of ${esc(b.parent.name)}</span>` : ""}</dd>
        ${b.parent
          ? `<dt>Orbit</dt><dd>${kmLabel(b.orbitKm ?? 0)} from ${esc(b.parent.name)}</dd>`
          : `<dt>Orbit</dt><dd>${b.orbit.au.toFixed(2)} AU, year ${Math.round(periodDaysOf(system, b.orbit.au))} days</dd>`}
        ${b.diameterKm ? `<dt>Diameter</dt><dd>${kmLabel(b.diameterKm)}</dd>` : ""}
        ${p ? `<dt>Port</dt><dd>${p}${canLand(b) ? "" : b.main && portFeature(here)?.noDownport ? " <span class=\"m\">no downport: ships dock at the highport</span>" : " <span class=\"m\">needs a streamlined or partially streamlined hull</span>"}</dd>` : ""}
        <dt>From ship</dt><dd>${dist < 1 ? "here" : kmLabel(dist)}</dd>
        ${moons.length ? `<dt>Moons</dt><dd>${moons.map((m) => esc(m.name)).join(", ")}</dd>` : ""}
        ${b.kind === "giant" ? `<dt>Fuel</dt><dd>can be skimmed</dd>` : ""}
        ${scannedRow(b)}
      </dl>
      ${actions}
      ${b.kind === "belt" ? beltPilotHtml(g, b, (s) => go(siteLoc(b, s, beltScanOf(g, g.at, b.key)), `Travel to ${esc(s.name)}`), go(fieldLoc(b, fieldOf(g, b)), `Go to ${esc(fieldOf(g, b).name)}`)) : ""}`;
  };

  const portInfo = `
    <dl>
      <dt>Class</dt><dd>${port.cls} <span class="m">${port.quality}</span></dd>
      <dt>Highport</dt><dd>${port.highport ? "yes, in synchronous orbit" : port.cls === "X" ? "—" : "no, downport only"}</dd>
      <dt>Fuel</dt><dd>${port.fuel}${lackNote(here, "fuel")}</dd>
      <dt>Shipyard</dt><dd>${port.shipyard}${lackNote(here, "shipyard")}</dd>
      <dt>Repairs</dt><dd>${port.repair}${lackNote(here, "repairs")}</dd>
      ${(() => { const f = portFeature(here), e = portEvent(here, periodOf(g.date));
        return `${f ? `<dt>Feature</dt><dd>${esc(f.name)} <span class="m">${esc(f.text)}</span></dd>` : ""}${e ? `<dt>This month</dt><dd>${esc(e.name)} <span class="m">${esc(e.text)}</span></dd>` : ""}`; })()}
      ${here.bases ? `<dt>Bases</dt><dd>${esc(here.bases)}</dd>` : ""}
      <dt>Authority</dt><dd>${esc(authorityOf(here, u).name.replace(/^the /, "The "))}</dd>
      <dt>Watch lists</dt><dd>${(() => { const w = watchText(g, here); return w ? `<span class="loss">${esc(w)}</span>` : "not on them"; })()}${watchElsewhere(g, here).map((e) => `<br><span class="m">${esc(e.name.replace(/^the /, "The "))}: ${esc(e.text)}</span>`).join("")}</dd>
      ${g.ship.pirateName ? `<dt>Our name</dt><dd>${(() => { const dm = nameDM(g); return dm ? `<span class="${dm < 0 ? "gain" : "loss"}">${esc(nameText(g))}</span> <span class="m">DM${dm > 0 ? "+" : "−"}${Math.abs(dm)} on the authorities' response to an attack; merchants we call on to heave to are ${dm < 0 ? "readier" : "less ready"} to</span>` : `${esc(nameText(g))} <span class="m">as pirates: how our known attacks went decides it</span>`; })()}</dd>` : ""}
      <dt>Law Level</dt><dd>${here.profile.law}${exiledFrom(g, here) ? ` <span class="loss">we are exiled from ${esc(here.name)}</span>` : ""}</dd>
      ${"ABCDE".includes(here.uwp.charAt(0)) ? `<dt>Port law</dt><dd>Law Level ${portLawOf(here)}, ${esc(portSecurityOf(here).name)}${checkChance(g, here) > 0 ? ` <span class="m">police check ${Math.round(checkChance(g, here) * 100)}% of ships on their first approach</span>` : ""}</dd>` : ""}
    </dl>`;

  // What can be done from where the ship is now.
  // Out of the shadows: from the body the ship is round, or from where it really is in open space.
  const clear = loc.mode === "space" ? clearFrom(system, bodies, shipAt.x, shipAt.y) : clearOf(system, bodies, round);
  const clearPlace: Location = (() => {
    if (loc.mode !== "space") return { mode: "clear", body: round.key };
    return clearSpot(clear, bodies);
  })();
  const shadowNames = [clear.insideStar ? "the star's" : "", ...clear.inside.map((b) => `${esc(b.name)}'s`)]
    .filter(Boolean).join(", ") || "none";
  // Fuel the pilot takes on: skimming a gas giant (a Pilot check) and water from the wilds. Buying it at the port is Engineering's.
  const fuel = trip ? [] : fuelOptions(g, loc, at, main, surchargeAt(g, here)).filter((o) => o.task !== "Refuelling");
  // An encounter waiting on the captain (encounters.ts): answer or salvage, or leave it.
  const ev = g.ship.event;
  // A find on the sensors (a derelict, a pod): the notice asks what to do with her, Close in or Leave her (the user's,
  // 14 December 2026), so a sighting is never just waved away with OK; she stays on the sensors either way until chosen.
  const find = eventResult?.find ? (g.ship.derelicts ?? []).find((d) => d.id === eventResult!.find && d.at === g.at) : undefined;
  // Her notice goes once she's no longer here to deal with: left behind by a jump (playtest: still asking at Narsil, and
  // "Close in" did nothing), salvaged, or left.
  if (eventResult?.find && !find) eventResult = null;
  const resultHtml = !ev && eventResult ? `<div class="event"><p class="world"><b>${esc(eventResult.title)}</b></p>
    ${eventResult.lines.map((l) => `<p>${esc(l)}</p>`).join("")}
    ${find ? `<button type="button" class="act" id="ev-closein">Close in on ${find.pod ? "it" : "her"}</button> <button type="button" class="small" id="ev-leavefind">Leave ${find.pod ? "it" : "her"}</button>`
      : `<button type="button" class="small" id="ev-ok">OK</button>`}${eventResult.until !== undefined ? ` <span class="m">The clock moves on to the end of the ${esc(eventResult.work ?? "work")}${eventResult.hours ? `, ${hoursText(eventResult.hours)}` : ""}.</span>` : ""}</div>` : "";
  const eventHtml = resultHtml + (ev ? `<div class="event"><p class="world"><b>${esc(ev.title)}</b></p><p>${esc(ev.text)}</p>
    ${ev.prizeOffer ? (() => { const why = prizeBar(g, S.crew, ev.prizeOffer); return `<button type="button" class="act" id="ev-takeprize" ${why ? `disabled title="${esc(why)}"` : ""}>Take her as a prize</button>
      <button type="button" class="act" id="ev-loot" ${ev.prizeOffer.looted ? `disabled title="Looted already"` : ""}>Loot her</button>${holdNote(ev.prizeOffer)}${why ? `<p class="note">${esc(why)}.</p>` : prizeNote(ev.prizeOffer, prizeCrewFrom(S.crew)!)}`; })()
    : ev.kind === "distress" ? `<button type="button" class="act" id="ev-answer">Answer it</button>` : `<button type="button" class="act" id="ev-salvage">${ev.pirate?.prize ? "Take her as a prize" : "Salvage it"}</button>`}
    <button type="button" class="small" id="ev-ignore">${ev.kind === "distress" ? "Ignore it" : ev.prizeOffer ? "Let her go" : "Leave it"}</button></div>` : "");
  // Caught with contraband (contraband.ts): the court's sentence, a choice where it gives one.
  const ct = g.ship.court;
  const courtHtml = ct ? `<div class="event court"><p class="world"><b>Before ${esc(ct.where)}'s court</b></p>
    <p>${ct.id.endsWith("|piracy") ? `${esc(ct.how)}, for ${esc(ct.what)}. Piracy: ${esc(ct.roll)}.` : `${esc(ct.how)} and found ${esc(ct.what)}, now seized. Smuggling: ${esc(ct.roll)}.`}</p>
    <p>${ct.options.length > 1 ? "The court lets us choose:" : "The sentence:"}</p>
    ${ct.options.map((s, i) => `<button type="button" class="${s.k === "fine" || s.k === "dismissed" || s.k === "exile" || s.k === "prison" ? "act" : "small danger"}" data-icon="⚖️" data-serve="${i}" ${trip ? "disabled title=\"Heard once the ship has stopped\"" : ""}>${esc(sentenceText(s, ct.where))}</button>`).join(" ")}
    ${ct.options.some((s) => s.k === "fine" && s.cr > g.ship.credits) ? `<p class="note">A fine the account can't cover leaves it overdrawn.</p>` : ""}</div>` : "";
  // A search and rescue's area here (missionplay.ts): go there, and search it as Lie in wait is offered at Sensors.
  const searchHtml = running(g).filter((p) => p.mission.rescue?.at === g.at && !p.mission.rescue.found).map((p) => {
    const r = p.mission.rescue!, c = areaCentre(r, bodies, areaRel(u, here, r));
    const inArea = !trip && inSearchArea(r, c, shipAt), why = sweepBlock(g, p, inArea);
    const anchor = bodies.find((b) => b.key === (r.mode === "clear" ? main?.key : r.body)) ?? main;
    const goThere = c && anchor && !inArea && !g.ship.combat ? go({ mode: "space", body: anchor.key, x: c.x, y: c.y, rel: { x: c.x - anchor.x, y: c.y - anchor.y } }, "Go to the search area") : "";
    const left = uncovered(r).length;
    return `<h3 class="mission-head">Search: the ${esc(r.ship.name)}</h3>
      <p class="m">${esc(p.who)}'s mission. Lost ${esc(r.where)}: ${left} of ${r.patches} patches still to search, shaded on the map.</p>
      ${goThere}
      <div class="acts"><button type="button" class="act" data-sweep="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Search the area · 1D hours</button></div>
      <p class="note">${why ? `${esc(why)}. ` : ""}One sweep is Analysing Sensor Data: Average (8+) Electronics (sensors), INT, with the sensors' DM. Success covers a patch, Effect 4+ two.</p>`;
  }).join("");
  // Holding at a prospecting site (prospect.ts): survey it, mine it.
  const atSite = trip ? null : siteHere(g);
  const siteHtml = atSite ? `<p class="note">At ${esc(atSite.site.name)}, ${esc(atSite.scan.belt)}: prospecting and mining are on Sensors' Belt tab.</p>` : "";
  // Keeping station beside a ship (chase.ts): a day at a time, with no arrival to give (playtest: "arrives in 24.0 h" while
  // the log said we were alongside).
  const station = trip?.escort && !trip.escort.off1 && g.ship.target ? g.ship.target : null;
  const hereActions = courtHtml + eventHtml + searchHtml + siteHtml + (trip && station ? `
    <p class="world"><b>Keeping station ${kmLabel(Math.hypot(...trip.escort!.off0))} off the ${esc(station.name)}</b></p>
    <p class="note">She sets the course: we stay beside her until we close in, hail her or break off, or she docks, lands or jumps out.</p>` : trip ? `
    <p class="world"><b>${esc(manoeuvre(trip, bodies) ?? `Under way to ${destination(trip.to, bodies)}`)}</b></p>
    <dl><dt>Arrives</dt><dd>${whenOf(later(g, trip.hours))}</dd><dt>To go</dt><dd id="eta"></dd></dl>
    <p class="note">The bridge HUD can fast-forward to arrival. To change course, pick somewhere else: the ship kills its speed first, so the times include that.</p>
    ${trip.km >= LOCAL_KM && trip.from.mode !== "space" ? go(trip.from, `Turn back: ${esc(destination(trip.from, bodies))}`) : ""}
    ${clearUnderWay()}
    ${highport ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport.name)}`) : ""}
    ${main && canLand(main) ? go({ mode: "landed", body: main.key }, `Land at ${esc(main.name)} starport`) : ""}
    ${baseDocks()}` : [
    loc.mode === "landed" && g.ship.stuck ? `<p class="loss">Stuck fast after the crash landing: she can't lift off until she is dug free.</p>
      <button type="button" class="act" id="digfree" ${g.ship.busy?.tasks.some((k) => k.unstick) ? "disabled" : ""}>Dig her free · ${DIG_DAYS_DICE}D days</button>` : "",
    loc.mode === "landed" && !g.ship.stuck ? go({ mode: "orbit", body: at.key }, `Lift off to orbit${g.ship.tilt ? ` (tilted: DM-${g.ship.tilt} to the Pilot check)` : ""}`) : "",
    loc.mode === "docked" ? go({ mode: "orbit", body: round.key }, `Undock to orbit round ${esc(round.name)}`) : "",
    !clearHere(loc, system, bodies) ? go(clearPlace, "Travel clear of the jump shadows") : "",
    // The main starport, wherever the ship is in the system: its highport, and its downport (a belt's is on one of its rocks).
    highport ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport.name)}`) : "",
    main && canLand(main) ? go({ mode: "landed", body: main.key }, `Land at ${esc(main.name)} starport`) : "",
    baseDocks(),
    // Wild Refuel where it's allowed: on the world or moon the ship is at (in orbit, or docked over it), else the main
    // world. Only where it can be done: the reasons it can't are on the body's own panel (click it on the map).
    wildHere(loc.mode === "landed" && !loc.site ? null : [round, main].find((b) => b && !isStation(b) && wildOk(b)) ?? null),
    markHere(),
    // A prize that can be handed in here (the user's, 15 December 2026: missed at the foot of the Law tab).
    ...(g.ship.prizes ?? []).filter((p) => !prizeCourtHere(g, here, p)).map((p) => `<button type="button" class="act" data-icon="⚖️" data-prizecourt="${esc(p.id)}">${prizeVerb(p)} the ${esc(p.type)} ${esc(p.name)} · Cr${prizeAward(p, prizeCargoValue(g, u, here)).total.toLocaleString()}</button>`),
    g.ship.held ? `<p class="loss">Held by the port authority: the ship is on its black list.</p>
      <button type="button" class="act" id="payfine" ${g.ship.credits >= g.ship.held.fine ? "" : "disabled title=\"Not enough credits\""}>Pay the fine · Cr${g.ship.held.fine.toLocaleString()}</button>` : "",
    g.ship.busy ? `<p class="note">Busy: ${esc(busyText(g))}. ${holdsShip(g) ? "The ship cannot leave until it is done; the bridge HUD can fast-forward." : "The plot is finished on the way if the ship sets off."}</p>` : "",
    fuelButtons(fuel),
  ].join(""));
  const showEta = () => {
    const el = side.querySelector("#eta");
    if (el && trip) el.textContent = travelLabel(trip.hours * (1 - progress(trip)));
  };

  /** A ship in the traffic now, by id (the target on her fixed course). */
  const contactById = (id: string) => contactsIn(u, here, bodies, now(S.game!), dayOf).find((c) => c.id === id);
  /** A ship picked on the map: what is known of her; target her, chase her, close in, or let her go. */
  const contactInfo = (id: string): string => {
    const gNow = S.game!, tg = gNow.ship.target, isTarget = tg?.id === id && tg.at === gNow.at;
    const c = contactById(id);
    if (!c) return `<p class="note">That ship is no longer in the traffic.</p>`;
    const hr = trafficHour(now(gNow), dayOf);
    const known = identified(c, gNow, S.crew);
    const km = kmBetween(shipNow(), contactPosition(c, (l) => positionOf(l, system, bodies), hr));
    const act = chaseHtml(gNow, c);
    return `<p class="world"><b>${known ? esc(c.name) : "Unidentified ship"}</b>${known ? ` <span class="m">${esc(c.kind)}, ${c.tons} t</span>` : ""}${isTarget ? ` <span class="m">targeted</span>` : ""}</p>
      <dl><dt>From ship</dt><dd>${kmLabel(km)} <span class="m">${rangeBand(km)}</span></dd>
        <dt>Doing</dt><dd>${known ? esc(c.mission) : "unknown"}</dd>
        <dt>Drive</dt><dd>${c.thrust ? "lit" : "cold"}</dd>
        <dt>Transponder</dt><dd>${c.transponder ? "on" : "off"}</dd></dl>
      ${act}${missionShipHtml(gNow, c)}`;
  };

  const render = (sel: Body | null) => {
    const picked = sel ? bodyInfo(sel) : pilotContact ? contactInfo(pilotContact) : null;
    side.innerHTML = `
      <h2>Piloting</h2>
      ${atStation("piloting")}
      ${sosHtml(S.game!)}
      ${hailHtml(S.game!)}
      ${S.game!.ship.chase && S.game!.ship.target ? `<p>Chasing the ${esc(S.game!.ship.target.name)}. <button type="button" class="small" data-chaseoff="1">Break off the chase</button></p>
        <p class="m">Or set another course: that gives her up too.</p>
        ${(() => { const c = sel || pilotContact === S.game!.ship.target.id ? undefined : contactById(S.game!.ship.target.id); return c ? missionShipHtml(S.game!, c) : ""; })()}` : ""}
      ${hereActions}
      ${picked ? `<h3>Selected</h3>${picked}` : ""}
      <h3>Ship</h3>
      ${trip ? "" : `<p class="world"><b>${esc(describe(loc, bodies))}</b></p>`}
      <dl>
        <dt>Shadows</dt><dd>${clearHere(loc, system, bodies) ? "clear of them all: Astrogation can jump" : `inside ${shadowNames}; clear ${kmLabel(clear.km)} out, any way`}</dd>
        <dt>Thrust</dt><dd>${thrust} <span class="m">${esc(SHIP.type)} manoeuvre drive</span></dd>
        <dt>Fuel</dt><dd>${Math.round(g.ship.fuel)} of ${SHIP.fuelCapacity} t${fuelSplit(g)}</dd>
        <dt>Credits</dt><dd>Cr${g.ship.credits.toLocaleString()}</dd>
        ${trip ? "" : scannedRow(round, true)}
      </dl>
      <h3>System</h3>
      <p class="world"><b>${esc(names.system)}</b> <span class="uwp">${starsLabel(system.stars)}</span></p>
      <dl>
        <dt>Bodies</dt><dd>${system.orbits.filter((o) => o.content.kind !== "empty").length} in ${system.orbits.length} orbits</dd>
        <dt>Gas giants</dt><dd>${system.placed.gasGiants}, ${bodies.filter((m) => m.kind === "moon").length} moons</dd>
        <dt>Belts</dt><dd>${system.placed.belts}</dd>
      </dl>
      <h3>Starport at ${esc(here.name)}</h3>${portInfo}
      ${systemFinder()}
      ${picked ? "" : `<h3>Go somewhere</h3><p class="note">Click a world, gas giant, moon or the highport to go there: into orbit, to land at its starport, or to dock; or a ship, to chase her. Moons and the highport show once zoomed in.</p>`}
      <p class="note">System generated by PlanetHex from ${esc(here.name)}'s seed and published profile, as at ${whenOf(g)}. Moon orbits and the highport are placed by the game.</p>`;
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-mode]")) {
      btn.addEventListener("click", () => {
        // In a fight the ship manoeuvres at Sensors, round by round.
        if (S.game!.ship.combat) return;
        // Stuck fast after a crash landing (landing.ts): nowhere until dug free.
        if (S.game!.ship.stuck && S.game!.ship.loc.mode === "landed") { showMessage("Stuck fast: dig her free first."); return; }
        const rel = btn.dataset.rx !== undefined ? { x: Number(btn.dataset.rx), y: Number(btn.dataset.ry) } : null;
        const kept = rel ? bodies.find((b) => b.key === btn.dataset.body) : undefined;
        const fixed = btn.dataset.x !== undefined && btn.dataset.mode === "space" ? { x: Number(btn.dataset.x), y: Number(btn.dataset.y) } : null;
        const field = btn.dataset.farc !== undefined ? { arc: Number(btn.dataset.farc), name: btn.dataset.fname ?? "" } : undefined;
        const fAt = kept && field ? roundRing(kept, field.arc) : kept;
        const to: Location = rel && kept && fAt ? { mode: "space", body: kept.key, x: fAt.x + rel.x, y: fAt.y + rel.y, rel, ...(btn.dataset.rock ? { rock: btn.dataset.rock } : {}), ...(field ? { field } : {}) }
          : fixed ? { mode: "space", body: btn.dataset.body!, ...fixed }
          : { mode: btn.dataset.mode as Location["mode"], body: btn.dataset.body!, ...(btn.dataset.site ? { site: btn.dataset.site as "shore" | "ice" | "spot" } : {}),
            ...(btn.dataset.sx ? { spot: { x: Number(btn.dataset.sx), y: Number(btn.dataset.sy), target: Number(btn.dataset.st) as LandingTarget, ...(btn.dataset.sb ? { base: true } : {}) } } : {}) };
        // Landing at a mark made at a settlement (Land near it): the town goes with her, its people from the scan, a
        // couple of km off, or as far as the safe site the sensors found (the bridge builds it beside her).
        const mk = S.game!.ship.mark;
        if (to.spot && mk?.near && !to.spot.base && Math.abs(mk.x - to.spot.x) < 1e-6 && Math.abs(mk.y - to.spot.y) < 1e-6) {
          const b = bodies.find((x) => x.key === to.body), people = b?.seed ? placesOf(b.seed)?.find((p) => p.name === mk.near)?.people ?? 0 : 0;
          to.spot = { ...to.spot, town: { name: mk.near, people, km: mk.site ? Math.max(1.5, parseFloat(mk.site) || 1.5) : 1.5 } };
        }
        setCourse(to);
      });
    }
    // The picked ship: target her, intercept her, close in, break off, drop her; and our answer to her hail (shared with Sensors).
    wireMissionShip(side);
    wireChase(side, () => render(null), (r) => {
      const tg = r.ship.target!, ch = r.ship.chase!;
      frameCourse(positionOf(spot(tg.track.frame, pathState({ ...ch.path!, t0: 0 }, ch.hours!, ch.hours!).p), system, bodies));
    }, () => switchTo("gunnery"));
    for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-sweep]")) b.addEventListener("click", () => {
      const r = startSweep(S.game!, S.crew, b.dataset.sweep!);
      if (!r.text) return;
      // A sweep starts fast-forwarded, as mining does (the user's, 12 December 2026): its hours are only waiting.
      const k = r.g.ship.busy?.tasks[r.g.ship.busy.tasks.length - 1];
      writeGame(k?.sweep && !fastForwarding(r.g).busy && !r.g.ship.combat ? fastForwardTo(r.g, k.startH + k.hours) : r.g);
      showMessage(r.text, false);
    });
    wireFuel(side, fuel);
    wireSystemFinder(side);
    side.querySelector<HTMLButtonElement>("#ev-answer")?.addEventListener("click", () => settleEvent((g) => answerDistress(g, (x) => startFight(x, 7, { range: "close", cause: "A pirate's trap", surprise: true }))));
    side.querySelector<HTMLButtonElement>("#ev-salvage")?.addEventListener("click", () => settleEvent((g) => salvage(g, u)));
    // Stranded: the SOS sent (sos.ts), charged now.
    side.querySelector<HTMLButtonElement>("#sos-send")?.addEventListener("click", () => {
      const g = S.game!, here = hereOf(u, g);
      if (!strandedWhy(g, here)) return;
      const r = sendSos(g, u, here, d6);
      S.game = withHud(r.g, r.lines);
      writeGame(S.game);
      show("piloting");
    });
    side.querySelector<HTMLButtonElement>("#ev-loot")?.addEventListener("click", () => settleEvent(lootPrize));
    side.querySelector<HTMLButtonElement>("#ev-takeprize")?.addEventListener("click", () => {
      try {
        const r = takePrize(S.game!, S.crew);
        S.crew = r.crew;
        writeCrew(S.game!.ship.crewSeed, S.crew);
        settleEvent(() => r.g);
      } catch (err) { showMessage(errText(err)); }
    });
    side.querySelector<HTMLButtonElement>("#ev-ignore")?.addEventListener("click", () => settleEvent(ignoreEvent));
    // A find's notice: intercept her (targeted, as Sensors would), or leave her adrift.
    side.querySelector<HTMLButtonElement>("#ev-closein")?.addEventListener("click", () => {
      const r = interceptFind(S.game!, eventResult?.find ?? "");
      if (typeof r === "string") { showMessage(r); return; }
      eventResult = null;
      writeGame(r);
      show(current);
    });
    side.querySelector<HTMLButtonElement>("#ev-leavefind")?.addEventListener("click", () => {
      const id = eventResult?.find ?? "";
      eventResult = null;
      writeGame(leaveFind(stopByFind(S.game!), id));
      show(current);
    });
    side.querySelector<HTMLButtonElement>("#ev-ok")?.addEventListener("click", () => {
      // The time the work takes passes now: the clock fast-forwards to its end (if it is still going).
      const until = eventResult?.until;
      eventResult = null;
      if (until !== undefined && S.game?.ship.busy && !S.game.ship.combat) writeGame(fastForwardTo(S.game, until));
      show(current);
    });
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-serve]")) {
      btn.addEventListener("click", () => {
        const c = S.game!.ship.court, s = c?.options[Number(btn.dataset.serve)];
        if (!c || !s) return;
        const final = s.k === "years" || s.k === "life" || s.k === "death";
        if (!confirm(`${sentenceText(s, c.where)}?${final ? "\n\nThis ends the game: the ship's story is over." : s.k === "exile" ? `\n\nThe ship can never dock or land at ${c.where} again.` : s.k === "prison" ? "\n\nThe months pass at once, the ship impounded; wages, the mortgage and berthing keep running." : ""}`)) return;
        // A power taking back its own ships (trade/contraband.ts reclaim): their prize crews come back aboard.
        const before = S.game!.ship.prizes ?? [], next = serve(S.game!, Number(btn.dataset.serve), S.universe ?? undefined);
        writeGame(next);
        crewBack(before.filter((p) => !(next.ship.prizes ?? []).includes(p)).flatMap((p) => p.crew));
      });
    }
    side.querySelector<HTMLButtonElement>("#payfine")?.addEventListener("click", () => {
      try { writeGame(payFine(S.game!)); } catch (err) { showMessage(errText(err)); }
    });
    for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-prizecourt]")) b.addEventListener("click", () => {
      try { handInPrize(u, here, b.dataset.prizecourt!); } catch (err) { showMessage(errText(err)); }
    });
    // Dig a stuck ship free (landing.ts, house rule): 2D days of digging and shoring, a task the HUD can fast-forward.
    side.querySelector<HTMLButtonElement>("#digfree")?.addEventListener("click", () => {
      const days = spanD(DIG_DAYS_DICE);
      writeGame(addTask(S.game!, { label: "Digging the ship free", hours: days * 24, hud: true, unstick: true,
        log: `${logDate(S.game!)} The crew dug and shored the ship free after ${hoursText(days * 24)} of work: she can lift off.` }));
    });
  };

  render(null);
  showEta();
  tickPanel = showEta;
  // Other ships in the system, this watch (traffic.ts), placed where they are now.
  let shownWatch = "", contacts: Contact[] = [];
  const contactsNow = () => {
    // The clock as it is now (a trip's fast-forward moves it): the watch's ships, each where it has got to.
    const gNow = now(S.game!), hr = trafficHour(gNow, dayOf);
    const key = `${gNow.at}|${Math.floor(hr / 6)}|${missionKey(gNow)}`;
    if (key !== shownWatch) { shownWatch = key; contacts = contactsIn(u, here, bodies, gNow, dayOf); }
    return contacts.map((c) => {
      const p = contactPosition(c, (l) => positionOf(l, system, bodies), hr);
      const known = identified(c, gNow, S.crew) || !!c.job;
      if (c.derelict) return { ...p, id: c.id, label: `${c.name} · ${c.mission === "struck to us" ? "prize" : "salvage"}`, colour: DERELICT_COLOUR };
      return { ...p, id: c.id, label: known ? `${c.name} · ${c.kind}${c.job ? (rivalOf(gNow, c.id) ? " · rival" : " · mission") : ""}` : "unidentified", colour: contactColour(gNow, u, here, c, known) };
    });
  };
  // A search area here (missionplay.ts): its patches still to cover shaded in the mission colour.
  const areasNow = () => running(S.game!).filter((p) => p.mission.rescue?.at === S.game!.at && !p.mission.rescue.found).map((p) => {
    const r = p.mission.rescue!, c = areaCentre(r, bodies, areaRel(u, here, r)) ?? { x: 0, y: 0 };
    return { ...c, km: areaKm(r), patches: r.patches, covered: [...r.covered, ...(r.rival?.covered ?? [])], colour: MISSION_COLOUR, label: `Search: the ${r.ship.name}` };
  });
  // The bodies scanned closely enough to count (corsair.ts scannedClosely): marked on the map (the user's, 15 December 2026).
  const scannedNow = () => { const sc = S.game!.ship.scans ?? []; return new Set(bodies.filter((b) => b.seed && sc.some((x) => x.seed === b.seed && scannedClosely(b, x))).map((b) => b.key)); };
  return mountSystemView(view, system, bodies, { ship: shipNow, onSelect: render, contacts: contactsNow, keep: `pilot|${g.at}`, areas: areasNow, scanned: scannedNow,
    sites: () => sitesOnMap(S.game!, bodies),
    fields: () => fieldsOnMap(S.game!, bodies, S.game!.ship.trip ? null : shipPlace(S.game!.ship.loc, system, bodies)),
    contact: pilotContact ?? (g.ship.target?.at === g.at ? g.ship.target.id : null),
    courses: () => {
      const gNow = S.game!, tg = gNow.ship.target;
      if (!tg || tg.at !== gNow.at) return [];
      const hr = trafficHour(now(gNow), dayOf), F = positionOf({ mode: "orbit", body: tg.track.frame }, system, bodies);
      const au = (p: Vec) => ({ x: F.x + p[0] / AU_KM, y: F.y + p[1] / AU_KM });
      const ch = gNow.ship.chase, meetAt = ch?.path && ch.start !== undefined && ch.hours !== undefined ? ch.start + ch.hours : null;
      const until = Math.min(trackEnd(tg.track), hr + Math.max(2, meetAt !== null ? (meetAt - hr) * 1.15 : 12));
      const her = Array.from({ length: 61 }, (_, i) => trackState(tg.track, hr + ((until - hr) * i) / 60)).filter((s) => !!s).map((s) => au(s!.p));
      const out: ReturnType<NonNullable<import("./systemview").SystemViewOptions["courses"]>> = [{ points: her, colour: "#ffc96b", dash: true }];
      if (ch?.path && meetAt !== null && (ch.stage === "to-range" || ch.stage === "to-meet")) {
        const from = Math.max(0, hr - ch.start!), path = { ...ch.path, t0: 0 };
        const ours = Array.from({ length: 61 }, (_, i) => au(pathState(path, ch.hours!, from + ((ch.hours! - from) * i) / 60).p));
        const meet = trackState(tg.track, meetAt);
        out.push({ points: ours, colour: "#7dffb0", ...(meet ? { mark: { ...au([meet.p[0] + ch.off[0], meet.p[1] + ch.off[1]]), label: `meet ${whenOf(later(now(gNow), Math.max(0, meetAt - hr)))}` } } : {}) });
        if (ch.stage === "to-range" && ch.rangeAt !== undefined) out.push({ points: [], colour: "#5fd4ff", mark: { ...au(pathState(path, ch.hours!, ch.rangeAt).p), label: "in range" } });
      }
      return out;
    },
    onContact: (id) => { pilotContact = id; if (id) render(null); } });
}

// ---- The other stations: enough to show the layout ------------------------

/** Our ship herself, where her design has a model of its own (shipview.ts): a heading and the view, for a side panel. */
function hullNodes(): HTMLElement[] {
  const hull = shipView(SHIP.type, SHIP.tons);
  if (!hull) return [];
  const h = document.createElement("h3");
  h.textContent = `${SHIP.name}: ${SHIP.type}, ${SHIP.tons.toLocaleString()} tons`;
  return [h, hull];
}

function sidePanel(title: string, html: string): HTMLElement {
  const side = document.createElement("aside");
  side.className = "side";
  side.innerHTML = `<h2>${title}</h2>${html}`;
  return side;
}

function body(html: string): HTMLElement {
  const b = document.createElement("section");
  b.className = "panel-body";
  b.innerHTML = html;
  return b;
}

/**
 * A message at the top of the panel showing: what came of something done there, or (bad) why it couldn't be done.
 * It stays until dismissed or the panel is drawn again. The terminal's one way of saying so, in place of alert boxes.
 */
function showMessage(text: string, bad = true, held = false): void {
  heldMessage = held ? { text, bad } : null;
  putMessage(text, bad);
}
/**
 * A message kept through the panel's redrawing (showMessage `held`), until OK or another station: what came of work
 * that fast-forwards, whose redraws wiped it (the user's, 12 December 2026: a salvage told nothing).
 */
let heldMessage: { text: string; bad: boolean } | null = null;
function putMessage(text: string, bad: boolean): void {
  const panel = content.querySelector<HTMLElement>(".panel-body") ?? content.querySelector<HTMLElement>(".side");
  if (!panel) return;
  panel.querySelector(":scope > .msg")?.remove();
  const p = document.createElement("p");
  p.className = bad ? "msg bad" : "msg";
  p.innerHTML = `<span></span><button type="button" class="small">OK</button>`;
  p.querySelector("span")!.textContent = text;
  p.querySelector("button")!.addEventListener("click", () => { p.remove(); heldMessage = null; });
  panel.prepend(p);
  panel.scrollTop = 0;
}
/** An error's words, for showMessage. */
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** A file of text, downloaded: in a plain browser, or an app started before saving there was added. */
function downloadText(text: string, name: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Whether Save game also saves the crew as Char-Gen characters (the box under it, kept as last left). */
const CHARGEN_PREF = "traveller1.saveCrewChargen";
const saveCrewAsCharGen = (): boolean => { try { return localStorage.getItem(CHARGEN_PREF) === "1"; } catch { return false; } };

/**
 * A crew member opened in Char-Gen, in a window of the game's (electron main.cjs edit-in-chargen; the user's, 12
 * December 2026). Saved there, they come back to charGenReturned.
 */
async function editInCharGen(m: CrewMember): Promise<void> {
  try {
    const f = charGenFiles(saveGameText(galaxyHome(S.universe!)), m)[0];
    if (!f || !window.traveller?.editInCharGen) return;
    await window.traveller.editInCharGen(f.text, memberKey(m));
    charGenCash.set(memberKey(m), fileCash(f.text));
    showMessage(`${m.name} is open in Char-Gen. Save them there (its Save button) and their record here is updated; save as often as you like.`);
  } catch (err) {
    showMessage(/No handler registered/.test(String(err))
      ? "Could not open Char-Gen: restart TravellerOne (this window predates it) and try again."
      : `Could not open Char-Gen: ${errText(err)}`, true);
  }
}

/** Who a crew member sent to Char-Gen is now, their record updated since (name, UPP or age changed): old key to new. */
const charGenKeys = new Map<string, string>();
/** The cash on the sheet last sent to or saved in Char-Gen, by who it is now: what they spent there is the change. */
const charGenCash = new Map<string, number>();
const fileCash = (text: string): number => { try { return Number(JSON.parse(text)?.traveller?.cash) || 0; } catch { return 0; } };

/**
 * A character saved in the Char-Gen window: the crew member it was sent for brought up to date from it, as loading a
 * saved character over them does (crew.ts updatedFrom), their money and stake kept with them (funds.ts rekeyMember).
 */
function charGenReturned(r: { key: string; text: string }): void {
  if (!S.game) return;
  let key = r.key;
  for (let n = 0; charGenKeys.has(key) && n < 100; n++) key = charGenKeys.get(key)!;
  const j = S.crew.findIndex((x) => memberKey(x) === key);
  if (j < 0) { showMessage("A character saved in Char-Gen came back, but whoever it was sent for is no longer aboard.", true); return; }
  try {
    const cash = fileCash(r.text), sent = charGenCash.get(key) ?? cash;
    const was = S.crew[j]!, now = updatedFrom(was, r.text, was.post, { cashChange: cash - sent });
    S.crew = S.crew.map((x, k) => (k === j ? now : x));
    writeCrew(S.game.ship.crewSeed, S.crew);
    if (memberKey(now) !== key) { charGenKeys.set(key, memberKey(now)); charGenCash.delete(key); }
    charGenCash.set(memberKey(now), cash);
    const got = now.benefits.possessions.filter((p) => !was.benefits.possessions.includes(p));
    const gone = was.benefits.possessions.filter((p) => !now.benefits.possessions.includes(p));
    const spent = was.benefits.cash - now.benefits.cash;
    const kit = [got.length ? `bought ${got.join(", ")}` : "", gone.length ? `gave up ${gone.join(", ")}` : "", spent ? `${spent > 0 ? "spent" : "got back"} Cr${Math.abs(spent).toLocaleString("en-GB")} of their own cash` : ""].filter(Boolean).join("; ");
    const line = `${now.name}'s record was updated from Char-Gen${now.upp !== was.upp || now.age !== was.age ? ` (${was.upp}, age ${was.age}, now ${now.upp}, age ${now.age})` : ""}${now.name !== was.name ? `, once ${was.name}` : ""}${kit ? `: ${kit}` : ""}. Their roles stay as they were.`;
    const moved = rekeyMember(S.game, memberKey(was), memberKey(now));
    S.game = { ...moved, ship: { ...moved.ship, log: [`${logDate(moved)} ${line}`, ...(moved.ship.log ?? [])].slice(0, LOG_CAP) } };
    writeGame(S.game);
    poolFunds();
    if (current) show(current);
    showMessage(line);
  } catch (err) {
    showMessage(`Could not take the character back from Char-Gen: ${errText(err)}`, true);
  }
}

/** A crew member as a Char-Gen character file (chargen-export.ts), where the player picks. */
async function saveCharacter(m: CrewMember): Promise<void> {
  try {
    const f = charGenFiles(saveGameText(galaxyHome(S.universe!)), m)[0];
    if (!f) { showMessage(`Could not save ${m.name}: not found among the crew.`, true); return; }
    if (!window.traveller?.saveCharacter) { downloadText(f.text, f.name); showMessage(`Saved ${m.name} as ${f.name} (downloaded).`); return; }
    const at = await window.traveller.saveCharacter(f.text, f.name);
    if (at) showMessage(`Saved ${m.name} to ${at}.`);
  } catch (err) {
    showMessage(/No handler registered/.test(String(err))
      ? "Could not save: restart TravellerOne (this window predates saving characters) and try again."
      : `Could not save ${m.name}: ${errText(err)}`, true);
  }
}

/**
 * Why a button can't be pressed, written under it, not only in its tooltip: every disabled button with a title in
 * the panels gets its reason below it (unless what follows already says it, or it is marked data-quiet), whenever a
 * panel is drawn.
 */
function showWhyNot(root: ParentNode): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[disabled][title]")) {
    if (b.closest("header, nav") || b.hasAttribute("data-quiet")) continue;
    const why = b.title.trim();
    if (!why) continue;
    const next = b.nextElementSibling;
    if (next?.classList.contains("why-not")) { if (next.textContent !== why) next.textContent = why; continue; }
    if (next?.textContent?.includes(why.replace(/\.$/, ""))) continue;
    const s = document.createElement("span");
    s.className = "why-not";
    s.textContent = why;
    b.after(s);
  }
}
/** "Buy 58 t · Cr26,100": a Buy (or Sell) button's words, saying how much and what it costs (or fetches). */
function buyLabel(tons: number, perTon: number, verb = "Buy"): string {
  return tons > 0 ? `${verb} ${Math.round(tons * 10) / 10} t · Cr${Math.round(tons * perTon).toLocaleString()}` : verb;
}
/** A slider for how many tons of a good to buy (`attr` names its good), up to what the ship can take; starting there. */
function tonsSlider(attr: string, d66: number, can: number, perTon: number, bulk?: number): string {
  return `<input type="range" class="slider" min="1" max="${Math.max(1, can)}" step="1" value="${Math.max(1, can)}" data-${attr}="${d66}" data-price="${perTon}"${bulk ? ` data-bulk="${bulk}"` : ""} ${can < 1 ? "disabled" : ""}><output>${Math.max(can, 0)}</output>`;
}
/** A ton's price for a buy of `tons`: a trade nexus's bulk price over 100 tons (ports.ts nexusBulkDM), as buy() charges it. */
const perTonFor = (tons: number, price: number, bulk?: number): number => (bulk && tons > NEXUS_BULK_TONS ? bulk : price);
/** A slider moved: its number beside it, and the Buy button after it saying how much and what it costs. */
function updateBuyLabel(el: HTMLInputElement): void {
  if (el.nextElementSibling?.tagName === "OUTPUT") el.nextElementSibling.textContent = el.value;
  let btn = el.nextElementSibling;
  while (btn && btn.tagName !== "BUTTON") btn = btn.nextElementSibling;
  const tons = Number(el.value), bulk = el.dataset.bulk ? Number(el.dataset.bulk) : undefined;
  if (btn) btn.textContent = buyLabel(tons, perTonFor(tons, Number(el.dataset.price), bulk), el.dataset.verb);
}

/** The stations by the names the text uses, for linkStations. */
const STATION_BY_NAME: Readonly<Record<string, string>> = {
  Astrogation: "astrogation", Piloting: "piloting", Comms: "comms", Broker: "comms", Sensors: "gunnery", Engineering: "engineering", Admin: "office", Settings: "settings",
};
const GO_TO = /\b(at|from|in|to)\s+(Astrogation|Piloting|Comms|Broker|Sensors|Engineering|Admin|Settings)\b/g;

/**
 * A station named in a panel's text ("Repair it at Engineering", "waiting at Piloting") becomes a link that opens it,
 * whenever a panel is drawn. Not in buttons, headings or form controls, and not the station already shown.
 */
function linkStations(root: HTMLElement): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const p = n.parentElement;
      if (!p || p.closest("button, a, nav, header, h2, h3, legend, label, select, option, textarea, script, style")) return NodeFilter.FILTER_REJECT;
      GO_TO.lastIndex = 0;
      return GO_TO.test(n.nodeValue ?? "") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const found: Text[] = [];
  while (walker.nextNode()) found.push(walker.currentNode as Text);
  for (const t of found) {
    const text = t.nodeValue ?? "", frag = document.createDocumentFragment();
    let last = 0;
    for (const m of text.matchAll(GO_TO)) {
      const id = STATION_BY_NAME[m[2]!]!, at = m.index! + m[0].length - m[2]!.length;
      if (id === current) continue;
      frag.append(text.slice(last, at));
      const a = document.createElement("a");
      a.href = "#";
      a.className = "go";
      a.dataset.go = id;
      a.textContent = m[2]!;
      frag.append(a);
      last = at + m[2]!.length;
    }
    if (!last) continue;
    frag.append(text.slice(last));
    t.replaceWith(frag);
  }
}
/** "How this works" folds left open (by the start of what they say), kept open when their panel is drawn again. */
const openHow = new Set<string>();
function keepHowOpen(root: HTMLElement): void {
  for (const d of root.querySelectorAll<HTMLDetailsElement>("details.how:not([data-kept])")) {
    d.dataset.kept = "1";
    const key = (d.querySelector(".note")?.textContent ?? "").slice(0, 60);
    if (openHow.has(key)) d.open = true;
    d.addEventListener("toggle", () => { if (d.open) openHow.add(key); else openHow.delete(key); });
  }
}
new MutationObserver(() => { showWhyNot(content); linkStations(content); keepHowOpen(content); }).observe(content, { childList: true, subtree: true });
content.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.go");
  if (!a) return;
  e.preventDefault();
  if (a.dataset.go === "settings") show("settings"); else switchTo(a.dataset.go as StationId);
});

/** Faults as a yard lists them. */
const FAULT_LABEL: Record<string, string> = { mdrive: "manoeuvre drive", jdrive: "jump drive", power: "power plant", weapon: "a weapon" };

/**
 * The ships in Admin (fleet.ts): the one flown, and any laid up, where she lies, how long, what her berthing is
 * doing, and which carries the mortgage. Only with a ship laid up: one ship needs no list.
 */
function shipsHtml(g: GameState): string {
  const list = laidUp(g.ship);
  if (!list.length) return "";
  const u = S.universe;
  const where = (at: string, port: string, loc: { mode: string }) => {
    const w = u?.byHex.get(at);
    const sub = u && w ? `, ${esc(subsectorOfWorld(u, w))}` : "";
    return `${esc(port)} <span class="m">${loc.mode === "landed" ? "downport" : "highport"} · ${esc(w?.name ?? at)} (${at})${sub}</span>`;
  };
  const paidOff = mortgageState(g).paidOff, onLaid = loanParked(g.ship);
  const row = (p: ParkedShip) => {
    const days = daysLaidUp(g, p), berthEnds = addDays(p.since, BERTH_DAYS);
    const berth = dayOf(g.date) < dayOf(berthEnds) ? `berthing weekly until ${berthEnds}` : "in the yard's store, nothing to pay";
    return `<tr><td><b>${esc(p.name)}</b><span class="m">${esc(p.type)}</span></td><td>${where(p.at, p.port, p.loc)}${p.delivery ? `<span class="m">on her way to ${esc(p.delivery.port)}, due ${p.delivery.due}</span>` : ""}</td>
      <td>since ${p.since}<span class="m">${days} day${days === 1 ? "" : "s"}; ${berth}${days >= LAY_UP_DAYS ? "; needs the annual overhaul to be taken back" : ""}</span></td>
      <td>${p.loan && !paidOff ? "on her" : "paid off"}</td></tr>`;
  };
  const flownWhere = (() => { const w = u?.byHex.get(g.at); return w ? `${esc(w.name)} <span class="m">${esc(g.at)}</span>` : esc(g.at); })();
  return `<h3>Ships</h3>
    <table class="trade"><tr><th>Ship</th><th>Where</th><th>Laid up</th><th>Mortgage</th></tr>
      <tr><td><b>${esc(SHIP.name)}</b><span class="m">${esc(SHIP.type)}</span></td><td>${flownWhere}<span class="m">flown</span></td><td></td><td>${onLaid || paidOff ? "paid off" : "on her"}</td></tr>
      ${list.map(row).join("")}
    </table>
    <p class="note">Take one back or sell her at the Shipyard (Comms) where she lies.</p>`;
}

/** The mortgage in Admin: where it stands, and paying what is due. */
function mortgageHtml(g: GameState): string {
  const mg = mortgageState(g);
  const cr = (n: number) => `Cr${Math.round(n).toLocaleString()}`;
  if (mg.paidOff) return g.ship.mortgageCleared
    ? `<p>The ${esc(SHIP.type)} is paid for: the mortgage was paid off early on ${g.ship.mortgageCleared}.</p>`
    : `<p>The ${esc(SHIP.type)} is paid for: ${cr(mg.total)} repaid on a price of ${cr(mg.price)}${mg.shares ? `, less ${mg.shares} ship share${mg.shares === 1 ? "" : "s"}` : ""}.</p>`;
  const yearsLeft = mg.paymentsLeft * 28 / 365;
  const here = S.universe ? hereOf(S.universe, g) : null;
  const atBank = !!here && bankPort(here) && atStarport(g.ship.loc);
  const t = refinanceTerms(g);
  const warn = mg.demandBy
    ? `<p class="loss"><b>Final demand.</b> Pay everything owed, ${cr(mg.owed)}, by ${mg.demandBy} (${(mg.demandDays ?? 0) >= 0 ? `${mg.demandDays} days` : "past due"}), or we are skipping on our debts: in each new system we jump to the bank's tracers may find us (2D 8+, Core p153), and if they do, the ship is repossessed when she berths at a starport there. Refinancing also stops it.${S.game!.ship.hunted && (mg.demandDays ?? 0) < 0 ? ` <b>The tracers found us at ${esc(S.universe?.byHex.get(S.game!.ship.hunted.at)?.name ?? S.game!.ship.hunted.at)}.</b>` : ""}</p>`
    : mg.flagged ? `<p class="loss">The bank has flagged the ship: ${mg.months} payments behind. At Imperial class A and B starports services cost 10% more and there are no freight or mail contracts. A third missed payment brings a final demand (${DEMAND_DAYS} days to pay).</p>`
    : mg.months ? `<p class="loss">A payment is late: a late fee of 10% is added. Two behind, the bank flags the ship.</p>` : "";
  const refi = `<p>${atBank
    ? `<button type="button" class="small" id="refinance">Refinance here</button> <span class="m">rolls ${mg.fees ? `the late fees (${cr(mg.fees)}) and ` : ""}a charge of ${cr(t.charge)} into the loan; payments become ${cr(t.payment)}, ${t.paymentsLeft} of them${mg.months ? ", and the arrears are spread over them" : ""}.</span>`
    : `<span class="m">The mortgage can be refinanced at a class A or B starport: a charge of 2% of what is left, for payments a quarter lower.</span>`}</p>`;
  return `${warn}
    ${mg.months
      ? `<p class="pay due">Mortgage due${mg.days < 0 ? ` since ${mg.due} (${-mg.days} day${mg.days === -1 ? "" : "s"} overdue)` : " today"}: <b>${cr(mg.owed)}</b>${mg.months > 1 ? ` (${mg.months} payments)` : ""}
          <button type="button" class="act" id="paymortgage" ${mg.canPay ? "" : "disabled"}>Pay the mortgage</button></p>
         ${mg.canPay ? "" : `<p class="note">The account is ${cr(mg.owed - g.ship.credits)} short.</p>`}`
      : `<p class="pay">Next payment ${mg.due}, in ${mg.days} day${mg.days === 1 ? "" : "s"}: ${cr(mg.payment)}.</p>`}
    <dl>
      <dt>Price</dt><dd>${cr(mg.price)} <span class="m">the ${esc(loanShip(g).type)}${loanParked(g.ship) ? `, laid up at ${esc(loanParked(g.ship)!.port)}` : ", new"}</span></dd>
      <dt>Ship shares</dt><dd>${mg.shares ? `${mg.shares}, ${cr(mg.sharesCr)} off <span class="m">the crew's, pooled while they are aboard</span>` : `none <span class="m">${readSettings().poolShipShares ? "nobody aboard has any" : "pooling ship shares is off (Settings)"}</span>`}</dd>
      <dt>Lent</dt><dd>${cr(mg.lent)} <span class="m">to be repaid twice over, ${cr(mg.total)}, in ${MORTGAGE_PAYMENTS} payments</span></dd>
      <dt>Repaid</dt><dd>${cr(mg.repaid)}</dd>
      <dt>To pay off now</dt><dd><b>${cr(payoffAmount(g))}</b> <span class="m">what is left of the loan, without the interest to come${mg.fees ? ", and the late fees" : ""}</span></dd>
      <dt>Still to pay</dt><dd>${cr(mg.left)} <span class="m">${mg.paymentsLeft} payments of ${cr(mg.payment)}, about ${yearsLeft >= 1 ? `${Math.round(yearsLeft)} years` : `${Math.round(yearsLeft * 12)} months`}</span></dd>
    </dl>
    <p><button type="button" class="small" id="payoff" ${g.ship.credits >= payoffAmount(g) ? "" : `disabled title="The account is ${cr(payoffAmount(g) - g.ship.credits)} short"`}>Pay off the loan</button>
      <span class="m">${g.ship.credits >= payoffAmount(g) ? `settles the loan now for ${cr(payoffAmount(g))}.` : `the account is ${cr(payoffAmount(g) - g.ship.credits)} short of the ${cr(payoffAmount(g))} it takes.`}</span></p>
    ${refi}
    <details class="why how"><summary>How this works</summary><p class="note">Every four weeks, 1/240 of what was lent (Core Rulebook). More ship shares aboard, smaller payments; a shareholder leaving, larger.${mg.refinanced ? ` Refinanced ${mg.refinanced} time${mg.refinanced === 1 ? "" : "s"}.` : ""} Automatic payment is ${readSettings().autoPayMortgage ? "on" : "off"} (Settings).</p></details>`;
}

/** The chart's size, in its own units (it scales to the panel's width). */
const LEDGER_W = 720, LEDGER_H = 180, LEDGER_PAD = { l: 64, r: 12, t: 10, b: 22 };

/**
 * The books' headings opened to show their goods (Sales, Purchases): shut by default, and kept as they were left when
 * Admin is drawn again (the user's, 15 December 2026). A click on the heading's row opens or shuts it.
 */
const booksOpen = new Set<string>();
/** Income and Spending shut by a click on their heading (open by default; the user's, 15 December 2026). */
const booksShut = new Set<string>();
document.addEventListener("click", (e) => {
  const sect = (e.target as Element | null)?.closest?.("table.books tr.sect");
  if (sect) {
    const body = sect.closest("tbody")!, k = body.getAttribute("data-sect")!, shut = !booksShut.delete(k);
    if (shut) booksShut.add(k);
    body.classList.toggle("shut", shut);
    sect.setAttribute("aria-expanded", String(!shut));
    return;
  }
  const tr = (e.target as Element | null)?.closest?.("table.books tr[data-fold]");
  if (!tr) return;
  const k = tr.getAttribute("data-fold")!, open = !booksOpen.delete(k);
  if (open) booksOpen.add(k);
  tr.classList.toggle("open", open);
  tr.setAttribute("aria-expanded", String(open));
  for (const r of tr.closest("table")!.querySelectorAll<HTMLElement>(`tr[data-of="${k}"]`)) r.hidden = !open;
});

/**
 * Where the money came from and went (game.ts booked, the user's ruling of 14 December 2026): by kind, this year,
 * last year and since the books began, income first; goods by name under Goods sold and Goods bought.
 */
function booksHtml(g: GameState): string {
  const b = g.ship.books;
  if (!b?.since) return "";
  const year = g.date.slice(-4), last = String(Number(year) - 1);
  // The pending, not yet filed, counted under this year.
  const years: Record<string, Record<string, number>> = { ...b.years, [year]: { ...(b.years[year] ?? {}) } };
  for (const [k, v] of Object.entries(b.pending ?? {})) years[year]![k] = (years[year]![k] ?? 0) + v;
  const sum = (y: Record<string, number> | undefined, kind: string, detail?: string) => Object.entries(y ?? {})
    .filter(([k]) => (detail === undefined ? k === kind || k.startsWith(`${kind}:`) : k === `${kind}:${detail}`)).reduce((t, [, v]) => t + v, 0);
  const all = (kind: string, detail?: string) => Object.values(years).reduce((t, y) => t + sum(y, kind, detail), 0);
  const kinds = (Object.keys(BOOK_KINDS) as BookKind[]).filter((k) => Math.round(all(k)) !== 0);
  if (!kinds.length) return `<h3>Where the money went</h3><p class="note">Nothing booked since ${b.since}.</p>`;
  const sgn = (n: number) => (Math.round(n) ? `<span class="${n < 0 ? "loss" : "gain"}">${n < 0 ? "−" : "+"}Cr${Math.abs(Math.round(n)).toLocaleString()}</span>` : `<span class="m">–</span>`);
  const row = (label: string, kind: string, detail?: string, sub = false, fold = false) =>
    `<tr${sub ? ` class="sub" data-of="${kind}"${booksOpen.has(kind) ? "" : " hidden"}` : fold ? ` data-fold="${kind}" class="fold${booksOpen.has(kind) ? " open" : ""}" aria-expanded="${booksOpen.has(kind)}" title="Show or hide the goods"` : ""}><td>${sub ? "&nbsp;&nbsp;" : ""}${fold ? `<span class="caret"></span>` : ""}${esc(label)}</td><td class="num">${sgn(sum(years[year], kind, detail))}</td><td class="num">${sgn(sum(years[last], kind, detail))}</td><td class="num">${sgn(all(kind, detail))}</td></tr>`;
  const goods = (kind: string) => [...new Set(Object.values(years).flatMap((y) => Object.keys(y).filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1))))]
    .sort((x, y) => Math.abs(all(kind, y)) - Math.abs(all(kind, x)));
  const rows = (list: BookKind[]) => list.map((k) => { const sub = k === "sales" || k === "purchases" ? goods(k) : [];
    return row(BOOK_KINDS[k], k, undefined, false, sub.length > 0) + sub.map((d) => row(d, k, d, true)).join(""); }).join("");
  const income = kinds.filter((k) => all(k) > 0).sort((x, y) => all(y) - all(x));
  const spending = kinds.filter((k) => all(k) < 0).sort((x, y) => all(x) - all(y));
  const net = (y?: Record<string, number>) => Object.values(y ?? {}).reduce((t, v) => t + v, 0);
  // Income and Spending each their own body, its heading a row that shuts it, with the section's total beside it.
  const section = (k: string, label: string, list: BookKind[]) => {
    const tot = (y?: Record<string, number>) => list.reduce((t, kind) => t + sum(y, kind), 0);
    return `<tbody data-sect="${k}"${booksShut.has(k) ? ` class="shut"` : ""}><tr class="sect" aria-expanded="${!booksShut.has(k)}" title="Show or hide ${label.toLowerCase()}">
      <th><span class="caret"></span>${label}</th><th class="num">${sgn(tot(years[year]))}</th><th class="num">${sgn(tot(years[last]))}</th><th class="num">${sgn(list.reduce((t, kind) => t + all(kind), 0))}</th></tr>${rows(list)}</tbody>`;
  };
  return `<h3>Where the money went</h3>
    <table class="trade books"><tr><th></th><th class="num">${year}</th><th class="num">${last}</th><th class="num">Since ${b.since}</th></tr>
    ${income.length ? section("income", "Income", income) : ""}
    ${spending.length ? section("spending", "Spending", spending) : ""}
    <tr><td><b>Net</b></td><td class="num"><b>${sgn(net(years[year]))}</b></td><td class="num"><b>${sgn(net(years[last]))}</b></td><td class="num"><b>${sgn(Object.values(years).reduce((t, y) => t + net(y), 0))}</b></td></tr></table>
    <p class="note">Every change to the account, booked by kind as it is made; anything else shows as Other. Click Income or Spending to shut or open it, and Goods sold or Goods bought to list them by good.</p>`;
}

/** The ship's balance over time: a step line, with what it has gained or lost. */
function ledgerHtml(g: GameState): string {
  // The balance is the cash plus the goods in the hold at what was paid for them.
  const pts = (g.ship.ledger ?? []).map((p) => ({ ...p, credits: p.credits + (p.goods ?? 0) }));
  const cr = (n: number) => `${n < 0 ? "−" : ""}Cr${Math.abs(Math.round(n)).toLocaleString()}`;
  const goods = cargoAtCost(g), total = g.ship.credits + goods;
  const split = goods ? ` <span class="m">cash ${cr(g.ship.credits)} + cargo ${cr(goods)} at cost</span>` : "";
  if (pts.length < 2) return `<p>Balance <b>${cr(total)}</b>${split}.</p><p class="note">The graph starts with the next change to the account.</p>`;
  const nowH = Math.max(pts[pts.length - 1]!.h, dayOf(g.date) * 24 + g.hour);
  const at = (h: number) => { let c = pts[0]!.credits; for (const p of pts) { if (p.h > h) break; c = p.credits; } return c; };
  const change = (days: number) => total - at(nowH - days * 24);
  const diff = (n: number) => `<span class="${n >= 0 ? "gain" : "loss"}">${n >= 0 ? "+" : ""}${cr(n)}</span>`;
  const h0 = pts[0]!.h, span = Math.max(1, nowH - h0);
  const lo = Math.min(0, ...pts.map((p) => p.credits)), hi = Math.max(...pts.map((p) => p.credits), 1);
  const { l, r, t, b } = LEDGER_PAD;
  const x = (h: number) => l + ((h - h0) / span) * (LEDGER_W - l - r);
  const y = (c: number) => t + (1 - (c - lo) / (hi - lo)) * (LEDGER_H - t - b);
  let d = `M${x(h0).toFixed(1)},${y(pts[0]!.credits).toFixed(1)}`;
  for (const p of pts.slice(1)) d += `H${x(p.h).toFixed(1)}V${y(p.credits).toFixed(1)}`;
  d += `H${x(nowH).toFixed(1)}`;
  // Three gridlines: the bottom, middle and top of the range, in round numbers.
  const ticks = [lo, (lo + hi) / 2, hi];
  return `
    <p>Balance <b>${cr(total)}</b>${split} · last 4 weeks ${diff(change(28))} · since ${esc(pts[0]!.date)} ${diff(total - pts[0]!.credits)}</p>
    <p class="note">The graph covers everything recorded: every change to the account (cash, and cargo at what it cost) since ${esc(pts[0]!.date)}${pts.length >= 600 ? " (the last 600 changes)" : ""}.</p>
    <div class="ledger">
      <svg viewBox="0 0 ${LEDGER_W} ${LEDGER_H}" role="img" aria-label="The ship's balance since ${esc(pts[0]!.date)}">
        ${ticks.map((v) => `<line class="grid" x1="${l}" x2="${LEDGER_W - r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>
          <text class="axis" x="${l - 6}" y="${y(v).toFixed(1)}" text-anchor="end" dominant-baseline="middle">${cr(v)}</text>`).join("")}
        ${lo < 0 ? `<line class="zero" x1="${l}" x2="${LEDGER_W - r}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>` : ""}
        <text class="axis" x="${l}" y="${LEDGER_H - 4}">${esc(pts[0]!.date)}</text>
        <text class="axis" x="${LEDGER_W - r}" y="${LEDGER_H - 4}" text-anchor="end">${esc(g.date)}</text>
        <path class="line" d="${d}"/>
        <line class="cross" y1="${t}" y2="${LEDGER_H - b}" x1="0" x2="0" visibility="hidden"/>
        <circle class="dot" r="4" visibility="hidden"/>
        <rect class="hit" x="${l}" y="0" width="${LEDGER_W - l - r}" height="${LEDGER_H}" data-h0="${h0}" data-span="${span}"/>
      </svg>
      <div class="tip" hidden></div>
    </div>`;
}

/** The ledger's hover: a crosshair on the nearest change, with its date and the balance. */
function wireLedger(root: HTMLElement, g: GameState): void {
  const svg = root.querySelector<SVGSVGElement>(".ledger svg");
  if (!svg) return;
  const pts = (g.ship.ledger ?? []).map((p) => ({ ...p, credits: p.credits + (p.goods ?? 0) }));
  const hit = svg.querySelector<SVGRectElement>(".hit")!, cross = svg.querySelector<SVGLineElement>(".cross")!;
  const dot = svg.querySelector<SVGCircleElement>(".dot")!, tip = root.querySelector<HTMLElement>(".ledger .tip")!;
  const path = svg.querySelector<SVGPathElement>(".line")!;
  const h0 = Number(hit.dataset.h0), span = Number(hit.dataset.span);
  const { l, r } = LEDGER_PAD;
  hit.addEventListener("pointermove", (e) => {
    const box = svg.getBoundingClientRect();
    const sx = ((e.clientX - box.left) / box.width) * LEDGER_W;
    const h = h0 + ((sx - l) / (LEDGER_W - l - r)) * span;
    let p = pts[0]!;
    for (const q of pts) { if (q.h > h) break; p = q; }
    const px = l + ((p.h - h0) / span) * (LEDGER_W - l - r);
    // The line's height at that point, read off the path: the step it is on.
    const len = path.getTotalLength();
    let lo = 0, hi = len, pt = path.getPointAtLength(0);
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; pt = path.getPointAtLength(mid); if (pt.x < px + 0.5) lo = mid; else hi = mid; }
    for (const el of [cross, dot]) el.setAttribute("visibility", "visible");
    cross.setAttribute("x1", px.toFixed(1)); cross.setAttribute("x2", px.toFixed(1));
    dot.setAttribute("cx", px.toFixed(1)); dot.setAttribute("cy", pt.y.toFixed(1));
    tip.hidden = false;
    tip.innerHTML = `${esc(p.date)} ${String(Math.floor(p.hour)).padStart(2, "0")}:00<br><b>Cr${p.credits.toLocaleString()}</b>`;
    const left = (px / LEDGER_W) * box.width;
    tip.style.left = `${Math.min(box.width - 140, Math.max(0, left + 10))}px`;
    tip.style.top = `${(pt.y / LEDGER_H) * box.height - 40}px`;
  });
  hit.addEventListener("pointerleave", () => { for (const el of [cross, dot]) el.setAttribute("visibility", "hidden"); tip.hidden = true; });
}

/** Which of the Comms panels is shown: kept while the station is redrawn or revisited. */
type CommsPanel = "market" | "black" | "freight" | "passengers" | "yard";

let commsPanel: CommsPanel = "market";

/** The ship picked at the shipyard ("used:2", "new:5", "file"), kept while the page is redrawn. */
let yardPick: string | null = null;
/** The mission or offer picked on Contacts, shown in full in the right panel (a patron's id). */
let missionPick: string | null = null;
/** A design brought to the shipyard in a .ship file, to be built new. */
let yardFile: Listing | null = null;
/** At a class A yard: buy a ship and keep the one flown, laid up there (fleet.ts), rather than trade her in. */
let yardKeep = false;
/** The crewing picked for the ship to buy: true Military, false Commercial, null as her design says (reset with another pick). */
let yardCrew: boolean | null = null;

/**
 * The view on the Market, Freight and mail and Passengers tabs, one choice for all three: Local (everywhere
 * within two jumps) or Route (the stops on the way to the route's end). Until the player picks one for the route
 * plotted, it is Route on a course of more than one jump, and on the last jump of one; Local otherwise, with no
 * jump ahead or on a course of one jump from the start. A new course goes back to that.
 */
let routeView: { view: "local" | "route"; route: string } | null = null;
/** Where the last course of more than one jump goes (a hex): its last jump stays on Route. */
let longCourseTo: string | null = null;
/** The route Comms shows now (where the ship is, and where the course goes), for the choice made on it. */
let routeShown = "";
/** Asking round for work and rumours (patrons.ts): the task's label. */
const ASKING = "Asking round for work and rumours";

/** Who talks to officials on Comms' Contacts tab: the crew's best, or the hired fixer when the captain picks them. */
let bribeVia: "crew" | "fixer" = "crew";
/** Whether the fixer does the talking: picked, hired here, and better than the crew's best (only then are they offered). */
const fixerChosen = (g: GameState, w: World) => { const f = fixerBriber(g, w); return bribeVia === "fixer" && !!f && f.dm > briber(S.crew).dm; };

/** The goods guides left open on the trade page ("table heading|d66"). */
const openGuides = new Set<string>();

/** The market's order at the world and period it was first seen. */
let marketOrder: { key: string; d66s: number[] } = { key: "", d66s: [] };

/** Asking the Navy for a letter of marque (marque.ts), on Comms at a naval base. */
function marqueAsk(g: GameState, u: Universe, here: World): string {
  const h = marqueHere(g, here, u), hand = marqueHand(g, S.crew);
  if (!h) return `<h3>Letters of marque</h3><p class="note">${esc(authorityOf(here, u).name)} grants no letters of marque.</p>`;
  const standing = standingDM(h.missions), dm = hand.dm + standing;
  return `<h3>Letters of marque</h3>
    <p><button type="button" class="act" id="mq-apply" ${h.why ? `disabled title="${esc(h.why)}"` : ""}>Ask ${esc(possessive(h.name))} Navy for a letter against ${esc(h.against.map(powerName).join(" and "))}</button>
      <span class="m">Cr${MARQUE_FEE.toLocaleString()} paid on asking, granted or not; the answer in 1D days, and the ship needn't wait for it. ${esc(hand.who?.name ?? "Nobody")}, ${hand.skill} ${hand.dm >= 0 ? "+" : "−"}${Math.abs(hand.dm)}; standing with the Navy ${standing >= 0 ? "+" : "−"}${Math.abs(standing)} (${h.missions} naval mission${h.missions === 1 ? "" : "s"} done for it, +1 each up to five): ${Math.round(chance2D(dm, 8) * 100)}% to be granted</span></p>
    ${h.why ? `<p class="note">${esc(h.why)}.</p>` : ""}`;
}

/** Letters of marque and prizes (marque.ts): the letter held, asking for one here, and the prize court. Admin's Law tab. */
function marqueSection(g: GameState): string {
  const m = marqueNow(g);
  const letter = m ? `<p>We hold <b>${esc(powers(m.issuer))} letter of marque</b> against ${esc(m.against.map(powerName).join(" and "))}, granted ${m.granted}, until ${m.until}${(() => { const d = dayOf(m.until) - dayOf(g.date); return d > 1 ? `, ${d} days left` : d === 1 ? ", 1 day left" : ", its last day"; })()}.</p>
    <p class="m">It covers attacks on their ships (a lane trader's home world, else the system she is met in) in their space, with our transponder on. Any other attack on a lawful ship voids it.</p>`
    : `<p>We hold no letter of marque.</p>`;
  const asked = g.ship.marqueAsked;
  const waiting = asked ? `<p>We asked ${esc(asked.name)} on ${asked.asked} for a letter against ${esc(asked.against.map(powerName).join(" and "))}: the answer comes by ${asked.due}, wherever we are. Until then no letter covers us.</p>` : "";
  const ask = `<p class="note">Letters of marque are granted by the Navy: ask at a naval base by a class A or B starport, on Comms there. The Imperium grants them against the Zhodani and the Sword Worlds; the Sword Worlds against the Imperium and the Darrians; the Darrians against the Sword Worlds; the Zhodani against the Imperium.</p>`;
  return `<h3 class="top">Letters of marque</h3>${letter}${waiting}${ask}`;
}

/** A prize's cargo priced where we are: what it fetches here at a market, else at base prices. */
function prizeCargoValue(g: GameState, u: Universe, here: World): (c: Prize["cargo"][number]) => number {
  const trading = (atMarket(g) && canTrade(here)) || atCorsairBase(g);
  return (c) => (trading ? saleValue(g, u, here, S.crew, { kind: "goods", d66: c.d66, name: c.name, tons: c.tons, paid: 0, from: here.at, bought: g.date }, true).total : cargoBase(c));
}

/** What handing in a prize is called: a pirate's to the authorities, a letter's to the prize court, salvage sold. */
const prizeVerb = (p: Prize) => (p.salvage ? "Sell" : p.pirates ? "Hand in" : "Take before the prize court");

/** Prizes in company (marque.ts): each with her award, and the button to hand her in where she can be. Admin's Law tab. */
function prizesSection(g: GameState, u: Universe, here: World): string {
  const prizes = g.ship.prizes ?? [], cargoHere = prizeCargoValue(g, u, here);
  // Two rows a prize, so the narrow column isn't squashed a word to a line (the user's, 15 December 2026).
  const prizeRows = prizes.map((p) => {
    const why = prizeCourtHere(g, here, p), a = prizeAward(p, why ? cargoBase : cargoHere);
    return `<tr><td><b>${esc(p.type)} ${esc(p.name)}</b></td><td class="num">Cr${a.total.toLocaleString()}<span class="m">${why ? "about, at base prices" : "here"}</span></td>
      <td class="num"><button type="button" class="small" data-prizecourt="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>${p.salvage ? "Sell her" : p.pirates ? "Hand her in" : "Prize court"}</button></td></tr>
      <tr><td colspan="3"><span class="m">${p.salvage ? `found adrift ${p.taken}, for salvage` : p.pirates ? `taken from pirates ${p.taken}, for any starport or naval or scout base` : `taken ${p.taken} under ${esc(powers(p.issuer))} letter`} · ${Math.round(p.condition * 100)}% sound · ${p.cargo.length ? esc(p.cargo.map((c) => `${c.tons} t ${c.name}`).join(", ")) : "no cargo"} · prize crew ${esc(p.crew.join(" and "))}${why ? ` · ${esc(why)}` : ""}</span></td></tr>`;
  }).join("");
  return `<h3>Prizes in company</h3>
    ${prizes.length ? `<table class="trade"><tr><th>Prize</th><th class="num">Award</th><th></th></tr>${prizeRows}</table>` : `<p class="note">None. A merchant that strikes to an attack a letter covers can be taken whole (Piloting, after the fight): two of the crew sail her as the prize crew.</p>`}
    <details class="why how"><summary>How this works</summary><p class="note">House rules after the Drinaxian Companion: a prize court of the power whose letter she was taken under (a class A or B starport) condemns her, paying ${Math.round(PRIZE_SHARE * 100)}% of her value new for her damage, and ${Math.round(PRIZE_SHARE * 100)}% of what her cargo fetches there, in 1D days (at a naval or scout base, the lower of two 1D rolls). Goods looted under a letter sell openly in its issuer's space. Caught by the enemy, a letter is DM−2 on the sentence (not in the Imperium's courts).</p></details>`;
}

function comms(): () => void {
  const g = S.game!, u = S.universe!, here = hereOf(u, g);
  const period = periodOf(g.date);
  // Landed at a corsair base (corsair.ts): a little trade, its black market at once, a few passengers; no freight.
  const atBase = atCorsairBase(g);
  const trading = (atMarket(g) && canTrade(here)) || atBase;
  // Docked at a naval or scout base (bases.ts): asking round there, no market and no black market.
  const station = dockedBase(g), stationName = station ? basesAt(here).find((x) => x.kind === station)?.title ?? "base" : "";
  // This starport (the highport is its planet's): its own brokers, prices and local broker (market.ts portAt).
  const port = portAt(u, g, here);
  const dealer = dealerAt(g, here, S.crew, port);
  const ours = crewBroker(S.crew);
  const local = localBroker(here, period, port);
  const hired = !!g.ship.market?.[`${port}|${period}|broker`];
  const used = cargoTons(g);
  const free = Math.floor(SHIP.cargoCapacity - used + 1e-9);
  const cr = (n: number) => `Cr${Math.round(n).toLocaleString()}`;
  const jumpsText = (p: Prospect) => `${p.jumps} jump${p.jumps === 1 ? "" : "s"}`;
  /** "+Cr9,000", "−Cr2,000" */
  const money = (n: number) => `${n < 0 ? "−" : "+"}${cr(Math.abs(n))}`;
  // The broker at each destination: the crew's, with the ship's quirks there and the crew's morale (a local broker there is a gamble).
  const dealerFor = (w: World) => crewDealerAt(g, w, S.crew);
  // Where a good should sell, a market our sales have glutted counted against it (market.ts glutDM).
  const sellerFor = (d66: number) => (w: World) => { const d = dealerFor(w), dm = glutDM(g, w.at, d66); return dm ? { ...d, dm: d.dm - dm } : d; };
  // Trade lanes here (house rule, market.ts laneDM): a DM to both price rolls.
  const laneHere = laneDM(u, here);
  const laneNote = (l: typeof laneHere) => l.buy ? `${l.buy > 0 ? "+" : "−"}${Math.abs(l.buy)} on the purchase roll, ${l.sell > 0 ? "+" : "−"}${Math.abs(l.sell)} on the sale roll` : "no DM to prices";
  // A mark by a world where the good is against the law: sold there only on the black market, and a search would find it.
  const illegalAt = (good: Good | undefined, w: World) => {
    const ban = good ? banOf(good, w.profile.law) : null;
    if (ban === null) return "";
    const why = good!.illegal ? `${esc(good!.name)} is illegal everywhere` : `${esc(good!.name)} is banned at Law Level ${ban} and over; ${esc(w.name)}'s is ${w.profile.law}`;
    return ` <span class="illegal" title="Illegal at ${esc(w.name)}: ${why}. The price is the black market's, if the crew find a supplier there (or a fixer, for 20%), and a search there would find it.">🚫</span>`;
  };
  /** "Jewell (1 jump): expected profit about +Cr9,000/t, could be −Cr2,000 to +Cr15,000" and the next best, quietly. */
  const hint = (list: Prospect[], good?: Good) => {
    if (!list.length) return `<span class="m">no profit expected within reach</span>`;
    const p = list[0]!;
    const lane = p.lane ? `Trade lanes there: ${p.lane.label}, ${p.lane.sell ? `${p.lane.sell > 0 ? "+" : "−"}${Math.abs(p.lane.sell)} on the sale roll` : "no DM"}. ` : "";
    return `<span class="best" title="${esc(lane)}Expected sale ${cr(p.price)}/t, the average of the 3D roll there; half the time the offer falls in the range shown (the 25th to 75th percentile of the roll).">
        <b>${esc(p.world.name)}</b>${illegalAt(good, p.world)} (${jumpsText(p)}): expected profit about <span class="gain">${money(p.profit)}/t</span>,
        could be ${money(p.low)} to ${money(p.high)}
        <span class="${p.chance < 0.6 ? "soon" : "m"}" title="The price there is a 3D roll: this is how often it covers what was paid">${Math.round(p.chance * 100)}% chance of a profit</span></span>`
      + (list.length > 1 ? `<span class="more">${list.slice(1).map((q) => `${esc(q.world.name)}${illegalAt(good, q.world)} (${jumpsText(q)}) about ${money(q.profit)}/t`).join(" · ")}</span>` : "");
  };

  // Each good's guide: an ⓘ by its name opens where it is best bought and sold, and why.
  const infoBtn = (good: Good) => `<button type="button" class="info" data-info="${good.d66}" title="Where to buy and sell ${esc(good.name)}, and why">i</button>`;
  const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
  const guideHtml = (good: Good) => {
    const gd = goodGuide(u, here, good);
    const codes = (list: { code: string; dm: number }[]) => list.map((c) => `${CODE_NAMES[c.code as keyof typeof CODE_NAMES]} ${sign(c.dm)}`).join(", ") || "none";
    const where = (list: typeof gd.buyNear, none: string) => list.length
      ? `<ol>${list.map((e) => `<li><b>${esc(e.world.name)}</b> <span class="m">${e.world === here ? "here" : `${e.jumps} jump${e.jumps === 1 ? "" : "s"}`}</span> DM ${sign(e.dm)} <span class="m">${esc(e.why)}</span></li>`).join("")}</ol>`
      : `<p class="m">${none}</p>`;
    return `<div class="guide">
      <p>${esc(good.name)} come from ${esc(gd.produced)}.${good.illegal ? " Illegal in the Imperium: bought only on the black market, and sold there, or openly on a world of Law Level 0." : ""}</p>
      <div class="guide-cols">
        <div><h4>Cheapest to buy</h4>
          <p class="m">Purchase DMs: ${codes(gd.buyCodes)}</p>
          ${where(gd.buyNear, "Nowhere within two jumps that makes it has an edge.")}</div>
        <div><h4>Best to sell</h4>
          <p class="m">Sale DMs: ${codes(gd.sellCodes)}</p>
          ${where(gd.sellNear, "Nowhere within two jumps has an edge.")}</div>
      </div>
      <p class="note">Why: the price is a 3D roll on the price table, and each DM moves it a step: plus on the Purchase DMs makes the asking price lower, plus on the Sale DMs makes the offer higher. Only the largest of each list that a world's trade codes earn counts, and the other list counts against it: a world that wants a good won't sell it cheap, and one that makes it won't pay much for it. Your broker's skill adds to both. Trade lanes count too (a house rule): where busy lanes bring ${LANES.busy} or more ships a day, goods are plentiful and buyers well supplied, +1 to the purchase roll and −1 to the sale roll (+2 and −2 at ${LANES.veryBusy} or more); at the end of quiet lanes, under ${LANES.quiet} a day or none, −1 to the purchase roll and +1 to the sale roll. Not on the black market.</p>
    </div>`;
  };

  // A Tainted cargo bay (an older ship's quirk) spoils food, drink, live animals and medical goods.
  const tainted = (g.ship.quirks ?? []).includes("tainted");
  // The market: what the supplier has, what it asks, and where it would sell at a profit.
  let marketHtml = "";
  // The route: the course plotted (or being plotted) in Astrogation, else the system picked there; the
  // systems on the way to it, where the Route view looks for buyers.
  const plotNow = (g.ship.busy?.tasks ?? []).find((t) => t.plot)?.plot ?? g.ship.plot;
  const routeHex = plotNow ? plotNow.dest ?? plotNow.to : astroTarget;
  const routeDest = routeHex ? u.byHex.get(routeHex) ?? null : null;
  const routePath = routeDest && routeDest !== here ? plotFuelledCourse(u, here, routeDest, SHIP.jump, fuelPlanFor(g)) : null;
  const routeStops = (routePath ?? []).slice(1);
  /** What a good bought at `paid` should fetch at each starport on the route (`spoiled` of it lost), the profitable ones, best first. */
  const onRoute = (good: (typeof GOODS)[number], paid: number, spoiled: number): Prospect[] => routeStops
    .map((w, i) => ({ w, jumps: i + 1 }))
    .filter(({ w }) => canTrade(w))
    .map(({ w, jumps }): Prospect | null => {
      // Banned at a stop: only its black market buys it, at the black market's price (none, no sale).
      if (banOf(good, w.profile.law) !== null) return blackProspectAt(here, w, jumps, good, paid, ours);
      return prospectAt(u, here, w, jumps, good, paid, sellerFor(good.d66)(w), spoiled);
    })
    .filter((p): p is Prospect => !!p && p.profit > 0)
    .sort((a, b) => b.profit - a.profit || a.jumps - b.jumps);
  const routeKey = `${g.at}>${routeHex ?? ""}`;
  routeShown = routeKey;
  if (routeStops.length > 1) longCourseTo = routeHex ?? null;
  const routeMode = routeView?.route === routeKey ? routeView.view === "route"
    : routeStops.length > 1 || (routeStops.length === 1 && routeHex === longCourseTo);
  const modeBar = `<div class="modes"><button type="button" data-mode-view="local" class="${routeMode ? "" : "on"}">Local</button><button type="button" data-mode-view="route" class="${routeMode ? "on" : ""}">Route${routeDest && routeDest !== here ? ` to ${esc(routeDest.name)}` : ""}</button></div>`;
  // Freight and passengers: the destinations listed, Local (all within one jump) or Route (the next stop on the way).
  const onView = (list: Route[]) => list.map((r, k) => ({ r, k }))
    .filter(({ r }) => !routeMode || routeStops.includes(r.to))
    .sort((x, y) => routeMode ? routeStops.indexOf(x.r.to) - routeStops.indexOf(y.r.to) : 0);
  const aheadNote = (what: string, list: Route[]) => routeMode
    ? routePath
      ? `<p class="note">On the way to ${esc(routeDest!.name)}: ${routeStops.map((w) => esc(w.name)).join(" → ")}.${routeStops.some((w) => !list.some((r) => r.to === w)) ? ` ${what} go only one jump ahead: the stops further on come up as the ship gets there.` : ""}</p>`
      : `<p class="loss">${routeDest && routeDest !== here ? `No course to ${esc(routeDest.name)} that the fuel allows.` : "No route: plot a course, or pick a destination, in Astrogation."}</p>`
    : "";
  if (trading) {
    const offers = marketOf(here, period, g.ship.market, port).map((o) => {
      const tip = tipDM(g, here, o.good.d66, "buy"), pct = purchasePct(u, here, period, o.good, dealer, port, tip);
      // What a ton costs in all: the asking price and any local broker's cut, as buy() charges it.
      const price = Math.round(o.good.base * pct / 100 * (1 + dealer.cut));
      // A trade nexus: a buy over 100 tons has DM+2 on the Purchase roll (ports.ts nexusBulkDM), its own price.
      const bulkDM = nexusBulkDM(here, NEXUS_BULK_TONS + 1, port);
      const bulk = bulkDM ? Math.round(o.good.base * purchasePct(u, here, period, o.good, dealer, port, tip + bulkDM) / 100 * (1 + dealer.cut)) : undefined;
      // Local: the best buyers within two jumps; Route: the best on the way to the route's end. A tainted bay's spoilage is expected, not yet rolled.
      const spoil = expectedSpoil(g, o.good);
      const best = routeMode ? onRoute(o.good, price, spoil) : prospects(u, here, o.good, price, sellerFor(o.good.d66), spoil);
      // What the ship could take: what the supplier has, the hold has room for and the account can pay for.
      // Over 100 tons at a nexus, what the account can pay for at the bulk price.
      const can0 = Math.max(0, Math.min(o.tons, free, Math.floor(g.ship.credits / price)));
      const canBulk = bulk ? Math.max(0, Math.min(o.tons, free, Math.floor(g.ship.credits / bulk))) : 0;
      const can = canBulk > NEXUS_BULK_TONS ? canBulk : can0;
      return { ...o, pct, price, bulk, best, can };
    }).sort((x, y) => (y.best[0]?.profit ?? -1) * Math.max(y.can, 0.01) - (x.best[0]?.profit ?? -1) * Math.max(x.can, 0.01));
    // The order is set when the market is first seen this period (each view its own), so buying does not reshuffle it.
    const orderKey = `${here.at}|${period}|${routeMode ? `route|${routeHex}` : "local"}`;
    if (marketOrder.key !== orderKey) marketOrder = { key: orderKey, d66s: offers.map((o) => o.good.d66) };
    const rank = (d: number) => { const i = marketOrder.d66s.indexOf(d); return i < 0 ? 999 : i; };
    offers.sort((x, y) => rank(x.good.d66) - rank(y.good.d66));
    const routeNote = routeMode
      ? routePath
        ? `<p class="note">On the way to ${esc(routeDest!.name)}: ${routeStops.map((w) => esc(w.name)).join(" → ")}. Each good shows what it should fetch at the starports on the way, the best first.</p>`
        : `<p class="loss">${routeDest && routeDest !== here ? `No course to ${esc(routeDest.name)} that the fuel allows.` : "No route: plot a course, or pick a destination, in Astrogation."}</p>`
      : "";
    marketHtml = `
      <h3 class="top">Market at ${atBase ? "the corsair base" : esc(here.name)}</h3>
      ${atBase ? `<p class="note">The base's dealers have little: the world's goods, in small lots, and none of the extras a starport turns up.</p>` : ""}
      ${modeBar}${routeNote}
      <table class="trade"><tr><th>Goods</th><th class="num">Tons</th><th class="num">Asking / t</th><th>${routeMode ? "Expected to sell for, on the route" : "Expected to sell for, nearby"}</th><th></th></tr>
        ${offers.map((o) => `<tr class="${o.tons ? "" : "sold"}">
          <td>${esc(o.good.name)} ${infoBtn(o.good)}${tainted && PERISHABLE.has(o.good.d66) ? ` <span class="loss" title="The tainted cargo bay spoils it: 1D x 10% of its value lost by the time it is sold">⚠ spoils</span>` : ""}<span class="m">base ${cr(o.good.base)}</span></td>
          <td class="num">${o.tons || "sold out"}</td>
          <td class="num">${cr(o.price)}<span class="m">${o.pct}% of base</span>${o.bulk ? `<span class="m" title="A trade nexus: DM+2 on the Purchase roll for a buy over ${NEXUS_BULK_TONS} tons">over ${NEXUS_BULK_TONS} t: ${cr(o.bulk)}</span>` : ""}</td>
          <td>${hint(o.best, o.good)}</td>
          <td class="num">${tonsSlider("d66", o.good.d66, o.can, o.price, o.bulk)}
            <button type="button" class="small" data-buy="${o.good.d66}" ${o.can < 1 ? `disabled title="${!o.tons ? "Sold out" : free < 1 ? "The hold is full" : "Not enough credits for a ton"}"` : ""}>${buyLabel(o.can, perTonFor(o.can, o.price, o.bulk))}</button>
            ${o.can >= 1 && o.best[0] ? `<span class="m">${o.can} t: expected about ${money(o.best[0].profit * o.can)}, could be ${money(o.best[0].low * o.can)} to ${money(o.best[0].high * o.can)}</span>` : ""}</td></tr>`).join("")}
      </table>
      <p class="note">Trade lanes at ${esc(here.name)}: ${esc(laneHere.label)}, ${laneNote(laneHere)} (a house rule: busy lanes bring goods in and buyers well supplied; quiet ones leave a world short).</p>
      <details class="why how"><summary>How this works</summary><p class="note">Prices are ${esc(dealer.name)}'s, this period (${PERIOD_DAYS} days). "Expected" is the average of the price roll ${esc(ours.name)} would get at that world's starport, with that world's trade codes and lanes, after what a tainted bay would spoil, against what a ton costs here in all; the real offer is rolled when you get there, and swings a long way either side: half the time it falls in the range shown, and the chance says how often it covers the cost. The profit is before fuel, berthing and the time it takes. A poor offer can be waited out: prices change every period. Ordered by the expected profit with the hold space and credits you have.</p></details>`;
  } else {
    marketHtml = `<h3 class="top">Market</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to trade." : `${esc(here.name)} has no starport to trade at.`}</p>`;
  }

  // The hold: goods (with what they fetch here and nearby), freight and mail; goods stowed in hidden compartments too.
  const comp = compartmentsOf(g);
  // Customs or the port police aboard (game.ts underInspection): nothing sold, stowed or brought out until they're done.
  const inspected = inspectionBlock(g);
  const stowButtons = (l: Extract<typeof g.ship.hold[number], { kind: "goods" }>, i: number) => {
    if (inspected) return "";
    const out: string[] = [];
    const fuelShut = comp.fuelOpen ? "" : ` disabled title="Only with the tanks a quarter full or less"`;
    if (l.hidden) out.push(`<button type="button" class="small" data-stow="${i}:hold"${l.hidden === "fuel" ? fuelShut : ""}>Bring out</button>`);
    if (l.hidden !== "compartment" && comp.concealed) out.push(`<button type="button" class="small" data-stow="${i}:compartment" ${comp.inConcealed >= comp.concealed ? `disabled title="The concealed compartments are full"` : `title="Stow it in the concealed compartments: DM−4 to a search"`}>Conceal</button>`);
    if (l.hidden !== "fuel" && comp.fuel) out.push(`<button type="button" class="small" data-stow="${i}:fuel" ${!comp.fuelOpen ? fuelShut : comp.inFuel >= comp.fuel ? `disabled title="The fuel tank compartments are full"` : `title="Stow it in a fuel tank compartment: DM−6 to a search"`}>In the tanks</button>`);
    return out.join("");
  };
  const holdRows = g.ship.hold.map((l, i) => {
    if (l.kind === "goods") {
      const good = GOODS.find((x) => x.d66 === l.d66)!;
      const banned = isContraband(l, here);
      // Bought here: not for sale back here for a month (market.ts resaleBlock).
      const again = resaleBlock(g, here, l, port);
      // A patron's secret cargo (patrons.ts) is theirs: carried, hidden if need be, never sold.
      const v = trading && !banned && !again && !l.mission ? saleValue(g, u, here, S.crew, l) : null;
      const gain = v ? v.total - l.paid * v.tons : 0;
      // A buyer takes only so much (market.ts buyerAt): Sell for them, Sell all for buyer after buyer, each the more glutted.
      const all = v && v.left > 0 ? sellAllValue(g, u, here, S.crew, i) : null;
      // Where it should sell: Local, the best within two jumps; Route, the stops on the way (black markets for illegal goods).
      // Against what was paid for it, with what has spoiled in a tainted bay (already rolled for a lot aboard).
      const spoil = spoiledPct(g, l) / 100;
      const best = routeMode
        ? onRoute(good, l.paid, spoil)
        // Illegal goods: the black markets, and the open market at a world of Law Level 0 (tables.ts banOf).
        : good.illegal ? [...blackProspects(u, here, good, l.paid, ours), ...prospects(u, here, good, l.paid, sellerFor(good.d66), spoil)].sort((a, b) => b.profit - a.profit || a.jumps - b.jumps).slice(0, 4)
        : prospects(u, here, good, l.paid, sellerFor(good.d66), spoil);
      return `<tr><td>${esc(l.name)} ${infoBtn(good)}${banned ? ` <span class="loss" title="Banned at ${esc(here.name)}: a search ${l.hidden ? "might" : "would"} find it">contraband here</span>` : ""}${l.hidden ? ` <span class="gain">${l.hidden === "fuel" ? "in a fuel tank compartment" : "concealed"}</span>` : ""}<span class="m">${l.mission ? `a patron's cargo for ${esc(u.byHex.get(patronOf(g, l.mission)?.mission.to ?? "")?.name ?? "delivery")}, not ours to sell` : `from ${esc(u.byHex.get(l.from)?.name ?? l.from)}, ${l.bought}`}</span></td><td class="num">${l.tons}</td>
        <td class="num">${cr(l.paid)}</td>
        <td>${l.mission ? `<span class="m">Delivered for the job (Contacts).</span>` : ""}${banned && trading && !l.mission ? `<span class="m">Black market only here.</span>` : ""}${again && trading && !banned ? `<span class="m">${esc(again)}</span>` : ""}${v ? `Offered <b>${cr(v.perTon)}</b>/t here (${v.pct}%${v.spoiled ? `, ${v.spoiled}% spoiled` : ""}${v.glut ? `, glutted by our sales: DM−${v.glut}` : ""}): profit <span class="${gain >= 0 ? "gain" : "loss"}">${money(Math.round(gain / v.tons))}/t</span> <span class="mi">(${cr(v.total)} for ${all ? `the ${v.tons} t this buyer wants` : `the ${l.tons} t`}, ${gain >= 0 ? "+" : "−"}${cr(Math.abs(gain))} in all)</span>${all ? `<span class="m">All ${l.tons} t: ${cr(all.total)} from ${all.buyers} buyers, each DM−1 on the last, the last at ${all.lastPct}%.</span>` : ""}` : ""}${l.mission ? "" : hint(best, good)}</td>
        <td class="num">${v ? `<button type="button" class="small" data-sell="${i}"${inspected ? ` disabled title="${esc(inspected)}"` : ` title="Sell ${all ? `the ${v.tons} t this buyer wants` : `the ${l.tons} t`} for ${cr(v.total)}"`}>Sell${all ? ` (${v.tons} t)` : ""}</button>` : ""}${all ? `<button type="button" class="small" data-sellall="${i}"${inspected ? ` disabled title="${esc(inspected)}"` : ` title="Sell all ${l.tons} t, buyer after buyer: ${cr(all.total)} in all"`}>Sell all</button>` : ""}${inSpace(g) ? `<button type="button" class="small" data-dump="${i}" title="Jettison it: ${esc(dumpCost(l).text)}">Dump</button>` : ""}${stowButtons(l, i)}</td></tr>`;
    }
    const to = u.byHex.get(l.to)?.name ?? l.to;
    const job = l.kind === "freight" && l.mission ? patronOf(g, l.mission) : undefined;
    const what = l.kind === "mail" ? `Mail, ${l.containers} container${l.containers === 1 ? "" : "s"}` : job ? `${job.who}'s cargo${l.kind === "freight" && l.dangerous ? " (dangerous)" : ""}` : "Freight";
    const late = l.kind === "freight" && dayOf(g.date) > dayOf(l.due);
    return `<tr><td>${esc(what)}<span class="m">for ${esc(to)}</span></td><td class="num">${l.tons}</td><td class="num">${cr(job ? job.mission.pay : l.fee)}<span class="m">${job ? "the job's pay" : "on delivery"}</span></td>
      <td>${l.kind === "freight" ? `<span class="${late ? "loss" : ""}">Due ${l.due}${late ? (job ? ": late, the patron pays less (1D+4 tenths off)" : ": late, pays less") : ""}</span>` : "Flat fee, no deadline"}</td>
      <td class="num"><button type="button" class="small" data-dump="${i}" title="Jettison it: ${esc(dumpCost(l).text)}">Dump</button></td></tr>`;
  }).join("");
  // Passengers aboard, and the berths: staterooms (less the crew's) and low berths.
  const berths = berthsOf(g, S.crew);
  const pax = g.ship.passengers ?? [];
  const highLuggage = Math.round(pax.reduce((s, p) => s + p.count * LUGGAGE_TONS[p.passage], 0) * 10) / 10;
  const basicHeld = pax.reduce((s, p) => s + (p.inHold ?? 0), 0);
  const holdHtml = `
    <h3>Hold · ${used} of ${SHIP.cargoCapacity} t${(() => {
      const cb = contrabandAboard(g, here), open = cb.filter((l) => !l.hidden).reduce((s, l) => s + l.tons, 0), hid = cb.filter((l) => l.hidden).reduce((s, l) => s + l.tons, 0);
      return `${open ? ` <span class="loss">· ${open} t contraband here</span>` : ""}${hid ? ` <span class="gain">· ${hid} t of it stowed out of sight</span>` : ""}`;
    })()}</h3>
    ${inspected ? `<p class="loss">${esc(inspected)}: no goods sold, no freight, mail or passengers off, nothing stowed or brought out. The bridge HUD can fast-forward it.</p>` : ""}
    ${g.ship.hold.length ? `<table class="trade"><tr><th>Lot</th><th class="num">Tons</th><th class="num">Paid / t</th><th></th><th></th></tr>${holdRows}</table>` : `<p class="note">Empty.</p>`}
    ${comp.concealed || comp.fuel ? `<p class="m">Hidden compartments: ${[comp.concealed ? `concealed ${comp.inConcealed} of ${comp.concealed} t (DM−4 to a search)` : "", comp.fuel ? `fuel tank ${comp.inFuel} of ${comp.fuel} t (DM−6; reached only with the tanks a quarter full or less${comp.fuelOpen ? "" : ", shut now"})` : ""].filter(Boolean).join(" · ")}. What is stowed there takes no room in the hold.</p>` : ""}
    ${highLuggage || basicHeld ? `<p class="note">With ${[highLuggage ? `${highLuggage} t of passengers' luggage` : "", basicHeld ? `${basicHeld} basic passenger${basicHeld === 1 ? "" : "s"} bedded down in ${basicHeld * 2} t` : ""].filter(Boolean).join(" and ")}.</p>` : ""}`;

  // The black market (contraband.ts): find a supplier or hire a fixer, then buy and sell what is banned here.
  // Contacts (the user's layout, 2026-11-23): looking for a contact on top, the black market and the contraband
  // aboard below, and on the right the contacts made (and, to come, patrons with a rumour, a mission or a deal).
  // The contraband aboard, wherever the ship is: what the black market here offers for it once a contact is found.
  const contrabandHtml = (offered: boolean) => {
    const mine = g.ship.hold.map((l, i) => ({ l, i })).filter(({ l }) => l.kind === "goods" && isContraband(l, here));
    return `<h3>Contraband aboard</h3>${mine.length ? `<table class="trade"><tr><th>Lot</th><th class="num">Tons</th><th class="num">Paid / t</th><th>Offered here</th><th></th></tr>
      ${mine.map(({ l, i }) => { if (l.kind !== "goods") return "";
        const from = `<td>${esc(l.name)}<span class="m">from ${esc(u.byHex.get(l.from)?.name ?? l.from)}, ${l.bought}${l.hidden ? `, stowed ${l.hidden === "fuel" ? "in the fuel tanks" : "in a hidden compartment"}` : ""}</span></td><td class="num">${l.tons}</td><td class="num">${cr(l.paid)}</td>`;
        if (l.mission) return `<tr>${from}<td><span class="m">A patron's cargo: delivered for the job, not sold.</span></td><td></td></tr>`;
        if (!offered) return `<tr>${from}<td><span class="m">${trading ? "Find a contact to sell it." : "Banned here."}</span></td><td></td></tr>`;
        const v = blackSaleValue(g, here, S.crew, l, port), gain = v.total - l.paid * l.tons, again = resaleBlock(g, here, l, port);
        return `<tr>${from}
          <td>${again ? `<span class="m">${esc(again)}</span>` : `<b>${cr(v.perTon)}</b>/t (${v.pct}%): profit <span class="${gain >= 0 ? "gain" : "loss"}">${gain >= 0 ? "+" : "−"}${cr(Math.abs(Math.round(gain / l.tons)))}/t</span> <span class="mi">(${cr(v.total)} for the ${l.tons} t, ${gain >= 0 ? "+" : "−"}${cr(Math.abs(gain))} in all)</span>`}</td>
          <td class="num">${again ? "" : `<button type="button" class="small" data-bmsell="${i}"${inspected ? ` disabled title="${esc(inspected)}"` : ""}>Sell</button>`}</td></tr>`; }).join("")}</table>` : `<p class="note">None that is banned here.</p>`}`;
  };
  const howBlack = `<details class="why how"><summary>How this works</summary><p class="note">Core Rulebook pp242-245 and 256-257. Finding a supplier is an Average (8+) Streetwise check; a fixer is a local broker for illegal goods. The supplier has the illegal goods this world's trade codes make, and one more. A locally banned good sells at the higher of its Sale DM and the Law Level less the ban's level. Caught with contraband, it is seized and the court sentences: 2D + the Law Level (less a local ban's level), less an Advocate check's Effect. Searches finding it on 8+ is a house rule.</p></details>`;
  const blackHead = `<h3 class="top">Black market${atBase ? " at the corsair base" : trading ? ` at ${esc(here.name)}` : ""}</h3>`;
  // Asking round the startown for work and rumours (patrons.ts): Carouse or Streetwise, Average (8+), 1D hours.
  const askWhere = atBase ? "at the corsair base" : station ? `at ${esc(here.name)} ${esc(stationName)}` : trading ? `at ${esc(here.name)}` : "";
  const askHtml = (() => {
    if (!trading && !station) return `<p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to ask round for work and rumours." : `${esc(here.name)} has no starport: nobody to ask.`}</p>`;
    const hand = workHand(S.crew), tries = workTries(g, here), asking = (g.ship.busy?.tasks ?? []).some((t) => t.label === ASKING);
    const bdm = baseWorkDM(g, S.crew), unpaid = moraleDM(g), chanceNow = chance2D(workDM(g, here, S.crew) + bdm.dm + unpaid, WORK_TARGET);
    // What the last ask here found (the log's line for it).
    const last = (g.ship.log ?? []).find((l) => l.includes(`Asking round at ${here.name}`));
    // Regulars here (missionplay.ts): called on directly, no check.
    const regs = regularsHere(g, here.at, stationHere(g) ?? "port");
    const regsHtml = regs.length ? `<h3>Regulars</h3>${regs.map((r) => { const why = callBlock(g, r);
      // Nothing more from them this month (called on already, or nothing to give): the whole entry greys out (the user's).
      return `<p${spentThisMonth(g, r) ? ` class="spent"` : ""}><button type="button" class="small" data-callon="${esc(r.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Call on ${esc(r.who)}${baseMark(r.station)} · 1D hours</button>
        <span class="m">${esc(r.title)}: ${r.done} mission${r.done === 1 ? "" : "s"} done for them since ${r.since}. No check: work on 1D 4+${r.done > 1 ? ` (DM+${regularDM(r)} for the missions done)` : ""}${r.done >= 3 ? `, the better paid of two jobs, at ${regularPay(r.done)} times the pay` : ""}, else news on 1D 4+. Once a month.</span></p>`; }).join("")}` : "";
    return `${last ? `<p class="m">Last time: ${esc(last.replace(/^\S+ /, ""))}</p>` : ""}
      ${station === "naval" ? (() => {
        // Our standing with this Navy (patrons.ts navalStanding): the DMs on its table, Effect and an officer aside.
        const st = navalStanding(u, g, here, S.crew), total = st.reduce((t, x) => t + x.dm, 0);
        return `<p class="m">Naval Intelligence gives bigger jobs to ships it trusts. Our standing with them: ${st.length ? `${st.map((x) => `${esc(x.label)} ${x.dm > 0 ? "+" : "−"}${Math.abs(x.dm)}`).join(", ")}; DM${total < 0 ? "−" : "+"}${Math.abs(total)}` : "nothing yet, DM+0"} on 2D, more for a good Effect asking round or an officer we know (Help).</p>`;
      })() : station === "scout" ? `<p class="m">The news comes in through a scout base, and the Scout Service has survey contracts.</p>` : ""}
      <p><button type="button" class="act" id="ask-round" ${asking ? `disabled title="Already asking round"` : ""}>Ask round for work and rumours · 1D hours</button>
        <span class="m">${esc(hand.name)}, ${esc(hand.skill)} ${hand.dm >= 0 ? "+" : "−"}${Math.abs(hand.dm)}${tries ? `, −${tries} for the tries here this month` : ""}${bdm.dm ? `, +${bdm.dm} ${esc(bdm.why)}` : ""}${unpaid ? `, −${-unpaid} for the crew unpaid` : ""}: ${Math.round(chanceNow * 100)}% to hear something worth knowing; a good result (Effect 2+) turns up a patron with a job too.</span></p>
      ${regsHtml}`;
  })();
  const blackHtml: { top: string; bottom: string } = (() => {
    const head = `<h3 class="top">A black market contact${trading && !atBase ? ` at ${esc(here.name)}` : ""}</h3>`;
    if (station) return { top: `<p class="note">No black market at a ${esc(stationName.toLowerCase())}.</p>`,
      bottom: `${blackHead}<p class="note">None here.</p>${contrabandHtml(false)}${howBlack}` };
    if (!trading) return { top: `<h3 class="top">Looking for contacts</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to look for contacts." : `${esc(here.name)} has no starport.`}</p>`,
      bottom: `${blackHead}<p class="note">Only in port.</p>${contrabandHtml(false)}${howBlack}` };
    const law = here.profile.law;
    if (!atBase && !hasBlackMarket(here)) return { top: `${head}<p class="note">Law Level 0: nothing is enforced at ${esc(here.name)}, so there is no black market to find.</p>`,
      bottom: `${blackHead}<p class="note">None: nothing is banned here, so anything sells on the open market.</p>${contrabandHtml(false)}${howBlack}` };
    const c = contactAt(g, here), sw = streetwise(S.crew), fixer = fixerAt(here, period);
    const sec = portSecurityOf(here);
    const pct = (where: "hold" | "compartment" | "fuel") => `${Math.round(searchChance(g, here, sec.searchDM, where) * 100)}%`;
    const risk = `<p>Law Level <b>${law}</b>. Banned here: the illegal goods (throughout the Imperium)${law >= 3 ? ", and Advanced Weapons (military weapons, banned from Law Level 3)" : ""}.
      The starport keeps its own law, Law Level ${portLawOf(here)}, with ${esc(sec.name)}${sec.force ? `: its police check ${Math.round(checkChance(g, here) * 100)}% of ships on their first approach; a search finds contraband in the hold ${pct("hold")} of the time${comp.concealed ? `, in the concealed compartments ${pct("compartment")}` : ""}${comp.fuel ? `, in the fuel tank compartments ${pct("fuel")}` : ""}` : ": nobody checks or searches ships there"}.</p>`;
    let contact: string;
    if (atBase) contact = `<p>The corsair base deals openly in what is illegal everywhere: no supplier to find, no fixer, no police, no search. ${esc(ours.name)} deals for us.</p>`;
    else if (c && finding(g)) contact = `<p>${c.via === "fixer" ? "Meeting the fixer" : `${esc(c.who)} is asking around for a supplier`}. The bridge HUD can fast-forward.</p>`;
    else if (c?.found) contact = `<p>${c.via === "fixer" ? `Our fixer (Streetwise ${c.skill}) deals for us: +${(c.skill ?? 0) + FIXER.dm} on the price roll, and takes ${FIXER.cut * 100}% of every deal` : `${esc(c.who)} found a supplier; ${esc(ours.name)} deals for us`}. ${c.until ? `The contact stays until ${c.until}, in port or not.` : "The contact lasts until the ship leaves port."}</p>`;
    else contact = `${c ? `<p class="loss">${esc(c.who)} found no black market last time.</p>` : ""}
      ${(() => {
        // Who to send: anyone aboard, each on their own (the best ticked unless chosen); the order they count as tries in.
        const all = S.crew.map((m) => ({ m, h: streetwiseOf(m) })).sort((a, b) => b.h.dm - a.h.dm);
        const picked = bmPicked.size ? [...bmPicked] : all.slice(0, 1).map((x) => x.m.name);
        const party = searchParty(g, here, S.crew, picked);
        const rows = all.map(({ m, h }) => { const p = party.find((x) => x.m === m);
          return `<label class="row"><input type="checkbox" data-bmwho="${esc(m.name)}" ${p ? "checked" : ""}> ${esc(m.name)} <span class="m">Streetwise ${h.untrained ? untrainedText(h) : h.level},${h.stat} ${h.statDM >= 0 ? "+" : "−"}${Math.abs(h.statDM)}${p ? ` · ${Math.round(p.chance * 100)}%` : ""}</span></label>`; }).join("");
        const any = 1 - party.reduce((q, p) => q * (1 - p.chance), 1);
        return `<details${bmPicked.size ? " open" : ""}><summary>Who goes: ${esc(party.map((p) => p.m.name).join(", ") || "nobody")} · ${Math.round(any * 100)}% that one of them finds one</summary>
          ${rows}<p class="note">Each searches on their own, all at once: DM−1 for every search made at ${esc(here.name)} earlier this month (each of them counts for any search after). The first to find a supplier ends the search.</p></details>`;
      })()}
      <p><button type="button" class="act" id="bm-look">Look for a supplier · 1D days</button>
        <span class="m">${esc(sw.m?.name ?? "Nobody")}, Streetwise ${sw.dm >= 0 ? "+" : ""}${sw.dm} with EDU or SOC${portSupplierDM(here) ? `, +${portSupplierDM(here)} for the starport` : ""}${supplierTries(g, here) ? `, −${supplierTries(g, here)} for the tries this month` : ""}: ${Math.round(chance2D(supplierDM(g, here, S.crew), 8) * 100)}% to find one</span></p>
      <p><button type="button" class="act" id="bm-fixer">Hire a fixer · 1D hours</button>
        <span class="m">Streetwise ${fixer.skill}, +${FIXER.dm} for knowing the trade; takes ${FIXER.cut * 100}% of every deal. Fixers have been known to inform on their clients.</span></p>`;
    let goods = "";
    if (dealing(g, here)) {
      const bd = blackDealer(g, here, S.crew);
      const offers = blackMarketOf(here, period, g.ship.market).map((o) => {
        const pct = blackPurchasePct(here, period, o.good, bd, port);
        const price = Math.round(o.good.base * pct / 100 * (1 + bd.cut));
        const can = Math.max(0, Math.min(o.tons, free, Math.floor(g.ship.credits / price)));
        return { ...o, pct, price, can, best: blackProspects(u, here, o.good, price, ours) };
      });
      goods = `${blackHead}<table class="trade"><tr><th>Goods</th><th class="num">Tons</th><th class="num">Asking / t</th><th>Expected on black markets nearby</th><th></th></tr>
        ${offers.map((o) => `<tr class="${o.tons ? "" : "sold"}"><td>${esc(o.good.name)} ${infoBtn(o.good)}<span class="m">base ${cr(o.good.base)}</span></td>
          <td class="num">${o.tons || "sold out"}</td><td class="num">${cr(o.price)}<span class="m">${o.pct}% of base</span></td><td>${hint(o.best, o.good)}</td>
          <td class="num">${tonsSlider("bmd66", o.good.d66, o.can, o.price)}
            <button type="button" class="small" data-bmbuy="${o.good.d66}" ${o.can < 1 ? `disabled title="${!o.tons ? "Sold out" : free < 1 ? "The hold is full" : "Not enough credits for a ton"}"` : ""}>${buyLabel(o.can, o.price)}</button></td></tr>`).join("")}
      </table>`;
      goods += contrabandHtml(true);
    } else goods = `${blackHead}<p class="note">${atBase ? "" : "Find a supplier or hire a fixer (above) to deal here."}</p>${contrabandHtml(false)}`;
    // Officials to be bought, through the contact (contraband.ts, house rules): the watch lists doctored, the port police arranged.
    let bribes = "";
    if (dealing(g, here) && !atBase) {
      // The crew's best does the talking; a hired fixer who would do better is offered too, never used without asking.
      const ours = briber(S.crew), fixer = fixerBriber(g, here), better = fixer && fixer.dm > ours.dm ? fixer : null;
      const viaFixer = !!better && bribeVia === "fixer", b = viaFixer ? better! : ours, cut = viaFixer ? FIXER.cut : 0;
      const busy = (g.ship.busy?.tasks ?? []).some((t) => t.label === DOCTORING || t.label === ARRANGING);
      const odds = (dm: number) => `${Math.round(chance2D(b.dm + dm, 8) * 100)}%`;
      const entries = doctorable(g, here).map((e) => ({ ...e, cost: Math.round(e.cost * (1 + cut)) }));
      const auth = authorityOf(here, u), until = arrangedAt(g, here), cost = Math.round(policeCost(here) * (1 + cut));
      const pickWho = (id: "crew" | "fixer", who: { text: string }) => `<label class="opt"><input type="radio" name="bribe-via" value="${id}" ${(id === "fixer") === viaFixer ? "checked" : ""}> ${esc(who.text)}</label>`;
      const btn = (attrs: string, label: string, price: number, why: string | null) =>
        `<button type="button" class="act" ${attrs} ${why ? `disabled title="${esc(why)}"` : price > g.ship.credits ? `disabled title="The account has ${cr(g.ship.credits)}"` : ""}>${label} · ${cr(price)}</button>`;
      bribes = `<h3>Officials</h3>
        <p class="m">The contact knows who can be bought. Doing the talking, our best at Persuade (INT or SOC)${better ? ", or the fixer, who would do better" : ""}:</p>
        ${better ? `<div class="bribe-via">${pickWho("crew", ours)}${pickWho("fixer", better)}</div>` : `<p><b>${esc(ours.text)}</b></p>`}
        <p class="m">Law Level ${here.profile.law}: DM${bribeLawDM(here) < 0 ? `−${-bribeLawDM(here)}` : "+0"}. Average (8+). Refused, nothing is paid; refused badly (Effect −6 or worse), the official keeps the money and reports us.</p>
        ${entries.length ? entries.map((e) => `<p>${btn(`data-doctor="${e.what}"`, `Have ${esc(e.label)} doctored off ${esc(possessive(auth.name))} lists`, e.cost, busy ? "Already dealing with an official" : null)}
          <span class="m">1D days; ${odds(e.dm)} chance. Gone from every port of ${esc(auth.name)}; its hunters and PRI stay as they are.</span></p>`).join("")
          : `<p class="m">${esc(auth.name.replace(/^the /, "The "))} has nothing on us to doctor.</p>`}
        <p>${until ? `<span class="gain">The port police here wave us through until ${until}.</span>`
          : `${btn('id="bm-police"', "Arrange things with the port police", cost, busy ? "Already dealing with an official" : portLawOf(here) === 0 || !portSecurityOf(here).force ? "Nothing to arrange" : null)}
          <span class="m">1D hours; ${odds(bribeLawDM(here))} chance. For three months, arriving here: no arrest on the watch lists, no check, no search.</span>`}</p>`;
    }
    return { top: `${head}${atBase ? "" : risk}${contact}${bribes}`, bottom: `${goods}${howBlack}` };
  })();

  // Contacts (the user's layout, 4 December 2026): asking round, the missions taken, the offers, the rumours and the
  // black market, each in a group box; the right panel the mission or offer picked, in full.
  const today = dayOf(g.date), rooms = berthsOf(g, S.crew).freeRooms;
  // A system on the route (the course plotted, or the system picked in Astrogation): its name in green.
  const routeSet = new Set(routeStops.map((w) => w.at));
  const box = (legend: string, html: string, note = "") => `<fieldset class="group"><legend>${legend}${note ? ` <span class="m">${note}</span>` : ""}</legend>${html}</fieldset>`;
  // A place: a link that opens Astrogation on it.
  const place = (at: string, name: string) => `<button type="button" class="link${routeSet.has(at) ? " on-route" : ""}" data-astro="${esc(at)}" title="Open in Astrogation">${esc(name)}</button>`;
  // Every mission drawn from the same templates (missionview.ts).
  const mv = missionViews({ g, crew: S.crew, esc, place, onRoute: (at) => routeSet.has(at), world: (at) => u.byHex.get(at), herKm: (p) => herKm(g, p) });
  const patronsAll = patronsNow(g);
  const taken = patronsAll.filter((p) => p.taken).sort((a, b) => Number(!!a.done) - Number(!!b.done) || dayOf(b.taken!) - dayOf(a.taken!));
  const offers = patronsAll.filter((p) => !p.taken && !p.done).sort((a, b) => dayOf(b.met) - dayOf(a.met));
  const missionsHtml = taken.map((p) => mv.card(p, missionPick === p.id)).join("");
  const offersHtml = offers.map((p) => { const why = cannotTake(g, p, rooms);
    const act = g.at === p.at ? `<button type="button" class="small" data-takejob="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Take the job</button> <button type="button" class="small" data-declinejob="${esc(p.id)}">Turn it down</button>${why ? ` <span class="m">${esc(why)}.</span>` : ""}`
      // Not taken yet (the user's, 4 December 2026): say so plainly, so it isn't mistaken for a job under way.
      : `<span class="loss">Not taken: nothing for it is aboard.</span> <span class="m">Take it at ${esc(mv.metAt(p)).replace(esc(p.where), place(p.at, p.where))} (Comms, Contacts) by ${p.until}.</span>`;
    return mv.offer(p, missionPick === p.id, act); }).join("");
  // A base rumour disproved (every world and moon scanned closely, no base) drops out of the list; Admin > Law still
  // shows it as "searched: none found" (the user's pick 27.1a, 15 December 2026).
  const rumours = (g.ship.rumours ?? []).filter((r) => (!r.until || dayOf(r.until) >= today) && !(r.kind === "base" && baseRumourDisproved(g, u, r.about)))
    .sort((a, b) => dayOf(b.heard) - dayOf(a.heard));
  const rumourHtml = rumours.map((r) => `<div class="contact rumour"><button type="button" class="forget" data-forget="${esc(r.id)}" title="Forget this rumour" aria-label="Forget this rumour">×</button><b${routeSet.has(r.about) ? ` class="on-route" title="On your route"` : ""}>${esc(u.byHex.get(r.about)?.name ?? r.about)}${routeSet.has(r.about) ? ` <span class="m">on your route</span>` : ""}</b><span class="m">Heard at ${esc(r.where)}, ${r.heard}</span><p>${esc(r.text)}${r.kind === "market" ? ` <span class="m">DM+${TIP_DM} on the ${r.side === "sell" ? "sale" : "purchase"} roll there until ${r.until}.</span>` : r.kind === "port" ? ` <span class="m">Until ${r.until}.</span>` : ""}</p></div>`).join("");
  const contactsHtml = box("Asking round", askHtml, askWhere)
    + box("Missions", missionsHtml || `<p class="note">None taken. A finished mission stays here a while with how it ended.</p>`)
    + box("Offers", offersHtml || `<p class="note">None yet: ask round in port, or at a naval or scout base, for work. A patron stays in touch for ${CONTACT_DAYS} days.</p>`, offersHtml ? "pick one for its details" : "")
    + box("Rumours", rumourHtml || `<p class="note">None heard yet: ask round in port, or keep an ear open.</p>`)
    + box("Black market", blackHtml.top + blackHtml.bottom);

  // Freight and mail to each world within a jump.
  let freightHtml = "";
  let routes: Route[] = [];
  if (atBase) {
    // Passengers only (market.ts routesFrom): freight and mail go through the starport.
    routes = routesFrom(u, here, g, S.crew);
    freightHtml = `<h3 class="top">Freight and mail</h3><p class="note">None at a corsair base: shippers and the post office deal through the starport.</p>`;
  } else if (trading) {
    // Flagged by the bank: Imperial A and B starports' shippers and post office won't deal with the ship. Passengers
    // still come (the routes are theirs too): only the freight and mail are left off.
    routes = routesFrom(u, here, g, S.crew);
    const refused = contractsRefused(g, here), shown = refused ? [] : onView(routes);
    freightHtml = `
      <h3 class="top">Freight and mail</h3>
      ${modeBar}${refused ? "" : aheadNote("Freight and mail", routes)}
      ${refused ? `<p class="loss">The bank has flagged the ship for missed mortgage payments: no freight or mail contracts at Imperial class A and B starports until it is paid up.</p>` : ""}
      ${shown.length ? shown.map(({ r, k }) => `<div class="route">
        <p class="world"><b>${esc(r.to.name)}</b> <span class="m">${r.jumps === 1 ? `1 jump, ${r.parsecs} pc` : `${r.jumps} jumps (${r.legs.join(" + ")} pc)`} · ${r.label} · ${cr(r.rate)}/t · due in ${FREIGHT_DAYS * r.jumps} days</span></p>
        ${r.freight || r.mail ? `<div class="lots">${r.freight ? (() => { const fits = Math.min(r.freight, Math.max(0, free)); return `<label class="${fits ? "" : "m"}"><input type="range" class="slider" min="0" max="${fits}" step="1" value="0" data-route="${k}" data-tons="1" data-freight ${fits ? "" : `disabled title="No room in the hold"`}><output>0</output>
            t of ${r.freight} t of freight, ${cr(r.rate)} a ton</label>`; })() : ""}
          ${r.mail ? `<label class="mail ${r.mail.containers * 5 > free ? "m" : ""}"><input type="checkbox" data-route="${k}" value="mail" data-tons="${r.mail.containers * 5}" ${r.mail.containers * 5 > free ? `disabled title="No room in the hold"` : ""}> Mail, ${r.mail.containers} × 5 t · ${cr(r.mail.fee)}</label>` : ""}</div>
          <button type="button" class="small" data-load="${k}" disabled>Load</button> <span class="m" data-room="${k}">${free} t free in the hold</span>` : `<p class="note">No freight or mail for ${esc(r.to.name)} this period.</p>`}
      </div>`).join("") : refused ? "" : routeMode ? (routePath ? `<p class="note">No starport at the next stop on the route.</p>` : "") : `<p class="note">No starport within one jump.</p>`}
      <details class="why how"><summary>How this works</summary><p class="note">Take as many tons of freight as you like, up to what is on offer. It is due within ${FREIGHT_DAYS} days, and is delivered and paid for when you dock or land at its destination. Worlds one jump away are listed (the book's freight and fares are for a single jump); the further the destination, the dearer the rate and the less freight there is (DM−1 a parsec past the first). Mail must all be taken, or none.</p></details>
      ${g.ship.noMailUntil && dayOf(g.ship.noMailUntil) > dayOf(g.date) ? `<p class="loss">No mail until ${g.ship.noMailUntil}: the ship dumped the mail.</p>` : ""}
      ${(g.ship.shunned ?? []).some((s) => s.at === here.at && dayOf(s.until) > dayOf(g.date)) ? `<p class="loss">No freight from ${esc(here.name)} until ${(g.ship.shunned ?? []).find((s) => s.at === here.at)!.until}: the ship dumped a shipper's cargo.</p>` : ""}`;
  }

  // Passengers: the berths and stewards at the top, then where people want to go, Local or Route like the market.
  const passengersHtml = (() => {
    const stewards = stewardsOf(S.crew);
    const df = SHIP.designedFor;
    const n = { high: 0, middle: 0, basic: 0, low: 0 } as Record<Passage, number>;
    for (const p of pax) n[p.passage] += p.count;
    const holdBeds = Math.max(0, Math.floor(free / 2));
    const top = `<h3 class="top">Berths and stewards</h3>
      <dl class="berths">
        <dt>Staterooms</dt><dd><b>${berths.freeRooms}</b> free of ${berths.staterooms} <span class="m">the crew use ${berths.crewRooms}${SHIP.doubleOccupancy ? " (double occupancy)" : ""}, passengers ${berths.passengerRooms}</span></dd>
        <dt>Takes</dt><dd>${berths.freeRooms} high or middle passenger${berths.freeRooms === 1 ? "" : "s"}, or ${berths.freeRooms * 2} basic <span class="m">and ${holdBeds} more basic bedded down in the hold, 2 t each</span></dd>
        <dt>Low berths</dt><dd><b>${berths.freeLow}</b> free of ${berths.lowBerths}</dd>
        <dt>Stewards</dt><dd>${stewards.length ? stewards.map((m) => `${esc(m.name)} <span class="m">Steward ${Math.max(0, skillOf(m, "Steward"))}</span>`).join(", ") : `<span class="loss">nobody holds the steward post</span>`}</dd>
        <dt>They can take</dt><dd>${berths.stewards ? `<b>${berths.room.high}</b> more high <span class="m">or</span> <b>${berths.room.middle}</b> more middle <span class="m">a level of Steward looks after 10 high or 100 middle passengers; Steward 0, 10 middle</span>` : `<span class="loss">no high or middle passengers: they need a steward</span>`}</dd>
        <dt>Aboard</dt><dd>${PASSAGES.filter((p) => n[p]).map((p) => `${n[p]} ${p}`).join(", ") || "nobody"}</dd>
        <dt>Reputation</dt><dd><b>${paxRepText(g)}</b> <span class="m">${paxRepDM(g) ? `DM${paxRepDM(g) > 0 ? "+" : ""}${paxRepDM(g)} to high and middle passengers wanting passage` : "no DM to passengers wanting passage"}; good service raises it, poor service and trouble lower it, and it fades back over a few months</span></dd>
        ${df.high || df.middle || df.low ? `<dt>Designed for</dt><dd>${PASSAGES.filter((p) => p !== "basic" && df[p as "high" | "middle" | "low"]).map((p) => `${df[p as "high" | "middle" | "low"]} ${p}`).join(", ")} <span class="m">the ${esc(SHIP.type)}'s plan, which sized its stewards: a guide, not a limit</span></dd>` : ""}
      </dl>
      ${pax.length ? `<table class="trade"><tr><th>Passage</th><th class="num">Aboard</th><th class="num">Fare paid</th><th>For</th></tr>
        ${pax.map((p) => `<tr><td>${PASSAGE_NAME[p.passage]}<span class="m">from ${esc(u.byHex.get(p.from)?.name ?? p.from)}, ${p.boarded}</span></td><td class="num">${p.count}${p.inHold ? `<span class="m">${p.inHold} in the hold</span>` : ""}${p.inBrig ? `<span class="m">${p.inBrig} in the brig</span>` : ""}</td>
          <td class="num">${cr(p.fare)}</td><td>${esc(u.byHex.get(p.to)?.name ?? p.to)}<span class="m">${p.passage === "low" ? `revived on arrival: Routine (6+) Medic, INT, with their END; about ${Math.round(reviveChance(S.crew, SHIP.tl, moraleDM(g)) * 100)}% each` : "leave on docking or landing there"}</span></td></tr>`).join("")}</table>` : ""}`;
    if (!trading) return `${top}<h3>Wanting passage</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to take on passengers." : `${esc(here.name)} has no starport.`}</p>`;
    const paxRoute = routeMode, bar = modeBar;
    const listed = onView(routes);
    const wanted = listed.filter(({ r }) => PASSAGES.some((p) => r.passengers[p]));
    const routeNote = aheadNote("Passengers", routes);
    const cell = (r: Route, k: number, p: Passage) => r.passengers[p]
      ? `<td class="num"><input type="range" class="slider pax" min="0" max="${r.passengers[p]}" step="1" value="0" data-proute="${k}" data-pax="${p}"><output>0</output> <span class="m">of ${r.passengers[p]} · ${cr(r.fares[p])} each</span></td>`
      : `<td class="num"><span class="m">none</span></td>`;
    const table = paxRoute && !routePath ? "" : wanted.length ? `<table class="trade pax"><tr><th>Destination</th>${PASSAGES.map((p) => `<th class="num">${PASSAGE_NAME[p]}</th>`).join("")}<th></th></tr>
      ${wanted.map(({ r, k }) => `<tr><td><b>${esc(r.to.name)}</b><span class="m">${r.jumps === 1 ? `1 jump, ${r.parsecs} pc` : `${r.jumps} jumps (${r.legs.join(" + ")} pc)`} · ${r.label}</span></td>
        ${PASSAGES.map((p) => cell(r, k, p)).join("")}<td class="num"><button type="button" class="small" data-board="${k}">Board</button></td></tr>`).join("")}</table>`
      : `<p class="note">${listed.length ? "Nobody wants passage to these worlds this period." : paxRoute ? "No starport at the next stop on the route." : `No starport within one jump.`}</p>`;
    return `${top}<h3>Wanting passage from ${atBase ? "the corsair base" : esc(here.name)}</h3>${bar}${routeNote}${table}
      ${listed.length > wanted.length ? `<p class="m">${listed.length - wanted.length} more within reach with nobody wanting passage this period.</p>` : ""}
      <details class="why how"><summary>How this works</summary><p class="note">Passengers: fares are the book's for each jump on the way, added up, paid on boarding, less their life support (Cr500 each in a stateroom, Cr100 in a low berth). High and middle passage take a stateroom each, basic two to a stateroom (or, once they are full, two tons of the hold each), low a low berth; high passengers bring a ton of luggage each and middle passengers 100 kg, in the hold. High and middle passengers need stewards: one for every 10 high and every 100 middle (High Guard's crew rule). They leave when you dock or land at their world. The traffic is the book's roll for each passage, with the route's DM: it changes each period.</p></details>`;
  })();

  // The shipyard: class A and B starports, docked or landed. New ships are named afresh at each yard and period.
  const yard = atMarket(g) ? shipyardAt(g, here) : null;
  const yardSeed = `${here.at}|${period}`;
  let yardHtml = "";
  let shipDetail: (pick: string | null) => string = () => "";
  /** The picked ship herself, to turn and zoom (shipview.ts), where her design has a model of its own. */
  let shipHull: (pick: string | null) => HTMLElement | null = () => null;
  let buyWhy: (l: Listing) => string | null = () => null;
  // The ships laid up (fleet.ts): where, how long, what each costs, and taking one back or selling her at her berth.
  const laidList = laidUp(g.ship);
  const fleetHtml = laidList.length ? `<h3 class="top">Laid up <span class="m">your other ship${laidList.length === 1 ? "" : "s"}</span></h3>` + laidList.map((laid) => {
    const id = esc(laid.id);
    const days = daysLaidUp(g, laid), rt = reclaimTerms(g, here, laid.id), sale = parkedSale(g, laid.id), nos = noSale(g, laid.id);
    const berthEnds = addDays(laid.since, BERTH_DAYS);
    const dis = (why: string | null) => (why ? `disabled title="${esc(why)}"` : "");
    return `<div class="laidup">
      <p><b>${esc(laid.name)}</b> ${esc(laid.type)} at ${esc(laid.port)}, since ${laid.since} (${days} day${days === 1 ? "" : "s"}).
        ${dayOf(g.date) < dayOf(berthEnds) ? `Berthing weekly until ${berthEnds}, then she is in the yard's store with nothing to pay.` : "Her berthing has ended: she is in the yard's store."}
        ${laid.loan ? "She carries the mortgage: its payments still fall due." : ""}
        ${days >= LAY_UP_DAYS ? "Taken back now, she goes through the annual overhaul first (two weeks in the yard)." : `Taken back within ${LAY_UP_DAYS - days} day${LAY_UP_DAYS - days === 1 ? "" : "s"}, she flies at once; after that she needs the annual overhaul first.`}
        Her fuel, hold and spares stay aboard her.</p>
      ${laid.delivery ? `<p>On her way to ${esc(laid.delivery.port)} with a delivery crew: due ${laid.delivery.due}. She arrives laid up as she is now.</p>`
        : `<p><button type="button" class="act" data-reclaim="${id}" ${dis(rt.why)}>Take her back${rt.overhaul ? ` · overhaul ${cr(rt.cost)}` : ""}</button>
        <button type="button" class="small danger" data-sellparked="${id}" ${dis(nos)}>Sell her · ${sale.net >= 0 ? "" : "−"}${cr(Math.abs(sale.net))}</button>
        ${rt.why ? `<span class="m">${esc(rt.why)}</span>` : ""}</p>`}
      ${(() => {
        // Sending for her (fleet.ts deliveryTerms): from a class A starport she isn't at.
        if (laid.delivery || g.at === laid.at || !atMarket(g) || starportOf(here.uwp, here.seed).cls !== "A") return "";
        const dt = deliveryTerms(g, u, here, laid.id);
        if (!dt.jumps) return `<p class="m">${esc(dt.why ?? "")}</p>`;
        return `<p><button type="button" class="act" data-sendfor="${id}" ${dis(dt.why)}>Have her brought here · ${cr(dt.cost)}</button>
          <span class="m">a delivery crew of ${dt.crew}: ${dt.hire} day${dt.hire === 1 ? "" : "s"} to hire them, then ${dt.jumps} jump${dt.jumps === 1 ? "" : "s"}, here ${dt.due}. Wages ${cr(dt.wages)}, life support ${cr(dt.lifeSupport)}, fuel ${cr(dt.fuel)}, the yard's fee ${cr(dt.fee)}.</span>
          ${dt.why ? `<span class="loss">${esc(dt.why)}</span>` : ""}</p>`;
      })()}</div>`;
  }).join("") : "";
  if (yard) {
    const ti = tradeIn(g);
    // No trading the ship in with anything running or waiting, or anything (or anyone) aboard.
    const blocked = noTradeIn(g) ?? secondLoan(g);
    // At a class A yard: the choice of keeping the one flown, laid up (fleet.ts).
    const canKeep = yard.cls === "A";
    const keep = canKeep && yardKeep;
    // What is in the hold moves to the new ship: only if it fits. Kept, she keeps her hold, and the new ship's is empty.
    buyWhy = (l) => (keep ? secondShipTerms(g, yard, l).why : blocked ?? holdWontFit(g, l.ship));
    const noBuyOf = (l: Listing) => { const w = buyWhy(l); return w ? `disabled title="${esc(w)}"` : ""; };
    const quirkText = (l: Listing) => l.quirks.length ? l.quirks.map((q) => { const x = Object.values(QUIRKS).find((y) => y.id === q)!; return `<span title="${esc(x.effect)}">${esc(x.name)}</span>`; }).join(", ") : "none";
    const shipText = (l: Listing) => `<b>${esc(l.name)}</b> ${esc(l.ship.type)}<span class="m">${l.ship.tons} t · J-${l.ship.jump} · ${l.ship.thrust} G · ${l.ship.cargoCapacity} t hold</span>`;
    // The ship picked (a used one's row, or the new-build list): its details, beside the ship the crew has now.
    const listingOf = (pick: string | null): Listing | null => {
      if (!pick) return null;
      const [kind, n] = pick.split(":");
      if (kind === "file") return yardFile;
      return kind === "used" ? yard.used[Number(n)] ?? null : yard.builds.includes(Number(n)) ? newListing(Number(n), yardSeed) : null;
    };
    shipHull = (pick) => { const l = listingOf(pick); return l ? shipView(l.ship.type, l.ship.tons) : null; };
    shipDetail = (pick) => {
      const l = listingOf(pick);
      if (!l) return `<p class="note">Pick a used ship's row, or a design from the list, for its details.</p>`;
      const built = l.ship.military, mil = yardCrew ?? built;
      const s = mil === built ? l.ship : shipOf(designText(l), l.name, mil);
      const row = (label: string, it: string, now: string) => `<tr><td>${label}</td><td>${it}</td><td class="now">${now}</td></tr>`;
      const pay = paymentFor(g, l.price);
      const inFull = keep && !secondShipTerms(g, yard, l).mortgage;
      const yes = (b: boolean) => (b ? "yes" : "no");
      const crewText = (x: typeof s) => x.crew.map((c) => `${c.label}${c.count > 1 ? ` x${c.count}` : ""}`).join(", ") || "none";
      const quirks = l.quirks.map((q) => Object.values(QUIRKS).find((y) => y.id === q)!).map((x) => `<li><b>${esc(x.name)}</b>: ${esc(x.effect)}</li>`).join("");
      return `<h3>${esc(l.name)} <span class="m">${esc(s.type)}, ${l.isNew ? "built new" : `${l.age} years old, ${Math.round(l.discount * 100)}% off`}; the name comes with the ship (Settings can change it)</span></h3>
        <table class="trade shipdetail"><tr><th></th><th>This ship</th><th>The ${esc(SHIP.type)} now</th></tr>
          ${row("Price", cr(l.price), "")}
          ${row("Mortgage payment", inFull ? "none: paid for in full (the mortgage stays where it is)" : `${cr(pay.payment)} every four weeks${pay.shares ? `<span class="sub">${pay.shares} pooled ship share${pay.shares === 1 ? "" : "s"} carried over: ${cr(pay.sharesCr)} off what is lent</span>` : ""}`, `${cr(mortgageState(g).payment)}`)}
          ${row("Maintenance", `${cr(s.maintenance)} every four weeks`, `${cr(SHIP.maintenance)}`)}
          ${row("Hull", `${s.tons.toLocaleString()} t, TL${s.tl}, ${s.hullPoints} hull points${l.isNew ? "" : `, ${Math.round(l.condition * 100)}% sound`}`, `${SHIP.tons.toLocaleString()} t, TL${SHIP.tl}, ${SHIP.hullPoints}`)}
          ${row("Drives", `Thrust ${s.thrust}, Jump-${s.jump}`, `Thrust ${SHIP.baseThrust}, Jump-${SHIP.jump}`)}
          ${row("Power", `${s.power}`, `${SHIP.power}`)}
          ${row("Fuel", `${s.fuelCapacity} t${s.fuelScoops ? ", scoops" : ""}${s.processorTons ? `, ${s.processorTons} t processor` : ""}`, `${SHIP.fuelCapacity} t${SHIP.fuelScoops ? ", scoops" : ""}${SHIP.processorTons ? `, ${SHIP.processorTons} t processor` : ""}`)}
          ${row("Hold", `${s.cargoCapacity} t`, `${SHIP.cargoCapacity} t`)}
          ${row("Staterooms", `${s.staterooms}${s.doubleOccupancy ? " (double occupancy)" : ""}, ${s.lowBerths} low berths`, `${SHIP.staterooms}, ${SHIP.lowBerths} low berths`)}
          ${row("Crewing", `<label><input type="radio" name="yardcrew" value="commercial" ${mil ? "" : "checked"}> Commercial${built ? "" : " (as designed)"}</label> <label><input type="radio" name="yardcrew" value="military" ${mil ? "checked" : ""}> Military${built ? " (as designed)" : ""}</label>`, SHIP.militaryCrew ? "Military" : "Commercial")}
          ${row("Crew", esc(crewText(s)), esc(crewText(SHIP)))}
          ${row("Armed", yes(s.armed), yes(SHIP.armed))}
          ${row("Streamlined", s.streamline, SHIP.streamline)}
        </table>
        ${l.faults.length ? `<p class="loss">Needs repairs: ${l.faults.map((f) => esc(FAULT_LABEL[f])).join(", ")}.</p>` : ""}
        ${quirks ? `<p>Quirks:</p><ul class="quirks">${quirks}</ul>` : ""}`;
    };
    const keepTerms = (() => {
      if (!keep) return "";
      const stake = Object.values(g.ship.paidShares ?? {}).reduce((t, n) => t + n, 0);
      const onLaid = loanParked(g.ship);
      return !mortgageState(g).paidOff
        ? `<p>The ${esc(SHIP.type)} stays here, laid up${onLaid ? "" : ", and keeps her mortgage: its payments still fall due"}. ${onLaid ? `The ${esc(onLaid.type)} laid up at ${esc(onLaid.port)} carries the mortgage, so the` : "The"} new ship is paid for in full from the account (${cr(g.ship.credits)}).</p>`
        : `<p>The ${esc(SHIP.type)} stays here, laid up. She is paid off, so the new ship comes with the mortgage, and the crew's pooled ship shares count against it.${stake ? ` Their stake of ${stake} ship share${stake === 1 ? "" : "s"} in the ${esc(SHIP.type)} is bought back from the account first: ${cr(stake * 1_000_000)}.` : ""}</p>`;
    })();
    yardHtml = `
      <h3 class="top">Shipyard at ${esc(here.name)} <span class="m">class ${yard.cls}</span></h3>
      ${canKeep ? `<p class="keepmode"><label><input type="radio" name="yardkeep" value="trade" ${keep ? "" : "checked"}> Trade the ${esc(SHIP.type)} in</label>
        <label><input type="radio" name="yardkeep" value="keep" ${keep ? "checked" : ""}> Keep her, laid up here</label>
        <span class="m">berthing for her first ${BERTH_DAYS} days, then stored free; taken back after ${LAY_UP_DAYS} days or more, she needs the annual overhaul first. Her fuel, hold and spares stay with her; the new ship's tanks and hold start empty.</span></p>` : ""}
      ${keep ? keepTerms : `${blocked ? `<p class="loss">No trading the ${esc(SHIP.type)} in yet. ${esc(blocked)}</p>` : ""}
      <p>The ${esc(SHIP.type)} would fetch ${cr(ti.value)}${ti.repairs ? ` (${cr(ti.repairs)} taken off for the repairs she needs)` : ""}${ti.owed ? `, less ${cr(ti.owed)} still owed on its mortgage${ti.shares ? ` (with the ${ti.shares} pooled ship share${ti.shares === 1 ? "" : "s"}, ${cr(ti.sharesCr)}, taken out of it: they go to the new ship and come off its mortgage)` : ""}` : ""}: <b class="${ti.net >= 0 ? "gain" : "loss"}">${ti.net >= 0 ? "" : "−"}${cr(Math.abs(ti.net))}</b> to the account. The new ship comes with a mortgage of its own.</p>`}
      ${yard.used.length ? `<table class="trade"><tr><th>Used</th><th class="num">Age</th><th class="num">Hull</th><th>Faults</th><th>Quirks</th><th class="num">Price</th><th></th></tr>
        ${yard.used.map((l, k) => `<tr class="pickable${yardPick === `used:${k}` ? " on" : ""}" data-shippick="used:${k}"><td>${shipText(l)}</td><td class="num">${l.age} yr</td><td class="num">${Math.round(l.condition * 100)}%</td>
          <td>${l.faults.length ? l.faults.map((f) => esc(FAULT_LABEL[f])).join(", ") : "none"}</td><td>${quirkText(l)}</td>
          <td class="num">${cr(l.price)}<span class="m">${Math.round(l.discount * 100)}% off · ${cr(paymentFor(g, l.price).payment)} a payment</span></td>
          <td class="num"><button type="button" class="small" data-buyship="${k}" ${noBuyOf(l)}>Buy</button></td></tr>`).join("")}</table>`
        : `<p class="note">No used ships for sale this period.</p>`}
      ${yard.builds.length ? `<p><label>Built new <select id="newship"><option value=""></option>${yard.builds.map((i) => { const l = newListing(i, yardSeed); return `<option value="${i}" ${yardPick === `new:${i}` ? "selected" : ""}>${esc(l.ship.type)} · ${l.ship.tons} t · J-${l.ship.jump} · ${cr(l.price)}</option>`; }).join("")}</select></label>
        <button type="button" class="small" id="buynew" ${(() => { const w = !yardPick?.startsWith("new:") ? "Pick a design first" : buyWhy(newListing(Number(yardPick.slice(4)), yardSeed)); return w ? `disabled title="${esc(w)}"` : ""; })()}>Buy new</button></p>` : `<p class="note">A class B yard builds no starships, only small craft and ships without jump drives.</p>`}
      <p><button type="button" class="small" id="yard-load">Design from a .ship file…</button>
        <input type="file" id="yard-file" accept=".ship,.json,application/json" hidden>
        <span class="m">a design saved from the ship designer, built new at its full price</span></p>
      ${yardFile ? (() => { const why = cannotBuild(yard, yardFile.ship); return `<p class="${yardPick === "file" ? "picked" : ""}"><span class="pickable${yardPick === "file" ? " on" : ""}" data-shippick="file"><b>${esc(yardFile.name)}</b> ${esc(yardFile.ship.type)} <span class="m">${yardFile.ship.tons.toLocaleString()} t · J-${yardFile.ship.jump} · ${yardFile.ship.thrust} G · ${yardFile.ship.cargoCapacity} t hold · ${cr(yardFile.price)}</span></span>
        <button type="button" class="small" id="buyfile" ${why ? `disabled title="${esc(why)}"` : noBuyOf(yardFile)}>Buy new</button>${why ? ` <span class="loss">${esc(why)}</span>` : ""}</p>`; })() : ""}
      <div id="shipdetail">${shipDetail(yardPick)}</div>
      <p class="note">Core Rulebook p188: class A yards build any ship; older ships come with a discount by age and quirks (hover a quirk for what it does). What is for sale changes every four weeks. Class A has a few well-kept ships, class B older ones needing repair.</p>`;
  }

  // The panels: the open trades first (the market and the hold, freight and mail, passengers, the shipyard), then the contacts and black market (letters of marque are on Admin's Law tab).
  const panels: { id: CommsPanel; label: string; html: string }[] = [
    { id: "market", label: "Market", html: `${marketHtml}${holdHtml}` },
    { id: "freight", label: "Freight and mail", html: `${freightHtml || `<h3 class="top">Freight and mail</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport for freight and mail." : `${esc(here.name)} has no starport.`}</p>`}${holdHtml}` },
    { id: "passengers", label: "Passengers", html: passengersHtml },
    { id: "yard", label: "Shipyard", html: fleetHtml + (yardHtml || `<h3 class="top">Shipyard</h3><p class="note">${atMarket(g) ? `${esc(here.name)} has no shipyard: class A and B starports have one.` : "Dock at the highport or land at a class A or B starport to visit its shipyard."}</p>`) },
    { id: "black", label: "Contacts", html: contactsHtml },
  ];
  const shown = panels.find((x) => x.id === commsPanel) ?? panels[0]!;
  // A passenger's demand for a refund, waiting on the captain (paxevents.ts).
  const pc = g.ship.paxComplaint;
  const complaintHtml = pc ? `<div class="event court"><p class="world"><b>A passenger complains</b></p>
    <p>At ${esc(u.byHex.get(pc.at)?.name ?? pc.at)}, ${esc(pc.who)} ${esc(pc.why)}, and demands Cr${pc.refund.toLocaleString()} back.</p>
    <p><button type="button" class="act" data-complaint="grant">Refund Cr${pc.refund.toLocaleString()}</button>
      <button type="button" class="small danger" data-complaint="refuse">Refuse</button>
      <span class="m">refusing costs the ship's name with passengers; refunding wins a little of it back</span></p>
    ${complaintHolds(g) ? `<p class="m">The ship can't leave port until it's answered.</p>` : ""}</div>` : "";
  const b = body(`<nav class="subtabs">${panels.map((x) => `<button type="button" data-panel="${x.id}" class="${x.id === shown.id ? "on" : ""}">${x.label}</button>`).join("")}</nav>
    ${complaintHtml}${shown.html}`);

  // The shipyard: picking a ship (a used one's row, or a design from the list) shows its details below, with the
  // ship herself under her name to turn and zoom (the user's, 13 December 2026).
  const fillDetail = () => {
    const detail = b.querySelector<HTMLElement>("#shipdetail");
    if (!detail) return;
    detail.innerHTML = shipDetail(yardPick);
    const hull = shipHull(yardPick);
    if (hull) detail.querySelector("h3")?.after(hull);
  };
  fillDetail();
  const pickShip = (pick: string | null) => {
    if (pick !== yardPick) yardCrew = null;
    yardPick = pick;
    for (const r of b.querySelectorAll<HTMLElement>("tr[data-shippick]")) r.classList.toggle("on", r.dataset.shippick === pick);
    fillDetail();
    const buyNew = b.querySelector<HTMLButtonElement>("#buynew");
    if (buyNew) {
      // Nothing running or waiting, no passengers, and the hold's contents fit the new ship.
      const why = !pick?.startsWith("new:") ? "Pick a design first" : buyWhy(newListing(Number(pick.slice(4)), yardSeed));
      buyNew.disabled = !!why; buyNew.title = why ?? "";
    }
    const sel = b.querySelector<HTMLSelectElement>("#newship");
    if (sel && !pick?.startsWith("new:")) sel.value = "";
  };
  // A design brought in a .ship file: read, shown with its details, ready to buy.
  b.querySelector<HTMLInputElement>("#yard-file")?.addEventListener("change", async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      yardFile = fileListing(await f.text());
      yardPick = "file"; yardCrew = null;
      show("comms");
    } catch (err) { showMessage(`${f.name}: ${errText(err)}`); }
  });
  for (const r of b.querySelectorAll<HTMLElement>("[data-shippick]")) {
    r.addEventListener("click", (e) => { if (!(e.target as HTMLElement).closest("button")) pickShip(r.dataset.shippick!); });
  }
  // Her crewing, Commercial or Military (High Guard p23's two columns): the crew row shows what she would need.
  b.addEventListener("change", (e) => {
    const r = e.target as HTMLInputElement;
    if (r.name !== "yardcrew") return;
    yardCrew = r.value === "military";
    fillDetail();
  });
  for (const r of b.querySelectorAll<HTMLInputElement>('input[name="yardkeep"]')) {
    r.addEventListener("change", () => { yardKeep = r.value === "keep"; show("comms"); });
  }
  b.querySelector<HTMLSelectElement>("#newship")?.addEventListener("change", (e) => {
    const v = (e.target as HTMLSelectElement).value;
    pickShip(v === "" ? null : `new:${v}`);
  });
  for (const r of b.querySelectorAll<HTMLInputElement>('input[name="bribe-via"]')) {
    r.addEventListener("change", () => { bribeVia = r.value as "crew" | "fixer"; show("comms"); });
  }
  for (const t of b.querySelectorAll<HTMLButtonElement>("button[data-mode-view]")) {
    t.addEventListener("click", () => { routeView = { view: t.dataset.modeView as "local" | "route", route: routeShown }; show("comms"); });
  }
  for (const t of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button")) {
    t.addEventListener("click", () => { commsPanel = t.dataset.panel as CommsPanel; show("comms"); });
  }
  for (const btn of b.querySelectorAll<HTMLButtonElement>("button[data-complaint]")) {
    btn.addEventListener("click", () => { writeGame(answerComplaint(S.game!, btn.dataset.complaint === "grant")); show("comms"); });
  }
  // A good's guide opens in a row under it (and stays open through a redraw).
  const toggleGuide = (btn: HTMLButtonElement, open: boolean) => {
    const row = btn.closest("tr")!, next = row.nextElementSibling;
    const key = `${btn.closest("table")?.querySelector("th")?.textContent}|${btn.dataset.info}`;
    if (next?.classList.contains("guide-row")) next.remove();
    if (!open) { openGuides.delete(key); btn.classList.remove("on"); return; }
    openGuides.add(key);
    btn.classList.add("on");
    const good = GOODS.find((x) => x.d66 === Number(btn.dataset.info))!;
    row.insertAdjacentHTML("afterend", `<tr class="guide-row"><td colspan="${row.cells.length}">${guideHtml(good)}</td></tr>`);
  };
  for (const btn of b.querySelectorAll<HTMLButtonElement>("button.info")) {
    const key = `${btn.closest("table")?.querySelector("th")?.textContent}|${btn.dataset.info}`;
    if (openGuides.has(key)) toggleGuide(btn, true);
    btn.addEventListener("click", () => toggleGuide(btn, !btn.classList.contains("on")));
  }
  const act = (f: () => GameState) => {
    try { writeGame(f()); } catch (err) { showMessage(errText(err)); }
  };
  // Who goes looking for the black market: ticked on or off, and the panel drawn again with their odds.
  b.addEventListener("change", (e) => {
    const who = (e.target as HTMLInputElement).dataset?.bmwho;
    if (who === undefined) return;
    const box = e.target as HTMLInputElement;
    if (!bmPicked.size) for (const x of b.querySelectorAll<HTMLInputElement>("input[data-bmwho]")) if (x !== box && x.checked) bmPicked.add(x.dataset.bmwho!);
    if (box.checked) bmPicked.add(who); else bmPicked.delete(who);
    show(current);
  });
  // The sliders stop where the ship can't take more: freight and mail, the room in the hold, all the destinations'
  // together; passengers, every class and destination together, as boarding would check them (market.ts
  // boardingBlock): the staterooms the high, middle and basic share, the stewards, the low berths, the hold.
  const clampSlider = (el: HTMLInputElement) => {
    const g = S.game!, free = SHIP.cargoCapacity - cargoTons(g);
    const value = (x: HTMLInputElement) => (x === el ? 0 : x.type === "checkbox" ? (x.checked ? Number(x.dataset.tons) : 0) : Math.floor(Number(x.value) || 0) * Number(x.dataset.tons ?? 1));
    let v = Math.floor(Number(el.value) || 0);
    if (el.dataset.route !== undefined) {
      const others = [...b.querySelectorAll<HTMLInputElement>("input[data-route]")].reduce((t, x) => t + value(x), 0);
      if (el.type === "checkbox") { if (el.checked && others + Number(el.dataset.tons) > free) el.checked = false; return; }
      v = Math.max(0, Math.min(v, Math.floor(free - others)));
    } else if (el.dataset.pax) {
      const want = () => { const n = { high: 0, middle: 0, basic: 0, low: 0 } as Record<Passage, number>;
        for (const x of b.querySelectorAll<HTMLInputElement>("input[data-pax]")) n[x.dataset.pax as Passage] += x === el ? v : Math.floor(Number(x.value) || 0);
        return n; };
      while (v > 0 && boardingBlock(g, S.crew, want()).why) v--;
    }
    el.value = String(v);
    if (el.nextElementSibling?.tagName === "OUTPUT") el.nextElementSibling.textContent = String(v);
  };
  b.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.type === "range" || (el.type === "checkbox" && el.dataset.route !== undefined)) clampSlider(el);
    // A goods slider: its Buy button says how much and what it costs.
    if (el.dataset.price) updateBuyLabel(el);
  });
  // The tons chosen for each destination against the room in the hold.
  b.addEventListener("input", (e) => {
    const k = (e.target as HTMLElement).dataset.route;
    if (k === undefined) return;
    const chosen = [...b.querySelectorAll<HTMLInputElement>(`input[data-route="${k}"]`)]
      .reduce((s, x) => s + (x.type === "checkbox" ? (x.checked ? Number(x.dataset.tons) : 0) : Math.max(0, Math.floor(Number(x.value) || 0)) * Number(x.dataset.tons)), 0);
    const btn = b.querySelector<HTMLButtonElement>(`button[data-load="${k}"]`)!;
    const room = b.querySelector<HTMLElement>(`[data-room="${k}"]`)!;
    btn.disabled = chosen === 0 || chosen > free;
    room.textContent = chosen ? `${chosen} of ${free} t free` : `${free} t free in the hold`;
    room.className = chosen > free ? "loss" : "m";
  });
  b.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
    if (!el || el.disabled) return;
    if (el.id === "yard-load") {
      b.querySelector<HTMLInputElement>("#yard-file")?.click();
    } else if (el.dataset.sendfor !== undefined) {
      const id = el.dataset.sendfor, p = laidUpShip(S.game!, id), dt = deliveryTerms(S.game!, u, here, id);
      if (!p || dt.why) return;
      if (!confirm(`Have the ${p.name} brought here from ${p.port}?

A delivery crew of ${dt.crew} flies her here in ${dt.jumps} jump${dt.jumps === 1 ? "" : "s"}, arriving ${dt.due}. ${cr(dt.cost)} now: wages ${cr(dt.wages)}, life support ${cr(dt.lifeSupport)}, fuel ${cr(dt.fuel)}, the yard's fee ${cr(dt.fee)}.

She stays laid up as she is: her dates and berthing carry over.`)) return;
      act(() => orderDelivery(S.game!, u, here, id));
    } else if (el.dataset.reclaim !== undefined || el.dataset.sellparked !== undefined) {
      const id = el.dataset.reclaim ?? el.dataset.sellparked!, p = laidUpShip(S.game!, id);
      if (!p) return;
      if (el.dataset.reclaim !== undefined) {
        const t = reclaimTerms(S.game!, here, id);
        if (!confirm(`Take the ${p.name} back and lay the ${SHIP.name} up here in her place?${t.overhaul ? `\n\nAfter ${daysLaidUp(S.game!, p)} days laid up she goes through the annual overhaul first: two weeks in the yard, Cr${t.cost.toLocaleString()}.` : ""}`)) return;
        try {
          writeGame(reclaimShip(S.game!, here, id));
          writeShipChoice({ design: p.design, name: p.name, military: p.military });
          location.reload();
        } catch (err) { showMessage(errText(err)); }
      } else {
        const s = parkedSale(S.game!, id);
        if (!confirm(`Sell the ${p.name} to the yard for Cr${s.value.toLocaleString()}?${s.owed ? `\n\nCr${s.owed.toLocaleString()} of it goes to the bank to settle her mortgage.` : ""}`)) return;
        act(() => sellParked(S.game!, id));
      }
    } else if (el.dataset.buyship !== undefined || el.id === "buynew" || el.id === "buyfile") {
      const l = el.id === "buyfile" ? yardFile! : el.id === "buynew" ? newListing(Number(b.querySelector<HTMLSelectElement>("#newship")!.value), yardSeed) : yard!.used[Number(el.dataset.buyship)]!;
      if (yardKeep && yard!.cls === "A") {
        // Keeping the ship flown, laid up here (fleet.ts).
        const t = secondShipTerms(S.game!, yard!, l);
        const sure = confirm(`Buy the ${l.name}, ${l.isNew ? "a new" : `a ${l.age}-year-old`} ${l.ship.type}, for Cr${l.price.toLocaleString()}, and keep the ${SHIP.name}?\n\n`
          + `The ${SHIP.name} is laid up here with her fuel, hold and spares aboard: berthing for ${BERTH_DAYS} days, then stored free. `
          + (t.mortgage ? `The new ship comes with the mortgage.${t.stake ? ` The crew's stake of ${t.stake} ship share${t.stake === 1 ? "" : "s"} in the ${SHIP.name} is bought back for Cr${t.pay.toLocaleString()} and goes into it.` : ""}`
            : `The ${SHIP.name} keeps her mortgage; the new ship is paid for in full, Cr${t.pay.toLocaleString()}.`)
          + ` The new ship's tanks and hold are empty.${l.faults.length ? ` It needs repairs: ${l.faults.map((f) => FAULT_LABEL[f]).join(", ")}.` : ""}`);
        if (!sure) return;
        try {
          writeGame(buySecondShip(S.game!, here, yard!, l));
          writeShipChoice({ design: designText(l), name: l.name, military: yardCrew ?? undefined });
          yardCrew = null;
          if (l === yardFile) { yardFile = null; yardPick = null; }
          yardKeep = false;
          location.reload();
        } catch (err) { showMessage(errText(err)); }
        return;
      }
      const ti = tradeIn(S.game!);
      const sure = confirm(`Buy the ${l.name}, ${l.isNew ? "a new" : `a ${l.age}-year-old`} ${l.ship.type}, for Cr${l.price.toLocaleString()}?\n\n`
        + `The ${SHIP.type} goes to the yard for Cr${ti.value.toLocaleString()}${ti.owed ? `, Cr${ti.owed.toLocaleString()} of it to the bank` : ""}. ${ti.shares ? `The ${ti.shares} pooled ship share${ti.shares === 1 ? "" : "s"} (Cr${ti.sharesCr.toLocaleString()}) move to the new ship and come off its mortgage. ` : ""}`
        + `The new ship's mortgage starts on its price, the first payment in four weeks.${l.faults.length ? ` It needs repairs: ${l.faults.map((f) => FAULT_LABEL[f]).join(", ")}.` : ""}`);
      if (!sure) return;
      try {
        const next = buyShip(S.game!, here, l);
        writeGame(next);
        // The new ship comes with its own name.
        writeShipChoice({ design: designText(l), name: l.name, military: yardCrew ?? undefined });
        yardCrew = null;
        if (l === yardFile) { yardFile = null; yardPick = null; }
        location.reload();
      } catch (err) { showMessage(errText(err)); }
    } else if (el.dataset.dump) {
      const l = S.game!.ship.hold[Number(el.dataset.dump)];
      if (l && confirm(`Dump ${l.kind === "mail" ? "the mail" : l.kind === "goods" ? `${l.tons} t of ${l.name}` : `${l.tons} t of freight`}?\n\n${dumpCost(l).text}`)) act(() => dump(S.game!, u, Number(el.dataset.dump)));
    } else if (el.dataset.buy) {
      const n = Number(b.querySelector<HTMLInputElement>(`input[data-d66="${el.dataset.buy}"]`)?.value ?? 0);
      if (n > 0) act(() => buy(S.game!, u, here, S.crew, Number(el.dataset.buy), Math.floor(n)));
    } else if (el.dataset.sell) {
      act(() => sell(S.game!, u, here, S.crew, Number(el.dataset.sell)));
    } else if (el.dataset.sellall) {
      act(() => sellAll(S.game!, u, here, S.crew, Number(el.dataset.sellall)));
    } else if (el.dataset.stow) {
      const [i, to] = el.dataset.stow.split(":");
      act(() => stow(S.game!, Number(i), to as "hold" | "compartment" | "fuel"));
    } else if (el.id === "mq-apply") {
      act(() => applyForMarque(S.game!, here, S.crew, u));
    } else if (el.id === "ask-round") {
      // Asking round (patrons.ts): rolled now, known when the 1D hours are up; a rumour heard goes up on the HUD.
      const g0 = S.game!, hand = workHand(S.crew), tries = workTries(g0, here);
      // The tries this month in the seed: two asks queued at the same hour (the clock not yet moved on) gave the same
      // seed, and two patrons the same id, so taking one took the other's job (Rhea Strand's for Corin Dellacroix's).
      const seed = `${g0.ship.crewSeed}|${here.at}|${g0.date}|${g0.hour.toFixed(3)}|ask${tries ? `|${tries}` : ""}`;
      const bdm = baseWorkDM(g0, S.crew), station = stationHere(g0);
      const c = check(`Asking round at ${here.name}${station ? ` ${station} base` : ""} (${hand.name})`, WORK_TARGET, [...handDMs(hand), { label: "tries here this month", dm: -tries }, { label: "crew unpaid", dm: moraleDM(g0) }, ...(bdm.dm ? [{ label: bdm.why, dm: bdm.dm }] : [])]);
      const r = c.success ? rumourAt(u, g0, here, seed) : null;
      // At a naval base, Naval Intelligence; at a scout base, a Scout Service survey; at a corsair base, work for those
      // outside the law; else the startown's patrons.
      // Half their jobs go somewhere on the route plotted, if there is one (patrons.ts onRoute).
      const route = c.success && c.effect >= 2 ? routeStopsOf(u, g0, astroTarget) : [];
      const p0 = !(c.success && c.effect >= 2) ? null : station === "naval" ? navalPatronAt(u, g0, here, seed, S.crew, route, undefined, c.effect)
        : station === "corsair" ? corsairPatronAt(u, g0, here, seed, route) : patronAt(u, g0, here, seed, station === "scout", route);
      // Naval Intelligence's officer may have a job we're not up to (patrons.ts navalPatronAt): said, but no job.
      const p = typeof p0 === "string" ? null : p0;
      const key = workKey(g0, here);
      const line = `${describeCheck(c)}: ${!c.success ? "nothing worth hearing" : [r ? "a rumour" : "nothing new", p ? `and ${p.who} (${p.title}) has a job for us (Contacts)` : typeof p0 === "string" ? `and ${p0}` : ""].filter(Boolean).join(" ")}.`;
      act(() => addTask({ ...g0, ship: { ...g0.ship, workTries: { ...(g0.ship.workTries ?? {}), [key]: tries + 1 } } },
        { label: ASKING, hours: spanD(1), hud: true, log: `${logDate(g0)} ${line}`, heard: { ...(r ? { rumour: r, hud: rumourHud(r) } : {}), ...(p ? { patron: p } : {}) } }));
    } else if (el.id === "bm-look") {
      act(() => lookForSupplier(S.game!, here, S.crew, [...bmPicked]));
    } else if (el.dataset.doctor) {
      act(() => doctorLists(S.game!, here, S.crew, el.dataset.doctor as "warning" | "advisory", fixerChosen(S.game!, here)));
    } else if (el.id === "bm-police") {
      act(() => arrangePolice(S.game!, here, S.crew, fixerChosen(S.game!, here)));
    } else if (el.id === "bm-fixer") {
      act(() => hireFixer(S.game!, here));
    } else if (el.dataset.bmbuy) {
      const n = Number(b.querySelector<HTMLInputElement>(`input[data-bmd66="${el.dataset.bmbuy}"]`)?.value ?? 0);
      if (n > 0) act(() => buyBlack(S.game!, here, S.crew, Number(el.dataset.bmbuy), Math.floor(n), port));
    } else if (el.dataset.bmsell) {
      act(() => sellBlack(S.game!, here, S.crew, Number(el.dataset.bmsell), port));
    } else if (el.dataset.board) {
      const k = Number(el.dataset.board);
      const want = {} as Record<Passage, number>;
      for (const p of PASSAGES) want[p] = Math.max(0, Math.floor(Number(b.querySelector<HTMLInputElement>(`input[data-proute="${k}"][data-pax="${p}"]`)?.value) || 0));
      if (PASSAGES.some((p) => want[p])) act(() => board(S.game!, here, routes[k]!, want, S.crew));
    } else if (el.dataset.load) {
      const k = Number(el.dataset.load);
      const tons = Math.max(0, Math.floor(Number(b.querySelector<HTMLInputElement>(`input[data-freight][data-route="${k}"]`)?.value) || 0));
      const mail = !!b.querySelector<HTMLInputElement>(`input[type=checkbox][data-route="${k}"][value=mail]:checked`);
      if (tons || mail) act(() => loadFreight(S.game!, here, routes[k]!, tons, mail));
    }
  });

  // On Contacts, the right panel is the mission or offer picked, in full; with none picked, the black market contact here.
  const missionSide = (p: Patron) => mv.side(p);
  // Asking for a letter of marque at a naval base: at the top of the side panel on every Comms tab, Contacts too (the
  // user's, 16 December 2026: on Contacts, where the naval base's work is, it was nowhere to be seen).
  const marqueSide = station === "naval" ? marqueAsk(g, u, here) : "";
  const contactsSide = () => {
    const pick = missionPick ? patronsAll.find((x) => x.id === missionPick) : undefined;
    if (pick) return `${atStation("comms")}${marqueSide}<p><button type="button" class="small" data-mpick="">Back to the contact here</button></p>${missionSide(pick)}`;
    const c = contactAt(g, here);
    const met = atBase ? `<p class="contact"><b>The corsair base</b><span class="m">Deals openly in what is illegal everywhere.</span></p>`
      : c?.found ? `<p class="contact"><b>${c.via === "fixer" ? `A fixer (Streetwise ${c.skill ?? 0})` : "A supplier"}</b><span class="m">Black market goods at ${esc(here.name)}${c.via === "fixer" ? `, for ${FIXER.cut * 100}% of every deal` : `, found by ${esc(c.who)}`}. Knows which officials can be bought. Here until ${c.until ?? "the ship leaves port"}.</span></p>`
      : "";
    return `${atStation("comms")}${marqueSide}
      <h3>Here</h3>${met || `<p class="note">${trading ? "No black market contact made here yet." : station ? `None at a ${esc(stationName.toLowerCase())}.` : "None: only in port."}</p>`}
      <p class="note">Pick a mission or an offer for it in full: its briefing, goals and pay, and its places.</p>`;
  };
  const side = commsPanel === "black" ? sidePanel("Contacts", contactsSide()) : sidePanel("Comms", `
    ${atStation("comms")}
    ${marqueSide}
    <h3>Dealing</h3>
    <p>${esc(dealer.name)} deals for the ship (${dealer.dm >= 0 ? "+" : ""}${dealer.dm} on the price roll${dealer.cut ? `, takes ${dealer.cut * 100}%` : ""}).</p>
    ${canTrade(here) ? `<p>Trade lanes: ${esc(laneHere.label)} <span class="m">${laneNote(laneHere)}</span></p>` : ""}
    ${canTrade(here) && (portFeature(here) || portEvent(here, periodOf(g.date))) ? `<h3>The starport</h3>${portLines(here, g, true)}${port !== here.at ? `<p class="note">These are ${esc(here.name)}'s main starport's: not this one's.</p>` : ""}` : ""}
    ${trading ? `<label class="opt"><input type="checkbox" id="hire-broker" ${hired ? "checked" : ""}> Hire a local broker
      <span class="m">Broker ${local.skill}, +2 for local knowledge (${local.dm >= 0 ? "+" : ""}${local.dm} in all), takes 10% of every deal at ${esc(here.name)} this period. ${local.dm > ours.dm ? "Better than the crew's." : "No better than the crew's."}</span></label>` : ""}
    <h3>Hold</h3><dl><dt>Capacity</dt><dd>${SHIP.cargoCapacity} t</dd><dt>Loaded</dt><dd>${used} t</dd><dt>Credits</dt><dd>${cr(g.ship.credits)}</dd></dl>
    <h3>Log</h3>${g.ship.log?.length ? `<ol class="log">${g.ship.log.slice(0, 12).map((l) => logLine(l, esc)).join("")}</ol><p class="note">The full log is in Admin.</p>` : `<p class="note">Nothing yet.</p>`}`);
  // Contacts' own buttons, in the panel and the side panel alike: the jobs, the missions, the places, the rumours.
  for (const root of [b, side]) root.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("button, [data-mpick]");
    if (!el || (el as HTMLButtonElement).disabled) return;
    const d = el.dataset, g0 = S.game!;
    const redo = (next: GameState) => { writeGame(next); show("comms"); };
    if (d.takejob) redo(takeJob(g0, d.takejob));
    else if (d.declinejob) redo(declineJob(g0, d.declinejob));
    // A rumour not wanted: struck off the list (heard again later, it comes back).
    else if (d.forget) redo({ ...g0, ship: { ...g0.ship, rumours: (g0.ship.rumours ?? []).filter((r) => r.id !== d.forget) } });
    else if (d.report) {
      // Not all done: reporting ends the job, paid only for what's done (nothing done: failed), so asked first.
      const o = reportOutlook(g0, d.report);
      if (o && o.how !== "full" && !confirm(`${o.how === "late" ? `Done only after the due date (${(g0.ship.patrons ?? []).find((x) => x.id === d.report)?.due}): reporting now ends it as late, unpaid.` : o.how === "none" ? "Nothing of this mission is done yet: reporting now ends it as failed, unpaid." : "This mission is only done in part: reporting now ends it, paid for what's done."}${o.missing.length ? `

Not done: ${o.missing.join("; ")}.` : ""}

Report it anyway?`)) return;
      const r = reportMission(g0, d.report, (at) => S.universe!.byHex.get(at)); writeGame(r.g); crewBack(r.back); show("comms");
    }
    else if (d.callon) {
      // A regular called on (missionplay.ts): their own kind of work, or news.
      const reg = (g0.ship.regulars ?? []).find((x) => x.id === d.callon);
      if (!reg) return;
      const route = routeStopsOf(u, g0, astroTarget);
      redo(callOn(g0, reg, (seed) => reg.station === "naval" ? navalPatronAt(u, g0, here, seed, S.crew, route, { who: reg.who, done: reg.done })
        : reg.station === "corsair" ? corsairPatronAt(u, g0, here, seed, route, { who: reg.who, title: reg.title }) : patronAt(u, g0, here, seed, reg.station === "scout", route, { roll: reg.roll, who: reg.who, title: reg.title }),
        (seed) => rumourAt(u, g0, here, seed)));
    } else if (d.herintercept) { const r = interceptHer(g0, d.herintercept); if (typeof r === "string") showMessage(r); else redo(r); }
    else if (d.takecrew) redo(takeHerCrew(stopBeside(g0), S.crew, d.takecrew));
    else if (d.takecargo) redo(takeHerCargo(stopBeside(g0), d.takecargo));
    else if (d.crewher) {
      const party = prizeCrewFrom(S.crew);
      if (!party) return;
      const r = crewHer(stopBeside(g0), S.crew, d.crewher, party);
      S.crew = r.crew; writeCrew(r.g.ship.crewSeed, S.crew); redo(r.g);
    } else if (d.astro) { astroFocus = d.astro; switchTo("astrogation"); }
    else if (d.pilot !== undefined) switchTo("piloting");
    else if (d.mpick !== undefined && (el.tagName !== "BUTTON" || d.mpick === "")) { missionPick = d.mpick || null; show("comms"); }
  });
  side.querySelector<HTMLInputElement>("#hire-broker")?.addEventListener("change", (e) => {
    writeGame(setLocalBroker(S.game!, here, (e.target as HTMLInputElement).checked, port));
  });
  content.append(b, side);
  return () => {};
}

/** The system's traffic from our ship (km east and north), for the fight's plot: the ship we're fighting left out. Kept for the watch. */
let bystanderCache: { key: string; list: { id: string; dx: number; dy: number; label: string }[] } | null = null;
function bystanders(g: GameState): { id: string; dx: number; dy: number; label: string }[] {
  const u = S.universe;
  if (!u || g.ship.jump) return [];
  const gNow = now(g), key = `${g.at}|${trafficHour(gNow, dayOf).toFixed(2)}|${g.ship.combat?.contact ?? ""}`;
  if (bystanderCache?.key === key) return bystanderCache.list;
  const here = hereOf(u, g);
  const { system, names } = systemOfWorld(u, here, gNow.date, gNow.hour);
  const bodies = bodiesFor(system, names, here);
  const at = g.ship.trip ? tripPosition(g.ship.trip, progress(g.ship.trip), system, bodies) : shipPlace(g.ship.loc, system, bodies);
  const hr = trafficHour(gNow, dayOf);
  const list = contactsIn(u, here, bodies, gNow, dayOf).filter((c) => c.id !== g.ship.combat?.contact).map((c) => {
    const p = contactPosition(c, (l) => positionOf(l, system, bodies), hr);
    return { id: c.id, dx: (p.x - at.x) * AU_KM, dy: -(p.y - at.y) * AU_KM, label: identified(c, g, S.crew) ? c.name : "?" };
  });
  bystanderCache = { key, list };
  return list;
}

/** Our ship's weapons, under the range plot when there's no fight: each mount, its gunner, ammunition and state, and the software. */
function weaponsStatusHtml(g: GameState): string {
  const choice = readShipChoice();
  const sh = playerShip(choice.design, choice.name, S.crew, { hullLost: hullLost(g), faults: g.ship.faults ?? [], software: runningSoftware(g) });
  const range = (r: string | null) => r ? BAND_NAME[r as Band] : "special";
  const rows = sh.mounts.map((m, i) => {
    const gunner = sh.crew.gunners[i];
    const ammo = ammoText(m);
    return `<tr><td>${esc(m.label)}</td><td>${m.groups.map((x) => `${x.count > 1 ? `${x.count} × ` : ""}${esc(x.label)}${x.sand ? "" : ` <span class="m">${range(x.range)}${x.dice ? `, ${x.dice}D${x.multiple > 1 ? ` ×${x.multiple}` : ""}` : ""}</span>`}`).join("<br>") || "empty"}</td>
      <td>${gunner ? `${esc(gunner.name)} <span class="m">Gunner ${gunner.dm >= 0 ? "+" : ""}${gunner.dm}</span>` : `<span class="loss">nobody</span>`}</td><td>${ammo || "—"}</td>
      <td>${m.state === "ok" ? "ready" : `<span class="loss">${m.state}</span>`}</td></tr>`;
  }).join("");
  const st = sh.stores ?? { sand: 0, missiles: 0 };
  return `<h3 class="top">Our weapons</h3>
    ${sh.mounts.length ? `<table class="trade"><tr><th>Mount</th><th>Weapons</th><th>Gunner</th><th>Loaded</th><th>State</th></tr>${rows}</table>` : `<p class="note">The ship carries no weapons.</p>`}
    ${sh.mounts.length ? `<p class="note">The gunners take the mounts first, the best at Gunner (turret) first; then the marines and the crew with no post of their own in a fight, those with Gunner first. The pilots, engineers, captain and sensor operator stay at their posts. A drill turret's gunner works its drill when mining.</p>` : ""}
    ${defencesText(sh) ? `<p class="m">Defences: ${esc(defencesText(sh))}</p>` : ""}
    <p class="m">Magazine: ${st.sand} sand canisters, ${st.missiles} missiles${Object.entries(st.ord ?? {}).filter(([, n]) => n > 0).map(([k, n]) => `, ${n} ${esc(warheadOf(k).label.toLowerCase())}s`).join("")} · Fire Control/${sh.fireControl ?? 0} · Evade/${sh.evade ?? 0} · armour ${sh.armour} · sensors ${esc(SHIP.sensors)} (DM${SHIP.sensorDM >= 0 ? "+" : "−"}${Math.abs(SHIP.sensorDM)})</p>`;
}

/** Our weapons in a line, for under a picked ship's reading: "Our weapons: Double turret 1 (Pulse Laser, Sandcaster), ready". */
function weaponsLine(g: GameState): string {
  const choice = readShipChoice();
  const sh = playerShip(choice.design, choice.name, S.crew, { hullLost: hullLost(g), faults: g.ship.faults ?? [], software: runningSoftware(g) });
  if (!sh.mounts.length) return "Our weapons: none.";
  return `Our weapons: ${sh.mounts.map((m) => `${m.label} (${m.groups.map((x) => x.label).join(", ")}), ${m.state === "ok" ? "ready" : m.state}`).join("; ")}. With no ship picked, the full list is here.`;
}

/** What came of the last fight, shown at Sensors until dismissed. */
/** What came of the last fight, for Sensors > Local, and where it was (gone once we leave, as its wrecks are). */
let fightResult: { title: string; lines: string[]; at?: string } | null = null;

/** The contact picked on the Sensors plot, kept while the station is redrawn; and her answer if we hailed her. */
let gunTarget: string | null = null;
let gunHail: { id: string; text: string } | null = null;

/** Traffic: the system's shipping (traffic.ts), and what the sensors make of each contact from where the ship is. */
function trafficHtml(u: Universe, here: World, g: GameState): string {
  const { system, names } = systemOfWorld(u, here, g.date, g.hour);
  const bodies = bodiesFor(system, names, here);
  const shipAt = g.ship.trip ? tripPosition(g.ship.trip, progress(g.ship.trip), system, bodies) : shipPlace(g.ship.loc, system, bodies);
  const gNow = now(g), hr = trafficHour(gNow, dayOf);
  const list = contactsIn(u, here, bodies, gNow, dayOf).map((c) => {
    const km = kmBetween(shipAt, contactPosition(c, (l) => positionOf(l, system, bodies), hr));
    return { c, km, band: rangeBand(km), known: identified(c, g, S.crew) };
  }).sort(byRange(g));
  return `<h3 class="top">Traffic at ${esc(here.name)}</h3>
    <p class="m">Click a ship for what the sensors make of her.</p>
    
    ${list.length ? `<table class="trade traffic"><tr><th>Contact</th><th>Transponder</th><th class="num">Range</th><th>Sensor detail</th><th>Doing</th></tr>
      ${list.map(({ c, km, band, known }) => `<tr data-contact="${esc(c.id)}" class="${c.id === gunTarget ? "on" : ""}"><td>${known ? `<b>${esc(c.name)}</b><span class="m">${esc(c.kind)}, ${c.tons} t</span>` : `<span class="loss">Unidentified</span><span class="m">${c.thrust ? `drive lit, ${c.thrust} G` : "drives cold"}</span>`}</td>
        <td>${c.transponder ? "on" : `<span class="loss">off</span>`}</td>
        <td class="num">${band}<span class="m">${kmText(km)}</span></td><td>${scanOf(c, band, sensorKinds(SHIP.sensors, !!g.ship.dark)).level}</td><td>${known ? esc(c.mission) : "unknown"}</td></tr>`).join("")}</table>`
      : `<p class="note">No ships in the system.</p>`}
    <details class="why how"><summary>How this works</summary><p class="note">Traffic follows the trade routes (Far Trader's route classes: a minor route brings about a ship a day, a major one fifty) and gathers where the Core Rulebook says ships do: the main world and its highport, the jump limit, gas giants and belts (p155). Range bands and what the sensors make out at each are the Core Rulebook's (p160); identifying a ship is High Guard's check (p77). The traffic changes every six hours.</p></details>`;
}

/** Sensors' main view: the range plot, or the list of the system's traffic. Kept while the station is revisited. */
let gunSheet: "plot" | "traffic" | "training" | "planet" | "belt" | "port" | "lastfight" = "plot";
/**
 * The observation port (bridge/port.ts): its own small scene of what is outside, built when the tab is opened. Kept
 * over a redraw of the station (its canvas put back in the new view), thrown away when the tab or the station is left.
 */
let portUi: import("../bridge/port").PortView | null = null, portLoading: Promise<void> | null = null;
function dropPort(): void {
  portUi?.dispose();
  portUi = null;
}
/** The body picked on the Planet tab (its key), kept while the station is revisited; none, the one the ship is at. */
let planetPick: string | null = null, planetPickAt = "";
/** A landing site being read off the Planet map (landing.ts), until the worker answers. */
let markReading = false;
/** Marks a landing site at a point of the Planet map (set while the Planet tab is drawn), `near` a settlement if it is one. */
let markSpot: (x: number, y: number, near?: string) => void = () => {};
/**
/** The Atmosphere code of a body in the system she is in (0 if it has none, or isn't found). */
function atmOf(g: GameState, key: string | undefined): number {
  const b = key ? nowSystem(g).bodies.find((x) => x.key === key) : undefined;
  return b?.uwp ? parseUwp(b.uwp)?.atmosphere ?? 0 : 0;
}

/** Mark a found corsair base's landing field for the pilot: a prepared pad, Routine (6+). */
function markBase(at: string, b: Body, x: number, y: number): void {
  if (!S.game) return;
  const mark: LandingMark = { at, body: b.key, name: b.name, x, y, target: 6, base: true, water: false, iced: false, aboveM: 0, riseM: 0 };
  writeGame({ ...S.game, ship: { ...S.game.ship, mark } });
}

/**
 * Why the ship can't land on a body anywhere it likes, or null if it can: no ground (a belt, a gas giant), or air
 * an unstreamlined hull can't land in (as at a starport: canLand; a partially streamlined one can, ship.ts hullAir).
 */
function cannotLandOn(b: Body): string | null {
  if (!b.seed || !b.uwp || b.kind === "giant" || b.kind === "belt" || b.kind === "highport" || parseInt(b.uwp[1] ?? "0", 16) === 0) return `${b.name} has no ground to land on`;
  const atm = parseUwp(b.uwp)?.atmosphere ?? 0;
  const air = hullAir(atm);
  if (!air.can) return air.why!;
  return null;
}
/** Who the captain sends to look for the black market (Comms), by name: empty, the crew's best. */
const bmPicked = new Set<string>();
/** Who goes asking round for someone to hire (Admin), each with the skill they ask for: empty, the crew's best. */
const handPicked = new Map<string, string>();
/** Each crew member's choices for their terms aboard (Admin, Ageing), by name: none, ageing.ts defaultPlan. */
const ageingPlans = new Map<string, TermPlan>();
/** What the last ageing did, to show under it until the station is left. */
let ageingDone: { name: string; lines: string[]; died: boolean }[] | null = null;
/** Who pays for anagathics, for the whole crew (the user's pick 6b, 12 December 2026); kept as last chosen. */
const ANAGATHICS_PREF = "traveller1.anagathics";
const readAnagathics = (): AnagathicsPay => { try { const v = localStorage.getItem(ANAGATHICS_PREF); return v === "own" || v === "ship" ? v : "none"; } catch { return "none"; } };

/** The longest "until one comes" wait: a fortnight. */
const LURK_MAX = 14 * 24;

/** Lying in wait, at Sensors (lurk.ts): until a ship comes within range, or a day, or six hours. */
function lurkHtml(): string {
  const g = S.game!;
  // Already lying in wait: a Stop button, ending it where the clock has got to.
  if ((g.ship.busy?.tasks ?? []).some((k) => k.label === LURKING)) return `<h3>Lie in wait</h3>
    <div class="acts"><button type="button" class="act danger" id="lurk-stop" data-icon="⏹️">Stop waiting</button></div>
    <p class="note">Lying in wait: ${esc(busyText(g))}. Stop, and the clock stays where it has got to.</p>`;
  const why = g.ship.combat ? "In a fight" : g.ship.jump ? "In Jump Space" : g.ship.trip ? "Under way: stop somewhere first" : holdsShip(g) ? `Busy: ${busyText(g)}` : null;
  const dis = why ? ` disabled title="${esc(why)}"` : "";
  return `<h3>Lie in wait</h3>
    <div class="acts"><button type="button" class="act" data-lurk="0"${dis}>Until a ship comes</button>
      <button type="button" class="small" data-lurk="168"${dis}>Up to a week, or the first ship</button><button type="button" class="small" data-lurk="24"${dis}>Up to a day, or the first ship</button><button type="button" class="small" data-lurk="6"${dis}>Up to six hours, or the first ship</button></div>
    <p class="note">${why ? `${esc(why)}.` : "Hold here, and let the clock run until a ship comes within Very Long range (50,000 km), where she can be hailed or fought."} At a busy highport that's minutes; by a gas giant, its skimmers and the odd trader topping up, often many hours; out in the empty reaches, perhaps never (the open wait gives up after a fortnight).</p>`;
}

/** Wait for a ship (lurk.ts): worked out now, then passed as a task the bridge fast-forwards. */
function lieInWait(max0: number): void {
  let g = S.game!;
  const u = S.universe!;
  if (g.ship.combat || g.ship.jump || g.ship.trip || holdsShip(g)) return;
  const here = hereOf(u, g), max = max0 || LURK_MAX;
  // Held by the nearest body whose jump shadow we're in, so the arrivals still pass; fixed if in none (travel.ts).
  const loc = heldInShadow(g.ship.loc, nowSystem(g).bodies);
  if (loc !== g.ship.loc) g = { ...g, ship: { ...g.ship, loc } };
  const gNow = now(g);
  const found = lurk(gNow, u, here, max, dayOf, (bodies, system) => shipPlace(loc, system, bodies));
  const hours = found ? found.hours : max, end = later(gNow, hours);
  const who = found ? (identified(found.contact, g, S.crew) ? `the ${found.contact.kind} ${found.contact.name}` : "an unidentified ship") : "";
  const log = found ? `${end.date} After ${travelLabel(hours)} lying in wait, ${who} came within range, ${kmLabel(found.km)} off.`
    : `${end.date} Lay in wait ${travelLabel(hours)}: no ship came within range.`;
  const waiting = addTask(g, { label: LURKING, hours, log });
  const task = waiting.ship.busy?.tasks.find((k) => k.label === LURKING);
  if (found) gunTarget = found.contact.id;
  writeGame(task ? fastForwardTo(waiting, task.startH + task.hours) : waiting);
  show(current);
}

/** Stop lying in wait (Sensors, or the bridge HUD): the clock stays where it has got to; no ship came. */
function stopLurking(g: GameState): GameState {
  return endTaskNow(g, LURKING, (ran) => `${now(g).date} Stopped lying in wait${ran < 0.05 ? " at once" : ` after ${travelLabel(ran)}`}: no ship had come within range.`);
}

/** The last fight's log (standDown keeps it), drawn as the fight drew it. */
function lastFightHtml(g: GameState): string {
  const f = g.ship.lastFight;
  if (!f) return `<p class="note">No fight yet: the next one's log is kept here once it ends.</p>`;
  const names = new Map(Object.entries(f.names));
  return `<h3 class="top">${esc(f.title)}${f.training ? " (training)" : ""} <span class="m">${esc(f.date)}</span></h3>
    <div class="combat-log last-fight">${f.log.map((l) => fightLine(l, names)).join("")}</div>`;
}

/** The fight's screen, kept while it lasts (combatview.ts): put back on each redraw, never rebuilt. */
let combatUi: CombatView | null = null;

/**
 * Weapons: a range plot of the ships around this one (rangeplot.ts), out to
 * Distant range; click one for what is known of it. Weapons stay safe: combat
 * comes later.
 */
function gunnery(): () => void {
  // In a fight, the Weapons station is the fight.
  const fight = S.game!.ship.combat;
  if (fight) {
    combatUi ??= mountCombat(
      (id) => writeGame(id.startsWith("hush:") ? hushCrew(S.game!, id.slice(5) as "pay" | "threat", S.crew) : id === "scuttle" ? scuttleHer(S.game!) : combatAct(S.game!, id)),
      () => {
        combatUi?.dispose(); combatUi = null;
        // What came of it (loot, damage, wounds, a wreck or a prize waiting), from the lines standing down adds to the log: shown here until OK.
        const before = S.game!, c = before.ship.combat, after = standDown(before);
        if (c?.training) {
          const how: Record<string, string> = { "pirates destroyed": "was destroyed", "pirates disabled": "was disabled", "pirates fled": "broke off", "boarders repelled": "cast off", yielded: "struck", escaped: "lost us", taken: "was taken" };
          fightResult = { title: `Combat training: ${c.outcome ? outcomeText(c) : "called off"}`, lines: [...(c.fallen ?? []).map((f) => `${f.ship.name} (${f.ship.type}) ${how[f.outcome] ?? "left the fight"}.`),
            `${c.round} round${c.round === 1 ? "" : "s"}. A simulation: the ship, the crew, the money and the clock are as they were.`] };
          writeGame(after);
          return;
        }
        const old = before.ship.log ?? [], log = after.ship.log ?? [];
        const added = old.length ? log.slice(0, Math.max(0, log.indexOf(old[0]!))) : log;
        const title = c?.outcome ? outcomeText(c) : "The fight is over";
        // The outcome's own log line is the box's title (with the fight's length): kept once, as the title.
        const lines = added.map((l) => l.replace(/^\d{3}-\d{4} /, "")).reverse(), own = lines.find((l) => l.startsWith(title));
        fightResult = lines.length ? { title: own ?? title, lines: lines.filter((l) => l !== own), at: after.at } : null;
        writeGame(after);
      },
      () => bystanders(S.game!),
      () => S.game!.ship.credits,
      () => ({ pay: hushHand(S.crew, "pay")?.text ?? "nobody aboard (−3)", threat: hushHand(S.crew, "threat")?.text ?? "nobody aboard (−3)" }),
      () => scuttleWanted(S.game!)?.who ?? null,
      // Fought before this was stopped: a mission's lost ship with nobody aboard, who can't report anything.
      () => { const c = S.game!.ship.combat; return c?.contact ? nobodyAboard(S.game!, c.contact) : null; },
    );
    content.append(combatUi.view, combatUi.side);
    combatUi.update(fight, combatActions(fight));
    return () => {};
  }
  if (combatUi) { combatUi.dispose(); combatUi = null; }
  const u = S.universe!, here = hereOf(u, S.game!);
  // A body picked on the Planet tab belongs to its system: in another, the tab starts with where the ship is.
  if (planetPickAt !== here.at) { planetPick = null; planetPickAt = here.at; }
  const outer = document.createElement("section");
  outer.className = "view weapons-view";
  const view = document.createElement("div");
  view.className = "weapons-plot";
  const status = document.createElement("div");
  status.className = "weapons-status";
  status.innerHTML = weaponsStatusHtml(S.game!);
  // The tabs switch what the main view shows, so they sit over it.
  const tabsNav = document.createElement("nav");
  tabsNav.className = "subtabs weapons-tabs";
  // The belt the ship is at, if any: the Belt tab is there only then, beside the Planet tab, which keeps to the world
  // (the user's, 10 December 2026: at a main-world belt the two on one tab were cluttered).
  const beltBody = (): Body | null => {
    try {
      const g = S.game!;
      if (g.ship.jump) return null;
      const { system, names } = systemOfWorld(u, here, g.date, g.hour), bodies = bodiesFor(system, names, here), b = planetHere(g, bodies);
      if (b.kind !== "belt") return null;
      // Anywhere at it: its port, its field, a site, or elsewhere on its ring. Each belt has its own field and sites.
      return b;
    } catch { return null; }
  };
  const drawTabs = () => {
    const belt = beltBody();
    if (gunSheet === "belt" && !belt) gunSheet = "planet";
    // The Belt tab has no strip: prospecting heads its page (terminal.css .weapons-view.belting).
    outer.classList.toggle("belting", gunSheet === "belt");
    const tabs: [typeof gunSheet, string][] = [["plot", "Local"], ["planet", "Planet"], ...(belt ? [["belt", "Belt"] as [typeof gunSheet, string]] : []),
      ["traffic", "Traffic"], ["port", "Observation port"], ["training", "Combat training"], ["lastfight", "Last fight"]];
    tabsNav.innerHTML = tabs.map(([id, label]) => `<button type="button" data-gsheet="${id}" class="${gunSheet === id ? "on" : ""}">${label}</button>`).join("");
  };
  drawTabs();
  outer.append(tabsNav, view, status);
  const side = sidePanel("Sensors", "");
  content.append(outer, side);
  // The traffic list, in the plot's place when it is picked (gunSheet).
  const sheet = document.createElement("div");
  sheet.className = "panel-body sheet";
  view.append(sheet);
  // A handler that writes the game has the station drawn afresh at once (onGame); its own showSheet and showSide after
  // that would draw on this, the old one, and repoint planetview's map controls at a map no longer on the page.
  const showSheet = () => {
    if (!outer.isConnected) return;
    sheet.hidden = gunSheet === "plot" || gunSheet === "port";
    const canvas = view.querySelector<HTMLCanvasElement>("canvas.rangeplot");
    if (canvas) canvas.style.visibility = gunSheet !== "plot" ? "hidden" : "";
    // The observation port: its view in the plot's place, built the first time (Babylon loaded only then).
    // Left while it was still opening: its note goes too.
    if (gunSheet !== "port") { dropPort(); view.querySelector(".port-wait")?.remove(); }
    else if (portUi) view.append(portUi.el);
    else if (!portLoading) {
      const wait = document.createElement("p");
      wait.className = "note port-wait";
      wait.textContent = "Opening the shutters…";
      view.append(wait);
      portLoading = import("../bridge/port").then((m) => m.mountPort(u, () => S.game!)).then((p) => {
        portLoading = null;
        // Left before it was ready: not wanted now.
        if (gunSheet !== "port" || current !== "gunnery" || S.game?.ship.combat) { p.dispose(); content.querySelector(".port-wait")?.remove(); return; }
        portUi = p;
        const at = content.querySelector(".weapons-plot");
        content.querySelector(".port-wait")?.remove();
        at?.append(p.el);
      }, (err) => { portLoading = null; console.error("[port]", err); wait.textContent = "The observation port could not be shown."; });
    }
    if (gunSheet === "traffic") sheet.innerHTML = S.game!.ship.jump ? `<p class="note">In Jump Space: nothing to see.</p>` : trafficHtml(u, here, S.game!);
    if (gunSheet === "training") sheet.innerHTML = trainingHtml();
    if (gunSheet === "lastfight") sheet.innerHTML = lastFightHtml(S.game!);
    // The belt the ship is at: its sites and the work at the one she is by (filled by showSide).
    if (gunSheet === "belt") {
      const b = beltBody();
      // Its heading is the field's, written with the page (prospectview.ts beltMainHtml).
      sheet.innerHTML = b ? `<div class="planet"><div class="belt-work"></div></div>` : `<p class="note">The ship is not at a belt.</p>`;
    }
    // The world the ship is at, in detail (planetview.ts): its map drawn by the surface worker as soon as it is ready.
    if (gunSheet === "planet") {
      const g = S.game!, { system, names } = systemOfWorld(u, here, g.date, g.hour);
      const bodies = bodiesFor(system, names, here);
      sheet.innerHTML = planetHtml(u, here, g, system, bodies, planetPick);
      const shown = planetShown(g, bodies, planetPick);
      // A landing site (landing.ts): the ground read at a point of the map and marked for the pilot; `near`, a settlement's.
      markSpot = (x, y, near) => {
        markReading = true; showSide(gunTarget);
        void probeSpot(shown, system, x, y).then((t) => {
          markReading = false;
          if (!t || !S.game) { showSide(gunTarget); return; }
          const mark: LandingMark = { ...t, at: here.at, body: shown.key, name: shown.name, x, y, target: landingTarget(t), ...(near ? { near } : {}) };
          writeGame({ ...S.game, ship: { ...S.game.ship, mark } });
          showSheet(); showSide(gunTarget);
        });
      };
      // A click on the map reads the ground there and marks it for the pilot.
      const m = g.ship.mark, marked = m && m.at === here.at && m.body === shown.key ? { x: m.x, y: m.y } : null;
      const hb = hiddenBaseBody(here, bodies);
      drawPlanetMap(sheet, g, system, bodies, planetPick, notesOf(shown.seed ? savedWorldOf(u, here, shown.seed) : undefined), {
        mark: marked,
        base: hb?.key === shown.key,
        // Landed on it: at the spot marked (landing.ts) or at its starport; at the water's edge or on the ice, nowhere kept.
        ship: !g.ship.trip && g.ship.loc.mode === "landed" && planetHere(g, bodies) === shown ? (g.ship.loc.spot ?? (g.ship.loc.site ? null : "port")) : null,
        onPick: cannotLandOn(shown) ? undefined : (x, y, onBase) => {
          // A click on a found base's diamond marks its landing field (planetview.ts).
          if (onBase) { markBase(here.at, shown, x, y); showSheet(); showSide(gunTarget); return; }
          markSpot(x, y);
        },
      });
    }
  };
  wireTraining(sheet, () => { if (gunSheet === "training") sheet.innerHTML = trainingHtml(); });
  tabsNav.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-gsheet]");
    if (!t) return;
    gunSheet = t.dataset.gsheet as typeof gunSheet;
    drawTabs();
    showSheet();
    showSide(gunTarget);
  });
  // Picking a ship in the traffic list: her reading in the lower strip.
  sheet.addEventListener("click", (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("tr[data-contact]");
    if (!row || gunSheet !== "traffic") return;
    gunTarget = row.dataset.contact!;
    plot.select(gunTarget);
    for (const r of sheet.querySelectorAll("tr[data-contact]")) r.classList.toggle("on", r === row);
    showSide(gunTarget);
  });
  // The system as it is now, and the traffic this watch (changes every six game hours).
  let key = "", contacts: Contact[] = [], sys: { system: ReturnType<typeof systemOfWorld>["system"]; bodies: Body[] } | null = null;
  const refresh = () => {
    const g = now(S.game!);
    const k = `${g.at}|${Math.floor(trafficHour(g, dayOf) / 6)}`;
    if (k === key && sys) return;
    key = k;
    const { system, names } = systemOfWorld(u, here, g.date, g.hour);
    sys = { system, bodies: bodiesFor(system, names, here) };
    contacts = contactsIn(u, here, sys.bodies, g, dayOf);
  };
  /** Each contact from the ship: km east and north, and the rest. */
  const relative = () => {
    refresh();
    const g = S.game!, { system, bodies } = sys!;
    const at = g.ship.trip ? tripPosition(g.ship.trip, progress(g.ship.trip), system, bodies) : shipPlace(g.ship.loc, system, bodies);
    return contacts.map((c) => {
      const p = contactPosition(c, (l) => positionOf(l, system, bodies), trafficHour(now(g), dayOf));
      const dx = (p.x - at.x) * AU_KM, dy = -(p.y - at.y) * AU_KM;
      return { c, dx, dy, km: Math.hypot(dx, dy), known: identified(c, g, S.crew) };
    });
  };
  const inGame = () => !S.game!.ship.jump;
  /** The figures that move on their own (data-live spans), and the panel's last drawing with them taken out. */
  const LIVE = /(<span[^>]*data-live="[^"]*"[^>]*>)[^<]*(<\/span>)/g, LIVE_VALUE = /<span[^>]*data-live="([^"]*)"[^>]*>([^<]*)<\/span>/g;
  // Nothing drawn yet: a shape no drawing has, so an empty one (the Belt tab's lower strip) still clears what is there.
  const sideShape = { shape: "\0" }, lowShape = { shape: "\0" }, beltShape = { shape: "\0" };
  /**
   * A panel drawn again: in full when what it shows has changed, else only its moving figures (ranges, bearing) written
   * in place, so buttons, tooltips and focus survive and a click mid-update isn't lost. True if it was drawn in full.
   */
  const writeLive = (el: HTMLElement, html: string, last: { shape: string }): boolean => {
    const shape = html.replace(LIVE, "$1$2");
    if (shape === last.shape && el.firstChild) {
      for (const m of html.matchAll(LIVE_VALUE)) {
        const x = el.querySelector(`[data-live="${m[1]}"]`);
        if (x && x.textContent !== m[2]) x.textContent = m[2]!;
      }
      return false;
    }
    last.shape = shape;
    el.innerHTML = html;
    return true;
  };
  /** The orders on a picked ship (Hail, Demand, Open fire), wherever her reading is drawn. */
  const wireOrders = (root: HTMLElement) => {
    wireMissionShip(root);
    wireDerelict(root);
    // Piloting's chase controls here too (the user's, 9 December 2026): target, intercept, close in, break off.
    wireChase(root, () => { plot.select(gunTarget); showSide(gunTarget); });
    root.querySelector<HTMLButtonElement>("button[data-hail]")?.addEventListener("click", () => {
      const pick = relative().find((x) => x.c.id === gunTarget);
      if (pick) hailContact(pick.c, pick.km);
    });
    for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-warn]")) b.addEventListener("click", () => {
      const pick = relative().find((x) => x.c.id === gunTarget);
      if (!pick || b.disabled) return;
      if (b.dataset.warn === "threaten" && !confirm(`Threaten the ${pick.c.name}? If it goes badly she may open fire.`)) return;
      warnRival(pick.c, pick.km, b.dataset.warn as WarnHow, Math.atan2(pick.dy, pick.dx));
      showSide(gunTarget);
    });
    for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-attack]")) b.addEventListener("click", () => {
      const pick = relative().find((x) => x.c.id === gunTarget);
      if (!pick || b.disabled) return;
      if (b.dataset.attack === "fire" && !confirm(`Open fire on ${pick.known ? `the ${pick.c.name}` : "the unidentified contact"} without warning?`)) return;
      attackContact(pick.c, pick.km, b.dataset.attack as "demand" | "fire", Math.atan2(pick.dy, pick.dx));
    });
  };
  /** The system's bodies now, for the Planet tab's panels. */
  const systemNow = () => { const g = S.game!, { system, names } = systemOfWorld(u, here, g.date, g.hour); return { system, bodies: bodiesFor(system, names, here) }; };
  /** The Combat training tab's right panel: our ship as she would fight. */
  const readinessHtml = () => {
    const g = S.game!, choice = readShipChoice();
    const sh = playerShip(choice.design, choice.name, S.crew, { hullLost: hullLost(g), faults: g.ship.faults ?? [], software: runningSoftware(g) });
    const gunners = sh.crew.gunners.filter(Boolean).length;
    return `<h2>Sensors</h2><h3>Our ship, ready to fight</h3>
      <dl><dt>Hull</dt><dd>${sh.hull} of ${sh.hullMax} points</dd>
        <dt>Armour</dt><dd>${sh.armour}</dd><dt>Thrust</dt><dd>${sh.thrust} G</dd>
        <dt>Sensors</dt><dd>${esc(SHIP.sensors)} (DM${sh.sensorDM >= 0 ? "+" : "−"}${Math.abs(sh.sensorDM)})</dd>
        <dt>Software</dt><dd>Fire Control/${sh.fireControl ?? 0}, Evade/${sh.evade ?? 0}</dd>
        <dt>Guns manned</dt><dd>${gunners} of ${sh.mounts.length}</dd>
        <dt>Pilot</dt><dd>${esc(sh.crew.pilot.name)} <span class="m">DM${sh.crew.pilot.dm >= 0 ? "+" : "−"}${Math.abs(sh.crew.pilot.dm)}</span></dd>
        <dt>Sensors op</dt><dd>${esc(sh.crew.sensors.name)} <span class="m">DM${sh.crew.sensors.dm >= 0 ? "+" : "−"}${Math.abs(sh.crew.sensors.dm)}</span></dd></dl>
      <p class="note">A practice fight changes nothing: the ship, the crew, the money and the clock are as they were afterwards.</p>`;
  };
  const showSide = (id: string | null) => {
    if (!outer.isConnected) return; // drawn afresh (showSheet)
    // Each tab's own right panel and lower strip.
    if (gunSheet === "planet" || gunSheet === "belt") {
      const g = S.game!, { system, bodies } = systemNow(), belting = gunSheet === "belt";
      const shown = (belting ? beltBody() : null) ?? planetShown(g, bodies, planetPick);
      // The detailed scan (scan.ts): the worlds whose scan holds show their settlements on the map.
      showScans(bodies.filter((b) => b.seed && lastScan(g.ship.scans, b.seed, g.date)?.holds).map((b) => b.seed!));
      // Hidden corsair bases found here (corsair.ts): on the map for good.
      showFoundBases((g.ship.corsairs ?? []).filter((c) => c.at === here.at).map((c) => c.seed));
      const seed = shown.seed ?? "", op = sensorOperator(S.crew);
      const opHand = op ? handOf(op, { skill: "Electronics", spec: "sensors", stats: ["INT", "EDU"] }) : null;
      const sensorsDM = SHIP.sensorDM + ((g.ship.quirks ?? []).includes("sensors") ? -1 : 0) + moraleDM(g);
      const centre = ourState(g, system, bodies, shown.key).p, km = Math.max(0, Math.hypot(centre[0], centre[1]) - shown.diameterKm / 2);
      // Scanned from orbit or further out, never closer: docked at its highport is in orbit; landed on it, or on the way
      // down below orbit, is too close.
      const loc = g.ship.loc, docked = !g.ship.trip && loc.mode === "docked" && planetHere(g, bodies) === shown;
      const scan: ScanView = {
        notes: notesOf(seed ? savedWorldOf(u, here, seed) : undefined),
        last: lastScan(g.ship.scans, seed, g.date),
        busy: (g.ship.busy?.tasks ?? []).some((t) => t.scan?.seed === seed),
        km, close: !docked && km < ORBIT_KM / 2,
        op: opHand?.name ?? "nobody", dm: (opHand?.dm ?? UNTRAINED) + sensorsDM,
      };
      // Landed at a settlement's mark before the town went with the landing: given it now the scan's people are known.
      const sp = g.ship.loc.spot, mk0 = g.ship.mark;
      if (!g.ship.trip && g.ship.loc.mode === "landed" && sp && !sp.town && !sp.base && mk0?.near && g.ship.loc.body === shown.key && shown.seed
        && Math.abs(mk0.x - sp.x) < 1e-6 && Math.abs(mk0.y - sp.y) < 1e-6) {
        const people = placesOf(shown.seed)?.find((p) => p.name === mk0.near)?.people;
        if (people !== undefined) writeGame({ ...g, ship: { ...g.ship, loc: { ...g.ship.loc, spot: { ...sp, town: { name: mk0.near, people, km: mk0.site ? Math.max(1.5, parseFloat(mk0.site) || 1.5) : 1.5 } } } } });
      }
      const m = g.ship.mark, foundBase = (g.ship.corsairs ?? []).find((c) => c.at === here.at && c.body === shown.key);
      // A base found before the map had placed it: its landing field kept with it now, for Piloting.
      const pad = foundBase && foundBase.x === undefined && shown.seed ? baseOf(shown.seed)?.[0] : undefined;
      if (pad) writeGame({ ...g, ship: { ...g.ship, corsairs: (g.ship.corsairs ?? []).map((c) => (c === foundBase ? { ...c, x: pad[0], y: pad[1] } : c)) } });
      const landing: LandingView = {
        mark: m && m.at === here.at && m.body === shown.key ? m : null, reading: markReading, cannot: cannotLandOn(shown),
        base: foundBase ? { date: foundBase.date, at: shown.seed ? baseOf(shown.seed) : null } : null,
        // The search round the mark (landing.ts): made flying over the world, from orbit or lower, not from the ground.
        search: (g.ship.busy?.tasks ?? []).some((t) => t.siteSearch) ? "Searching…" : g.ship.trip ? "Under way"
          : loc.mode === "landed" ? "Landed: lift off to search from the air" : km > 2 * ORBIT_KM ? "Too far: it is searched from orbit or lower" : null,
        searchDM: (op ? handOf(op, { skill: "Electronics", spec: "sensors", stats: ["INT"] }).dm : UNTRAINED) + sensorsDM,
      };
      // A belt (prospect.ts): the scan at the console on the right; its sites, to travel to, and the site the ship is at,
      // with its survey and mining, on the page (planetview.ts's .belt-work). One that isn't the main world has nothing else.
      // The belt's field now (prospect.ts), and how far the ship is from it: the scan is made within reach of it.
      const field = belting && shown.kind === "belt" ? fieldOf(g, shown) : null, fp = field ? fieldPlace(shown, field.arc) : null;
      const fieldKm = fp ? Math.hypot(shown.x + centre[0] / AU_KM - fp.x, shown.y + centre[1] / AU_KM - fp.y) * AU_KM : 0;
      // The best aboard by INT or EDU, whichever serves them better (prospect.ts scanDMs).
      const scanCheck = field ? beltScanCheck(g, shown, kitOf(g, S.crew), S.crew) : "";
      // Prospecting for a new field (the user's, 10 December 2026), in the lower strip: rolled now, where it lies by the
      // Effect and where the ship is; found when it is done, replacing the belt's field and its sites. Office work, in
      // the background (game.ts Background): it holds nothing and fast-forwards nothing.
      const wireProspect = (root: HTMLElement) => {
        for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-prospect]")) b.addEventListener("click", () => {
          const g2 = S.game!, pace = b.dataset.prospect as Pace, f0 = fieldOf(g2, shown), name = beltNameOf(shown);
          const r = prospectRoll(name, S.crew, moraleDM(g2), pace), sys = systemNow();
          // Measured from the starport, on a belt with one; else from the field now (the user's, 10 December 2026).
          const belt = bodyByKey(sys.bodies, shown.key) ?? shown, from = fieldFromArc(belt, f0);
          const arc = newFieldArc(r.effect, belt, from), at = fieldPlace(belt, arc), o = fieldPlace(belt, from), n = f0.n + 1;
          const fname = `${name} field ${n}`, au = Math.hypot(at.x - o.x, at.y - o.y);
          const line = `${r.check}: ${r.ok ? `found ${fname}, ${au.toFixed(2)} AU from ${portOf(belt) ? "the starport" : f0.name}, ${chainText(r.effect)} to its scan; ${f0.name} and its sites given up` : "no field worth working found"}.`;
          const job = { label: `${PACES[pace].label.replace("Prospect", "Prospecting")} ${name} (${r.who})`, until: clockHours(now(g2)) + r.hours, hud: true, log: line,
            prospect: { kind: "field" as const, at: g2.at, body: shown.key, ok: r.ok, arc, n, effect: r.effect, who: r.who } };
          writeGame({ ...g2, ship: { ...g2.ship, background: [...(g2.ship.background ?? []), job] } });
        });
      };
      // Scanning the field for sites: the page's button, until the field has its sites.
      const wireScan = (root: HTMLElement) => {
        for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-beltscan]")) b.addEventListener("click", () => {
            const g2 = S.game!, kit = kitOf(g2, S.crew), f = fieldOf(g2, shown), s = beltScanRoll(f.name, S.crew, kit, moraleDM(g2), undefined, f.effect);
            const suite = kit.suite && kit.densitometer;
            const sites = s.ok ? newSites(`${g2.at}|${shown.key}|${g2.date}|${Math.floor(Math.random() * 1e6)}`, fieldPlace(shown, f.arc), suite, s.effect) : [];
            const prev = beltScanOf(g2, g2.at, shown.key), stands = !s.ok && scanHolds(prev, g2.date);
            const line = `${s.check}: ${s.ok ? `${sites.length} sites round ${f.name}, prospects ${prospectsWord(chainDM(s.effect))} (${chainText(s.effect)})${suite ? "; the mineral detection suite shows what each holds" : ""}, marked on Piloting's map`
              : stands ? `nothing more to be made of it: the scan of ${prev!.date} stands` : "nothing to be made of it"}.`;
            const g3 = addTask(g2, { label: `Scanning ${f.name}`, hours: s.minutes / 60, onTheWay: true, hud: true, log: `${logDate(g2)} ${line}`,
              prospect: { kind: "scan", scan: { at: g2.at, body: shown.key, belt: f.name, date: g2.date, ok: s.ok, effect: s.effect, arc: f.arc, ...(suite ? { suite: true as const } : {}), sites } } });
            const mineT = g3.ship.busy?.tasks[g3.ship.busy.tasks.length - 1], ff = fastForwarding(g3);
            const quick = readSettings().fastManoeuvres && mineT && !g3.ship.trip && !g3.ship.jump && !ff.busy;
            writeGame(quick ? fastForwardTo(g3, mineT.startH + mineT.hours) : g3);
        });
      };
      const work = field ? sheet.querySelector<HTMLElement>(".belt-work") : null;
      const away = !!g.ship.trip || fieldKm > 10_000, beltScan = beltScanOf(g, g.at, shown.key);
      if (field && work && writeLive(work, beltMainHtml(g, shown, fieldKm, (s) => courseButton(siteLoc(shown, s, beltScan), `Travel to ${esc(s.name)}`, `data-flysite="${esc(s.id)}"`),
        away ? courseButton(fieldLoc(shown, field), `Travel to ${esc(field.name)}`, `data-flyfield="1"`) : "",
        siteHere(g)?.scan.body === shown.key ? siteHtmlNow(g) : "", scanCheck, prospectHtml(g, shown, S.crew)), beltShape)) {
        for (const b of work.querySelectorAll<HTMLButtonElement>("button[data-flysite]")) b.addEventListener("click", () => {
          const sc = beltScanOf(S.game!, S.game!.at, shown.key), s = sc?.sites.find((x) => x.id === b.dataset.flysite);
          if (s) setCourse(siteLoc(shown, s, sc));
        });
        work.querySelector<HTMLButtonElement>("button[data-flyfield]")?.addEventListener("click", () => setCourse(fieldLoc(shown, fieldOf(S.game!, shown))));
        wireScan(work);
        wireProspect(work);
        wireSite(work);
      }
      const sideHtml = belting ? `<h2>Sensors</h2>${beltLogHtml(g, shown.name)}`
        : planetSideHtml(u, here, g, shown, SHIP.fuelScoops, system, bodies, scan, landing, atStation("gunnery"));
      if (writeLive(side, sideHtml, sideShape)) {
        // Scan a belt for deposits: the sites it finds along the belt, and the task chain DM its mining takes.
        wireScan(side);
        // A settlement picked to land near: the ground there marked, so the sensors can search round it.
        for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-landnear]")) btn.addEventListener("click", () => {
          const [x, y] = btn.dataset.landnear!.split(",").map(Number);
          if (Number.isFinite(x) && Number.isFinite(y)) markSpot(x!, y!, btn.dataset.name);
        });
        side.querySelector<HTMLButtonElement>("#mark-base")?.addEventListener("click", () => {
          const at = shown.seed ? baseOf(shown.seed)?.[0] : undefined;
          if (!at || !S.game) return;
          markBase(here.at, shown, at[0], at[1]);
          showSheet(); showSide(gunTarget);
        });
        // Search round the mark for a safe landing site (Companion p91): Difficult (10+) Electronics (sensors), INT,
        // 2D x 10 minutes, DM-2 a try after the first; its Effect on the Starship Landing table, by the world's Size.
        side.querySelector<HTMLButtonElement>("#site-search")?.addEventListener("click", () => {
          const g2 = S.game!, mk = g2.ship.mark;
          if (!mk) return;
          const op2 = sensorOperator(S.crew), hand = op2 ? handOf(op2, { skill: "Electronics", spec: "sensors", stats: ["INT"] }) : nobody("Electronics");
          const c = check(`Searching for a landing site (${hand.name})`, SITE_SEARCH, [
            ...handDMs(hand),
            { label: "sensors", dm: SHIP.sensorDM },
            { label: "damaged sensors", dm: (g2.ship.quirks ?? []).includes("sensors") ? -1 : 0 },
            { label: "crew unpaid", dm: moraleDM(g2) },
            { label: "searched before", dm: -2 * (mk.searches ?? 0) },
          ]);
          const r = siteFound(d6() + d6() + c.effect, Math.round(shown.diameterKm / 1600), d6);
          const line = `${describeCheck(c)}: ${"far" in r ? `a safe landing site ${r.far} from the mark` : r.none}.`;
          writeGame(addTask(g2, { label: `Searching ${shown.name} for a landing site`, hours: (spanD(2) * 10) / 60, hud: true,
            siteSearch: { x: mk.x, y: mk.y, ...("far" in r ? { far: r.far } : { none: r.none }) }, log: `${logDate(g2)} ${line}` }));
        });
        side.querySelector<HTMLButtonElement>("#mark-clear")?.addEventListener("click", () => {
          const { mark: _gone, ...ship } = S.game!.ship;
          writeGame({ ...S.game!, ship });
          showSheet(); showSide(gunTarget);
        });
        side.querySelector<HTMLButtonElement>("#scan")?.addEventListener("click", () => {
          const g2 = S.game!, s = worldScan(shown.name, S.crew, SHIP.sensorDM, (g2.ship.quirks ?? []).includes("sensors"), moraleDM(g2));
          // A hidden corsair base on it (corsair.ts): found on Effect 4+, and known for good.
          const hb = hiddenBaseBody(here, bodies), known = (g2.ship.corsairs ?? []).some((c) => c.at === here.at);
          const found = s.ok && s.effect >= BASE_EFFECT && hb?.key === shown.key && !known;
          // How many of the system's bodies are scanned and how many are left, after every scan; the last one said so,
          // with the bridge's ping (the user's, 6 December 2026). Every body the Sensors can scan, by the scans that
          // succeeded, those still under way too; and a rumoured base ruled out, if every world and moon was scanned
          // closely enough.
          const queued = (g2.ship.busy?.tasks ?? []).filter((k) => k.scan?.ok).map((k) => ({ seed: k.scan!.seed, ok: true, deep: !!k.scan!.deep }));
          const rumoured = !known && !found && (g2.ship.rumours ?? []).some((r) => r.kind === "base" && r.about === here.at);
          const sc = scanAdds(bodies, [...(g2.ship.scans ?? []), ...queued], { seed, ok: s.ok, deep: s.ok && s.effect >= BASE_EFFECT }, hb, rumoured), left = sc.total - sc.done;
          const all = (sc.finished ? ` ${allScannedLine(here.name)}`
            : !sc.total ? "" : sc.scanned > sc.done ? ` ${sc.scanned} of ${sc.total} bodies in the ${here.name} system scanned, ${sc.done} closely enough to rule out a hidden base.`
            : left ? ` ${sc.done} of ${sc.total} bodies in the ${here.name} system scanned, ${left} left.` : ` All ${sc.total} bodies in the ${here.name} system scanned.`)
            + (sc.ruledOut ? " No sign of the rumoured corsair base: the rumour was false." : "");
          // Too rough to show a hidden base (under Effect 4), said so whether there is one or not (the user's, 6 December
          // 2026), unless an earlier scan was close enough. A failed scan again leaves the one before it standing.
          const before = (g2.ship.scans ?? []).find((x) => x.seed === seed), stands = !s.ok && !!before && lastScan(g2.ship.scans, seed, g2.date)?.holds;
          const rough = s.ok && s.effect < BASE_EFFECT && !found && !baseSearched(before) ? ", but too rough a scan to show a hidden corsair base (that needs Effect 4+)" : "";
          const line = `${s.check}: ${s.ok ? `its settlements are on the Planet map${found ? ", and a hidden corsair base" : rough}` : stands ? `nothing more to be made of it: the scan of ${before!.date} stands` : "nothing to be made of it"}.${all}`;
          const pad = baseOf(seed)?.[0];
          const base = found ? { base: { at: here.at, body: shown.key, seed, name: shown.name, date: g2.date, ...(pad ? { x: pad[0], y: pad[1] } : {}) } } : {};
          const g3 = addTask(g2, { label: `Scanning ${shown.name}`, hours: s.minutes / 60, scan: { seed, ok: s.ok, deep: s.ok && s.effect >= BASE_EFFECT, ...base }, onTheWay: true, hud: true, log: `${logDate(g2)} ${line}` });
          // The Fast-forward manoeuvres setting covers a Detailed Scan too (the user's, 6 December 2026): on to the
          // end of the scan at once, unless the ship is under way or in jump, or something is fast-forwarding already.
          const mineT = g3.ship.busy?.tasks[g3.ship.busy.tasks.length - 1], ff = fastForwarding(g3);
          const quick = readSettings().fastManoeuvres && mineT && !g3.ship.trip && !g3.ship.jump && !ff.busy;
          writeGame(quick ? fastForwardTo(g3, mineT.startH + mineT.hours) : g3);
        });
      }
      // The system's bodies to pick from, on the Planet tab (on the Belt tab a pick would change the other tab); on the
      // Belt tab, prospecting for a new field.
      const lower = field ? "" : S.game!.ship.jump ? `<p class="note">In Jump Space.</p>` : belting ? "" : bodiesHtml(S.game!, bodies, shown);
      if (writeLive(status, lower, lowShape)) {
        for (const li of status.querySelectorAll<HTMLElement>("li[data-body]")) li.addEventListener("click", () => { planetPick = li.dataset.body!; drawTabs(); showSheet(); showSide(gunTarget); });
      }
      return;
    }
    if (gunSheet === "lastfight") {
      const f = S.game!.ship.lastFight;
      writeLive(side, `<h2>Sensors</h2>${atStation("gunnery")}<h3>Last fight</h3>${f ? `<p>${esc(f.title)}${f.training ? " (training)" : ""}, ${esc(f.date)}.</p>
        <p class="note">Click a line's roll to see the dice and every DM. Kept until the next fight ends.</p>` : `<p class="note">No fight yet.</p>`}`, sideShape);
      writeLive(status, weaponsStatusHtml(S.game!), lowShape);
      return;
    }
    if (gunSheet === "training") {
      writeLive(side, readinessHtml(), sideShape);
      writeLive(status, weaponsStatusHtml(S.game!), lowShape);
      return;
    }
    if (gunSheet === "traffic") {
      const t = trafficOf(u, here), op = sensorOperator(S.crew);
      const pickT = relative().find((x) => x.c.id === id);
      writeLive(side, `<h2>Sensors</h2>${atStation("gunnery")}<h3>Traffic at ${esc(here.name)}</h3>
        <p>About <b>${t.arrivals}</b> ship${t.arrivals === 1 ? "" : "s"} a day arrive on the trade routes, and ${t.local} local craft work the system.</p>
        ${t.routes.length ? `<dl>${t.routes.map((r) => `<dt>${esc(r.world.name)}</dt><dd>${esc(routeLabel(r.btn))}</dd>`).join("")}</dl>` : `<p class="note">No regular trade routes.</p>`}
        <p>${esc(t.space.label)}.</p>
        <p class="m">Sensors: ${esc(op?.name ?? "nobody")}, Electronics (sensors) ${Math.max(-3, skillOf(op, "Electronics", "sensors"))}. Ships with their transponders on name themselves; the rest take an Average (8+) Electronics (sensors) check to identify.</p>`, sideShape);
      void pickT;
      // The lower strip: the ship picked in the list, as on Local.
      return void showLocal(id, true);
    }
    showLocal(id, false);
  };
  const showLocal = (id: string | null, lowerOnly: boolean) => {
    // A fight's result, once we've left its system (a year-long run: a week-old one still showed at another world).
    if (fightResult?.at && (fightResult.at !== S.game!.at || S.game!.ship.jump)) fightResult = null;
    const list = inGame() ? relative().filter((x) => x.km <= 300_000).sort(byRange(S.game!)) : [];
    // Picked in Traffic (or at Piloting), she may be further off than Local's list reaches: shown all the same, to target
    // and intercept (playtest, 14 December 2026: a wreck 43M km off picked there showed nothing).
    const pick = list.find((x) => x.c.id === id) ?? (id && inGame() ? relative().find((x) => x.c.id === id) : undefined);
    const detail = pick ? (() => {
      const { c, km, known, dx, dy } = pick, band = rangeBand(km), dark = c.kind === "Unknown";
      const bearing = Math.round(((90 - (Math.atan2(dy, dx) * 180) / Math.PI) + 360) % 360);
      return `<div class="cblock"><h3>Contact</h3>
        <p class="world"><b>${known ? esc(c.name) : "Unidentified"}</b>${known ? ` <span class="m">${esc(c.kind)}</span>` : ""}</p>
        <dl><dt>Range</dt><dd><span data-live="d-range">${band}, ${kmText(km)}</span></dd><dt>Bearing</dt><dd><span data-live="d-bearing">${String(bearing).padStart(3, "0")}°</span></dd>
          <dt>Transponder</dt><dd>${c.transponder ? "on" : "off"}</dd>
          ${(() => {
            // A mission's own contact (missionplay.ts): which mission she is part of.
            const j = c.job ? jobOfContact(S.game!, c.id) : undefined;
            // Her part in it, by her id's last part (traffic.ts missionShips): the target, the lost ship, a rival, a pirate.
            const part = j ? c.id.slice(`m|${j.id}|`.length).split("|")[0] : "";
            const role = part === "w" ? "The lost ship" : part === "r" ? `A rival, after the ${j?.mission.rescue?.ship.name ?? "lost ship"} too` : part?.startsWith("p") ? "One of the pirates" : "Mission target";
            return j ? `<dt>Mission</dt><dd class="mission-note">${esc(role)}: ${esc(j.who)}'s job, ${esc(missionText(j))}</dd>` : "";
          })()}
          ${(() => {
            // Our letter of marque (marque.ts coverText): whether it covers her, once we know whose she is.
            const cv = coverText(S.game!, u, here, c);
            return !cv ? "" : `<dt>Letter</dt><dd>${known ? `<span class="${cv.covered ? "gain" : "loss"}">${esc(cv.text)}</span>` : `<span class="m">Unidentified: no telling whose she is.</span>`}</dd>`;
          })()}
          ${known && !dark ? `<dt>Class</dt><dd>${esc(c.kind)}</dd><dt>Tonnage</dt><dd>${c.tons.toLocaleString()} t</dd>` : ""}${known ? `<dt>Doing</dt><dd>${esc(c.mission)}</dd>` : ""}</dl></div>
        ${(() => {
          // What the sensors make of her (scan.ts, Core p160): the detail at this range, and what it shows.
          const sc = scanOf(c, band, sensorKinds(SHIP.sensors, !!S.game!.ship.dark));
          // A ship running dark (Unknown) gives no class or tonnage of her own: those are what the sensors make of her,
          // about her size at Limited detail, her design and true tonnage at Full (Short range or nearer).
          const lines = sc.lines.filter((l) => !(known && !dark && (l.label === "Tonnage" || l.label === "Class")));
          return `<div class="cblock"><h3>Sensors</h3><p class="m">${sc.level === "None" ? "Nothing at this range." : `${sc.level} detail, from the ${SENSOR_NAME[sc.by!]}${S.game!.ship.dark ? " (radar and lidar passive while running dark)" : ""}.`}</p>
            ${lines.length ? `<dl>${lines.map((l) => `<dt>${esc(l.label)}</dt><dd>${esc(l.text)}</dd>`).join("")}</dl>` : ""}`;
        })()}
        ${known ? "" : `<p class="note">No transponder, and the sensors couldn't identify it (Average (8+) Electronics (sensors)). Hail her, or it may become clear closer in.</p>`}
        </div>${(() => { const ms = missionShipHtml(S.game!, c) + derelictHtml(S.game!, c, km); return ms ? `<div class="cblock">${ms}</div>` : ""; })()}
        ${inGame() ? `<div class="cblock"><h3>Chase</h3>${chaseHtml(S.game!, c)}</div>` : ""}<div class="cblock"><h3>Orders</h3>
        ${gunHail?.id === c.id ? `<p class="m">${esc(gunHail.text)}</p>` : ""}
        <p class="note">${band === "Medium" || band === "Long" || band === "Short" || band === "Close" || band === "Adjacent" ? "Within the turrets' working range." : "Beyond the turrets' working range (Medium to Long)."}</p>
        ${(() => {
          const why = attackBlocked(S.game!, c, km);
          const dis = why ? ` disabled title="${esc(why)}"` : "";
          // A rival searcher (missionplay.ts warnOffRival): warned or threatened off the search, once.
          const rv = rivalOf(S.game!, c.id)?.r.rival, warnable = !!rv && !rv.covered.some((k) => k <= -2);
          const warn = warnable ? `<div class="acts"><button type="button" class="act" data-warn="warn">Warn her off the search</button>
            <button type="button" class="act" data-warn="threaten">Threaten her</button></div>
            <p class="note">Warning her off: Persuade (INT or SOC), ${rv!.kind === "jumper" ? "Average (8+)" : "Difficult (10+)"}; if it works she leaves the search. Threatening her: Persuade (STR or SOC), Very Difficult (12+), so it seldom works${RIVAL_FIRES[rv!.kind] === null ? ", and a company ship won't fight over it" : `; if not, she opens fire on 2D ${RIVAL_FIRES[rv!.kind]}+, or ignores us`}${(() => { const o = outgunAt(S.game!, c, km); return o > 0 ? `. We outgun her two to one here: DM+1 to threaten her${RIVAL_FIRES[rv!.kind] === null ? "" : ", DM−1 on her roll to fire"}` : o < 0 ? `. She outguns us two to one here: DM−1 to threaten her${RIVAL_FIRES[rv!.kind] === null ? "" : ", DM+1 on her roll to fire"}` : ""; })()}. Either way, once: after that she won't hear another word.</p>`
            : rv?.covered.includes(-3) ? `<p class="note">She won't be warned off the search.</p>` : "";
          return `${warn}<div class="acts"><button type="button" class="act" data-hail="${esc(c.id)}">Hail</button>
            <button type="button" class="act" data-attack="demand"${dis}>Order her to heave to</button>
            <button type="button" class="act danger" data-attack="fire"${dis}>Open fire</button></div>
            ${why ? `<p class="note">${esc(why)}.</p>` : `<p class="note">Demanding: a merchant may heave to, or run. Opening fire without warning catches her unawares: she can take no actions in the first round. A patrol fights, and arrests; attacking a lawful ship is piracy. A ship running dark with no reason to may be a pirate, and fair game.</p>`}`;
        })()}</div>`;
    })() : `<p class="note">${inGame() ? "Click a ship on the plot, or in the list, for what is known of it." : "In Jump Space: nothing to see."}</p>`;
    const html = `<h2>Sensors</h2>
      ${atStation("gunnery")}
      ${hailHtml(S.game!)}
      <div class="${S.game!.ship.dark ? "event" : ""}"><p>Transponder: <b>${S.game!.ship.dark ? `<span class="loss">off, running dark</span>` : "on"}</b>
        <button type="button" class="small" id="transponder">${S.game!.ship.dark ? "Switch it on" : "Switch it off"}</button></p>
        <p class="note">${S.game!.ship.dark ? "Yellow alert. Nobody can name us from our transponder: a ship we attack can only describe us. No starport will clear a ship running dark to dock or land." : "Ships we attack, and anyone watching, know exactly who we are. Switched off, we run dark."}</p></div>
      ${lurkHtml()}
      ${fightResult ? `<div class="event"><p class="world"><b>${esc(fightResult.title)}</b></p>${fightResult.lines.map((l) => `<p>${esc(l)}</p>`).join("")}
        ${S.game!.ship.event ? `<p class="note">${esc(S.game!.ship.event.title)}: waiting at Piloting.</p>` : ""}<button type="button" class="small" id="fight-ok">OK</button></div>` : ""}
      ${detail}
      ${list.length ? `<h3>Ships within 300,000 km</h3><ol class="contacts">${list.map(({ c, km, known }) =>
        `<li data-contact="${esc(c.id)}" class="${c.id === id ? "on" : ""}">${known ? esc(c.name) : "<span class=\"loss\">Unidentified</span>"}${known && coverOf(S.game!, u, here, c) ? ` <span class="gain" title="Our letter of marque covers an attack on her">letter</span>` : ""} <span class="m" data-live="c-${esc(c.id)}">${rangeBand(km)}, ${kmText(km)}</span></li>`).join("")}</ol>` : ""}
      `;
    // Every couple of seconds only the ranges and bearing move: when nothing else has changed, just those figures
    // are written, in place, so buttons, tooltips and focus survive and a click mid-update isn't lost.
    // The lower strip: the picked ship's reading across the width, our weapons in a line beneath; with none picked, our
    // weapons in full.
    const low = pick ? `<div class="contact-strip">${detail}</div><p class="m weapons-line">${esc(weaponsLine(S.game!))}</p>`
      : lowerOnly ? `<p class="note">Click a ship in the list for what the sensors make of her.</p>` : weaponsStatusHtml(S.game!);
    if (writeLive(status, low, lowShape)) wireOrders(status);
    if (lowerOnly || !writeLive(side, html, sideShape)) return;
    wireOrders(side);
    for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-lurk]")) b.addEventListener("click", () => lieInWait(Number(b.dataset.lurk)));
    side.querySelector<HTMLButtonElement>("#lurk-stop")?.addEventListener("click", () => { writeGame(stopLurking(S.game!)); showSide(gunTarget); });
    side.querySelector<HTMLButtonElement>("#fight-ok")?.addEventListener("click", () => { fightResult = null; showSide(gunTarget); });
    side.querySelector<HTMLButtonElement>("#transponder")?.addEventListener("click", () => {
      const g = S.game!, dark = !g.ship.dark;
      writeGame({ ...g, ship: { ...g.ship, dark, log: [`${logDate(g)} ${dark ? "Transponder off: running dark." : "Transponder back on."}`, ...(g.ship.log ?? [])].slice(0, LOG_CAP) } });
      showSide(gunTarget);
    });
    for (const li of side.querySelectorAll<HTMLElement>("li[data-contact]")) li.addEventListener("click", () => { gunTarget = li.dataset.contact!; plot.select(gunTarget); showSide(gunTarget); });

  };
  const plot = mountRangePlot(view, () => inGame() ? relative().map(({ c, dx, dy, known }) => ({
    id: c.id, dx, dy, label: known ? c.name : "?",
    colour: contactColour(S.game!, u, here, c, known), first: missionContact(S.game!, c),
  })) : [], (id) => { gunTarget = id; showSide(id); });
  plot.select(gunTarget);
  let plotted = gunTarget;
  // The sheet first: the Belt tab's page (.belt-work) is filled by showSide, so it must be there to fill, or it stays
  // blank until the next refresh (the user's, 7 December 2026: the Belt screen blanking out and redrawing).
  showSheet();
  showSide(gunTarget);
  // The ranges change as ships move: the panel (and the traffic list, if shown) follows every couple of seconds.
  // A pick made elsewhere (a prize targeted as the fight ends, placeFinds) is marked on the plot too.
  const timer = setInterval(() => { if (plotted !== gunTarget) { plotted = gunTarget; plot.select(gunTarget); } showSide(gunTarget); if (gunSheet === "traffic") showSheet(); }, 2000);
  return () => {
    clearInterval(timer); plot.dispose();
    // Redrawn in place, the port's canvas is back in the new view by now; otherwise the station was left.
    queueMicrotask(() => { if (portUi && !portUi.el.isConnected) dropPort(); });
  };
}

// ---- Admin: the crew ------------------------------------------------

/** "2 ship shares, Cr10,000, Cr4,000 a year pension, TAS member, Blade, ..." */
function benefitText(m: CrewMember): string {
  const b = m.benefits;
  if (!b) return "none recorded";
  // Ship shares spent on a ship (pooled when it was paid off, sold or repossessed) are gone.
  const spent = S.game?.ship.spentShares?.[memberKey(m)] ?? 0;
  const left = S.game ? sharesLeft(S.game, m) : shareCount(m);
  const parts = [
    spent ? (left ? `${left} ship share${left === 1 ? "" : "s"} left` : "") : b.shipShares ? `${b.shipShares} ship share${b.shipShares === 1 ? "" : "s"}` : "",
    spent ? `${spent} ship share${spent === 1 ? "" : "s"} spent on a ship` : "",
    // A stake in the paid-off ship (funds.ts): paid out from the account on leaving.
    S.game?.ship.paidShares?.[memberKey(m)] ? `a stake of ${S.game.ship.paidShares[memberKey(m)]} share${S.game.ship.paidShares[memberKey(m)] === 1 ? "" : "s"} in this ship: Cr${(S.game.ship.paidShares[memberKey(m)]! * SHARE_CR).toLocaleString()} from the account on leaving` : "",
    b.cash ? `Cr${b.cash.toLocaleString()}` : "",
    b.pension ? `pension Cr${b.pension.toLocaleString()} a year` : "",
    b.tas ? "TAS member" : "",
    ...shipEquity(m).map((e) => e.shares && !spent ? `${e.text}: ${e.shares} ship share${e.shares === 1 ? "" : "s"}` : e.text), ...b.possessions,
  ].filter(Boolean);
  return parts.join(", ") || "none";
}

/** The whole Char-Gen record, folded away until wanted. */
function fullRecord(m: CrewMember): string {
  if (!m.sheet) return "";
  return `<details class="record"><summary>Full record</summary>
    <pre>${esc(m.sheet)}</pre>
    ${m.history?.length ? `<h4>History</h4><ol class="history">${m.history.map((h) => `<li><span class="m">${h.age}</span> ${esc(h.text)}</li>`).join("")}</ol>` : ""}
  </details>`;
}

/** The Admin tab shown: kept while the station is redrawn or revisited. */
type OfficeTab = "accounts" | "crew" | "law" | "log" | "help";
/** Where the Help page was read to, kept while other tabs and stations are shown, so it opens there again. */
let helpScroll = 0;
let officeTab: OfficeTab = "accounts";

/**
 * Admin's Law tab (the user's layout, 2026-12-02): our name as pirates, the record each power keeps on the ship, the
 * letters of marque and prizes (moved from Broker), and the corsair bases known, nearest first; landed at one, its
 * forger, who doctors our record with the power whose space it is in (contraband.ts doctorAtBase).
 */
function lawSection(g: GameState, u: Universe, here: World): string {
  const today = dayOf(g.date), live = (d: string) => dayOf(d) >= today;
  const dm = nameDM(g);
  const nameHtml = g.ship.pirateName
    ? `<p>Our name: <b class="${dm < 0 ? "gain" : dm > 0 ? "loss" : ""}">${esc(nameText(g))}</b> <span class="m">DM${dm < 0 ? "−" : "+"}${Math.abs(dm)} on a power's response to an attack of ours; it fades a point every 90 days</span></p>`
    : `<p>We have made no name as pirates.</p>`;
  // Each power's record, as it stands today (law.ts lawNow): only those with something on it.
  const powersHtml = lawIds(g).map((id) => {
    const l = lawNow(g, id), rows: string[] = [];
    const row = (k: string, v: string) => rows.push(`<dt>${k}</dt><dd>${v}</dd>`);
    if (l.warning) row("Warning", `<span class="loss">until ${l.warning.until}, for ${esc(l.warning.why)}</span> <span class="m">${esc(piracySeverity(violenceOf(circumstanceOf(g, id, l.warning.id ?? l.warning.why) ?? l.warning.violence)).name)}${l.warning.marque ? "; under a letter of marque" : ""}. Its ports, naval bases and patrols arrest us</span>`);
    if (l.advisory) row("Advisory", `DM+${l.advisory.dm} to their customs searches, until ${l.advisory.until}`);
    if (l.wanted) row("Extradition", `${esc(l.wanted.where)}'s request, to the worlds within ${l.wanted.parsecs} parsecs, until ${l.wanted.until}${l.wanted.bounty ? `; a Cr${l.wanted.bounty.toLocaleString()} bounty` : ""}${l.wanted.agents ? `; ${l.wanted.agents} agent${l.wanted.agents === 1 ? "" : "s"}${l.wanted.taskForce ? " (a task force)" : ""}` : ""}${l.warning ? "" : ` <span class="m">lapsed: it stands only while the Warning does</span>`}`);
    if (l.hunters?.length) row("Hunters", l.hunters.map((h) => `${h.tons.toLocaleString()} t searching from ${esc(h.where)}, until ${h.until}`).join("<br>"));
    row("PRI", `${l.pri} <span class="m">the Piracy Response Indicator, added to their response to each attack; it drops by 1 every 2D weeks without one</span>`);
    if (l.beaten) {
      const tons = (l.hunters ?? []).reduce((t, h) => t + h.tons, 0), b = l.beaten;
      const tier = Math.max(b >= 5 ? 3 : b >= 3 ? 2 : b >= 1 ? 1 : 0, tons >= 3000 ? 2 : tons >= 1000 ? 1 : 0);
      const falls = beatenFalls(g, id);
      row("Ships beaten", `${b} of theirs${falls ? `, falls to ${b - 1} about ${falls}` : ""}${tier ? ` <span class="m">they send heavier ships now: ${esc(LAW_TIERS[tier - 1]!.map((s) => s.name).join(", "))}</span>` : ""} <span class="m">it falls by 1 every 2D months without another of theirs beaten</span>`);
    }
    if (l.lastAttack) row("Last attack", `${l.lastAttack.date}, at ${esc(u.byHex.get(l.lastAttack.at)?.name ?? l.lastAttack.at)}`);
    // The offences on record (law.ts), each marked if a mission's: a pardon wipes the record only if all are.
    if (l.offences?.length) row("Offences", l.offences.map((o) => `${esc(o.why)} <span class="m">until ${o.until}${o.mission ? `; <span class="mission-note">a mission's (${esc(g.ship.patrons?.find((p) => p.id === o.mission)?.who ?? "a patron")})</span>` : ""}</span>`).join("<br>"));
    if (l.pardons?.length) row("Pardons", l.pardons.map((x) => `<span class="gain">${x.date}, from ${esc(x.who)}</span>${x.wiped.length ? ` <span class="m">wiped: ${esc(x.wiped.join(", "))}</span>` : ""}`).join("<br>"));
    const anything = l.warning || l.advisory || l.wanted || l.hunters?.length || l.pri || l.beaten || l.pardons?.length;
    return anything ? `<h4>${esc((l.name ?? id).replace(/^the /, "The "))}</h4><dl>${rows.join("")}</dl>` : "";
  }).join("");
  // At ports: a case waiting, arrangements with the police, exiles.
  const arranged = Object.entries(g.ship.arranged ?? {}).filter(([, until]) => live(until))
    .map(([at, until]) => `<li>The port police at ${esc(u.byHex.get(at)?.name ?? at)} wave us through until ${until}.</li>`);
  const exiled = (g.ship.exiled ?? []).map((at) => `<li>Exiled from ${esc(u.byHex.get(at)?.name ?? at)}: its traffic control turns us away.</li>`);
  const court = g.ship.court ? [`<li class="loss">A case waits before ${esc(g.ship.court.where)}'s court: ${esc(g.ship.court.what)}.</li>`] : [];
  // Safe conduct while an official patron's contract runs (missions.ts safeConductAt).
  const safe = (g.ship.patrons ?? []).filter((p) => p.taken && !p.done && p.mission.official)
    .map((p) => `<li class="gain">Safe conduct at ${p.station ? `the ${p.station} base at ` : ""}${esc(p.where)} while ${esc(p.who)}'s contract runs: no arrest, no check, no search.</li>`);
  const ports = [...court, ...safe, ...arranged, ...exiled];
  // Corsair bases known: found by a scan, or a rumour of one (which may be false), nearest first.
  const found = g.ship.corsairs ?? [];
  const rumoured = (g.ship.rumours ?? []).filter((r) => r.kind === "base" && !found.some((f) => f.at === r.about));
  const searched = (at: string) => baseRumourDisproved(g, u, at);
  const bases = [
    ...found.map((f) => ({ at: f.at, text: `on ${esc(f.name)}`, note: `found ${f.date}` })),
    ...rumoured.map((r) => searched(r.about)
      ? { at: r.about, text: "searched: none found", note: `a rumour heard at ${esc(r.where)}, ${r.heard}: every world and moon scanned, and no base` }
      : { at: r.about, text: "somewhere in the system", note: `a rumour heard at ${esc(r.where)}, ${r.heard}: unconfirmed` }),
  ].map((x) => { const w = u.byHex.get(x.at); return { ...x, w, pc: w ? parsecs(here, w) : 99 }; }).sort((a, b) => a.pc - b.pc);
  const basesHtml = bases.length
    ? `<table class="trade"><tr><th>System</th><th>Where</th><th class="num">Parsecs</th></tr>${bases.map((x) => `<tr><td>${esc(x.w?.name ?? x.at)}<span class="m">${esc(x.w ? authorityOf(x.w, u).name : "")}</span></td><td>${x.text}<span class="m">${x.note}</span></td><td class="num">${x.pc === 0 ? "here" : x.pc}</td></tr>`).join("")}</table>`
    : `<p class="note">None known. A Detailed Scan of a world finds one hidden there (Effect 4+), and rumours tell of others.</p>`;
  // Landed at one: its forger.
  let forger = "";
  if (atCorsairBase(g)) {
    const d = baseDoctoring(g, here), busy = (g.ship.busy?.tasks ?? []).some((x) => x.label === DOCTORING);
    const why = !d ? null : busy ? "Already dealing with an official" : d.cost > g.ship.credits ? `The account has Cr${g.ship.credits.toLocaleString()}` : null;
    forger = `<h3>The base's forger</h3>${d ? `<p>For Cr${d.cost.toLocaleString()}, ${esc(d.clears.join("; "))} can go missing from ${esc(possessive(d.auth.name))} records.</p>
      <p><button type="button" class="act" id="law-basedoctor" ${why ? `disabled title="${esc(why)}"` : ""}>Have our record with ${esc(d.auth.name)} doctored · Cr${d.cost.toLocaleString()}</button>
      <span class="m">certain, 1D days; only ${esc(possessive(d.auth.name))}, whose space this is; the PRI stays</span></p>`
      : `<p class="note">${esc(authorityOf(here, u).name.replace(/^the /, "The "))}, whose space this is, has nothing on us to doctor.</p>`}`;
  }
  // Prizes waiting to be handed in come first: at the foot of the column the button was missed (the user's, 15 December 2026).
  const prizesHtml = prizesSection(g, u, here), first = (g.ship.prizes ?? []).length > 0;
  return `${first ? prizesHtml.replace("<h3>", '<h3 class="top">') : ""}<h3${first ? "" : ' class="top"'}>Pirate rating</h3>${nameHtml}
    <h3>The powers</h3>${powersHtml || `<p class="note">No power has anything on us.</p>`}
    ${ports.length ? `<h3>At ports</h3><ul>${ports.join("")}</ul>` : ""}
    ${marqueSection(g).replace('<h3 class="top">', "<h3>")}${first ? "" : prizesHtml}
    <h3>Corsair bases</h3>${basesHtml}${forger}
    <details class="why how"><summary>How this works</summary><p class="note">Each power keeps its own record on the ship (the Drinaxian Companion pp70-73, and house rules), and the record stays with the ship if she is laid up. The Warning is what gets us arrested; an extradition request reaches other powers' ports only while it stands. A starport official, found through the black market, can doctor one entry off the local power's lists, for a price and a check. A corsair base pays no heed to any of it, and its forger reworks the record with the power whose space it is in: the Warning, the Advisory, the extradition request and the hunters, for five times a starport official's price, with no check.</p></details>`;
}

/** The Law tab's buttons: the prize court, the corsair base's forger. */
function wireLaw(b: HTMLElement, u: Universe, here: World): void {
  b.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-prizecourt], #law-basedoctor");
    if (!el || (el as HTMLButtonElement).disabled) return;
    try {
      if (el.id === "law-basedoctor") writeGame(doctorAtBase(S.game!, here));
      else if (el.dataset.prizecourt) handInPrize(u, here, el.dataset.prizecourt);
    } catch (err) { showMessage(errText(err)); }
  });
}

/** Hands in a prize here (marque.ts): the Law tab's button and Piloting's. Throws where she can't be. */
function handInPrize(u: Universe, here: World, id: string): void {
  const r = condemnPrize(S.game!, here, S.crew, id, prizeCargoValue(S.game!, u, here));
  S.crew = r.crew;
  writeCrew(S.game!.ship.crewSeed, S.crew);
  writeGame(r.g);
}

/** How long crew let go stay at the port looking for a berth, to be hired back (house rule): four weeks. */
const FORMER_DAYS = 28;

/** Whether the hiring screen's Ask round block is open: folded to start with (the user's, 11 December 2026). */
let askRoundOpen = false;

/** The Ship's log tab's search and how many archived entries are shown (logarchive.ts). */
let logQuery = "", logOlder = 0, logFill = 0;

/** The Ship's log tab's entries: the newest, matching any search, then the archive's (fetched, so filled in after). */
function fillLog(b: HTMLElement, g: GameState): void {
  const box = b.querySelector<HTMLElement>("#logbody");
  if (!box) return;
  const q = logQuery.trim().toLowerCase(), seed = g.ship.crewSeed, archived = g.ship.logArchived ?? 0;
  const recent = (g.ship.log ?? []).filter((l) => !q || l.toLowerCase().includes(q));
  const list = (lines: string[]) => `<ol class="log full">${lines.map((l) => logLine(l, esc)).join("")}</ol>`;
  box.innerHTML = (recent.length ? list(recent) : `<p class="note">${q ? "Nothing in the newest entries matches." : "Nothing logged yet."}</p>`)
    + (archived ? `<div id="logarch"></div>` : "");
  const arch = box.querySelector<HTMLElement>("#logarch");
  if (!arch) return;
  const mine = ++logFill;
  const more = (shown: number) => (shown < archived
    ? `<p><button type="button" class="small" id="logolder">Show older entries</button> <span class="m">${(archived - shown).toLocaleString()} more archived</span></p>` : "");
  const wire = () => arch.querySelector("#logolder")?.addEventListener("click", () => { logOlder += LOG_KEEP; fillLog(b, g); });
  if (q) {
    arch.innerHTML = `<p class="note">Searching the archive…</p>`;
    void searchArchive(seed, q).then((hits) => {
      if (mine !== logFill) return;
      arch.innerHTML = `<h4>Archived</h4>${hits.length ? list(hits) : `<p class="note">Nothing archived matches.</p>`}`;
    });
  } else if (logOlder) {
    void archivedLog(seed, 0, logOlder).then((r) => {
      if (mine !== logFill) return;
      arch.innerHTML = `<h4>Archived</h4>${list(r.lines)}${more(r.lines.length)}`;
      wire();
    });
  } else { arch.innerHTML = more(0); wire(); }
}

function office(): () => void {
  const g = S.game!;
  const lawHere = S.universe ? hereOf(S.universe, g) : null;
  const pay = S.crew.reduce((s, m) => s + m.salary, 0);
  const shares = S.crew.reduce((s, m) => s + sharesLeft(g, m), 0);
  const settings = readSettings();
  // Crew avatars (Settings): pictures in the crew list and record, or none.
  const avatars = settings.showAvatars;
  /** "paid in Cr10,000, now worth Cr11,200; 2 ship shares" */
  const holdingText = (m: CrewMember) => {
    const h = holdingOf(g, m);
    if (!h) return "";
    return [h.units ? `paid in Cr${h.paidIn.toLocaleString()}, now worth Cr${worth(g, h).toLocaleString()}` : "",
      h.shares ? `${h.shares} ship share${h.shares === 1 ? "" : "s"}` : ""].filter(Boolean).join("; ");
  };
  // Hiring needs a port: docked at the highport or down at a starport.
  const atPort = atStarport(g.ship.loc);
  /** Letting a member go (or replacing them in their only role): a port, and their stake in the ship paid out (funds.ts). */
  const goOnly = (m: CrewMember, leaves: boolean) => (leaves && !canLeave(g, m) ? `disabled title="${esc(cantGo(g, m))}"` : portOnly);
  // The tooltip only: written under every Hire, Replace and Let go it cluttered the list (showWhyNot skips data-quiet).
  const portOnly = atPort ? "" : "disabled data-quiet title=\"Only at a starport: docked at the highport or landed\"";
  const extraRoles = g.ship.extraRoles ?? [];
  const roster = rosterOf(S.crew, extraRoles);
  const spareSet = new Set(roster.spare);
  // The marines on duty, ready to board or repel boarders, a shield by their name; one at a gun, the shield greyed
  // (the user's, 11 December 2026). With none on duty, a defender takes DM-2 (Core p175).
  const choiceNow = readShipChoice(), gunsNow = playerShip(choiceNow.design, choiceNow.name, S.crew, { hullLost: hullLost(g), faults: g.ship.faults ?? [], software: runningSoftware(g) }).crew.gunners;
  const atGuns = gunsNow.filter((h) => !!h).map((h) => h!.name), aboardNow = S.crew.filter((m) => !m.away);
  const onDuty = new Set(marinesOnDuty(aboardNow, atGuns).map((m) => m.name));
  const marinesAboard = aboardNow.filter((m) => rolesOf(m).includes("marine")).length;
  const marineMark = (m: CrewMember, post: string) => post !== "marine" || m.away ? ""
    : onDuty.has(m.name) ? ` <span class="duty" title="On duty: ready to board or repel boarders">\u26E8</span>`
    : ` <span class="duty off" title="At a gun: not on duty as a marine">\u26E8</span>`;
  /**
   * Who to put in a role: blank to start with, then everyone who could take it, with their skill for it. On a
   * filled role, Assign with blank takes the holder off it; on a vacant one, Assign waits for someone to be picked.
   */
  // Who can be put in role k: everyone but those already filling a role of this kind. Someone who holds it but fills
  // none (crew with no role, left over from another ship with more of their trade) is offered: they take the holder's
  // place. The list is filled when the menu is opened (crewOptions), not drawn for every role: with 800 aboard that was
  // 650,000 options, and Admin took many seconds to open.
  const crewOptions = (k: number) => {
    const s = roster.slots[k]!;
    const filling = new Set(roster.slots.filter((x) => x.post === s.post && x.member !== null).map((x) => x.member));
    return S.crew.map((m, i) => ({ m, i })).filter(({ i }) => !filling.has(i))
      .map(({ m, i }) => {
        // The skill, the post's characteristic DM, and the two together, as a check for the post would have them.
        // Untrained, -3 softened by Jack-of-all-Trades (skills.ts untrainedDM).
        const lv = levelFor(m, s.post), st = postStatOf(m, s.post), d = m.dm[st] ?? 0, un = untrainedDM(m), total = (lv < 0 ? un : lv) + d;
        const sign = (n: number) => `${n < 0 ? "−" : "+"}${Math.abs(n)}`;
        return `<option value="${i}">${esc(m.name)} (${lv < 0 ? `untrained${jackOf(m) ? `, Jack-of-all-Trades ${jackOf(m)}` : ""} ${sign(un)}` : `skill ${lv}`}, ${st} ${sign(d)}: ${sign(total)})</option>`;
      }).join("");
  };
  const crewChoice = (k: number) => {
    const s = roster.slots[k]!;
    const filled = s.member !== null;
    return `<select class="assign" data-slotpick="${k}" data-filled="${filled ? 1 : ""}"><option value="" selected>${filled ? "Nobody" : "Choose…"}</option></select><button type="button" class="small" data-slotassign="${k}" ${filled ? `title="Blank takes ${esc(S.crew[s.member!]!.name)} off this role"` : `disabled title="Pick someone first"`}>Assign</button>`;
  };
  const roleCell = (s: (typeof roster.slots)[number]) => `${esc(s.postName)}${s.locked ? ` <span class="m lock" title="The ship design's own role: it can't be removed">&#x1F512;</span>` : ""}`;
  const ps = payState(g, pay);
  const payHtml = ps.months
    ? `<p class="pay due">Pay due${ps.days < 0 ? ` since ${ps.due} (${-ps.days} day${ps.days === -1 ? "" : "s"} overdue)` : " today"}: <b>${owedText(ps)}</b>
        <button type="button" class="act" id="paycrew" ${ps.canPay ? "" : "disabled"}>Pay the crew</button></p>
       ${ps.canPay ? "" : `<p class="note">The account is Cr${(ps.owed - g.ship.credits).toLocaleString()} short.</p>`}
       <p class="loss">The crew are unhappy: DM−${Math.min(2, ps.months)} on every check they make for the ship${ps.months >= 2 ? `, and arriving at a starport each may walk off (2D + ${ps.months} months owed, 12+)` : ""}.</p>`
    : `<p class="pay">Next pay day ${ps.due}, in ${ps.days} day${ps.days === 1 ? "" : "s"}: Cr${pay.toLocaleString()}.</p>`;
  // Three tabs: the accounts, the crew, and the ship's log (newest first).
  const tab = (id: OfficeTab, label: string) => `<button type="button" data-otab="${id}" class="${officeTab === id ? "on" : ""}">${label}</button>`;
  const shown = (id: OfficeTab) => (officeTab === id ? "" : " hidden");
  const b = body(`<nav class="subtabs">${tab("accounts", "Accounts")}${tab("crew", "Crew")}${tab("law", "Law")}${tab("log", "Ship's log")}${tab("help", "Help")}</nav>
    <div class="otab" data-otab-panel="accounts"${shown("accounts")}>
    <h3 class="top">Account</h3>
    ${ledgerHtml(g)}
    <p class="funds"><input type="text" inputmode="numeric" class="money" id="fundsamt" placeholder="0" aria-label="Credits to pay in or take out">
      <button type="button" class="small" id="deposit">Deposit</button>
      <button type="button" class="small" id="withdraw" ${g.ship.credits > 0 ? "" : "disabled"}>Withdraw</button>
      <span class="m">payments and expenses outside the game's own</span></p>
    ${booksHtml(g)}
    ${shipsHtml(g)}
    <h3>Mortgage</h3>
    ${mortgageHtml(g)}
    <h3>Salaries</h3>
    ${payHtml}
    <p class="note">Salaries fall due every four weeks. Automatic payment is ${readSettings().autoPaySalaries ? "on" : "off"} (Settings).</p>
    <h3>Ship shares and pooled funds</h3>
    <p>${(() => {
      // Paid off, the shares pooled into her are spent: they became their owners' stake in her (funds.ts spendShares).
      const pooledNow = crewPooledShares(g);
      if (!mortgageState(g).paidOff) return `The crew mustered out with <b>${shares}</b> ship share${shares === 1 ? "" : "s"} between them.
        ${settings.poolShipShares ? `<b>${pooledNow}</b> are pooled into the ship, counting against its mortgage while their owners are aboard. A ship someone owns a part of counts as shares: its price times the part paid off, a share to each MCr1.` : "They keep them: pooling ship shares is off."}`;
      const stake = S.crew.reduce((s, m) => s + stakeOf(g, m), 0);
      return `The ship is paid off. ${stake ? `<b>${stake}</b> ship share${stake === 1 ? " was" : "s were"} spent on her: ${stake === 1 ? "its owner's" : "their owners'"} stake in the ship, paid out at Cr${SHARE_CR.toLocaleString()} a share from the account when ${stake === 1 ? "they leave" : "each leaves"}.` : "No ship shares were spent on her."}
        ${shares ? `The crew hold <b>${shares}</b> more ship share${shares === 1 ? "" : "s"} of their own${settings.poolShipShares && pooledNow ? `, ${pooledNow} of them pooled towards the next ship` : ""}.` : ""}`;
    })()}
      ${g.ship.extraShares ? `The ship also counts <b>${g.ship.extraShares.toLocaleString()}</b> additional share${g.ship.extraShares === 1 ? "" : "s"} (Settings), <b>${pooledShares(g).toLocaleString()}</b> in all.` : ""}</p>
    <p>${settings.poolCredits ? `The crew's mustering-out cash bought them <b>${Math.round(crewPart(g) * 100)}%</b> of the ship's account (a unit is worth Cr${unitValue(g).toFixed(2)}). Each takes their part of the account with them when they leave, profit or loss.` : "The crew keep their mustering-out cash: pooling credits is off."}</p>
    </div>
    <div class="otab" data-otab-panel="crew"${shown("crew")}>
    <h3 class="top">Crew <button type="button" class="small" id="assess-skills">Assess skills</button> ${(() => { const n = S.crew.filter((m) => termsDue(m, g.date) > 0).length; return `<button type="button" class="small${n ? " due" : ""}" id="ageing" title="Terms aboard ended, with their skills and the Ageing table">Ageing${n ? ` (${n} due)` : ""}</button>`; })()} <button type="button" class="small" data-app="chargen">Open CharGen</button></h3>
    <table class="crew"><tr><th>Post</th><th>Name</th><th>Species</th><th class="num">Age</th><th>UPP</th><th class="num">Post skill</th><th class="num">Cr / 4 weeks</th><th></th></tr>
      ${roster.slots.map((s, k) => {
        const remove = s.locked ? "" : `<button type="button" class="small" data-removerole="${s.extra}" title="Remove this added role">Remove role</button>`;
        if (s.member === null) {
          return `<tr class="vacant"><td>${roleCell(s)}</td><td colspan="5"><i>Vacant</i></td><td></td>
            <td class="num"><div class="crew-acts">${crewChoice(k)}<button type="button" class="small" data-fill="${k}" ${portOnly}>Hire</button>${remove}</div></td></tr>`;
        }
        const i = s.member, m = S.crew[i]!, lv = levelFor(m, s.post);
        // The design's crew list expects a person to each of its roles: a gentle warning when one fills several.
        const lockedHeld = roster.slots.filter((y) => y.locked && y.member === i).length;
        const warn = s.locked && lockedHeld > 1 ? ` <span class="soon" title="${esc(m.name)} fills ${lockedHeld} of the ${esc(SHIP.type)} design's own roles; the crew rules expect one person to each">⚠ ${lockedHeld} design roles</span>` : "";
        const others = rolesOf(m).length > 1 ? `<span class="m">also ${esc(rolesOf(m).filter((x) => x !== s.post).map((x) => roster.slots.find((y) => y.post === x)?.postName ?? x).join(", "))}</span>` : "";
        // The dead (crew.ts dead): a skull, their details greyed and their UPP all zeros; Replace and Assign still work.
        const skull = m.dead ? `<span class="skull" title="Dead since ${esc(m.dead)}">&#x2620;</span> ` : "";
        return `<tr data-i="${i}" data-post="${s.post}"${m.dead ? ` class="dead"` : ""}><td>${roleCell(s)}</td><td class="who">${avatars ? `<img class="face" data-face="${i}" alt="">` : ""}${skull}${esc(m.name)}${marineMark(m, s.post)}${warn}${others}${woundText(m)}${awayText(m)}</td><td>${esc(m.species)}</td><td class="num">${ageNow(m, g.date)}</td>
          <td><span class="uwp">${m.dead ? "000000" : m.upp}</span></td><td class="num" title="${(() => { const st = postStatOf(m, s.post), sc = statScore(m, st), d = m.dm[st] ?? 0;
            return `${st}${sc !== null ? ` ${sc}` : ""}, DM ${d >= 0 ? "+" : "−"}${Math.abs(d)}${lv >= 0 ? `: ${lv + d >= 0 ? "+" : "−"}${Math.abs(lv + d)} in all` : ""}`; })()}">${lv < 0 ? "untrained" : lv}${postStat(m, s.post) ? ` <span class="m">${postStat(m, s.post)}</span>` : ""}</td><td class="num">${s.post === m.post ? m.salary.toLocaleString() : ""}</td>
          <td class="num"><div class="crew-acts">${crewChoice(k)}<button type="button" class="small" data-replace="${k}" ${m.dead ? portOnly : goOnly(m, rolesOf(m).length <= 1)}>Replace</button>${remove}</div></td></tr>`;
      }).join("")}
      ${roster.spare.length ? `<tr><td colspan="8" class="spare-head">No role: assign them to one above, or let them go at a starport</td></tr>` : ""}
      ${roster.spare.map((i) => {
        const m = S.crew[i]!;
        return `<tr data-i="${i}" class="spare${m.dead ? " dead" : ""}"><td><i>${m.post ? `was ${esc(m.postName)}` : "No role"}</i></td><td class="who">${avatars ? `<img class="face" data-face="${i}" alt="">` : ""}${m.dead ? `<span class="skull" title="Dead since ${esc(m.dead)}">&#x2620;</span> ` : ""}${esc(m.name)}${woundText(m)}${awayText(m)}</td><td>${esc(m.species)}</td><td class="num">${ageNow(m, g.date)}</td>
          <td><span class="uwp">${m.dead ? "000000" : m.upp}</span></td><td class="num"></td><td class="num">${m.salary.toLocaleString()}</td>
          <td class="num"><button type="button" class="small" data-letgo="${i}" ${m.dead ? portOnly : goOnly(m, true)}>${m.dead ? "Remove" : "Let go"}</button></td></tr>`;
      }).join("")}
      <tr><td colspan="6"><b>Payroll</b></td><td class="num"><b>${pay.toLocaleString()}</b></td><td></td></tr></table>
    ${marinesAboard && !onDuty.size ? `<p class="m">No marines on duty: every one is at a gun, so if we are boarded it is at DM−2.</p>` : ""}
    <p><select id="addrole">${standardRoles().map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("")}</select>
      <button type="button" class="small" id="addrolebtn">Add a role</button>
      ${SHIP.armed ? `<button type="button" class="small" id="gunnersbtn" title="Sensors' Local tab: each mount and the gunner on it">Gunners</button>` : ""}</p>
    <h3>Who sits where</h3>
    ${(() => {
      const seats = seatsFor(S.crew);
      const at = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
      // The spare consoles of the bridge the ship has now, and any taken on another bridge (so they can be cleared).
      const spareNames = SPARE_SEATS[bridgeOf(SHIP, readSettings().bridge)];
      const spares: { seat: SeatId; label: string }[] = spareNames.map((label, n) => ({ seat: `spare${n}` as SeatId, label }));
      for (const m of S.crew) {
        if (m.seat?.startsWith("spare") && !spares.some((x) => x.seat === m.seat)) spares.push({ seat: m.seat, label: "Spare console, not on this bridge" });
      }
      const row = (seat: SeatId, label: string, spare: boolean) => {
        const i = seats[seat], chosen = S.crew.findIndex((m) => m.seat === seat);
        // At a spare, the work is the sitter's own role's.
        const work = (m: CrewMember) => { const st = spare ? roleStation(m) : (seat as StationId); return st ? at(rollFor(m, st)) : "no role"; };
        const auto = spare ? "Nobody" : `Automatic${chosen < 0 && i !== undefined ? `: ${esc(S.crew[i]!.name)}` : chosen < 0 ? ": nobody" : ""}`;
        const opts = [`<option value="auto"${chosen < 0 ? " selected" : ""}>${auto}</option>`,
          ...S.crew.map((m, k) => `<option value="${k}"${chosen === k ? " selected" : ""}>${esc(m.name)}, ${esc(rolesText(m) || "no role")} (${spare ? `as ${esc(roleStation(m) ? station(roleStation(m)!).label : "nothing")}, ` : ""}${work(m)})</option>`)];
        const as = spare && i !== undefined ? roleStation(S.crew[i]!) : null;
        return `<tr><td>${esc(label)}${as ? `<span class="m">working as ${esc(station(as).label)}</span>` : ""}</td><td><select data-seat="${seat}">${opts.join("")}</select></td><td class="num">${i === undefined ? "" : work(S.crew[i]!)}</td></tr>`;
      };
      return `<table class="crew seats"><tr><th>Console</th><th>Sits there</th><th class="num">At its work</th></tr>
        ${FILL_ORDER.map((st) => row(st, station(st).label, false)).join("")}
        ${spares.map((x) => row(x.seat, x.label, true)).join("")}</table>`;
    })()}
    <details class="why how"><summary>How this works</summary><p class="note">Automatic puts the best of a console's own post at it, among those not sat elsewhere. Sensors, with no sensor operator aboard, goes to the best free hand trained in Electronics (sensors) who has no console of their own, and only then to a gunner or a marine. Broker, with no steward, administrator, officer or captain free, goes to the best free hand trained in Broker who isn't a gunner, a marine or someone the Admin console takes. A spare console is empty until someone is put at it, and then works as the console for their role (a second pilot's is a Piloting console): its screen lights, the station's badge goes on the chair, and clicking it opens the station. Anyone can be put at any console. Seating is for show: the checks (the jump plot, the jump drive, docking and landing, the duties in a fight) are made by the best of each post's holders, else the best aboard, wherever they sit. "At its work" is the console's skill plus the characteristic DM that goes with it (untrained is −3): Pilot and DEX, Astrogation and EDU, Engineer (j-drive) and EDU, Electronics (sensors) and INT, Broker and EDU or SOC, Admin and EDU.</p>
    <p class="note">The ${esc(SHIP.type)} design's own roles are locked (&#x1F512;). Roles can be added from the standard list, and removed again. One crew member can fill several roles, each a different one (a pilot who is also the astrogator); a combined role such as Pilot/Astrogator needs both skills in one person. Hiring is always into a role; someone whose role goes to another, or whose added role is removed, stays aboard with no role until assigned again or let go. Pay follows their main role.</p></details>
    <p class="note">Rolled by Traveller-Char-Gen: full lifepath characters for the posts the ${esc(SHIP.type)} design calls for. Click a crew member for their record. ${atPort ? "" : "Crew can be replaced only at a starport."}</p>
    </div>
    <div class="otab" data-otab-panel="law"${shown("law")}>${lawHere ? lawSection(g, S.universe!, lawHere) : `<p class="note">The galaxy isn't loaded yet.</p>`}</div>
    <div class="otab" data-otab-panel="log"${shown("log")}>
    <h3 class="top">Ship's log</h3>
    <p><input type="search" id="logq" placeholder="Search the whole log" value="${esc(logQuery)}" autocomplete="off"></p>
    <div id="logbody"></div>
    <p class="note">Most recent first. The newest ${LOG_KEEP} entries are kept with the game; older ones are archived (${(g.ship.logArchived ?? 0).toLocaleString()} so far), to page back through or search.</p>
    </div>
    <div class="otab" data-otab-panel="help"${shown("help")}>${helpHtml()}</div>`);
  // The ship's log: the newest kept with the game, the archive (logarchive.ts) paged back through or searched.
  fillLog(b, g);
  b.querySelector<HTMLInputElement>("#logq")?.addEventListener("input", (e) => {
    logQuery = (e.target as HTMLInputElement).value;
    logOlder = 0;
    fillLog(b, g);
  });
  // Who sits where: putting someone at a console moves them from any other; Automatic hands it back to the game.
  for (const sel of b.querySelectorAll<HTMLSelectElement>("select[data-seat]")) {
    sel.addEventListener("change", () => {
      const st = sel.dataset.seat as SeatId, k = sel.value === "auto" ? -1 : Number(sel.value);
      S.crew = S.crew.map((m, j) => {
        if (j === k) return { ...m, seat: st };
        if (m.seat === st) { const { seat: _gone, ...rest } = m; return rest; }
        return m;
      });
      writeCrew(g.ship.crewSeed, S.crew);
      show("office");
    });
  }
  // Switching tabs just shows another part of the page, and is remembered.
  for (const t of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-otab]")) {
    t.addEventListener("click", () => {
      officeTab = t.dataset.otab as OfficeTab;
      for (const x of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-otab]")) x.classList.toggle("on", x === t);
      for (const panel of b.querySelectorAll<HTMLElement>("[data-otab-panel]")) panel.hidden = panel.dataset.otabPanel !== officeTab;
      // Help opens where it was left; the other tabs at their tops.
      b.scrollTop = officeTab === "help" ? helpScroll : 0;
      sideForTab();
    });
  }
  const side = sidePanel("Admin", `<p class="note">Select a crew member.</p>`);
  // Admin's side panel is wider: a crew member's record and the applicants need the room.
  content.classList.add("wide-side");
  /** Skills as chips, the post's own first and marked, with the characteristic DM that goes with them. */
  const skillsHtml = (m: CrewMember, postId: string) => {
    const stat = postStat(m, postId);
    // Hovering a skill shows the characteristic paired with it, its score and DM, and the two together.
    const tip = (c: ReturnType<typeof skillChips>[number]) => {
      const ss = skillStatOf(m, c.name, c.spec, c.post, postId), st = ss?.stat;
      if (!st) return /^Jack/.test(c.name) ? "Never rolled on its own: it softens the penalty for untrained checks" : "No usual characteristic: the check decides";
      const imp = c.level >= 0 && augmentedSkill(m as CrewMember) === c.name ? 1 : 0, score = statScore(m, st), d = m.dm[st] ?? 0, sum = c.level + d + imp;
      const sign = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}`;
      return `${st}${score !== null ? ` ${score}` : ""}, DM ${sign(d)}: ${c.text.replace(/ -?\d+$/, "")}${imp ? ", Skill Augmentation +1" : ""} ${sign(sum)} in all${ss!.fallback ? " (the role's characteristic: the book gives the skill none)" : ""}`;
    };
    return `<p class="chips">${skillChips(m, postId).map((c) =>
      `<span class="chip${c.post ? " post" : ""}" title="${esc(tip(c))}">${esc(c.text)}${c.post && stat ? ` <span class="dm">${stat}</span>` : ""}</span>`).join("")}</p>`;
  };
  /** A crew member's record; the skills highlighted are those of the role they were picked in (else their main one). */
  const showMember = (m: CrewMember, role = m.post) => {
    ageingDone = null;
    // The dead (crew.ts dead): greyed, a skull, their UPP all zeros; Replace and Assign are on the crew list.
    side.innerHTML = `<h2>Admin</h2>
      ${m.dead ? `<p class="loss"><span class="skull">&#x2620;</span> Dead since ${esc(m.dead)}. Replace them from the crew list, or remove them at a starport.</p>` : ""}
      <div class="${m.dead ? "dead-card " : ""}who-head${avatars ? "" : " no-pic"}">
        ${avatars ? `<img class="portrait" alt="${esc(m.name)}">` : ""}
        <div>
          <p class="world"><b>${esc(m.name)}</b> <span class="uwp">${m.dead ? "000000" : m.upp}</span></p>
          <p class="where">${esc(rolesText(m))}<br>${esc(m.species)} · ${esc(m.gender)} · age ${ageNow(m, S.game!.date)}</p>
          <dl><dt>Salary</dt><dd>Cr${m.salary.toLocaleString()} every four weeks</dd>
            ${m.joined && S.crew.includes(m) ? `<dt>Aboard</dt><dd>${aboardText(m.joined, S.game!.date)} <span class="m">since ${esc(m.joined)}</span></dd>` : ""}</dl>
        </div>
      </div>
      <h3>Skills${role ? ` <span class="m">for ${esc((() => { try { return standardRoles().find((r) => r.id === role)?.name ?? role; } catch { return role; } })())}</span>` : ""}</h3>${skillsHtml(m, role)}
      <h3>Careers</h3><p>${esc(m.careers)}</p>
      <h3>Mustering-out benefits</h3><p>${esc(benefitText(m))}</p>
      ${holdingText(m) ? `<p class="m">Pooled into the ship: ${holdingText(m)}.</p>` : ""}
      ${fullRecord(m)}
      ${S.crew.includes(m) ? `<div class="acts">${window.traveller?.editInCharGen ? `<button type="button" class="small" id="edit-chargen" title="Opens them in Char-Gen, in a window of the game's. Save them there and their record here is updated">Edit in Char-Gen…</button> ` : ""}<button type="button" class="small" id="save-chargen" title="A .traveller file Traveller-Char-Gen opens: their record as it stands in this game">Save as a Char-Gen character…</button></div>` : ""}`;
    const img = side.querySelector<HTMLImageElement>("img.portrait");
    if (img) void portraitOf(m).then((url) => { img.src = url; }).catch(() => img.remove());
    side.querySelector<HTMLButtonElement>("#save-chargen")?.addEventListener("click", () => void saveCharacter(m));
    side.querySelector<HTMLButtonElement>("#edit-chargen")?.addEventListener("click", () => void editInCharGen(m));
  };
  /**
   * Ageing (ageing.ts, the user's design of 12 December 2026): each crew member with a term aboard ended, their
   * choices for it, the anagathics, and one button that sees to them all.
   */
  const showAgeing = () => {
    const today = S.game!.date, pay = readAnagathics(), credits = S.game!.ship.credits;
    const cr = (n: number) => `Cr${Math.round(n).toLocaleString()}`;
    const due = S.crew.filter((m) => termsDue(m, today) > 0);
    const planOf = (m: CrewMember) => ageingPlans.get(m.name) ?? defaultPlan(m);
    const rolls = (m: CrewMember) => ageingRolls(m, termsDue(m, today));
    // Paid from their own cash, a term at a time while it lasts, each term's pension in first (pick 7a: those who can't
    // afford it go without).
    const ownTerms = (m: CrewMember) => ownAnagathics(m, termsDue(m, today));
    const shipTotal = pay === "ship" ? due.reduce((n, m) => n + rolls(m) * ANAGATHICS_CR, 0) : 0;
    const short = shipTotal > credits;
    const next = S.crew.map((m) => ({ m, at: termEnds(m) })).filter((x): x is { m: CrewMember; at: string } => !!x.at).sort((a, b) => dayOf(a.at) - dayOf(b.at))[0];
    const card = (m: CrewMember, k: number) => {
      const n = termsDue(m, today), r = rolls(m), p = planOf(m), terms = termsOf(m);
      // Aimed at a skill: only the services and tables that give it, the best first (the user's, 16 December 2026).
      const aims = p.aim ? aimOptions(m, p.aim) : [];
      const ended = addDays(m.joined!, ((m.termsAboard ?? 0) + n) * TERM_DAYS);
      const ana = !r || pay === "none" ? ""
        : pay === "ship" ? `Anagathics: ${cr(r * ANAGATHICS_CR)} from the ship's account, no ageing roll.`
        : ownTerms(m) >= r ? `Anagathics: ${cr(r * ANAGATHICS_CR)} of their own ${cr(m.benefits.cash + n * termPension(m))}, no ageing roll.`
        : `<span class="bad">Can't afford anagathics${ownTerms(m) ? ` for every term` : ""}: ${cr(m.benefits?.cash ?? 0)} of their own${termPension(m) ? ` and ${cr(termPension(m))} of pension a term` : ""}, ${cr(ANAGATHICS_CR)} a term.</span>`;
      const pension = termPension(m) ? `Pension: ${cr(n * termPension(m))} into their own cash (${cr(termPension(m) / 4)} a year${n > 1 ? `, ${n} terms` : ""}).` : "";
      const opt = (v: string, label: string, sel: boolean) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(label)}</option>`;
      return `<div class="age-card">
        <p><b>${esc(m.name)}</b> <span class="m">${esc(m.postName || "no post")} · age ${ageNow(m, today)} · ${terms} term${terms === 1 ? "" : "s"}</span></p>
        <p class="m">${n === 1 ? "A term" : `${n} terms`} aboard ended${n > 1 ? `, the last` : ""} on ${ended}. ${r ? `${r === n ? (n === 1 ? "It ends" : "Each ends") : `${r} of them end`} with an ageing roll, 2D DM−${terms + 1 + n - r}${r > 1 ? " and worse" : ""}.` : "No ageing roll yet: under four terms."}</p>
        <label class="row">Aim for <select data-ageaim="${k}">${opt("", "Nothing: I'll choose the service and table", !p.aim)}${SKILL_CHOICES.map((s) => { const l = skillLevel(m, s); return opt(s, `${s}${l >= 0 ? ` (now ${l})` : ""}`, s === p.aim); }).join("")}</select></label>
        ${p.aim ? (() => { const a = aims.find((x) => x.career === p.career && x.table === p.table) ?? aims[0]; return a ? `<p class="m">${a.rows === 1 ? "One" : a.rows} of the six rows of ${esc(a.label)}'s ${esc(a.table)} give${a.rows === 1 ? "s" : ""} ${esc(p.aim)}; advancement (${a.advancement}, ${Math.round(a.pass * 100)}%) gives another roll.${skillLevel(m, p.aim) >= 4 ? ` <span class="bad">${esc(p.aim)} is at 4 already: no more.</span>` : ""}</p>` : ""; })() : ""}
        <label class="row">Served as <select data-agecareer="${k}">${(p.aim ? [...new Map(aims.map((x) => [x.career, x.label]))].map(([value, label]) => ({ value, label })) : CAREER_CHOICES).map((c) => opt(c.value, c.label, c.value === p.career)).join("")}</select></label>
        <label class="row">Skill table <select data-agetable="${k}">${p.aim
          ? aims.filter((x) => x.career === p.career).map((x) => opt(x.table, `${x.table} (${x.rows} of 6)`, x.table === p.table)).join("")
          : `${opt("auto", "Auto: the best for their post", p.table === "auto")}${tablesFor(m, p.career).map((t) => opt(t, t, t === p.table)).join("")}`}</select></label>
        ${r ? `<label class="row">Ageing takes <select data-agelose="${k}">${LOSE_ORDERS.map((o) => opt(o.join(","), o.join(", "), o.join(",") === p.lose.join(","))).join("")}</select>
          and at −6 <select data-agemental="${k}">${opt("EDU", "EDU", p.mental === "EDU")}${opt("INT", "INT", p.mental === "INT")}</select></label>` : ""}
        ${pension ? `<p class="m">${pension}</p>` : ""}
        ${ana ? `<p class="m">${ana}</p>` : ""}
        ${due.length > 1 ? `<div class="acts"><button type="button" class="small" data-agego="${k}"${pay === "ship" && r * ANAGATHICS_CR > credits ? ` disabled title="The account holds ${cr(credits)}"` : ""}>See to ${esc(m.name)} only</button></div>` : ""}
      </div>`;
    };
    side.innerHTML = `<h2>Admin</h2><h3 class="top">Ageing</h3>
      <p class="note">Every four years aboard, from the day each came aboard, is a term: a roll on a skill table (the service and table chosen for the skill aimed for, their post's to start with), then an advancement roll (on a pass, a rank, any skill it brings and another skill roll), and four years of any pension into their own cash. From the fourth term in all, the Ageing table (Core p49): 2D minus their terms, the physical characteristics down in the order chosen. A characteristic at 0 is an ageing crisis: the ship pays the 1D × Cr10,000 of care if the account can, else they die. Skills stop at 4, and at 3 × (INT + EDU) levels in all.</p>
      <label class="row">Anagathics <select id="age-pay">
        <option value="none"${pay === "none" ? " selected" : ""}>None</option>
        <option value="own"${pay === "own" ? " selected" : ""}>Each pays from their own cash</option>
        <option value="ship"${pay === "ship" ? " selected" : ""}>The ship pays</option></select></label>
      <p class="m">${DOSES_A_TERM} doses a term at ${cr(DOSE_CR)} each (Core p115): ${cr(ANAGATHICS_CR)} a term, and no ageing roll for it.${pay === "ship" ? ` <b>${cr(shipTotal)}</b> in all from the account (${cr(credits)} in it).` : ""}</p>
      ${ageingDone ? `<h3>Done</h3>${ageingDone.map((d) => `<h4>${esc(d.name)}${d.died ? ` <span class="bad">died</span>` : ""}</h4><ul class="age-lines">${d.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`).join("")}` : ""}
      ${due.length ? `${due.map(card).join("")}
        <div class="acts"><button type="button" class="act" id="age-go"${short ? ` disabled title="The account holds ${cr(credits)}"` : ""}>See to ${due.length === 1 ? "the term" : `all ${due.length}`}</button></div>`
        : `<p class="note">Nobody has a term aboard ended.${next ? ` Next: ${esc(next.m.name)}, on ${next.at}.` : ""}</p>`}`;
    const set = (k: number, change: Partial<TermPlan>) => { const m = due[k]!; ageingPlans.set(m.name, { ...planOf(m), ...change }); showAgeing(); };
    side.querySelector<HTMLSelectElement>("#age-pay")?.addEventListener("change", (e) => {
      try { localStorage.setItem(ANAGATHICS_PREF, (e.target as HTMLSelectElement).value); } catch { /* no storage */ }
      showAgeing();
    });
    // A skill aimed for picks the service and table (ageing.ts aimOptions); either can then be changed among those
    // that give it, the aim kept. With no aim, any.
    for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-ageaim]")) s.addEventListener("change", () => { const m = due[Number(s.dataset.ageaim)]!; ageingPlans.set(m.name, aimedPlan(m, planOf(m), s.value)); showAgeing(); });
    for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-agecareer]")) s.addEventListener("change", () => {
      const k = Number(s.dataset.agecareer), m = due[k]!, p = planOf(m);
      set(k, { career: s.value, table: p.aim ? aimOptions(m, p.aim).find((x) => x.career === s.value)?.table ?? "auto" : "auto" });
    });
    for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-agetable]")) s.addEventListener("change", () => set(Number(s.dataset.agetable), { table: s.value }));
    for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-agelose]")) s.addEventListener("change", () => set(Number(s.dataset.agelose), { lose: s.value.split(",") as TermPlan["lose"] }));
    for (const s of side.querySelectorAll<HTMLSelectElement>("select[data-agemental]")) s.addEventListener("change", () => set(Number(s.dataset.agemental), { mental: s.value as TermPlan["mental"] }));
    // Everyone due at once, or one of them (the user's, 12 December 2026).
    const go = async (btn: HTMLButtonElement, who: CrewMember[]) => {
      const cost = pay === "ship" ? who.reduce((n, m) => n + rolls(m) * ANAGATHICS_CR, 0) : 0;
      if (!confirm(`See to the terms aboard of ${who.map((m) => m.name).join(", ")}?${cost ? `\n\nAnagathics: ${cr(cost)} from the ship's account.` : ""}\n\nThe skill, advancement and ageing rolls are made now and can't be undone.`)) return;
      btn.disabled = true;
      try { ageingDone = await processAgeing(who.map((m) => ({ m, plan: planOf(m) })), pay); }
      catch (err) { showMessage(`Could not see to the ageing: ${errText(err)}`, true); return; }
      show("office");
    };
    side.querySelector<HTMLButtonElement>("#age-go")?.addEventListener("click", (e) => void go(e.currentTarget as HTMLButtonElement, due));
    for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-agego]")) b.addEventListener("click", () => void go(b, [due[Number(b.dataset.agego)]!]));
  };
  /**
   * Every skill aboard (the user's, 2026-12-03), each speciality on its own: who has it, best first by level plus the DM
   * of their best of the characteristics the book's examples use with the skill (skillStatOf, as the record's tooltips
   * have it). A name opens that crew member's record.
   */
  const assessSkills = () => {
    ageingDone = null;
    const sign = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}`;
    const bySkill = new Map<string, { stats: readonly string[]; who: { i: number; level: number; dm: number; stat: string }[] }>();
    S.crew.forEach((m, i) => {
      for (const c of skillChips(m, "")) {
        const key = c.spec ? `${c.name} (${c.spec})` : c.name, stat = skillStatOf(m, c.name, c.spec, false, "")?.stat;
        const e = bySkill.get(key) ?? { stats: bookStats(c.name, c.spec), who: [] };
        // A Skill Augmentation for it (skills.ts augmentedSkill): DM+1, with the characteristic's.
        const imp = c.level >= 0 && augmentedSkill(m) === c.name ? 1 : 0;
        e.who.push({ i, level: c.level, dm: (stat ? m.dm[stat] ?? 0 : 0) + imp, stat: `${stat ?? ""}${imp ? " +implant" : ""}` });
        bySkill.set(key, e);
      }
    });
    const skills = [...bySkill.entries()].sort(([a], [b]) => a.localeCompare(b));
    const rows = skills.map(([name, { stats, who }]) => {
      const stat = stats.length ? stats.join(" or ") : null;
      who.sort((a, b) => b.level + b.dm - (a.level + a.dm) || b.level - a.level || S.crew[a.i]!.name.localeCompare(S.crew[b.i]!.name));
      return `<tr class="skill-head"><th colspan="4">${esc(name)} <span class="mi">${stat ?? (/^Jack/.test(name) ? "softens untrained checks" : "no usual characteristic")}</span></th></tr>
        ${who.map((w) => { const m = S.crew[w.i]!; return `<tr data-assess="${w.i}"><td>${esc(m.name)}${m.away ? ` <span class="mi">away</span>` : ""}${m.refusing ? ` <span class="mi">refusing duty</span>` : ""}</td><td class="num">${w.level}</td><td class="num">${stat ? `${sign(w.dm)}${stats.length > 1 || w.stat.endsWith("implant") ? ` <span class="mi">${w.stat}</span>` : ""}` : ""}</td><td class="num"><b>${sign(w.level + w.dm)}</b></td></tr>`; }).join("")}`;
    }).join("");
    side.innerHTML = `<h2>Admin</h2><h3 class="top">Skills aboard</h3>
      <p class="note">Each skill the crew have, and who has it, best first: their level plus their best DM of the characteristics the book's own example checks use with the skill. A check uses those and any its task calls for, whichever is best. Click a name for their record.</p>
      ${skills.length ? `<table class="trade assess"><tr><th>Crew member</th><th class="num">Level</th><th class="num">DM</th><th class="num">In all</th></tr>${rows}</table>` : `<p class="note">Nobody aboard has a skill.</p>`}`;
    for (const tr of side.querySelectorAll<HTMLElement>("tr[data-assess]")) tr.addEventListener("click", () => showMember(S.crew[Number(tr.dataset.assess)]!));
  };
  // Applicants for a post at this port this week, from Char-Gen: hire one in place of a crew member (i), or into a vacant post.
  const showApplicants = async (post: string, postName: string, i: number | null) => {
    const m = i === null ? null : S.crew[i]!;
    side.innerHTML = `<h2>Admin</h2><p class="note">Looking for a ${esc(postName.toLowerCase())} at the port…</p>`;
    const { key, list, beltKey, belters } = await applicantsFor(post);
    const here = hereOf(S.universe!, g), searchers = handSearchers(here, S.crew, moraleDM(g)), found = handsHere(g, here, dayOf);
    // Who goes asking, and for what (the user's picks, 10 December 2026): any of the crew, each for a skill of their own;
    // the crew's best, for the skill last asked for, unless chosen.
    const lastSkill = g.ship.handsAsking?.party[0]?.skill ?? g.ship.foundHands?.skill ?? HAND_SKILLS[0]!;
    const picks = handPicked.size ? handPicked : new Map(searchers.slice(0, 1).map((s) => [s.m.name, lastSkill] as const));
    const pop = searchers[0]?.dms.find((d) => d.label.startsWith("population"));
    const skillOptions = (sel: string) => HAND_SKILLS.map((s) => `<option value="${esc(s)}"${s === sel ? " selected" : ""}>${esc(s)}</option>`).join("");
    const card = (c: CrewMember, attr: string, k: number) => `<div class="applicant">
        <div class="applicant-head"><p class="world"><b>${esc(c.name)}</b> <span class="uwp">${c.upp}</span></p>
          <button type="button" class="act" data-${attr}="${k}">Hire ${esc(c.name)}</button></div>
        <p class="where">${esc(c.species)} · ${esc(c.gender)} · age ${c.age} · post skill ${c.level}${postStat(c, c.post) ? `, ${postStat(c, c.post)}` : ""} · Cr${c.salary.toLocaleString()} every four weeks</p>
        ${skillsHtml(c, post)}
        <p class="m">${esc(c.careers)}</p>
        <p class="m">Benefits: ${esc(benefitText(c))}</p>
        ${fullRecord(c)}</div>`;
    const former = formerHere();
    // Letting them go cashes in what they pooled, at what it is worth now.
    const h = m ? holdingOf(g, m) : undefined;
    const outText = h ? [h.units ? `Cr${worth(g, h).toLocaleString()} (they paid in Cr${h.paidIn.toLocaleString()})` : "", h.shares ? `${h.shares} ship share${h.shares === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ") : "";
    side.innerHTML = `<h2>Admin</h2>
      ${m ? `<p class="world"><b>Replace ${esc(m.name)}</b></p>
      <p class="where">${esc(postName)} · now Cr${m.salary.toLocaleString()} every four weeks · skill ${Math.max(0, levelFor(m, post))}${postStat(m, post) ? `, ${postStat(m, post)}` : ""}${rolesOf(m).length > 1 ? ` · keeps ${esc(rolesText(takeRole(m, post)))}` : ""}</p>` : `<p class="world"><b>Hire ${/^[aeiou]/i.test(postName) ? "an" : "a"} ${esc(postName.toLowerCase())}</b></p><p class="where">The role is vacant.</p>`}
      ${outText ? `<p class="m">Leaving, they take their part of the pot: ${outText}.</p>` : ""}
      <h3>Applicants at ${esc(hereOf(S.universe!, g).name)}</h3>
      ${list.length ? "" : `<p class="note">Nobody is looking for a berth.</p>`}
      ${list.map((c, k) => card(c, "hire", k)).join("")}
      ${belters.length ? `<h3>Belters off the rocks</h3><p class="note">Asteroid miners and salvage hands from the belt, looking for any berth: taken on for this post, at its pay.</p>${belters.map((c, k) => card(c, "belter", k)).join("")}` : ""}
      ${former.length ? `<h3>Recently let go here</h3>${former.map((f, k) => `<div class="applicant">
        <div class="applicant-head"><p class="world"><b>${esc(f.m.name)}</b> <span class="uwp">${f.m.upp}</span></p>
          <button type="button" class="act" data-rehire="${k}">Take ${esc(f.m.name)} back</button></div>
        <p class="where">was ${esc(f.m.postName || "crew")} · left ${f.date} · ${esc(postName.toLowerCase())} skill ${Math.max(0, levelFor(f.m, post))} · Cr${f.m.salary.toLocaleString()} every four weeks</p>
        ${skillsHtml(f.m, post)}</div>`).join("")}` : ""}
      <details class="ask-fold" id="askfold"${askRoundOpen ? " open" : ""}><summary><h3>Ask round for someone${askingRound(g) ? ` <span class="m">· asking now</span>` : ""}</h3></summary>
      ${askingRound(g) ? `<p class="note">Asking round ${esc(here.name)}: ${esc((g.ship.handsAsking?.party ?? []).map((p) => `${p.who} for someone with ${p.skill}`).join("; ") || `the crew, for someone with ${g.ship.foundHands?.skill ?? "a skill"}`)}. Anyone found earlier is still listed below.</p>`
        : `<p class="note">Tick who goes and pick the skill each asks for. Each asks round ${esc(here.name)} on their own, all at once: Admin (EDU) or Streetwise (INT or SOC), 8+, 1D days${pop ? `, ${esc(pop.label)} ${pop.dm >= 0 ? "+" : "−"}${Math.abs(pop.dm)}` : ""}. Each success finds one, Effect 4+ two. The search ends when the last of them is back; whoever is found can take any post here for four weeks.</p>
      <table class="ask-table"><thead><tr><th></th><th>Who</th><th>Asks with</th><th class="num">DM</th><th class="num">Chance</th><th>Asks for</th></tr></thead><tbody>
      ${searchers.map((s, k) => `<tr><td><input type="checkbox" id="askwho${k}" data-handwho="${esc(s.m.name)}" ${picks.has(s.m.name) ? "checked" : ""}></td>
        <td><label for="askwho${k}">${esc(s.m.name)}</label></td><td class="m">${esc(s.hand.skill)}</td><td class="num m">${s.dm >= 0 ? "+" : "−"}${Math.abs(s.dm)}</td><td class="num m">${Math.round(s.chance * 100)}%</td>
        <td><select data-handskill="${esc(s.m.name)}">${skillOptions(picks.get(s.m.name) ?? lastSkill)}</select></td></tr>`).join("")}</tbody></table>
      <div class="acts"><button type="button" class="act" id="askround">Ask round · 1D days</button></div>`}
      </details>
      ${found.length ? `<h3>Found asking round</h3>${found.map((f, k) => `<p class="m">Asked for: ${esc(f.skill)}; here until ${f.until}.</p>${card(forPost(f.m, post), "found", k)}`).join("")}` : ""}
      <h3>Or someone you made</h3>
      <button type="button" class="act" id="load">Load a saved character…</button>
      <input type="file" id="loadfile" accept=".traveller,.json,application/json" hidden>
      <p class="note">A .traveller file saved from Traveller-Char-Gen.</p>
      <button type="button" class="act" id="keep">${m ? `Keep ${esc(m.name)}` : "Leave it vacant"}</button>`;
    const hire = (who: CrewMember) => {
      // The one hired leaves the list. Replacing someone: if this was their only role they leave, and stay at the
      // port looking for a berth; if they have others, they keep those and only lose this one.
      // The dead (crew.ts dead) go whatever roles they held, and nothing is paid out: that was seen to when they died.
      const keeps = m && !m.dead && rolesOf(m).length > 1;
      // A stakeholder in the paid-off ship goes only if the account can pay out their shares (funds.ts canLeave).
      if (m && !m.dead && !keeps && !canLeave(g, m)) { showMessage(cantGo(g, m)); return; }
      // Someone found asking round: taken on for this post, and off the list of those found.
      const fh = found.find((f) => f.m === who);
      if (fh) {
        writeGame(withoutFound(S.game!, fh));
        who = forPost(who, post);
      }
      if (list.includes(who)) writePool(key, list.filter((c) => c !== who));
      if (belters.includes(who)) writePool(beltKey, belters.filter((c) => c !== who));
      // One of the former crew back: into this post, and off the list of those let go here.
      const back = former.find((f) => f.m === who);
      if (back) who = { ...who, post, postName };
      // Aboard from today; one of the former crew back starts again.
      who = { ...who, joined: g.date };
      S.crew = i === null ? [...S.crew, who] : keeps ? [...S.crew.map((x, j) => (j === i ? takeRole(x, post) : x)), who] : S.crew.map((x, j) => (j === i ? who : x));
      writeCrew(g.ship.crewSeed, S.crew);
      if (back) dropFormer(back);
      if (m && !keeps && !m.dead) addFormer(m);
      poolFunds();
      show("office");
    };
    const file = side.querySelector<HTMLInputElement>("#loadfile")!;
    side.querySelector<HTMLButtonElement>("#load")?.addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        const text = await f.text(), loaded = fromSaved(text, post);
        // The same name is the same person (the user's, 5 December 2026): their record updated in place, roles and all.
        const j = S.crew.findIndex((x) => x.name === loaded.name);
        if (j < 0) { hire(loaded); return; }
        const was = S.crew[j]!, now = updatedFrom(was, text, post);
        S.crew = S.crew.map((x, k) => (k === j ? now : x));
        writeCrew(g.ship.crewSeed, S.crew);
        if (S.game) {
          const line = `${now.name}'s record was updated from a saved character${now.upp !== was.upp || now.age !== was.age ? ` (${was.upp}, age ${was.age}, now ${now.upp}, age ${now.age})` : ""}. Their roles stay as they were.`;
          const moved = rekeyMember(S.game, memberKey(was), memberKey(now));
          S.game = { ...moved, ship: { ...moved.ship, log: [`${logDate(moved)} ${line}`, ...(moved.ship.log ?? [])].slice(0, LOG_CAP) } };
          writeGame(S.game);
        }
        poolFunds();
        show("office");
      } catch (err) {
        showMessage(errText(err));
      }
    });
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-hire]")) {
      btn.addEventListener("click", () => hire(list[Number(btn.dataset.hire)]!));
    }
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-found]")) {
      btn.addEventListener("click", () => hire(found[Number(btn.dataset.found)]!.m));
    }
    // Who goes and for what, remembered as they are ticked and picked (handPicked).
    const readPicks = () => {
      handPicked.clear();
      for (const cb of side.querySelectorAll<HTMLInputElement>("input[data-handwho]")) {
        if (!cb.checked) continue;
        const who = cb.dataset.handwho!, sel = [...side.querySelectorAll<HTMLSelectElement>("select[data-handskill]")].find((s) => s.dataset.handskill === who);
        handPicked.set(who, sel?.value ?? lastSkill);
      }
    };
    for (const el of side.querySelectorAll<HTMLElement>("input[data-handwho], select[data-handskill]")) el.addEventListener("change", readPicks);
    // Folded until opened (the user's, 11 December 2026), and kept as it was left while the screen is drawn again.
    side.querySelector<HTMLDetailsElement>("#askfold")?.addEventListener("toggle", (e) => { askRoundOpen = (e.currentTarget as HTMLDetailsElement).open; });
    // Ask round: for each who goes, two people rolled leaning to their skill now, and their check says how many are found.
    side.querySelector<HTMLButtonElement>("#askround")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      readPicks();
      if (!handPicked.size) { showMessage("Tick at least one of the crew to go asking."); return; }
      btn.disabled = true; btn.textContent = "Asking…";
      try {
        const asks: HandAsk[] = [];
        for (const [who, skill] of handPicked) {
          const [, name, spec] = /^(.+?)(?: \((.+)\))?$/.exec(skill)!;
          const salt = [...who].reduce((h, c) => h * 31 + c.charCodeAt(0), 0) % 9973;
          const seed = Math.floor(Math.abs(Math.sin(g.ship.crewSeed + dayOf(g.date) * 17 + g.hour + skill.length * 131 + salt)) * 2 ** 31);
          asks.push({ who, skill, pool: await rollLeaning(post, leanFor(name!, spec), seed, 2, hireDM(here.profile.population, here.profile.starport)) });
        }
        writeGame(lookForHand(S.game!, here, S.crew, asks));
      } catch (err) {
        showMessage(errText(err));
        btn.disabled = false; btn.textContent = "Ask round · 1D days";
      }
    });
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-belter]")) {
      btn.addEventListener("click", () => hire(belters[Number(btn.dataset.belter)]!));
    }
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-rehire]")) {
      btn.addEventListener("click", () => hire(former[Number(btn.dataset.rehire)]!.m));
    }
    side.querySelector<HTMLButtonElement>("#keep")?.addEventListener("click", () => (m ? showMember(m) : show("office")));
  };
  /** Crew let go at this port in the last FORMER_DAYS, still looking for a berth here (ShipState.formerCrew). */
  const formerHere = () => (S.game!.ship.formerCrew ?? []).filter((f) => f.at === S.game!.at && dayOf(S.game!.date) - dayOf(f.date) <= FORMER_DAYS);
  /** Someone let go, or replaced: they stay at the port, and the stale entries go. */
  const addFormer = (m: CrewMember) => {
    const g1 = S.game!, kept = (g1.ship.formerCrew ?? []).filter((f) => dayOf(g1.date) - dayOf(f.date) <= FORMER_DAYS);
    writeGame({ ...g1, ship: { ...g1.ship, formerCrew: [...kept, { at: g1.at, date: g1.date, m }] } });
  };
  const dropFormer = (f: NonNullable<GameState["ship"]["formerCrew"]>[number]) => {
    const g1 = S.game!;
    writeGame({ ...g1, ship: { ...g1.ship, formerCrew: (g1.ship.formerCrew ?? []).filter((x) => x.m.name !== f.m.name || x.date !== f.date || x.at !== f.at) } });
  };
  /** This week's applicants at this port for a post: as rolled (seeded by port, week and post), or as hiring has left them. */
  const applicantsFor = async (post: string) => {
    const key = poolKey(g.at, g.date, post);
    const postHash = [...post].reduce((h, c) => h * 31 + c.charCodeAt(0), 0) % 997;
    // The port by its hex as text: Number() of a galaxy hex ("Beyo 0705") was NaN, so every port, week and post
    // rolled the same four applicants (all human, as it happened).
    const portHash = [...g.at].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1_000_003, 7);
    const seed = Math.floor(Math.abs(Math.sin(g.ship.crewSeed + portHash * 31 + weekOf(g.date) * 7 + postHash * 13)) * 2 ** 31);
    // More at bigger ports (applicantCount), and belters off the rocks where the system has a belt (beltersAt): their
    // own list, kept as the applicants are.
    const w = hereOf(S.universe!, g);
    const beltKey = `${key}|belters`, beltN = beltersAt(w.trade.some((t) => t.code === "As"), w.pbg.belts);
    // Each rolled for a skill level by the port (hireDM, hireLevel).
    const hdm = hireDM(w.profile.population, w.profile.starport);
    const list = readPool(key) ?? await rollApplicants(post, seed, applicantCount(w.profile.population, w.profile.starport), hdm);
    const belters = beltN ? readPool(beltKey) ?? await rollLeaning(post, BELTER, seed ^ 0x5bd1e995, beltN, hdm) : [];
    return { key, list, beltKey, belters };
  };
  b.querySelector<HTMLButtonElement>("#paycrew")?.addEventListener("click", () => { if (payCrew(S.game!, pay)) crewPaid(); });
  // Paying money into the account, or taking it out: a sum typed with thousands separators.
  const fundsBox = b.querySelector<HTMLInputElement>("#fundsamt");
  if (fundsBox) {
    moneyInput(fundsBox, () => {});
    const amount = () => Math.abs(Number(fundsBox.value.replace(/[^0-9]/g, "")) || 0);
    b.querySelector<HTMLButtonElement>("#deposit")?.addEventListener("click", () => { const next = moveFunds(S.game!, amount()); if (next) writeGame(next); });
    b.querySelector<HTMLButtonElement>("#withdraw")?.addEventListener("click", () => {
      const a = amount(), most = Math.max(0, S.game!.ship.credits);
      if (a > most) { showMessage(`The account holds Cr${most.toLocaleString()}.`); return; }
      const next = moveFunds(S.game!, -a); if (next) writeGame(next);
    });
  }
  // A role's menu of crew, filled the first time it is opened (crewOptions).
  const fillChoice = (e: Event) => {
    const sel = (e.target as HTMLElement).closest<HTMLSelectElement>("select[data-slotpick]");
    if (!sel || sel.dataset.listed) return;
    sel.dataset.listed = "1";
    sel.insertAdjacentHTML("beforeend", crewOptions(Number(sel.dataset.slotpick)));
  };
  b.addEventListener("mousedown", fillChoice);
  b.addEventListener("focusin", fillChoice);
  b.addEventListener("keydown", fillChoice);
  // Assign stays off until someone is picked.
  b.addEventListener("change", (e) => {
    const sel = (e.target as HTMLElement).closest<HTMLSelectElement>("select[data-slotpick]");
    if (!sel) return;
    const btn = b.querySelector<HTMLButtonElement>(`button[data-slotassign="${sel.dataset.slotpick}"]`);
    // A vacant role needs someone picked; on a filled one, blank takes the holder off.
    if (btn) { const off = sel.value === "" && !sel.dataset.filled; btn.disabled = off; btn.title = off ? "Pick someone first" : sel.value === "" ? "Take them off this role" : ""; }
  });
  b.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const btn = el.closest("button") as HTMLButtonElement | null;
    if (btn?.disabled) return;
    if (btn?.dataset.replace) { const s = roster.slots[Number(btn.dataset.replace)]!; void showApplicants(s.post, s.postName, s.member); return; }
    if (btn?.dataset.fill) { const s = roster.slots[Number(btn.dataset.fill)]!; void showApplicants(s.post, s.postName, null); return; }
    if (btn?.dataset.slotassign !== undefined) {
      // Someone else takes the role: whoever filled it loses it (and may be left with none); someone with no role
      // takes it as their main one, at their level and pay for it; anyone else takes it as well as their own.
      const k = Number(btn.dataset.slotassign), s = roster.slots[k]!;
      const v = b.querySelector<HTMLSelectElement>(`select[data-slotpick="${k}"]`)?.value ?? "";
      // Blank: nobody, so whoever filled it comes off the role.
      const i = v === "" ? -1 : Number(v);
      if (i === s.member || (i === -1 && s.member === null)) return;
      const next = S.crew.map((x, j) => j === s.member ? takeRole(x, s.post) : j === i ? giveRole(x, s.post, spareSet.has(i)) : x);
      // Someone who already held the role without filling it takes the holder's place in the list: the roster fills
      // a role with the first who hold it, so they get it, not another spare of the same trade further down.
      if (i >= 0 && s.member !== null && rolesOf(S.crew[i]!).includes(s.post)) [next[i], next[s.member]] = [next[s.member]!, next[i]!];
      S.crew = next;
      writeCrew(g.ship.crewSeed, S.crew);
      show("office");
      return;
    }
    if (btn?.dataset.removerole !== undefined) {
      // An added role goes; whoever filled it loses it.
      const x = Number(btn.dataset.removerole), s = roster.slots.find((y) => y.extra === x)!;
      if (s.member !== null) { S.crew = S.crew.map((m, j) => (j === s.member ? takeRole(m, s.post) : m)); writeCrew(g.ship.crewSeed, S.crew); }
      writeGame({ ...S.game!, ship: { ...S.game!.ship, extraRoles: extraRoles.filter((_, j) => j !== x) } });
      show("office");
      return;
    }
    // Who mans which mount is on Sensors' Local tab, under the range plot (weaponsStatusHtml): the user's, 10 December 2026.
    if (btn?.id === "gunnersbtn") {
      gunSheet = "plot";
      show("gunnery");
      return;
    }
    if (btn?.id === "addrolebtn") {
      const id = b.querySelector<HTMLSelectElement>("#addrole")!.value;
      writeGame({ ...S.game!, ship: { ...S.game!.ship, extraRoles: [...extraRoles, id] } });
      show("office");
      return;
    }
    if (btn?.dataset.letgo) {
      // Let go at the port: they take their pooled funds and look for a berth here.
      const i = Number(btn.dataset.letgo), m = S.crew[i]!;
      if (!m.dead && !canLeave(g, m)) { showMessage(cantGo(g, m)); return; }
      // They stay at the port looking for a berth, and can be hired back here for a while (formerHere); the dead are
      // given into the port's care.
      S.crew = S.crew.filter((_, j) => j !== i);
      writeCrew(g.ship.crewSeed, S.crew);
      if (m.dead) { S.game = { ...g, ship: { ...g.ship, log: [`${logDate(g)} ${m.name} (${rolesText(m)}), dead since ${m.dead}, given into the care of ${hereOf(S.universe!, g).name}'s port.`, ...(g.ship.log ?? [])].slice(0, LOG_CAP) } }; writeGame(S.game); }
      else addFormer(m);
      poolFunds();
      show("office");
      return;
    }
    if (btn?.id === "assess-skills") { assessSkills(); return; }
    if (btn?.id === "ageing") { ageingDone = null; showAgeing(); return; }
    if (el.closest("select")) return;
    const row = el.closest("tr[data-i]") as HTMLElement | null;
    if (row) showMember(S.crew[Number(row.dataset.i)]!, row.dataset.post);
  });
  b.querySelector<HTMLButtonElement>("#paymortgage")?.addEventListener("click", () => { const next = payMortgage(S.game!); if (next) writeGame(next); });
  b.querySelector<HTMLButtonElement>("#payoff")?.addEventListener("click", () => {
    const amount = payoffAmount(S.game!);
    if (!confirm(`Pay off the mortgage now?\n\nCr${amount.toLocaleString()} settles the loan: what is left of the sum lent, without the interest still to come. No more payments.`)) return;
    const next = payOffMortgage(S.game!);
    if (next) writeGame(next);
  });
  b.querySelector<HTMLButtonElement>("#refinance")?.addEventListener("click", () => {
    const t = refinanceTerms(S.game!);
    if (confirm(`Refinance the mortgage?\n\nA charge of Cr${t.charge.toLocaleString()} and any late fees are added to the loan. Payments become Cr${t.payment.toLocaleString()}, ${t.paymentsLeft} of them.`)) writeGame(refinance(S.game!));
  });
  // Each crew member's face, as their portrait is ready: drawn when its row comes into view, not all at once. Each is a
  // small 3D render (portrait.ts), and with 800 aboard drawing every one held the terminal up for minutes.
  const faces = new IntersectionObserver((seen) => {
    for (const e of seen) {
      if (!e.isIntersecting) continue;
      const img = e.target as HTMLImageElement;
      faces.unobserve(img);
      const m = S.crew[Number(img.dataset.face)];
      if (m) void portraitOf(m).then((url) => { img.src = url; }).catch(() => img.remove());
    }
  }, { rootMargin: "200px" });
  for (const img of b.querySelectorAll<HTMLImageElement>("img.face")) faces.observe(img);
  /** Accounts: the money at a glance, what is due now and what falls due next. */
  const accountsSide = () => {
    const mg = mortgageState(g), ms = maintState(g), upkeep = upkeepCost(g);
    const due = (amount: number, now: boolean, when: string) => (now ? `<span class="loss">Cr${amount.toLocaleString()} due now</span>` : `Cr${amount.toLocaleString()} on ${when}`);
    side.innerHTML = `<h2>Admin</h2>
      <h3>Money</h3>
      <dl><dt>In the account</dt><dd>Cr${g.ship.credits.toLocaleString()}</dd>
        <dt>Salaries</dt><dd>${ps.months ? `<span class="loss">${owedText(ps)} due now</span>` : due(pay, false, ps.due)}</dd>
        <dt>Maintenance</dt><dd>${due(ms.months ? ms.owed : upkeep, ms.months > 0, ms.due)}</dd>
        <dt>Mortgage</dt><dd>${mg.paidOff ? "paid off" : due(mg.months ? mg.owed : mg.payment, mg.months > 0, mg.due)}</dd>
        <dt>Every four weeks</dt><dd>Cr${(pay + upkeep + (mg.paidOff ? 0 : mg.payment)).toLocaleString()}</dd></dl>
      <p class="note">Salaries, maintenance and life support, and the mortgage: what the ship must earn every four weeks before any profit.</p>`;
    side.append(...hullNodes());
  };
  const logSide = () => {
    const all = (g.ship.log ?? []).length + (g.ship.logArchived ?? 0);
    side.innerHTML = `<h2>Admin</h2><p class="note">The ship's log, newest first: ${all.toLocaleString()} ${all === 1 ? "entry" : "entries"}, ${(g.ship.logArchived ?? 0).toLocaleString()} of them archived.</p>`;
  };
  /** Help: its contents, each a link to its section. */
  const helpSide = () => {
    side.innerHTML = `<h2>Admin</h2>${helpContents()}`;
    for (const a of side.querySelectorAll<HTMLAnchorElement>("a[data-help]")) a.addEventListener("click", (e) => {
      e.preventDefault();
      b.querySelector(`#help-${a.dataset.help}`)?.scrollIntoView({ block: "start" });
    });
  };
  const sideForTab = () => (officeTab === "accounts" ? accountsSide() : officeTab === "log" ? logSide() : officeTab === "help" ? helpSide() : S.crew[0] ? showMember(S.crew[0]) : undefined);
  wireLedger(b, g);
  if (lawHere) wireLaw(b, S.universe!, lawHere);
  content.append(b, side);
  // Drawn again after the ageing was seen to: its results stay in the side panel.
  if (ageingDone && officeTab === "crew") showAgeing();
  else { ageingDone = null; sideForTab(); }
  // Where the Help page is read to, remembered as it scrolls, and gone back to when Admin is opened on it again.
  b.addEventListener("scroll", () => { if (officeTab === "help") helpScroll = b.scrollTop; });
  if (officeTab === "help") b.scrollTop = helpScroll;
  return () => faces.disconnect();
}

/** What the ship is busy with, soonest done first: "refuelling (1:20 to go), dealing (0:40)". */
function busyText(g: GameState): string {
  const b = g.ship.busy;
  if (!b) return "";
  // A fast-forward's hidden clock for background work (Task.waiting) is nothing the crew are doing.
  return tasksLeft(b).filter((t) => !t.waiting).map((t) => `${t.label.toLowerCase()} (${travelLabel(t.left)} to go)`).join(", ");
}

/** ", 40 t of it unrefined" when there is any. */
function fuelSplit(g: GameState): string {
  const raw = Math.min(g.ship.fuel, g.ship.unrefined ?? 0);
  return raw > 0.5 ? `, ${Math.round(raw)} t of it unrefined` : "";
}

/** What a port short of a service (ports.ts, a feature) means for one of its class's: " but none to sell", or "". */
function lackNote(w: World, what: "fuel" | "shipyard" | "repairs"): string {
  const lacks = portFeature(w)?.lacks;
  const note = what === "fuel" ? (lacks === "fuel" ? "but none to sell" : lacks === "refined" ? "but only unrefined" : "")
    : what === "shipyard" ? (lacks === "shipyard" ? "but none here" : "")
    : lacks === "repairs" ? (w.profile.starport === "D" ? "but none here" : "but the hull only") : "";
  return note ? ` <span class="loss">${note} (short of a service)</span>` : "";
}

/** A port's dearer or cheaper stores and yard work, and a missing service (ports.ts), for Engineering; "" if none. */
function portPricesNote(fx: PortEffects): string {
  const pct = (k: number) => `${Math.round(Math.abs(k - 1) * 100)}% ${k > 1 ? "dearer" : "cheaper"}`;
  const parts = [fx.stores !== 1 ? `fuel and spare parts ${pct(fx.stores)}` : "", fx.yard !== 1 ? `yard work and spare parts ${pct(fx.yard)}` : "",
    fx.lacks ? { shipyard: "no shipyard", refined: "no refined fuel", repairs: "fewer repairs than its class", fuel: "no fuel" }[fx.lacks] : ""].filter(Boolean);
  if (!parts.length) return "";
  const why = [fx.feature?.name, fx.event?.name].filter(Boolean).join("; ");
  return `<p class="${fx.stores > 1 || fx.yard > 1 || fx.lacks ? "soon" : "gain"}">This port: ${parts.join(", ")} (${esc(why)}).</p>`;
}

/**
 * A port's feature, and the event there this period if `event` (ports.ts): for Comms, and the port's details. The
 * feature is in the navigation databases; the event is known there, or from a rumour.
 */
function portLines(w: World, g: GameState, event: boolean): string {
  const f = portFeature(w), period = periodOf(g.date), e = event ? portEvent(w, period) : null;
  const until = addDays(g.date, (period + 1) * 28 - 1 - dayOf(g.date));
  return [f ? `<p class="port-feature"><b>${esc(f.name)}</b> <span class="m">${esc(f.text)}.</span></p>` : "",
    e ? `<p class="port-event"><b>${esc(e.name)}</b>, until ${until} <span class="m">${esc(e.text)}.</span></p>` : ""].join("");
}

/** Buttons for what can be done about fuel. */
function fuelButtons(opts: readonly FuelOption[]): string {
  return opts.map((o, i) => o.blocked
    ? `<button type="button" class="act" disabled>${esc(o.label)}: ${esc(o.blocked)}</button>`
    : `<button type="button" class="act" data-fuel="${i}">${esc(o.label)} · ${esc(o.timeText)}</button>`).join("");
}

/** Start a fuel option: paid for now, the fuel in the tanks when the task ends. */
function wireFuel(root: HTMLElement, opts: readonly FuelOption[]): void {
  for (const btn of root.querySelectorAll<HTMLButtonElement>("button[data-fuel]")) {
    btn.addEventListener("click", () => {
      const o = opts[Number(btn.dataset.fuel)];
      if (!o || o.blocked) return;
      const g1 = { ...S.game!, ship: { ...S.game!.ship, credits: S.game!.ship.credits - o.cost, books: booked(S.game!.ship, "fuel", -o.cost) } };
      // Skimming a gas giant: down through its layers, the passes, and back up, rolled now (skimming.ts, Companion pp163-164).
      if (o.layer) {
        const s = skimRun(o.layer, o.fuel, (target, extra) => pilotCheck(g1, S.crew, target, extra), Math.round(g1.ship.condition * SHIP.hullPoints));
        writeGame(addTask(g1, { label: o.task, hours: s.hours, fuel: s.fuel, unrefined: s.fuel, hud: true, ...(s.layer > 1 ? { layer: s.layer as 2 | 3 | 4 } : {}), log: `${logDate(g1)} ${s.text}`,
          ...(s.hull ? { condition: -s.hull / SHIP.hullPoints } : {}) }));
        return;
      }
      writeGame(addTask(g1, { label: o.task, hours: o.hours(), fuel: o.fuel, unrefined: o.unrefined }));
    });
  }
}

/** The last repair's outcome, kept across the redraw the repair causes. */
let repairNote = "";

// ---- Engineering: refits ------------------------------------------------------

type EngTab = "ship" | "refits";
let engTab: EngTab = "ship";
/** The refit being planned, over the design it was planned on (dropped if the design changes). */
let refitDraft: { base: string; fit: Fit } | null = null;

/** What the refit checks against: the yard here (or this world's TL, to plan by), the hold, the berths, the account. */
function refitContext(g: GameState, here: World): RefitContext {
  const be = berthsOf(g, S.crew);
  const comp = compartmentsOf(g);
  // The yard's prices here (ports.ts): dearer at a private port, or with piracy in the region.
  const yardK = atMarket(g) && !atCorsairBase(g) && S.universe ? portEffects(here, periodOf(g.date), portAt(S.universe, g, here)).yard : 1;
  return { tl: worldTL(here.uwp ?? ""), credits: g.ship.credits, surcharge: surchargeAt(g, here) * yardK, cargo: cargoTons(g), fuel: g.ship.fuel,
    ...(dockedBase(g) === "naval" ? { surplus: SURPLUS_PRICE } : {}),
    inConcealed: comp.inConcealed, inFuel: comp.inFuel, quirkConcealed: comp.concealed - SHIP.concealedTons,
    crewInRooms: be.crewInRooms, marines: S.crew.filter((m) => m.post === "marine").length, passengerRooms: be.passengerRooms, low: aboard(g).low, weaponFaults: (g.ship.faults ?? []).filter((f) => f.kind === "weapon").length, inBrig: inBrigs(g) };
}

/** Why no refit can be ordered here and now, if it can't. */
function refitBar(g: GameState, here: World): string | null {
  if (g.ship.trip || g.ship.jump) return "Not while under way.";
  // A naval base fits navy-surplus weapons (bases.ts): no shipyard needed for those.
  const naval = dockedBase(g) === "naval";
  if (!naval && !(atMarket(g) && canTrade(here) && hasShipyard(here.profile.starport))) return "Refits are done at a shipyard: docked or landed at a class A or B starport (or navy-surplus weapons at a naval base).";
  if (!naval && shipyardLacking(here)) return `${here.name}'s starport has no shipyard (${portFeature(here)?.name}).`;
  return null;
}

function refitHtml(g: GameState, here: World): string {
  const choice = readShipChoice(), design = parseDesign(choice.design)!;
  if (!refitDraft || refitDraft.base !== choice.design) refitDraft = { base: choice.design, fit: fitOf(design) };
  const f = refitDraft.fit, ctx = refitContext(g, here), q = quoteRefit(design, f, ctx), bar = refitBar(g, here);
  const cr = (n: number) => `Cr${Math.round(n).toLocaleString()}`;
  const mcr = (n: number) => cr(n * 1_000_000);
  const opt = (v: string, label: string, on: boolean, tl?: number) => `<option value="${v}"${on ? " selected" : ""}>${esc(label)}${tl && tl > ctx.tl ? ` (TL${tl}: not here)` : ""}</option>`;
  const others = (design.weapons ?? []).filter((w) => w.kind !== "turret" && w.kind !== "barbette");
  const hp = q.after.hardpoints;
  // Moving a hardpoint up or down: free and at once, the ship's own order (refit.ts moveMount). Not with turrets added,
  // taken out or changed in the plan (the rows would not be the ship's), nor while the drills are mining.
  const why = moveBlocked(g, design, f);
  const arrows = (i: number) => {
    const btn = (dir: "up" | "down", sym: string, tip: string) => `<button type="button" class="small arrow" data-rf="${dir}:${i}" ${why ? `disabled title="${esc(why)}"` : `title="${tip}"`}>${sym}</button>`;
    return `${i > 0 ? btn("up", "▲", "Move up a place: its gunner is picked before the one above it now") : ""}${i < f.mounts.length - 1 ? btn("down", "▼", "Move down a place: its gunner is picked after the one below it now") : ""}`;
  };
  const rows = f.mounts.map((m, i) => {
    const kind = m.kind === "turret" ? m.mount : "barbette";
    const mountSel = `<select data-rf="mount:${i}">${MOUNT_KINDS.map((k) => opt(k, `${MOUNTS[k].label} · ${mcr(MOUNTS[k].cost)}`, kind === k, MOUNTS[k].tl)).join("")}${opt("barbette", "Barbette (5 t)", kind === "barbette")}</select>`;
    const weapons = m.kind === "turret"
      ? Array.from({ length: MOUNTS[m.mount].weapons }, (_, k) => `<select data-rf="w:${i}:${k}">${opt("", "empty", !m.weapons[k])}${TURRET_WEAPON_KINDS.map((w) => opt(w, `${TURRET_WEAPONS[w].label} · ${mcr(TURRET_WEAPONS[w].cost)}`, m.weapons[k] === w, TURRET_WEAPONS[w].tl)).join("")}</select>`).join(" ")
      : `<select data-rf="bw:${i}">${BARBETTE_KINDS.map((w) => opt(w, `${BARBETTES[w].label} · ${mcr(BARBETTES[w].cost)}`, m.weapon === w, BARBETTES[w].tl)).join("")}</select>`;
    const pop = m.kind === "turret" ? `<label class="m"><input type="checkbox" data-rf="pop:${i}"${m.popUp ? " checked" : ""}> pop-up</label>` : "";
    return `<tr><td class="order">${i + 1} ${arrows(i)}</td><td>${mountSel}</td><td>${weapons}</td><td>${pop}</td><td class="num"><button type="button" class="small" data-rf="del:${i}">Remove</button></td></tr>`;
  }).join("");
  const num = (id: string, v: number, max?: number) => `<input type="number" class="tons" data-rf="${id}" min="0" step="1"${max !== undefined ? ` max="${max}"` : ""} value="${v}">`;
  const row = (label: string, a: string | number, b: string | number) => `<tr><td>${label}</td><td class="num">${a}</td><td class="num">${a === b ? b : `<b>${b}</b>`}</td></tr>`;
  const roles = [...new Set([...q.before.crew, ...q.after.crew].map((c) => c.label))];
  const crewOf = (s: typeof q.before, l: string) => s.crew.filter((c) => c.label === l).reduce((t, c) => t + c.count, 0);
  const dm = (n: number) => `DM${n >= 0 ? "+" : "−"}${Math.abs(n)}`;
  return `
    <details class="why how"><summary>How this works</summary><p class="note">Minor refits (High Guard) at a class A or B starport's shipyard: turrets and barbettes, sensors, computer, prospecting and boarding gear, fuel kit and accommodation. Fitting something costs 1.1 times its price; only taking something out, a tenth of what it cost. Each job takes a day for each MCr1 it costs (the book's build rate), less at a yard of TL12 and up (90% of the time at TL12, down to 50% at TL16), at least a day, one after another; the yard works on one ship's order at a time, so a refit waits its turn behind repairs and parts being replaced, and runs alongside the annual overhaul (house rule: the book's tenth of the ship's build time, however little is done, ran to weeks). Hull, armour, drives and power plant can't be changed.</p></details>
    <fieldset class="group"><legend>Hardpoints <span class="m">${hp.used} of ${hp.available} ${hp.firmpoints ? "firmpoints" : "hardpoints"} in use after</span></legend>
    ${f.mounts.length ? `<table class="trade refit"><tr><th>#</th><th>Mount</th><th>Weapons</th><th></th><th></th></tr>${rows}</table>
      <p class="m">The gunners take the guns in this order, the best gunner the first. Moving one up or down costs nothing and takes no time.</p>` : `<p class="note">No turrets or barbettes.</p>`}
    <p><button type="button" class="small" data-rf="add" ${hp.used >= hp.available ? `disabled title="Every hardpoint is in use"` : ""}>Add a turret</button>
      ${others.length ? `<span class="m">Also aboard, not refitted here: ${others.map((w) => esc(w.kind === "bay" ? `${w.size} bay` : w.kind === "pointDefence" ? "point defence" : w.kind === "blackGlobe" ? "black globe" : w.kind)).join(", ")}</span>` : ""}</p>
    </fieldset><fieldset class="group"><legend>Sensors and computer</legend>
    <p>Sensors <select data-rf="sensors">${SENSOR_GRADES.map((s) => opt(s, `${SENSORS[s].label} · ${dm(SENSORS[s].dm)} · ${SENSORS[s].tons} t, ${SENSORS[s].power} power · ${mcr(SENSORS[s].cost)}`, f.sensors === s, SENSORS[s].tl)).join("")}</select></p>
    ${design.computer ? `<p>Computer <select data-rf="proc">${computersFor(design).map((c) => opt(String(c.processing), `${c.label} · ${mcr(c.cost)}`, f.processing === c.processing, c.tl)).join("")}</select>
      <label class="m"><input type="checkbox" data-rf="fib"${f.fib ? " checked" : ""}> hardened (fib) against ion weapons, +50%</label></p>` : ""}
    <p><label><input type="checkbox" data-rf="drones"${f.repairDrones ? " checked" : ""}> Repair drones</label> <span class="m">1% of the hull, MCr0.2 a ton, TL10 · Auto-Repair software needs them</span></p>
    </fieldset><fieldset class="group"><legend>Prospecting and boarding</legend>
    <p><label><input type="checkbox" data-rf="suite"${f.mineralSuite ? " checked" : ""}> Mineral detection suite</label> <span class="m">1 t, MCr5, TL12 · a Prospect scan shows tonnage and traces, DM+2 with a densitometer (Improved or Advanced sensors)</span></p>
    <p>Mining drones ${num("mdrones", f.miningDrones)} sets <span class="m">10 t, MCr1, TL12 a set of five · they mine what prospecting finds</span></p>
    <p>Armoury ${num("armoury", f.armoury)} t <span class="m">MCr0.25 a ton · boarding or repelling boarders, DM+1 for armour and DM+1 for weapons against a ship without one</span></p>
    <p><label><input type="checkbox" data-rf="tube"${f.breachingTube ? " checked" : ""}> Breaching tube</label> <span class="m">3 t, MCr3 · DM+1 boarding a ship that can't manoeuvre</span></p>
    <p class="note">High Guard pp55-59.</p>
    </fieldset><fieldset class="group"><legend>Fuel kit</legend>
    <p><label><input type="checkbox" data-rf="scoops"${f.scoops ? " checked" : ""}> Fuel scoops</label> <span class="m">${design.hull.configuration === "streamlined" ? "free on a streamlined hull" : "MCr1, no tons"}</span></p>
    <p>Fuel processor ${num("processor", f.processorTons)} t <span class="m">each ton refines 20 t a day · MCr0.05 and 1 power a ton</span></p>
    <p>Extra tankage ${num("tank", f.extraFuelTons)} t <span class="m">over what the drives and plant need · only the tons</span></p>
    </fieldset><fieldset class="group"><legend>Accommodation</legend>
    <p>Staterooms ${num("staterooms", f.staterooms)} <span class="m">4 t, MCr0.5 each</span></p>
    <p><label><input type="checkbox" data-rf="double"${f.doubleOccupancy ? " checked" : ""}> Double occupancy</label> <span class="m">bunks in the staterooms, two crew to a room · free, and no time in the yard on its own (High Guard p24)</span></p>
    <p>Low berths ${num("low", f.lowBerths)} <span class="m">0.5 t, MCr0.05 each</span></p>
    <p>Barracks ${num("barracks", f.barracksTons)} t <span class="m">a ton sleeps a marine, MCr0.05 a ton · a marine post for each berth added or taken out (High Guard p51)</span></p>
    <p>Medical bays ${num("med", f.medicalBays, 3)} <span class="m">4 t, MCr2, 1 power each: the wounded get care in flight</span></p>
    <p>Brigs ${num("brigs", f.brigs)} <span class="m">4 t, MCr0.25 each, six prisoners · captives taken for a mission go there first (High Guard p52)</span></p>
    </fieldset><fieldset class="group"><legend>Hidden compartments</legend>
    <p>Concealed ${num("concealed", f.concealedTons, Math.floor(SHIP.tons * 0.05))} t <span class="m">up to 5% of the hull (${Math.floor(SHIP.tons * 0.05)} t) · Cr20,000 a ton · DM−4 to a search for what is stowed there</span></p>
    <p>In the fuel tanks ${num("fuelcomp", f.fuelCompartmentTons)} t <span class="m">their tons come out of the fuel tanks · Cr4,000 a ton · DM−6 to a search · reached only with the tanks a quarter full or less</span></p>
    <p class="note">High Guard pp50 and 62. Stow contraband in them from the hold, at Comms.</p>
    </fieldset><fieldset class="group"><legend>The refit</legend>
    ${q.jobs.length ? `<table class="trade"><tr><th>Work</th><th>In</th><th>Out</th><th class="num">Cost</th></tr>
      ${q.jobs.map((j) => `<tr><td>${CAT_LABEL[j.cat]}</td><td>${j.fit.map(esc).join(", ") || "—"}</td><td>${j.out.map(esc).join(", ") || "—"}</td><td class="num">${cr(j.cost)}</td></tr>`).join("")}
      <tr><td colspan="3"><b>${q.days ? `${q.days} day${q.days === 1 ? "" : "s"} in the yard${(g.ship.busy?.tasks ?? []).some((k) => k.yard) ? ", after the work already ordered" : ""}` : "No time in the yard"}</b>${ctx.surcharge > 1 ? ` <span class="loss">(+10%: the bank has flagged the ship)</span>` : ""}</td><td class="num"><b>${cr(q.cost)}</b></td></tr></table>
      <table class="trade"><tr><th>The ship</th><th class="num">Now</th><th class="num">After</th></tr>
        ${row("Cargo hold", `${q.hold[0]} t`, `${q.hold[1]} t`)}
        ${row("Fuel tanks", `${q.tanks[0]} t`, `${q.tanks[1]} t`)}
        ${row("Power, running (the plant makes)", `${q.power[0]} (${q.before.powerAvailable})`, `${q.power[1]} (${q.after.powerAvailable})`)}
        ${row("Staterooms · low berths", `${design.staterooms ?? 0} · ${design.lowBerths ?? 0}`, `${q.design.staterooms ?? 0} · ${q.design.lowBerths ?? 0}`)}
        ${row("Double occupancy", design.doubleOccupancy ? "yes" : "no", q.design.doubleOccupancy ? "yes" : "no")}
        ${(design.marines ?? 0) !== (q.design.marines ?? 0) ? row("Marine posts", design.marines ?? 0, q.design.marines ?? 0) : ""}
        ${roles.filter((l) => crewOf(q.before, l) !== crewOf(q.after, l)).map((l) => row(`Crew: ${esc(l)}`, crewOf(q.before, l), crewOf(q.after, l))).join("")}
        ${row("Worth", mcr(q.before.purchaseCost), mcr(q.after.purchaseCost))}
        ${row("Maintenance, four weeks", cr(q.before.maintenanceCost), cr(q.after.maintenanceCost))}
      </table>
      ${q.why.map((w) => `<p class="loss">${esc(w)}</p>`).join("")}${q.notes.map((w) => `<p class="m">${esc(w)}</p>`).join("")}
      ${bar ? `<p class="note">${esc(bar)}</p>` : ""}
      <p><button type="button" class="act" data-rf="order" ${bar || q.why.length ? "disabled" : ""}>Order the refit · ${cr(q.cost)}</button>
        <button type="button" class="small" data-rf="reset">Clear the changes</button></p>
      <p class="note">The mortgage stays on what the ship was bought for; what the refit adds to her worth counts when she is traded in. New posts (another gunner) show as vacant in Admin.</p>`
      : `<p class="note">Change something above to see what it costs. ${bar ? esc(bar) : ""}</p>`}</fieldset>`;
}

/** Why the hardpoints can't be moved up or down now, if they can't. */
function moveBlocked(g: GameState, design: NonNullable<ReturnType<typeof parseDesign>>, f: Fit): string | null {
  if (JSON.stringify(fitOf(design).mounts) !== JSON.stringify(f.mounts)) return "Order or clear the changes to the hardpoints first";
  if ((g.ship.busy?.tasks ?? []).some((t) => t.prospect?.kind === "mine")) return "Not while the drills are mining";
  return null;
}

/** Faults that name a mount, renamed as the mounts move (refit.ts moveMount): its name, and in its text. */
function renameMounts<T extends { mount?: string; text?: string }>(faults: T[], labels: ReadonlyMap<string, string>): T[] {
  if (!labels.size || !faults.some((x) => x.mount && labels.has(x.mount))) return faults;
  const lower = new Map([...labels].map(([a, b]) => [a.toLowerCase(), b.toLowerCase()]));
  const re = new RegExp([...labels.keys(), ...lower.keys()].map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  return faults.map((x) => x.mount && labels.has(x.mount)
    ? { ...x, mount: labels.get(x.mount)!, ...(x.text ? { text: x.text.replace(re, (s) => labels.get(s) ?? lower.get(s) ?? s) } : {}) }
    : x);
}

/** Wire the refit planner: every change redraws it; ordering pays, books the yard, saves the design and reloads. */
function wireRefit(b: HTMLElement, here: World): void {
  const box = b.querySelector<HTMLElement>("#refit");
  if (!box) return;
  const redraw = () => { box.innerHTML = refitHtml(S.game!, here); };
  const change = (el: HTMLInputElement | HTMLSelectElement | HTMLButtonElement) => {
    const key = el.dataset.rf;
    if (!key || !refitDraft) return;
    const f = refitDraft.fit, [k, a, c] = key.split(":"), i = Number(a), v = el.value;
    const n = Math.max(0, Math.floor(Number(v) || 0));
    if (k === "mount") {
      const m = f.mounts[i]!;
      if (v === "barbette") f.mounts[i] = { kind: "barbette", weapon: "pulseLaser" };
      else { const was = m.kind === "turret" ? m.weapons : []; f.mounts[i] = { kind: "turret", mount: v as MountKind, weapons: was.slice(0, MOUNTS[v as MountKind].weapons), popUp: m.kind === "turret" && m.popUp }; }
    } else if (k === "w") {
      const m = f.mounts[i]!;
      if (m.kind === "turret") { const w: (TurretWeapon | "")[] = [...m.weapons]; w[Number(c)] = v as TurretWeapon | ""; m.weapons = w.filter((x): x is TurretWeapon => !!x); }
    } else if (k === "bw") f.mounts[i] = { kind: "barbette", weapon: v as BarbetteWeapon };
    else if (k === "pop") { const m = f.mounts[i]!; if (m.kind === "turret") m.popUp = (el as HTMLInputElement).checked; }
    else if (k === "del") f.mounts.splice(i, 1);
    else if (k === "add") f.mounts.push({ kind: "turret", mount: "single", weapons: [], popUp: false });
    else if (k === "sensors") f.sensors = v as Fit["sensors"];
    else if (k === "proc") f.processing = Number(v);
    else if (k === "fib") f.fib = (el as HTMLInputElement).checked;
    else if (k === "drones") f.repairDrones = (el as HTMLInputElement).checked;
    else if (k === "scoops") f.scoops = (el as HTMLInputElement).checked;
    else if (k === "processor") f.processorTons = n;
    else if (k === "tank") f.extraFuelTons = n;
    else if (k === "staterooms") f.staterooms = n;
    else if (k === "double") f.doubleOccupancy = (el as HTMLInputElement).checked;
    else if (k === "low") f.lowBerths = n;
    else if (k === "med") f.medicalBays = Math.min(3, n);
    else if (k === "brigs") f.brigs = n;
    else if (k === "barracks") f.barracksTons = n;
    else if (k === "suite") f.mineralSuite = (el as HTMLInputElement).checked;
    else if (k === "mdrones") f.miningDrones = n;
    else if (k === "armoury") f.armoury = n;
    else if (k === "tube") f.breachingTube = (el as HTMLInputElement).checked;
    else if (k === "concealed") f.concealedTons = Math.min(Math.floor(SHIP.tons * 0.05), n);
    else if (k === "fuelcomp") f.fuelCompartmentTons = n;
    else if (k === "reset") refitDraft = null;
    else if (k === "up" || k === "down") {
      const choice = readShipChoice(), design = parseDesign(choice.design)!, g = S.game!;
      if (moveBlocked(g, design, f)) return;
      const r = moveMount(design, i, k === "up" ? i - 1 : i + 1);
      writeShipChoice({ design: serialiseDesign(r.design) });
      // The plan keeps its other changes, over the ship as she is now.
      refitDraft = { base: readShipChoice().design, fit: { ...f, mounts: fitOf(r.design).mounts } };
      const faults = renameMounts(g.ship.faults ?? [], r.labels);
      if (faults !== g.ship.faults) { writeGame({ ...g, ship: { ...g.ship, faults } }); return; }
    }
    else if (k === "order") {
      const design = parseDesign(readShipChoice().design)!, g = S.game!;
      const q = quoteRefit(design, f, refitContext(g, here));
      if (refitBar(g, here) || q.why.length || !q.jobs.length) return;
      if (!confirm(`Order the refit?

${q.jobs.map((j) => `${CAT_LABEL[j.cat]}: ${[...j.fit.map((x) => `in ${x}`), ...j.out.map((x) => `out ${x}`)].join(", ")}`).join("\n")}

${q.cost ? `Cr${q.cost.toLocaleString()}` : "No charge"}, and ${q.days ? `${q.days} day${q.days === 1 ? "" : "s"} in the yard` : "no time in the yard"}. Both windows reload with the refitted ship.`)) return;
      writeGame(orderRefit(g, q, SHIP.cost, here.name));
      refitDraft = null;
      writeShipChoice({ design: serialiseDesign(q.design) }); location.reload();
      return;
    }
    redraw();
  };
  box.addEventListener("change", (e) => { const el = (e.target as HTMLElement).closest<HTMLInputElement | HTMLSelectElement>("[data-rf]"); if (el && el.tagName !== "BUTTON") change(el); });
  box.addEventListener("click", (e) => { const el = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-rf]"); if (el && !el.disabled) change(el); });
}

/** In a fight, Engineering's damage report: what has been hit, how badly, what it does, and what is being done about it. */
function damageReport(c: CombatState): string {
  const me = c.ships.player;
  /** Damage the engineer can't touch in a fight (Core p171: hull and lost things need a yard or time). */
  const notInFight = new Set(["hull", "cargo", "fuel", "crew"]);
  const hit = LOCATIONS.filter((l) => (me.crits[l] ?? 0) > 0);
  const patched = LOCATIONS.filter((l) => (me.patched?.[l] ?? 0) > 0 && !(me.crits[l] ?? 0));
  const armourMax = me.armourMax ?? me.armour;
  const rows = [
    ...hit.map((l) => {
      const sev = me.crits[l]!, work = c.repairs[`player|${l}`] ?? 0;
      const status = !repairable(l, sev) ? (l === "weapon" ? "Each turret is repaired on its own" : notInFight.has(l) ? "Can't be fixed in the fight" : "Destroyed: to be replaced at a shipyard") : `${esc(me.crew.engineer.name)}, Engineer 8+ at DM${me.crew.engineer.dm - sev + work >= 0 ? "+" : "−"}${Math.abs(me.crew.engineer.dm - sev + work)}${work ? ` (+${work} for the work so far)` : ""}: ${Math.round(chance(me.crew.engineer.dm - sev + work) * 100)}% a try`;
      return `<tr><td class="loss">${LOCATION_NAME[l]}</td><td>Severity ${sev}</td><td>${esc(critEffect(l, sev))}</td><td>${status}</td></tr>`;
    }),
    ...patched.map((l) => `<tr><td>${LOCATION_NAME[l]}</td><td>Severity ${me.patched![l]}</td><td>${esc(critEffect(l, me.patched![l]!))}</td><td>Patched: holds for 1D hours</td></tr>`),
  ];
  const mountState = (m: (typeof me.mounts)[number]) => m.state === "ok" ? "ready" : m.state === "damaged" ? `<span class="loss">damaged (DM−1)</span>` : `<span class="loss">${m.state === "disabled" ? "knocked out" : "destroyed"}</span>`;
  return `
    <h3 class="red-head top">Damage control <span class="red-alert">${c.outcome ? "Stand down" : "Red alert"}</span></h3>
    <dl class="status">
      <dt>Hull</dt><dd${me.hull < me.hullMax ? ` class="loss"` : ""}>${me.hull} of ${me.hullMax} hull points</dd>
      <dt>Armour</dt><dd${me.armour < armourMax ? ` class="loss"` : ""}>${me.armour}${me.armour < armourMax ? ` of ${armourMax}` : ""}</dd>
      <dt>Thrust</dt><dd${thrustNow(c, "player") < me.thrust ? ` class="loss"` : ""}>${thrustNow(c, "player")} of ${me.thrust}</dd>
      <dt>Weapons</dt><dd>${me.mounts.map((m) => `${esc(m.label)}: ${mountState(m)}${m.groups.some((x) => x.sand) ? `, ${m.sand} sand` : ""}${m.groups.some((x) => x.missile) ? `, ${m.missiles} missiles` : ""}`).join("; ") || "none"}</dd>
      ${me.fuelLost > 0 ? `<dt>Fuel</dt><dd class="loss">${Math.round(me.fuelLost * 100)}% of the fuel lost</dd>` : ""}
      ${me.cargoLost > 0 ? `<dt>Cargo</dt><dd class="loss">${Math.round(me.cargoLost * 100)}% of the cargo lost</dd>` : ""}
      ${me.hurt > 0 ? `<dt>Crew</dt><dd class="loss">${me.hurt} hurt</dd>` : ""}
    </dl>
    ${rows.length ? `<table class="faults damage">
      <tr><th>Hit</th><th>How bad</th><th>Effect</th><th>Status</th></tr>${rows.join("")}</table>` : `<p class="note">No critical hits.</p>`}
    <p class="note">Repairs in the fight are ordered from Sensors, in the Actions step: the engineer's check is at DM−Severity, each failed try adding +1 to the next. A patch holds for 1D hours; the damage stays until it is properly repaired.</p>`;
}

/** Engineering: the ship's status and maintenance desk. */
function engineering(): () => void {
  const g = S.game!, u = S.universe!, here = hereOf(u, g);
  const cr = (n: number) => `Cr${Math.round(n).toLocaleString()}`;
  const ms = maintState(g);
  const atPort = atMarket(g) && canTrade(here);
  const atBase = atCorsairBase(g);
  // The port's feature and this period's event (ports.ts): dearer or cheaper stores and yard work, a missing service.
  const fx = atPort && !atBase ? portEffects(here, periodOf(g.date), portAt(u, g, here)) : null;
  const yard = atPort && hasShipyard(here.profile.starport) && fx?.lacks !== "shipyard";
  // Repairs (Core p257): A to C everything, D the hull only; a corsair base maintains its ships (corsair.ts): everything.
  // A port short of repairs (ports.ts): the hull only, or at class D none.
  const classFixes = atPort ? repairsAt(here.profile.starport) : null;
  const fixes = atBase ? "full" : fx?.lacks === "repairs" ? (classFixes === "full" ? "hull" : null) : classFixes;
  const yardName = atBase ? "the corsair base's yard" : "the starport's yard";
  const faults = g.ship.faults ?? [];
  const lost = hullLost(g);
  const used = cargoTons(g), free = SHIP.cargoCapacity - used;
  // Tons as shown: a tenth at most, rounded down (spares come in fifths of a ton, and the sums leave float dust like 9.0999…).
  const t1 = (x: number) => Math.floor(x * 10 + 1e-6) / 10;
  const pay = S.crew.reduce((t, m) => t + m.salary, 0);
  const moving = !!(g.ship.trip || g.ship.jump);
  /** Whether a fault (or the hull) is being worked on now. */
  const working = (id: string) => (g.ship.busy?.tasks ?? []).some((t) => (id === "hull" ? t.label === "Patching the hull" : t.repairing === id));
  const { system, names } = systemOfWorld(u, here, g.date);
  const bodies = bodiesFor(system, names, here);
  const at = bodyAt(g.ship.loc, bodies);
  // Flagged by the bank, services at Imperial A and B starports cost 10% more (not at a corsair base).
  const sur = atBase ? 1 : surchargeAt(g, here);
  // Stores (fuel, spare parts) and the yard (repairs, refits, the overhaul, spare parts) at the port's prices (ports.ts).
  const surStores = sur * (fx?.stores ?? 1), surYard = sur * (fx?.yard ?? 1), surSpares = sur * (fx?.stores ?? 1) * (fx?.yard ?? 1);
  // Engineering buys fuel at the port, and pumps water or melts ice once landed in the wilds (also at Piloting);
  // skimming a gas giant is flown, at Piloting only. A port short of fuel (ports.ts) sells none, or no refined.
  const fuel = g.ship.trip || g.ship.jump ? [] : fuelOptions(g, g.ship.loc, at, bodies.find((x) => x.main), surStores).filter((o) => !o.layer && o.task !== "")
    .filter((o) => o.task !== "Refuelling" || !(fx?.lacks === "fuel" || (fx?.lacks === "refined" && o.unrefined < o.fuel)));
  // Fuel only: what is on its way into the tanks and when, and when the processor will have refined it all.
  const unref = Math.min(g.ship.fuel, g.ship.unrefined ?? 0);
  const incoming = g.ship.busy ? tasksLeft(g.ship.busy).filter((t) => (t.fuel ?? 0) > 0) : [];
  const rate = refineRate();
  const arrivingRaw = incoming.reduce((s, t) => s + (t.unrefined ?? 0), 0);
  const lastIn = Math.max(0, ...incoming.map((t) => t.left));
  // Refining runs on what is aboard now; what is still coming can only be refined once it is in.
  const allRefined = rate > 0 && unref + arrivingRaw > 0.5 ? Math.max(unref / rate, arrivingRaw > 0 ? lastIn : 0) + arrivingRaw / rate : 0;
  const fuelHtml = `
    ${incoming.map((t) => `<p>${esc(t.label)}: <b>${Math.round(t.fuel ?? 0)} t</b>${(t.unrefined ?? 0) > 0.5 ? " unrefined" : ""} in the tanks in <b>${travelLabel(t.left)}</b>.</p>`).join("")}
    ${unref + arrivingRaw > 0.5 ? (rate > 0
      ? `<p>Refining: ${Math.round(unref)} t unrefined aboard${arrivingRaw > 0.5 ? `, ${Math.round(arrivingRaw)} t more coming` : ""}; all refined in <b>${travelLabel(allRefined)}</b>.</p>`
      : `<p class="loss">${Math.round(unref + arrivingRaw)} t unrefined, and no fuel processor to refine it.</p>`) : ""}
    ${unref > 0.5 ? `<p class="note">A jump uses refined fuel if there is enough; any unrefined in it is DM−2 on the jump roll.</p>` : ""}
    ${fuel.length ? fuelButtons(fuel) : incoming.length ? ""
      : g.ship.fuel >= SHIP.fuelCapacity - 0.5 ? `<p class="note">The tanks are full.</p>`
      : `<p class="note">No fuel to buy here. Class A and B starports sell refined fuel, C and D unrefined. Landed in the wilds by water or ice, it can be pumped aboard from here; skimming a gas giant is done at Piloting.</p>`}`;

  const maintHtml = ms.months
    ? `<p class="pay due">Maintenance ${ms.months === 1 ? "due" : `skipped ${ms.months} times (every four weeks)`}${ms.days < 0 ? ` since ${ms.due}` : " today"}: <b>${cr(ms.owed)}</b>
        <button type="button" class="act" id="paymaint" ${ms.canPay ? "" : `disabled title="The account is Cr${Math.max(0, ms.owed - g.ship.credits).toLocaleString()} short"`}>Pay for maintenance</button></p>`
    : `<p class="pay">Next maintenance ${ms.due}, in ${ms.days} day${ms.days === 1 ? "" : "s"}: ${cr(upkeepCost(g))} <span class="m">maintenance ${cr(maintenanceCost(g))} and life support ${cr(lifeSupportCost(g))}</span>.</p>`;
  const riskHtml = ms.risk
    ? `<p class="loss">While maintenance is skipped, every period rolls 2D + ${ms.risk}: on 8+ something breaks (${Math.round(chance(ms.risk) * 100)}% next period).</p>`
    : "";

  const etab = (id: EngTab, label: string) => `<button type="button" data-etab="${id}" class="${engTab === id ? "on" : ""}">${label}</button>`;
  const eshown = (id: EngTab) => (engTab === id ? "" : " hidden");
  const b = body(`${g.ship.combat ? damageReport(g.ship.combat) : ""}
    <nav class="subtabs">${etab("ship", "Ship")}${etab("refits", "Refits and software")}</nav>
    <div data-etab-panel="ship"${eshown("ship")}>
    ${repairNote ? `<p class="msg">${esc(repairNote)}</p>` : ""}
    <fieldset class="group"><legend>${esc(SHIP.type)} · ${esc(SHIP.name)}</legend>
    <dl class="status">
      <dt>Hull</dt><dd>${SHIP.tons.toLocaleString()} t, TL${SHIP.tl}${SHIP.streamline === "yes" ? ", streamlined" : SHIP.streamline === "partial" ? ", partially streamlined" : ", unstreamlined"} · ${SHIP.hullPoints - lost} of ${SHIP.hullPoints} hull points</dd>
      <dt>Manoeuvre drive</dt><dd>Thrust ${SHIP.thrust}${SHIP.thrust < SHIP.baseThrust ? ` <span class="loss">(of ${SHIP.baseThrust}: damaged)</span>` : ""}</dd>
      <dt>Jump drive</dt><dd>Jump-${SHIP.jump}${jumpDriveWorks(g) ? "" : ` <span class="loss">disabled</span>`}</dd>
      <dt>Power plant</dt><dd>${powerNow(g) < SHIP.power ? `${Math.round(powerNow(g))} of ${SHIP.power} Power <span class="loss">(damaged)</span>` : `${SHIP.power} Power`}; the jump drive needs ${Math.round(jumpPowerNeed())} to fire${jumpPowerShort(g) ? ` <span class="loss">: not enough</span>` : ""}</dd>
      <dt>Fuel</dt><dd>${Math.round(g.ship.fuel)} of ${SHIP.fuelCapacity} t: ${Math.round(g.ship.fuel - Math.min(g.ship.fuel, g.ship.unrefined ?? 0))} t refined, ${Math.round(Math.min(g.ship.fuel, g.ship.unrefined ?? 0))} t unrefined</dd>
      <dt>Fuel kit</dt><dd>${[SHIP.fuelScoops ? "fuel scoops" : "", SHIP.processorTons ? `${SHIP.processorTons} t processor (${SHIP.processorTons * 20} t a day)` : ""].filter(Boolean).join(", ") || "none"}</dd>
      <dt>Hold</dt><dd>${t1(used)} of ${SHIP.cargoCapacity} t, ${t1(g.ship.spares)} t of it spare parts</dd>
    </dl></fieldset>
    <fieldset class="group"><legend>Fuel</legend>${fuelHtml}</fieldset>
    <fieldset class="group"><legend>Faults</legend>
    ${faults.length || lost ? `<table class="faults">
      ${faults.map((f) => { return f.destroyed
        ? `<tr><td class="loss">${esc(f.text)}<span class="m">since ${f.since}</span></td>
        <td>A shipyard (class A or B): ${f.replaceCost ? cr(replacePrice(f)) : "price on asking"}, ${replaceDays(f, worldTL(here.uwp ?? ""))} day${replaceDays(f, worldTL(here.uwp ?? "")) === 1 ? "" : "s"}<span class="m">after the yard's other work</span></td>
        <td class="num"><button type="button" class="small" data-replace="${f.id}" ${!yard ? `disabled title="Only at a shipyard"` : working(f.id) ? `disabled title="Ordered: under way or waiting its turn"` : g.ship.credits < replacePrice(f) ? `disabled title="Not enough credits"` : ""}>Replace</button></td></tr>`
        : `<tr><td class="loss">${esc(f.text)}<span class="m">since ${f.since}${(f.severity ?? 1) > 1 ? ` · Severity ${f.severity}` : ""}</span></td>
        <td>${esc(repairerText(g, S.crew, f.kind))} vs 8+, ${Math.round(repairChance(g, S.crew, f) * 100)}% a try${g.ship.spares < 1 ? `<span class="m loss">${g.ship.spares > 0 ? `only ${t1(g.ship.spares)} t of spares aboard` : "no spare parts aboard"}: only the better rolls need ${g.ship.spares > 0 ? "so few" : "none"}</span>` : ""}</td>
        <td class="num"><button type="button" class="small" data-repair="${f.id}" ${moving ? `disabled title="Not while under way"` : working(f.id) ? `disabled title="Being worked on"` : repairChance(g, S.crew, f) === 0 ? `disabled title="Not without more spare parts"` : ""}>Repair</button></td></tr>`; }).join("")}
      ${lost ? `<tr><td class="loss">${lost} hull point${lost === 1 ? "" : "s"} lost</td><td>${(() => { const h = repairerFor(S.crew, "hull"), team = hullTeam(S.crew), hrs = hullHours(lost, team.length); return `${esc(repairerText(g, S.crew, "hull"))} vs 6+ (Routine), ${Math.round(chance2D(repairDM(g, h, true), 6) * 100)}% a try; up to 1 t of spares and an hour a point${team.length > 1 ? `, ${team.length} with Mechanic working side by side (${esc(team.map((r) => r.who?.name ?? "").join(", "))})` : ""}: about ${hrs} hour${hrs === 1 ? "" : "s"}`; })()}</td>
        <td class="num"><button type="button" class="small" id="repairhull" ${moving ? `disabled title="Not while under way: once the ship has stopped"` : sparesFree(g) < 1 ? `disabled title="${g.ship.spares < 1 ? "No spare parts aboard" : "The spare parts aboard are for the repairs under way"}"` : working("hull") ? `disabled title="Already being patched"` : ""}>Patch the hull</button></td></tr>` : ""}
      </table>
      <p class="note">A repair is an Average (8+) check taking up to 6 hours (1D); it needs up to a ton of spare parts (fewer the better the check). Whoever aboard does it best does it: Engineer in the part's speciality (another speciality counts as 0) or Mechanic, with the better of their characteristics; the hull is patched with Mechanic. The log keeps every roll.</p>
      ${(() => { const q = yardRepairQuote(g, surYard, fixes === "hull"); if (!q.hull && !q.faults.length) return fixes === "hull" && (g.ship.faults ?? []).length ? `<p class="note">${esc(here.name)}'s starport has limited repair facilities: the hull only.</p>` : "";
        return fixes ? `<p class="pay">Or have ${yardName} do it${fixes === "hull" ? " (the hull only here)" : ""}: ${[q.hull ? `${q.hull} hull point${q.hull === 1 ? "" : "s"}` : "", q.faults.length ? `${q.faults.length} fault${q.faults.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ")}, <b>${cr(q.cost)}</b>, ${hoursText(q.hours)}
          <button type="button" class="act" id="yardrepair" ${moving ? `disabled title="Not while under way"` : (g.ship.busy?.tasks ?? []).some((k) => k.label === "Shipyard repairs") ? `disabled title="Under way now"` : g.ship.credits < q.cost ? `disabled title="Not enough credits"` : ""}>Shipyard repairs</button></p>
          <p class="note">The yard supplies the parts (at the spares price, plus 10% for the work) and its own people: no spares from the hold, no rolls. Destroyed parts are replaced separately.</p>`
          : `<p class="note">A starport can do this for a price: class A to C everything, class D the hull only.</p>`; })()}
      ` : `<p class="note">No faults reported. Repairs would fall to ${esc(repairerText(g, S.crew, "jdrive"))} for the jump drive, and the hull to ${esc(repairerText(g, S.crew, "hull"))}.</p>`}</fieldset>
    ${running(g).filter((p) => p.mission.rescue?.found && p.mission.rescue.faults?.length && p.mission.rescue.at === g.at && !p.mission.rescue.crewed && !p.mission.rescue.salvaged && !p.mission.rescue.stripped).map((p) => {
      // A crippled ship found on a search and rescue (missionplay.ts): her faults, repaired with our crew and spares.
      const r = p.mission.rescue!, apart = besideBlock(g, p, herKm(g, p));
      const busy = (g.ship.busy?.tasks ?? []).some((t) => t.herFix || t.label.startsWith("Repairing her "));
      const why = apart ? apart : busy ? "Already working on her" : sparesFree(g) <= 0 ? "No spare parts free" : null;
      return `<fieldset class="group"><legend>The ${esc(r.ship.name)}'s damage <span class="m">${esc(p.who)}'s mission</span></legend><table class="faults">
        ${r.faults!.map((f) => `<tr><td class="loss">${esc(HER_FAULT[f.kind])}<span class="m">${f.destroyed ? "destroyed" : `Severity ${f.severity}`}</span></td>
          <td>${f.destroyed ? "Only a shipyard can replace it." : `${esc(repairerText(g, S.crew, f.kind === "hull" ? "hull" : f.kind === "sensors" ? "power" : f.kind))} vs 8+`}</td>
          <td class="num">${f.destroyed ? "" : `<button type="button" class="small" data-herfix="${esc(f.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Repair</button>`}</td></tr>`).join("")}
        </table><p class="note">${esc(fitToMove(r, p.at) ?? "Fit to move: put a prize crew aboard from Comms, Contacts.")}</p></fieldset>`; }).join("")}
    ${dronesHtml(g, atStarport(g.ship.loc) && !g.ship.trip)}
    <fieldset class="group"><legend>Maintenance</legend>
    ${maintHtml}${riskHtml}
    <p>Annual overhaul at a shipyard (a class A or B starport): last ${g.ship.lastOverhaul}, due by ${ms.overhaulDue}${ms.overhaulLate
        ? ` <span class="loss">(${ms.overhaulLate} four-week period${ms.overhaulLate === 1 ? "" : "s"} overdue)</span>`
        : ` <span class="${ms.overhaulDays <= 28 ? "soon" : ""}">(${ms.overhaulDays === 0 ? "today" : `in ${ms.overhaulDays} day${ms.overhaulDays === 1 ? "" : "s"}`})</span>`}.
      ${yard ? `<button type="button" class="small" id="overhaul" ${(g.ship.busy?.tasks ?? []).some((t) => t.label === "Annual overhaul") ? "disabled title=\"Under way now\"" : ""}>Overhaul here · ${cr((ms.owed || upkeepCost(g)) * surYard)} · two weeks</button>` : ""}</p>
    <details class="why how"><summary>How this works</summary><p class="note">The overhaul keeps the ship in the yard for two weeks (Classic Traveller's figure; the 2022 books give none). Berthing is charged weekly meanwhile; the bridge HUD can fast-forward it.</p></details>
    ${sur > 1 ? `<p class="loss">The bank has flagged the ship for missed mortgage payments: services at this starport cost 10% more.</p>` : ""}
    ${fx ? portPricesNote(fx) : ""}
    <p class="note">Automatic payment is ${readSettings().autoPayMaintenance ? "on" : "off"} (Settings).</p>
    </fieldset><fieldset class="group"><legend>Spare parts</legend>
    <p class="${g.ship.spares < 1 ? "soon" : ""}">Aboard: <b>${t1(g.ship.spares)} t</b>${g.ship.spares < 1 ? " (repairs need up to a ton each, the better the roll the less)" : ""} · ${t1(free)} t free in the hold</p>
    ${atPort || atBase ? (() => { const most = Math.floor(free * 5) / 5, start = Math.min(1, most), price = Math.round(SPARES_PRICE * surSpares);
      return `<p><input type="range" class="slider" id="sparetons" min="0.2" step="0.2" max="${Math.max(0.2, most)}" value="${Math.max(0.2, start)}" data-price="${price}" ${most >= 0.2 ? "" : "disabled"}><output>${Math.max(0.2, start)}</output> t at ${cr(price)} a ton
      <button type="button" class="small" id="buyspares" ${most >= 0.2 ? "" : `disabled title="The hold is full"`}>${buyLabel(Math.max(0.2, start), price)}</button></p>`
      // Parts a repair under way will use aren't for sale (upkeep.ts sparesFree).
      + (() => { const have = Math.floor(sparesFree(g) * 5 + 1e-6) / 5, back = Math.round(SPARES_PRICE * SPARES_RESALE);
        return have >= 0.2 ? `<p><input type="range" class="slider" id="selltons" min="0.2" step="0.2" max="${have}" value="0.2" data-price="${back}" data-verb="Sell"><output>0.2</output> t at ${cr(back)} a ton, half the price
      <button type="button" class="small" id="sellspares">${buyLabel(0.2, back, "Sell")}</button></p>` : ""; })(); })() : `<p class="note">Bought and sold at starports.</p>`}
    </fieldset><fieldset class="group"><legend>Running costs, every four weeks</legend>
    <dl class="status"><dt>Salaries</dt><dd>${cr(pay)}</dd><dt>Maintenance</dt><dd>${cr(maintenanceCost(g))}</dd>
      <dt>Life support</dt><dd>${cr(lifeSupportCost(g))} <span class="m">Cr1,000 for each of ${SHIP.staterooms} staterooms and each of ${S.crew.filter((m) => !m.dead).length} crew</span></dd>
      <dt>Mortgage</dt><dd>${cr((mortgageState(g).left > 0 ? mortgageState(g).payment : 0))}</dd>
      <dt>Total</dt><dd><b>${cr(pay + upkeepCost(g) + (mortgageState(g).left > 0 ? mortgageState(g).payment : 0))}</b></dd></dl>
    <p class="note">Maintenance and life support are one bill. Berthing is charged weekly while docked or landed at a starport (see the log).</p></fieldset>
    </div>
    <div data-etab-panel="refits"${eshown("refits")}>
    <div id="refit">${refitHtml(g, here)}</div>
    <fieldset class="group"><legend>Software</legend>
    ${(() => {
      const sold = atPort && /^[AB]/.test(here.uwp ?? ""), tl = worldTL(here.uwp ?? "");
      const offers = sold ? softwareOffers(g, tl, sur) : [];
      const aboard = softwareAboard(g);
      return `<p>Computer: Processing ${SHIP.processing}, ${bandwidthUsed(g)} of it in use · sensors ${esc(SHIP.sensors)} (DM${SHIP.sensorDM >= 0 ? "+" : "−"}${Math.abs(SHIP.sensorDM)} to every sensor check)${SHIP.repairDrones ? " · repair drones aboard" : ""}</p>
      <table class="trade"><tr><th>Aboard</th><th class="num">Bandwidth</th><th>In a fight</th><th></th></tr>
        ${aboard.map((x) => `<tr><td>${esc(x.label)}${x.runs ? "" : `<span class="m${x.short ? " loss" : ""}">not running: ${esc(x.why ?? "")}</span>`}</td>
          <td class="num">${x.apart ? `<span title="Jump Control is weighed on its own, not against the rest">${x.bandwidth} <span class="m">apart</span></span>`
            : x.runs ? `${x.bandwidth}` : `<span class="m">${x.bandwidth}</span>`}</td>
          <td>${x.pkg ? `<span class="m">${esc(SOFTWARE_DOES[x.pkg](x.level!))}${x.pkg === "autoRepair" && !SHIP.repairDrones ? " (no repair drones aboard: it does nothing)" : ""}</span>` : `<span class="m">nothing in a fight</span>`}</td>
          <td class="num">${!x.pkg ? "" : x.runs ? `<button type="button" class="small" data-softrun="${x.pkg}:0">Switch off</button>`
            : `<button type="button" class="small" data-softlevel="${x.pkg}:${x.level}" ${x.fits ? "" : `disabled title="The computer hasn't the room for it beside what runs before it"`}>Run this</button>`}</td></tr>`).join("")}</table>
      <p class="note">Each package runs, in the order listed, at the highest level owned that the computer has the bandwidth for beside the rest; Run this picks a lower one instead. Every level bought is kept, so a lower one can run on a smaller computer. Switch one off to make room for another: Fire Control and Advanced Fire Control don't add together.</p>
      ${sold ? `<table class="trade"><tr><th>For sale</th><th class="num">TL</th><th class="num">Bandwidth</th><th class="num">Price</th><th></th></tr>
        ${offers.map((o) => `<tr${o.owned ? ` class="owned"` : ""}><td>${esc(o.label)}<span class="m">${esc(o.does)}${o.displaces ? `<span class="loss"> · would stop ${esc(o.displaces.join(" and "))} running</span>` : ""}</span></td><td class="num">${o.tl}</td><td class="num">${o.bandwidth}</td><td class="num">${cr(o.cost)}</td>
          <td class="num"><button type="button" class="small" data-software="${o.pkg}:${o.level}" ${o.why ? `disabled title="${esc(o.why)}"` : ""}>${o.owned ? "Owned" : "Buy"}</button></td></tr>`).join("")}</table>
        <p class="note">A level bought is kept beside those owned already. Everything but Jump Control shares the computer's Processing (Core p161, High Guard pp72-75). Auto-Repair needs repair drones: fit them above.</p>`
        : `<p class="note">Ship software is sold at class A and B starports.</p>`}`;
    })()}</fieldset>
    <fieldset class="group"><legend>Expert software</legend>
    ${(() => {
      const sold = atPort && /^[AB]/.test(here.uwp ?? ""), owned = expertsOwned(g), running = expertsRunning(g);
      const rows = EXPERT_SKILLS.filter((s) => owned[s]).map((s) => `<tr><td>Expert ${esc(s)}/${owned[s]}${running[s] ? "" : `<span class="m loss">not running: no room on the computer</span>`}</td>
        <td class="num">${owned[s]}</td><td><span class="m">${esc(expertDoes(s, owned[s]!))}</span></td></tr>`).join("");
      return `<p class="note">Expert software mimics a skill (Core p110): someone without the skill checks as if they had it at the package's level less one; someone with it gets DM+1. Only checks made with INT or EDU. ${canRunExperts() ? "The ship's Intellect package runs it, with the bandwidth the ship software leaves." : `<span class="loss">The ship's computer has no Intellect package, so it can't run Expert software.</span>`}</p>
      ${rows ? `<table class="trade"><tr><th>Aboard</th><th class="num">Bandwidth</th><th>Does</th></tr>${rows}</table>` : `<p class="m">None aboard.</p>`}
      ${sold ? `<div class="row"><select id="expskill">${EXPERT_SKILLS.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("")}</select>
        <select id="explevel">${EXPERT_LEVELS.map((l) => `<option value="${l}">/${l}</option>`).join("")}</select>
        <button type="button" class="small" id="buyexpert">Buy</button> <span class="m" id="expwhy"></span></div>`
        : `<p class="note">Expert software is sold at class A and B starports.</p>`}`;
    })()}</fieldset>
    </div>`);
  wireRefit(b, here);
  // Expert software: the price and whether it can be had, for the skill and level picked.
  const expSkill = b.querySelector<HTMLSelectElement>("#expskill"), expLevel = b.querySelector<HTMLSelectElement>("#explevel");
  const expOffer = () => expertOffers(S.game!, worldTL(here.uwp ?? ""), sur).find((o) => o.skill === expSkill!.value && o.level === Number(expLevel!.value));
  const expShow = () => {
    const o = expOffer(), btn = b.querySelector<HTMLButtonElement>("#buyexpert")!, why = b.querySelector<HTMLElement>("#expwhy")!;
    if (!o) return;
    btn.textContent = o.owned ? "Owned" : `Buy for ${cr(o.cost)}`;
    btn.disabled = !!o.why;
    why.textContent = o.why ?? `TL${o.tl}, bandwidth ${o.bandwidth}: ${expertDoes(o.skill, o.level)}`;
  };
  if (expSkill && expLevel) {
    expSkill.addEventListener("change", expShow);
    expLevel.addEventListener("change", expShow);
    expShow();
    b.querySelector<HTMLButtonElement>("#buyexpert")!.addEventListener("click", () => {
      const o = expOffer();
      if (!o || o.why || !confirm(`Buy ${o.label} for the ship's computer?\n\nCr${o.cost.toLocaleString()}.`)) return;
      const next = buyExpert(S.game!, o.skill, o.level, worldTL(here.uwp ?? ""), sur); if (next) writeGame(next);
    });
  }
  for (const t of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-etab]")) {
    t.addEventListener("click", () => {
      engTab = t.dataset.etab as EngTab;
      for (const x of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-etab]")) x.classList.toggle("on", x === t);
      for (const panel of b.querySelectorAll<HTMLElement>("[data-etab-panel]")) panel.hidden = panel.dataset.etabPanel !== engTab;
    });
  }

  repairNote = "";
  let attempt = 0;
  const msg = (t: string) => { repairNote = t; };
  wireFuel(b, fuel);
  b.querySelector<HTMLInputElement>("#sparetons")?.addEventListener("input", (e) => updateBuyLabel(e.target as HTMLInputElement));
  b.querySelector<HTMLInputElement>("#selltons")?.addEventListener("input", (e) => updateBuyLabel(e.target as HTMLInputElement));
  b.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
    if (!el || el.disabled) return;
    if (el.dataset.fuel) {
      return; // wireFuel handles it
    } else if (el.id === "paymaint") {
      const next = payMaintenance(S.game!); if (next) writeGame(next);
    } else if (el.id === "overhaul") {
      const cost = Math.round((maintState(S.game!).owed || upkeepCost(S.game!)) * surYard);
      if (!confirm(`Overhaul the ship here?

Cr${cost.toLocaleString()}, and the ship stays in the yard for two weeks (berthing is charged weekly meanwhile).`)) return;
      const next = overhaul(S.game!, surYard); if (next) writeGame(next);
    } else if (el.id === "sellspares") {
      const t = Math.round(Number(b.querySelector<HTMLInputElement>("#selltons")!.value) * 10) / 10;
      const next = sellSpares(S.game!, t); if (next) writeGame(next);
    } else if (el.id === "buyspares") {
      const t = Math.round(Number(b.querySelector<HTMLInputElement>("#sparetons")!.value) * 10) / 10;
      const next = buySpares(S.game!, t, free, surSpares); if (next) writeGame(next);
    } else if (el.id === "yardrepair") {
      const hullOnly = fixes === "hull", q = yardRepairQuote(S.game!, surYard, hullOnly);
      if (!confirm(`Have ${yardName} repair the ship${hullOnly ? "'s hull" : ""}?

Cr${q.cost.toLocaleString()}, and ${hoursText(q.hours)} in the yard.`)) return;
      const next = yardRepair(S.game!, surYard, hullOnly, yardName); if (next) writeGame(next);
    } else if (el.dataset.softlevel) {
      const [pkg, level] = el.dataset.softlevel.split(":");
      writeGame(runSoftwareAt(S.game!, pkg as ForSale, Number(level)));
    } else if (el.dataset.softrun) {
      const [pkg, on] = el.dataset.softrun.split(":");
      writeGame(setSoftwareOn(S.game!, pkg as ForSale, on === "1"));
    } else if (el.dataset.software) {
      const [pkg, level] = el.dataset.software.split(":");
      const o = softwareOffers(S.game!, worldTL(here.uwp ?? ""), sur).find((x) => x.pkg === pkg && x.level === Number(level));
      if (!o || !confirm(`Buy ${o.label} for the ship's computer?

Cr${o.cost.toLocaleString()}.`)) return;
      const next = buySoftware(S.game!, pkg as ForSale, Number(level), worldTL(here.uwp ?? ""), sur); if (next) writeGame(next);
    } else if (el.dataset.replace) {
      const next = replaceAtYard(S.game!, el.dataset.replace, worldTL(here.uwp ?? "")); if (next) writeGame(next);
    } else if (el.dataset.repair) {
      // Short of spares, say so before the time is spent.
      const f = (S.game!.ship.faults ?? []).find((x) => x.id === el.dataset.repair);
      if (f && S.game!.ship.spares < 1 && !confirm(`${S.game!.ship.spares > 0 ? `Only ${Math.floor(S.game!.ship.spares * 10 + 1e-6) / 10} t of spare parts aboard` : "No spare parts aboard"}: the repair only works on a good enough roll (${Math.round(repairChance(S.game!, S.crew, f) * 100)}% a try). Spare parts are Cr100,000 a ton at a starport.

Try anyway?`)) return;
      const r = repair(S.game!, S.crew, el.dataset.repair, ++attempt + Math.floor(S.game!.hour * 60));
      msg(r.text); writeGame(r.g);
    } else if (el.dataset.herfix) {
      // Her fault's id is the mission's, then the part.
      const fault = el.dataset.herfix, job = fault.slice(0, fault.lastIndexOf("|"));
      const r = repairHer(stopBeside(S.game!), S.crew, job, fault, ++attempt + Math.floor(S.game!.hour * 60));
      msg(r.text); writeGame(r.g);
    } else if (el.id === "replace-drones") {
      const next = replaceDrones(S.game!); if (next) writeGame(next);
    } else if (el.id === "repairhull") {
      const r = repairHull(S.game!, S.crew, ++attempt + Math.floor(S.game!.hour * 60));
      msg(r.text); writeGame(r.g);
    }
  });

  // The jump-drive check, before each jump.
  const e = jumpEngineer(S.crew);
  const jdm = (e ? handOf(e, { skill: "Engineer", spec: "j-drive", stats: ["EDU"] }).dm : UNTRAINED) + moraleDM(g) + jumpConditions(g, 0).dms.reduce((t, x) => t + x.dm, 0);
  const last = g.ship.lastJump;
  const engSide = sidePanel("Engineering", `
    ${atStation("engineering")}
    <div data-hull></div>
    <h3>Jump drive</h3>
    <p>Each jump is an Easy (4+) Engineer (j-drive) check, EDU, with the plot's Effect carried over (DM+1 for a bare success, up to +3). ${esc(e?.name ?? "Nobody")} makes it ${Math.round(chance(jdm + 1, 4) * 100)}% of the time on a bare plot${maintState(g).months ? `, ${maintState(g).months} month${maintState(g).months === 1 ? "" : "s"} behind on maintenance` : ""}. Unrefined fuel is DM−2; jumping inside 100 diameters DM−4, inside 10 DM−8.</p>
    ${last ? `<h3>Last jump</h3><p>${esc(last.summary)}</p><ol class="log">${last.checks.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>` : ""}`);
  // Our ship herself at the top, as on Admin's Accounts (shipview.ts).
  engSide.querySelector("[data-hull]")?.replaceWith(...hullNodes());
  content.append(b, engSide);
  return () => {};
}

// ---- Settings ---------------------------------------------------------------

/** Every place in a system the ship can be put: in orbit, landed, docked, clear of the shadows. */
function placesIn(u: Universe, w: World, date: string): { label: string; loc: Location; key: string }[] {
  const { system, names } = systemOfWorld(u, w, date);
  const bodies = bodiesFor(system, names, w);
  const out: { label: string; loc: Location; key: string }[] = [];
  const add = (loc: Location) => out.push({ label: describe(loc, bodies), loc, key: `${loc.mode}|${bodyAt(loc, bodies).key}` });
  for (const b of bodies) {
    if (b.kind === "highport") { add({ mode: "docked", body: b.key }); continue; }
    if (isStation(b)) continue; // a base: restricted, reached from Piloting
    if (b.kind === "belt" && !b.main) continue;
    if (portOf(b)) add({ mode: "landed", body: b.key });
    add({ mode: "orbit", body: b.key });
  }
  add({ mode: "clear", body: "main" });
  return out;
}

/** "landed|o3": a location as placesIn keys it, whatever body key it was saved with. */
function placeKey(u: Universe, w: World, g: GameState): string {
  const { system, names } = systemOfWorld(u, w, g.date);
  const bodies = bodiesFor(system, names, w);
  return `${g.ship.loc.mode}|${bodyAt(g.ship.loc, bodies).key}`;
}

/** The Settings tab's Game section: the ship, the date, where, the funds. Anything can be changed, mid-game too. */
function gameSettings(): string {
  const g = S.game!, u = S.universe!;
  const here = hereOf(u, g);
  const choice = readShipChoice();
  const known = DESIGNS.findIndex((d) => d.text === choice.design);
  // The running clock, as the HUD shows it, not the time last saved.
  const t = now(g), h = Math.floor(t.hour), m = Math.floor((t.hour - h) * 60);
  return `
    <fieldset><legend>Ship</legend>
      <label class="row">Name <input type="text" id="g-name" value="${esc(SHIP.name)}" maxlength="40"></label>
      <label class="row">Design <select id="g-design">
        ${known < 0 ? `<option value="-1" selected>${esc(SHIP.type)} (from a file)</option>` : ""}
        ${DESIGNS.map((d, i) => ({ d, i })).filter(({ d, i }) => d.tons >= 100 || i === known).map(({ d, i }) => `<option value="${i}" ${i === known ? "selected" : ""}>${esc(d.name)} · ${d.tons.toLocaleString()} t</option>`).join("")}
      </select></label>
      <button type="button" class="small" id="g-loadship">Ship design from a file…</button>
      <input type="file" id="g-shipfile" accept=".ship,.json,application/json" hidden>
      <div id="g-shipask" hidden></div>
      <label class="row">Crewing <select id="g-crewing">
        <option value="commercial" ${SHIP.militaryCrew ? "" : "selected"}>Commercial${SHIP.military ? "" : " (as designed)"}</option>
        <option value="military" ${SHIP.militaryCrew ? "selected" : ""}>Military${SHIP.military ? " (as designed)" : ""}</option>
      </select></label>
      <p class="m">The Crew Requirements table's two columns (High Guard p23). Military adds a captain, three pilots rather than one, two gunners to a turret, barbette or screen, twice the maintenance crew and administrators, three times the sensor operators, and an officer for every ten crew rather than twenty; its medics count the crew alone, not the passengers. Bay and spinal weapons are crewed at the military rate either way. A design that sets its own crew keeps it, and Military adds the column's posts where it asks for more. Changing it reloads both windows and hires nobody: the posts it adds show as vacant in Admin, and crew it has no post for wait there.</p>
      <p class="m">${esc(SHIP.type)}: ${SHIP.tons.toLocaleString()} t, Thrust ${SHIP.thrust}, Jump-${SHIP.jump}, fuel ${SHIP.fuelCapacity} t, cargo ${SHIP.cargoCapacity} t${SHIP.streamlined ? ", streamlined" : ""}${SHIP.fuelScoops ? ", fuel scoops" : ""}. Another design reloads both windows. Nobody is hired for it: crew whose post it still has keep it, its other posts show as vacant in Admin (Hire, at a starport), and crew it has no post for wait there for another post or to be let go.</p>
    </fieldset>
    <fieldset><legend>Quirks</legend>
      ${Object.values(QUIRKS).map((q) => {
        const on = (g.ship.quirks ?? []).includes(q.id);
        const why = q.id === "computer" && !stepComputer(choice.design, on ? -1 : 1) ? (on ? "Her computer is the smallest of its kind already" : "Her computer is the best of its kind already") : "";
        return `<label class="row" title="${esc(why || q.effect)}"><input type="checkbox" data-quirk="${q.id}" ${on ? "checked" : ""} ${why ? "disabled" : ""}> ${esc(q.name)} <span class="m">${esc(q.effect)}</span></label>`;
      }).join("")}
      <p class="m">The Spacecraft Quirks table's Trader column (an older ship's). They belong to this ship: buying another at a yard, or picking a new ship above, gives her the new ship's quirks. An upgraded computer changes the design (her computer one up, or back down), and reloads both windows; severely damaged takes 10% off the hull when it is ticked (repairs put it back).</p>
    </fieldset>
    <fieldset><legend>Date and time</legend>
      <label class="row">Imperial date <input type="text" id="g-date" value="${t.date}" size="9"></label>
      <label class="row">Time <input type="time" id="g-time" value="${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}"></label>
      <p class="m" id="g-dateerr"></p>
    </fieldset>
    <fieldset><legend>Where</legend>
      <p class="m">Universe: <b>${esc(u.name)}</b> · ${esc(u.path)}</p>
      <button type="button" class="small" id="g-loaduni">Sector from a PlanetHex file…</button>
      <input type="file" id="g-unifile" accept=".sector,.subsector,.json" hidden>
      <button type="button" class="small" id="g-tmuni">Import from Traveller Map…</button>
      <button type="button" class="small" id="g-refresh" title="Fetch each sector again from travellermap.com, keeping the galaxy, the game and the ship where they are">Refresh fetched sectors</button>
      <button type="button" class="small" id="g-forget">Forget fetched sectors</button>
      <button type="button" class="small" data-app="planethex">Open PlanetHex</button>
      ${u.galaxy ? `<label class="row">A sector of your own <select id="g-ownsec"><option>…</option></select></label>
      <button type="button" class="small" id="g-ownload">Replace it with a PlanetHex file…</button>
      <input type="file" id="g-ownfile" accept=".sector,.json" hidden>
      <p class="m" id="g-ownlist">A PlanetHex sector of your own (Foreven is the players' to make) in place of travellermap.com's; the rest of the galaxy stays as it is. Refresh or Forget fetched sectors puts travellermap.com's back.</p>` : ""}
      <label class="row">Subsector <select id="g-sub">${subsectorChoices(u).map((c) => `<option value="${esc(c.key)}" ${c.key === subsectorKey(u, here) ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label>
      <label class="row">System <select id="g-sys"></select></label>
      <label class="row">Place <select id="g-place"></select></label>
      <button type="button" class="act" id="g-move">Move the ship there</button>
      <p class="m">Moving ends any manoeuvre, jump or plotted course.</p>
    </fieldset>
    <fieldset><legend>Funds</legend>
      <label class="row">Credits <input type="text" inputmode="numeric" class="money" id="g-credits" value="${Math.round(g.ship.credits).toLocaleString()}"></label>
      <label class="row">Mortgage repaid <input type="text" inputmode="numeric" class="money" id="g-repaid" value="${Math.round(g.ship.mortgageRepaid ?? 0).toLocaleString()}"></label>
      <p class="m">Of ${`Cr${mortgageState(g).total.toLocaleString()}`} owed in all on the ${esc(SHIP.type)} (its price, less the ship shares aboard, twice over). Set it to what the ship has already paid off.</p>
      <label class="row">Additional shares <input type="text" inputmode="numeric" class="money" id="g-extrashares" value="${Math.round(g.ship.extraShares ?? 0).toLocaleString()}"></label>
      <p class="m">Ship shares this ship counts besides the crew's (${crewPooledShares(g).toLocaleString()} pooled now): MCr1 each off the mortgage, and counted wherever ship shares are. Only ever changed here; paying the ship off leaves them as they are. They belong to this ship: changing to another, bought at a yard or picked above, clears them.</p>
    </fieldset>
    <fieldset><legend>Saved games</legend>
      <button type="button" class="act" id="g-save">Save game…</button>
      <label class="row"><input type="checkbox" id="g-chargen"${saveCrewAsCharGen() ? " checked" : ""}> Save the crew as Char-Gen characters too</label>
      <p class="m">Each of the crew as a .traveller file Traveller-Char-Gen opens, in a folder beside the saved game with its name and ".chargen" on the end. Saving over a game replaces the characters in its folder.</p>
      <button type="button" class="act" id="g-load">Load game…</button>
      <input type="file" id="g-loadfile" accept=".travellerone,.json,application/json" hidden>
      <p class="m">Save keeps a copy of this game in a file (Documents\\TravellerOne by default). Load replaces the game being played with a saved one. Either way the game in play keeps autosaving as before.</p>
    </fieldset>
    <fieldset><legend>New game</legend>
      <button type="button" class="act" id="g-new">Start a new game</button>
      <p class="m">The ship, its crew, the money and the voyage so far are lost: a new game begins in a Far Trader with a newly rolled crew, at the sector's most populous rich capital with a class A starport (Regina, in the Spinward Marches). Settings and the universe file are kept.</p>
    </fieldset>`;
}

function wireGameSettings(b: HTMLElement): void {
  const u = S.universe!;
  const $ = <T extends HTMLElement>(id: string) => b.querySelector<T>(`#${id}`)!;
  // Saved games: the game's text to a file, or a file's in place of this game (game.ts).
  const say = (t: string) => showMessage(t, /^(Could not|Not )/.test(t));
  const withCrew = $<HTMLInputElement>("g-chargen");
  withCrew.addEventListener("change", () => { try { localStorage.setItem(CHARGEN_PREF, withCrew.checked ? "1" : "0"); } catch { /* no storage */ } });
  $<HTMLButtonElement>("g-save").addEventListener("click", async () => {
    const text = saveGameText(galaxyHome(u));
    const name = `${SHIP.name} ${S.game!.date}.travellerone`.replace(/[\\/:*?"<>|]/g, "-");
    const files = withCrew.checked ? charGenFiles(text) : [];
    const them = `${files.length} crew as Char-Gen characters`;
    // In a plain browser, or an app started before saving was added: download it instead (the characters each on
    // their own: a page can't make a folder).
    const download = () => {
      downloadText(text, name);
      for (const f of files) downloadText(f.text, f.name);
      say(`Saved as ${name}${files.length ? ` and ${them}` : ""} (downloaded).`);
    };
    try {
      if (!window.traveller?.saveGame) { download(); return; }
      const at = await window.traveller.saveGame(text, name);
      if (!at) return;
      if (!files.length) { say(`Saved to ${at}.`); return; }
      try {
        if (!window.traveller.saveCharGen) throw new Error("No handler registered");
        const folder = await window.traveller.saveCharGen(at, files);
        say(`Saved to ${at}, and ${them} in ${folder}.`);
      } catch (err) {
        say(/No handler registered/.test(String(err))
          ? `Saved to ${at}. Could not save the crew as Char-Gen characters: restart TravellerOne (this window predates it) and save again.`
          : `Saved to ${at}. Could not save the crew as Char-Gen characters: ${errText(err)}`);
      }
    } catch (err) {
      if (/No handler registered/.test(String(err))) download();
      else say(`Could not save: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  const load = async (text: string, from: string) => {
    if (!confirm(`Load the game saved in ${from}?

The game being played now is replaced. Save it first if you want to keep it.`)) return;
    try {
      // Saved in a whole galaxy round another home sector: this one made round it first (its worlds' keys are bare).
      const home = savedHome(text);
      // Not moved, the save isn't loaded: its worlds' keys would be read against this home sector, and the ship put
      // somewhere else (the reload hid the message).
      if (home && home !== galaxyHome(u) && !(await rehomeGalaxy(home, say))) {
        say(`Could not load it: the galaxy's home couldn't be moved to ${home} (travellermap.com doesn't list it). The game being played is as it was.`);
        return;
      }
      loadGameText(text);
      location.reload();
    } catch (err) { say(`Could not load: ${errText(err)}`); }
  };
  const file = $<HTMLInputElement>("g-loadfile");
  file.addEventListener("change", async () => { const f = file.files?.[0]; if (f) load(await f.text(), f.name); file.value = ""; });
  $<HTMLButtonElement>("g-load").addEventListener("click", async () => {
    if (!window.traveller?.loadGame) { file.click(); return; }
    try {
      const r = await window.traveller.loadGame();
      if (r) load(r.text, r.path);
    } catch (err) {
      // An app started before loading was added: the browser's own file picker instead.
      if (/No handler registered/.test(String(err))) file.click();
      else say(`Could not load: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  // The sectors kept from travellermap.com (universe.ts forgetFetchedSectors): gone, to be fetched afresh.
  // Fetch the kept sectors again in place (universe.ts refreshFetchedSectors): the galaxy and the game stay as they are.
  $<HTMLButtonElement>("g-refresh").addEventListener("click", async () => {
    if (!confirm("Fetch every sector kept from travellermap.com again? The galaxy, the game in play, its crew and the settings are kept; the sectors are made afresh (with the published base kinds). Both windows reload.")) return;
    const btn = $<HTMLButtonElement>("g-refresh");
    btn.disabled = true;
    try {
      const names = await refreshFetchedSectors((t) => { btn.textContent = t; });
      showMessage(names.length ? `Fetched again: ${names.join(", ")}.` : "No sectors fetched from travellermap.com to refresh.");
      location.reload();
    } catch (err) { btn.disabled = false; btn.textContent = "Refresh fetched sectors"; showMessage(`Could not refresh the sectors: ${errText(err)}. Nothing was changed.`); }
  });
  // A sector of the player's own in place of travellermap.com's (universe.ts replaceSector): the ship's sector to begin with.
  if (u.galaxy) {
    const gx = u.galaxy, sel = $<HTMLSelectElement>("g-ownsec"), ownFile = $<HTMLInputElement>("g-ownfile");
    const shipSector = (gx.sectorOf.get(S.game!.at) ?? gx.sectors.find((x) => x.home))?.abbr;
    void Promise.all([replaceableSectors(), ownSectors()]).then(([list, own]) => {
      sel.innerHTML = list.map((x) => `<option value="${esc(x.abbreviation)}" ${x.abbreviation === shipSector ? "selected" : ""}>${esc(x.name)}${own.some((o) => o.abbr === x.abbreviation) ? " (your own)" : ""}</option>`).join("");
      if (own.length) $("g-ownlist").textContent = `Your own: ${own.map((o) => `${list.find((x) => x.abbreviation === o.abbr)?.name ?? o.abbr} (from ${o.path})`).join(", ")}. The rest are travellermap.com's. Refresh or Forget fetched sectors puts travellermap.com's back.`;
    }).catch((err) => { $("g-ownlist").textContent = `The list of sectors couldn't be read: ${errText(err)}`; });
    $("g-ownload").addEventListener("click", () => ownFile.click());
    ownFile.addEventListener("change", async () => {
      const f = ownFile.files?.[0];
      ownFile.value = "";
      if (!f) return;
      try {
        const text = await f.text(), abbr = sel.value, name = sel.selectedOptions[0]?.textContent?.replace(/ \(your own\)$/, "") ?? abbr;
        const from = sourceSectorOf(text), made = from && from !== abbr ? `

(The file says it was made from ${from}.)` : "";
        if (!confirm(`Put ${f.name} in place of ${name}?${made}

The rest of the galaxy stays as it is. If the ship is somewhere ${name} no longer has, she is put in orbit round the nearest world. Refresh or Forget fetched sectors puts travellermap.com's ${name} back. Both windows reload.`)) return;
        await replaceSector(abbr, f.name, text);
        location.reload();
      } catch (err) { showMessage(`Could not use that file: ${errText(err)}. Nothing was changed.`); }
    });
  }
  $<HTMLButtonElement>("g-forget").addEventListener("click", async () => {
    const galaxy = !!u.galaxy;
    const more = galaxy ? "\n\nThe whole galaxy is made of them, so the game goes back to the default sector file (or asks for a sector): import it again on Settings, under Where." : "";
    if (!confirm(`Forget every sector fetched from travellermap.com? They are fetched again when needed.${more}\n\nThe game in play, its crew and the settings are kept.`)) return;
    try {
      await forgetFetchedSectors();
      location.reload();
    } catch (err) { showMessage(`Could not forget the sectors: ${errText(err)}`); }
  });
  // A new game: everything about this one goes (game.ts newGame), and both windows start afresh.
  $<HTMLButtonElement>("g-new").addEventListener("click", () => {
    if (!confirm(`Start a new game?

The current game (the ${SHIP.name}, her crew, her money and everything done so far) will be lost unless you save it first: Cancel, then Save game… under Saved games on this tab.

OK starts the new game now. This cannot be undone.`)) return;
    newGame();
    location.reload();
  });
  // Ship: name and design.
  $<HTMLInputElement>("g-name").addEventListener("change", (e) => {
    const name = (e.target as HTMLInputElement).value.trim();
    if (name) { writeShipChoice({ name }); location.reload(); }
  });
  // Another design: a modification of this ship (her price, mortgage and shares stay as they are) or a new ship.
  const ask = $("g-shipask");
  const askKind = (design: string, label: string) => {
    let read: string;
    try { read = shipOf(design, SHIP.name).type; } catch (err) { showMessage(errText(err)); return; }
    ask.hidden = false;
    ask.innerHTML = `<p>Is <b>${esc(label || read)}</b> a modification of the ${esc(SHIP.type)}, or a new ship?</p>
      <p><button type="button" class="small" data-kind="mod">A modification</button> <button type="button" class="small" data-kind="new">A new ship</button> <button type="button" class="small" data-kind="cancel">Cancel</button></p>
      <p class="note">A modification keeps the ship's price, mortgage, ship shares, quirks and what refits have added to her worth: only the design changes. A new ship is priced at its design's cost, with no quirks and none of the old ship's additional shares; the mortgage is worked out again on that price.</p>`;
    ask.onclick = (ev) => {
      const kind = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-kind]")?.dataset.kind;
      if (!kind) return;
      if (kind === "cancel") { ask.hidden = true; ask.innerHTML = ""; $<HTMLSelectElement>("g-design").value = String(DESIGNS.findIndex((d) => d.text === readShipChoice().design)); return; }
      if (kind === "mod") {
        // The mortgage is lent on the price: pinned at what it is now, so the new design's cost changes nothing.
        writeGame({ ...S.game!, ship: { ...S.game!.ship, price: S.game!.ship.price ?? Math.round(SHIP.cost * 1_000_000) } });
      } else {
        // Picked here, not bought: the design's own price, no quirks, and none of the old ship's additional shares.
        const { price: _p, quirks: _q, extraShares: _x, refitValue: _v, ...rest } = (S.game!.ship.repossessed ? freshMortgage(S.game!) : S.game!).ship;
        writeGame({ ...S.game!, ship: rest });
      }
      try { writeShipChoice({ design }); location.reload(); } catch (err) { showMessage(errText(err)); }
    };
  };
  // Her crewing: the Military or Commercial column of the crew table (ship.ts ShipChoice.military).
  $<HTMLSelectElement>("g-crewing").addEventListener("change", (e) => {
    try { writeShipChoice({ military: (e.target as HTMLSelectElement).value === "military" }); location.reload(); } catch (err) { showMessage(errText(err)); }
  });
  $<HTMLSelectElement>("g-design").addEventListener("change", (e) => {
    const i = Number((e.target as HTMLSelectElement).value);
    if (i >= 0) askKind(DESIGNS[i]!.text, DESIGNS[i]!.name);
  });
  const shipFile = $<HTMLInputElement>("g-shipfile");
  $("g-loadship").addEventListener("click", () => shipFile.click());
  shipFile.addEventListener("change", async () => {
    const f = shipFile.files?.[0];
    if (!f) return;
    const design = await f.text();
    shipFile.value = "";
    askKind(design, "");
  });
  // Date and time.
  const setWhen = () => {
    const date = $<HTMLInputElement>("g-date").value.trim();
    const [hh, mm] = $<HTMLInputElement>("g-time").value.split(":").map(Number);
    if (!parseImperialDate(date)) { $("g-dateerr").textContent = "A date is three digits for the day (001 to 365), a dash and the year: 007-1105."; return; }
    $("g-dateerr").textContent = "";
    // Exactly this date and time: the idle clock starts again from it.
    const { idleSince: _i, ...ship } = S.game!.ship;
    writeGame({ ...S.game!, date, hour: (hh ?? 0) + (mm ?? 0) / 60, ship });
  };
  $("g-date").addEventListener("change", setWhen);
  $("g-time").addEventListener("change", setWhen);
  // Where: subsector, system, place.
  const sub = $<HTMLSelectElement>("g-sub"), sys = $<HTMLSelectElement>("g-sys"), place = $<HTMLSelectElement>("g-place");
  let places: { label: string; loc: Location; key: string }[] = [];
  const fillPlaces = () => {
    const w = u.byHex.get(sys.value);
    places = w ? placesIn(u, w, S.game!.date) : [];
    const atNow = w && w.at === S.game!.at ? placeKey(u, w, S.game!) : "";
    place.innerHTML = places.map((p, i) => `<option value="${i}" ${p.key === atNow ? "selected" : ""}>${esc(p.label)}</option>`).join("");
  };
  const fillSystems = () => {
    const ws = u.worlds.filter((w) => subsectorKey(u, w) === sub.value).sort((a, c) => a.at.localeCompare(c.at));
    sys.innerHTML = ws.map((w) => `<option value="${w.at}" ${w.at === S.game!.at ? "selected" : ""}>${w.at} ${esc(w.name)} · ${w.uwp}</option>`).join("");
    fillPlaces();
  };
  sub.addEventListener("change", fillSystems);
  sys.addEventListener("change", fillPlaces);
  fillSystems();
  $("g-move").addEventListener("click", () => {
    const p = places[Number(place.value)], w = u.byHex.get(sys.value);
    if (!p || !w) return;
    const { trip: _t, jump: _j, plot: _p, ...ship } = S.game!.ship;
    writeGame({ ...S.game!, at: w.at, ship: { ...ship, loc: p.loc } });
  });
  // Universe: a PlanetHex file, kept for both windows.
  const uniFile = $<HTMLInputElement>("g-unifile");
  $("g-loaduni").addEventListener("click", () => uniFile.click());
  uniFile.addEventListener("change", async () => {
    const f = uniFile.files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      const move = moveInto(fromText(text, f.name));
      await storeUniverse(f.name, text);
      move?.();
      location.reload();
    } catch (err) { showMessage(errText(err)); }
  });
  // A published sector picked from travellermap.com's list, this one picked to begin with, or a file of the player's own
  // (universe.ts pickUniverse).
  $<HTMLButtonElement>("g-tmuni").addEventListener("click", async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    try {
      const got = await pickUniverse((t) => showMessage(t, false), u.name);
      if (!got) return;
      const move = moveInto(await universeFrom(got.text, got.path));
      await storeUniverse(got.path, got.text);
      move?.();
      location.reload();
    } catch (err) { showMessage(`Could not import from travellermap.com: ${errText(err)}`); }
    finally { btn.disabled = false; }
  });
  // Quirks: ticked on or off. An upgraded computer is in the design; concealed compartments can't go with goods in them.
  b.querySelectorAll<HTMLInputElement>("input[data-quirk]").forEach((box) => box.addEventListener("change", () => {
    const id = box.dataset.quirk as QuirkId, on = box.checked, g = S.game!;
    const quirks = on ? [...(g.ship.quirks ?? []), id] : (g.ship.quirks ?? []).filter((q) => q !== id);
    if (!on && id === "smuggling") {
      const c = compartmentsOf(g), left = c.concealed - Math.max(1, Math.round(SHIP.tons * 0.02));
      if (c.inConcealed > left + 1e-9) { showMessage(`${c.inConcealed} t is stowed in the concealed compartments, which would leave ${left} t of them. Bring some out first (Comms).`); box.checked = true; return; }
    }
    const condition = on && id === "damaged" ? Math.max(0.3, (g.ship.condition ?? 1) - 0.1) : g.ship.condition;
    writeGame({ ...g, ship: { ...g.ship, quirks, ...(condition !== undefined ? { condition } : {}) } });
    if (id === "computer") {
      const design = stepComputer(readShipChoice().design, on ? 1 : -1);
      if (design) { writeShipChoice({ design }); location.reload(); }
    }
  }));
  // Funds: typed with thousands separators, kept as they are typed.
  moneyInput($<HTMLInputElement>("g-repaid"), (v) => writeGame({ ...S.game!, ship: { ...S.game!.ship, mortgageRepaid: Math.max(0, v) } }));
  moneyInput($<HTMLInputElement>("g-credits"), (v) => writeGame({ ...S.game!, ship: { ...S.game!.ship, credits: v } }));
  moneyInput($<HTMLInputElement>("g-extrashares"), (v) => writeGame({ ...S.game!, ship: { ...S.game!.ship, extraShares: Math.max(0, v) } }));
}

/**
 * A box for a sum of credits, shown with thousands separators (1,173,334) as it is typed:
 * anything but the digits (and a leading minus) is ignored, and the caret stays after the
 * same digit. `commit` gets the whole number when the box is changed.
 */
function moneyInput(box: HTMLInputElement, commit: (v: number) => void): void {
  const read = (t: string) => { const neg = t.trim().startsWith("-"), d = t.replace(/[^0-9]/g, ""); return d ? (neg ? -1 : 1) * Number(d) : NaN; };
  box.addEventListener("input", () => {
    const at = box.selectionStart ?? box.value.length;
    const digitsBefore = box.value.slice(0, at).replace(/[^0-9]/g, "").length;
    const v = read(box.value);
    if (!Number.isFinite(v)) return;
    box.value = v.toLocaleString();
    let i = 0, seen = 0;
    while (i < box.value.length && seen < digitsBefore) { if (/[0-9]/.test(box.value[i]!)) seen++; i++; }
    box.setSelectionRange(i, i);
  });
  box.addEventListener("change", () => {
    const v = read(box.value);
    if (Number.isFinite(v)) commit(Math.round(v));
  });
}

/**
 * A new universe file without the ship's world at her hex (no world there, or another: a different sector has its own
 * at the same hex numbers): she is put in empty space, clear of the jump shadow of the nearest world it has (the game has no empty hexes to be in), with anything under way dropped, and the player told
 * so (the bridge HUD, the log, and the terminal once it has reloaded): they can move her on Settings, under Where.
 */
const MOVED_NOTE_KEY = "traveller1.movedNote";
/**
 * The ship moved into a new universe where her world isn't (or is another), not yet written: put into the game only
 * once the universe is stored (storeUniverse failing left the game pointing into a universe that was never kept).
 * Throws if the file has no worlds.
 */
function moveInto(nu: Universe): (() => void) | null {
  const g = S.game!;
  const old = S.universe?.byHex.get(g.at), there = nu.byHex.get(g.at);
  if (there && (!old || there.name === old.name)) return null;
  const w = old ? [...nu.worlds].sort((a, b) => parsecs(old, a) - parsecs(old, b))[0] : nu.worlds[0];
  if (!w) throw new Error("That file has no worlds in it.");
  const { trip: _t, jump: _j, plot: _p, combat: _c, chase: _ch, target: _tg, ...ship } = g.ship;
  const loc: Location = { mode: "clear", body: "main" };
  const note = `The new map doesn't have ${old ? old.name : "her world"} at hex ${g.at}, so the ship is in empty space, clear of ${w.name}'s jump shadow. To put her somewhere else, use Settings, under Where.`;
  return () => {
    sessionStorage.setItem(MOVED_NOTE_KEY, note);
    writeGame(withHud({ ...g, at: w.at, ship: { ...ship, loc, log: [`${logDate(g)} ${note}`, ...(ship.log ?? [])].slice(0, LOG_CAP) } }, [note], true));
  };
}

/** Set by newGameSetup for the terminal's start after it: open on the About tab. */
const WELCOME_KEY = "traveller1.welcome";

/**
 * A new game's setup (the user's, 28 November 2026): on a first run, once the sector is chosen, and after New game.
 * The ship's name (a random one to begin with, and another at a click), her design, the date, where she starts (any
 * system, and where in it) and the money in the account; then the game is made, with a crew rolled afresh (game.ts
 * beginGame). It covers the terminal until then; the bridge waits for it.
 */
function newGameSetup(u: Universe): void {
  const start = defaultStart(u), farTrader = DESIGNS.findIndex((d) => /far trader/i.test(d.name));
  const el = document.createElement("div");
  el.className = "newgame";
  el.innerHTML = `<div class="newgame-card">
    <h2>A new game</h2>
    <p class="m">In ${esc(u.name)}. All of it can be changed later, on Settings' The game tab.</p>
    <fieldset><legend>The ship</legend>
      <label class="row">Name <input type="text" id="ng-name" maxlength="40" value="${esc(shipName(Math.random))}"> <button type="button" class="small" id="ng-reroll" title="Another name">Another</button></label>
      <label class="row">Design <select id="ng-design">${DESIGNS.map((d, i) => ({ d, i })).filter(({ d }) => d.tons >= 100).map(({ d, i }) => `<option value="${i}" ${i === farTrader ? "selected" : ""}>${esc(d.name)} · ${d.tons.toLocaleString()} t</option>`).join("")}</select></label>
      <p class="m">She comes with a mortgage on her price, and a crew to fly her, rolled up by the Traveller Generator for the posts she needs.</p>
    </fieldset>
    <fieldset><legend>When</legend>
      <label class="row">Imperial date <input type="text" id="ng-date" size="9" value="${esc(u.date)}"> <span class="m">day-year: 001-1105 is the first day of 1105</span></label>
    </fieldset>
    <fieldset><legend>Where</legend>
      <label class="row">Subsector <select id="ng-sub">${subsectorChoices(u).map((c) => `<option value="${esc(c.key)}" ${c.key === subsectorKey(u, start) ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label>
      <label class="row">System <select id="ng-sys"></select></label>
      <label class="row">Place <select id="ng-place"></select></label>
    </fieldset>
    <fieldset><legend>Funds</legend>
      <label class="row">Credits <input type="text" inputmode="numeric" class="money" id="ng-credits" value="100,000"> <span class="m">in the ship's account at the start</span></label>
    </fieldset>
    <p class="loss" id="ng-err" hidden></p>
    <p><button type="button" class="act" id="ng-start">Start the game</button></p>
  </div>`;
  document.body.append(el);
  const $ng = <T extends HTMLElement>(id: string) => el.querySelector<T>(`#${id}`)!;
  const sub = $ng<HTMLSelectElement>("ng-sub"), sys = $ng<HTMLSelectElement>("ng-sys"), place = $ng<HTMLSelectElement>("ng-place");
  let places: { label: string; loc: Location; key: string }[] = [];
  const fillPlaces = () => {
    const w = u.byHex.get(sys.value);
    places = w ? placesIn(u, w, u.date) : [];
    // Picked to begin with: the main world's highport, or its orbit (game.ts startLoc), keyed as placesIn keys places.
    const want = w ? (() => { const { system, names } = systemOfWorld(u, w, u.date), l = startLoc(w); return `${l.mode}|${bodyAt(l, bodiesFor(system, names, w)).key}`; })() : "";
    place.innerHTML = places.map((p, i) => `<option value="${i}" ${p.key === want ? "selected" : ""}>${esc(p.label)}</option>`).join("");
  };
  const fillSystems = (pick?: string) => {
    const ws = u.worlds.filter((w) => subsectorKey(u, w) === sub.value).sort((a, c) => a.at.localeCompare(c.at));
    sys.innerHTML = ws.map((w) => `<option value="${w.at}" ${w.at === pick ? "selected" : ""}>${w.at} ${esc(w.name)} · ${w.uwp}</option>`).join("");
    fillPlaces();
  };
  fillSystems(start.at);
  sub.addEventListener("change", () => fillSystems());
  sys.addEventListener("change", fillPlaces);
  $ng<HTMLButtonElement>("ng-reroll").addEventListener("click", () => { $ng<HTMLInputElement>("ng-name").value = shipName(Math.random); });
  $ng<HTMLButtonElement>("ng-start").addEventListener("click", () => {
    const err = $ng<HTMLElement>("ng-err");
    const fail = (why: string) => { err.textContent = why; err.hidden = false; };
    const name = $ng<HTMLInputElement>("ng-name").value.trim();
    const design = DESIGNS[Number($ng<HTMLSelectElement>("ng-design").value)];
    const date = $ng<HTMLInputElement>("ng-date").value.trim();
    const credits = Number($ng<HTMLInputElement>("ng-credits").value.replace(/[^0-9]/g, ""));
    const at = place.value === "" ? undefined : places[Number(place.value)];
    if (!name) return fail("The ship needs a name.");
    if (!design) return fail("Pick a design.");
    const d = /^(\d{1,3})-(\d{4})$/.exec(date);
    if (!d || Number(d[1]) < 1 || Number(d[1]) > 365) return fail("The date is day-year: 001-1105 to 365-1105, say.");
    if (!sys.value || !at) return fail("Pick where she starts.");
    writeShipChoice({ name, design: design.text });
    beginGame({ at: sys.value, date: `${d[1]!.padStart(3, "0")}-${d[2]}`, loc: at.loc, credits });
    try { sessionStorage.setItem(WELCOME_KEY, "1"); } catch { /* no storage */ }
    location.reload();
  });
}

/**
 * Settings' tab (the user's, 28 November 2026): Preferences, the game itself (ship, date, place, funds, saves, a new
 * game), and About, shown once when a new game has been set up. Kept while the terminal is open.
 */
let settingsTab: "prefs" | "game" | "about" = "prefs";

function settingsPanel(): () => void {
  const s = readSettings();
  const radio = (key: keyof Settings, value: string | number, label: string, note = "") =>
    `<label class="opt"><input type="radio" name="${key}" value="${value}" ${String(s[key]) === String(value) ? "checked" : ""}> ${label}${note ? `<span class="m">${note}</span>` : ""}</label>`;
  const check = (key: keyof Settings, label: string, note: string) =>
    `<label class="opt"><input type="checkbox" name="${key}" ${s[key] ? "checked" : ""}> ${label}<span class="m">${note}</span></label>`;
  // The player's preferences first; the controls that change the game itself (ship, date, place, funds, saves) folded below.
  const stab = (id: typeof settingsTab, label: string) => `<button type="button" data-stab="${id}" class="${settingsTab === id ? "on" : ""}">${label}</button>`;
  const panel = (id: typeof settingsTab) => `data-stab-panel="${id}"${settingsTab === id ? "" : " hidden"}`;
  const b = body(`<nav class="subtabs">${stab("prefs", "Preferences")}${stab("game", "The game")}${stab("about", "About")}</nav>
    <div ${panel("prefs")}>
    <h3 class="top">Bridge</h3>
    <fieldset><legend>Graphics quality</legend>
      ${radio("quality", "high", "High", "shadows, ambient occlusion, glow, anti-aliasing")}
      ${radio("quality", "medium", "Medium", "lighter shadows, no ambient occlusion")}
      ${radio("quality", "low", "Low", "no shadows or glow, lower resolution")}
    </fieldset>
    <fieldset><legend>The bridge</legend>
      ${radio("bridge", "auto", "As the ship is built", `the ${BRIDGES.find((b) => b.id === bridgeForShip(SHIP))!.label.toLowerCase()} for this ship: a cockpit under ${COCKPIT_BELOW} tons, a flight deck up to ${LARGE_FROM - 1}, from ${LARGE_FROM} the panorama bridge, or the command deck for a warship`)}
      ${BRIDGES.map((b) => radio("bridge", b.id, b.label, b.note)).join("")}
    </fieldset>
    <fieldset><legend>Crew</legend>
      ${check("showAvatars", "Show crew avatars", "on: the crew as figures in their bridge chairs, and their pictures in the ship's office; off: empty chairs and no pictures, lighter on the graphics card")}
    </fieldset>
    <fieldset><legend>The HUD</legend>
      ${check("adaptiveQuality", "Ease the graphics when the frame rate drops", "on: the bridge gives up ambient shadowing, then fine anti-aliasing, then some sharpness while it cannot keep up, and takes them back when it can. Off: it keeps the quality chosen, whatever the frame rate")}
      ${check("hudRolls", "Show the rolls on the HUD", "on: each check's dice, DMs and Effect; off: just what came of it (success or failure, and what happened). The log keeps the rolls either way")}
    </fieldset>
    <fieldset><legend>Updates</legend>
      ${check("checkUpdates", "Check for a new version at start-up", "on: when the game starts it asks GitHub for the latest release, and if it is newer the HUD says so, with its release notes and the download; off: the only thing the game fetches is a sector you choose")}
    </fieldset>
    <fieldset><legend>Manoeuvres</legend>
      ${check("fastMode", "Fast mode", "no waiting at all: every trip, jump, task and wait is over as soon as it starts, and landings, lift-offs and skimming aren't slowed to be watched. The clock still moves on by the whole time")}
      ${check("fastManoeuvres", "Fast-forward manoeuvres", "on: every trip fast-forwards as it starts, a trip across the system in about four seconds and docking, landing or lifting off in about twenty, and so does a Detailed Scan, in about four; off: they play in real time until you press the HUD's fast-forward or F. The clock moves on by the whole time either way")}
    </fieldset>
    <fieldset><legend>Jump Space</legend>
      ${JUMP_STYLES.map((name, i) => radio("jumpStyle", i, name)).join("")}
      ${radio("jumpStyle", -1, "A different one each jump")}
      ${check("skipJump", "Skip through Jump Space", "a jump plays in about fifteen seconds instead of a week of real time; the clock still moves on by the whole week")}
    </fieldset>
    <fieldset><legend>The terminal</legend>
      ${radio("terminal", "auto", "Automatic", "its own window on a second monitor, a pop-up over the bridge otherwise")}
      ${radio("terminal", "window", "Always its own window", "on the main monitor too, beside the bridge")}
      ${radio("terminal", "popup", "Always a pop-up over the bridge", "closes the terminal window")}
    </fieldset>
    <h3>Ship's business</h3>
    <fieldset>
      ${check("autoPaySalaries", "Pay salaries automatically", "when they fall due, if the account can cover them")}
      ${check("autoPayMaintenance", "Pay maintenance automatically", "every four weeks, if the account can cover it")}
      ${check("autoPayMortgage", "Pay the mortgage automatically", "every four weeks, if the account can cover it")}
      ${check("poolShipShares", "Pool ship shares", "the crew's mustering-out ship shares count towards the ship while they are aboard; they take them when they leave")}
      ${check("poolCredits", "Pool credits", "the crew's mustering-out cash buys them a part of the ship's account; they take that part, profit or loss, when they leave")}
    </fieldset>
    <h3>Law</h3>
    <fieldset>
      ${check("lenientSentences", "Lenient courts", "a smuggler caught is fined or exiled, never worse; off, the book's sentences, prison, life and death among them")}
    </fieldset>
    </div>
    <div ${panel("game")}>${S.universe && S.game ? `<p class="m top">The ship, quirks, date and time, where, funds, saved games, and a new game.</p>${gameSettings()}` : `<p class="note">No game yet.</p>`}</div>
    <div ${panel("about")}>${aboutHtml()}</div>`);
  // The tabs: About (aboutHtml, its "How to play" opening Admin's Help) and the settings themselves.
  for (const t of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-stab]")) t.addEventListener("click", () => {
    settingsTab = t.dataset.stab as typeof settingsTab;
    for (const x of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-stab]")) x.classList.toggle("on", x === t);
    for (const panel of b.querySelectorAll<HTMLElement>("[data-stab-panel]")) panel.hidden = panel.dataset.stabPanel !== settingsTab;
  });
  aboutWire(b, () => { officeTab = "help"; show("office"); });
  if (S.universe && S.game) wireGameSettings(b);
  b.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    if (!input.name) return; // the Game section handles its own
    const key = input.name as keyof Settings;
    const now0 = readSettings();
    const value = input.type === "checkbox" ? input.checked : typeof now0[key] === "number" ? Number(input.value) : input.value;
    writeSettings({ ...now0, [key]: value } as Settings);
    // The pooled funds and auto-pay follow at once; the bridge picks up the rest from storage.
    poolFunds();
    showPay();
  });
  content.append(b, sidePanel("Settings", `
    <p>Changes take effect at once and are kept for next time.</p>
    <p class="note">Graphics quality can also be cycled with Q on the bridge. The terminal choice applies the next time a station is opened from the bridge.</p>`));
  return () => {};
}

const PANELS: Record<StationId, () => () => void> = { astrogation, piloting, comms, gunnery, engineering, office };

// ---- Wiring ---------------------------------------------------------------

// PlanetHex and CharGen (the Where settings, the Crew tab): opened in the system's browser, or a new tab in a plain one.
document.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-app]");
  const which = btn?.dataset.app as SisterApp | undefined;
  if (!which || !(which in SISTER_APPS)) return;
  if (window.traveller?.openApp) window.traveller.openApp(which);
  else window.open(SISTER_APPS[which].url, "_blank", "noopener");
});

window.addEventListener("keydown", (e) => {
  // Typing in a box (tons, names, dates, a search): the keys are the box's, not shortcuts.
  const t = e.target as HTMLElement | null;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) {
    if (e.key === "Escape") t.blur();
    return;
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const s = STATIONS.find((x) => x.key === e.key);
  if (s) switchTo(s.id);
  if (e.key === "0") show("settings");
  if (e.key === "p" || e.key === "P") togglePause();
  // F: fast-forward what comes next, or stop the fast-forward under way, as on the bridge.
  if ((e.key === "f" || e.key === "F") && S.game) { const next = fastForwardNext(S.game); if (next) writeGame(next); }
  if (e.key === "Escape" && embedded) parent.postMessage("close-terminal", "*");
});

if (embedded) {
  closeBtn.hidden = false;
  closeBtn.addEventListener("click", () => parent.postMessage("close-terminal", "*"));
}
window.traveller?.onStation((id) => show(id));
// Shown and hidden: by the bridge's pop-up (a station to show, or none), or with the terminal's own window.
if (embedded) {
  window.addEventListener("message", (e) => {
    const t = (e.data as { terminal?: { station: Tab | null; open: boolean } } | null)?.terminal;
    if (!t || e.source !== parent) return;
    if (t.station) show(t.station);
    setAsleep(!t.open);
  });
  parent.postMessage("terminal-ready", "*");
}
window.traveller?.onShown((shown) => setAsleep(!shown));

const initial = params.get("station") as Tab | null;
show(initial === "settings" || (initial && STATIONS.some((s) => s.id === initial)) ? initial : null);

const showWhere = () => {
  const w = hereOf(S.universe!, S.game!);
  where.textContent = `${w.name} ${w.at} · ${whenOf(S.game!)} · Cr${S.game!.ship.credits.toLocaleString()}`;
  // Pause (P): the button says what it will do; "Paused" shows while it is.
  // In a fight the clock is held, six minutes a round, until the fight is stood down.
  const paused = S.game!.ship.pausedAt !== undefined, fighting = !!S.game!.ship.combat && !S.game!.ship.combat.outcome;
  // An encounter waiting on the captain holds the clock too (game.ts holdForEvent), until it is answered or left.
  const waiting = !fighting && !!S.game!.ship.event && !!S.game!.ship.eventHeld;
  pauseBtn.innerHTML = fighting || waiting ? "Clock held" : paused ? "&#x25B6; Paused" : "&#x23F8; Pause";
  pauseBtn.title = fighting ? "In a fight the clock moves six minutes a round; it runs again once the fight is stood down"
    : waiting ? `${S.game!.ship.event!.title}: the clock waits for the captain's answer, at Piloting` : `${paused ? "Resume" : "Pause"} the game (P)`;
  pauseBtn.disabled = fighting || waiting;
  pauseBtn.classList.toggle("on", paused);
  waitBtn.disabled = fighting || waiting;
  waitBtn.title = fighting ? "In a fight the clock is held" : waiting ? "The clock is held until the encounter is dealt with" : "Wait until: fast-forward to a date and time, then pause";
  showPay();
};

/** Days in a trading period: markets and freight change every four weeks. */
const PERIOD_DAYS = 28;

/**
 * Crew hurt in a rough wilderness landing (landing.ts, Companion p92): the table's dice of damage to each of them
 * (strapped in), the dead's shares and credits seen to as after a fight, and first aid as the dust settles.
 */
const landingHurt = () => {
  const h = S.game?.ship.hurt;
  if (!S.game || !h) return;
  const roll = (n: number) => Array.from({ length: n }, d6).reduce((a, b) => a + b, 0);
  // Those aboard: not a prize crew sailing another ship (playtest, 14 December 2026: hurt in our landing on Iron).
  const hits = S.crew.filter((m) => !m.dead && !m.away).map((m) => ({ name: m.name, dmg: roll(h.dice) }));
  const w = applyWounds(S.crew, hits, S.game.date, h.how);
  let after = estateOfTheDead(S.game, newlyDead(S.crew, w.crew), mortgageState(S.game).paidOff);
  const fa = firstAid(w.crew, hits, after.date, roll, moraleDM(after));
  S.crew = fa.crew;
  writeCrew(after.ship.crewSeed, S.crew);
  const lines = [...w.lines, ...fa.lines];
  const { hurt: _done, ...ship } = after.ship;
  after = withHud({ ...after, ship: { ...ship, log: [...lines.map((l) => `${logDate(after)} ${l}`).reverse(), ...(ship.log ?? [])].slice(0, LOG_CAP) } }, lines);
  S.game = after;
  writeGame(after);
};

/** Maintenance: paid automatically if the setting says so, else the Poor Maintenance rolls for periods skipped. */
const upkeep = () => {
  if (!S.game || S.game.ship.jump) return;
  const mortgage = autoPayMortgage(S.game);
  if (mortgage) { S.game = mortgage; writeGame(mortgage); return; }
  const repo = S.universe ? repossessIfDue(S.game, hereOf(S.universe, S.game)) : null;
  if (repo) { S.game = repo; writeGame(repo); return; }
  // A ship laid up (fleet.ts): her berthing as it falls due, and the bank taking her past its final demand.
  const laid = parkedUpkeep(S.game);
  if (laid) { S.game = laid; writeGame(laid); return; }
  // A letter of marque asked for (marque.ts): its answer, once the time has come.
  const moved = oldMarqueAsk(S.game);
  if (moved) { S.game = moved; writeGame(moved); return; }
  const answer = marqueAnswer(S.game);
  if (answer) { S.game = answer; writeGame(answer); return; }
  if (autoPayMaintenance(S.game)) return;
  const next = rollPoorMaintenance(S.game);
  if (next) { S.game = next; writeGame(next); }
  healTick();
};

/**
 * The wounded heal as the days pass (injury.ts): medical care at a starport (docked or landed), natural healing
 * elsewhere, a day at a time; anyone fully healed is noted in the log.
 */
const healTick = () => {
  // With the power out (sos.ts) nobody heals, medical bay or not: it is dark too.
  if (!S.game || S.game.ship.powerOut || !S.crew.some((m) => m.wounds && !m.dead)) return;
  // At a starport (docked or landed), its hospital or doctor; elsewhere a medical bay and a medic, if the ship has them.
  const inPort = !S.game.ship.trip && atStarport(S.game.ship.loc);
  // Docked at a naval base with ex-Navy aboard, its advanced hospital: care as at a class A starport (bases.ts).
  const port = navalHospital(S.game, S.crew) ? "A" : inPort && S.universe ? (hereOf(S.universe, S.game).uwp[0] ?? "X") : null;
  const roll = (who: string, day: number) => { let h = 2166136261; for (const c of `${who}|${day}|heal`) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 6) + 1; };
  // Aboard, a medical bay takes three patients a bay, the worst hurt first.
  const heal = (list: readonly CrewMember[], to: string, at: string | null) =>
    healCrew(list, to, dayOf, careFor(at, SHIP.medicalBays, S.crew), roll, surgeonFor(at, SHIP.medicalBays, S.crew, moraleDM(S.game!)), placesFor(at, SHIP.medicalBays));
  // The days under way, up to the trip's or jump's end, at the ship's own care; the rest where she is now.
  const under = S.game.ship.cameIn && port ? heal(S.crew, S.game.ship.cameIn, null) : null;
  const here = heal(under?.crew ?? S.crew, S.game.date, port);
  const r = here ? { crew: here.crew, lines: [...(under?.lines ?? []), ...here.lines] } : under;
  if (!r) return;
  S.crew = r.crew;
  writeCrew(S.game.ship.crewSeed, S.crew);
  if (r.lines.length) { S.game = { ...S.game, ship: { ...S.game.ship, log: [...r.lines.map((l) => `${logDate(S.game!)} ${l}`), ...(S.game.ship.log ?? [])].slice(0, LOG_CAP) } }; writeGame(S.game); }
};

/** A crew member away as a prize crew (marque.ts), for the crew list. */
const awayText = (m: CrewMember) => (m.away ? ` <span class="soon" title="Away: aboard the prize ${esc(m.away)}">&#x26F5; away</span><span class="m">aboard the prize ${esc(m.away)}: off the bridge and out of fights until she is delivered</span>` : "")
  + (m.refusing ? `<span class="m loss">wants to leave (since ${esc(m.refusing)}) but can't be paid out: refusing duty, on full pay</span>` : "");

/** A wounded member's state, for the crew list: what's left of STR, DEX and END. */
const woundText = (m: CrewMember) => {
  if (m.dead) return `<span class="m loss">dead since ${esc(m.dead)}: replace them, or remove them at a starport</span>`;
  if (!m.wounds) return "";
  const c = currentPhys(m), p = physOf(m);
  return `<span class="m loss">${unconscious(m) ? "unconscious, " : "wounded, "}STR ${c.STR}/${p.STR} DEX ${c.DEX}/${p.DEX} END ${c.END}/${p.END}</span>`;
};

/** Freight and mail for this world: delivered and paid for on arrival at its starport. */
const deliverHere = () => {
  if (!S.game || !S.universe) return;
  // Arrived at a starport: the law there, before anything comes off her.
  if (S.game.ship.lawDue) { S.game = lawArrives(S.game, S.universe, S.crew); writeGame(S.game); }
  // Berthing first, on arriving at a starport (and the stay ended on leaving).
  // Arriving: the berth was none, or one left (its week still paid: market.ts berth), and is now one we're at.
  const b0 = S.game.ship.berth, prevAt = typeof b0 === "string" ? b0 : b0?.left ? undefined : b0?.at;
  const berthed = berth(S.game, S.universe);
  if (berthed) {
    S.game = berthed;
    writeGame(berthed);
    const b1 = berthed.ship.berth;
    // Arriving at a starport: those refusing duty go if their shares can now be paid out; then the unpaid may walk off.
    if (b1 && typeof b1 === "object" && !b1.left && b1.at !== prevAt) {
      refusersLeave(); walkOff();
      // Salvage claims from this system registered with the starport, and paid (encounters.ts payClaims).
      const paid = payClaims(S.game, S.universe);
      if (paid) { S.game = paid; writeGame(paid); }
      // A rumour overheard on arriving (patrons.ts, the user's rule: one in three), up on the HUD in its own colour.
      const here = hereOf(S.universe, S.game);
      const seed = `${S.game.ship.crewSeed}|${here.at}|${S.game.date}|overheard`;
      let h = 0;
      for (const c of seed) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
      const r = (h % 1000) / 1000 < OVERHEARD ? rumourAt(S.universe, S.game, here, seed) : null;
      if (r) { S.game = withHud(withRumour(S.game, r), [rumourHud(r)]); S.game = { ...S.game, ship: { ...S.game.ship, log: [`${S.game.date} Overheard at ${here.name}: ${r.text}`, ...(S.game.ship.log ?? [])].slice(0, LOG_CAP) } }; writeGame(S.game); }
    }
  }
  // A patron's job done here (patrons.ts): paid on time, nothing late; a job whose cargo or passenger is gone, lost.
  const lost = lostJobs(S.game);
  if (lost) { S.game = lost; writeGame(lost); }
  // A job's cargo or passenger comes off the ship like any other: not while customs or the police are aboard. A
  // dispatch, data or a report has nothing to bring off, and is handed over at once.
  if (atMarket(S.game) || stationHere(S.game)) {
    const jobs = jobsHere(S.game, hereOf(S.universe, S.game), stationHere(S.game) ?? "port", !!inspectionBlock(S.game), (at) => S.universe!.byHex.get(at));
    if (jobs) { S.game = withHud(jobs.g, jobs.lines); writeGame(S.game); }
  }
  const next = deliver(S.game, S.universe);
  if (next) { S.game = next; writeGame(next); }
  // A mission's delivery away from the patron (missionplay.ts): a cargo, data or a person handed over, a hijacked ship
  // handed in, her prize crew back aboard.
  const dl = deliveriesHere(S.game, hereOf(S.universe, S.game));
  if (dl) { S.game = withHud(dl.g, dl.lines.map((l) => `Mission: ${l}`)); crewBack(dl.back); writeGame(S.game); }
  encounterTick();
};

/** Crew back aboard from a prize or a ship brought in (missionplay.ts): no longer away. */
function crewBack(names: readonly string[]): void {
  if (!names.length || !S.game) return;
  S.crew = S.crew.map((m) => (names.includes(m.name) && m.away ? (({ away: _a, ...rest }) => rest)(m) as CrewMember : m));
  writeCrew(S.game.ship.crewSeed, S.crew);
}

/**
 * Stranded (sos.ts): the rescue's progress, then the power. Once the plant's fuel is gone and the power fails, low
 * passengers die as their berths go cold, and everyone else aboard takes 1D damage a day (no healing: the medical bay
 * is dark too) until the power is back: the dead stay aboard (crew.ts dead), the passengers die together once their
 * days add up to PAX_LIFE. With nobody left alive and no SOS sent, the ship's computer sends it.
 */
const rescueTick = () => {
  if (!S.game || !S.universe || S.game.ship.jump) return;
  // The clock as it runs (game.ts now): a fast-forward moves it, and burns the plant's fuel, before the state's own
  // date settles at its end, so a week's wait would pass the power failing by.
  const r = sosTick(S.game, S.universe, now(S.game).date);
  if (r) { S.game = stopFastForward(withHud(r.g, r.lines)); writeGame(S.game); }
  const g = S.game, po = g.ship.powerOut, live = now(g);
  const logOf = (x: GameState, lines: readonly string[]) => [...lines.map((l) => `${live.date} ${l}`).reverse(), ...(x.ship.log ?? [])].slice(0, LOG_CAP);
  if (powerOn(live)) {
    if (!po) return;
    const { powerOut: _p, ...ship } = g.ship;
    // Healing starts again from today: the days without power healed nobody.
    S.crew = S.crew.map((m) => (m.wounds && !m.dead ? { ...m, wounds: { ...m.wounds, since: live.date } } : m));
    writeCrew(g.ship.crewSeed, S.crew);
    const line = "The power is back on.";
    S.game = withHud({ ...g, ship: { ...ship, log: logOf(g, [line]) } }, [line]);
    writeGame(S.game);
    return;
  }
  const today = dayOf(live.date);
  if (!po) {
    const low = (g.ship.passengers ?? []).filter((p) => p.passage === "low").reduce((t, p) => t + p.count, 0);
    const lines = ["The power plant's fuel is gone, and the power has failed: no heat, no air scrubbers, no medical bay. Everyone aboard takes 1D damage a day until it is back."];
    if (low) lines.push(`The low berths went cold with it: the ${low} low passenger${low === 1 ? "" : "s"} in them died.`);
    const passengers = (g.ship.passengers ?? []).filter((p) => p.passage !== "low");
    S.game = stopFastForward(withHud({ ...g, ship: { ...g.ship, passengers, powerOut: { since: live.date, day: today, pax: 0 }, log: logOf(g, lines) } }, lines));
    writeGame(S.game);
    return;
  }
  if (today <= po.day) return;
  // Each day's lines dated that day: a fast-forward can pass several between ticks.
  const before = S.crew, lines: string[] = [], dated: string[] = [];
  let c = [...S.crew], pax = po.pax, passengers = g.ship.passengers ?? [];
  for (let d = po.day + 1; d <= today; d++) {
    const date = addDays(po.since, d - dayOf(po.since)), took: string[] = [], day: string[] = [];
    c = c.map((m) => {
      if (m.dead || m.away) return m;
      const dmg = d6(), w = wound(m, dmg, date);
      if (w.dead) { day.push(`${m.name} (${m.postName || "crew"}) was killed by the cold and the foul air, the power gone.`); return markDead(m, date); }
      took.push(`${m.name} ${dmg}`);
      return w.m;
    });
    if (took.length) day.unshift(`Day ${d - dayOf(po.since)} without power: ${took.join(", ")} damage.`);
    const n = passengers.reduce((t, p) => t + p.count, 0);
    if (n) { pax += d6(); if (pax >= PAX_LIFE) { day.push(`The ${n} passenger${n === 1 ? "" : "s"} aboard died of the cold and the foul air.`); passengers = []; } }
    lines.push(...day);
    dated.push(...day.map((l) => `${date} ${l}`));
  }
  const killed = newlyDead(before, c), paxDied = passengers.length < (g.ship.passengers ?? []).length;
  S.crew = c;
  writeCrew(g.ship.crewSeed, S.crew);
  let next: GameState = { ...g, ship: { ...g.ship, passengers, powerOut: { ...po, day: today, pax } } };
  if (killed.length) next = estateOfTheDead(next, killed, mortgageState(next).paidOff);
  const allDead = killed.length > 0 && !c.some((m) => !m.dead && !m.away);
  next = { ...next, ship: { ...next.ship, log: [...dated.reverse(), ...(next.ship.log ?? [])].slice(0, LOG_CAP) } };
  const hud = [...lines];
  if (allDead && !next.ship.sos) {
    // Nobody left to send it: the ship's computer does, when no one answers it (house rule: never stuck for good).
    const here = hereOf(S.universe, next);
    if (!sosTerms(S.universe, here).why) { const s = sendSos(next, S.universe, here, d6); next = s.g; hud.push(`With nobody left alive, the ship's computer sent the SOS itself. ${s.lines[0]}`); }
  }
  if (allDead) {
    const line = `No one aboard is left alive.${next.ship.sos ? ` The ${next.ship.sos.rescuer} will still carry her to ${next.ship.sos.port}: hire a new crew there (Admin).` : ""}`;
    next = { ...next, ship: { ...next.ship, log: logOf(next, [line]) } };
    hud.push(line);
  }
  S.game = killed.length || paxDied ? stopFastForward(withHud(next, hud)) : withHud(next, hud);
  writeGame(S.game);
};

/**
 * Space encounters as game time passes (encounters.ts): each comes up at its
 * own hour, live or fast-forwarded; when one needs the captain (a fight, or an event to answer), a fast-forward stops there.
 */
const encounterTick = () => {
  // Nothing more happens to a ship whose story has ended (playtest: destroyed, and a second hunter still hailed).
  if (!S.game || !S.universe || S.game.ship.pausedAt !== undefined || storyOver(S.game)) return;
  // A find just met (encounters.ts Derelict): on the sensors where we were.
  const placed = placeFinds(S.game);
  if (placed) { S.game = placed; writeGame(placed); }
  // The manoeuvre drive knocked out under way (battle damage, a breakdown): she can't hold her course, and stops where
  // she is, adrift; no longer under way, the crew can work on the drive (the user's, 14 December 2026: still flying
  // at Thrust 0).
  if (SHIP.thrust === 0 && S.game.ship.trip && !S.game.ship.combat && !S.game.ship.event) {
    const s = stopHere(S.game);
    S.game = { ...s, ship: { ...s.ship, log: chaseLog(s, "The manoeuvre drive is out (Thrust 0): she can't hold her course, and drifts where she is until it's repaired (Engineering).") } };
    writeGame(S.game);
  }
  // Stranded (sos.ts): the rescue as the days pass, and the power failing with the plant's fuel. Carried aboard the
  // rescue ship, nothing out here meets her.
  rescueTick();
  if (S.game.ship.sos?.aboard) return;
  // A mission's target ship come into the system (missionplay.ts targetsArrived): any fast-forward stops there, and
  // the bridge pings (the user's, 12 December 2026).
  const tin = targetsArrived(S.game, now(S.game));
  if (tin) { S.game = stopFastForward(tin); writeGame(S.game); }
  // The annual overhaul four weeks off (upkeep.ts overhaulNotice): once a year, the clock stopped and the bridge pinging.
  const ohn = overhaulNotice(S.game, now(S.game));
  if (ohn) { S.game = stopFastForward(ohn); writeGame(S.game); }
  // A patron's betrayal (patrons.ts, roll 66): arrived in the system the job was for, out in space, the ambush is sprung.
  if (!S.game.ship.combat && S.game.ship.loc.mode !== "docked" && S.game.ship.loc.mode !== "landed") {
    const t = springTrap(S.game) ?? springBait(S.game);
    if (t) { S.game = miningStopped(S.game, startFight(stopFastForward(t.g), t.seed, { cause: t.cause, surprise: true })); writeGame(S.game); switchTo("gunnery"); return; }
    // A pirate who found the lost ship with us turns on us (missionplay.ts): pirates, so the fight is lawful.
    const rv = springRival(S.game);
    if (rv) { S.game = miningStopped(S.game, startFight(stopFastForward(rv.g), rv.seed, { cause: rv.cause, range: "medium" })); writeGame(S.game); switchTo("gunnery"); return; }
  }
  // A Navy job let down is remembered on the day it falls due, handed in or not (missionplay.ts).
  const lb = lateNavyTick(S.game);
  if (lb) { S.game = lb.g; writeGame(lb.g); }
  const met = resolveEncounters(S.game, now(S.game), S.universe, (g, hour, kind, ship) => startFight(g, hour,
    kind === "hostile" ? { foe: "raiders", ...(ship ? { ships: [{ name: ship, weight: 1 }] } : {}) }
    : kind === "arrest" ? { foe: "patrol", cause: "The system patrol, come to arrest us (we're on the watch lists)", ...lawFleet(g) }
    : kind === "hunters" ? { foe: "hunters", cause: "Pirate hunters, sent after us", ...lawFleet(g) } : {}),
    // How far from the main world she was at the encounter's hour: the highport's DM counts only near it
    // (encounters.ts NEAR_PORT_KM). A trip's state keeps its start's clock, so her progress then is from that (a
    // fast-forward flies on hours past it before the terminal sees it: the review, 10 December 2026).
    (g, atH) => {
      const { system, bodies } = nowSystem(g), t = g.ship.trip;
      const p = t ? (t.hours > 0 ? Math.min(progress(t), Math.max(0, (atH - (dayOf(g.date) * 24 + g.hour)) / t.hours)) : 1) : 0;
      const at = t ? tripPosition(t, p, system, bodies) : shipPlace(g.ship.loc, system, bodies);
      const main = positionOf({ mode: "orbit", body: "main" }, system, bodies);
      return Math.hypot(at.x - main.x, at.y - main.y) * AU_KM;
    });
  if (!met) return;
  // An encounter that needs the captain stops any fast-forward there (the game goes on in real time; it doesn't pause, unless it is a fight).
  // One only logged (a sighting, a flare...) lets it run on. One that needs the captain stops any mining too, the ore
  // dug so far stowed (game.ts miningStopped).
  S.game = met.happened ? miningStopped(S.game, stopFastForward(met.state, false, met.at)) : met.state;
  // A collision's report, shown at Piloting until it is dismissed.
  if (met.notice) eventResult = met.notice;
  writeGame(S.game);
  if (S.game.ship.combat) switchTo("gunnery");
};

/**
 * Under way, a fresh trip to the same place from where the ship is now, the clock settled to now (as a change of course
 * does). An encounter's work (encounters.ts spend) lengthens the trip by its hours: done to a trip part-flown, that
 * stretched it under the ship, which slid back along her course, and back in time too if it was being fast-forwarded.
 * A rendezvous or station-keeping (chase.ts) keeps its own course.
 */
const restartTrip = (g: GameState): GameState => {
  const t = g.ship.trip;
  if (!t || !S.universe || t.path || t.escort || t.follow || progress(t) >= 1) return g;
  const here = hereOf(S.universe, g), { system, names } = systemOfWorld(S.universe, here, g.date, g.hour);
  const fresh = changeCourse(t, t.to, system, bodiesFor(system, names, here));
  return newCourse(g, { ...t, ...fresh }, false);
};

/** Deal with the encounter. */
const settleEvent = (f: (g: GameState) => GameState) => {
  const before = restartTrip(S.game!), ev = before.ship.event;
  const next = f(before);
  // What came of it, from the lines it added to the log: shown at Piloting until it is dismissed.
  const old = before.ship.log ?? [], log = next.ship.log ?? [];
  const added = old.length ? log.slice(0, Math.max(0, log.indexOf(old[0]!))) : log;
  // The work it started (salvaging, securing a prize...): OK fast-forwards to its end.
  const had = new Set((before.ship.busy?.tasks ?? []).map((x) => x.startH + "|" + x.label));
  const started = (next.ship.busy?.tasks ?? []).filter((x) => !had.has(x.startH + "|" + x.label));
  const until = started.length ? Math.max(...started.map((x) => x.startH + x.hours)) : undefined;
  if (ev && added.length) eventResult = { title: ev.title, lines: added.map((l) => l.replace(/^\d{3}-\d{4} /, "")).reverse(), ...(until !== undefined ? { until, work: started.map((x) => x.label.toLowerCase()).join(" and "), hours: Math.max(...started.map((x) => x.hours)) } : {}) };
  writeGame(next);
  if (S.game!.ship.combat && current !== "gunnery") switchTo("gunnery");
};
/** The outcome of the last encounter settled (salvage found, a rescue's reward), shown at Piloting until dismissed. */
let eventResult: { title: string; lines: string[]; until?: number; work?: string; hours?: number; find?: string } | null = null;

/**
 * Unpaid crew (house rule): arriving at a starport with two or more months' pay
 * owed, each crew member rolls 2D + the months owed and on 12+ walks off,
 * leaving without their pay (payroll.ts crewLeaves).
 */
const walkOff = () => {
  if (!S.game || !S.universe || !S.crew.length) return;
  const months = payState(S.game, S.crew.reduce((s, m) => s + m.salary, 0)).months;
  if (months < 2) return;
  const roll2d = (who: CrewMember) => {
    let h = 2166136261;
    for (const c of `${who.name}|${who.upp}|${S.game!.date}|${S.game!.at}|walkoff`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const r = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
    return Math.floor(r() * 6) + 1 + Math.floor(r() * 6) + 1;
  };
  const wanting = S.crew.filter((m) => !m.dead && crewLeaves(roll2d(m), months));
  if (!wanting.length) return;
  settleLeavers(wanting, `${months} months' pay owed`, true);
};

/**
 * Crew who want to leave (walking off unpaid, or having asked before), at a starport. They go, taking what they
 * pooled, unless they hold a stake in the paid-off ship the account can't pay out (the user's rule, 22 November
 * 2026): then they stay aboard refusing duty, still drawing their pay, until it can (crew.ts refusing).
 */
const settleLeavers = (wanting: readonly CrewMember[], why: string, unpaid = false) => {
  if (!S.game || !S.universe) return;
  const g = S.game, here = hereOf(S.universe, g).name;
  const going: CrewMember[] = [], staying = new Map<CrewMember, CrewMember>();
  let owed = 0;
  for (const m of wanting) {
    if (canLeave(g, m, owed)) { going.push(m); owed += stakeOf(g, m) * SHARE_CR; }
    else if (!m.refusing) staying.set(m, { ...m, refusing: g.date });
  }
  if (!going.length && !staying.size) return;
  S.crew = S.crew.filter((m) => !going.includes(m)).map((m) => staying.get(m) ?? m);
  writeCrew(g.ship.crewSeed, S.crew);
  const lines = [
    ...going.map((m) => `${logDate(g)} ${m.name} (${rolesText(m)}) ${m.refusing ? `left at ${here}, the account able to pay out their ship shares at last` : `walked off at ${here}: ${why}`}.`),
    ...[...staying.keys()].map((m) => `${logDate(g)} ${m.name} (${rolesText(m)}) wants to leave (${why}), but the account can't pay out their ${stakeOf(g, m)} ship share${stakeOf(g, m) === 1 ? "" : "s"} (Cr${(stakeOf(g, m) * SHARE_CR).toLocaleString()}): they stay aboard, refusing duty, on full pay, until it can.`),
  ];
  // Walking off unpaid, they go without their pay (crewLeaves): their part of the arrears counted so far goes with them
  // (payroll.ts tallyPay keeps the rest at what was owed when each pay day fell due).
  const a = g.ship.payArrears, forfeit = unpaid && a ? going.reduce((s, m) => s + m.salary, 0) * a.months : 0;
  const payArrears = a && forfeit ? { ...a, cr: Math.max(0, a.cr - forfeit) } : a;
  S.game = { ...g, ship: { ...g.ship, payArrears, log: [...lines.reverse(), ...(g.ship.log ?? [])].slice(0, LOG_CAP) } };
  writeGame(S.game);
  poolFunds();
};

/** Those refusing duty, at a starport: they go if the account can now pay out their stake in the ship. */
const refusersLeave = () => {
  const waiting = S.crew.filter((m) => m.refusing);
  if (waiting.length) settleLeavers(waiting, "still wanting to leave");
};

/** Why a stakeholder can't be let go or replaced: their shares, and what the account holds. */
const cantGo = (g: GameState, m: CrewMember) => {
  const n = stakeOf(g, m);
  return `${m.name} can't be let go: their ${n} ship share${n === 1 ? "" : "s"} in the paid-off ship must be paid out as they leave, Cr${(n * SHARE_CR).toLocaleString()}, and the account holds Cr${Math.max(0, Math.round(g.ship.credits)).toLocaleString()}.`;
};

/**
 * A one-off repair to the player's save (the user's request, 2026-11-25): pooled credits turned off there before
 * cashing out was recorded (funds.ts syncPooled) left the account, Cr97,111,784 in all, and went on no one's record.
 * What each took, worked out from the ledger (the account at Cr242,108,254 before, Cr144,996,471 after, to the
 * credit), becomes their own cash, so pooling again buys them in with it. Only that crew (seed 1105), only those
 * whose record still shows what they mustered out with and who have nothing pooled now, and only once.
 */
const CASH_OUT_REPAIR = "cash-out 216-1108";
/** In ship.repaired once a game from before pay was put by (payroll.ts PUT_BY) has had it for the pay days already paid. */
const PUT_BY_BACKDATED = "pay put by";
const CASH_OUT_1105: [string, number, number][] = [
  ["Niael Forrwick", 21000, 30_449_259], ["Rzuknaz", 20000, 28_999_294], ["Hwokho'ryu", 41000, 18_909_875], ["Dava Elmford", 12500, 18_124_559],
  ["Maro Hartan", 10000, 203_176], ["Garan Brannton", 10000, 203_176], ["Corel Elmwick", 27500, 98_008], ["Unaon Kellwick", 35000, 63_291], ["Ftahftahiyryu", 30000, 61_146],
];
const repairCashOut = () => {
  if (!S.game || S.game.ship.crewSeed !== 1105 || S.game.ship.repaired?.includes(CASH_OUT_REPAIR)) return;
  const pooled = S.game.ship.pooled ?? {}, lines: string[] = [];
  S.crew = S.crew.map((m) => {
    const row = CASH_OUT_1105.find(([name, was]) => name === m.name && m.benefits?.cash === was);
    if (!row || !m.benefits || (pooled[memberKey(m)]?.units ?? 0) > 0) return m;
    lines.push(`${logDate(S.game!)} ${m.name}'s record put right: Cr${row[2].toLocaleString()}, what they took from the ship's account when pooled credits were turned off on 216-1108.`);
    return { ...m, benefits: { ...m.benefits, cash: row[2] } };
  });
  if (lines.length) writeCrew(S.game.ship.crewSeed, S.crew);
  S.game = { ...S.game, ship: { ...S.game.ship, repaired: [...(S.game.ship.repaired ?? []), CASH_OUT_REPAIR], ...(lines.length ? { log: [...lines, ...(S.game.ship.log ?? [])].slice(0, LOG_CAP) } : {}) } };
  writeGame(S.game);
};

/**
 * Crew on Cr0 in a post the crew table now pays (crew.ts payUnsalaried: a scientist, before the house rule of
 * 2026-11-27 gave them Cr4,000) are put on their post's salary, and the log says so.
 */
const paySalaried = () => {
  if (!S.game) return;
  const r = payUnsalaried(S.crew);
  if (!r) return;
  S.crew = r.crew;
  writeCrew(S.game.ship.crewSeed, S.crew);
  const lines = r.who.map((w) => `${logDate(S.game!)} ${w.name} now draws Cr${w.salary.toLocaleString()} every four weeks as ${w.post}: the post had no salary before.`);
  S.game = { ...S.game, ship: { ...S.game.ship, log: [...lines, ...(S.game.ship.log ?? [])].slice(0, LOG_CAP) } };
  writeGame(S.game);
};

/**
 * Every term aboard ended, seen to at once (ageing.ts serveTerm), in crew order: anagathics paid for those who roll
 * for ageing (the ship's account, or their own cash while it lasts), an ageing crisis's care from the account if it
 * can (else they die: their shares and credits seen to as for anyone killed, funds.ts estateOfTheDead). Records
 * changed in UPP or age keep their money and stake (funds.ts rekeyMember), and the log has a line for each.
 */
async function processAgeing(due: { m: CrewMember; plan: TermPlan }[], pay: AnagathicsPay): Promise<{ name: string; lines: string[]; died: boolean }[]> {
  let g = S.game!;
  let credits = g.ship.credits;
  const cr = (n: number) => `Cr${Math.round(n).toLocaleString()}`;
  const results: { name: string; lines: string[]; died: boolean }[] = [], dead: CrewMember[] = [], moved: [string, string][] = [];
  const changed = new Map<CrewMember, CrewMember>();
  for (const { m: was, plan } of due) {
    let m = was, died = false;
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
        const own = m.benefits?.cash ?? 0;
        if (pay === "ship") { credits -= ANAGATHICS_CR; ana = true; lines.push(`Anagathics for the term: ${cr(ANAGATHICS_CR)} from the ship's account.`); }
        else if (own >= ANAGATHICS_CR) { m = { ...m, benefits: { ...m.benefits, cash: own - ANAGATHICS_CR } }; ana = true; lines.push(`Anagathics for the term: ${cr(ANAGATHICS_CR)} of their own.`); }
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
  S.crew = S.crew.map((x) => (dead.includes(x) ? markDead(x, g.date) : changed.get(x) ?? x));
  writeCrew(g.ship.crewSeed, S.crew);
  g = { ...g, ship: { ...g.ship, credits, books: booked(g.ship, "medical", credits - g.ship.credits) } };
  for (const [from, to] of moved) g = rekeyMember(g, from, to);
  if (dead.length) g = estateOfTheDead(g, dead, mortgageState(g).paidOff);
  const log = results.map((x) => `${logDate(g)} ${x.name}'s term${x.lines.filter((l) => /^Term \d+/.test(l)).length > 1 ? "s" : ""} aboard: ${x.lines.join(" ")}`);
  g = { ...g, ship: { ...g.ship, log: [...log.reverse(), ...(g.ship.log ?? [])].slice(0, LOG_CAP) } };
  S.game = g;
  writeGame(g);
  poolFunds();
  return results;
}

/** Bring the crew's pooled benefits into line with who is aboard and the settings. */
const poolFunds = () => {
  if (!S.game || !S.crew.length) return;
  repairCashOut();
  paySalaried();
  // Cashed out while still aboard (pooled credits turned off): what they took is their own cash now, so turning pooling
  // back on buys them in with it.
  const cashedOut = new Map<string, number>();
  const synced = syncPooled(S.game, S.crew, cashedOut) ?? S.game;
  if (cashedOut.size) {
    S.crew = S.crew.map((m) => { const took = cashedOut.get(memberKey(m)); return took !== undefined && m.benefits ? { ...m, benefits: { ...m.benefits, cash: took } } : m; });
    writeCrew(S.game.ship.crewSeed, S.crew);
  }
  // New hires' shares can cover what is left of the mortgage: settled then, the stakes recorded (mortgage.ts).
  const next = settleIfPaid(synced) ?? synced;
  if (next !== S.game) { S.game = next; writeGame(next); }
};

/**
 * The crew read again: a pay day put some of their pay by in their own cash, straight on the stored record (payroll.ts
 * putByPay). The game too: paid while starting up, before onGame is listening, the next look at the pay saw it unpaid
 * and paid it again from the same state.
 */
const crewPaid = () => { if (!S.game) return; S.game = readGame() ?? S.game; S.crew = readCrew(S.game.ship.crewSeed) ?? S.crew; };

/** Pay owed: paid at once with auto-pay on, else shown in the header with a Pay button. */
const showPay = () => {
  if (!S.crew.length) return;
  const pay = S.crew.reduce((s, m) => s + m.salary, 0);
  if (autoPay(S.game!, pay)) { crewPaid(); return; } // the game's write comes back through onGame
  const p = payState(S.game!, pay);
  const m = maintState(S.game!);
  const mg = mortgageState(S.game!);
  payBadge.hidden = !p.months && !m.months && !mg.months;
  if (payBadge.hidden) return;
  const key = `${p.owed}${p.canPay}${m.owed}${m.canPay}${mg.owed}${mg.canPay}`;
  if (payBadge.dataset.text === key) return;
  payBadge.dataset.text = key;
  const no = "disabled title=\"Not enough credits\"";
  // Worded and figured as the bridge HUD has them (mortgage.ts mortgageDueNow).
  const due = mortgageDueNow(S.game!);
  payBadge.innerHTML = [
    p.months ? `Pay due ${owedText(p)} <button type="button" id="hdr-pay" ${p.canPay ? "" : no}>Pay crew</button>` : "",
    m.months ? `Maintenance due Cr${m.owed.toLocaleString()} <button type="button" id="hdr-maint" ${m.canPay ? "" : no}>Pay maintenance</button>` : "",
    mg.months ? `Mortgage due Cr${due.owed.toLocaleString()}${due.auto ? " · paid automatically" : due.fees ? " with late fees" : ""} <button type="button" id="hdr-mortgage" ${mg.canPay ? "" : no}>Pay mortgage</button>` : "",
  ].filter(Boolean).join(" · ");
  payBadge.querySelector("#hdr-mortgage")?.addEventListener("click", () => { const next = payMortgage(S.game!); if (next) writeGame(next); });
  payBadge.querySelector("#hdr-pay")?.addEventListener("click", () => { if (payCrew(S.game!, pay)) crewPaid(); });
  payBadge.querySelector("#hdr-maint")?.addEventListener("click", () => { const next = payMaintenance(S.game!); if (next) writeGame(next); });
};

loadUniverse((t) => { universeNote = t; if (!S.universe) { content.className = "standby"; content.textContent = t; } }).then(async (u) => {
  S.universe = u;
  // No game saved yet (a first run, or after New game): it is set up first (newGameSetup), and the terminal starts
  // again once it is written.
  if (readGame() === null) { newGameSetup(u); return; }
  // The sectors the game names, fetched first where they aren't loaded (a saved game loaded into a galaxy begun afresh).
  try {
    const got = await fetchGameSectors(u, localStorage.getItem(GAME_KEY), (t) => { content.className = "standby"; content.textContent = t; });
    if (got === "reload") { location.reload(); return; }
  } catch (err) {
    // The ship's own sector (or her jump's or plot's) missing: the game waits, rather than start with her put round
    // some other world (game.ts sectorMissing). Fetched on a retry, the bridge reloads too (GALAXY_REV_KEY).
    const missing = sectorMissing(u, localStorage.getItem(GAME_KEY));
    if (missing) {
      content.className = "standby";
      content.innerHTML = `<p>The game needs the sector ${esc(missing)}, which couldn't be fetched from travellermap.com (${esc(errText(err))}).</p>
        <p class="m">Nothing in the game has changed. Check the connection, then try again.</p>
        <p><button type="button" class="act" id="retry-sectors">Try again</button></p>`;
      content.querySelector("#retry-sectors")!.addEventListener("click", () => location.reload());
      return;
    }
    console.warn("[terminal] game's sectors", err);
  }
  S.game = startState(u);
  // An old save's single record of the law goes to the authority where it began (law.ts).
  if (S.game.ship.law) { S.game = migrateLaw(S.game, u); writeGame(S.game); }
  // A chase from before targets were kept (chase.ts): dropped; any course it set is flown to its end.
  // A save from before docking or landing dropped the target: berthed, with no chase under way, she goes.
  if (S.game.ship.target && !S.game.ship.chase && berthed(S.game)) { const { target: _t, ...ship } = S.game.ship; S.game = { ...S.game, ship }; writeGame(S.game); }
  if (S.game.ship.chase && !("stage" in S.game.ship.chase)) { const { chase: _old, ...ship } = S.game.ship; S.game = { ...S.game, ship }; writeGame(S.game); }
  showWhere();
  // The crew: rolled once by Char-Gen from the game's seed, then kept.
  // Only a new game, with no crew stored at all, is crewed by Char-Gen: a crew that has been let go stays gone.
  const stored = readCrew(S.game.ship.crewSeed);
  S.crew = stored ?? [];
  if (!stored) {
    content.className = "standby";
    content.textContent = "Hiring the crew…";
    S.crew = (await rollCrew(S.game.ship.crewSeed)).map((m) => ({ ...m, joined: S.game!.date }));
    writeCrew(S.game.ship.crewSeed, S.crew);
  } else {
    // Another ship design leaves posts vacant or crew without one: Admin
    // deals with that, one person at a time. Nobody is rolled for it here.
    const once = withoutCopies(S.crew);
    if (once.length !== S.crew.length) { S.crew = once; writeCrew(S.game.ship.crewSeed, S.crew); }
    // When each came aboard: crew from before it was kept date from the oldest record in the save (the account's
    // first entry, or the log's oldest line).
    const firsts = [S.game.ship.ledger?.[0]?.date, S.game.ship.log?.at(-1)?.slice(0, 8)].filter((d): d is string => !!d && /^\d{3}-\d{4}$/.test(d));
    const oldest = firsts.sort((x, y) => dayOf(x) - dayOf(y))[0] ?? S.game.date;
    const dated = datedCrew(S.crew, S.game.date, oldest);
    if (dated) { S.crew = dated; writeCrew(S.game.ship.crewSeed, S.crew); }
  }
  // A fifth of each salary put by in the crew's own mustering-out cash (payroll.ts PUT_BY, the user's, 12 December
  // 2026), for the pay days paid before that came in, each since they came aboard: once, in a game from before then.
  if (!S.game.ship.repaired?.includes(PUT_BY_BACKDATED)) {
    const since = S.crew.map((m) => m.joined).filter((d): d is string => !!d).sort((x, y) => dayOf(x) - dayOf(y))[0] ?? S.game.date;
    const kept = putByPay(paidPayDays(S.game.ship.payDue, since));
    if (kept) S.crew = readCrew(S.game.ship.crewSeed) ?? S.crew;
    const line = `${S.game.date} A fifth of the crew's pay is now put by in their mustering-out cash each pay day; for the pay days since they came aboard, Cr${kept.toLocaleString()} in all.`;
    S.game = { ...S.game, ship: { ...S.game.ship, repaired: [...(S.game.ship.repaired ?? []), PUT_BY_BACKDATED], ...(kept ? { log: [line, ...(S.game.ship.log ?? [])].slice(0, LOG_CAP) } : {}) } };
    writeGame(S.game);
  }
  // Characters saved in the Char-Gen window come back here.
  window.traveller?.onCharGenReturned?.(charGenReturned);
  // Paid from the bridge, some of the crew's pay is put by on their record there: read again here.
  window.addEventListener("storage", (e) => { if (e.key === CREW_KEY) crewPaid(); });
  // Another ship design may hold less fuel.
  if (S.game.ship.fuel > SHIP.fuelCapacity) {
    S.game = { ...S.game, ship: { ...S.game.ship, fuel: SHIP.fuelCapacity } };
    writeGame(S.game);
  }
  // A fight saved mid-way: brought up to the player's next choice (the pirates' moves played out).
  if (S.game.ship.combat) { S.game = { ...S.game, ship: { ...S.game.ship, combat: resumeCombat(S.game.ship.combat) } }; writeGame(S.game); }
  poolFunds();
  applyFaults(S.game);
  deliverHere();
  upkeep();
  landingHurt();
  show(current);
  showPay();
  // Moved into empty space by a new universe file (moveInto): said once, now the terminal has reloaded, on Settings
  // where the file was loaded (and where she can be moved).
  const moved = sessionStorage.getItem(MOVED_NOTE_KEY);
  if (moved) { sessionStorage.removeItem(MOVED_NOTE_KEY); show("settings"); showMessage(moved, false); }
  // A pooling setting changed (from the settings page, when there is one): put in or pay back.
  window.addEventListener("storage", (e) => { if (e.key === SETTINGS_KEY) { poolFunds(); show(current); } });
  // Developing: start a real pirate attack from the console (window.__pirates()).
  if (import.meta.env.DEV) (window as unknown as { __pirates: () => void }).__pirates = devFight;
  // Developing: a derelict sighted now, with its notice, as an encounter would (window.__derelict()).
  if (import.meta.env.DEV) (window as unknown as { __derelict: () => void }).__derelict = () => {
    const d = derelictOf(`${S.game!.at}|dev${Date.now() % 100000}`, S.game!.date, S.game!.at, { what: "a derelict" });
    S.game = withFind(S.game!, d);
    eventResult = { title: d.name, find: d.id, lines: [`On the sensors: ${d.what}, ${d.hurt}.`, "Close in on her to salvage her, or leave her be."] };
    writeGame(S.game);
    switchTo("piloting");
  };
  // Developing: pick a ship on Piloting's map by id, as a click on her would.
  if (import.meta.env.DEV) (window as unknown as { __pickContact: (id: string) => void }).__pickContact = (id) => { pilotContact = id; show(current); };
  // Developing: the game as the terminal holds it, and setting it (tests of the chase and the like).
  if (import.meta.env.DEV) Object.assign(window as unknown as Record<string, unknown>, { __universe: () => S.universe, __game: () => S.game, __setGame: (g: GameState) => { S.game = g; writeGame(g); show(current); } });
  // A game just set up (newGameSetup) opens on Settings' About tab (about.ts), once.
  try { if (sessionStorage.getItem(WELCOME_KEY)) { sessionStorage.removeItem(WELCOME_KEY); settingsTab = "about"; show("settings"); } } catch { /* no storage */ }
  // Piloting's map reframed once nothing is fast-forwarding (checked on every change of the game, and on the clock's
  // tick in case the last one runs out with nothing written). The user's, 12 December 2026: it zooms only for a new
  // destination. A course set frames the ship and where she's going (frameCourse). Arrived (a trip or a jump over),
  // it shows what she came for: the world she's at, or a search area big enough to see its patches. Only time skipped
  // (a wait, a task, a fast-forward stopped short), it recentres on her at the zoom it was left at.
  let frameDue: "arrive" | "follow" | null = null;
  const frameIfQuiet = (g: GameState) => {
    const f = fastForwarding(g);
    if (f.trip || f.jump || f.busy) return;
    const a = frameDue === "arrive" ? searchAreaHere(g) : null;
    if (a) frameArea(a); else frameShip(frameDue === "arrive");
    frameDue = null;
  };
  // While under way: the clock in the header, and the panel's countdown.
  watchTrips(() => S.game, () => { encounterTick(); chaseTick(); if (S.game) callCaptain(S.game); showWhere(); tickPanel?.(); if (frameDue && S.game) frameIfQuiet(S.game); });
  // A jump, a trade or a repair, from either window: redraw the station.
  onGame((g) => {
    const before = S.game!;
    S.game = g;
    callCaptain(g);
    // Piloting's map, now or when next shown, rather than left where it was (the user's, 6 December 2026); held until
    // nothing is fast-forwarding any more (9 December 2026: a scan done mid-trip left it recentring as the trip ran on).
    const due = (k: "arrive" | "follow") => { if (frameDue !== "arrive") frameDue = k; };
    const fastTrip = (t: GameState["ship"]["trip"]) => !!t && t.realMs < Math.round(t.hours * 3_600_000) * 0.99;
    const bt = before.ship.trip, gt = g.ship.trip;
    // Arrived (or stopped) at whatever speed, with no new course: what she came for. A jump over: the same.
    if (bt && !gt) due("arrive");
    // A fast-forwarded trip stopped short, running on in real time: only time skipped.
    else if (fastTrip(bt) && gt && gt.realStart === bt!.realStart && !fastTrip(gt)) due("follow");
    if (before.ship.jump && !g.ship.jump) due("arrive");
    // A fast-forwarded task done (a search sweep, a scan, a wait: the user's, 8 December 2026), with the ship where
    // she was: only time skipped.
    const ffKey = (x: GameState) => { const b = x.ship.busy; return b && b.ffUntil !== undefined ? `${b.originReal}|${b.ffUntil}` : ""; };
    const kb = ffKey(before);
    if (kb && (kb !== ffKey(g) || (g.ship.busy?.tasks.length ?? 0) < before.ship.busy!.tasks.length)) due("follow");
    if (frameDue) frameIfQuiet(g);
    if (g.ship.hurt) { landingHurt(); return; }
    applyFaults(g);
    deliverHere();
    upkeep();
    showWhere();
    if (before.at !== g.at || before.date !== g.date || before.hour !== g.hour || JSON.stringify(before.ship) !== JSON.stringify(g.ship)) show(current);
  });
}).catch((err) => {
  content.className = "standby";
  content.textContent = `Could not read the universe: ${err instanceof Error ? err.message : String(err)}`;
  console.error(err);
});
