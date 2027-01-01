/**
 * The ship's record: everything the game keeps of the ship, her crew's affairs and what is under way, part by part. It is
 * saved as one flat object (GameState.ship), so a field's name is its place in the save; the parts are for reading it.
 */
import type { Jump } from "./game";
import type { CombatState } from "./combat/engine";
import type { FoundBase } from "./corsair";
import type { LandingMark } from "./landing";
import type { Location, Trip } from "./travel";
import type { Fault } from "./upkeep";
import type { Glut, Lot, Passenger } from "./trade/cargo";
import type { Court } from "./law";
import type { NavyFail } from "./patrons";
import type { Ending } from "./ending";
import type { Busy } from "./tasks";
import type { Background } from "./fastforward";
import type { Books } from "./books";
import type { Holding } from "./funds";

/**
 * What belongs to each ship, and stays with her when she is laid up (fleet.ts): the rest of the record goes with the
 * crew. Her record with the law (law.ts laws: watch lists, offences, hunters, ships beaten) and her name as pirates are
 * hers, not the crew's (house rule, 2026-12-02): another ship flies without them. Each authority's PRI is the crew's
 * (law.ts CrewPri), and so is an extradition request with its bounty and agents, so they go with them (the user's, 15 and
 * 16 December 2026).
 */
export interface Vessel {
  /** Tons of fuel in the tanks. */
  fuel: number;
  /** How much of it is unrefined (DM-2 on the jump roll while there is any). */
  unrefined?: number;
  /** What is in the hold: speculative goods, freight and mail (trade/market.ts). */
  hold: Lot[];
  /** Tons of spare parts aboard, in the hold. */
  spares: number;
  /** How many of the crew sleep in the hold, for want of beds (trade/passengers.ts bedless). */
  crewInHold?: number;
  /** 0 to 1: how much of the hull is undamaged. */
  condition: number;
  /** What is broken (upkeep.ts). */
  faults?: Fault[];
  /** Her mining drones lost (prospect.ts), until replaced at a starport. */
  dronesLost?: number;
  /** Quirks an older ship came with (shipyard.ts). */
  quirks?: import("./shipyard").QuirkId[];
  /** When maintenance next falls due (every four weeks, upkeep.ts). */
  maintDue: string;
  /** Poor Maintenance rolls already made for the periods now skipped. */
  maintRolled?: number;
  /** The last annual overhaul at a shipyard. */
  lastOverhaul: string;
  /** What the ship cost when bought (a used one less than new), Cr; unset, the design's price. */
  price?: number;
  /** What refits have added to the ship's worth since (less what they took off), Cr (refit.ts): not on the mortgage. */
  refitValue?: number;
  /**
   * Ship shares the ship counts besides the crew's pooled ones (Settings, Funds): only ever
   * changed by hand. They count as ship shares everywhere (funds.ts pooledShares) and nothing
   * in the game spends them.
   */
  extraShares?: number;
  /**
   * Ship shares each crew member had pooled into this ship when its mortgage was paid off, by member (funds.ts): their
   * stake in it, kept through a trade-in. Leaving, they take Cr1,000,000 a share from the account.
   */
  paidShares?: Record<string, number>;
  /** The ship's name as a pirate (law.ts): where her known attacks put it, -4 (hero-outlaws) to +8, as of a date. */
  pirateName?: { value: number; date: string; /** Known attacks that made it: a name takes two at least. */ count?: number;
    /** Its DM as the log last told it (law.ts nameNews): a step faded is told once. */ told?: number };
  /** What each authority's law has on this ship (law.ts), by its key: the watch lists, offences and hunters. */
  laws?: Record<string, import("./law").ShipLaw>;
  /** Worlds the ship has bought or sold goods at: a Famous trader deals better where it is known. */
  tradedAt?: string[];
  /** Her name with passengers (trade/paxevents.ts). */
  paxRep?: import("./trade/paxevents").PaxRep;
}

/** Where she is and where she is going, and what she has seen of space round her. */
export interface Whereabouts {
  /** Where it is in the system: docked, landed, in orbit or clear of the shadows, at which body. */
  loc: Location;
  /** A manoeuvre under way, if there is one; loc is where it set out from. */
  trip?: Trip;
  /** In jump space, if it is; `at` is still the system it left until it emerges. */
  jump?: Jump;
  /** The jump the astrogator has plotted, and whether the plot is good. to: the next jump's hex; dest: the system the course was plotted for (further, on a course of several jumps). */
  plot?: { to: string; dest?: string; target: string; ok: boolean; check: string; /** The Astrogation check's Effect: the jump's task chain DM (Core p157). */ effect?: number };
  /** A landing site marked on a world's Planet map (landing.ts): Piloting can land there. */
  mark?: LandingMark;
  /** Landed rough in the wild (landing.ts): tilted, the DM against lifting off. */
  tilt?: 2 | 4;
  /** Landed rough: stuck fast until dug free. */
  stuck?: boolean;
  /** Astrogation's switch: courses go the shortest way, not along the trade lanes (route.ts plotFuelledCourse; lanes by default). */
  directCourses?: true;
  /** The transponder switched off: running dark (yellow alert on the bridge). */
  dark?: boolean;
  /** A ship targeted from Piloting (chase.ts): her course fixed, kept in the traffic until it ends or she's dropped. */
  target?: import("./chase").Target;
  /** Chasing the target (chase.ts): the intercept, keeping station, closing in. */
  chase?: import("./chase").Chase;
  /** An SOS sent, stranded (sos.ts): the rescue on its way, or carrying her. */
  sos?: import("./sos").Sos;
  /** The power out, the plant's fuel gone (sos.ts): everyone aboard takes 1D a day until it is back. */
  powerOut?: import("./sos").PowerOut;
  /** The systems she has arrived in, latest first (the last 40). */
  arrivals?: { at: string; date: string; /** The hour of it, by jump (shadow.ts); not in saves from before January 2027. */ hour?: number }[];
  /**
   * The date the last trip or jump ended: the wounded heal the days up to it at the ship's own care, and only after it
   * at a port's (crewlife.ts healed; the review, 15 December 2026: a trip's days were healed at the arrival port's).
   */
  cameIn?: string;
  /** How the last jump went, shown on emerging. */
  lastJump?: { outcome: string; summary: string; checks: string[] };
  /**
   * The starport the ship has paid berthing at (its system's hex, and the port's name), and the date it is paid until
   * (market.ts berth()). `left`: she has left it, the week still paid, so a return before then costs nothing.
   */
  berth?: { at: string; until: string; port?: string; left?: true };
  /** Berthing the account couldn't cover, hers and any laid-up ship's, Cr: paid as soon as it can (market.ts chargeBerth). */
  berthOwed?: number;
  // ---- Honours, the port's side (PORT builder, 18 December 2026) ----
  /**
   * Who honours us at the starport we are berthed at (honoured.ts honouredBy: "the Navy", "the Scouts"), and its
   * system's hex: berthing, fuel and yard work there are free. Kept by market.ts berth(), read by honoured.ts honouredHere.
   */
  honouredAt?: { at: string; by: string };
  // ---- end of the port's honours ----
  /** The last detailed sensor scan of each world scanned (scan.ts), by its seed: when, and whether it succeeded. `deep`: good enough to find a hidden base (Effect 4+, corsair.ts); absent on scans from before it was kept. */
  scans?: { seed: string; date: string; ok: boolean; deep?: boolean }[];
  /** Hidden corsair bases the ship's scans have found (corsair.ts): known for good. */
  corsairs?: FoundBase[];
  /** Ruins found the same way (ruins.ts), known for good; and what we have brought out of them and not sold. */
  ruins?: import("./ruins").Ruin[];
  /** Ruins a patron sent us to, with nothing left in them: their seeds. */
  emptied?: number[];
  relics?: import("./ruins").Relic[];
  /** The ship that follows us (shadow.ts): what she follows us for, by the ruin's or the job's id. */
  shadow?: string;
  /** Word of a rich cargo got out to pirates, or was rolled for (tipoff.ts); and the visit to port on which we were warned of it. */
  tip?: import("./tipoff").Tip;
  askedAbout?: string;
}

/** What the game's time is spent on, and what holds it. */
export interface Clock {
  /** Busy where it is: refuelling, refining, dealing. */
  busy?: Busy;
  /** Work the crew do in the background (Background), done when the game clock reaches it. */
  background?: Background[];
  /**
   * With nothing under way, the clock runs in real time from this moment
   * (ms): the state's date and hour are as they were then (gameclock.ts now()).
   */
  idleSince?: number;
  /** While the game is paused: when it was paused (ms). Everything that runs in real time stands still (clock.ts). */
  pausedAt?: number;
  /** The clock held for an encounter waiting on the captain (writeGame holdForEvent): it runs again once dealt with. */
  eventHeld?: boolean;
  /**
   * Waiting until a date and time (waituntil.ts, the user's, 8 December 2026): the game hour from the epoch (day x 24 +
   * hour). `on` while it is being fast-forwarded to; off once something stopped it short (an encounter, a trip, jump
   * or task ending first, the stop button), when the HUD offers to carry on waiting until then.
   */
  wait?: { until: number; on: boolean; /** The hour it was stopped short. */ short?: number };
}

/** The account, the crew's pay and their shares in her, the mortgage, and the other ships owned. */
export interface Money {
  /** Credits in the ship's account. */
  credits: number;
  /** The account's money by kind (booked), for Admin's Accounts: since a date, by year. */
  books?: Books;
  /** The account over time: the cash, and the goods in the hold at what was paid for them (absent on older points: none counted). */
  ledger?: { h: number; date: string; hour: number; credits: number; goods?: number }[];
  /** The next pay day (imperial date): salaries fall due every four weeks (payroll.ts). */
  payDue: string;
  /** Unpaid pay days counted so far from payDue, and what they came to at the payroll when each fell due (payroll.ts). */
  payArrears?: { due: string; months: number; cr: number };
  /** Maintenance and life support missed, the same way (upkeep.ts tallyUpkeep). */
  upkeepArrears?: { due: string; months: number; cr: number };
  /** The next mortgage payment (every four weeks; mortgage.ts). */
  mortgageDue: string;
  /** What has been repaid of the mortgage so far, Cr. */
  mortgageRepaid?: number;
  /** The due date of a payment automatic payment couldn't cover when it fell due: its late fee is charged (the user's pick 16a, 14 December 2026). */
  mortgageMissed?: string;
  /** Refinancing: payments scaled by `factor`, `extra` Cr added to what is owed in all, how many times. */
  mortgageRefi?: { factor: number; extra: number; times: number; last?: string };
  /** When the mortgage was paid off early (mortgage.ts payOffMortgage): settled for good. */
  mortgageCleared?: string;
  /** The bank took the ship (mortgage.ts): when, where, what it sold for and what was owed. */
  repossessed?: { date: string; where: string; sale: number; debt: number };
  /** Skipping on debts (mortgage.ts): where she skipped from (and her name and refits then), and where she was last found. */
  skip?: { from: string; name: string; refit?: number; found?: string };
  /** Found by the bank's tracers: in which system, and when. */
  hunted?: { at: string; date: string };
  /** Each crew member's holding in the ship from their pooled benefits (funds.ts), by member. */
  pooled?: Record<string, Holding>;
  /** The ship's own units of the pot (funds.ts): what the account held when pooling began. */
  fundUnits?: number;
  /** Ship shares each crew member has spent on a ship (pooled when it was paid off, sold or repossessed), by member (funds.ts). */
  spentShares?: Record<string, number>;
  /** Ships laid up at class A starports while this one is flown (fleet.ts); none, or an empty list, with none. */
  laidUp?: import("./fleet").ParkedShip[];
}

/** The crew as the game keeps them: who they are is the crew's own store (crew.ts). */
export interface CrewRecord {
  /** The seed the crew were rolled from (Char-Gen), so they are always the same people. */
  crewSeed: number;
  /** Crew hurt in a rough landing, to be put on the crew (the terminal does it, it keeps them): dice each, and how. */
  hurt?: { dice: number; how: string };
  /** What the dangerous goods aboard have been through, to be seen to (hazards.ts). */
  shocks?: import("./trade/dangers").Shock[];
  /** Crew killed, the last few (injury.ts Death): the bridge gives each a notice (bridge/obituary.ts). */
  deaths?: import("./injury").Death[];
  /** Roles added to the ship's own (the design's), from the standard list: post ids. */
  extraRoles?: string[];
  /** Expert software bought (expert.ts), by skill: "Engineer (j-drive)" → 2. The crew's, as the other software bought is. */
  experts?: Record<string, number>;
  /**
   * Crew let go (or replaced), still at the port where they left and looking for a berth: they can be hired back
   * there, into any post, for FORMER_DAYS (the user's, 2026-12-02: one let go by mistake was lost for good). Goes
   * with the crew, not the ship.
   */
  formerCrew?: { at: string; date: string; m: import("./crew").CrewMember; /** At its corsair base, not the starport. */ base?: true }[];
  /** Everyone found asking round (hands.ts), each with the skill asked for, the port and until when they can be hired there, into any post. */
  handsFound?: import("./hands").FoundHand[];
  /** The search under way or last made (hands.ts): its number, and who went asking for what. */
  handsAsking?: { batch: number; party: { who: string; skill: string }[] };
}

/** The law and the crew: what each authority holds against the ship herself is hers (Vessel.laws). */
export interface LawRecord {
  /**
   * Each authority's Piracy Response Indicator, which follows the crew, not the ship (the user's, 15 December 2026;
   * the Drinaxian Companion p70): with the date it counts down from and the last attack. law.ts lawNow joins the two.
   */
  pri?: Record<string, import("./law").CrewPri>;
  /** An old save's single record of the law, before each authority kept its own (startfixes.ts migrateLaw). */
  law?: import("./law").Law;
  /** The system where the ship last arrived at a starport: the law checks once a visit (cleared on emerging from a jump). */
  lawSeen?: string;
  /** The system where the inspection on coming in has been rolled (trade/inspection.ts): once a visit, cleared with lawSeen. */
  inspected?: string;
  /** The corsair base in this system has its ships out after us (basedefence.ts): the game hour they reach us, and whether they have, how many of them we have beaten, and whether they come for the blood of those we killed there. Until we jump out. */
  baseRoused?: { due: number; met?: true; beaten?: number; blood?: true; /** After a raid: the body it is on, which we can be away from before they come; and `over`, that they came while we were still there, and wait over the field. */ from?: string; over?: true };
  /** Those we have said aren't mending from their wounds (crewlife.ts), by name. */
  unmending?: string[];
  /** A raid on a corsair base being fought out on foot (ground/raid.ts). */
  raid?: import("./ground/raid").Raid;
  /** Arrived at a starport (true) or a naval base's station (its name), the law there not yet rolled (contraband.ts lawArrives). */
  lawDue?: true | string;
  /** Caught with contraband: the court's sentence, waiting to be heard. */
  court?: Court;
  /** Held by a port's authorities (a Black-listed ship): where, and the fine that buys release. */
  held?: { at: string; fine: number };
  /** Worlds the ship is exiled from: their traffic control turns it away. */
  exiled?: string[];
  /** An arrangement with a starport's police (contraband.ts arrangePolice): its world's hex, and the date it lapses. */
  arranged?: Record<string, string>;
  /** When the ship last ignored a distress call: the police may hear of it. */
  sosIgnored?: string;
  /** A letter of marque (marque.ts): whose, against whom, until when. */
  marque?: import("./marque").Marque;
  /** A letter asked for, its answer still to come (marque.ts marqueAnswer). */
  marqueAsked?: import("./marque").MarqueAsk;
  /** A corsair base's forger at work on our record, a power at a time (trade/contraband.ts doctorAtBase, forgingDue). */
  forging?: import("./trade/contraband").Forging[];
  /** When each power last refused us a letter of marque. */
  marqueTried?: Record<string, string>;
  /** Prizes in company (marque.ts). */
  prizes?: import("./marque").Prize[];
}

/** Dealings at the ports, and who is carried. */
export interface Trade {
  /** Passengers aboard, in groups as they boarded (trade/passengers.ts). */
  passengers?: Passenger[];
  /** A refund a passenger demands of the captain (trade/paxevents.ts). */
  paxComplaint?: import("./trade/paxevents").PaxComplaint;
  /** This period's dealings: tons bought from each market, freight taken, brokers hired (trade/market.ts). */
  market?: Record<string, number>;
  /** Markets glutted by our sales, by port and good, `${port}|${d66}` (trade/market.ts buyerAt). */
  gluts?: Record<string, Glut>;
  /** Shippers the ship has let down (freight dumped): no freight from those worlds until the date. */
  shunned?: { at: string; until: string }[];
  /** Mail dumped: the post office trusts the ship with none until this date. */
  noMailUntil?: string;
  /** A black-market contact at this port (trade/contraband.ts): found by the crew's Streetwise, or a fixer hired. Gone on leaving. */
  blackMarket?: { at: string; via: "crew" | "fixer"; found: boolean; who: string; skill?: number; informer?: boolean;
    /** Found, the contact stays for 28 days (the user's rule): back at that world by then, it is still there. */
    until?: string };
  /** Those found at other worlds before it, till their 28 days are up. */
  blackElsewhere?: NonNullable<ShipState["blackMarket"]>[];
  /** Tries made to find a black-market supplier, by world and four-week period (Core p241: DM-1 a try that month). */
  supplierTries?: Record<string, number>;
}

/** Rumours, patrons and their missions. */
export interface Work {
  /** How the corsairs take to us (corsairstanding.ts): the crew's own, whatever ship they fly. */
  corsairName?: import("./corsairstanding").CorsairName;
  /** Rumours heard (patrons.ts), newest first. */
  rumours?: import("./patrons").Rumour[];
  /** Patrons met in port, and the jobs taken from them. */
  patrons?: import("./patrons").Patron[];
  /** Tries asking round for work, by port and month (askround.ts). */
  workTries?: Record<string, number>;
  /** Patrons whose missions were completed (missionplay.ts): called on directly at their world or base. */
  regulars?: import("./missionplay").Regular[];
  /** The Naval Intelligence officers paid before their jobs made regulars brought back as regulars (readGame), once. */
  navalRegulars?: true;
  /**
   * Navy jobs let down (patrons.ts navyLetDown): the base's world (hex) the job came from, the day, and the power. A DM
   * on Naval Intelligence's table for 84 days (patrons.ts navalStanding); it replaced closing the base (16 December 2026).
   */
  navyFails?: NavyFail[];
  /** Missions done for each power's Navy through officers who no longer deal with us (patrons.ts navyLetDown). */
  navyServed?: Record<string, number>;
  /** Missions' target ships already announced in the system (missionplay.ts targetsArrived): `${patron id}|${stop}`. */
  targetsSeen?: string[];
  /** Admiral's favours held, by authority (honours.ts): spent only in that polity. */
  favours?: Record<string, number>;
  /** Kit a service fits free at a yard in its polity (honours.ts), until fitted. */
  kitOwed?: { what: import("./honours").Kit; auth: string; from: string }[];
  /** Medals to be pinned on a crew member of the captain's choice (honours.ts): +1 SOC. */
  medalsOwed?: { auth: string; name: string; service: import("./honours").Service; level: number; from: string; date: string }[];
  /** Scout training owed (honours.ts): a crew member of the captain's choice gains a level of a skill. */
  trainingOwed?: { auth: string; name?: string; from: string }[];
  /** Kit the services have given, owed or fitted (honours.ts): never given twice. */
  kitGiven?: import("./honours").Kit[];
  /** Our level with each service in each polity ("auth|service"), as last seen: a fall is logged (honours.ts levelsNow). */
  levels?: Record<string, number>;
  /** The day the Navy's yearly escort was last given, by authority (honours.ts escortDue). */
  navyEscortUsed?: Record<string, string>;
  // Honours, the missions' part:
  /** Polities whose Scouts have told us their corsair bases (corsair.ts scoutIntel): told once. */
  scoutIntel?: string[];
  // ---- LAW builder's block (honours, 18 December 2026) ----
  /**
   * The standing order on Admiral's favours (favours.ts callOff): on unless false. A search, a police boarding or a
   * Navy inspection about to happen in a polity where we hold a favour, with goods aboard it could find, is called off.
   */
  favourCalls?: false;
  // ---- COMBAT builder's block (honours, 18 December 2026) ----
  /** The Navy's escort with us for one trip (escort.ts NavyEscort, navyEscort). */
  navyEscort?: import("./escort").NavyEscort;
}

/** Ships met, fights and wrecks. */
export interface Meetings {
  /** The last game hour (counted from the epoch) the space-encounter roll was made for (encounters.ts). */
  encounterHour?: number;
  /** The hour from which pirate hunters can find us again: a day after a fight with some (fights.ts GRACE_HOURS). */
  huntersFrom?: number;
  /** An encounter waiting on the captain: a distress call or a find to salvage. */
  event?: { id: string; kind: "distress" | "salvage"; title: string; text: string;
    /** A ship that yielded to an attack a letter of marque covered (marque.ts): to take as a prize, or loot. */
    prizeOffer?: import("./marque").PrizeOffer };
  /** A fight under way (combat/engine.ts): the clock waits on it, a round of six minutes at a time. */
  combat?: CombatState;
  /** The last fight's log, kept when it ends (shown on Sensors' Last fight tab): when, how it ended, and their ships by key. */
  lastFight?: { date: string; title: string; training?: boolean; log: import("./combat/engine").LogLine[]; names: Record<string, string> };
  /** Contacts in the traffic we have fought: gone from it (run off, taken, wrecked, or jumped out: traffic.ts jumpedOut). */
  gone?: string[];
  /** What is left aboard a mission's target we have boarded, by contact: she stays in the traffic, and can't be robbed afresh. */
  looted?: Record<string, { d66: number; name: string; tons: number }[]>;
  /** A mission's ship we have fought and that is still about, by contact: the state we left her in, and whether she knows who we are. */
  fought?: Record<string, { hull: number; crits: import("./combat/ships").CombatShip["crits"]; mounts: Record<string, import("./combat/ships").Mount["state"]>; knew?: boolean }>;
  /** Contacts whose crews we have paid or frightened into silence (combat/game.ts hushCrew): no witnesses. */
  hushed?: string[];
  /** Contacts we have hailed: they named themselves. */
  hailed?: string[];
  /** Contacts a Detailed Scan has shown us (sensing.ts scanShip), newest first; `inside`: her cargo and crew too. */
  scanned?: { id: string; inside: boolean }[];
  /** Pirate ships fought (combat/raiders.ts): newest first, with what became of each. */
  raiders?: import("./combat/raiders").Raider[];
  /** Finds on the sensors to salvage (encounters.ts Derelict). */
  derelicts?: import("./encounters").Derelict[];
  /** Salvage claims waiting on the starport (encounters.ts). */
  claims?: import("./encounters").Claim[];
}

/** Belts prospected, and how the crew mine them. */
export interface Prospecting {
  /** Belts scanned for prospecting (prospect.ts): the last scan of each, and the sites it found. */
  belts?: import("./prospect").BeltScan[];
  /** Belt fields found by prospecting (prospect.ts): each belt's latest, in place of its first. */
  fields?: import("./prospect").BeltField[];
  /** Mining (prospect.ts): keep the Common Ore dug, not leave it on the rock (the Belt tab's option; left by default). */
  keepCommon?: true;
  /** Mining: leave the Uncommon Ore on the rock too (the Belt tab's option, the user's, 9 December 2026; kept by default). */
  leaveUncommon?: true;
}

/** The ship's computer: software bought over the design's, and what of it runs. */
export interface Software {
  /** Ship software bought since the ship was built (software.ts): the level of each package, over the design's. */
  software?: Partial<Record<string, number>>;
  /** Packages the captain has switched off, to give their bandwidth to others (software.ts). */
  softwareOff?: string[];
  /** Lower levels of a package bought and kept, below the one in `software` (software.ts), highest first. */
  softwareKept?: Partial<Record<string, number[]>>;
  /** The level the captain picked to run, where it isn't the highest owned (software.ts runSoftwareAt). */
  softwarePick?: Partial<Record<string, number>>;
}

/** Arms, armour and the like bought for the crew (ground/locker.ts). */
export interface ArmsLocker {
  /** How many of each the ship owns, by item, those the crew have been given counted too. It goes with the crew, not the hull. */
  locker?: Record<string, number>;
}

/** What has been told, and how it ended. */
export interface LogBook {
  /**
   * What the crew's checks just made of things (house rule): the latest action's outcomes that rest on a skill
   * roll, shown on the bridge HUD until the next is done (withHud) or dismissed.
   */
  hud?: string[];
  /** Those of them the bridge pings for (withHud, HudLine). */
  hudAlerts?: string[];
  /** The latest dealings and deliveries, newest first: the newest 500 (logarchive.ts LOG_KEEP), the rest archived. */
  log?: string[];
  /** Log entries moved to the archive (logarchive.ts), all told. */
  logArchived?: number;
  /** The overhaul due date notice was last given for, and how many times (upkeep.ts overhaulNotice): "001-1106|2". */
  overhaulNoticed?: string;
  /** The end of the ship's story: destroyed in a fight (in the system at hex `at`), or the crew sentenced by a world's court. */
  ended?: Ending;
  /** One-off repairs to this save already made (by name), so none is made twice. */
  repaired?: string[];
}

/** The whole of it. */
export interface ShipState extends Vessel, Whereabouts, Clock, Money, CrewRecord, LawRecord, Trade, Work, Meetings, Prospecting, Software, ArmsLocker, LogBook {}
