/**
 * Ship combat, turn by turn (docs/combat-research.md; Core Rulebook 2022
 * pp164-177, High Guard 2022). Plain state and plain functions: the Weapons
 * station shows it and the player's choices drive it (act), the pirates
 * play their side (combat/pirates.ts), and every roll is logged with its DMs.
 *
 * - A fight opens with the pirates' hail: comply (they loot, no shots), run, or fight.
 * - Each round is six minutes and three steps (Core p164): Manoeuvre, Attack,
 *   Actions, the ships acting in Initiative order (2D + Pilot + Thrust, and the
 *   captain's Tactics at the start, Leadership during it). The player's part of
 *   a step ends with Done.
 * - Manoeuvre: close, open or hold, keeping Thrust back for evasive action, or
 *   a point for aiding the gunners. Both ships' Thrust is netted and banked
 *   against the band's cost to move (closing adds, a chase is the difference).
 * - Attack: each mount fires once: 2D + Gunner (turret) + DEX, 8+, with the
 *   book's DMs. The target may react (Core p171): evasive action (DM − its
 *   pilot's skill for each Thrust point spent), sand against lasers, or point
 *   defence against missiles. Damage is the dice (+1 a die per extra weapon of
 *   the kind) + Effect − armour (less AP), ×3 for barbettes. Effect 6+ that does
 *   damage is a critical hit (Severity = Effect − 5), as is every further 10%
 *   of hull lost (Severity 1). Called shots at Short or closer, DM−2, choose
 *   where a critical hit lands.
 * - Missiles: a salvo flies by the launch band (Medium or closer: at once;
 *   Long 1 round, Very Long 4, Distant 10), +1 a missile and the Smart DM, one
 *   missile's damage less armour × Effect (at most the missiles left).
 * - Actions: sensor lock (+2 to attacks), breaking the enemy's lock,
 *   electronic warfare against a salvo, a repair to one critical hit, the
 *   captain's Leadership, overloading the drive, reloading a rack, jumping.
 * - It ends when one side is destroyed or disabled, the pirates break off out
 *   of sensor range, the player escapes (out of range, or by jump), surrenders,
 *   or loses a boarding (the Core Rulebook's quick rule, p175).
 */
import { BANDS, BAND_NAME, LOCATIONS, LOCATION_NAME, type Band, type CombatShip, type Hand, type Location, type Mount, type WeaponGroup } from "./ships";

export type Side = "player" | "pirate";
export type Step = "hail" | "manoeuvre" | "attack" | "actions" | "over";
export const STEP_NAME: Readonly<Record<Step, string>> = { hail: "Hail", manoeuvre: "Manoeuvre", attack: "Attack", actions: "Actions", over: "Over" };

export interface Roll {
  who: string;
  what: string;
  dice: number[];
  dms: { label: string; dm: number }[];
  total: number;
  target?: number;
  effect?: number;
}

export interface LogLine {
  round: number;
  step: Step;
  side: Side | "both";
  text: string;
  roll?: Roll;
  /** For the range plot's animations. */
  fx?: "shot" | "hit" | "miss" | "missile" | "crit" | "move" | "sand" | "pd" | "dock" | "end";
}

export interface Salvo {
  id: string;
  from: Side;
  missiles: number;
  roundsLeft: number;
  /** Launched at Distant: DM−2 when it strikes. */
  far: boolean;
  tl: number;
  /** The target's crew know it is coming (a Routine (6+) sensor check at launch): they can fight it. */
  seen: boolean;
}

export interface Intent { move: "close" | "open" | "hold"; keep: number; aid: boolean }

/** What a side has done this round. */
export interface Turn {
  intent: Intent;
  /** Thrust points still kept for evasive action this round. */
  evade: number;
  /** The aid-gunners task chain DM for this round's attacks. */
  aidDM: number;
  /** Mounts that have fired, launched, reloaded or been used for point defence this round. */
  used: string[];
  /**
   * Mounts whose sandcasters have been used this round. A turret holding different weapons uses only one type
   * a round (Core p169), so a turret that has cast sand can't fire its laser or missiles, and one that has fired
   * can't cast sand. Sand itself may be cast again and again, a canister each time.
   */
  sanded: string[];
  sensors: boolean;
  engineer: boolean;
  captain: boolean;
}

export type Outcome =
  | "complied" | "surrendered" | "boarded" | "destroyed" | "escaped" | "jumped"
  | "pirates fled" | "pirates disabled" | "pirates destroyed" | "boarders repelled";

export const OUTCOME_TEXT: Readonly<Record<Outcome, string>> = {
  complied: "The ship heaved to and let the pirates take what they wanted.",
  surrendered: "The ship surrendered; the pirates docked and took what they wanted.",
  boarded: "The pirates fought their way aboard and took what they wanted.",
  destroyed: "The ship was destroyed.",
  escaped: "The ship got clear, beyond the pirates' sensors.",
  jumped: "The ship jumped out.",
  "pirates fled": "The pirates broke off and ran.",
  "pirates disabled": "The pirate ship was disabled: it can neither fight nor run.",
  "pirates destroyed": "The pirate ship was destroyed.",
  "boarders repelled": "The boarders were thrown back; the pirates cast off and ran.",
};

/** An attack waiting on the player's reaction: what is coming and what they could do. */
export interface Pending {
  from: Side;
  mount?: string;
  group?: number;
  salvo?: string;
  called?: Location | null;
}

export interface CombatState {
  seed: number;
  rolls: number;
  round: number;
  step: Step;
  /** Who is acting in this step (index into order), and who has finished it. */
  order: Side[];
  acting: number;
  initiative: Record<Side, number>;
  /** Leadership's Effect, for next round's Initiative. */
  rally: Record<Side, number>;
  range: Band;
  bank: number;
  ships: Record<Side, CombatShip>;
  turns: Record<Side, Turn>;
  /** A side has a sensor lock on the other. */
  locks: Record<Side, boolean>;
  salvos: Salvo[];
  /** Salvos already dealt with in this Attack step. */
  struck: string[];
  pending: Pending | null;
  log: LogLine[];
  /** Pirates breaking off; the player surrendered. */
  fleeing: boolean;
  surrendered: boolean;
  /** Docked by the pirates, and the boarding fight's rounds to go and its DM to the boarders. */
  docked: boolean;
  boarding: { rounds: number; dm: number } | null;
  /** Repairs under way: a side's location, and its cumulative DM (Core p172). */
  repairs: Record<string, number>;
  /** Thrust gained for next round by overloading the drive, and the repeat penalty. */
  overload: Record<Side, { thrust: number; tries: number }>;
  /** The ship can jump: clear of the 100-diameter limit, with a plot and a working drive. */
  canJump: boolean;
  /** Game minutes the fight has taken (six a round). */
  minutes: number;
  /** A round has ended: the pirates look at how it's going before the next. */
  reviewDue: boolean;
  /** The round the range last changed, or the fight began. */
  moved: number;
  /** Rounds the pirates have been running with the player not chasing: two, and they're gone. */
  unchased: number;
  outcome: Outcome | null;
}

/** Thrust to change band from each band (Core p165). */
export const MOVE_COST: Readonly<Record<Band, number>> = { adjacent: 1, close: 1, short: 2, medium: 5, long: 10, veryLong: 25, distant: 50 };
const RANGE_DM: Readonly<Record<Band, number>> = { adjacent: 1, close: 1, short: 1, medium: 0, long: -2, veryLong: -4, distant: -6 };
const MISSILE_FLIGHT: Readonly<Record<Band, number>> = { adjacent: 0, close: 0, short: 0, medium: 0, long: 1, veryLong: 4, distant: 10 };
export const other = (s: Side): Side => (s === "player" ? "pirate" : "player");
const bandIndex = (b: Band) => BANDS.indexOf(b);

// ---- Dice ----------------------------------------------------------------------

/** A die from the fight's own seeded stream: the same choices give the same fight, and a saved fight carries on. */
function d6(s: CombatState): number {
  s.rolls++;
  let h = (s.seed ^ Math.imul(s.rolls, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) % 6 + 1;
}
const roll = (s: CombatState, n: number) => Array.from({ length: n }, () => d6(s));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** A 2D check: who, what, the DMs and the target number; logged by the caller. */
function check(s: CombatState, who: string, what: string, dms: { label: string; dm: number }[], target: number): Roll {
  const dice = roll(s, 2), real = dms.filter((d) => d.dm !== 0);
  const total = sum(dice) + sum(real.map((d) => d.dm));
  return { who, what, dice, dms: real, total, target, effect: total - target };
}

function say(s: CombatState, side: Side | "both", text: string, roll?: Roll, fx?: LogLine["fx"]): void {
  s.log.push({ round: s.round, step: s.step, side, text, ...(roll ? { roll } : {}), ...(fx ? { fx } : {}) });
}

// ---- The ships' state ---------------------------------------------------------

/** Thrust a ship has now: less for a damaged drive or power plant, more for an overloaded drive. */
export function thrustNow(s: CombatState, side: Side): number {
  const sh = s.ships[side], m = sh.crits.mdrive ?? 0, p = sh.crits.power ?? 0;
  if (m >= 5 || p >= 4) return 0;
  return Math.max(0, sh.thrust - Math.max(0, Math.min(3, m - 1))) + s.overload[side].thrust;
}

/** The furthest band a ship's sensors can still see (Sensors critical hits, Core p170). */
function sensorReach(sh: CombatShip): number {
  const v = sh.crits.sensors ?? 0;
  return v >= 6 ? -1 : v >= 2 ? Math.max(0, 5 - v) : 6;
}

/** Whether a turret holds a weapon besides sand. */
const hasGuns = (m: Mount) => m.groups.some((g) => !g.sand);
const gunsOf = (m: Mount) => m.groups.filter((g) => !g.sand).map((g) => g.label.toLowerCase()).join(" and ");

function canFire(sh: CombatShip, m: Mount): boolean {
  return m.state !== "disabled" && m.state !== "destroyed" && (sh.crits.power ?? 0) < 4;
}

/** A mount's weapon groups that can reach the target at this range (missiles and sand aside). */
function inRange(g: WeaponGroup, range: Band): boolean {
  return g.range !== null && bandIndex(range) <= bandIndex(g.range);
}

function freshTurn(keep = 0): Turn {
  return { intent: { move: "hold", keep, aid: false }, evade: 0, aidDM: 0, used: [], sanded: [], sensors: false, engineer: false, captain: false };
}

// ---- Starting ---------------------------------------------------------------------

export interface Start {
  player: CombatShip;
  pirate: CombatShip;
  seed: number;
  range: Band;
  canJump: boolean;
}

/** A fight, at its hail: the pirates call on the ship to heave to. */
export function startCombat(st: Start): CombatState {
  const s: CombatState = {
    seed: st.seed >>> 0, rolls: 0, round: 0, step: "hail", order: ["player", "pirate"], acting: 0,
    initiative: { player: 0, pirate: 0 }, rally: { player: 0, pirate: 0 },
    range: st.range, bank: 0, ships: { player: st.player, pirate: st.pirate },
    turns: { player: freshTurn(), pirate: freshTurn() }, locks: { player: false, pirate: false },
    salvos: [], struck: [], pending: null, log: [], fleeing: false, surrendered: false, docked: false, boarding: null,
    repairs: {}, overload: { player: { thrust: 0, tries: 0 }, pirate: { thrust: 0, tries: 0 } }, canJump: st.canJump, minutes: 0, reviewDue: false, moved: 0, unchased: 0, outcome: null,
  };
  say(s, "pirate", `A ship at ${BAND_NAME[st.range]} range, ${st.pirate.name} (${st.pirate.type}, ${st.pirate.tons} t), hails: "Heave to and prepare to be boarded. Hand over your cargo and nobody gets hurt."`, undefined, "move");
  return s;
}

/** Initiative for both, at the first round: 2D + Pilot + Thrust, and the captain's Tactics (naval) Effect (Core p165). */
function rollInitiative(s: CombatState): void {
  for (const side of ["player", "pirate"] as Side[]) {
    const sh = s.ships[side], c = sh.crew;
    const tactics = check(s, c.tactics.name, "Tactics (naval)", [{ label: "Tactics + INT", dm: c.tactics.dm }], 8);
    const tDM = Math.max(-3, Math.min(3, tactics.effect!));
    const r = check(s, c.pilot.name, "Initiative", [{ label: "Pilot", dm: Math.max(-3, c.pilot.skill) }, { label: "Thrust", dm: thrustNow(s, side) }, { label: "Tactics Effect", dm: tDM }], 0);
    s.initiative[side] = r.total;
    say(s, side, `${side === "player" ? "Our" : "Their"} Initiative: ${r.total}.`, r);
  }
  orderBy(s);
}

function orderBy(s: CombatState): void {
  const p = s.initiative.player + s.rally.player, q = s.initiative.pirate + s.rally.pirate;
  s.order = p >= q ? ["player", "pirate"] : ["pirate", "player"];
}

// ---- What the player can do ------------------------------------------------------

export interface Action {
  id: string;
  label: string;
  detail?: string;
  /** Grouped in the panel: the step's own, reactions, or always there. */
  group: "step" | "react" | "always";
  disabled?: string;
}

/** Everything open to the player now: a reaction if one is waiting, else the current step's actions and Done. */
export function actions(s: CombatState): Action[] {
  if (s.outcome) return [];
  const me = s.ships.player, turn = s.turns.player, out: Action[] = [];
  if (s.pending) {
    const p = s.pending;
    const missile = !!p.salvo, laser = !missile && p.mount ? groupOf(s, p) ?.laser : false;
    if (turn.evade > 0) out.push({ id: "react:evade", label: `Evasive action (${turn.evade} Thrust kept)`, detail: `Their attack takes DM−${Math.max(0, me.crew.pilot.skill)} (${me.crew.pilot.name}'s Pilot)`, group: "react" });
    for (const [i, m] of me.mounts.entries()) {
      if (!canFire(me, m)) continue;
      const g = me.crew.gunners[i];
      if (!g) continue;
      if (laser && m.groups.some((x) => x.sand)) {
        const why = m.sand <= 0 ? "No sand left" : turn.used.includes(m.id) ? "The turret has already fired this round: one weapon type a round" : null;
        out.push({ id: `react:sand:${m.id}`, label: `Sand from ${m.label}`, detail: `${g.name}: Gunner check; 1D + Effect more armour against this laser (${m.sand} canisters)${hasGuns(m) && !turn.sanded.includes(m.id) ? `. The turret's ${gunsOf(m)} can't fire this round` : ""}`, group: "react", ...(why ? { disabled: why } : {}) });
      }
      if (missile && m.groups.some((x) => x.laser)) {
        const why = turn.used.includes(m.id) ? "The turret has already been used this round" : turn.sanded.includes(m.id) ? "The turret has cast sand this round: one weapon type a round" : null;
        out.push({ id: `react:pd:${m.id}`, label: `Point defence: ${m.label}`, detail: `${g.name}: Gunner check; Effect missiles shot down (that turret can't fire this round)`, group: "react", ...(why ? { disabled: why } : {}) });
      }
    }
    out.push({ id: "react:none", label: "Take it", group: "react" });
    return out;
  }
  if (s.step === "hail") {
    out.push({ id: "hail:comply", label: "Heave to", detail: "They take as much cargo as they can carry and a quarter of the credits; no shots fired", group: "step" });
    out.push({ id: "hail:run", label: "Run", detail: "Open the range and try to lose them", group: "step" });
    out.push({ id: "hail:fight", label: "Fight", detail: "Stand and fight", group: "step" });
    return out;
  }
  if (s.order[s.acting] !== "player") return [];
  const thrust = thrustNow(s, "player");
  if (s.step === "manoeuvre") {
    const t = turn.intent, moving = Math.max(0, thrust - t.keep - (t.aid ? 1 : 0));
    const mv = (m: Intent["move"], label: string, detail: string) => out.push({ id: `move:${m}`, label: `${t.move === m ? "● " : ""}${label}`, detail, group: "step" });
    mv("close", "Close in", `${moving} Thrust towards them`);
    mv("open", "Pull away", `${moving} Thrust away from them`);
    mv("hold", "Hold the range", "No Thrust on movement");
    out.push({ id: "keep:more", label: `Keep Thrust for evasive action: ${t.keep}`, detail: "One more point held back to dodge an attack", group: "step", ...(t.keep + (t.aid ? 1 : 0) >= thrust ? { disabled: "No Thrust left" } : {}) });
    if (t.keep > 0) out.push({ id: "keep:less", label: "Keep one point less", group: "step" });
    out.push({ id: "aid", label: `${t.aid ? "● " : ""}Aid the gunners (1 Thrust)`, detail: `${me.crew.pilot.name}: a Pilot check that steadies this round's shots (task chain)`, group: "step", ...(!t.aid && t.keep >= thrust ? { disabled: "No Thrust left" } : {}) });
  }
  if (s.step === "attack" && !s.docked) {
    for (const [i, m] of me.mounts.entries()) {
      const g = me.crew.gunners[i];
      if (turn.used.includes(m.id)) continue;
      if (!canFire(me, m)) continue;
      if (!g) { out.push({ id: `none:${m.id}`, label: `${m.label}: nobody to man it`, group: "step", disabled: "No gunner" }); continue; }
      if (turn.sanded.includes(m.id) && hasGuns(m)) { out.push({ id: `none:${m.id}`, label: `${m.label}: cast sand this round`, detail: "A turret uses one weapon type a round", group: "step", disabled: "Sand used" }); continue; }
      for (const [k, grp] of m.groups.entries()) {
        if (grp.sand) continue;
        if (grp.missile) {
          out.push({ id: `launch:${m.id}:${k}`, label: `${m.label}: launch missiles`, detail: `${g.name}; ${m.missiles} left; ${MISSILE_FLIGHT[s.range] ? `${MISSILE_FLIGHT[s.range]} round${MISSILE_FLIGHT[s.range] === 1 ? "" : "s"} to arrive` : "strikes at once"}`, group: "step", ...(m.missiles <= 0 ? { disabled: "Empty: reload in the Actions step" } : {}) });
          continue;
        }
        const reach = inRange(grp, s.range);
        out.push({ id: `fire:${m.id}:${k}`, label: `${m.label}: fire ${grp.count > 1 ? `${grp.count} ` : ""}${grp.label}${grp.count > 1 ? "s" : ""}`, detail: `${g.name}, Gunner ${g.dm >= 0 ? "+" : ""}${g.dm}; ${grp.dice}D damage`, group: "step", ...(reach ? {} : { disabled: `Out of range (${BAND_NAME[grp.range!]} at most)` }) });
        if (reach && bandIndex(s.range) <= bandIndex("short")) {
          out.push({ id: `called:${m.id}:${k}:mdrive`, label: `${m.label}: aim at their drive`, detail: "Called shot, DM−2: a critical hit lands on the manoeuvre drive", group: "step" });
          out.push({ id: `called:${m.id}:${k}:weapon`, label: `${m.label}: aim at their weapons`, detail: "Called shot, DM−2: a critical hit lands on a weapon", group: "step" });
        }
      }
    }
  }
  if (s.step === "actions") {
    const c = me.crew;
    if (!turn.sensors) {
      if (!s.locks.player) out.push({ id: "lock", label: "Sensor lock", detail: `${c.sensors.name}: Electronics (sensors) 8+; DM+2 to our attacks while it holds`, group: "step", ...(bandIndex(s.range) > sensorReach(me) ? { disabled: "The sensors can't see that far" } : {}) });
      if (s.locks.pirate) out.push({ id: "breaklock", label: "Break their lock", detail: `${c.sensors.name}: opposed Electronics (sensors)`, group: "step" });
      for (const v of s.salvos.filter((x) => x.from === "pirate" && x.seen)) out.push({ id: `ew:${v.id}`, label: `Jam the incoming missiles (${v.missiles})`, detail: `${c.sensors.name}: Electronics (sensors) 10+; Effect missiles lost`, group: "step" });
    }
    if (!turn.engineer) {
      for (const loc of LOCATIONS) {
        const sev = me.crits[loc] ?? 0;
        if (sev > 0 && loc !== "hull" && loc !== "cargo" && loc !== "fuel" && loc !== "crew") out.push({ id: `repair:${loc}`, label: `Repair: ${LOCATION_NAME[loc]} (Severity ${sev})`, detail: `${c.engineer.name}: Engineer 8+ at DM−${sev}${s.repairs[`player|${loc}`] ? `, +${s.repairs[`player|${loc}`]} for the work so far` : ""}`, group: "step" });
      }
      for (const m of me.mounts.filter((x) => x.state === "damaged" || x.state === "disabled")) out.push({ id: `fixmount:${m.id}`, label: `Repair ${m.label}`, detail: `${c.engineer.name}: Engineer 8+ at DM−${m.state === "damaged" ? 1 : 2}`, group: "step" });
      if (thrust > 0) out.push({ id: "overload", label: "Overload the drive", detail: `${c.engineer.name}: Engineer (m-drive) 10+; +1 Thrust next round, a risk to the drive`, group: "step" });
      if (s.canJump && (me.crits.jdrive ?? 0) < 2) out.push({ id: "jump", label: "Jump out", detail: "Astrogation and Engineer (j-drive), both harder in a hurry; the fight ends if it works", group: "step" });
    }
    if (!turn.captain) out.push({ id: "rally", label: "Rally the crew", detail: `${c.leadership.name}: Leadership; its Effect adds to next round's Initiative`, group: "step" });
    for (const m of me.mounts.filter((x) => x.groups.some((g) => g.missile) && x.missiles <= 0)) out.push({ id: `reload:${m.id}`, label: `Reload ${m.label}`, detail: "It can't fire next round", group: "step" });
  }
  out.push({ id: "done", label: "Done", detail: `End the ${STEP_NAME[s.step]} step`, group: "step" });
  if (!s.surrendered) out.push({ id: "surrender", label: "Surrender", detail: "Heave to: they board and take what they want", group: "always" });
  return out;
}

function groupOf(s: CombatState, p: Pending): WeaponGroup | undefined {
  const m = s.ships[p.from].mounts.find((x) => x.id === p.mount);
  return m && p.group !== undefined ? m.groups[p.group] : undefined;
}

// ---- Acting ------------------------------------------------------------------------

/** Apply one of the player's actions (an id from actions()), then let the fight run on until the player is needed again. */
export function act(s0: CombatState, id: string, pirates: PirateMind): CombatState {
  if (actions(s0).find((x) => x.id === id)?.disabled) return s0;
  const s = structuredClone(s0) as CombatState;
  if (s.outcome) return s;
  const turn = s.turns.player, me = s.ships.player;
  const [kind, a, b, c] = id.split(":");
  if (s.pending) {
    resolvePending(s, kind === "react" ? { how: a as Reaction["how"], mount: b } : { how: "none" });
    return run(s, pirates);
  }
  switch (kind) {
    case "hail":
      if (a === "comply") { say(s, "player", "We heave to.", undefined, "end"); s.outcome = "complied"; return s; }
      say(s, "player", a === "run" ? "We run for it." : "We stand and fight.");
      s.turns.player.intent.move = a === "run" ? "open" : "close";
      beginRound(s);
      return run(s, pirates);
    case "surrender":
      s.surrendered = true;
      say(s, "player", "We signal our surrender and cut the drive.", undefined, "end");
      s.outcome = "surrendered";
      return s;
    case "move": turn.intent.move = a as Intent["move"]; return s;
    case "keep": turn.intent.keep = Math.max(0, turn.intent.keep + (a === "more" ? 1 : -1)); return s;
    case "aid": turn.intent.aid = !turn.intent.aid; return s;
    case "fire": case "called": {
      const m = me.mounts.find((x) => x.id === a)!;
      attack(s, "player", m, Number(b), kind === "called" ? (c as Location) : null, pirates);
      return run(s, pirates);
    }
    case "launch": {
      const m = me.mounts.find((x) => x.id === a)!;
      launch(s, "player", m, pirates);
      return run(s, pirates);
    }
    case "lock": sensorLock(s, "player"); return s;
    case "breaklock": breakLock(s, "player"); return s;
    case "ew": jam(s, "player", a!); return s;
    case "repair": repair(s, "player", a as Location); return s;
    case "fixmount": fixMount(s, "player", a!); return s;
    case "overload": overload(s, "player"); return s;
    case "jump": jump(s); return s;
    case "rally": rally(s, "player"); return s;
    case "reload": reload(s, "player", a!); return s;
    case "done": finishPart(s); return run(s, pirates);
    default: return s;
  }
}

/** The pirates' side, played by combat/pirates.ts: called for their part of each step, and to react to attacks. */
export interface PirateMind {
  manoeuvre(s: CombatState): void;
  /** Their next attack this step, or null when they have finished firing. */
  attack(s: CombatState): { mount: string; group: number; called: Location | null; launch?: boolean } | null;
  actions(s: CombatState): void;
  react(s: CombatState, p: Pending): Reaction;
  /** At the end of each round: whether they break off. */
  review(s: CombatState): void;
}

/** Run the fight on: the pirates' turns, salvos striking, steps ending, until the player has a choice to make. */
export function run(s: CombatState, pirates: PirateMind): CombatState {
  for (let guard = 0; guard < 200 && !s.outcome && !s.pending && s.step !== "hail"; guard++) {
    if (s.reviewDue) { s.reviewDue = false; pirates.review(s); continue; }
    // Salvos that arrive this round strike at the start of the Attack step.
    if (s.step === "attack") {
      const due = s.salvos.find((v) => v.roundsLeft <= 0 && !s.struck.includes(v.id));
      if (due) { strike(s, due, pirates); continue; }
    }
    const side = s.order[s.acting];
    if (side === "player") return s;
    if (s.step === "manoeuvre") pirates.manoeuvre(s);
    else if (s.step === "attack") {
      const next = s.docked || s.surrendered ? null : pirates.attack(s);
      if (next) {
        const m = s.ships.pirate.mounts.find((x) => x.id === next.mount)!;
        if (next.launch) launch(s, "pirate", m, pirates); else attack(s, "pirate", m, next.group, next.called, pirates);
        continue;
      }
    } else if (s.step === "actions") pirates.actions(s);
    finishPart(s);
  }
  return s;
}

/** The side acting has finished its part of the step: on to the other, or the next step. */
function finishPart(s: CombatState): void {
  if (s.acting < s.order.length - 1) { s.acting++; return; }
  s.acting = 0;
  if (s.step === "manoeuvre") { resolveMovement(s); s.step = "attack"; s.struck = []; }
  else if (s.step === "attack") s.step = "actions";
  else if (s.step === "actions") endRound(s);
}

function beginRound(s: CombatState): void {
  s.round++;
  if (s.round === 1) rollInitiative(s);
  else orderBy(s);
  const keep = s.turns.player.intent;
  s.turns = { player: freshTurn(), pirate: freshTurn() };
  // The player's last choice of movement carries over (Done keeps it), with the Thrust held back clipped to what there is.
  s.turns.player.intent = { move: keep.move, keep: Math.min(keep.keep, thrustNow(s, "player")), aid: false };
  s.step = "manoeuvre";
  s.acting = 0;
}

function endRound(s: CombatState): void {
  s.minutes += 6;
  for (const side of ["player", "pirate"] as Side[]) s.overload[side].thrust = 0;
  for (const v of s.salvos) v.roundsLeft--;
  s.salvos = s.salvos.filter((v) => v.missiles > 0 && v.roundsLeft > -1);
  // Boarding under way: a round nearer the fight being settled.
  if (s.boarding && --s.boarding.rounds <= 0) settleBoarding(s);
  if (s.outcome) return;
  // Pirates on the run with nobody after them are soon gone (the fight needn't wait for Distant).
  if (s.fleeing && !s.docked) {
    s.unchased = s.turns.player.intent.move === "close" ? 0 : s.unchased + 1;
    if (s.unchased >= 2) { say(s, "pirate", "They run, and nobody follows: they're soon off the scopes.", undefined, "end"); s.outcome = "pirates fled"; return; }
  }
  checkEnd(s);
  if (s.outcome) return;
  beginRound(s);
  s.rally = { player: 0, pirate: 0 };
  s.reviewDue = true;
}

// ---- Manoeuvre --------------------------------------------------------------------

/** Both ships' Thrust on movement, netted and banked against the band's cost (Core p165). */
function resolveMovement(s: CombatState): void {
  const thrust = { player: thrustNow(s, "player"), pirate: thrustNow(s, "pirate") };
  let net = 0;
  for (const side of ["player", "pirate"] as Side[]) {
    const t = s.turns[side].intent, spend = Math.max(0, thrust[side] - t.keep - (t.aid ? 1 : 0));
    s.turns[side].evade = Math.min(t.keep, thrust[side]);
    net += t.move === "close" ? spend : t.move === "open" ? -spend : 0;
    if (t.aid && thrust[side] > 0) {
      const c = s.ships[side].crew.pilot;
      const r = check(s, c.name, "Pilot: aid the gunners", [{ label: "Pilot + DEX", dm: c.dm }, ...mdriveDM(s.ships[side])], 8);
      s.turns[side].aidDM = chainDM(r.effect!);
      say(s, side, `${c.name} steadies the ship for the gunners: DM${sign(s.turns[side].aidDM)} to this round's attacks.`, r);
    }
  }
  if (s.docked) { s.bank = 0; return; }
  s.bank = Math.sign(net) !== Math.sign(s.bank) ? net : s.bank + net;
  const was = s.range;
  for (;;) {
    const cost = MOVE_COST[s.range];
    if (s.bank > 0 && s.range !== "adjacent" && s.bank >= cost) { s.bank -= cost; s.range = BANDS[bandIndex(s.range) - 1]!; continue; }
    if (s.bank < 0 && -s.bank >= cost) {
      if (s.range === "distant") { lostContact(s); return; }
      s.bank += cost; s.range = BANDS[bandIndex(s.range) + 1]!; continue;
    }
    break;
  }
  if (s.range !== was) s.moved = s.round;
  if (s.range !== was) say(s, "both", `The range ${bandIndex(s.range) < bandIndex(was) ? "closes" : "opens"} to ${BAND_NAME[s.range]}.`, undefined, "move");
  else if (net) say(s, "both", `${net > 0 ? "Closing" : "Opening"}: ${Math.abs(s.bank)} of ${MOVE_COST[s.range]} Thrust to the next band.`, undefined, "move");
  // Locks lost when the range opens past what a damaged sensor suite can see.
  for (const side of ["player", "pirate"] as Side[]) if (s.locks[side] && bandIndex(s.range) > sensorReach(s.ships[side])) { s.locks[side] = false; say(s, side, `${side === "player" ? "Our" : "Their"} sensor lock is lost at this range.`); }
}

function lostContact(s: CombatState): void {
  say(s, "both", "The range opens beyond Distant: contact is lost.", undefined, "end");
  s.outcome = s.fleeing ? "pirates fled" : "escaped";
}

const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
/** The task chain DM a check's Effect passes on (Core p63). */
const chainDM = (e: number) => (e <= -6 ? -3 : e <= -2 ? -2 : e === -1 ? -1 : e === 0 ? 1 : e <= 5 ? 2 : 3);
/** A damaged manoeuvre drive's DM−1 to every check to control the ship (Core p170). */
const mdriveDM = (sh: CombatShip) => ((sh.crits.mdrive ?? 0) >= 1 ? [{ label: "drive damaged", dm: -1 }] : []);

// ---- Attacks ----------------------------------------------------------------------

export interface Reaction { how: "none" | "evade" | "sand" | "pd"; mount?: string }

/** Declare an attack by a mount: the target reacts (the player is asked; the pirates decide), then it is rolled. */
function attack(s: CombatState, side: Side, m: Mount, group: number, called: Location | null, pirates: PirateMind): void {
  s.turns[side].used.push(m.id);
  const p: Pending = { from: side, mount: m.id, group, called };
  if (side === "pirate") { s.pending = p; return; } // the player reacts first (actions() offers the choices)
  resolvePending(s, pirates.react(s, p), p);
}

/** Roll an attack, the target's reaction applied: hit, damage, critical hits. */
function resolvePending(s: CombatState, re: Reaction, p0?: Pending): void {
  const p = p0 ?? s.pending!;
  s.pending = null;
  if (p.salvo) { strikeResolve(s, s.salvos.find((v) => v.id === p.salvo)!, re); return; }
  const side = p.from, tgt = other(side), sh = s.ships[side], target = s.ships[tgt];
  const m = sh.mounts.find((x) => x.id === p.mount)!, g = m.groups[p.group!]!;
  const gunner = sh.crew.gunners[sh.mounts.indexOf(m)] ?? sh.crew.pilot;
  const dms = [
    { label: "Gunner + DEX", dm: gunner.dm },
    { label: `${BAND_NAME[s.range]} range`, dm: RANGE_DM[s.range] },
    { label: g.label, dm: g.hitDM },
    { label: "target's size", dm: Math.min(6, Math.floor(target.tons / 1000)) },
    { label: "sensor lock", dm: s.locks[side] ? 2 : 0 },
    { label: "pilot's aid", dm: s.turns[side].aidDM },
    { label: "called shot", dm: p.called ? -2 : 0 },
    { label: "weapon damaged", dm: m.state === "damaged" ? -1 : 0 },
  ];
  let sandArmour = 0;
  if (re.how === "evade" && s.turns[tgt].evade > 0) {
    s.turns[tgt].evade--;
    dms.push({ label: "evasive action", dm: -Math.max(0, target.crew.pilot.skill) });
    say(s, tgt, `${target.crew.pilot.name} throws the ship into evasive action.`);
  }
  if (re.how === "sand" && g.laser && !s.turns[tgt].used.includes(re.mount!)) sandArmour = sand(s, tgt, re.mount!);
  const r = check(s, gunner.name, `${g.label} at ${tgt === "player" ? "us" : "them"}`, dms, 8);
  if (r.effect! < 0) { say(s, side, `${sh.name === s.ships.player.name ? "Our" : "Their"} ${g.label.toLowerCase()} misses.`, r, "miss"); return; }
  const dice = roll(s, g.dice), extra = (g.count - 1) * g.dice;
  const armour = Math.max(0, target.armour + sandArmour - g.ap);
  const raw = sum(dice) + extra + r.effect!;
  const dmg = Math.max(0, raw - armour) * g.multiple;
  say(s, side, `${side === "player" ? "Our" : "Their"} ${g.label.toLowerCase()} hits: ${sum(dice)}${extra ? ` + ${extra}` : ""} + ${r.effect} Effect − ${armour} armour = ${dmg} damage${g.multiple > 1 ? ` (×${g.multiple})` : ""}.`, r, dmg ? "hit" : "miss");
  damage(s, tgt, dmg, r.effect! >= 6 && dmg > 0 ? r.effect! - 5 : 0, p.called ?? null);
}

/** Sand against a laser (Core p171): a Gunner check; 1D + Effect more armour against this attack. */
function sand(s: CombatState, side: Side, mountId: string): number {
  const sh = s.ships[side], m = sh.mounts.find((x) => x.id === mountId)!;
  const g = sh.crew.gunners[sh.mounts.indexOf(m)] ?? sh.crew.pilot;
  if (!s.turns[side].sanded.includes(m.id)) s.turns[side].sanded.push(m.id);
  m.sand--;
  const r = check(s, g.name, "Gunner: sand", [{ label: "Gunner + DEX", dm: g.dm }], 8);
  if (r.effect! < 0) { say(s, side, `${g.name}'s sand cloud goes wide.`, r, "sand"); return 0; }
  const add = d6(s) + r.effect!;
  say(s, side, `${g.name} fills the path with sand: +${add} armour against this shot.`, r, "sand");
  return add;
}

// ---- Missiles ----------------------------------------------------------------------

function launch(s: CombatState, side: Side, m: Mount, pirates: PirateMind): void {
  s.turns[side].used.push(m.id);
  const sh = s.ships[side], n = Math.min(m.missiles, m.groups.filter((g) => g.missile).reduce((t, g) => t + g.count, 0));
  m.missiles -= n;
  const v: Salvo = { id: `v${s.rolls}${side[1]}`, from: side, missiles: n, roundsLeft: MISSILE_FLIGHT[s.range], far: s.range === "distant", tl: sh.tl, seen: false };
  // The target's sensors: Routine (6+) to see the launch (Core p173).
  const tgt = s.ships[other(side)].crew.sensors;
  const seen = check(s, tgt.name, "Electronics (sensors): detect the launch", [{ label: "Electronics + INT", dm: tgt.dm }, { label: "sensor suite", dm: s.ships[other(side)].sensorDM }], 6);
  v.seen = seen.effect! >= 0;
  s.salvos.push(v);
  say(s, side, `${side === "player" ? "We" : "They"} launch ${n} missile${n === 1 ? "" : "s"}${v.roundsLeft ? `: ${v.roundsLeft} round${v.roundsLeft === 1 ? "" : "s"} to impact` : ""}.${v.seen ? "" : " The launch goes unseen."}`, seen, "missile");
  if (v.roundsLeft <= 0) strike(s, v, pirates);
}

/** A salvo arrives: the target may fight it with point defence or dodge (the player is asked). */
function strike(s: CombatState, v: Salvo, pirates: PirateMind): void {
  s.struck.push(v.id);
  const p: Pending = { from: v.from, salvo: v.id };
  if (v.from === "pirate") { s.pending = p; return; }
  strikeResolve(s, v, pirates.react(s, p));
}

function strikeResolve(s: CombatState, v: Salvo, re: Reaction): void {
  const tgt = other(v.from), target = s.ships[tgt];
  if (re.how === "pd" && re.mount && !s.turns[tgt].used.includes(re.mount) && !s.turns[tgt].sanded.includes(re.mount)) {
    const m = target.mounts.find((x) => x.id === re.mount)!, g = target.crew.gunners[target.mounts.indexOf(m)] ?? target.crew.pilot;
    s.turns[tgt].used.push(m.id);
    const lasers = m.groups.filter((x) => x.laser).reduce((t, x) => t + x.count, 0);
    const r = check(s, g.name, "Gunner: point defence", [{ label: "Gunner + DEX", dm: g.dm }, { label: "lasers in the turret", dm: lasers - 1 }], 8);
    const down = Math.max(0, Math.min(v.missiles, r.effect! + (r.effect! >= 0 ? 1 : 0)));
    v.missiles -= down;
    say(s, tgt, down ? `${g.name}'s point defence shoots down ${down} missile${down === 1 ? "" : "s"}.` : `${g.name}'s point defence misses.`, r, "pd");
  }
  if (v.missiles <= 0) { say(s, "both", "The salvo is gone."); s.salvos = s.salvos.filter((x) => x !== v); return; }
  const dms = [
    { label: `${v.missiles} missile${v.missiles === 1 ? "" : "s"}`, dm: v.missiles },
    { label: "Smart", dm: Math.max(1, Math.min(6, v.tl - target.tl)) * (bandIndex(s.range) <= bandIndex("close") ? 0 : 1) },
    { label: "launched at Distant", dm: v.far ? -2 : 0 },
  ];
  if (re.how === "evade" && s.turns[tgt].evade > 0) {
    s.turns[tgt].evade--;
    dms.push({ label: "evasive action", dm: -Math.max(0, target.crew.pilot.skill) });
  }
  const r = check(s, "the salvo", "Missiles strike", dms, 8);
  s.salvos = s.salvos.filter((x) => x !== v);
  if (r.effect! < 0) { say(s, v.from, "The missiles miss.", r, "miss"); return; }
  const dmg = Math.max(0, sum(roll(s, 4)) - target.armour) * Math.min(v.missiles, Math.max(1, r.effect!));
  say(s, v.from, `The missiles strike: ${dmg} damage.`, r, dmg ? "hit" : "miss");
  damage(s, tgt, dmg, 0, null);
}

// ---- Damage -----------------------------------------------------------------------

/** Hull damage, and the critical hits it brings: one of `severity` (or none), and Severity 1 for every further 10% lost. */
function damage(s: CombatState, side: Side, dmg: number, severity: number, called: Location | null): void {
  const sh = s.ships[side];
  if (dmg <= 0 && !severity) return;
  const tenthsBefore = Math.floor(((sh.hullMax - sh.hull) / sh.hullMax) * 10);
  sh.hull = Math.max(0, sh.hull - dmg);
  const tenthsAfter = Math.floor(((sh.hullMax - sh.hull) / sh.hullMax) * 10);
  if (severity) critical(s, side, severity, called);
  for (let t = tenthsBefore; t < tenthsAfter && sh.hull > 0; t++) critical(s, side, 1, null);
  if (sh.hull <= 0) {
    say(s, side, `${side === "player" ? "Our" : "Their"} hull is gone: the ship is a wreck.`, undefined, "end");
    s.outcome = side === "player" ? "destroyed" : "pirates destroyed";
  }
}

/** A critical hit (Core pp168-170): where (2D, or the called shot's choice), and its effects at that Severity. */
function critical(s: CombatState, side: Side, severity: number, called: Location | null): void {
  const sh = s.ships[side];
  let loc: Location = called ?? LOCATIONS[sum(roll(s, 2)) - 2]!;
  if (loc === "weapon" && !sh.mounts.some((m) => m.state !== "destroyed")) loc = "hull";
  const before = sh.crits[loc] ?? 0;
  if (before >= 6) { const extra = sum(roll(s, 6)); say(s, side, `${LOCATION_NAME[loc]} is already wrecked: ${extra} more damage.`, undefined, "crit"); damage(s, side, extra, 0, null); return; }
  const sev = Math.min(6, Math.max(severity, before + 1));
  sh.crits[loc] = sev;
  delete s.repairs[`${side}|${loc}`];
  const who = side === "player" ? "Our" : "Their";
  const hullMore = (n: number) => { sh.hull = Math.max(0, sh.hull - n); if (sh.hull <= 0) { s.outcome = side === "player" ? "destroyed" : "pirates destroyed"; } };
  let text = "";
  switch (loc) {
    case "sensors": text = ["DM−2 to sensor checks", "blind beyond Medium", "blind beyond Short", "blind beyond Close", "blind beyond Adjacent", "sensors destroyed"][sev - 1]!; if (sev >= 2) s.locks[side] = false; break;
    case "power": text = ["power down 10%", "power down 20%", "power halved", "no power: drives and weapons dead", "no power, and hull damage", "plant wrecked, hull damage"][sev - 1]!; if (sev >= 5) hullMore(sev === 5 ? 1 : d6(s)); break;
    case "fuel": { const lost = [0.02, 0.05, d6(s) * 0.1, 1, 1, 1][sev - 1]!; sh.fuelLost = Math.min(1, sh.fuelLost + lost); text = sev >= 4 ? "a tank destroyed" : `fuel leaking (${Math.round(lost * 100)}% lost)`; if (sev >= 5) hullMore(sev === 5 ? 1 : d6(s)); break; }
    case "weapon": {
      const live = sh.mounts.filter((m) => m.state !== "destroyed"), m = live[Math.floor((d6(s) - 1) * live.length / 6)]!;
      m.state = sev === 1 ? (m.state === "ok" ? "damaged" : m.state) : sev === 2 ? "disabled" : "destroyed";
      text = `${m.label} ${m.state === "damaged" ? "damaged (DM−1)" : m.state === "disabled" ? "knocked out" : "destroyed"}${sev >= 4 ? ", and it explodes" : ""}`;
      if (sev >= 4) hullMore(1);
      break;
    }
    case "armour": { const lose = [1, Math.ceil(d6(s) / 2), d6(s), d6(s), sum(roll(s, 2)), sum(roll(s, 2))][sev - 1]!; sh.armour = Math.max(0, sh.armour - lose); text = `armour down ${lose} (now ${sh.armour})`; if (sev >= 5) hullMore(1); break; }
    case "hull": { const extra = sum(roll(s, sev)); text = `the structure buckles: ${extra} more damage`; hullMore(extra); break; }
    case "mdrive": text = sev === 1 ? "DM−1 to handling" : sev <= 4 ? `Thrust down to ${thrustNow(s, side)}` : sev === 5 ? "the drive is out: Thrust 0" : "the drive is wrecked, and hull damage"; if (sev === 6) hullMore(1); break;
    case "cargo": { const lost = [0.1, d6(s) * 0.1, sum(roll(s, 2)) * 0.1, 1, 1, 1][sev - 1]!; sh.cargoLost = Math.min(1, sh.cargoLost + lost); text = lost >= 1 ? "the cargo is lost" : `${Math.round(lost * 100)}% of the cargo lost`; if (sev >= 5) hullMore(1); break; }
    case "jdrive": text = ["DM−2 to jump", "jump drive disabled", "jump drive destroyed", "jump drive destroyed, hull damage", "jump drive destroyed, hull damage", "jump drive destroyed, hull damage"][sev - 1]!; if (sev >= 4) hullMore(1); break;
    case "crew": { const n = sev === 1 ? 1 : sev === 3 ? d6(s) : sev === 5 ? sh.crew.aboard : 0; sh.hurt += n; text = n ? `${n === sh.crew.aboard ? "everyone aboard" : `${n} aboard`} hurt` : `life support failing`; break; }
    case "bridge": text = ["a bridge station knocked out", "the computer reboots", "computer bandwidth halved", "a station destroyed, its operator hurt", "the computer destroyed", "a station destroyed, hull damage"][sev - 1]!; if (sev === 4 || sev === 6) sh.hurt++; if (sev === 6) hullMore(1); break;
  }
  say(s, side, `Critical hit! ${who} ${LOCATION_NAME[loc].toLowerCase()}, Severity ${sev}: ${text}.`, undefined, "crit");
  if (s.outcome === (side === "player" ? "destroyed" : "pirates destroyed")) say(s, side, `${who} ship breaks up.`, undefined, "end");
}

// ---- Actions ----------------------------------------------------------------------

function sensorLock(s: CombatState, side: Side): void {
  s.turns[side].sensors = true;
  const sh = s.ships[side], c = sh.crew.sensors;
  const r = check(s, c.name, "Electronics (sensors): sensor lock", [{ label: "Electronics + INT", dm: c.dm }, { label: "sensor suite", dm: sh.sensorDM }, { label: "sensors damaged", dm: (sh.crits.sensors ?? 0) >= 1 ? -2 : 0 }], 8);
  s.locks[side] = r.effect! >= 0;
  say(s, side, s.locks[side] ? `${c.name} has a lock: DM+2 to ${side === "player" ? "our" : "their"} attacks.` : `${c.name} can't hold a lock.`, r);
}

function breakLock(s: CombatState, side: Side): void {
  s.turns[side].sensors = true;
  const me = s.ships[side].crew.sensors, them = s.ships[other(side)].crew.sensors;
  const a = check(s, me.name, "Electronics (sensors): break their lock", [{ label: "Electronics + INT", dm: me.dm }, { label: "sensor suite", dm: s.ships[side].sensorDM }], 8);
  const b = check(s, them.name, "Electronics (sensors): hold the lock", [{ label: "Electronics + INT", dm: them.dm }, { label: "sensor suite", dm: s.ships[other(side)].sensorDM }], 8);
  const broke = a.total > b.total;
  if (broke) s.locks[other(side)] = false;
  say(s, side, broke ? `${me.name} breaks their lock (${a.total} against ${b.total}).` : `${me.name} can't shake their lock (${a.total} against ${b.total}).`, a);
}

function jam(s: CombatState, side: Side, salvoId: string): void {
  s.turns[side].sensors = true;
  const v = s.salvos.find((x) => x.id === salvoId);
  if (!v) return;
  const c = s.ships[side].crew.sensors;
  const r = check(s, c.name, "Electronics (sensors): jam missiles", [{ label: "Electronics + INT", dm: c.dm }, { label: "sensor suite", dm: s.ships[side].sensorDM }], 10);
  const lost = Math.max(0, Math.min(v.missiles, r.effect!));
  v.missiles -= lost;
  say(s, side, lost ? `${c.name} jams ${lost} of the missiles.` : `${c.name} can't jam the missiles.`, r);
  if (v.missiles <= 0) s.salvos = s.salvos.filter((x) => x !== v);
}

/** A repair under fire (Core p172): Engineer 8+ at DM − Severity, +1 for each round already spent on it; it holds for the fight. */
function repair(s: CombatState, side: Side, loc: Location): void {
  s.turns[side].engineer = true;
  const sh = s.ships[side], c = sh.crew.engineer, sev = sh.crits[loc] ?? 0, key = `${side}|${loc}`;
  const r = check(s, c.name, `Engineer: repair the ${LOCATION_NAME[loc].toLowerCase()}`, [{ label: "Engineer + INT", dm: c.dm }, { label: `Severity ${sev}`, dm: -sev }, { label: "work so far", dm: s.repairs[key] ?? 0 }], 8);
  if (r.effect! >= 0) {
    delete sh.crits[loc];
    delete s.repairs[key];
    say(s, side, `${c.name} patches the ${LOCATION_NAME[loc].toLowerCase()}: working again, for now.`, r);
  } else {
    s.repairs[key] = (s.repairs[key] ?? 0) + 1;
    say(s, side, `${c.name} works on the ${LOCATION_NAME[loc].toLowerCase()}; not yet.`, r);
  }
}

function fixMount(s: CombatState, side: Side, mountId: string): void {
  s.turns[side].engineer = true;
  const sh = s.ships[side], m = sh.mounts.find((x) => x.id === mountId)!, c = sh.crew.engineer;
  const r = check(s, c.name, `Engineer: repair ${m.label}`, [{ label: "Engineer + INT", dm: c.dm }, { label: "damage", dm: m.state === "damaged" ? -1 : -2 }], 8);
  if (r.effect! >= 0) m.state = "ok";
  say(s, side, r.effect! >= 0 ? `${c.name} gets ${m.label} working.` : `${c.name} can't fix ${m.label} yet.`, r);
}

function overload(s: CombatState, side: Side): void {
  s.turns[side].engineer = true;
  const sh = s.ships[side], c = sh.crew.engineer, o = s.overload[side];
  const r = check(s, c.name, "Engineer (m-drive): overload the drive", [{ label: "Engineer + INT", dm: c.dm }, { label: "tried before", dm: -2 * o.tries }], 10);
  o.tries++;
  if (r.effect! >= 0) { o.thrust = 1; say(s, side, `${c.name} pushes the drive past its rating: +1 Thrust next round.`, r); }
  else if (r.effect! <= -6) { say(s, side, `${c.name} pushes the drive too far.`, r); critical(s, side, 1, "mdrive"); }
  else say(s, side, `${c.name} can't get more out of the drive.`, r);
}

function rally(s: CombatState, side: Side): void {
  s.turns[side].captain = true;
  const c = s.ships[side].crew.leadership;
  const r = check(s, c.name, "Leadership", [{ label: "Leadership + SOC", dm: c.dm }], 8);
  s.rally[side] = r.effect!;
  say(s, side, `${c.name} rallies the crew: Initiative ${sign(r.effect!)} next round.`, r);
}

function reload(s: CombatState, side: Side, mountId: string): void {
  const m = s.ships[side].mounts.find((x) => x.id === mountId)!;
  m.missiles = 12;
  s.turns[side].used.push(m.id);
  say(s, side, `${m.label} reloaded.`);
}

/** Jumping out (Core p171): Astrogation and Engineer (j-drive), each a level harder in a hurry (10+). */
function jump(s: CombatState): void {
  s.turns.player.engineer = true;
  const sh = s.ships.player, c = sh.crew.engineer;
  const r = check(s, c.name, "Engineer (j-drive): jump in a hurry", [{ label: "Engineer + EDU", dm: c.dm }, { label: "jump drive damaged", dm: (sh.crits.jdrive ?? 0) >= 1 ? -2 : 0 }], 10);
  if (r.effect! >= 0) { say(s, "player", "The jump drive fires: we're gone.", r, "end"); s.outcome = "jumped"; }
  else say(s, "player", `${c.name} can't bring the jump drive up in time.`, r);
}

// ---- Boarding and the end ---------------------------------------------------------

/** The pirates dock (combat/pirates.ts decides when): the boarding fight is settled 2D rounds later. */
export function dock(s: CombatState): void {
  if (s.docked) return;
  const me = s.ships.player.crew.pilot, them = s.ships.pirate.crew.pilot;
  const willing = s.surrendered || thrustNow(s, "player") === 0;
  if (!willing) {
    const a = check(s, them.name, "Pilot: dock with an unwilling ship", [{ label: "Pilot + DEX", dm: them.dm }, { label: "unwilling target", dm: -2 }, ...mdriveDM(s.ships.pirate)], 8);
    const b = check(s, me.name, "Pilot: keep them off", [{ label: "Pilot + DEX", dm: me.dm }, ...mdriveDM(s.ships.player)], 8);
    if (a.total <= b.total) { say(s, "pirate", `They try to dock; ${me.name} keeps them off (${b.total} against ${a.total}).`, a, "dock"); return; }
    say(s, "pirate", `They match our course and clamp on (${a.total} against ${b.total}).`, a, "dock");
  } else say(s, "pirate", "They come alongside and clamp on.", undefined, "dock");
  s.docked = true;
  s.boarding = { rounds: sum(roll(s, 2)), dm: 0 };
  say(s, "pirate", `Boarders cutting in: the fight aboard is settled in ${s.boarding.rounds} rounds.`);
}

/** The Core Rulebook's quick boarding rule (p175): the boarders' 2D + DMs less the crew's. */
function settleBoarding(s: CombatState): void {
  const us = s.ships.player.crew, them = s.ships.pirate.crew;
  const atk = [{ label: "boarders' skill", dm: them.boarders.dm > us.boarders.dm ? 2 : 0 }, { label: "numbers", dm: them.fighters >= 2 * Math.max(1, us.fighters) ? 3 : them.fighters > us.fighters ? 1 : 0 }, { label: "the fight so far", dm: s.boarding!.dm > 0 ? 2 : 0 }];
  const def = [{ label: "defenders' skill", dm: us.boarders.dm > them.boarders.dm ? 2 : 0 }, { label: "numbers", dm: us.fighters >= 2 * Math.max(1, them.fighters) ? 3 : us.fighters > them.fighters ? 1 : 0 }, { label: "no marines", dm: us.fighters === 0 ? -2 : 0 }, { label: "the fight so far", dm: s.boarding!.dm < 0 ? 2 : 0 }];
  const a = check(s, "the boarders", "Boarding action", atk, 0), d = check(s, us.boarders.name, "Repel boarders", def, 0);
  const diff = a.total - d.total;
  say(s, "both", `The fight aboard: boarders ${a.total} against our ${d.total}.`, a);
  if (diff <= -4) { say(s, "player", "The boarders are thrown back to their ship; they cast off and run.", undefined, "end"); s.outcome = "boarders repelled"; return; }
  if (diff >= 4) { const hurt = d6(s); s.ships.player.hull = Math.max(1, s.ships.player.hull - hurt); say(s, "pirate", "The boarders take the ship.", undefined, "end"); s.outcome = "boarded"; return; }
  const loss = diff !== 0 ? sum(roll(s, 2)) : 0;
  if (loss) s.ships.player.hull = Math.max(1, s.ships.player.hull - loss);
  s.boarding = { rounds: d6(s), dm: diff };
  say(s, "both", `The fighting goes on${loss ? `, the ship taking ${loss} damage` : ""}: settled again in ${s.boarding.rounds} rounds.`);
}

/** Whether a side is out of it: no hull, or no drive and no weapons. */
function checkEnd(s: CombatState): void {
  const p = s.ships.pirate;
  const armed = p.mounts.some((m) => canFire(p, m) && m.groups.some((g) => !g.sand));
  if (thrustNow(s, "pirate") === 0 && !armed) { say(s, "pirate", "The pirate ship drifts, drive and guns dead.", undefined, "end"); s.outcome = "pirates disabled"; }
}

/** The pirates break off: they run from here on (combat/pirates.ts decides). */
export function breakOff(s: CombatState, why: string): void {
  if (s.fleeing) return;
  s.fleeing = true;
  if (s.docked) { s.docked = false; s.boarding = null; }
  say(s, "pirate", `They break off ${why}.`);
}

/** The pirates' crew at their actions: the same checks as the player's. */
export const pirateActions = {
  lockOn: (s: CombatState) => sensorLock(s, "pirate"),
  breakOurs: (s: CombatState) => breakLock(s, "pirate"),
  fixIt: (s: CombatState, loc: Location) => repair(s, "pirate", loc),
};

/** Help for combat/pirates.ts. */
export const helpers = { thrustNow, canFire, inRange, bandIndex, sensorReach, RANGE_DM, MISSILE_FLIGHT };
export type { Hand };
