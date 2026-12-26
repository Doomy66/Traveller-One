/**
 * The crew's skill checks rolled by the player, with the Roll Dice setting on (the user's, 26 December 2026): each
 * stops the game at that point in the rules and asks the dice window (electron/dice.cjs, src/dice) for the two dice.
 * Off, for a kind of check the player skips, or in a plain browser, which has no such window, the game's own stand.
 */
import { holdClock } from "./clock";
import { readSettings, writeSettings } from "./settings";
import { cap } from "./text";

/** One check, as the window shows it. */
export interface DiceAsk {
  /** What it is for: "Repairing the jump drive". */
  reason: string;
  /** What skipping it skips: every check of this kind ("Repairs"). */
  kind: string;
  who: string;
  dms: { label: string; dm: number }[];
  target: number;
  /** What decides it, where that isn't the target: an opposed check, or Initiative. */
  note?: string;
  /** The dice the game has rolled: where they land if none are typed in. */
  dice: [number, number];
}
export interface DiceBridge {
  /** Waits for the player: the dice, and whether to skip this kind from now on. Null: there is nobody to roll them. */
  ask(a: DiceAsk): { dice: [number, number]; skip: boolean } | null;
  /** For the dice window itself. */
  onAsk(show: (a: DiceAsk) => void): void;
  landed(dice: [number, number], skip: boolean): void;
  size(height: number): void;
  hide(): void;
}
declare global { interface Window { travellerDice?: DiceBridge } }

const app = () => (globalThis as { travellerDice?: DiceBridge }).travellerDice;
/** Whether there is a window to roll dice in: not in a plain browser. */
export const appHasDice = (): boolean => !!app();

let quietly = 0;
/** Something played out without the player (a fight left to the crew): no dice asked for in it. */
export function unasked<T>(f: () => T): T {
  quietly++;
  try { return f(); } finally { quietly--; }
}

/** Whether a kind of check is skipped, set in the dice window. */
export function skipRolls(kind: string, on: boolean): void {
  const s = readSettings(), rest = s.rollSkip.filter((k) => k !== kind);
  writeSettings({ ...s, rollSkip: on ? [...rest, kind] : rest });
}

/** One of our crew's checks: the dice it is made with, the game's own unless the player rolls them. */
export function ourDice(a: DiceAsk): [number, number] {
  const window = app();
  if (!window || quietly) return a.dice;
  const s = readSettings();
  if (s.rollDice === "off" || s.rollSkip.includes(cap(a.kind))) return a.dice;
  const t0 = Date.now(), r = window.ask({ ...a, reason: cap(a.reason), kind: cap(a.kind), who: a.who || "Nobody aboard" });
  holdClock(Date.now() - t0);
  if (!r) return a.dice;
  if (r.skip) skipRolls(cap(a.kind), true);
  return r.dice;
}

/**
 * One of our checks by its name, "Repairing the jump drive (Sparky)": the 2D it is made with. `roll` is the game's own;
 * `kind`, where the reason names a world or a ship, is what skipping it skips.
 */
export function rollFor(name: string, target: number, dms: DiceAsk["dms"], roll: number, kind?: string): number {
  const m = /^(.*) \(([^()]*)\)$/.exec(name), reason = m?.[1] ?? name;
  return ourRoll({ reason, kind: kind ?? reason, who: m?.[2] ?? "", dms, target }, roll);
}

/** The same, for a check rolled as one figure: 2D. */
function ourRoll(a: Omit<DiceAsk, "dice">, roll: number): number {
  const low = Math.max(1, roll - 6), x = low + Math.floor(Math.random() * (Math.min(6, roll - 1) - low + 1)), [p, q] = ourDice({ ...a, dice: [x, roll - x] });
  return p + q;
}
