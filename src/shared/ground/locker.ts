/**
 * The crew's kit and the ship's locker (docs/ground-combat.md, stage 2). What somebody mustered out with or bought is
 * theirs, in their record (benefits.possessions), until they die, when it goes into the locker (funds.ts
 * estateOfTheDead). What the ship owns is counted in `ship.locker`, by item, and each of the crew keeps only a list of what
 * they are to go out with (CrewMember.outfit). Whose each thing is, and whether there is one to be had, is worked out from
 * those when it is asked, so nothing can be lost or doubled: anybody who leaves or dies leaves the ship's things behind. A fight
 * is given its own copy, so whatever is used in one is back when it ends (the user's, 25 December 2026).
 */
import { booked } from "../books";
import { atBaseStation, atStarport, SURPLUS_PRICE } from "../bases";
import { atCorsairBase } from "../corsair";
import { rolesOf, type CrewMember, type Outfit } from "../crew";
import { ownCash } from "../funds";
import type { GameState } from "../game";
import { servicesAt, type Service } from "../honours";
import { charDM, currentPhys, physOf } from "../injury";
import { exiledFrom } from "../ports";
import { SHIP } from "../ship";
import { logged } from "../shiplog";
import { chance, skillNow } from "../skills";
import { worldTL } from "../software";
import { cr } from "../text";
import { dealing } from "../trade/contraband";
import { canTrade } from "../trade/market";
import type { Universe, World } from "../universe";
import { ABOARD_DM, armoury, ARMOURS, bulkDM, ARMOURY_CREW_A_TON, ARMOURY_MARINES_A_TON, armouryStock, armourOf, canCarry, CLOTH, COMBAT_DRUGS, GRAV_BELT, inArmour, loaded, MEDIKIT, weaponOf, WEAPONS, weightOf, type Kit, type Weapon } from "./kit";
import { armyTerms, termsAt } from "./permits";
import { builtIn, hits, pickWorth, sectionOf, skillWith, wears } from "./people";
import { added, ARMS, counted, GUNS, LASER_SIGHT, lockerItem, magOf, NEVER, owned, recordOf, SUPPRESSOR, suppressible, thingCalled, THINGS, type Kind } from "./things";

// ---- What a ship starts with ----

/**
 * A ship's locker as she is delivered. By the Central Supply Catalogue (p10), to keep her licence: an emergency softsuit
 * for each of the crew and a rescue bubble for each passenger, tools, patches, an iris valve opener and a portable airlock, a
 * survival kit for everybody awake and a medikit for every eight. And on top, kit worth a thousandth of what she cost
 * (`budget`, Cr): what High Guard (p3) finds in one, in this order while the money lasts: a cutlass each, a pistol for two in three and a
 * shotgun for the rest with two spare magazines (a laser pistol for the `energy` of them who shoot those better, and from TL8 a stunner for the `unskilled` who shoot nothing: the user's, 27 December 2026), cloth armour,
 * shelters and survival gear, then a vacc suit each, the best there are for as many as it runs to.
 */
export function startingLocker(crew: number, passengers: number, tl: number, budget: number, energy = 0, unskilled = 0): Record<string, number> {
  const out: Record<string, number> = {}, all = crew + passengers, put = (id: string, n: number) => { if (n > 0) out[id] = (out[id] ?? 0) + n; };
  put("emergency-softsuit", crew); put("rescue-bubble", passengers); put(tl >= 10 ? "survival-kit-tl10" : "survival-kit-tl5", all);
  for (const id of ["electronics-toolkit", "mechanical-toolkit", "engineering-toolkit", "bulkhead-patches", "iris-valve-opener", "portable-airlock"]) put(id, 1);
  put(tl >= 10 ? "medikit-tl10" : "medikit-tl8", Math.ceil(all / 8));
  let left = budget;
  const buy = (id: string, n: number) => { const each = lockerItem(id)!.cost, k = Math.min(n, Math.floor(left / each)); if (k > 0) { put(id, k); left -= k * each; } };
  const stunners = tl >= 8 ? Math.min(unskilled, crew) : 0, armed = crew - stunners, shotguns = Math.floor(armed / 3), lasers = tl >= 9 ? Math.min(energy, armed - shotguns) : 0, pistols = armed - shotguns - lasers, stunner = tl >= 12 ? "stunner-tl12" : tl >= 10 ? "stunner-tl10" : "stunner-tl8", laser = tl >= 11 ? "laser-pistol-tl11" : "laser-pistol-tl9";
  buy("cutlass", crew);
  buy("autopistol", pistols); buy(magOf("autopistol"), 2 * pistols); buy("shotgun", shotguns); buy(magOf("shotgun"), 2 * shotguns); buy(laser, lasers); buy(stunner, stunners);
  buy(tl >= 10 ? "cloth-tl10" : tl >= 7 ? "cloth-tl7" : "jack", crew);
  buy("filter-mask", crew); buy("tent-tl7", Math.ceil(crew / 4)); buy("binoculars-tl8", 1); buy("climbing-kit-tl8", 1); buy("geiger-counter-tl10", 1);
  // A suit each comes before a better one for some: the plainest she can carry, then changed for better ones with what is left.
  const suits = ["vacc-suit-tl8", "vacc-suit-tl10", "vacc-suit-tl12"].filter((id) => THINGS.get(id)!.tl <= Math.max(8, tl)).sort((a, b) => lockerItem(a)!.cost - lockerItem(b)!.cost), plain = suits[0]!, finest = suits.at(-1)!;
  buy(plain, crew);
  const more = lockerItem(finest)!.cost - lockerItem(plain)!.cost, better = tl >= 12 && more > 0 ? Math.min(out[plain] ?? 0, Math.floor(left / more)) : 0;
  if (better) { put(finest, better); if (!(out[plain]! -= better)) delete out[plain]; }
  return out;
}
/** Her locker stocked, once in a game: added to whatever has been bought for it already. */
export function stocked(g: GameState, crew: readonly CrewMember[], told: boolean): GameState {
  const living = crew.filter((m) => !m.dead), n = Math.max(living.length, SHIP.crew.reduce((t, c) => t + c.count, 0)), berths = Math.max(0, SHIP.staterooms - Math.ceil(n / (SHIP.doubleOccupancy ? 2 : 1)));
  const energy = living.filter((m) => skillWith(m, "laser-pistol-tl9") > skillWith(m, "autopistol")).length, unskilled = living.filter((m) => skillNow(m, "Gun Combat") < 0).length, budget = Math.round(SHIP.cost * 1000);
  return { ...g, ship: { ...g.ship, locker: added(g.ship.locker, startingLocker(n, berths, SHIP.tl, budget, energy, unskilled)), repaired: [...(g.ship.repaired ?? []), STOCKED],
    ...(told ? { log: logged(g, `The ship's locker has been stocked: what her licence calls for, and ${cr(budget)} of kit for the crew (Admin, Kit).`) } : {}) } };
}
/** In ship.repaired once her locker has been stocked. */
export const STOCKED = "ship's locker stocked";

// ---- Who has what ----

/** Tons of armoury in the ship's design. */
export const armouryTons = (): number => SHIP.armoury;

/** Whose a thing is: their own, the armoury's, or from the ship's locker. */
export type Source = "own" | "armoury" | "locker";
export interface Issued { kit: Kit; /** Where each thing they have came from, by item. */ from: Record<string, Source>; /** Picked for them, not by the player. */ auto: boolean }
export interface Issue {
  of: Map<CrewMember, Issued>;
  /** The ship's things nobody has, by item. */
  free: Record<string, number>;
  /** The armoury's grenades and combat drugs nobody has, by item. */
  stock: Record<string, number>;
  /** Those the player has given nobody: free, or only with somebody they suited, and so there to give or sell. */
  loose: Record<string, number>;
}

/** The basic arms and armour anybody an armoury serves can have, without number; and a marine's rifle (High Guard p58). */
const common = (tl: number, marine: boolean): string[] => { const a = armoury(tl); return [...a.arms.map((x) => x.weapon), a.armour, ...(marine && a.rifle ? [a.rifle] : [])]; };
/** What each of those an armoury of so many tons serves can have from it: the marines first, five to a ton, then the rest, 25 to a ton (High Guard p59). */
export function served(living: readonly CrewMember[], tl: number, tons: number): Map<CrewMember, string[]> {
  const out = new Map<CrewMember, string[]>(), marine = (m: CrewMember) => rolesOf(m).includes("marine");
  let left = tons;
  for (const m of [...living.filter(marine), ...living.filter((x) => !marine(x))]) {
    const room = 1 / (marine(m) ? ARMOURY_MARINES_A_TON : ARMOURY_CREW_A_TON);
    if (left < room - 1e-9) continue;
    left -= room; out.set(m, common(tl, marine(m)));
  }
  return out;
}
/** Spare magazines that come with a gun that is their own or the armoury's; one from the locker comes with the one in it. */
const SPARES = 2;
const STUN = "stun-grenade";

/** The best somebody could go out with, of what `has` says is there: a gun and something for close work by how they use each and what it does, and the best armour they are trained to wear, a sealed suit before any where there is no air. `also` is what else they are to carry. */
function best(m: CrewMember, mine: readonly string[], has: (id: string) => boolean, also: Pick<Kit, "medikit" | "grenades">, airless: boolean, aboard: boolean): Outfit {
  // The best by `v`, their own before the like of it.
  const pick = (ids: readonly string[], v: (id: string) => number, own = 0.1) => ids.filter(has).map((id) => ({ id, v: v(id) + (mine.includes(id) ? own : 0) })).sort((a, b) => b.v - a.v)[0]?.id;
  // In the open, fifty metres away: long range, extreme range, and past what it can reach at all, which is still better than nothing (Core p75).
  const where = (w: Weapon): number => (aboard ? ABOARD_DM[w.bulk] : !w.range || w.range >= 50 ? 0 : w.range >= 25 ? -2 : w.range >= 12.5 ? -4 : -6);
  // Each DM is worth a die, as a level of skill is: aboard a ship, for a gun awkward in a corridor (High Guard p131); anywhere else, for one past its range at fifty metres (Core p75).
  const worth = (id: string) => { const w = weaponOf(id); return skillWith(m, id) * 3.5 + hits(id) + (w.traits.auto ?? 0) + (w.traits.ap ?? 0) / 2 + 3.5 * where(w) + 3.5 * bulkDM(w, inArmour(currentPhys(m), armour).STR); };
  // Which gun: the chance of a hit, at ten metres aboard and fifty in the open (short range for a longer gun, Core p75), by what gets through, against somebody with no armour and somebody in cloth; between two they can hardly hit with, by `worth`.
  const shot = (id: string) => {
    const w = weaponOf(id), p = inArmour(currentPhys(m), armour), each = hits(id) + (w.traits.auto ?? 0), past = Math.max(0, CLOTH * (w.pellets ? 2 : 1) - (w.traits.ap ?? 0));
    return chance(skillWith(m, id) + charDM(p.DEX) + where(w) + (w.range >= 4 * (aboard ? 10 : 50) ? 1 : 0) + (aboard ? armourOf(armour)?.cramped ?? 0 : 0) + bulkDM(w, p.STR), 8) * (each + Math.max(0, each - past)) + worth(id) / 1000;
  };
  // A better blade isn't drawn before the gun for what it is made of, only for how well they use it; and in the open, anybody who can shoot has the gun in hand.
  const first = (id: string) => (weaponOf(id).range ? worth(id) + (!aboard && skillWith(m, id) >= 0 ? 100 : 0) : Math.min(worth(id), skillWith(m, id) * 3.5 + hits("broadsword")));
  const of = (...k: Kind[]) => [...THINGS.values()].filter((t) => k.includes(t.kind)).map((t) => t.id), suits = of("armour").filter((id) => wears(m, id)), armour = (airless ? pick(suits.filter((id) => armourOf(id)!.sealed), (id) => armourOf(id)!.protection) : undefined) ?? pick(suits, (id) => armourOf(id)!.protection), claws = builtIn(m, armour), blade = pick(of("blades").filter((id) => skillWith(m, id) >= 0 && (!claws || worth(id) > worth(claws))), worth);
  // Nobody takes a blade that is no better than their own claws.
  // Blades and clubs only for those trained with them (the user's, 27 December 2026); somebody trained with no gun has a stunner, or none: nothing that could kill a friend. Those who can shoot leave the stunners to them.
  const gun = pick(of(...GUNS).filter((id) => skillWith(m, id) >= 0 && !weaponOf(id).traits.stun), shot, 0.0001) ?? pick(of("small").filter((id) => weaponOf(id).traits.stun), shot, 0.0001);
  const both = [gun, blade].filter((x): x is string => !!x).sort((a, b) => first(b) - first(a) || (weaponOf(b).range ? 1 : -1));
  // Nobody is sent out overloaded for the sake of a second weapon, or of the first if the other would do; nor of a stun grenade.
  const own = counted(mine.filter((id) => weaponOf(id).thrown)), fits = (ids: readonly string[], grenades: Record<string, number>) => weightOf({ ...also, ...(armour ? { armour } : {}), arms: ids.map(loaded), spare: {}, grenades }) <= canCarry(inArmour(physOf(m), armour), m);
  const arms = fits(both, own) ? both : both.filter((id) => fits([id], own)).concat(both).slice(0, 1), more = { ...also.grenades, ...own }, grenades = fits(arms, more) ? more : own;
  return { ...(armour ? { armour } : {}), ...(also.medikit ? { medikit: also.medikit } : {}), arms, sights: arms.filter((id) => weaponOf(id).range > 0), quiet: arms.filter(suppressible), spare: Object.fromEntries(arms.map((id) => [id, mine.includes(id) ? mine.filter((x) => x === magOf(id)).length : SPARES])), grenades };
}

/**
 * What each of the crew has. The player's choices first, in the crew's order, each thing taken from their own, then the
 * armoury, then the ship's locker; one that is no longer to be had (sold, or given to somebody earlier) is left out. Then
 * the best of the rest to everybody else, by section and the best fighters first (people.ts pickWorth), those `going` before the others, and a medikit to
 * those going with Medic 1 or better, or the best medic of them if none has. `airless`: there is nothing to breathe where they are going.
 * `aboard`: the fight is aboard a ship or a station, so the guns are chosen for its corridors, not for the open (the user's, 27 December 2026).
 * Heavy weapons are only ever the player's to give (theirs too).
 */
export function issue(locker: Readonly<Record<string, number>> | undefined, crew: readonly CrewMember[], tl = SHIP.tl, tons = armouryTons(), going?: readonly CrewMember[], airless = false, aboard = false): Issue {
  const free: Record<string, number> = { ...locker }, of = new Map<CrewMember, Issued>(), living = crew.filter((m) => !m.dead), basic = served(living, tl, tons), stock = armouryStock(tl, tons), party = going ?? living;
  const give = (m: CrewMember, o: Outfit, auto: boolean) => {
    const mine = owned(m), kit: Kit = { arms: [], spare: {}, grenades: {} }, from: Record<string, Source> = {};
    const take = (id: string): boolean => {
      const k = mine.indexOf(id);
      if (k >= 0) { mine.splice(k, 1); from[id] = "own"; return true; }
      if (basic.get(m)?.includes(id)) { from[id] = "armoury"; return true; }
      if ((stock[id] ?? 0) > 0) { stock[id]!--; from[id] = "armoury"; return true; }
      if ((free[id] ?? 0) > 0) { free[id]!--; from[id] = "locker"; return true; }
      return false;
    };
    if (o.armour && ARMOURS.has(o.armour) && take(o.armour)) kit.armour = o.armour;
    for (const id of o.arms) if (WEAPONS.has(id) && take(id)) {
      const w = weaponOf(id), sight = o.sights?.includes(id) && w.range > 0 && take(LASER_SIGHT), hush = o.quiet?.includes(id) && suppressible(id) && take(SUPPRESSOR);
      let n = from[id] === "locker" || !w.magazine ? 0 : SPARES;
      for (let k = auto && from[id] === "armoury" ? 0 : o.spare?.[id] ?? 0; k > 0 && w.magazine && take(magOf(id)); k--) n++;
      kit.arms.push({ ...loaded(id), ...(sight ? { sight: true as const } : {}), ...(hush ? { quiet: true as const } : {}) });
      if (n) kit.spare[id] = n;
    }
    for (const [id, n] of Object.entries(o.grenades ?? {})) for (let k = 0; k < n; k++) if (weaponOf(id).thrown && take(id)) kit.grenades[id] = (kit.grenades[id] ?? 0) + 1;
    if (o.medikit && o.medikit in MEDIKIT && take(o.medikit)) kit.medikit = o.medikit;
    if (o.drugs && take(COMBAT_DRUGS)) kit.drugs = true;
    if (o.belt && take(GRAV_BELT)) kit.belt = true;
    of.set(m, { kit, from, auto });
  };
  for (const m of living) if (m.outfit) give(m, m.outfit, false);
  // Somebody away with a prize takes what the rest have left.
  const loose = { ...free }, value = new Map(living.map((m) => [m, pickWorth(m) + (party.includes(m) ? 1000 : 0) - (m.away ? 5000 : 0)]));
  // A medikit put by for everybody with Medic 1 or better, the best medics first (the user's, 27 December 2026); with nobody that good, for the best there is. First of all, so that they are armed to carry it.
  const medics = party.filter((m) => !m.dead && !m.outfit).sort((a, b) => skillNow(b, "Medic") - skillNow(a, "Medic")), some = party.some((m) => of.get(m)?.kit.medikit), packs = new Map<CrewMember, string>();
  for (const [i, medic] of medics.entries()) {
    if (skillNow(medic, "Medic") < 1 && (some || i)) break;
    const mine = owned(medic), pack = Object.keys(MEDIKIT).filter((id) => mine.includes(id) || (free[id] ?? 0) > 0).sort((a, b) => MEDIKIT[b]! - MEDIKIT[a]!)[0];
    if (!pack) continue;
    packs.set(medic, pack);
    if (!mine.includes(pack)) free[pack]!--;
  }
  for (const m of living.filter((x) => !x.outfit).sort((a, b) => value.get(b)! - value.get(a)!)) {
    const mine = owned(m), pack = packs.get(m);
    if (pack && !mine.includes(pack)) free[pack]!++;
    // A stun grenade each from the armoury, while they last; its frag grenades and its drugs are for the player to give.
    give(m, best(m, mine, (id) => mine.includes(id) || !!basic.get(m)?.includes(id) || (free[id] ?? 0) > 0, { ...(pack ? { medikit: pack } : {}), grenades: (stock[STUN] ?? 0) > 0 && basic.has(m) ? { [STUN]: 1 } : {} }, airless && party.includes(m), aboard), true);
  }
  // Grav belts to those left to be fitted out who can fly one and carry it, by section and the best at it first, their own or the locker's.
  for (const m of party.filter((x) => of.get(x)?.auto && skillNow(x, "Flyer", "grav") >= 0).sort((a, b) => sectionOf(a) - sectionOf(b) || skillNow(b, "Flyer", "grav") - skillNow(a, "Flyer", "grav"))) {
    const x = of.get(m)!, own = owned(m).includes(GRAV_BELT);
    if ((!own && !(free[GRAV_BELT] ?? 0)) || weightOf({ ...x.kit, belt: true }) > canCarry(inArmour(physOf(m), x.kit.armour), m)) continue;
    x.kit.belt = true; x.from[GRAV_BELT] = own ? "own" : "locker";
    if (!own) free[GRAV_BELT]!--;
  }
  return { of, free, stock, loose };
}

/** How many more of a thing of the ship's could be given to somebody by hand: those in the locker, and those only shared out to others, who then have the next best. */
export function givable(iss: Issue, m: CrewMember, id: string): number {
  const x = iss.of.get(m)!, n = carried(x)[id] ?? 0;
  // What they were themselves shared out is theirs already.
  return (iss.loose[id] ?? 0) - (x.auto && x.from[id] === "locker" ? n - Math.min(n, owned(m).filter((y) => y === id).length) : 0);
}
/** A choice with one more thing in it: armour or a medikit in place of any they have, and anything else besides. */
export function withOne(o: Outfit, id: string): Outfit {
  return ARMOURS.has(id) ? { ...o, armour: id } : id in MEDIKIT ? { ...o, medikit: id } : id === GRAV_BELT ? { ...o, belt: true } : id === COMBAT_DRUGS ? { ...o, drugs: true }
    : weaponOf(id).thrown ? { ...o, grenades: added(o.grenades ?? {}, { [id]: 1 }) } : { ...o, arms: [...o.arms, id] };
}
/** Who would lose a thing that was only shared out to them if it were given to `m`, if anybody would: found by sharing out `again` with it given. */
export function loserOf(iss: Issue, crew: readonly CrewMember[], m: CrewMember, id: string, again: (crew: readonly CrewMember[]) => Issue): CrewMember | undefined {
  const to = crew.map((y) => (y === m ? { ...y, outfit: withOne(outfitOf(iss.of.get(m)!), id) } : y)), then = again(to), has = (x: Issued | undefined) => (x ? carried(x)[id] ?? 0 : 0);
  return crew.find((y) => y !== m && has(iss.of.get(y)) > has(then.of.get(y)));
}

/** The player's choice as it stands, to change: what they have now, whoever picked it. */
export function outfitOf(x: Issued): Outfit {
  const { kit } = x, sights = kit.arms.filter((c) => c.sight).map((c) => c.weapon), quiet = kit.arms.filter((c) => c.quiet).map((c) => c.weapon);
  const spare = Object.fromEntries(Object.entries(kit.spare).map(([id, n]) => [id, n - (x.from[id] === "locker" ? 0 : SPARES)] as const).filter(([, n]) => n > 0));
  return { ...(kit.armour ? { armour: kit.armour } : {}), arms: kit.arms.map((c) => c.weapon), ...(sights.length ? { sights } : {}), ...(quiet.length ? { quiet } : {}), ...(Object.keys(spare).length ? { spare } : {}), ...(Object.keys(kit.grenades).length ? { grenades: { ...kit.grenades } } : {}), ...(kit.medikit ? { medikit: kit.medikit } : {}), ...(kit.drugs ? { drugs: true as const } : {}), ...(kit.belt ? { belt: true as const } : {}) };
}
/** How many of each thing somebody goes out with, by item, but for the magazines that come with a gun. */
export function carried(x: Issued): Record<string, number> {
  const o = outfitOf(x);
  return added(counted([o.armour, ...o.arms, ...(o.sights ?? []).map(() => LASER_SIGHT), ...(o.quiet ?? []).map(() => SUPPRESSOR), o.medikit, o.drugs && COMBAT_DRUGS, o.belt && GRAV_BELT].filter((id): id is string => !!id)),
    added(Object.fromEntries(Object.entries(o.spare ?? {}).map(([id, n]) => [magOf(id), n])), o.grenades ?? {}));
}

// ---- Buying and selling ----

export interface Shop { /** Why nothing is for sale here, or null. */ why: string | null; name: string; tl: number; law: number; /** A black market open to us, which sells what is banned. */ black: boolean; base: boolean;
  /** The service whose good word sets the Tech and Law Levels (permits.ts), and what the world's own are. */ by?: Service; own?: { tl: number; law: number };
  /** At a starport that sells more than its world makes: the best the world does make, over which goods are brought in (importedAt). */ makes?: number;
  /** An army base here with its surplus open to us (permits.ts): up to what Tech and Law Levels. */ army?: { tl: number; law: number } }
/** What an army base asks for surplus arms and armour, times the price: as a naval base does for ships' weapons (bases.ts). */
export const ARMY_PRICE = SURPLUS_PRICE;
const SURPLUS: ReadonlySet<string> = new Set([...THINGS.values()].filter((t) => ARMS.includes(t.kind) || t.kind === "grenades" || t.kind === "armour").map((t) => t.id));
/** Whether a thing is among an army base's surplus: arms and armour, up to what it is supplied at and may let go. */
export function armySells(s: Shop, id: string): boolean { const t = lockerItem(id)!; return !!s.army && !s.why && SURPLUS.has(id) && t.tl <= s.army.tl && t.ban > s.army.law; }
/** What the black market asks for a banned thing, times its price (house rule: the book prices contraband by the ton, not by the piece). */
export const BLACK_PRICE = 2;
/**
 * What a starport asks for a thing its world can't make, times its price: double, or triple from three Tech Levels up (the
 * user's, 26 December 2026). The books price no imports; this is what the Central Supply Catalogue (p4) has a buyer pay to
 * make up for its Availability DMs, -1 over the world's Tech Level and more from three over. 1 for anything made there.
 */
export function importedAt(s: Shop, id: string): number {
  const over = s.makes === undefined ? 0 : lockerItem(id)!.tl - s.makes;
  return over <= 0 ? 1 : over < 3 ? 2 : 3;
}

/**
 * Whether arms can be had where the ship is: at a starport's shops, a corsair base's, which has no law, or a naval or
 * scout base's where its service knows us. `u`: the charts, for what our standing with the services is worth.
 */
export function shopAt(g: GameState, w: World | null, u: Universe | null = null, crew: readonly CrewMember[] = []): Shop {
  const base = atCorsairBase(g), terms = w && u && !base ? termsAt(g, u, w) : null, station = atBaseStation(g.ship.loc) ? g.ship.loc.body : null;
  if (w && station && terms?.base) return { why: null, name: `The ${station} base`, tl: terms.tl, law: terms.law, black: false, base: false, by: terms.by, own: { tl: worldTL(w.uwp), law: w.profile.law } };
  if (!w || (!base && !atStarport(g.ship.loc)) || (!base && !canTrade(w))) return { why: station ? `The base sells arms only to those in good standing with the ${(w && u ? servicesAt(g, u, w, station) : [station]).map((s) => (s === "naval" ? "Navy" : "Scouts")).join(" or the ")}: ten jobs done for one of their contacts, or twenty among them all. Otherwise dock at the highport or land at the starport.` : "Only at a starport, docked or landed, or at a corsair base.", name: w?.name ?? "", tl: 0, law: 0, black: false, base };
  const army = u && !base ? armyTerms(g, u, w, crew) : null;
  const out = { why: null, name: base ? "The corsair base" : w.name, tl: terms?.tl ?? worldTL(w.uwp), law: base ? 0 : terms?.law ?? w.profile.law, black: !base && dealing(g, w), base, ...(terms ? { by: terms.by, own: { tl: worldTL(w.uwp), law: w.profile.law }, makes: worldTL(w.uwp) } : {}), ...(army ? { army } : {}) };
  return !base && exiledFrom(g, w) ? { ...out, why: `Exiled from ${w.name}.` } : out;
}
/** Whether a thing is banned at a shop's world. */
export const bannedAt = (s: Shop, id: string): boolean => (lockerItem(id)?.ban ?? NEVER) <= s.law;
/** The price of one here, and why it can't be bought. */
export function priceAt(s: Shop, id: string): { cost: number; why: string | null } {
  const t = lockerItem(id)!, banned = bannedAt(s, id);
  if (armySells(s, id)) return { cost: Math.round(t.cost * ARMY_PRICE), why: null };
  return { cost: Math.round(t.cost * (banned ? BLACK_PRICE : 1) * importedAt(s, id)), why: s.why ?? (t.tl > s.tl ? `Made at TL${t.tl}; ${s.name} is TL${s.tl}` : banned && !s.black ? `Banned at Law Level ${t.ban} and up: only a black market here would sell it` : null) };
}
/** Where it came from, for the log. */
const fromWhom = (s: Shop, id: string): string => (armySells(s, id) ? " from army surplus" : bannedAt(s, id) ? " on the black market" : "");
/** Buy some for the ship's locker. */
export function buyKit(g: GameState, s: Shop, id: string, n = 1): GameState | string {
  if (!lockerItem(id) || !(n >= 1)) return "That isn't sold.";
  const p = priceAt(s, id), cost = p.cost * n;
  if (p.why) return `${p.why}.`;
  if (cost > g.ship.credits) return `That is ${cr(cost)}, and the account holds ${cr(g.ship.credits)}.`;
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - cost, books: booked(g.ship, "arms", -cost), locker: { ...g.ship.locker, [id]: (g.ship.locker?.[id] ?? 0) + n },
    log: logged(g, `Bought ${n > 1 ? `${n} × ` : ""}${lockerItem(id)!.name} for the ship's locker${fromWhom(s, id)}: ${cr(cost)}.`) } };
}
/** What one of the ship's fetches: half its price (Core p97). A banned thing only goes to a black market. */
export const saleAt = (s: Shop, id: string): { each: number; why: string | null } => ({ each: Math.floor(lockerItem(id)!.cost / 2), why: s.why ?? (bannedAt(s, id) && !s.black ? "Banned here: only a black market would take it" : null) });
/** Sell some of the ship's things that the player has given nobody. */
export function sellKit(g: GameState, s: Shop, crew: readonly CrewMember[], id: string, n = 1): GameState | string {
  if (!lockerItem(id) || n < 1 || (issue(g.ship.locker, crew).loose[id] ?? 0) < n) return "Every one is in somebody's kit: take it back from them first.";
  const p = saleAt(s, id), got = p.each * n;
  if (p.why) return `${p.why}.`;
  const { [id]: all, ...rest } = g.ship.locker!, left = all! - n;
  return { ...g, ship: { ...g.ship, credits: g.ship.credits + got, books: booked(g.ship, "arms", got), locker: left ? { ...rest, [id]: left } : rest, log: logged(g, `Sold ${n > 1 ? `${n} × ` : ""}${lockerItem(id)!.name} from the ship's locker: ${cr(got)}.`) } };
}

/** Their record with things and cash changed. */
const withOwn = (crew: readonly CrewMember[], m: CrewMember, possessions: string[], cash: number): CrewMember[] => crew.map((x) => (x === m ? { ...m, benefits: { ...m.benefits, possessions, cash } } : x));
/** Somebody buys for themselves, out of their own cash: theirs to keep (the user's, 25 December 2026), until they die. */
export function buyOwn(g: GameState, crew: readonly CrewMember[], m: CrewMember, s: Shop, id: string, n = 1): { g: GameState; crew: CrewMember[] } | string {
  if (!lockerItem(id) || !(n >= 1) || m.dead || !m.benefits) return "That isn't sold.";
  const p = priceAt(s, id), cost = p.cost * n, has = ownCash(g, m);
  if (p.why) return `${p.why}.`;
  if (cost > has) return `That is ${cr(cost)}, and ${m.name} has ${cr(has)} of their own.`;
  return { crew: withOwn(crew, m, [...m.benefits.possessions, ...Array.from({ length: n }, () => recordOf(id))], m.benefits.cash - cost),
    g: { ...g, ship: { ...g.ship, log: logged(g, `${m.name} bought ${n > 1 ? `${n} × ` : ""}${lockerItem(id)!.name} with their own money${fromWhom(s, id)}: ${cr(cost)}.`) } } };
}
/** Somebody sells one of their own things, for half its price, into their own cash. */
export function sellOwn(g: GameState, crew: readonly CrewMember[], m: CrewMember, s: Shop, id: string): { g: GameState; crew: CrewMember[] } | string {
  const k = m.benefits?.possessions.findIndex((x) => thingCalled(x) === id) ?? -1, p = saleAt(s, id);
  if (k < 0) return "They haven't one.";
  if (p.why) return `${p.why}.`;
  return { crew: withOwn(crew, m, m.benefits.possessions.filter((_, i) => i !== k), m.benefits.cash + p.each), g: { ...g, ship: { ...g.ship, log: logged(g, `${m.name} sold their ${lockerItem(id)!.name}: ${cr(p.each)}.`) } } };
}
