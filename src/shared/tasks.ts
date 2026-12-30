/**
 * What the ship is busy with: tasks side by side, each with its hours and what comes of it when it ends (arrive.ts
 * settle). Their own clock runs while any do.
 */
import { type StationId } from "./stations";
import type { ShipState } from "./shipstate";
import type { FoundBase } from "./corsair";
import type { Court } from "./law";
import { gameNow } from "./clock";
import { type GameState } from "./game";
import { readSettings, paceMs } from "./settings";
import { travelLabel } from "@planethex/gen/travel";

/** What a task is, for whatever asks what the ship is doing; its label is only for reading. */
export type TaskKind =
  // Fuel: bought, melted or pumped; skimmed; the clock run on until it is refined.
  | "refuel" | "skim" | "refine"
  // The clock run on: to a time picked (waituntil.ts), or for background work (waitForBackground: not shown on the HUD,
  // the work's own row is; it doesn't stop the ship leaving, which ends it, and stopping the fast-forward ends it too).
  | "wait" | "background"
  // The bridge and the sensors: a jump plotted, a world or a belt scanned, a landing site or a lost ship searched for, lying in wait.
  | "plot" | "scan" | "beltscan" | "siteSearch" | "sweep" | "lurk"
  | "mine"
  // Repairs by the crew: a fault, the hull, a fault of a crippled ship's, a stuck ship dug free. At a shipyard: repairs, a part replaced, a refit, the overhaul.
  | "repair" | "patch" | "herRepair" | "dig" | "yardRepair" | "replace" | "refit" | "overhaul"
  // Trade at a port.
  | "buy" | "sell" | "clean" | "board" | "load"
  // The law: customs or the port police aboard, held by the port, in prison, and what is arranged about it.
  | "customs" | "police" | "held" | "prison" | "doctor" | "bribe"
  // Asking round: for work, a regular called on, a hand, a black market, its fixer met, a letter of marque (startfixes.ts oldMarqueAsk only).
  | "ask" | "call" | "hand" | "blackMarket" | "fixer" | "marque"
  // Encounters and prizes: a distress call answered, a wreck worked, a prize secured, the prize court.
  | "distress" | "salvage" | "transfer" | "prize" | "prizeCourt"
  // The Scouts' jobs (scoutjobs.ts): a hazard beacon serviced, a watch kept on a world.
  | "beacon" | "watch";

/** Whose console each kind of work keeps busy, for the crew at it (lights.ts busyStations); none for what nobody sits at. */
export const STATIONS_OF: Record<TaskKind, readonly StationId[]> = {
  refuel: ["engineering"], skim: ["piloting", "engineering"], refine: ["engineering"],
  wait: [], background: [],
  plot: ["astrogation"], scan: ["sensors"], beltscan: ["sensors"], siteSearch: ["sensors"], sweep: ["sensors"], lurk: ["sensors"],
  mine: ["engineering"],
  repair: ["engineering"], patch: ["engineering"], herRepair: ["engineering"], dig: ["engineering"], yardRepair: ["engineering"], replace: ["engineering"], refit: ["engineering"], overhaul: ["engineering"],
  buy: ["comms"], sell: ["comms"], clean: ["comms"], board: ["comms"], load: ["comms"],
  customs: ["admin"], police: ["admin"], held: [], prison: [], doctor: [], bribe: [],
  ask: ["comms"], call: ["comms"], hand: ["comms"], blackMarket: ["comms"], fixer: ["comms"], marque: ["comms"],
  distress: ["piloting"], salvage: ["engineering"], transfer: ["engineering"], prize: [], prizeCourt: [],
  beacon: ["engineering"], watch: ["sensors"],
};

export interface Task {
  kind: TaskKind;
  label: string;
  /** Busy-clock hours at which it started, and how long it takes. */
  startH: number;
  hours: number;
  /** What it adds to the tanks when done (fuel, and how much of that is unrefined). */
  fuel?: number;
  unrefined?: number;
  /** Other results, when done: a plotted jump, a fault fixed, spare parts used, hull mended, a line for the log. */
  plot?: ShipState["plot"];
  /** A detailed sensor scan of a world (scan.ts), recorded when done: the world's seed and whether it found anything. */
  scan?: { seed: string; ok: boolean; deep?: boolean; base?: FoundBase; ruin?: import("./ruins").Ruin };
  /** A Detailed Scan of a ship that told us who she is (sensing.ts scanShip), kept when done. */
  shipScan?: { id: string; inside: boolean };
  /** What is being loaded, which can be stopped and the rest left (basedefence.ts stopLoading). */
  loot?: { d66: number; name: string; tons: number }[];
  /** Which of the crew is out on it (calls.ts), and so not to be had for anything else in port. */
  who?: string;
  /** Can be finished on the way (plotting a jump): it doesn't stop the ship leaving, and is done when it sets off. */
  onTheWay?: boolean;
  fixFault?: string;
  /** Prospecting a belt (prospect.ts): a scan's sites, a site's survey, a run of mining days, put on the ship when done. */
  prospect?: import("./prospect").ProspectTask;
  /** Several faults mended at once (a shipyard's repairs). */
  fixFaults?: string[];
  /** Skimming a gas giant: in which layer (skimming.ts: 2 Extreme Shallows, 3 Shallows, 4 Deep), for the bridge's view. */
  layer?: 2 | 3 | 4;
  /** A sweep of a search area (missionplay.ts startSweep): the search as it stands after it, and any find to work. */
  sweep?: { job: string; rescue: import("./missions").Rescue; event?: ShipState["event"] };
  /** A Scout job's work done (scoutjobs.ts): the beacon serviced or the watch kept, for that job. */
  worked?: { job: string };
  /** A crippled ship's fault mended (missionplay.ts repairHer), or all of them (yardMendsHer). */
  herFix?: { job: string; fault?: string };
  /** Asking round for work and rumours (patrons.ts): what came of it, kept when done; its rumour goes up on the HUD. */
  heard?: { rumour?: import("./patrons").Rumour; patron?: import("./patrons").Patron; /** Somebody else met there, with work on foot. */ also?: import("./patrons").Patron; hud?: string };
  /** The sensors' search for a landing site round the mark at x, y (landing.ts): how far off the site found, or none. */
  siteSearch?: { x: number; y: number; far?: string; none?: string };
  /** The fault being worked on, whatever comes of it. */
  repairing?: string;
  /** Shipyard work (a refit, a part replaced, the yard's repairs): one job at a time, queued (addYardTask). */
  yard?: true;
  /** Paid for once it is done (a prize condemned, a salvage sold): Cr, and what for (paidWhenDone). */
  pays?: { cr: number; kind: import("./books").BookKind };
  spares?: number;
  condition?: number;
  log?: string;
  /** Its outcome rests on a crew member's check (a repair, a skim): its log line goes up on the bridge HUD when it ends (withHud). */
  hud?: boolean;
  /** Its line on the HUD is an alert (HudLine): a scan that finished the system or found a base. Lost hull points are one anyway. */
  alert?: true;
  /** A search or customs inspection on arrival (contraband.ts): what it found, logged and on the HUD when it ends, and any seizure and court case; `more`, the hours of the thorough search that follows before the case is heard (trade/inspection.ts). */
  found?: { log: string[]; court?: Court; seize?: string[]; more?: number };
  /** That search: what it will find is worked out again if goods are stowed before it ends (contraband.ts stow). */
  search?: import("./trade/contraband").SearchBy;
}

/**
 * What the ship is busy with where it is: refuelling, refining, a broker's
 * deal. Several can run at once. They run in real time like travel, on one
 * clock (hours since the ship got busy), and the bridge HUD lists them,
 * shortest first, each with a fast-forward to its end. When the last ends,
 * the game clock moves on by the time they took.
 */
export interface Busy {
  /** The busy clock: originH hours at originReal (ms), running at `rate` game hours per real hour... */
  originReal: number;
  originH: number;
  rate: number;
  /** ...until it reaches ffUntil (a fast-forward), then back to real time. */
  ffUntil?: number;
  tasks: Task[];
}

/** Hours on the busy clock now. */
export function busyHours(b: Busy, at = gameNow()): number {
  const h = b.originH + ((at - b.originReal) / 3_600_000) * b.rate;
  if (b.ffUntil === undefined || h <= b.ffUntil) return h;
  const reached = b.originReal + ((b.ffUntil - b.originH) / b.rate) * 3_600_000;
  return b.ffUntil + (at - reached) / 3_600_000;
}

/** Start something the ship is busy with, alongside anything already running (or, `startH`, later on the busy clock). */
export function addTask(g: GameState, task: Omit<Task, "startH">, startH?: number): GameState {
  if (!Number.isFinite(task.hours)) { console.error("[clock] a task of", task.hours, "hours:", task.label); task = { ...task, hours: 0 }; }
  const b = g.ship.busy ?? { originReal: gameNow(), originH: 0, rate: 1, tasks: [] };
  const next: GameState = { ...g, ship: { ...g.ship, busy: { ...b, tasks: [...b.tasks, { ...task, startH: Math.max(busyHours(b), startH ?? 0) }] } } };
  // Fast mode: the tasks run straight through to the last of them.
  if (!readSettings().fastMode) return next;
  const nb = next.ship.busy!;
  return fastForwardTo(next, tasksEnd(nb));
}

/**
 * Work paid for when it is done (playtest, 17 December 2026: prize sales of five and six days were paid and dated as they
 * began). `after`: the work's results, money and log line with them, worked out from `before`; both wait for its end.
 */
export function paidWhenDone(before: GameState, after: GameState, kind: import("./books").BookKind, line: string, task: Omit<Task, "startH" | "log" | "pays">): GameState {
  const { credits, books, log } = before.ship, cr = after.ship.credits - credits;
  return addTask({ ...after, ship: { ...after.ship, credits, books, log } }, { ...task, ...(cr ? { pays: { cr, kind } } : {}), log: `${before.date} ${line}` });
}

/**
 * Shipyard work (refits, parts replaced, the yard's repairs: the user's ruling, 14 December 2026): the yard does one
 * job at a time, each queued after the last; the annual overhaul runs alongside them, as that is when they'd be done.
 */
export function addYardTask(g: GameState, task: Omit<Task, "startH" | "yard">): GameState {
  const b = g.ship.busy;
  const free = b ? Math.max(busyHours(b), ...b.tasks.filter((k) => k.yard).map((k) => k.startH + k.hours)) : 0;
  return addTask(g, { ...task, yard: true }, free);
}

/** Whether the ship is busy with any of these. */
export const doing = (g: GameState, ...kinds: readonly TaskKind[]): boolean => (g.ship.busy?.tasks ?? []).some((t) => kinds.includes(t.kind));

/** The tasks, soonest done first, with the busy-clock hours left on each. */
export function tasksLeft(b: Busy, at = gameNow()): (Task & { left: number; end: number })[] {
  const h = busyHours(b, at);
  return b.tasks.map((t) => ({ ...t, end: t.startH + t.hours, left: Math.max(0, t.startH + t.hours - h) })).sort((x, y) => x.end - y.end);
}

/** When the last of the work under way ends, in busy hours. */
export const tasksEnd = (b: Busy): number => Math.max(0, ...b.tasks.map((k) => k.startH + k.hours));

/** The task last begun, if there is any. */
export const lastTask = (g: GameState): Task | undefined => g.ship.busy?.tasks[g.ship.busy.tasks.length - 1];

/** Fast-forward to the end of one task. When a task just begun runs on by itself is its own business: a scan by the player's setting, mining, a sweep and lying in wait always (the user's). */
export const fastForwardTask = (g: GameState, k: Task): GameState => fastForwardTo(g, k.startH + k.hours);

/** Fast-forward to a task's end: about four seconds of real time (twelve for a skim), then real time again. */
export function fastForwardTo(g: GameState, end: number): GameState {
  const b = g.ship.busy;
  if (!b || !Number.isFinite(end)) return g;
  const h = busyHours(b);
  if (end <= h + 0.001) return g;
  // Skimming a gas giant gets longer, about twelve seconds: the bridge shows the dive, the run through the clouds and
  // the climb out (bridge/skim.ts), and four seconds left no time in the clouds.
  const skim = b.tasks.some((k) => k.kind === "skim" && k.startH + k.hours > h && k.startH + k.hours <= end + 1e-6);
  const ms = paceMs(skim ? 12_000 : 4000);
  return { ...g, ship: { ...g.ship, busy: { ...b, originReal: gameNow(), originH: h, rate: ((end - h) * 3_600_000) / ms, ffUntil: end } } };
}

/** Customs going through the ship on arrival, and the port police searching her (contraband.ts arrivalLaw). */
export const CUSTOMS = "Customs inspection", POLICE_SEARCH = "Port police searching the ship", THOROUGH = "Customs searching the whole ship";

/**
 * Customs or the port police going through the ship (house rule, the user's): until they are done she can't leave (a
 * task, holdsShip), and nothing comes off her: no goods sold, no freight or mail delivered, no passengers ashore, and
 * nothing moved in or out of hidden compartments. Which of them it is, or null.
 */
export function underInspection(g: GameState): string | null {
  const b = g.ship.busy;
  if (!b) return null;
  const h = busyHours(b);
  const t = b.tasks.find((k) => (k.kind === "customs" || k.kind === "police") && k.startH + k.hours > h + 1e-6);
  return t ? (t.kind === "customs" ? "Customs are" : "The port police are") : null;
}

/** Why nothing can come off the ship now, for a disabled button's title; null if it can. */
export function inspectionBlock(g: GameState): string | null {
  const who = underInspection(g);
  return who ? `${who} going through the ship: nothing comes off her until they're done` : null;
}

/**
 * The tasks under way with their clock counted from now: for when what they have run so far has gone into the date.
 * `passed`: the hours gone by in all, where that is more than they have run (a jump played faster than its week).
 */
export function fromNow(b: Busy, passed = 0): Busy {
  const ran = busyHours(b), more = Math.max(0, passed - ran);
  return { ...b, originH: b.originH - ran, ...(b.ffUntil !== undefined ? { ffUntil: b.ffUntil - ran } : {}), tasks: b.tasks.map((k) => ({ ...k, startH: k.startH - ran - more })) };
}

/** Why nothing else can be done while a case waits before a court: shared by flying, fighting, fuel and all dealing. Null if none does. */
export const courtFirst = (g: GameState): string | null => (g.ship.court ? "The court must be heard first (Piloting)" : null);

/** The jump being plotted now, if one is. */
export const plottingNow = (g: GameState): Task | undefined => (g.ship.busy?.tasks ?? []).find((t) => t.kind === "plot");

/** Why the ship can do nothing for herself: in a rescue ship's hold (sos.ts). Null if she isn't. */
export const carried = (g: GameState): string | null =>
  g.ship.sos?.aboard ? `${g.ship.sos.tow ? "In tow by" : "Aboard"} the ${g.ship.sos.rescuer}, being ${g.ship.sos.tow ? "taken" : "carried"} to ${g.ship.sos.port} (due ${g.ship.sos.due})` : null;

/** Whether a task keeps the ship where it is: plotting a jump doesn't, nor waiting for the fuel to refine (setting off ends the wait, and the processor refines on the way). */
export const holds = (t: Task): boolean => !t.onTheWay && t.kind !== "plot" && t.kind !== "background" && t.kind !== "refine";

/** Whether something the ship is busy with keeps it where it is. */
export const holdsShip = (g: GameState): boolean => (g.ship.busy?.tasks ?? []).some(holds);

/** What the ship is busy with, soonest done first: "refuelling (1:20 to go), dealing (0:40)". */
export function busyText(g: GameState): string {
  const b = g.ship.busy;
  if (!b) return "";
  // A fast-forward's hidden clock for background work is nothing the crew are doing. Only the first letter lowered: a
  // name in the label keeps its capital ("keeping watch on Asteltine", the user's, 21 December 2026).
  return tasksLeft(b).filter((t) => t.kind !== "background").map((t) => `${t.label.charAt(0).toLowerCase()}${t.label.slice(1)} (${travelLabel(t.left)} to go)`).join(", ");
}
