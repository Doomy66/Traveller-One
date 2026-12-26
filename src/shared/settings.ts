/**
 * The player's settings, set on the terminal's Settings tab. Kept in
 * localStorage, so both windows see a change at once (the storage event).
 */
import type { BridgeChoice } from "./bridges";
import { SETTINGS_KEY } from "./keys";

/** The jump-space styles, as the bridge draws them (jumpspace.ts). */
export const JUMP_STYLES = ["Vortex", "Ink", "Membrane"] as const;

export type Quality = "high" | "medium" | "low";
/** Where a station opens: its own window on a second monitor else a pop-up, always a window, or always a pop-up. */
export type TerminalMode = "auto" | "window" | "popup";

export interface Settings {
  /** The bridge's graphics quality (Q on the bridge cycles it). */
  quality: Quality;
  terminal: TerminalMode;
  /** Which jump-space style a jump shows: 0 Vortex, 1 Ink, 2 Membrane, or -1 for a random one each jump. */
  jumpStyle: number;
  /** Pay the crew's salaries automatically when they fall due (if the account can cover them). */
  autoPaySalaries: boolean;
  /** Pay maintenance automatically when it falls due (if the account can cover it). */
  autoPayMaintenance: boolean;
  /** Pay the mortgage automatically when it falls due (if the account can cover it). */
  autoPayMortgage: boolean;
  /** The crew's mustering-out ship shares count towards the ship while they are aboard. */
  poolShipShares: boolean;
  /** The crew's mustering-out cash buys them a share of the ship's account; they cash it in, profit or loss, when they leave. */
  poolCredits: boolean;
  /** The crew drawn in their chairs on the bridge; off, the chairs are empty. */
  showAvatars: boolean;
  /** A jump fast-forwards as soon as it starts: about fifteen seconds of jump space instead of a week. */
  skipJump: boolean;
  /** Every manoeuvre (a trip across the system, docking, landing, lifting off) and a Detailed Scan fast-forwards as soon as it starts; off, it plays in real time until the HUD's fast-forward. */
  fastManoeuvres: boolean;
  /** Which bridge the ship has: "auto" picks by the ship's size and whether it is a warship (bridges.ts). */
  bridge: BridgeChoice;
  /** Courts go easy on smugglers: no sentence worse than a fine or exile. Off, the book's sentences, prison and death included. */
  lenientSentences: boolean;
  /** What people can carry on foot before it slows them (ground/kit.ts canCarry), ours and theirs: the book's weight, twice it, or any. */
  carrying: "book" | "double" | "ignore";
  /** The bridge HUD shows each check's dice and DMs; off, just what came of it (plainroll.ts). The log keeps them. */
  hudRolls: boolean;
  /** The bridge gives up some of its graphics while the frame rate is low, and takes them back when it can (bridge/picture.ts). */
  adaptiveQuality: boolean;
  /** Ask GitHub at start-up whether there is a later release, and say so on the HUD (electron/main.cjs). */
  checkUpdates: boolean;
  /** Fast mode: no waiting at all. Every trip, jump, task and wait is over as soon as it starts (FAST_MS), and the
   * landing, lift-off and skimming are not slowed to be watched. The clock still moves on by all of it. */
  fastMode: boolean;
  /** The crew's skill checks rolled by the player in a window of dice (rolling.ts), which stays up until the next ("stay") or closes itself ("brief"). */
  rollDice: "off" | "stay" | "brief";
  /** The kinds of check it isn't shown for, ticked in that window; Roll Dice turned off or on clears them. */
  rollSkip: string[];
  /** How loud the game is, 0 (silent) to 100 (ui/sound.ts). */
  volume: number;
}

const KEY = SETTINGS_KEY;
export const DEFAULT_VOLUME = 60;
/**
 * A new player's settings (the user's, 28 November 2026, for the first release): the bills paid as they fall due,
 * lenient courts, and medium graphics, safer on a graphics card nobody has tried it on (Q on the bridge changes it).
 */
const DEFAULTS: Settings = { quality: "medium", terminal: "auto", jumpStyle: 1, autoPaySalaries: true, autoPayMaintenance: true, autoPayMortgage: true, poolShipShares: false, poolCredits: false, showAvatars: true, skipJump: true, fastManoeuvres: false, lenientSentences: true, carrying: "book", hudRolls: true, adaptiveQuality: true, checkUpdates: true, bridge: "auto", fastMode: false, rollDice: "off", rollSkip: [], volume: DEFAULT_VOLUME };

export function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writeSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // No storage: settings last only this session.
  }
}

/** How long anything takes in Fast mode, real ms: the trip watcher's tick (arrive.ts watchTrips), so it is over at the next. */
export const FAST_MS = 200;
/** A fast-forward's real ms: as given, or FAST_MS in Fast mode (the user's, 14 December 2026: "no waiting at all"). */
export const paceMs = (ms: number): number => (readSettings().fastMode ? Math.min(ms, FAST_MS) : ms);
