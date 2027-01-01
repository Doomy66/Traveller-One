/**
 * A fight on foot, by the book (Core pp73-83; aboard ship, High Guard pp130-133), with nothing of how it is shown. The
 * state is plain data, so it can be saved half way; its dice come from a seed, so the same orders give the same fight.
 * The ground (field.ts) is given beside it. House rules, only where the books leave a gap: docs/ground-combat.md.
 *
 * Whose turn it is is `now`; act() carries out one order of theirs, or says why it can't be done; the turn passes on
 * their "done", or when they have nothing left to do it with.
 */
import type { Person } from "../looks";
import type { Roll } from "../combat/engine";
import { charDM, hurtPhys, physDown, type Phys } from "../injury";
import { mulberry32 } from "../seeded";
import { ourDice } from "../rolling";
import { chance, skillOf, untrainedDM, totalDM, type Skilled, type Stat } from "../skills";
import { servedBy } from "../jacks";
import { ABOARD_DM, ARC_CLAWS, ARC_ROUNDS, armourOf, bulkDM, canCarry, inArmour, MEDIKIT, SPENT_CLAWS, suitDM, UNARMED, weaponOf, weightOf, type Dice, type Kit, type Weapon } from "./kit";
import { loadName } from "./things";
import { breedOf, isAnimal, isRobot, paceOf } from "./breeds";
import { above, inAir, METRES, outdoors, under, type Field } from "./field";
import { atDoor, beside, coverAt, coverNear, FLIGHT, line, metres, nearestFirst, reachedFrom, stepsFrom, viewFrom, waysFrom, wayTo, type Cover, type Doors } from "./sight";

/** Ours, theirs. */
export type Team = 0 | 1;
export const other = (t: Team): Team => (t === 0 ? 1 : 0);
/** Crouching, a Minor Action too in the book (Core p73), does nothing there: it isn't offered (the user's, 28 December 2026). An older saved fight may have some at it, as good as standing. */
export type Stance = "standing" | "prone";
/** The standing order for being shot at (the user's 2a): dodge never, only with no cover, or always; or throw themselves behind cover. */
export type Nerve = "never" | "open" | "always" | "dive";
export type Down = "out" | "dead" | "yielded" | "gone";

export interface Fighter extends Skilled {
  id: string; name: string; team: Team;
  /** An animal or a robot, and which (breeds.ts): their END is its Hits, and their STR and DEX are never touched. `fierce`, an animal that has made up its mind to come at us. */
  breed?: string; fierce?: true;
  /** Who they are to look at, for the view in three dimensions (looks.ts). */
  who?: Person;
  /** The skill an implant of theirs serves (skills.ts augmentedSkill). */
  implant?: string;
  /** The Expert programs in their jack for skills they have, by skill: DM+1 with each (jacks.ts). */
  helped?: Readonly<Record<string, number>>;
  /** The weapon they have with nothing in their hands, better than fists: claws, implanted or their own (people.ts builtIn). `arc`: the rounds its arc-field has been used in, and the last of them. */
  built?: string; arc?: { n: number; round: number };
  /** Unhurt; `hurt` is what wounds have taken off, `stun` what stunning has taken off END. */
  chars: Record<Stat, number>; hurt: Record<Phys, number>; stun: number;
  /** The wounds they came in with, in `hurt` too: first aid here is for the rest. */
  came?: Record<Phys, number>;
  kit: Kit;
  /** Which of kit.arms is in hand, or -1. */
  hand: number;
  at: number; stance: Stance; nerve: Nerve;
  /** The Effect of their check, kept all fight. */
  init: number;
  /** Rounds left unable to act, from a stun weapon. */
  stunned?: number;
  /** Reactions since their last turn, and what those cost them this turn. */
  reacts: number; tired: number;
  /** They dived for cover: the round, and what they are behind; and whether their next turn is lost to it. */
  dived?: { round: number; behind: Cover | null }; forgo?: true;
  aim?: { at: string; n: number };
  /** Hidden behind cover (Core p77). */
  hidden?: true;
  /** Holding, or held by, an enemy (Core p78). */
  grip?: string;
  /** This turn: the Significant Action still to take, Minor Actions left, metres of a move paid for and not walked, and metres walked. */
  big: boolean; small: number; stride: number; moved: number;
  /** Melee attacks made one after another (fatigue: Core p80), and whether it has told. */
  blows: number; fatigued?: true;
  /** The round they took combat drugs in (Core p115). */
  dosed?: number;
  /** Spinning in zero gravity. */
  spinning?: true;
  rads: number;
  /** The round they fell in, how many times they've tried to come round, and points first aid could give back. */
  fell?: number; tries?: number; fresh?: { round: number; pts: number }; aided?: true;
  /** Points lost in this fight that no first aid has been given for. */
  raw?: number;
  /** All the damage done to them in it, however little they had left to lose; and taken down before they knew of us, with one well-placed attack: what becomes of what they wear and carry (raid.ts leftBehind). */
  took?: number; neat?: true;
  /** Acting at the same moment as whoever brought them down (Core p73): what they had when it began. */
  ghost?: Record<Phys, number>;
  /** On cover: until their next turn, they fire at the first enemy to show. */
  watch?: true; /** They held back this round, and it is their turn again: now or not at all. */ waited?: true;
  /** Rounds before they have a weapon in hand: roused with nothing on them (a raid that took them by surprise). */
  busy?: number;
  down?: Down;
  /** "Gone" only to wait outside, in a game saved when some could (quiet.ts comeIn): they saw nothing, and carry nothing. */
  outside?: true;
  /** Tied up and gagged, so they don't come round to call anyone; and whoever they are dragging out of sight. */
  tied?: true; drags?: string;
  /** One of their own, unconscious, whom they are carrying (house rule 55). */
  bears?: string;
  /** Their nerve has gone (Companion pp6-7): shaken, they get out of sight and stay there; routed, they run or give up. */
  shaken?: "shaken" | "routed";
  /** A Morale check owed at the end of the round for a wound (1 their first, 2 a bad one), and those already made. */
  shock?: 1 | 2; bled?: true; maimed?: true;
}
/** A side's morale (Companion p6; the user's 7a: the enemy's only, since ours do as the player says): its MRL, who leads it, and how far its losses have been tested (1 casualties, 2 serious, 3 massive). */
export interface Morale { mrl: number; leader?: string; tested: 0 | 1 | 2 | 3; /** Those of them down that the rest have seen, heard or been told of: only they tell on their nerve. */ lost?: string[] }
/** What a side going for a room is about (brain.ts): gathering short of it, or going in; since when; and where. */
export interface Plan { round: number; stage: "gather" | "go"; since: number; at: number; /** The round it was made. */ made?: number }

/** Where a side last saw an enemy: the square, the round, and whether they see them now. */
export interface Contact { at: number; round: number; now: boolean }
export interface Line { round: number; text: string; roll?: Roll; /** Which sides know of it. */ known: [boolean, boolean]; at?: number; /** An attack, to draw (terminal/groundfx.ts). */ fx?: Fx }
/** How an attack looks: whose, from which square to which, whether it hit; the rounds let off, and the metres a blast reached. */
export interface Fx { how: "laser" | "stun" | "plasma" | "slug" | "pellets" | "rocket" | "thrown" | "blow" | "blast"; by: string; from: number; to: number; hit: boolean; rounds?: number; blast?: number; /** With a suppressor on. */ hush?: true }
export interface Cloud { kind: "smoke" | "aerosol"; at: number; radius: number; until: number }
/** Something of the ship's hit by a stray shot (High Guard p133). */
export interface Damage { critical: boolean; room: number; grade: "light" | "heavy" | "wrecked" }

/** What somebody not under orders is after: to take or hold a room, to find the enemy, to stay by somebody (`who`), or to get off by the way they came (brain.ts). */
export interface Aim { kind: "take" | "hold" | "hunt" | "guard" | "leave"; room?: number; who?: string; /** On post in the room that matters: they don't leave it to come for us, whatever the rest do (house rule 56). */ post?: true }
/** Those still to come, and the square they come in by. */
export interface Wave { fighters: Fighter[]; aims: Record<string, Aim>; way: number }

export interface Fight extends Doors {
  /** Where the dice have got to. */
  dice: number;
  round: number;
  fighters: Fighter[];
  /** Still to act this round, in order; and those holding back. */
  queue: string[]; waiting: string[];
  now: string | null;
  known: [Record<string, Contact>, Record<string, Contact>];
  /** The rooms a side has had somebody in, and the last round of it. */
  been: [Record<number, number>, Record<number, number>];
  /** The rooms a side has looked all over, and the last round it did; and the squares still to see of one it is looking over. */
  swept: [Record<number, number>, Record<number, number>];
  unseen: [Record<number, number[]>, Record<number, number[]>];
  /** Hidden enemies a side has spotted. */
  spotted: [string[], string[]];
  /** Shots heard and not seen: the room they came from. */
  noise: [{ room: number; round: number }[], { room: number; round: number }[]];
  /** DM+1s from Leadership a side has left to give, and DM-1s the other side's bad orders gave it to lay on them (Core p74). */
  orders: [number, number]; muddle: [number, number];
  /** Whose orders they were: the DM+1s are for the others. */
  led?: [string?, string?];
  clouds: Cloud[];
  damage: Damage[];
  aims: Record<string, Aim>;
  morale: [Morale | null, Morale | null];
  /** The square each side can leave by, if it can. */
  exits: [number | null, number | null];
  plans: [Plan | null, Plan | null];
  /** A side wins by ending a round with somebody in this room and none of the enemy able to fight in it. */
  goal?: { team: Team; room: number; /** The rounds in a row it must be held for, where one is not enough (house rule 56), and those it has been. */ hold?: number; held?: number };
  /** Ours called back to the way out (groundview.ts getOff). */
  back?: true;
  /** What our side came for, if it is something, or somebody, to bring away: who of ours has it, the square it was dropped on, and whether it is out. Until somebody has it, `goal` is where it is. */
  fetch?: { what: string; person?: true; /** Whoever is held there, until they are got to: then one of ours, and `by` is themself (house rule 62). */ who?: Fighter; /** They are dead. */ lost?: true; /** Nothing to bring away: a charge to be left there. */ charge?: true; by?: string; at?: number; out?: true };
  /** Whoever of theirs we came to kill: dead, or got away. */
  mark?: { id: string; done?: true; lost?: true };
  /** Whoever of theirs our patron wants brought back alive: ours, left to themselves, take care not to kill them. */
  alive?: string;
  /** Somebody of ours to be kept alive, who is no fighter: it is lost if they die. */
  ward?: string;
  /** More of theirs to come, the round the next of them do, and whether ours are still taking their places before any have. */
  waves?: Wave[]; due?: number; placing?: true;
  /** Theirs who would come if it came to a stand-off, and who they are ("a patrol"); and the last round anybody attacked anybody. */
  help?: Wave & { who: string }; struckAt?: number;
  /** How far ours have got while help might be sent for: the rooms they have been in, where they are bound, and the metres from it of the nearest of them. */
  got?: { rooms: number; to: number | null; far: number };
  /** They have seen enough of their own dead, and lie in wait for us rather than come out. */
  lair?: true;
  /** Help has come. */
  helped?: true;
  /** Nobody has noticed us yet: no rounds and no turns (quiet.ts). */
  quiet?: import("./quiet").Quiet;
  /** There are rounds, but some of theirs still know nothing of it: they have no turns, and see no enemy (quiet.ts). */
  calm?: import("./quiet").Quiet;
  /** What is left of `calm` once they all know: who of theirs had seen us, and how many six-second steps went by before the rounds did. */
  knew?: { saw: string[]; tick: number };
  /** Weapons of theirs knocked out of their hands, lying about. */
  dropped?: string[];
  /** What our ship's sensors show those of ours who are out there (scanned.ts). */
  scan?: import("./scanned").Scan;
  /** The squares ours have seen or the scan laid out, kept by the screen (terminal/groundview.ts): the rest isn't drawn, nor walked to. */
  mapped?: number[];
  /** The doors ours last saw open, kept with it. */
  ajar?: Record<number, true>;
  /** A real raid on a place of theirs, not practice: our side, left to itself, makes for the way out once half of it is down (halfDown), and theirs may lie in wait (lieInWait). */
  fallBack?: true;
  /** Which side caught the other unawares, and in which round, if not the first. */
  ambush?: Team; struck?: number;
  over?: Team | "nobody";
  log: Line[];
}
export interface Ground { field: Field; s: Fight; /** On a copy being tried out: told of each shot from cover, before it is fired (quiet.ts coverShot). */ cover?: (by: Fighter, at: Fighter) => void }

// ---- Dice and checks ----

const STEP = 0x6d2b79f5;
export function die(s: Pick<Fight, "dice">): number { const r = mulberry32(s.dice)(); s.dice = (s.dice + STEP) | 0; return 1 + Math.floor(r * 6); }
const throwDice = (s: Pick<Fight, "dice">, n: number): number[] => Array.from({ length: n }, () => die(s));
const sum = (a: readonly number[]) => a.reduce((t, x) => t + x, 0);
const pick = <T>(s: Fight, a: readonly T[]): T => a[Math.floor(mulberry32(s.dice)() * a.length)]!;

export type DMs = { label: string; dm: number }[];
/** What skipping one of our checks skips (rolling.ts), and what decides the ones a target number doesn't. */
const sortOf = (what: string): string => / at /.test(what) ? "Attacks on foot" : what.replace(/^(grappling|throwing|first aid)\b.*/, "$1");
const decidedBy = (what: string): string | undefined => what === "Initiative" || what === "Tactics" ? `The Effect, over or under 8, is ${what === "Tactics" ? "added to everyone's" : "their"} Initiative.`
  : /^grappling|^keeping (hidden|out of sight)|^looking for/.test(what) ? "Opposed: the higher total wins." : undefined;
export function check(s: Pick<Fight, "dice">, who: string, what: string, dms: DMs, target = 8): Roll & { effect: number } {
  const real = dms.filter((d) => d.dm), own = throwDice(s, 2), ours = (s as Partial<Fight>).fighters?.some((f) => f.team === 0 && f.name === who);
  const dice: number[] = ours ? ourDice({ reason: what, kind: sortOf(what), who, dms: real, target, note: decidedBy(what), dice: own as [number, number] }) : own;
  const total = sum(dice) + totalDM(real);
  return { who, what, dice, dms: real, total, target, effect: total - target };
}
/** Something said to all of ours. */
export const tellUs = (g: Ground, text: string): void => say(g, text, g.s.fighters.filter((f) => f.team === 0));
/** Ours, but for somebody we are looking after. */
export const ourOwn = (s: Fight): Fighter[] => s.fighters.filter((f) => f.team === 0 && f.id !== s.ward);
/** Whether ours have lost half of them where they fall back at that. */
export const halfDown = (s: Fight): boolean => { const us = ourOwn(s); return !!s.fallBack && us.filter((f) => f.down && f.down !== "gone").length * 2 >= us.length; };
export function say(g: Ground, text: string, who: readonly Fighter[], roll?: Roll, fx?: Fx): void {
  const known = ([0, 1] as const).map((t) => who.some((f) => f.team === t || !!g.s.known[t][f.id]?.now)) as [boolean, boolean];
  // Hand to hand, unless it says otherwise.
  if (!fx && roll?.effect !== undefined && who.length === 2 && who[0]!.team !== who[1]!.team) fx = { how: "blow", by: who[0]!.id, from: who[0]!.at, to: who[1]!.at, hit: roll.effect >= 0 };
  if (fx) g.s.struckAt = g.s.round;
  g.s.log.push({ round: g.s.round, text, known, ...(roll ? { roll } : {}), ...(who[0] ? { at: who[0].at } : {}),
    ...(fx ? { fx } : {}) });
}
/** How a shot looks, from somebody at a square. */
const shotFx = (f: Fighter, to: number, w: Weapon, mode: Mode, hit: boolean): Fx => ({ how: w.traits.blast ? "rocket" : w.laser ? "laser" : w.traits.stun ? "stun" : w.pellets ? "pellets" : /^[fp]ghp|^plasma/.test(w.id) ? "plasma" : "slug", by: f.id, from: f.at, to, hit, ...(f.kit.arms[f.hand]?.quiet ? { hush: true as const } : {}), ...(mode === "single" ? {} : { rounds: 3 }) });

// ---- People ----

export const fighter = (g: Ground, id: string | null | undefined): Fighter | undefined => g.s.fighters.find((f) => f.id === id);
export function physNow(f: Fighter): Record<Phys, number> {
  return f.ghost ?? { STR: f.chars.STR - f.hurt.STR, DEX: f.chars.DEX - f.hurt.DEX, END: Math.max(0, f.chars.END - f.hurt.END - f.stun) };
}
/** The same with what their armour adds: for every check, blow and burden, but never for what a wound does to them. */
export const physWorn = (f: Fighter): Record<Phys, number> => inArmour(physNow(f), f.kit.armour);
export const statDM = (f: Fighter, k: Stat): number => charDM(k === "STR" || k === "DEX" || k === "END" ? physWorn(f)[k] : f.chars[k]);
/** The DEX that settles who goes first of two with the same Initiative. */
const quick = (f: Fighter): number => inArmour(f.chars, f.kit.armour).DEX;
const levelOf = (f: Fighter, skill: string, spec?: string): number => { const l = skillOf(f, skill, spec); return l >= 0 ? l : untrainedDM(f); };
/** On their feet and in it. */
export const up = (f: Fighter): boolean => !f.down || !!f.ghost;
/** Under how far off a laser sight helps, m (Core, Weapon Options). */
const SIGHT_M = 50;
export const able = (f: Fighter): boolean => up(f) && !f.stunned;
/** An animal that stays in its lair, by what we came for, until it sees one of us (house rule 48). */
export const laired = (s: Fight, f: Fighter): boolean => s.aims[f.id]?.kind === "hold" && isAnimal(f);
/** One of theirs who has noticed nothing while others are fighting. */
export const unaware = (s: Fight, f: Fighter): boolean => f.team === 1 && !!s.calm?.unaware?.includes(f.id);
/** An attack on somebody who has no idea of it goes where their armour doesn't cover (Companion p55, DM-2), unless they are sealed in. */
const gap = (s: Fight, t: Fighter): boolean => { const a = armourOf(t.kit.armour); return unaware(s, t) && !!a?.protection && !a.sealed; };
const GAP = (s: Fight, t: Fighter): DMs[number] => ({ label: "where their armour doesn't cover", dm: gap(s, t) ? -2 : 0 });
/** What they hit with when there is nothing in their hands: claws, if they have them, or fists. */
export const bareOf = (f: Fighter): Weapon => weaponOf(f.built);
export const inHand = (f: Fighter): Weapon => { const c = f.kit.arms[f.hand]; return c ? weaponOf(c.weapon) : bareOf(f); };
/** What they can use on somebody they have hold of (Core p78): what is in their hand, if one hand is enough for it, or their claws. */
export const upClose = (f: Fighter): Weapon => { const w = inHand(f); return w.oneHanded ? w : bareOf(f); };
/** A round with an arc-field alight (kit.ts ARC_CLAWS). */
const alight = (s: Fight, f: Fighter, w: Weapon): void => { if (w.id === ARC_CLAWS && f.arc?.round !== s.round) f.arc = { n: (f.arc?.n ?? 0) + 1, round: s.round }; };

const best = (f: Fighter, ...ks: Stat[]): Stat => ks.reduce((a, b) => (statDM(f, b) > statDM(f, a) ? b : a));
/** The characteristics a skill goes with in a fight on foot, whichever is best for them; none for one it never rolls. */
const AFOOT_STATS: Readonly<Record<string, readonly Stat[]>> = { "Gun Combat": ["DEX"], "Heavy Weapons": ["DEX"], Melee: ["STR", "DEX"], Stealth: ["DEX"], Recon: ["INT"], Medic: ["EDU"], Tactics: ["INT", "EDU"], Leadership: ["INT", "EDU", "SOC"] };
export const statsAfoot = (skill: string, spec?: string): readonly Stat[] | undefined => (skill === "Athletics" ? (spec === "dexterity" ? ["DEX"] : undefined) : AFOOT_STATS[skill]);
/** A skill's DMs in a fight: their level, the characteristic's, and a Skill Augmentation's for it (Core p106). */
export const skillDMs = (f: Fighter, skill: string, spec?: string): DMs => {
  const b = breedOf(f);
  // An animal's or a robot's is the whole of its DM (Core p84), but for its senses and its colouring.
  if (b) return [{ label: skill, dm: levelOf(f, skill, skill === "Melee" ? "natural" : spec) }, { label: "keen senses", dm: b.keen && skill === "Recon" ? 1 : 0 }, { label: "camouflage", dm: b.camouflaged && skill === "Stealth" ? 2 : 0 }];
  const k = best(f, ...(statsAfoot(skill, spec) ?? ["DEX"]));
  return [{ label: spec ? `${skill} (${spec})` : skill, dm: levelOf(f, skill, spec) }, { label: k, dm: statDM(f, k) }, ...(f.implant === skill && skillOf(f, skill, spec) >= 0 ? [{ label: "Skill Augmentation", dm: 1 }] : []), ...(f.helped && servedBy(f.helped, skill, spec) ? [{ label: `Expert/${servedBy(f.helped, skill, spec)}`, dm: 1 }] : [])];
};
/** Their skill with a weapon. */
export const weaponDMs = (f: Fighter, w: Weapon): DMs => skillDMs(f, w.skill, w.spec || undefined);
/** And with a medikit. */
export const aidDMs = (f: Fighter): DMs => skillDMs(f, "Medic");
/** The same in a fight, with the medikit they have; giving orders; and throwing a grenade at a square. */
export const firstAidDMs = (g: Ground, f: Fighter): DMs => [...aidDMs(f), { label: "medikit", dm: MEDIKIT[f.kit.medikit ?? ""] ?? 0 }, ...burdens(g, f, false)];
export const leadDMs = (g: Ground, f: Fighter): DMs => [...skillDMs(f, "Leadership"), ...burdens(g, f, false)];
export function throwDMs(g: Ground, f: Fighter, w: Weapon, to: number): DMs { const d = metres(g.field, f.at, to); return [...skillDMs(f, "Athletics", "dexterity"), { label: "range", dm: d <= w.range / 4 ? 1 : d <= w.range ? 0 : d <= 2 * w.range ? -2 : -4 }, ...burdens(g, f, true)]; }

// ---- Carrying one of our own ----

/** What somebody weighs, kg, with nothing on them: the books don't say. */
const BODY = 75;
/** Out cold, their armour hangs on whoever has them at its whole weight (Core p98 counts a quarter only as worn). */
const deadWeight = (b: Fighter): number => { const a = armourOf(b.kit.armour); return BODY + weightOf(b.kit) + (a ? (a.powered ? a.kg : a.kg * 0.75) : 0); };
/**
 * What having `b` over a shoulder does: kg in all; DM-2 to what they do with their bodies over what they can carry (Core p98); over three
 * times it, DM-1 to everything for each STR of kg past that (Field Catalogue p5), and half as far at a time. A body weighs
 * what the gravity makes of it (house rule 57): the kit they have on them is counted as the book has it, whatever the world.
 */
export function bearing(at: Pick<Field, "gravity">, f: Fighter, b: Fighter): { kg: number; dm: number; slow: boolean } {
  const c = inArmour({ ...f.chars, ...physNow(f) }, f.kit.armour), kg = weightOf(f.kit) + deadWeight(b) * at.gravity, past = kg - 3 * canCarry(c, f);
  return { kg: Math.round(kg), dm: past > 0 ? -Math.ceil(past / Math.max(1, c.STR)) : 0, slow: past > 0 };
}
/** The worst of it that anybody can still walk with: past this they are too heavy. */
const TOO_HEAVY = -12;
/** Why somebody can't pick up one of their own, or null if they can, but for being beside them. */
export function cantBear(g: Ground, f: Fighter, b: Fighter): string | null {
  if (b.team !== f.team || b === f || b.down !== "out" || isRobot(f) || isAnimal(f)) return "Nobody to carry.";
  if (f.bears) return "They are carrying somebody.";
  if (g.s.fighters.some((x) => x.bears === b.id)) return "Somebody has them.";
  if (inAir(g.field, f.at)) return "Not in the air.";
  const w = bearing(g.field, f, b);
  return w.dm < TOO_HEAVY ? `Too heavy for them: ${w.kg} kg with what they have on.` : null;
}
/** Whoever they are carrying. */
export const borne = (g: Ground, f: Fighter): Fighter | undefined => (f.bears ? fighter(g, f.bears) : undefined);
/** Metres to a Minor Action: half as far with somebody too heavy for them over a shoulder, or dragging one along (house rule 36). */
export const strideOf = (g: Ground, f: Fighter): number => { const b = borne(g, f); return paceOf(f) / ((b && bearing(g.field, f, b).slow) || f.drags ? 2 : 1); };
/** Those being carried are where whoever has them is; and are let go of by anybody down, held or spinning. */
function borneAlong(g: Ground): void {
  for (const f of g.s.fighters) if (f.drags && (f.down || f.grip || f.spinning || !fighter(g, f.drags)?.down)) delete f.drags;
  for (const f of g.s.fighters) { const b = borne(g, f); if (!b) continue; if (f.down || f.grip || f.spinning || b.down !== "out") delete f.bears; else b.at = f.at; }
}

/** What weighs on all a person does (Core pp75, 80-81, 98, 100; High Guard p131), the bodily part only on bodily things. */
export function burdens(g: Ground, f: Fighter, bodily: boolean): DMs {
  const b = borne(g, f), w = b && bearing(g.field, f, b);
  return [
    ...(w ? [{ label: "carrying somebody", dm: w.dm }] : []),
    { label: "reactions", dm: -f.tired }, { label: "fatigued", dm: f.fatigued ? -2 : 0 }, { label: "not used to flying", dm: inAir(g.field, f.at) ? Math.min(0, levelOf(f, "Flyer", "grav")) : 0 },
    ...placeDMs(g.field, f, bodily, Math.max(w?.kg ?? 0, weightOf(f.kit))),
  ];
}
/** Past what a world of Size 9 has: the book's 1.4 G is the most a Size A world has, and PlanetHex rolls each of them somewhere under it. */
const HIGH_G = 1.25;
/** The part of it that what they wear and carry and the place itself make, known before anybody goes there. `kg`: all they have on them. */
export const placeDMs = (at: Pick<Field, "gravity" | "aboard">, f: Fighter, bodily: boolean, kg = weightOf(f.kit)): DMs => [
  { label: "not used to the suit", dm: suitDM(f, f.kit.armour) }, { label: "high gravity", dm: at.gravity > HIGH_G ? -1 : 0 }, { label: "low gravity", dm: bodily && at.gravity <= 0.7 ? -1 : 0 },
  { label: "overloaded", dm: bodily && kg > canCarry(inArmour(f.chars, f.kit.armour), f) ? -2 : 0 }, { label: "bulky armour aboard ship", dm: bodily && at.aboard ? armourOf(f.kit.armour)?.cramped ?? 0 : 0 },
];
/** A DM+1 a leader gave, or a DM-1 from the other side's hand, on one check (Core p74: one to a check). */
export function spareDMs(g: Ground, f: Fighter): DMs {
  return [{ label: "orders", dm: g.s.orders[f.team] > 0 && g.s.led?.[f.team] !== f.id ? 1 : 0 }, { label: "muddled orders", dm: g.s.muddle[f.team] > 0 ? -1 : 0 }];
}
/** The same, given: one fewer left of each. */
function spare(g: Ground, f: Fighter): DMs {
  const out = spareDMs(g, f);
  if (out[0]!.dm) g.s.orders[f.team]--;
  if (out[1]!.dm) g.s.muddle[f.team]--;
  return out;
}

/** Enemies they are locked in close combat with (Core p76): on their feet and beside them. A captive we have freed holds nobody. */
export const lockedWith = (g: Ground, f: Fighter): Fighter[] => g.s.fighters.filter((e) => e.team !== f.team && !e.down && !e.stunned && !unaware(g.s, e) && !wanted(g.s, e) && beside(g.field, g.s, f.at, e.at));

// ---- Seeing ----

/** Whether one person sees another: a clear line, and not somebody hidden behind cover their side hasn't spotted. */
export function sees(g: Ground, a: Fighter, b: Fighter): boolean {
  if (!line(g.field, g.s, a.at, b.at)) return false;
  return !b.hidden || g.s.spotted[a.team].includes(b.id) || !coverAt(g.field, g.s, a.at, b.at);
}
/**
 * The squares barred to somebody by enemies they know of. One standing at the far end of a lift or a ladder doesn't bar
 * it (house reading: whoever comes through steps off beside them), or one of them could hold a deck for ever.
 */
export function barred(g: Ground, f: Fighter): Set<number> {
  const level = g.field.squares[f.at]!.level, ends = new Set(g.field.links.flatMap((l) => [l.a, l.b]));
  return new Set(g.s.fighters.filter((x) => x.team !== f.team && !x.down && g.s.known[f.team][x.id]?.now && !(ends.has(x.at) && g.field.squares[x.at]!.level !== level)).map((x) => x.at));
}
/** The squares out where there is nothing to breathe, to somebody indoors without a sealed suit: they won't set foot there. */
export function breathless(g: Ground, f: Fighter): number[] {
  const { field } = g, out = field.rooms.filter((r) => r.airless);
  return !out.length || armourOf(f.kit.armour)?.sealed || field.rooms[field.squares[f.at]!.room]!.airless ? [] : out.flatMap((r) => r.squares);
}
/** How far off somebody going down, or being taken down, is heard, by a way with no shut door in it, m. */
export const SCUFFLE = 9;
/** Those of a side the rest know they have lost: seen lying there, and shared as all they see is. */
function tally(g: Ground, t: Team, eyes: readonly Fighter[]): void {
  const m = g.s.morale[t];
  if (m) for (const f of g.s.fighters) if (f.team === t && f.down && !m.lost?.includes(f.id) && eyes.some((e) => line(g.field, g.s, e.at, f.at))) (m.lost ??= []).push(f.id);
}
/** Somebody has just gone down: heard by any of their own near by. */
function cryOut(g: Ground, f: Fighter): void {
  const m = g.s.morale[f.team];
  if (!m || m.lost?.includes(f.id)) return;
  const near = waysFrom(g.field, g.s, under(g.field, f.at), { most: SCUFFLE }).cost;
  if (g.s.fighters.some((e) => e.team === f.team && e !== f && able(e) && !unaware(g.s, e) && near.has(under(g.field, e.at)))) (m.lost ??= []).push(f.id);
}
/** Rounds a room stays looked over before somebody could be thought to have slipped back into it. */
const SWEPT = 5;
/** Bring both sides' records up to date (or only those of `sides`). Returns who has just come into sight, for each side. */
export function look(g: Ground, sides: readonly Team[] = [0, 1]): [string[], string[]] {
  const fresh: [string[], string[]] = [[], []];
  borneAlong(g);
  for (const t of sides) {
    const eyes = g.s.fighters.filter((f) => f.team === t && able(f) && !unaware(g.s, f));
    tally(g, t, eyes);
    for (const f of eyes) {
      const r = g.field.squares[f.at]!.room;
      g.s.been[t][r] = g.s.round;
      // Looked over again only once it has been left a while.
      if (g.s.round - (g.s.swept[t][r] ?? -SWEPT) < SWEPT) continue;
      const view = viewFrom(g.field, g.s, f.at), left = (g.s.unseen[t][r] ?? g.field.rooms[r]!.squares.filter((i) => !g.field.squares[i]!.thing?.solid)).filter((i) => i !== f.at && !view(i));
      if (left.length) g.s.unseen[t][r] = left; else { g.s.swept[t][r] = g.s.round; delete g.s.unseen[t][r]; }
    }
    for (const e of g.s.fighters) {
      if (e.team === t || e.down === "gone") continue;
      const was = g.s.known[t][e.id], now = eyes.some((f) => sees(g, f, e));
      if (now) { if (!was?.now && !e.down) fresh[t].push(e.id); g.s.known[t][e.id] = { at: e.at, round: g.s.round, now }; }
      else if (was?.now) g.s.known[t][e.id] = { ...was, now: false };
    }
  }
  return fresh;
}
/** A shot, as heard by the side that can't see who fired it (house rule 2): the room it came from, within thirty metres. */
function heard(g: Ground, by: Fighter): void {
  const t = other(by.team);
  if (g.s.known[t][by.id]?.now || !g.s.fighters.some((f) => f.team === t && able(f) && g.field.squares[under(g.field, f.at)]!.level === g.field.squares[under(g.field, by.at)]!.level && metres(g.field, f.at, by.at) <= 30)) return;
  const room = g.field.squares[under(g.field, by.at)]!.room;
  g.s.noise[t] = [...g.s.noise[t].filter((n) => n.room !== room && n.round >= g.s.round - 3), { room, round: g.s.round }];
}

// ---- Being hurt ----

interface Hit { damage: Dice; plus: number; effect: number; ap?: number; laser?: boolean; stun?: boolean; pellets?: boolean; radiation?: boolean; behind?: Cover | null; bare?: boolean; haze?: boolean; fx?: Fx }
function wound(g: Ground, f: Fighter, h: Hit, by: string, roll?: Roll, who: Fighter[] = [f]): void {
  const s = g.s, a = armourOf(f.kit.armour), dice = throwDice(s, h.damage.n);
  let dmg = Math.max(0, (sum(dice) + h.damage.plus) * (h.damage.destructive ? 10 : 1) + h.plus + Math.max(0, h.effect) - (h.haze ? 10 : 0));
  const worn = (h.laser && a?.vsLaser !== undefined ? Math.max(a.protection, a.vsLaser) : a?.protection ?? 0) * (h.pellets ? 2 : 1);
  if (!h.bare) dmg = Math.max(h.effect >= 6 ? 1 : 0, dmg - Math.max(0, worn + (h.behind?.protection ?? 0) - (h.ap ?? 0)));
  dmg -= dulled(g.s, f);
  if (h.radiation) irradiate(g, f, sum(throwDice(s, 2)) * 20);
  if (dmg <= 0) { say(g, `${by} hits ${f.name}, but it doesn't get through${h.behind ? ` ${h.behind.what} and` : ""} their armour.`, who, roll, h.fx); return; }
  // House reading: there is nothing in a robot to stun.
  if (h.stun && isRobot(f)) { say(g, `${by} hits ${f.name}, which takes no notice.`, who, roll, h.fx); return; }
  if (h.stun) {
    const left = physNow({ ...f, ghost: undefined }).END;
    f.stun += Math.min(left, dmg);
    // Rounds are counted off as each ends: with their turn already gone in this one, it is no part of them.
    const gone = !g.s.quiet && hasActed(g.s, f) ? 1 : 0;
    if (dmg > left) { f.stunned = Math.max(f.stunned ?? 0, dmg - left + gone); letGo(g, f); }
    const out = f.stunned ? f.stunned - gone : 0;
    say(g, out > 0 ? `${by} stuns ${f.name}: ${dmg} stun damage, and they're out of it for ${out} round${out > 1 ? "s" : ""}.` : `${by} hits ${f.name} for ${dmg} stun damage, not enough to stun them.`, who, roll, h.fx);
    return;
  }
  f.took = (f.took ?? 0) + dmg;
  hurtBy(g, f, dmg, `${by} hits ${f.name} for ${dmg}`, who, roll, h.fx);
}
/** Combat drugs (Core p115): they tell three rounds after they are taken and last ten minutes, then leave whoever took them fatigued. DM+4 to Initiative, a Reaction each round for nothing, and two points off all damage. */
const DRUG_IN = 3, DRUG_FOR = 100, DRUG_INIT = 4;
export const drugged = (s: Fight, f: Fighter): boolean => f.dosed !== undefined && s.round >= f.dosed + DRUG_IN && s.round < f.dosed + DRUG_IN + DRUG_FOR;
const dulled = (s: Fight, f: Fighter): number => (drugged(s, f) ? 2 : 0);
/** Points of damage, armour and all seen to. */
function hurtBy(g: Ground, f: Fighter, dmg: number, text: string, who: Fighter[] = [f], roll?: Roll, fx?: Fx): void {
  const had = { STR: f.chars.STR - f.hurt.STR, DEX: f.chars.DEX - f.hurt.DEX, END: f.chars.END - f.hurt.END }, b = breedOf(f), left = b ? { ...had, END: Math.max(0, had.END - dmg) } : hurtPhys(had, dmg);
  // A fight saved before this was counted: all of theirs in it so far, or none of it if it was seen to.
  f.raw ??= f.aided ? 0 : ("STR DEX END".split(" ") as Phys[]).reduce((n, k) => n + Math.max(0, f.hurt[k] - (f.came?.[k] ?? 0)), 0);
  for (const k of ["STR", "DEX", "END"] as const) f.hurt[k] = f.chars[k] - left[k];
  // Hurt again since their first aid: a new wound, to be seen to in its turn (Core p82: once for each injury).
  const seen = f.aided; delete f.aided;
  f.fresh = { round: g.s.round, pts: (f.fresh && !seen && f.fresh.round >= g.s.round - 10 ? f.fresh.pts : 0) + dmg };
  // What wrecks their kit is what hit them (house rule 67), not a fall, rads or no air.
  f.raw += dmg; f.took ??= 0;
  delete f.aim;
  // Where they were hit, as a belt may set them down elsewhere.
  if (!fx && roll?.effect !== undefined && who.length === 2 && who[0]!.team !== who[1]!.team) fx = { how: "blow", by: who[0]!.id, from: who[0]!.at, to: who[1]!.at, hit: true };
  const now = b ? hitsDown(f, left.END) : physDown(left), was = f.down;
  if (now && was !== "dead") {
    if (!was || now === "dead") f.down = now;
    if (!was) { f.fell = g.s.round; f.tries = 0; }
    letGo(g, f); delete f.hidden; f.stance = "prone";
    if (inAir(g.field, f.at)) f.at = comeDown(g, f);
    if (!was) cryOut(g, f);
  }
  // Their first wound, and one that has worn all their END away, try their nerve when the round is out.
  if (!now && g.s.morale[f.team]) { if (left.END <= 0 && !f.maimed) { f.maimed = f.bled = true; f.shock = 2; } else if (!f.bled) { f.bled = true; f.shock ??= 1; } }
  // Driven off at half its Hits (Core p85), which nothing gives it the nerve to come back from.
  const off = !now && !was && isAnimal(f) && f.shaken !== "routed" && left.END * 2 <= f.chars.END;
  if (off) { f.shaken = "routed"; delete f.fierce; letGo(g, f); }
  say(g, `${text}${off ? `, and it has had enough` : now === "dead" && was !== "dead" ? `. ${f.name} is ${isRobot(f) ? "wrecked" : "dead"}` : now && !was ? `. ${f.name} goes down` : ""}.`, who, roll, fx);
}
/** An animal is senseless at a tenth of its Hits and dead with none (Core p85); a robot goes on until it has none. */
const hitsDown = (f: Fighter, left: number): "dead" | "out" | null => (left <= 0 ? "dead" : isAnimal(f) && left * 10 <= f.chars.END ? "out" : null);
/** Rads taken at once (Core p81), less what armour stops. */
function irradiate(g: Ground, f: Fighter, rads: number): void {
  const got = Math.max(0, rads - (armourOf(f.kit.armour)?.rad ?? 0));
  if (!got) return;
  f.rads += got;
  const n = got > 800 ? 8 : got > 500 ? 6 : got > 300 ? 4 : got > 150 ? 2 : got > 50 ? 1 : 0;
  if (n) hurtBy(g, f, sum(throwDice(g.s, n)), `${f.name} takes ${got} rads`);
}
/** Where can be walked to from a side's way in, doors and all, worked out once for a place: a gap shut in by crags is nowhere to land. */
const walked = new WeakMap<Field, ReadonlyMap<number, number>>();
function landings(g: Ground): ReadonlyMap<number, number> | undefined {
  const from = g.s.exits[0] ?? g.s.exits[1] ?? g.s.fighters.find((x) => !inAir(g.field, x.at))?.at;
  if (!walked.has(g.field) && from !== undefined) walked.set(g.field, reachedFrom(g.field, from));
  return walked.get(g.field);
}
/** The nearest open ground to somebody in the air with nobody on it, and a way off it on foot; the belt sets them down there if they pass out (house rule 27). */
export function comeDown(g: Ground, f: Fighter, near = f.at): number {
  const { field } = g, at = field.squares[near]!, ways = landings(g), held = new Set(g.s.fighters.filter((x) => x !== f && !x.down).map((x) => x.at));
  let best = f.at, d = Infinity;
  for (const s of field.squares) { const far = Math.hypot(s.x - at.x, s.y - at.y); if (s.level === field.sky?.over && far < d && !s.thing?.solid && field.rooms[s.room]!.open && !held.has(s.i) && (!ways || ways.has(s.i))) { best = s.i; d = far; } }
  return best;
}
function letGo(g: Ground, f: Fighter): void { const o = fighter(g, f.grip); delete f.grip; if (o) delete o.grip; }

// ---- Attacks ----

export type Mode = "single" | "burst" | "auto";
/** The Speed Band (Core p129) of somebody by how far they flew this turn: 0 hovering or on foot, up to 4, Medium. */
const speedBand = (g: Ground, f: Fighter): number => { const kmh = inAir(g.field, f.at) ? f.moved * 0.6 : 0; return kmh <= 0 ? 0 : kmh <= 20 ? 1 : kmh <= 50 ? 2 : kmh <= 100 ? 3 : 4; };
/** Whether a square is in a cloud: it spreads through the room it was let off in, not through walls, shut doors or decks. */
export const inCloud = (g: Ground, c: Cloud, i: number): boolean => g.field.squares[c.at]!.level === g.field.squares[i]!.level && metres(g.field, c.at, i) <= c.radius && !!line(g.field, g.s, c.at, i);
/** What somebody hidden, or who has dived, has between them and an attack. */
const shelter = (g: Ground, from: number, t: Fighter): Cover | null => { const dived = t.dived?.round === g.s.round, cover = coverAt(g.field, g.s, from, t.at); return dived ? t.dived!.behind ?? cover : t.hidden ? cover : null; };
/** An attack's DMs before the target does anything about it, or why it can't be made. For the odds on the screen too: it rolls nothing. */
export function shotDMs(g: Ground, f: Fighter, t: Fighter, w: Weapon, mode: Mode = "single"): { dms: DMs; behind: Cover | null } | string {
  const { field: fl, s } = g, way = line(fl, s, f.at, t.at);
  if (!way) return "No line of sight.";
  const d = metres(fl, f.at, t.at), aimed = mode === "single" && f.aim?.at === t.id ? f.aim.n : 0, stats = f.kit.arms[f.hand];
  if (d > w.range * 4) return "Out of range.";
  // In battle dress, everything fired has a scope (Core p100).
  const beyond = d > 100 && !((w.traits.scope || armourOf(f.kit.armour)?.powered) && aimed);
  const range = beyond || d > w.range * 2 ? { label: "extreme range", dm: -4 } : d > w.range ? { label: "long range", dm: -2 } : d <= w.range / 4 ? { label: "short range", dm: 1 } : { label: "range", dm: 0 };
  const cover = coverAt(fl, s, f.at, t.at), tl = armourOf(t.kit.armour)?.tl ?? 0, near = beside(fl, s, f.at, t.at);
  const hazy = s.clouds.some((c) => c.kind === "smoke" && inCloud(g, c, t.at));
  return {
    behind: shelter(g, f.at, t),
    dms: [
      ...weaponDMs(f, w), range,
      { label: "aim", dm: aimed + (aimed && stats?.sight && d < SIGHT_M ? 1 : 0) }, { label: "target in cover", dm: cover ? -2 : 0 },
      { label: "target prone", dm: t.stance === "prone" && !near && t.dived?.round !== s.round ? -1 : 0 }, { label: "target moving fast", dm: inAir(fl, t.at) ? 0 : -Math.floor(t.moved / 10) }, { label: "speed", dm: -Math.abs(speedBand(g, f) - speedBand(g, t)) },
      { label: "target diving", dm: t.dived?.round === s.round ? (t.dived.behind ? -2 : -1) : 0 }, { label: "smoke", dm: hazy ? -2 : 0 },
      { label: "bulky weapon", dm: bulkDM(w, physWorn(f).STR) },
      { label: (breedOf(t)?.size ?? 0) > 0 ? "large target" : "small target", dm: breedOf(t)?.size ?? 0 },
      { label: "smart rounds", dm: w.traits.smart ? Math.min(6, Math.max(1, w.tl - tl)) : 0 },
      { label: "long gun aboard ship", dm: fl.aboard ? ABOARD_DM[w.bulk] : 0 }, { label: "antique", dm: /^antique/.test(w.id) ? -1 : 0 },
      ...(mode === "single" && !w.traits.blast ? [GAP(s, t)] : []), ...burdens(g, f, true),
    ],
  };
}
export function blowDMs(g: Ground, f: Fighter, w: Weapon, t?: Fighter): DMs { return [...weaponDMs(f, w), { label: "bulky weapon", dm: bulkDM(w, physWorn(f).STR) }, ...(t ? [GAP(g.s, t)] : []), ...burdens(g, f, true)]; }
/** The Companion's Knockout Blow (p50), for somebody taken unawares only: all their END gone at one blow, and they are out. Asked before it, and settled by what it gives back, after. */
function unawares(g: Ground, t: Fighter): () => void {
  const fresh = unaware(g.s, t) && !t.hurt.END && !t.stun;
  return () => {
    if (!fresh || t.down || physNow(t).END > 0) return;
    t.down = "out"; t.fell = g.s.round; t.tries = 0; t.stance = "prone"; delete t.stunned; letGo(g, t);
    say(g, `${t.name} goes down without a sound.`, [t]);
  };
}

/** What the target does about an attack they see coming (Core pp75-76), by their standing order. Costs them DM-1 on their next actions. */
function react(g: Ground, t: Fighter, by: Fighter, w: Weapon, how: "shot" | "blow" | "blast"): DMs {
  if (!able(t) || t.down || unaware(g.s, t) || !g.s.known[t.team][by.id]?.now) return [];
  const near = beside(g.field, g.s, by.at, t.at), covered = how !== "blow" && !!coverAt(g.field, g.s, by.at, t.at), parryWith = inHand(t);
  // Not whoever acts at the same moment as the one attacking: that would cost them the turn they are having.
  // No animal or robot throws itself flat, or knocks a blow aside.
  if (how !== "blow" && !near && !t.breed && !t.ghost && !t.grip && !(how === "shot" && t.stance === "prone") && !inAir(g.field, t.at) && t.nerve !== "never" && t.dived?.round !== g.s.round && (how === "blast" || (t.nerve === "dive" && !covered))) {
    const behind = coverNear(g.field, t.at);
    if (how === "shot" || behind) {
      t.dived = { round: g.s.round, behind }; t.forgo = true; t.stance = "prone"; t.reacts++; delete t.aim;
      say(g, `${t.name} dives ${behind ? `behind ${behind.what}` : "flat"}.`, [t]);
      return how === "shot" ? [{ label: "target diving", dm: behind ? -2 : -1 }] : [];
    }
  }
  // Flat behind something already, for this round: that is what they do about any other shot.
  if (how === "shot" && t.dived?.round === g.s.round) return [];
  if (how === "blast" || t.nerve === "never" || (t.nerve === "open" && covered)) return [];
  const dodge = w.pellets ? 0 : Math.max(statDM(t, "DEX"), skillOf(t, "Athletics", "dexterity"));
  // Knocking a blow, or a pistol in close combat, aside: their Melee skill, a shield adding one and a rapier's guard another.
  const shield = t.kit.arms.some((a) => weaponOf(a.weapon).traits.shield) ? 1 : 0;
  const parry = near && !t.breed && (how === "blow" || w.oneHanded) && parryWith.tl >= (w.traits.parriedBy ?? 0) ? Math.max(0, skillOf(t, "Melee", parryWith.range ? "bludgeon" : parryWith.spec)) + shield + (parryWith.traits.parry ?? 0) : 0;
  const most = Math.max(dodge, parry);
  if (most <= 0) return [];
  t.reacts++; delete t.aim;
  return [{ label: parry > dodge ? "parried" : "dodged", dm: -most }];
}

/** In zero gravity a weapon with recoil, one thrown, or a blow, needs a check or it misses and sets them spinning (Core p81). */
const sure = (g: Ground, w: Weapon): boolean => g.field.gravity > 0 || (w.range > 0 && !!w.traits.zeroG);
const steadyDMs = (g: Ground, f: Fighter): DMs => [...skillDMs(f, "Athletics", "dexterity"), ...burdens(g, f, true)];
/** The chance they keep steady using it. */
export const steadyOdds = (g: Ground, f: Fighter, w: Weapon): number => (sure(g, w) ? 1 : chance(totalDM(steadyDMs(g, f)), 8));
function steady(g: Ground, f: Fighter, w: Weapon): boolean {
  if (sure(g, w)) return true;
  const r = check(g.s, f.name, "keeping steady in zero gravity", steadyDMs(g, f));
  if (r.effect >= 0) return true;
  f.spinning = true;
  say(g, `${f.name} misses, and spins out of control.`, [f], r);
  return false;
}

/** Who is with somebody, near enough to be hit in their place aboard a ship (High Guard p132): their side, within two squares and in sight. */
const stackOf = (g: Ground, t: Fighter): Fighter[] => g.s.fighters.filter((f) => f !== t && f.team === t.team && !f.down && g.field.squares[f.at]!.level === g.field.squares[t.at]!.level && metres(g.field, f.at, t.at) <= 2 * METRES * Math.SQRT2 && !!line(g.field, g.s, f.at, t.at));

/** Whoever stands in front of somebody aboard ship, and takes a shot meant for them on less than 10 on 2D (High Guard p132). */
export const frontOf = (g: Ground, f: Fighter, t: Fighter): Fighter | undefined => (!g.field.aboard || beside(g.field, g.s, f.at, t.at) ? undefined
  : stackOf(g, t).filter((x) => line(g.field, g.s, f.at, t.at)?.includes(x.at)).sort((a, b) => metres(g.field, f.at, a.at) - metres(g.field, f.at, b.at))[0]);

/** A shot that hit nobody aboard a ship (High Guard p133). */
function stray(g: Ground, by: Fighter, t: Fighter, w: Weapon): void {
  if (!g.field.aboard || w.traits.stun || !w.damage) return;
  const s = g.s, n = sum(throwDice(s, 2)), room = g.field.squares[t.at]!.room;
  if (n <= 5) {
    const team = n <= 3 ? by.team : other(by.team), near = s.fighters.filter((f) => f.team === team && !f.down && metres(g.field, f.at, t.at) <= 30 && !!line(g.field, s, f.at, t.at));
    if (!near.length || sum(throwDice(s, 2)) < 8) return;
    const f = pick(s, near); throwDice(s, 1);
    wound(g, f, { damage: w.damage, plus: 0, effect: 0, ap: w.traits.ap, laser: w.laser, pellets: w.pellets, fx: { ...shotFx(by, f.at, w, "single", true), from: t.at } }, "A ricochet", undefined, [f, by]);
  } else if (n <= 8 || n >= 11) {
    const d = w.traits.blast || w.damage.destructive ? 6 : w.damage.n, critical = n >= 11, grade = d <= 3 ? "light" : d <= 5 ? "heavy" : "wrecked";
    s.damage.push({ critical, room, grade });
    say(g, `The shot goes into ${critical ? "something that matters" : "the fittings"} in ${g.field.rooms[room]!.name}.`, [by, t]);
  }
}

/** One shot at one person, the round already fired. */
function shot(g: Ground, f: Fighter, aimedAt: Fighter, w: Weapon, mode: Mode, extra: DMs = []): void {
  const s = g.s;
  let t = aimedAt;
  // Aboard ship the one in front takes it, unless they get a 10+ to aim past (High Guard p132).
  const front = frontOf(g, f, t);
  if (front && sum(throwDice(s, 2)) < 10) t = front;
  const base = shotDMs(g, f, t, w, mode);
  if (typeof base === "string") return;
  const dodge = react(g, t, f, w, "shot"), what = `${w.name}${mode === "single" ? "" : mode === "burst" ? ", burst" : ", full auto"} at ${t.name}`;
  if (!steady(g, f, w)) return;
  const r = check(s, f.name, what, [...base.dms, ...extra, ...dodge, ...spare(g, f)]);
  if (r.effect < 0) { say(g, `${f.name} fires at ${t.name} and misses.`, [f, t], r, shotFx(f, t.at, w, mode, false)); stray(g, f, t, w); return; }
  if (g.field.aboard && sum(throwDice(s, 2)) >= 10) { const near = stackOf(g, t).filter((x) => line(g.field, s, f.at, x.at)); if (near.length) { t = pick(s, near); throwDice(s, 1); } }
  const haze = w.laser && s.clouds.some((c) => c.kind === "aerosol" && line(g.field, s, f.at, t.at)?.some((i) => inCloud(g, c, i)));
  const done = unawares(g, t);
  wound(g, t, { damage: w.damage!, bare: mode === "single" && gap(s, t), plus: mode === "burst" ? w.traits.auto ?? 0 : 0, effect: r.effect, ap: w.traits.ap, laser: w.laser, stun: w.traits.stun, pellets: w.pellets, radiation: w.traits.radiation, behind: shelter(g, f.at, t), haze, fx: shotFx(f, t.at, w, mode, true) }, f.name, r, [f, t]);
  done();
}

/** A shot from a weapon with a blast, the round already fired: everybody round where it comes down. */
function lob(g: Ground, f: Fighter, t: Fighter, w: Weapon, mode: Mode): void {
  if (!steady(g, f, w)) return;
  const base = shotDMs(g, f, t, w, mode), r = check(g.s, f.name, `${w.name} at ${t.name}`, [...(typeof base === "string" ? [] : base.dms), ...spare(g, f)]);
  say(g, `${f.name} fires the ${w.name} at ${t.name}${r.effect < 0 ? " and misses" : ""}.`, [f, t], r, { ...shotFx(f, t.at, w, mode, r.effect >= 0), ...(r.effect >= 0 ? { blast: w.traits.blast } : {}) });
  if (r.effect >= 0) blast(g, t.at, w, r.effect, f, mode === "burst" ? w.traits.auto ?? 0 : 0); else stray(g, f, t, w);
}

/** Whether a square is within a weapon's blast, or its cloud, going off at another. */
export const inBlast = (g: Ground, at: number, i: number, w: Weapon): boolean => g.field.squares[at]!.level === g.field.squares[i]!.level && metres(g.field, at, i) <= (w.traits.blast ?? -1) && !!line(g.field, g.s, at, i);
/** Any of their own side, or themselves, that a blast there would catch. */
export const ownCaught = (g: Ground, f: Fighter, at: number, w: Weapon): boolean => !!w.traits.blast && g.s.fighters.some((x) => (x.team === f.team || wanted(g.s, x)) && x.down !== "dead" && x.down !== "gone" && inBlast(g, at, x.at, w));
/** Everybody within a blast (Core p79): damage rolled for each, cover between them and its middle counted. */
function blast(g: Ground, at: number, w: Weapon, effect: number, by: Fighter, plus = 0): void {
  const s = g.s;
  for (const t of s.fighters) {
    if (t.down || !inBlast(g, at, t.at, w)) continue;
    react(g, t, by, w, "blast");
    wound(g, t, { damage: w.damage!, plus, effect, ap: w.traits.ap, stun: w.traits.stun, behind: t.dived?.round === s.round ? t.dived.behind : coverAt(g.field, s, at, t.at), fx: { how: "blast", by: by.id, from: at, to: at, hit: true, blast: w.traits.blast! } }, `The ${w.thrown ? "grenade" : "blast"}`, undefined, [t, by]);
  }
}

/** A blow struck: with what's in hand, or a long gun swung as a club (Core p76), or claws, which are quicker than either gun. `free`: at somebody moving away, DM+2. */
export const blowWith = (f: Fighter): Weapon => { const w = inHand(f); return f.bears && !w.oneHanded ? bareOf(f) : w.range === 0 && !w.thrown ? w : w.oneHanded || f.built ? bareOf(f) : { ...weaponOf("club"), name: `${w.name} as a club` }; };
function blow(g: Ground, f: Fighter, t: Fighter, free = false): void {
  const w = blowWith(f), guard = react(g, t, f, w, "blow");
  // Striking out, they are no longer hiding, and have lost their aim.
  delete f.hidden; delete f.aim; alight(g.s, f, w);
  if (!steady(g, f, w)) return;
  const r = check(g.s, f.name, `${w.name} at ${t.name}`, [...blowDMs(g, f, w, t), { label: "moving away", dm: free ? 2 : 0 }, ...guard, ...spare(g, f)]);
  if (++f.blows > physNow(f).END) f.fatigued = true;
  if (r.effect < 0) { say(g, `${f.name} strikes at ${t.name} and misses.`, [f, t], r); return; }
  const done = unawares(g, t);
  wound(g, t, { damage: w.damage!, bare: gap(g.s, t), plus: statDM(f, "STR"), effect: r.effect, ap: w.traits.ap, stun: w.traits.stun }, f.name, r, [f, t]);
  done();
}

// ---- Orders ----

/** What to do with a grapple won (Core p78). Dragging them off isn't in yet. */
export type Hold = "hurt" | "prone" | "disarm" | "throw" | "weapon" | "escape" | "hold";
export type Order =
  | { do: "move"; to: number }
  | { do: "door"; door: number } | { do: "rise" } | { do: "set" }
  | { do: "aim"; at: string } | { do: "shoot"; at: string; mode?: Mode; also?: string[] } | { do: "grenade"; id: string; to: number }
  | { do: "strike"; at: string } | { do: "grapple"; at: string; then: Hold }
  | { do: "ready"; arm: number } | { do: "reload" } | { do: "stance"; stance: Stance } | { do: "hide" } | { do: "spot"; at?: string } | { do: "steady" }
  | { do: "lift"; who: string } | { do: "drop" } | { do: "haul"; who: string } | { do: "loose" } | { do: "aid"; who: string } | { do: "bind"; who: string } | { do: "lead" } | { do: "drug" }
  | { do: "nerve"; nerve: Nerve } | { do: "wait"; watch?: boolean } | { do: "yield" } | { do: "leave" } | { do: "slink" } | { do: "call" } | { do: "done" };

/** What takes both hands, and can't be done with somebody over a shoulder; null if it can. */
export const twoHanded = (f: Fighter, o: Order["do"]): string | null => (!f.bears ? null
  : ["shoot", "aim"].includes(o) && !inHand(f).oneHanded ? "It takes two hands, and they are carrying somebody."
  : ["reload", "aid", "bind", "grapple", "rise", "set"].includes(o) ? "They have only one hand free." : null);

const small = (f: Fighter): boolean => { if (f.small < 1 && f.big) { f.big = false; f.small += 2; } if (f.small < 1) return false; f.small--; return true; };
const NO_SMALL = "No actions left.", NO_BIG = "No Significant Action left.";

/** Out of close combat by some way other than walking: a free blow for each they were in it with (Core p76). Whether they are still able to go. */
function breakOff(g: Ground, f: Fighter): boolean { if (!wanted(g.s, f)) for (const e of lockedWith(g, f)) { blow(g, e, f, true); if (!able(f) || f.down) { look(g); return false; } } return true; }

/** Rounds a mode uses. */
export const roundsFor = (w: Weapon, mode: Mode): number => (mode === "single" ? 1 : mode === "burst" ? w.traits.auto ?? 1 : 3 * (w.traits.auto ?? 1));

/** Where somebody in the air comes down by choice: under them, or over a roof the open ground nearest on foot to what is under it, by its way in; failing that, the nearest. */
function landing(g: Ground, f: Fighter): number {
  const { field } = g, below = under(field, f.at), near = comeDown(g, f);
  if (near === below || field.rooms[field.squares[below]!.room]!.open || !landings(g)?.has(below)) return near;
  const held = new Set(g.s.fighters.filter((x) => x !== f && !x.down).map((x) => x.at));
  return nearestFirst(reachedFrom(field, below, FLIGHT)).find((i) => { const s = field.squares[i]!; return s.level === field.sky!.over && field.rooms[s.room]!.open && !s.thing?.solid && !held.has(i); }) ?? near;
}
/** The square over somebody with a grav belt, or where they would come down, if they can go there; else why not. */
export function overOrUnder(g: Ground, f: Fighter, rise: boolean): number | string {
  const { field, s } = g, aloft = inAir(field, f.at), to = rise ? above(field, f.at) : landing(g, f);
  if (!f.kit.belt) return "They have no grav belt.";
  if (aloft === rise) return rise ? "They're in the air." : "They're on the ground.";
  if (!rise) return inAir(field, to) ? "Nowhere to come down." : to;
  if (to < 0 || !field.rooms[field.squares[f.at]!.room]!.open) return "No sky over them.";
  if (s.fighters.some((x) => x !== f && !x.down && x.at === to)) return "Somebody is over them.";
  return to;
}

/** Carry out one order for whoever's turn it is. Null if done, else why not (and nothing has changed). */
export function act(g: Ground, o: Order): string | null {
  const f = fighter(g, g.s.now), aim = f?.aim, drags = f?.drags, no = carryOut(g, o);
  // Refused, the aim they had built up is theirs still, and whoever they were dragging.
  if (no !== null && f && aim) f.aim = aim;
  if (no !== null && f && drags) f.drags = drags;
  return no;
}
function carryOut(g: Ground, o: Order): string | null {
  const s = g.s, f = fighter(g, s.now), fl = g.field;
  if (!f || s.over !== undefined) return "Nobody's turn.";
  if (o.do === "nerve") { f.nerve = o.nerve; return null; }
  if (o.do === "done") { finish(g, f); return null; }
  // Hit at the moment they acted (ghost), they have only that action: no giving up or getting away after it.
  if ((o.do === "yield" || o.do === "leave") && f.down) return "They are down.";
  if (o.do === "yield") { f.down = "yielded"; letGo(g, f); say(g, `${f.name} surrenders.`, [f]); finish(g, f); return null; }
  // Both hands for a fight, or for anything else: whoever they were dragging is let go of.
  if (["shoot", "strike", "grapple", "grenade", "lift", "rise", "wait"].includes(o.do)) delete f.drags;
  if (f.grip && o.do !== "grapple" && !(f.spinning && o.do === "steady")) return "Held fast: only grappling will do.";
  if (f.spinning && o.do !== "steady") return "Spinning out of control.";
  const full = twoHanded(f, o.do);
  if (full) return full;
  if (o.do !== "aim" && o.do !== "shoot" && o.do !== "wait") delete f.aim;
  if (o.do === "leave") {
    const out = s.exits[f.team];
    if (out === null || (f.at !== out && !beside(fl, s, f.at, out))) return "Not at the way out.";
    if (!small(f)) return NO_SMALL;
    if (!breakOff(g, f)) { if (s.now === f.id) finish(g, f); over(g); return null; }
    letGo(g, f);
    const with1 = borne(g, f);
    if (with1) { with1.down = "gone"; with1.at = f.at; delete f.bears; }
    say(g, `${f.name} gets away${with1 ? `, with ${with1.name} over a shoulder` : ""}.`, [f]); f.down = "gone"; if (s.fetch?.by && [f.id, with1?.id].includes(s.fetch.by)) s.fetch.out = true; finish(g, f); return null;
  }
  // An animal off by a way of its own (house reading), once it is out of sight.
  if (o.do === "slink") {
    if (!isAnimal(f) || s.fighters.some((e) => e.team !== f.team && able(e) && sees(g, e, f))) return "Still in sight.";
    letGo(g, f); f.down = "gone"; say(g, `${f.name} has gone.`, [f]); finish(g, f); return null;
  }
  const locked = lockedWith(g, f), seen = (id: string) => { const t = fighter(g, id); return t && t.team !== f.team && t.down !== "gone" ? t : undefined; };
  switch (o.do) {
    case "move": {
      if (o.to === f.at) return "They're there.";
      const mine = new Set(s.fighters.filter((x) => x !== f && !x.down && x.team === f.team).map((x) => x.at));
      // Only those they know of are in the way; walking into one unseen brings them up short.
      const shut = barred(g, f);
      if (mine.has(o.to) || shut.has(o.to)) return "Somebody is there.";
      const way = wayTo(waysFrom(fl, s, f.at, { shut, to: o.to }), o.to), slow = f.stance === "prone" ? 4 : 1;
      if (!way.length) return "No way there.";
      // As far as the first square they could stop on (past friends, or slow going) can take more than one action: all it needs, or none.
      const stop = way.findIndex((w) => !mine.has(w.to)), first = way.slice(0, stop + 1).reduce((t, w) => t + w.cost * slow, 0);
      if (f.stride < first - 1e-9) {
        const need = Math.ceil((first - f.stride) / strideOf(g, f) - 1e-9), have = f.small + (f.big ? 2 : 0);
        if (need > have) return NO_SMALL;
        for (let i = 0; i < need; i++) { small(f); f.stride += strideOf(g, f); }
      }
      delete f.hidden; s.spotted[other(f.team)] = s.spotted[other(f.team)].filter((x) => x !== f.id);
      const from = f.at;
      let last = f.at, held = false, behind = f.at;
      for (const step of way) {
        if (f.stride < step.cost * slow - 1e-9) break;
        const on = onWatch(g, f);
        const foe = s.fighters.find((x) => x.at === step.to && !x.down && x.team !== f.team);
        if (foe) {
          // Off a lift or a ladder beside whoever is standing at the end of it, if there is room.
          const off = fl.squares[f.at]!.level === fl.squares[step.to]!.level ? undefined : stepsFrom(fl, s, step.to).find((x) => fl.squares[x.to]!.level === fl.squares[step.to]!.level && !s.fighters.some((y) => !y.down && y.at === x.to));
          if (off) { f.stride = Math.max(0, f.stride - step.cost * slow); f.at = last = off.to; look(g); challenge(g, f, on); }
          // Nowhere beside them to step off to: the two change places, or one of them could hold a deck for ever (house rule 9).
          else if (fl.squares[f.at]!.level !== fl.squares[step.to]!.level && !mine.has(f.at)) {
            letGo(g, foe); delete foe.hidden; f.stride = Math.max(0, f.stride - step.cost * slow);
            foe.at = f.at; f.at = last = step.to;
            say(g, `${f.name} pushes past ${foe.name}.`, [f, foe]); look(g); challenge(g, f, on);
          } else look(g);
          break;
        }
        if (!wanted(s, f)) for (const e of lockedWith(g, f)) if (!beside(fl, s, step.to, e.at)) { blow(g, e, f, true); if (!able(f)) held = true; }
        if (held) break;
        f.stride -= step.cost * slow; // How far, for how hard they are to hit: not how slow the going was, nor a ladder.
        f.moved += fl.squares[f.at]!.level === fl.squares[step.to]!.level ? metres(fl, f.at, step.to) : 0; behind = f.at; f.at = step.to;
        if (!mine.has(f.at)) last = f.at;
        const fresh = look(g);
        challenge(g, f, on);
        if (!able(f) || flat(f)) { last = f.at; break; }
        if (fresh[f.team].length && !mine.has(f.at)) break;
      }
      // Nobody ends on a friend's square: back to the last free one.
      if (!f.down && mine.has(f.at)) { f.at = last; look(g); }
      // Brought up short (by an enemy they hadn't seen, say): what was left of the walk is gone.
      if (f.at === from) f.stride = 0; else { f.blows = 0; const body = fighter(g, f.drags ?? null); if (body) body.at = behind === f.at ? from : behind; }
      break;
    }
    // Up on a grav belt, and down again: a Minor Action each.
    case "rise": case "set": {
      const to = overOrUnder(g, f, o.do === "rise");
      if (typeof to === "string") return to;
      if (!small(f)) return NO_SMALL;
      const on = onWatch(g, f);
      if (!breakOff(g, f)) break;
      delete f.hidden; f.stance = "standing"; f.stride = 0; f.at = to;
      say(g, `${f.name} ${o.do === "rise" ? "goes up on their grav belt" : "comes down"}.`, [f]);
      look(g);
      challenge(g, f, on); flat(f);
      break;
    }
    case "door": {
      const d = fl.doors[o.door];
      if (!d || d.outer || !atDoor(fl, s, d, f.at)) return "Not at that door.";
      if (s.locked[o.door]) return "It's locked.";
      const shut = { open: { ...s.open }, locked: s.locked }; delete shut.open[o.door];
      if (s.open[o.door] && s.fighters.some((x) => { const y = fighter(g, x.grip); return y && !beside(fl, shut, x.at, y.at); })) return "Somebody is in the way.";
      if (!small(f)) return NO_SMALL;
      const on = onWatch(g, f);
      if (s.open[o.door]) delete s.open[o.door]; else s.open[o.door] = true;
      say(g, `${f.name} ${s.open[o.door] ? "opens" : "shuts"} ${d.iris ? "the iris valve" : "the door"}.`, [f]);
      look(g);
      challenge(g, f, on); flat(f);
      break;
    }
    case "aim": {
      const t = seen(o.at);
      if (!t || !s.known[f.team][t.id]?.now || !line(fl, s, f.at, t.at)) return "They can't see them.";
      if (inHand(f).range === 0 || inHand(f).thrown) return "Nothing to aim.";
      if (!small(f)) return NO_SMALL;
      f.aim = { at: t.id, n: Math.min(6, (f.aim?.at === t.id ? f.aim.n : 0) + 1) };
      break;
    }
    case "shoot": {
      const w = inHand(f), gun = f.kit.arms[f.hand], mode = o.mode ?? "single", t = seen(o.at), contact = t && s.known[f.team][t.id];
      if (!gun || w.range === 0 || !w.damage) return "No gun in hand.";
      if (!t || !contact || t.down === "dead" || t.down === "yielded") return "Nobody to shoot at.";
      if (mode !== "single" && !w.traits.auto) return "It fires single shots.";
      if (w.magazine && gun.shots < roundsFor(w, mode)) return gun.shots ? "Not enough rounds for that." : "It's empty.";
      if (locked.length && (!locked.includes(t) || !w.oneHanded)) return locked.includes(t) ? "Too long a gun for close combat." : "Locked in close combat.";
      if (!line(fl, s, f.at, contact.at)) return "No line of sight.";
      if (metres(fl, f.at, contact.at) > w.range * 4) return "Out of range.";
      if (!f.big) return NO_BIG;
      f.big = false;
      if (w.magazine) gun.shots -= roundsFor(w, mode);
      delete f.hidden; f.blows = 0;
      const gone = t.at !== contact.at;
      if (gone) { say(g, `${f.name} fires where ${t.name} was.`, [f], undefined, shotFx(f, contact.at, w, mode, false)); delete s.known[f.team][t.id]; }
      else if (w.traits.blast && mode !== "auto") lob(g, f, t, w, mode);
      else if (mode === "auto") {
        const all = [t, ...(o.also ?? []).flatMap((id) => { const x = seen(id); return x && x !== t && !x.down && s.known[f.team][x.id]?.now && (!locked.length || locked.includes(x)) && typeof shotDMs(g, f, x, w, mode) !== "string" ? [x] : []; })]
          // All within six metres of one another (Core p79).
          .reduce<Fighter[]>((got, x) => (got.every((y) => metres(fl, x.at, y.at) <= 6) ? [...got, x] : got), []);
        for (let i = 0; i < w.traits.auto!; i++) { const live = all.filter((x) => !x.down); if (live.length) { const x = live[i % live.length]!; if (w.traits.blast) lob(g, f, x, w, mode); else shot(g, f, x, w, mode); } }
      } else shot(g, f, t, w, mode);
      delete f.aim;
      look(g); heard(g, f);
      break;
    }
    case "grenade": {
      const w = weaponOf(o.id), n = f.kit.grenades[o.id] ?? 0;
      if (!n || !w.thrown) return "They have none.";
      if (locked.length) return "Locked in close combat.";
      if (!line(fl, s, f.at, o.to)) return "No line of sight.";
      if (metres(fl, f.at, o.to) > w.range * 4) return "Too far.";
      if (!f.big || f.small < 1) return "It takes a Minor Action to get out and a Significant one to throw.";
      f.big = false; f.small--; f.kit.grenades[o.id] = n - 1; delete f.hidden; f.blows = 0;
      if (!steady(g, f, w)) { look(g); break; }
      const r = check(s, f.name, `throwing a ${w.name.toLowerCase()}`, [...throwDMs(g, f, w, o.to), ...spare(g, f)]);
      say(g, `${f.name} throws a ${w.name.toLowerCase()}${r.effect < 0 ? ", and it goes wide" : ""}.`, [f], r, { how: "thrown", by: f.id, from: f.at, to: o.to, hit: r.effect >= 0, ...(r.effect >= 0 && !w.cloud ? { blast: w.traits.blast! } : {}) });
      if (r.effect >= 0) { if (w.cloud) s.clouds.push({ kind: w.cloud, at: o.to, radius: w.traits.blast!, until: s.round + die(s) * 3 }); else blast(g, o.to, w, r.effect, f); }
      look(g); if (!w.cloud) heard(g, f);
      break;
    }
    case "strike": {
      const t = seen(o.at);
      if (!t || t.down || !beside(fl, s, f.at, t.at)) return "Not beside them.";
      if (!f.big) return NO_BIG;
      f.big = false; delete f.hidden;
      blow(g, f, t);
      look(g);
      break;
    }
    case "grapple": {
      const t = seen(f.grip ?? o.at);
      if (!t || t.down || !beside(fl, s, f.at, t.at)) return "Not beside them.";
      if (!f.big) return NO_BIG;
      f.big = false; f.small = 0; delete f.hidden;
      const dms = (x: Fighter) => [...skillDMs(x, "Melee", "unarmed"), ...burdens(g, x, true)];
      const a = check(s, f.name, `grappling ${t.name}`, dms(f)), b = check(s, t.name, `grappling ${f.name}`, able(t) ? dms(t) : [{ label: "helpless", dm: -6 }]);
      const won = a.total - b.total, roll: Roll = { ...a, target: b.total, effect: won };
      if (++f.blows > physNow(f).END) f.fatigued = true;
      // Nobody stunned gets the better of anybody: whoever tried has only failed to get a hold of them.
      if (won <= 0 && !able(t)) { say(g, `${f.name} can't get a hold of ${t.name}.`, [f, t], roll); look(g); break; }
      // Whoever had hold of either of them before has lost it.
      if (t.grip && t.grip !== f.id) letGo(g, t);
      f.grip = t.id; t.grip = f.id;
      if (won === 0) { say(g, `${f.name} and ${t.name} struggle, neither getting the better of it.`, [f, t], roll); break; }
      // The winner chooses; the other side's choice is the plainest one, to hurt.
      const [w, l, then] = won > 0 ? [f, t, o.then] : [t, f, "hurt" as Hold];
      const text = `${w.name} gets the better of ${l.name}`, hand = l.kit.arms[l.hand], small1 = upClose(w), held = w.kit.arms[w.hand], eff = Math.abs(won);
      if (then === "prone") { l.stance = "prone"; say(g, `${text} and puts them on the floor.`, [w, l], roll); }
      else if (then === "disarm" && hand && !l.breed) { l.kit.arms.splice(l.hand, 1); l.hand = -1; if (eff >= 6) w.kit.arms.push({ ...hand, of: hand.of ?? l.team }); else if ((hand.of ?? l.team) === 1) (s.dropped ??= []).push(hand.weapon); say(g, `${text} and ${eff >= 6 ? "takes" : "knocks away"} their ${weaponOf(hand.weapon).name.toLowerCase()}.`, [w, l], roll); }
      else if (then === "throw") { letGo(g, w); l.stance = "prone"; hurtBy(g, l, Math.max(0, die(s) - dulled(s, l)), `${text} and throws them`, [w, l], roll); }
      else if (then === "weapon" && small1.oneHanded && small1 !== UNARMED && small1.damage && !(small1.magazine && !held?.shots)) { if (small1.magazine) held!.shots--; alight(s, w, small1); wound(g, l, { damage: small1.damage, plus: small1.range ? 0 : statDM(w, "STR"), effect: 0, ap: small1.traits.ap, laser: small1.laser, stun: small1.traits.stun, ...(small1.range ? { fx: shotFx(w, l.at, small1, "single", true) } : {}) }, w.name, roll, [w, l]); if (small1.range) heard(g, w); }
      else if (then === "escape") { letGo(g, w); w.small = Math.max(w.small, w === f ? 1 : 0); say(g, `${w.name} breaks free of ${l.name}.`, [w, l], roll); }
      else if (then === "hold") say(g, `${text} and holds on.`, [w, l], roll);
      else hurtBy(g, l, Math.max(0, 2 + eff - dulled(s, l)), text, [w, l], roll);
      look(g);
      break;
    }
    case "drug": {
      if (!f.kit.drugs) return "They have none.";
      if (f.dosed !== undefined) return "They have already.";
      if (!small(f)) return NO_SMALL;
      f.kit.drugs = false; f.dosed = s.round; say(g, `${f.name} takes combat drugs.`, [f]);
      break;
    }
    case "ready": {
      if (o.arm === f.hand) return "It's in hand.";
      if (o.arm >= f.kit.arms.length || o.arm < -1) return "They don't have it.";
      if (o.arm >= 0 && !small(f)) return NO_SMALL;
      f.hand = o.arm;
      break;
    }
    case "reload": {
      const gun = f.kit.arms[f.hand], w = inHand(f), n = gun ? f.kit.spare[gun.weapon] ?? 0 : 0;
      if (!gun || !w.magazine || gun.shots >= w.magazine) return "Nothing to reload.";
      if (!n) return `No more ${loadName(gun.weapon)}s.`;
      if (!small(f)) return NO_SMALL;
      // An antique pistol takes a check to reload (Core p126).
      if (gun.weapon === "antique-pistol") { const r = check(s, f.name, "reloading", [...skillDMs(f, "Gun Combat", "slug"), ...burdens(g, f, true)]); if (r.effect < 0) { say(g, `${f.name} fumbles the reload.`, [f], r); break; } }
      f.kit.spare[gun.weapon] = n - 1; gun.shots = w.magazine;
      break;
    }
    case "stance": { if (o.stance === f.stance) return "They are."; if (inAir(fl, f.at)) return "Not in the air."; if (f.bears && o.stance === "prone") return "Not with somebody over a shoulder."; if (!small(f)) return NO_SMALL; f.stance = o.stance; look(g); break; }
    case "hide": {
      if (f.hidden) return "They are.";
      if (!coverNear(fl, f.at)) return "Nothing to hide behind.";
      if (locked.length) return "Locked in close combat.";
      if (!small(f)) return NO_SMALL;
      f.hidden = true;
      look(g);
      break;
    }
    case "spot": {
      // Somebody hidden with a line to them (Core p84: Recon against Stealth). Only whoever looks learns if anyone was there.
      const there = s.fighters.filter((x) => x.team !== f.team && x.hidden && !x.down && !s.spotted[f.team].includes(x.id) && !!line(fl, s, f.at, x.at));
      if (!small(f)) return NO_SMALL;
      const r = check(s, f.name, "looking for anyone hiding", [...skillDMs(f, "Recon"), ...burdens(g, f, false)]);
      let found = 0;
      for (const x of there) { const h = check(s, x.name, "keeping hidden", [...skillDMs(x, "Stealth"), ...burdens(g, x, true)]); if (r.total > h.total) { s.spotted[f.team].push(x.id); found++; } }
      look(g);
      say(g, `${f.name} looks for anyone hiding${found ? ", and finds them" : ""}.`, [f], r);
      break;
    }
    case "steady": {
      if (!f.spinning) return "They're steady.";
      if (!small(f)) return NO_SMALL;
      const r = check(s, f.name, "steadying themselves", [...skillDMs(f, "Athletics", "dexterity"), ...burdens(g, f, true)]);
      if (r.effect >= 0) delete f.spinning;
      say(g, `${f.name} ${r.effect >= 0 ? "steadies themselves" : "is still spinning"}.`, [f], r);
      break;
    }
    // House reading (the book gives stunners to take prisoners with, and no more): a Significant Action beside an enemy
    // who is stunned disarms them and ties them up, out of the fight.
    case "bind": {
      const t = fighter(g, o.who);
      if (!t || t.team === f.team || t.down || !(t.stunned || (wanted(s, t) && !ourOwn(s).some((x) => able(x) && (x.at === t.at || beside(fl, s, x.at, t.at))))) || !s.known[f.team][t.id]?.now) return "Nobody stunned to take.";
      if (t.at !== f.at && !beside(fl, s, f.at, t.at)) return "Not beside them.";
      if (!f.big) return NO_BIG;
      f.big = false;
      delete t.stunned; t.down = "yielded"; letGo(g, t);
      say(g, `${f.name} ${t.breed ? "ties up" : "takes"} ${t.name}${t.breed ? "" : " prisoner"}.`, [f, t]);
      break;
    }
    // Up over a shoulder, and down again (house rule 55): one hand is left free.
    case "lift": {
      const t = fighter(g, o.who), no = t ? cantBear(g, f, t) : "Nobody to carry.";
      if (no || !t) return no;
      if (t.at !== f.at && !beside(fl, s, f.at, t.at)) return "Not beside them.";
      if (locked.length) return "Locked in close combat.";
      if (!f.big) return NO_BIG;
      f.big = false; delete f.hidden; f.stance = "standing"; f.stride = 0; f.bears = t.id;
      say(g, `${f.name} picks up ${t.name}.`, [f]);
      look(g);
      break;
    }
    // Somebody lying there taken hold of, to be got out of sight (house rule 36).
    case "haul": {
      const t = fighter(g, o.who);
      if (!t?.down || t.down === "gone") return "Nobody to drag.";
      if (f.bears || f.drags) return "Their hands are full.";
      if (inAir(fl, f.at) || (t.at !== f.at && !beside(fl, s, f.at, t.at)) || s.fighters.some((x) => x.drags === t.id || x.bears === t.id)) return "Not beside them.";
      if (locked.length) return "Locked in close combat.";
      if (!small(f)) return NO_SMALL;
      delete f.hidden; f.stride = 0; f.drags = t.id;
      say(g, `${f.name} takes hold of ${t.name}.`, [f]);
      break;
    }
    case "loose": { if (!f.drags) return "They aren't dragging anybody."; delete f.drags; break; }
    case "drop": { const t = borne(g, f); if (!t) return "They aren't carrying anybody."; delete f.bears; say(g, `${f.name} puts ${t.name} down.`, [f]); break; }
    case "aid": {
      const t = fighter(g, o.who), kit = f.kit.medikit;
      if (!t || t.team !== f.team || t.down === "dead" || t.down === "gone") return "Nobody to help.";
      if (t !== f && t.at !== f.at && !beside(fl, s, f.at, t.at)) return "Not beside them.";
      if (!kit) return "It takes a medikit.";
      if (t.aided) return "First aid has been done.";
      if (!t.fresh || s.round - t.fresh.round > 10) return "It's more than a minute since they were hurt.";
      if (!f.big) return NO_BIG;
      f.big = false;
      const r = check(s, f.name, `first aid for ${t.name}`, firstAidDMs(g, f));
      if (r.effect >= 0) { const n = mend(t, Math.min(t.fresh.pts, Math.max(1, r.effect))); t.aided = true; t.raw = Math.max(0, (t.raw ?? 0) - t.fresh.pts); say(g, `${f.name} patches up ${t === f ? "themselves" : t.name}: ${n} back.`, [f, t], r); }
      else say(g, `${f.name} can't do much for ${t === f ? "themselves" : t.name}.`, [f, t], r);
      break;
    }
    case "lead": {
      if (!f.big) return NO_BIG;
      f.big = false;
      const r = check(s, f.name, "giving orders", leadDMs(g, f));
      if (r.effect > s.orders[f.team]) { s.orders[f.team] = r.effect; (s.led ??= [])[f.team] = f.id; } else if (r.effect < 0) s.muddle[f.team] = Math.max(s.muddle[f.team], -r.effect);
      say(g, `${f.name} gives orders${r.effect > 0 ? "" : r.effect < 0 ? ", and muddles everyone" : " to no effect"}.`, [f], r);
      break;
    }
    // Their whole turn, to tell the others (who hears it: quiet.ts).
    case "call": {
      if (!f.big) return NO_BIG;
      f.big = false; f.small = 0; f.stride = 0;
      say(g, `${f.name} ${isRobot(f) ? "signals the others" : s.calm?.radio ? "calls for help over the radio" : "shouts for help"}.`, [f]);
      break;
    }
    case "wait": {
      // At any point in their turn, with whatever they have left of it at the end of the round (the user's, 29 December 2026).
      if (f.waited && !o.watch) return "The round is ending: now or not at all.";
      // Cover is their turn over, the shot held until their next one (the user's, 31 December 2026).
      if (o.watch) { if (!f.big) return NO_BIG; f.watch = true; finish(g, f); return null; }
      delete f.ghost;
      s.waiting.push(f.id);
      s.now = null; next(g);
      return null;
    }
  }
  // Out of actions, or no longer able: the turn passes. Metres paid for may still be walked.
  if (s.now === f.id && (!able(f) || (!f.big && f.small < 1 && f.stride < METRES - 1e-9))) finish(g, f);
  over(g);
  return null;
}

/** Points given back, of what this fight has cost them (first aid is no help to an older wound), where they do most good: whoever is down for want of STR or DEX first, then what is nearest whole. Returns how many. */
function mend(f: Fighter, pts: number): number {
  let left = pts;
  const give = (k: Phys, n: number) => { const x = Math.min(left, n, f.hurt[k] - (f.came?.[k] ?? 0)); f.hurt[k] -= x; left -= x; };
  for (const k of ["STR", "DEX"] as const) if (f.chars[k] - f.hurt[k] <= 0) give(k, 1);
  for (const k of (["STR", "DEX", "END"] as const).slice().sort((a, b) => f.hurt[a] - f.hurt[b])) give(k, 99);
  return pts - left;
}

/** Somebody who has dived in the middle of their own turn: it is the rest of that they forgo, not the next (Core p76). */
function flat(f: Fighter): boolean { if (!f.forgo) return false; delete f.forgo; f.big = false; f.small = 0; f.stride = 0; return true; }
/** Those on cover who can see this one already: they show themselves to the others. */
const onWatch = (g: Ground, mover: Fighter): ReadonlySet<string> => new Set(g.s.fighters.filter((f) => f.watch && f.team !== mover.team && sees(g, f, mover)).map((f) => f.id));
/** Those on cover fire at an enemy who shows: their held action, taken now (Core p73). `had`: who saw them before (onWatch). */
function challenge(g: Ground, mover: Fighter, had: ReadonlySet<string>): void {
  const s = g.s;
  for (const f of s.fighters.filter((x) => x.watch).sort((a, b) => inOrder(s, a, b))) {
    if (!f.watch || had.has(f.id) || f.team === mover.team || !able(f) || f.down || f.forgo || f.grip || f.spinning || mover.down) continue;
    const w = inHand(f), gun = f.kit.arms[f.hand];
    if (!gun || wanted(s, mover) || w.range === 0 || (f.bears && !w.oneHanded) || (w.magazine && gun.shots < 1) || !sees(g, f, mover) || (lockedWith(g, f).length && !(w.oneHanded && lockedWith(g, f).includes(mover)))) continue;
    const mode: Mode = w.traits.auto && gun.shots >= roundsFor(w, "burst") ? "burst" : "single";
    if (typeof shotDMs(g, f, mover, w, mode) === "string" || ownCaught(g, f, mover.at, w)) continue;
    g.cover?.(f, mover);
    delete f.watch;
    if (w.magazine) gun.shots -= roundsFor(w, mode);
    f.big = false; f.small = 0; delete f.hidden; f.blows = 0; reacted(s, f);
    if (w.traits.blast) lob(g, f, mover, w, mode); else shot(g, f, mover, w, mode);
    delete f.aim; f.tired = 0;
    look(g); heard(g, f);
  }
}

// ---- Rounds ----

/** Initiative this round: an ambush's DM counts in the first only (Core p73). */
const initNow = (s: Fight, f: Fighter): number => f.init + (s.round === (s.struck ?? 1) && s.ambush !== undefined ? (s.ambush === f.team ? 6 : -6) : 0);
export const inOrder = (s: Fight, a: Fighter, b: Fighter): number => initNow(s, b) - initNow(s, a) || quick(b) - quick(a) || (a.id < b.id ? -1 : 1);
/** Everybody in the order they act this round, those out of the fight last; and whether somebody has had their turn. */
export const turnOrder = (s: Fight): Fighter[] => [...s.fighters].sort((a, b) => Number(!!a.down) - Number(!!b.down) || inOrder(s, a, b));
export const hasActed = (s: Fight, f: Fighter): boolean => s.now !== f.id && !s.queue.includes(f.id) && !s.waiting.includes(f.id);
/** Their Initiative this round. */
export const initiative = initNow;

/** What they have done about attacks since they last acted tells on what they do now (Core p75). */
function reacted(s: Fight, f: Fighter): void { f.tired += Math.max(0, f.reacts - (drugged(s, f) ? 1 : 0)); f.reacts = 0; }
function finish(g: Ground, f: Fighter): void {
  // Down, and only having the action they tied for: nobody is held by them after it.
  if (f.down) letGo(g, f);
  delete f.ghost; f.big = false; f.small = 0; f.stride = 0; f.tired = 0;
  if (g.s.now === f.id) { g.s.now = null; next(g); }
}
/** What an animal makes of us (Core p90, Fight or Flight), at the start of its turn: once it knows of us, until it comes at us or is off. */
function temper(g: Ground, f: Fighter): void {
  const s = g.s, t = breedOf(f)!.temper!, foes = s.fighters.filter((e) => e.team !== f.team && !e.down && s.known[f.team][e.id]?.now), near = foes.some((e) => beside(g.field, s, f.at, e.at));
  if (f.fierce || f.shaken || !(foes.length || f.hurt.END)) return;
  const off = (why: string, r?: Roll) => { f.shaken = "routed"; say(g, `${f.name} ${why}.`, [f], r); }, on = (r?: Roll) => { f.fierce = true; say(g, `${f.name} comes at us.`, [f], r); };
  // With surprise, or without it; past the first moment it is as any other hunter.
  if (t.surprise && s.round === (s.struck ?? 1) && s.ambush !== undefined) return s.ambush === f.team ? on() : off("is off");
  const size = (e: Fighter) => e.chars.STR + e.chars.DEX + e.chars.END, most = Math.max(0, ...foes.map(size)), mates = s.fighters.filter((e) => e.team === f.team && e.breed === f.breed && able(e) && !e.shaken).length;
  const r = check(s, f.name, "fight or flight", [], t.smaller !== undefined && f.chars.END <= most ? t.smaller : t.fight);
  // House reading: one we have come right up to has nothing left to think about.
  if (r.total <= t.flee && !near) off("turns tail", r); else if (near || (t.pack ? mates > foes.length : r.effect >= 0)) on(r); else say(g, `${f.name} stands its ground.`, [f], r);
}
/** On to the next to act, and to the next round when all have. */
function next(g: Ground): void {
  const s = g.s;
  for (let n = 0; n < 200 && s.now === null && !over(g); n++) {
    const id = s.queue.shift();
    if (id !== undefined) {
      const f = fighter(g, id)!, held = f.watch;
      delete f.watch;
      if (f.down && !f.ghost) continue;
      if (f.stunned) { delete f.ghost; continue; }
      // Not armed yet, but with a voice.
      if (f.busy && f.busy > 1 && s.calm && f.team === 1) { f.busy--; f.big = true; f.small = 0; s.now = id; continue; }
      if (f.busy) { delete f.ghost; if (!--f.busy) { delete f.busy; f.hand = f.kit.arms.length ? 0 : -1; say(g, `${f.name} is armed.`, [f]); } continue; }
      if (f.arc && f.arc.n >= ARC_ROUNDS && f.built === ARC_CLAWS) { f.built = SPENT_CLAWS; say(g, `${f.name}'s claws have used up their arc-field.`, [f]); }
      f.tired = 0; reacted(s, f); f.moved = 0; f.stride = 0; delete f.waited;
      // Diving while on cover cost them the shot they were holding: that is what they forgo, not this turn as well.
      if (f.forgo && held) delete f.forgo;
      if (f.forgo) { delete f.forgo; delete f.ghost; f.tired = 0; say(g, `${f.name} is still down behind cover.`, [f]); continue; }
      f.big = true; f.small = 1; s.now = id;
      if (isAnimal(f)) temper(g, f);
      // Those tied with them on Initiative and DEX act at the same moment, whatever is done to them in it.
      for (const q of s.queue) { const e = fighter(g, q)!; if (e.team !== f.team && !e.down && initNow(s, e) === initNow(s, f) && quick(e) === quick(f) && !e.ghost) e.ghost = physNow(e); }
      continue;
    }
    if (s.waiting.length) {
      const f = s.waiting.map((x) => fighter(g, x)!).sort((a, b) => inOrder(s, a, b))[0]!;
      s.waiting = s.waiting.filter((x) => x !== f.id);
      if (!able(f) || f.down) continue;
      if (f.forgo) { delete f.forgo; f.reacts = 0; f.tired = 0; say(g, `${f.name} is still down behind cover.`, [f]); continue; }
      reacted(s, f); f.waited = true; s.now = f.id;
      continue;
    }
    endRound(g);
    if (!over(g)) newRound(g);
  }
}
function endRound(g: Ground): void {
  const s = g.s;
  for (const f of s.fighters) {
    delete f.ghost;
    if (f.down === "gone" || f.down === "dead") continue;
    if (f.stunned) { f.stunned--; if (!f.stunned) { delete f.stunned; say(g, `${f.name} shakes off the stun.`, [f]); } }
    // No air and no suit: 1D a round (Core p82).
    if ((!g.field.air || g.field.rooms[g.field.squares[f.at]!.room]!.airless) && !armourOf(f.kit.armour)?.sealed) hurtBy(g, f, die(s), `${f.name} has no air`);
    waking(g, f);
  }
  s.clouds = s.clouds.filter((c) => c.until > s.round);
  for (const t of [0, 1] as const) nerves(g, t);
  markNow(g);
  if (s.fetch) { letFall(g); takeUp(g); } else if (s.goal) {
    const there = s.fighters.filter((f) => able(f) && !f.shaken && f.id !== s.ward && g.field.squares[f.at]!.room === s.goal!.room);
    if (there.length && there.every((f) => f.team === s.goal!.team)) holding(g);
    else if (s.goal.held) { delete s.goal.held; tellUs(g, there.length ? "They are back in there with us: it isn't ours yet." : "Nobody of ours is left in there to hold it."); }
  }
}
/** The rounds in a row a place's room is held for before the rest give up (house rule 56; the user's, 27 December 2026). */
export const HOLD = 3;
/** The room is ours, or theirs, as a round ends: won, or a round nearer it; and those it was taken from all come for it. */
function holding(g: Ground): void {
  const s = g.s, goal = s.goal!, held = (goal.held ?? 0) + 1, left = (goal.hold ?? 1) - held;
  if (left <= 0) { s.over = goal.team; s.now = null; return; }
  if (held === 1) {
    delete s.lair; s.plans[1] = { round: s.round, at: goal.room, since: s.round, made: s.round, stage: "go" };
    for (const f of s.fighters) if (f.team === 1 && able(f)) s.aims[f.id] = { kind: "take", room: goal.room };
  }
  goal.held = held;
  tellUs(g, `We have ${g.field.rooms[goal.room]!.name}, and ${held === 1 ? "they all know it" : "still hold it"}: ${left === 1 ? "one more round" : `${left} more rounds`} of it and the place is ours.`);
}
/** A check to come round each minute, easier each time (Core p83); not while somebody stands over them on the same square, as there is room for one. */
function waking(g: Ground, f: Fighter): void {
  const s = g.s;
  if (f.down === "out" && !isRobot(f) && !f.tied && !s.fighters.some((x) => x !== f && !x.down && x.at === f.at) && f.fell !== undefined && s.round > f.fell && (s.round - f.fell) % 10 === 0) {
    const left = { STR: f.chars.STR - f.hurt.STR, DEX: f.chars.DEX - f.hurt.DEX, END: f.chars.END - f.hurt.END };
    const r = check(s, f.name, "coming round", [{ label: "END", dm: charDM(left.END) }, { label: "tries before", dm: f.tries ?? 0 }]);
    if (r.effect >= 0) { delete f.down; delete f.fell; say(g, `${f.name} comes round.`, [f], r); } else f.tries = (f.tries ?? 0) + 1;
  }
}
/** What ours were there for, for those with no orders. */
const ourAim = (s: Fight): Aim => (s.goal ? { kind: s.goal.team === 0 ? "take" : "hold", room: s.goal.room } : (s.ward && !s.fetch) || (s.mark && !s.mark.done && !s.mark.lost) ? { kind: "hunt" } : { kind: "leave" });
/** Whether ours have done what they came for, and have only to get away. */
export const gotIt = (s: Fight): boolean => !!s.fetch?.by || !!s.mark?.done;
/** Those called back told to carry on after all: what they were there for is what they make for again. */
export function carryOn(s: Fight): void {
  if (!s.back) return;
  delete s.back;
  for (const f of s.fighters) if (f.team === 0) s.aims[f.id] = ourAim(s);
}
/**
 * Whoever we came to kill, looked at: dead, once one of ours gets to them if they are only down (house rule), or away. Said once, and
 * ours turned to what is next. Once they know of us they are no longer where we were sent.
 */
export function markNow(g: Ground): void {
  const s = g.s, m = s.mark, t = fighter(g, m?.id);
  if (!m || !t || m.done || m.lost) return;
  const all = (aim: Aim) => { if (!s.back) for (const f of s.fighters) if (f.team === 0) s.aims[f.id] = { ...aim }; };
  if (t.down === "gone") { m.lost = true; all({ kind: "leave" }); tellUs(g, `${t.name} has got away.`); return; }
  if (t.down && t.down !== "dead") {
    const by = s.fighters.find((f) => f.team === 0 && able(f) && (f.at === t.at || beside(g.field, s, f.at, t.at)));
    if (by) { t.down = "dead"; say(g, `${by.name} makes sure of ${t.name}.`, [by, t]); }
  }
  if (t.down === "dead") { m.done = true; all({ kind: "leave" }); tellUs(g, `${t.name} is dead. Now back the way we came in.`); }
  else if (!s.quiet && !unaware(s, t)) all(t.down ? { kind: "guard", who: t.id } : { kind: "hunt" });
}
/** Whoever of ours has what we came for is down: it lies where they fell. */
export function letFall(g: Ground): void {
  const s = g.s, x = s.fetch!, had = fighter(g, x.by);
  if (!had?.down || x.out) return;
  // Somebody we got out of there themself: carried if they can't walk; it is over for them if they are dead; and to be got to again if they are taken.
  if (x.who && had.down === "out") return;
  if (x.who && had.down === "dead") { delete x.by; x.lost = true; tellUs(g, `${x.what} is dead. There is nothing left but to get back the way we came in.`); return; }
  delete x.by; x.at = under(g.field, had.at); s.goal = { team: 0, room: g.field.squares[x.at]!.room };
  // Those called back make for the way out still.
  if (!s.back) for (const f of s.fighters) if (f.team === 0) s.aims[f.id] = { kind: "take", room: s.goal.room };
  say(g, x.who ? `They have ${x.what} again.` : x.person ? `${x.what} stays by ${had.name}.` : `${had.name} has let go of ${x.what}.`, [had]);
}
/** How near to where it was dropped somebody must be to take it up, or to stop them, m. */
const REACH = 15;
/** Whether a square is near enough to what was dropped; any is, with nothing dropped. */
export const byFetch = (g: Ground, i: number): boolean => g.s.fetch?.at === undefined || metres(g.field, i, g.s.fetch.at) <= REACH;
/** What we came for taken up, if one of ours is where it is, on their feet, and none of theirs there is able to stop them. True if it was, now. */
export function takeUp(g: Ground): boolean {
  const { field, s } = g, x = s.fetch;
  if (!x || x.by || !s.goal) return false;
  const there = s.fighters.filter((f) => able(f) && !f.shaken && field.squares[f.at]!.room === s.goal!.room && byFetch(g, f.at));
  if (!there.some((f) => f.id !== s.ward) || there.some((f) => f.team !== 0)) return false;
  const by = x.at === undefined ? there[0]! : there.reduce((a, b) => (metres(field, b.at, x.at!) < metres(field, a.at, x.at!) ? b : a));
  x.by = by.id; delete x.at; delete s.goal;
  // Their own record from now on, as it is once saved and loaded: what is kept of whoever was held there doesn't move with them.
  if (x.who) freed(g, structuredClone(x.who));
  for (const f of s.fighters) if (f.team === 0) s.aims[f.id] = { kind: "leave" }; else if (!s.quiet && !unaware(s, f)) s.aims[f.id] = { kind: "hunt" };
  if (x.charge) { x.out = true; say(g, `${by.name} has set the charge. Now back the way we came in, before it goes.`, [by]); return true; }
  say(g, x.who ? `${by.name} has got to ${x.what}. Now back the way we came in, and them with us.` : `${by.name} has ${x.what}${x.person ? " with them" : ""}. Now back the way we came in.`, [by]);
  return true;
}
/** Whoever was held there is with us: on their feet where they were, no fighter, and to be got out (house rule 62). */
function freed(g: Ground, who: Fighter): void {
  const { field, s } = g, had = fighter(g, who.id), f = had ?? who;
  s.fetch!.by = who.id; s.ward = who.id; s.aims[who.id] = { kind: "leave" };
  if (had) { delete had.down; delete had.tied; return; }
  f.at = nearestFirst(waysFrom(field, s, f.at, { through: true }).cost).find((i) => !field.squares[i]!.thing?.solid && !s.fighters.some((x) => !x.down && x.at === i)) ?? f.at;
  if (!s.quiet) f.init = readiness(g, f);
  s.fighters.push(f);
}
/** Whoever we have freed is wanted back alive: theirs don't aim at them, and take them again by getting to them with nobody of ours beside them (house rule 62). */
export const wanted = (s: Fight, f: Fighter): boolean => !!s.fetch?.who && f.id === s.ward;
/** Whoever we came to free, on their feet or not, while they are still in there with us. */
export const inCharge = (g: Ground): Fighter | undefined => { const { fetch: x } = g.s; return x?.who && x.by && !x.out ? fighter(g, x.by) : undefined; };
/**
 * A side's Morale checks at the end of a round (Companion pp6-7): one for all of them as the losses they know of reach a
 * tenth, three tenths and six tenths, and one for each of them hurt for the first time or badly. A trusted leader still in it makes it
 * a level easier, an inspiring one two (house reading: Leadership 1 and 3), as do odds of two to one. Those shaken try
 * again each round they have nobody in sight.
 */
function nerves(g: Ground, t: Team): void {
  const s = g.s, m = s.morale[t];
  if (!m) return;
  const all = s.fighters.filter((f) => f.team === t), here = all.filter((f) => able(f) && !unaware(s, f)), lead = here.find((f) => f.id === m.leader && !f.shaken), good = lead ? skillOf(lead, "Leadership") : -1;
  tally(g, t, here);
  const lost = (m.lost?.length ?? 0) / all.length, facing = Object.entries(s.known[t]).filter(([id, c]) => !fighter(g, id)!.down && s.round - c.round <= 3).length;
  const easier = (good >= 3 ? 4 : good >= 1 ? 2 : 0) + (facing && here.length >= facing * 2 ? 2 : 0), step = lost >= 0.6 ? 3 : lost >= 0.3 ? 2 : lost >= 0.1 ? 1 : 0;
  const test = (who: string, what: string, target: number) => check(s, who, what, [{ label: "MRL", dm: charDM(m.mrl) }], target - easier);
  const shake = (f: Fighter, effect: number) => { f.shaken = effect <= -6 ? "routed" : f.shaken ?? "shaken"; };
  if (step > m.tested && here.length) {
    m.tested = step;
    const r = test("Their side", "morale", 6 + 2 * step);
    if (r.effect < 0) { for (const f of here) shake(f, r.effect); say(g, r.effect <= -6 ? "They break and run." : "They have had enough, and fall back.", here, r); }
  }
  for (const f of here) {
    const was = f.shaken;
    if (f.shock) {
      const r = test(f.name, "morale", f.shock === 2 ? 8 : 6);
      delete f.shock;
      if (r.effect < 0) { shake(f, r.effect); if (f.shaken !== was) say(g, `${f.name} ${f.shaken === "routed" ? "panics" : "loses their nerve"}.`, [f], r); }
    } else if (was && !s.fighters.some((e) => e.team !== t && up(e) && sees(g, f, e))) {
      const r = test(f.name, "rallying", 6 + 2 * Math.max(1, m.tested));
      if (r.effect >= 0) { delete f.shaken; say(g, `${f.name} pulls themselves together.`, [f], r); }
    }
  }
}
function newRound(g: Ground): void {
  const s = g.s;
  s.round++;
  doses(g);
  arrive(g);
  lieInWait(g);
  relieve(g);
  for (const f of s.fighters) if (f.down) delete f.watch;
  s.queue = s.fighters.filter((f) => !f.down && !unaware(s, f)).sort((a, b) => inOrder(s, a, b)).map((f) => f.id);
  look(g);
}
/** Rounds between the last of one lot being out of it and the next coming in; and the most the next wait. */
const WAVE_AFTER = 2, WAVE_BY = 10;
/** The next lot of theirs, if it is time: by their way in, as near it as there is room. */
function arrive(g: Ground): void {
  const s = g.s, w = s.waves?.[0];
  if (!w) return;
  if (!s.fighters.some((f) => f.team === 1 && able(f) && !f.shaken)) s.due = Math.min(s.due ?? Infinity, s.round + (s.round > 1 ? WAVE_AFTER : 0));
  if (s.round < (s.due ?? 0)) return;
  s.waves!.shift(); s.due = s.round + WAVE_BY;
  comeIn(g, w);
}
function comeIn(g: Ground, w: Wave): void {
  const s = g.s, spots = nearestFirst(waysFrom(g.field, s, w.way, { through: true }).cost).filter((i) => !g.field.squares[i]!.thing && !s.fighters.some((f) => !f.down && f.at === i));
  w.fighters.forEach((f, i) => { f.at = spots[i] ?? w.way; f.init = readiness(g, f); s.fighters.push(f); });
  Object.assign(s.aims, w.aims);
  look(g);
}
/** How many of their own they see fallen before they stop coming out to us (house rule 53). */
const DAUNTED = 2;
/**
 * Those defending a place don't run out one by one to where the last of them fell (the user's, 27 December 2026): once two of their
 * own are down where they can see, whoever of them knows of us waits under cover with the ways in in sight, half where what we came for
 * is and the rest where they are. Not once we have it: then they come after it. Animals never do.
 */
function lieInWait(g: Ground): void {
  const { field, s } = g, room = s.goal?.team === 0 ? s.goal.room : undefined;
  if (!s.fallBack || s.helped || s.goal?.held) return;
  if (s.fetch?.by) { delete s.lair; return; }
  const them = s.fighters.filter((f) => f.team === 1 && able(f) && !unaware(s, f) && !isAnimal(f)), fallen = s.fighters.filter((f) => f.team === 1 && f.down && f.down !== "gone");
  if (!s.lair) {
    if (fallen.length < DAUNTED || fallen.filter((x) => them.some((f) => line(field, s, f.at, x.at))).length < DAUNTED) return;
    s.lair = true;
    tellUs(g, "They have stopped coming out.");
  }
  them.filter((f) => ["hunt", "take"].includes(s.aims[f.id]?.kind ?? "hunt")).forEach((f, i) => {
    const here = field.squares[f.at]!.room, inside = !outdoors(field, f.at), to = i % 2 && inside ? here : room ?? (inside ? here : undefined);
    if (to !== undefined) s.aims[f.id] = { kind: "hold", room: to };
  });
}
/** Rounds in a row with nobody attacking anybody before it is a stand-off, and help for them gets there: two minutes (house rule 54). */
export const STAND_OFF = 20;
/** Metres nearer than they have been that count as ground gained. */
const GAIN = 3;
/** Ours still getting on with it are at no stand-off: into a room none of them has been in, or nearer to what they came for, or to the way out once they have it (house rule 54). */
function gained(g: Ground): void {
  const { field, s } = g, had = s.got, to = gotIt(s) ? s.exits[0] : s.goal ? s.fetch?.at ?? field.rooms[s.goal.room]!.squares[0]! : null, rooms = Object.keys(s.been[0]).length;
  const cost = to === null ? null : reachedFrom(field, to), far = !cost ? Infinity : Math.min(Infinity, ...s.fighters.filter((f) => f.team === 0 && able(f)).map((f) => cost.get(under(field, f.at)) ?? Infinity));
  const on = !had || had.to !== to || far <= had.far - GAIN;
  if (had && (on || rooms > had.rooms)) s.struckAt = s.round;
  s.got = { rooms, to, far: on ? far : had.far };
}
/** More of theirs, if they have any to send for and it has come to a stand-off (the user's, 27 December 2026). Then they all come for us. */
function relieve(g: Ground): void {
  const s = g.s, w = s.help;
  if (w) gained(g);
  if (!w || s.round - Math.max(s.struckAt ?? 0, s.struck ?? 0) < STAND_OFF || !s.fighters.some((f) => f.team === 1 && able(f) && !unaware(s, f))) return;
  delete s.help; delete s.lair; s.helped = true; s.struckAt = s.round;
  comeIn(g, w);
  for (const f of s.fighters) if (f.team === 1 && s.aims[f.id]?.kind === "hold" && !s.aims[f.id]!.post) s.aims[f.id] = { kind: "hunt" };
  tellUs(g, `It has gone on too long: ${w.who} of theirs, ${w.fighters.length} strong, has come to help them.`);
}
/** Ours are where they want to be: let them come. */
export function letCome(g: Ground): void {
  const s = g.s;
  if (!s.placing) return;
  delete s.placing; delete s.quiet;
  for (const f of s.fighters) { delete f.drags; if (f.team === 0) s.aims[f.id] = s.ward ? { kind: "hold", room: g.field.squares[f.at]!.room } : ourAim(s); }
  opened(g);
}
/** Six seconds gone by with no turns, after there have been some (quiet.ts creep): what goes by the round goes on. */
export function timePasses(g: Ground): void {
  g.s.struckAt = ++g.s.round;
  doses(g);
  for (const f of g.s.fighters) if (f.team === 0) waking(g, f);
  g.s.clouds = g.s.clouds.filter((c) => c.until > g.s.round);
}
/** Combat drugs taking hold and wearing off. */
function doses(g: Ground): void {
  const s = g.s;
  for (const f of s.fighters) if (f.dosed !== undefined && f.down !== "gone" && f.down !== "dead") {
    if (s.round === f.dosed + DRUG_IN) { f.init += DRUG_INIT; say(g, `${f.name}'s combat drugs take hold.`, [f]); }
    if (s.round === f.dosed + DRUG_IN + DRUG_FOR) { f.init -= DRUG_INIT; f.fatigued = true; say(g, `${f.name}'s combat drugs wear off, and leave them worn out.`, [f]); }
  }
}
/** A side gives in: everyone of it still on their feet. */
export function giveUp(g: Ground, t: Team): void {
  for (const f of g.s.fighters) if (f.team === t && !f.down) { f.down = "yielded"; letGo(g, f); say(g, `${f.name} surrenders.`, [f]); }
  over(g);
}
/** Whether it is over: a side with nobody left in it. */
export function over(g: Ground): boolean {
  const s = g.s, left = ([0, 1] as const).map((t) => s.fighters.some((f) => f.team === t && up(f) && (f.id !== s.ward || !!s.fetch)) || (t === 1 && !!s.waves?.length));
  if (s.over === undefined && s.ward && !s.fetch && fighter(g, s.ward)?.down === "dead") { s.over = 1; s.now = null; }
  if (s.over === undefined && !(left[0] && left[1])) { s.over = left[0] || s.fetch?.out || s.mark?.done ? 0 : left[1] ? 1 : "nobody"; s.now = null; }
  return s.over !== undefined;
}

/** Somebody ready to fight: `chars` unhurt. */
export function newFighter(p: Pick<Fighter, "id" | "name" | "team" | "skills" | "chars" | "kit" | "at"> & Partial<Fighter>): Fighter {
  return { hurt: { STR: 0, DEX: 0, END: 0 }, stun: 0, hand: p.kit.arms.length ? 0 : -1, stance: "standing", nerve: "open", init: 0, reacts: 0, tired: 0, big: false, small: 0, stride: 0, moved: 0, blows: 0, rads: 0, ...p };
}

/**
 * Set down and ready, but not begun: opened() begins it. `quiet`, while one side is still unnoticed.
 */
export function setDown(field: Field, fighters: Fighter[], seed: number, o: Parameters<typeof startFight>[3] = {}): Ground {
  const s: Fight = {
    dice: seed | 0, round: 0, fighters, queue: [], waiting: [], now: null, known: [{}, {}], been: [{}, {}], swept: [{}, {}], unseen: [{}, {}], spotted: [[], []], noise: [[], []], orders: [0, 0], muddle: [0, 0],
    clouds: [], damage: [], log: [], aims: o.aims ?? {}, morale: o.morale ?? [null, null], exits: o.exits ?? [null, null], plans: [null, null], ...(o.goal ? { goal: o.goal } : {}), ...(o.fetch ? { fetch: o.fetch } : {}), open: Object.fromEntries((o.open ?? []).map((d) => [d, true])), locked: Object.fromEntries((o.locked ?? []).map((d) => [d, true])), ...(o.ambush !== undefined ? { ambush: o.ambush } : {}),
  };
  return { field, s };
}
/**
 * Begin: everyone's Initiative (DEX or INT, the better), and for each side not taken unawares one Tactics check, by
 * whoever is best at it, if they are good enough for it to be likelier a help than a harm (Core p73).
 */
export function startFight(field: Field, fighters: Fighter[], seed: number, o: { ambush?: Team; open?: number[]; locked?: number[]; aims?: Record<string, Aim>; goal?: Fight["goal"]; fetch?: Fight["fetch"]; morale?: Fight["morale"]; exits?: Fight["exits"] } = {}): Ground {
  const g = setDown(field, fighters, seed, o);
  opened(g);
  return g;
}
/** Somebody's Initiative rolled. */
const readiness = (g: Ground, f: Fighter): number => check(g.s, f.name, "Initiative", [...(() => { const k = best(f, "DEX", "INT"); return [{ label: k, dm: statDM(f, k) }]; })(), { label: "metabolism", dm: breedOf(f)?.quick ?? 0 }, ...burdens(g, f, false)]).effect + (drugged(g.s, f) ? DRUG_INIT : 0);
/** The first round, everyone's Initiative rolled: both sides ready, or one of them caught unawares. `lead`: whoever strikes first acts first. */
export function opened(g: Ground, lead?: string): void {
  const s = g.s, fighters = s.fighters;
  if (s.round) s.struck = s.round + 1;
  for (const f of fighters) f.init = readiness(g, f);
  for (const t of [0, 1] as const) {
    if (s.ambush === other(t)) continue;
    const mine = fighters.filter((f) => f.team === t && !f.down && !unaware(s, f)), dms = (f: Fighter) => [...skillDMs(f, "Tactics", "military"), ...burdens(g, f, false)], lead = mine.sort((a, b) => totalDM(dms(b)) - totalDM(dms(a)))[0];
    if (!lead || totalDM(dms(lead)) < 2) continue;
    const r = check(s, lead.name, "Tactics", dms(lead));
    for (const f of fighters) if (f.team === t) f.init += r.effect;
    say(g, `${lead.name}'s tactics: ${r.effect >= 0 ? "+" : ""}${r.effect} to everyone's Initiative.`, [lead], r);
  }
  newRound(g);
  if (lead) s.queue = [lead, ...s.queue.filter((x) => x !== lead)];
  next(g);
}
