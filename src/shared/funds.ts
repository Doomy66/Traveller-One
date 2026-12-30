/**
 * The crew's mustering-out benefits pooled into the ship.
 *
 * Pooled credits: the ship's account is a pot held in units. A crew member's
 * mustering-out cash buys units at what a unit is worth when they join (the
 * account divided by the units); the ship's own funds hold the units the
 * account started with. When they leave they cash their units in at what a
 * unit is worth then, so they take their share of any profit or loss with
 * them.
 *
 * Pooled ship shares count towards the ship (against its mortgage, once it
 * has one) while their owner is aboard, and go with them when they leave.
 *
 * Pooled ship shares are spent on the ship once it is paid for: they are its
 * value now (ship.spentShares), so they can't count against another ship while
 * the crew have it. They never turn into money (Core p47; the user's, 29
 * December 2026): traded in, sold or repossessed, the ship brings in only what
 * she fetches over their worth (mortgage.ts sharesIn), and they go back to their
 * owners to count against another (sharesBack).
 *
 * Once the mortgage is paid off, the shares spent on it are their owners' stake in the ship (ship.paidShares):
 * leaving, they take its worth from the account, Cr1,000,000 a share (house rule), or as much as the account holds.
 *
 * Turning a setting off cashes everyone out; turning it on buys them in, the
 * same as leaving and joining.
 */
import { andList, possessive, cr, plural } from "./text";
import { logWith } from "./logarchive";
import { type GameState } from "./game";
import type { ShipState } from "./shipstate";
import { shareCount, type CrewMember } from "./crew";
import { readSettings } from "./settings";
import { laidUp, loanParked } from "./laidup";
import { logged, logDate } from "./shiplog";
import { booked } from "./books";
import { added, counted, listed, owned } from "./ground/things";

/** What a ship share is worth against the price, Cr. */
export const SHARE_CR = 1_000_000;

/** A crew member's holding in the ship. */
export interface Holding {
  /** Units of the pot. */
  units: number;
  /** What they paid in, Cr. */
  paidIn: number;
  /** Ship shares pooled. */
  shares: number;
  /** How many of them came out of a ship we had before: they go on to the next, whether or not shares are pooled now. */
  carried?: number;
  /** They joined with no cash to pool: what they put by from their pay since stays theirs, as it does for the rest. */
  noCash?: true;
}

/** Who a crew member is, for their holding: the person, whatever post they hold. */
export function memberKey(m: CrewMember): string {
  return `${m.name}|${m.upp}|${m.age}`;
}

/**
 * A member's holding, shares spent and stake moved from who they were to who they are now (memberKey), when their
 * record is updated from a file and their UPP or age changed (crew.ts updatedFrom).
 */
export function rekeyMember(g: GameState, from: string, to: string): GameState {
  if (from === to) return g;
  const move = <T>(r: Record<string, T> | undefined): Record<string, T> | undefined => {
    if (!r || !(from in r)) return r;
    const { [from]: v, ...rest } = r;
    return { ...rest, [to]: v as T };
  };
  const ship = { ...g.ship };
  const pooled = move(ship.pooled), spent = move(ship.spentShares), paid = move(ship.paidShares);
  if (pooled) ship.pooled = pooled;
  if (spent) ship.spentShares = spent;
  if (paid) ship.paidShares = paid;
  // Their stakes in ships laid up too (fleet.ts): missed before, so a member whose UPP or age changed (a term aboard,
  // an edit in Char-Gen) looked to have left and was paid out for them (found 12 December 2026).
  const laid = laidUp(g.ship);
  if (laid.some((p) => p.vessel.paidShares && from in p.vessel.paidShares)) {
    ship.laidUp = laid.map((p) => (p.vessel.paidShares && from in p.vessel.paidShares ? { ...p, vessel: { ...p.vessel, paidShares: move(p.vessel.paidShares) } } : p));
  }
  return { ...g, ship };
}

/** All the units: the ship's own and the crew's. */
function totalUnits(g: GameState): number {
  const crew = Object.values(g.ship.pooled ?? {}).reduce((s, h) => s + h.units, 0);
  return (g.ship.fundUnits ?? 0) + crew;
}

/** What a unit of the pot is worth now, Cr. */
export function unitValue(g: GameState): number {
  const n = totalUnits(g);
  return n > 0 ? Math.max(0, g.ship.credits) / n : 1;
}

/** A member's holding, if they have one. */
export function holdingOf(g: GameState, m: CrewMember): Holding | undefined {
  return g.ship.pooled?.[memberKey(m)];
}

/** What somebody has to spend: their own cash, less what of it is in the ship's account (pooled credits). */
export function ownCash(g: GameState, m: CrewMember): number {
  const h = holdingOf(g, m);
  return Math.max(0, (m.benefits?.cash ?? 0) - (h?.units ? h.paidIn : 0));
}

/**
 * Somebody's cash come down to `cash` by the `spent` they spent elsewhere (Edit in Char-Gen, which shows them all of it):
 * what that was over their own comes out of their part of the ship's account. And what cash that leaves them: none, once
 * their part is all gone, though it said more (it is worth less now than they paid in).
 */
export function drawnOut(g: GameState, key: string, cash: number, spent: number): { g: GameState; cash: number } {
  const h = g.ship.pooled?.[key];
  const over = h?.units ? Math.min(spent, h.paidIn - cash) : 0;
  if (!h || over <= 0) return { g, cash };
  const value = unitValue(g), all = Math.round(h.units * value), took = Math.min(over, all);
  if (took <= 0) return { g, cash };
  const units = took < all ? h.units - took / value : 0;
  return { cash: units ? cash : 0, g: { ...g, ship: { ...g.ship, credits: g.ship.credits - took, books: booked(g.ship, "crew", -took),
    pooled: { ...g.ship.pooled, [key]: units ? { ...h, units, paidIn: h.paidIn - over } : { units: 0, paidIn: 0, shares: h.shares, noCash: true as const } },
    log: logged(g, `${key.split("|")[0]} took ${cr(took)} of their part of the ship's account, to spend.`) } } };
}

/** What a holding would cash in for now, Cr. */
export function worth(g: GameState, h: Holding | undefined): number {
  return h ? Math.round(h.units * unitValue(g)) : 0;
}

/** A crew member's ship shares, less any spent on a ship (pooled into it when it was paid off). */
export function sharesLeft(g: GameState, m: CrewMember): number {
  return Math.max(0, shareCount(m) - (g.ship.spentShares?.[memberKey(m)] ?? 0));
}

/** The game as it would be with every living crew member's ship shares pooled into the ship: to show what that does before it is done (Settings). */
export function withSharesPooled(g: GameState, crew: readonly CrewMember[]): GameState {
  const pooled = { ...(g.ship.pooled ?? {}) };
  for (const m of crew) if (!m.dead && sharesLeft(g, m) > 0) pooled[memberKey(m)] = { ...(pooled[memberKey(m)] ?? { units: 0, paidIn: 0 }), shares: sharesLeft(g, m) };
  return { ...g, ship: { ...g.ship, pooled } };
}

/**
 * Spend the pooled ship shares on the ship: it is paid off. They become their
 * owners' stake in the ship, paid out when they leave (syncPooled); shares not
 * pooled are kept, and so is the cash pooled.
 */
export function spendShares(g: GameState): { state: GameState; spent: number } {
  const spentShares = { ...(g.ship.spentShares ?? {}) }, paidShares = { ...(g.ship.paidShares ?? {}) };
  const pooled: Record<string, Holding> = {};
  let spent = 0;
  for (const [key, h] of Object.entries(g.ship.pooled ?? {})) {
    if (h.shares > 0) {
      spentShares[key] = (spentShares[key] ?? 0) + h.shares; spent += h.shares;
      paidShares[key] = (paidShares[key] ?? 0) + h.shares;
    }
    // Someone who had nothing to pay in stays marked so (noCash), or what they put by since would be paid in.
    if (h.units || h.noCash) { const { carried: _c, ...left } = h; pooled[key] = { ...left, shares: 0 }; }
  }
  return spent ? { state: { ...g, ship: { ...g.ship, pooled, spentShares, paidShares } }, spent } : { state: g, spent: 0 };
}

/** How many shares a set of stakes (paidShares) comes to. */
export const stakesIn = (stakes: Record<string, number> | undefined): number => Object.values(stakes ?? {}).reduce((s, n) => s + n, 0);

/** Stakes in a paid-off ship that is gone, back with their owners as ship shares, and pooled again (those stay in though pooling is off: Holding.carried). */
export function sharesBack(ship: ShipState, stakes: Record<string, number> | undefined): Pick<ShipState, "spentShares" | "pooled"> {
  const spentShares = { ...(ship.spentShares ?? {}) }, pooled = { ...(ship.pooled ?? {}) };
  for (const [k, n] of Object.entries(stakes ?? {})) {
    if (!n) continue;
    spentShares[k] = Math.max(0, (spentShares[k] ?? 0) - n);
    const h = pooled[k] ?? { units: 0, paidIn: 0, shares: 0 };
    pooled[k] = { ...h, shares: h.shares + n, carried: (h.carried ?? 0) + n };
  }
  return { spentShares, pooled };
}

/** A crew member's stake in the paid-off ship (ship.paidShares), and in those laid up (fleet.ts), in shares: 0 with none. */
export function stakeOf(g: GameState, m: CrewMember): number {
  const k = memberKey(m);
  return (g.ship.paidShares?.[k] ?? 0) + laidUp(g.ship).reduce((s, p) => s + (p.vessel.paidShares?.[k] ?? 0), 0);
}

/** Two sets of stakes (paidShares) added together. */
export function addStakes(a: Record<string, number> | undefined, b: Record<string, number> | undefined): Record<string, number> {
  const out = { ...(a ?? {}) };
  for (const [k, n] of Object.entries(b ?? {})) out[k] = (out[k] ?? 0) + n;
  return out;
}

/** The stakes in `after` over those in `before`. */
export function stakesAdded(before: Record<string, number> | undefined, after: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(after ?? {})) { const d = n - (before?.[k] ?? 0); if (d > 0) out[k] = d; }
  return out;
}

/**
 * Whether a crew member can leave the ship (the user's rule, 22 November 2026): anyone can, but a stakeholder in the
 * paid-off ship is paid out Cr1,000,000 a share as they go, and can't go until the account holds it. `owed` is what
 * others leaving at the same time take first. Their pooled credits come out of the same account (syncPooled).
 */
export function canLeave(g: GameState, m: CrewMember, owed = 0): boolean {
  return !stakeOf(g, m) || takesAlong(g, m) <= Math.max(0, g.ship.credits) - owed;
}
/** What somebody leaving takes from the account: their stake in the ship paid off, and their part of the pot. */
export const takesAlong = (g: GameState, m: CrewMember): number => stakeOf(g, m) * SHARE_CR + worth(g, holdingOf(g, m));

/**
 * Someone killed (the user's rules, 22 November 2026). Their ship shares: before the ship is paid off, those pooled
 * into it go to the additional shares of the ship carrying the loan, so the loan stays where it was (shares never
 * pooled weren't counting, and stay out of it); once it is paid off (`paidOff`), they simply go, the stake in it
 * with no one to pay it to, and the shares counted drop by theirs. Their pooled credits stay in the account as the
 * ship's own (their units become the ship's), so no one takes them out. No one is paid out for either. Arms, armour and
 * gear of their own go into the ship's locker (the user's, 25 December 2026).
 */
export function estateOfTheDead(g: GameState, dead: readonly CrewMember[], paidOff: boolean): GameState {
  if (!dead.length) return g;
  const paidShares = { ...(g.ship.paidShares ?? {}) }, pooled = { ...(g.ship.pooled ?? {}) };
  const laid = laidUp(g.ship), laidStakes = laid.map((p) => ({ ...(p.vessel.paidShares ?? {}) }));
  const things = counted(dead.flatMap(owned));
  let moved = 0, lapsed = 0, units = 0, kept = 0;
  for (const m of dead) {
    const key = memberKey(m), h = pooled[key];
    // Only the shares pooled into the ship were counting against the loan: those are what keep it where it was.
    // Shares never pooled (pooling off) weren't counting, so moving them would cut the loan.
    if (!paidOff) moved += h?.shares ?? 0;
    else lapsed += paidShares[key] ?? 0;
    // A stake in a laid-up ship (fleet.ts) lapses the same way.
    for (const st of laidStakes) { lapsed += st[key] ?? 0; delete st[key]; }
    delete paidShares[key];
    if (h) { units += h.units; kept += worth(g, h); delete pooled[key]; }
  }
  // The additional shares go to the ship carrying the loan: a laid-up one when she does (pooledShares, fleet.ts).
  const p = loanParked(g.ship), onParked = !!p;
  const names = andList(dead.map((m) => m.name));
  const lines = [
    ...(moved ? [`${logDate(g)} ${possessive(names)} ${plural(moved, "pooled ship share")} went to ${onParked ? `the ${p!.type} laid up` : "the ship"}'s additional shares.`] : []),
    ...(lapsed ? [`${logDate(g)} ${possessive(names)} stake of ${plural(lapsed, "ship share")} in the paid-off ship lapses: no one is paid out for it.`] : []),
    ...(units && kept >= 1 ? [`${logDate(g)} ${possessive(names)} part of the pooled account, ${cr(kept)}, stays in it as the ship's own.`] : []),
    ...(Object.keys(things).length ? [`${logDate(g)} ${possessive(names)} own kit went into the ship's locker: ${listed(things)}.`] : []),
  ];
  return {
    ...g, ship: {
      ...g.ship, paidShares, pooled,
      ...(laid.length ? { laidUp: laid.map((x, i) => ({ ...x, vessel: { ...x.vessel, paidShares: laidStakes[i],
        ...(moved && x.loan ? { extraShares: Math.max(0, Math.round(x.vessel.extraShares ?? 0)) + moved } : {}) } })) } : {}),
      ...(Object.keys(things).length ? { locker: added(g.ship.locker, things) } : {}),
      ...(units ? { fundUnits: (g.ship.fundUnits ?? 0) + units } : {}),
      ...(moved && !onParked ? { extraShares: Math.max(0, Math.round(g.ship.extraShares ?? 0)) + moved } : {}),
      ...(lines.length ? { log: logWith(g.ship.log, ...lines) } : {}),
    },
  };
}

/** Ship shares pooled by the crew. */
export function crewPooledShares(g: GameState): number {
  return Object.values(g.ship.pooled ?? {}).reduce((s, h) => s + h.shares, 0);
}

/**
 * The ship shares the ship counts, against its mortgage and towards the next: those the crew
 * pool, and the additional shares set by hand in Settings (never spent by the game).
 */
export function pooledShares(g: GameState): number {
  // The additional shares are the mortgaged ship's: a laid-up one's when she carries it (fleet.ts).
  const p = loanParked(g.ship), extra = p ? p.vessel.extraShares : g.ship.extraShares;
  return crewPooledShares(g) + Math.max(0, Math.round(extra ?? 0));
}

/** The crew's part of the pot, 0 to 1. */
export function crewPart(g: GameState): number {
  const n = totalUnits(g);
  return n > 0 ? Object.values(g.ship.pooled ?? {}).reduce((s, h) => s + h.units, 0) / n : 0;
}

/**
 * Bring the pooled funds into line with the crew and the settings: those who
 * have left (or whose pooling was turned off) cash out, those who have joined
 * (or whose pooling was turned on) buy in. Returns the new state, or null if
 * nothing changed. What each member cashed out, with any cash of their own besides what they paid in, is set in
 * `cashedOut` (by memberKey): the caller makes it their own cash (CrewMember benefits.cash), so pooling again buys them
 * in with what they took, not what they mustered out with. So too someone let go who may be hired back
 * (ShipState.formerCrew; playtest, 16 December 2026: sacked and taken back, they paid in money they had lost).
 */
export function syncPooled(g: GameState, everyone: readonly CrewMember[], cashedOut?: Map<string, number>): GameState | null {
  // The dead (crew.ts dead) are out of it: their part was seen to when they died (estateOfTheDead).
  const crew = everyone.filter((m) => !m.dead);
  const s = readSettings();
  const old = g.ship.pooled ?? {};
  // The ship's own units: what the account held when pooling began, a unit to the credit.
  const ownUnits = g.ship.fundUnits ?? Math.max(0, g.ship.credits);
  const value = (() => {
    const n = ownUnits + Object.values(old).reduce((t, h) => t + h.units, 0);
    return n > 0 ? Math.max(0, g.ship.credits) / n : 1;
  })();
  // Buying in when the pot is empty or nearly so would hand out units for next to nothing.
  const buyAt = Math.max(value, 0.01);
  let credits = g.ship.credits;
  let changed = false;
  const cashLines: string[] = [];
  const next: Record<string, Holding> = {};
  const aboard = new Map(crew.map((m) => [memberKey(m), m]));
  const former = new Map((g.ship.formerCrew ?? []).map((f) => [memberKey(f.m), f.m]));

  for (const [key, h] of Object.entries(old)) {
    const m = aboard.get(key);
    const keepCash = !!m && s.poolCredits && h.units > 0;
    const shares = !m ? 0 : s.poolShipShares ? h.shares : Math.min(h.shares, h.carried ?? 0);
    if (!keepCash && h.units > 0) {
      const took = Math.round(h.units * value);
      credits -= took;
      changed = true;
      // Their own cash besides what they paid in (put by from their pay since, payroll.ts) stays theirs.
      const who = m ?? former.get(key);
      if (who) cashedOut?.set(key, took + Math.max(0, (who.benefits?.cash ?? 0) - h.paidIn));
      cashLines.push(`${logDate(g)} ${key.split("|")[0]} took ${cr(took)}, their part of the ship's account${m ? " (pooled credits turned off)" : ", on leaving"}.`);
    }
    if (shares !== h.shares) changed = true;
    const kept: Holding = { units: keepCash ? h.units : 0, paidIn: keepCash ? h.paidIn : 0, shares, ...(shares && h.carried ? { carried: h.carried } : {}), ...(m && s.poolCredits && h.noCash ? { noCash: true as const } : {}) };
    if (kept.units || kept.shares || kept.noCash) next[key] = kept;
  }
  const paidIn: string[] = [];
  let broughtIn = 0;
  for (const m of crew) {
    const key = memberKey(m);
    const h: Holding = next[key] ?? { units: 0, paidIn: 0, shares: 0 };
    const cash = m.benefits?.cash ?? 0, shares = Math.max(0, shareCount(m) - (g.ship.spentShares?.[key] ?? 0));
    if (s.poolCredits && !h.units && !h.noCash) {
      if (cash > 0) { h.units = cash / buyAt; h.paidIn = cash; credits += cash; paidIn.push(m.name); broughtIn += cash; } else h.noCash = true;
      changed = true;
    }
    // Kept up to date: a record from before ship benefits counted as shares gains them.
    if (s.poolShipShares && h.shares !== shares && shares > 0) { h.shares = shares; changed = true; }
    if (h.units || h.shares || h.noCash) next[key] = h;
  }
  if (broughtIn) cashLines.push(`${logDate(g)} ${andList(paidIn)} paid ${cr(broughtIn)} into the ship's account, for a part of it (pooled credits).`);
  // Those with a stake in the paid-off ship who have left take its worth from the account, as much as it holds.
  // A laid-up ship's stakes too (fleet.ts).
  const paidShares = { ...(g.ship.paidShares ?? {}) }, lines: string[] = [];
  const laid = laidUp(g.ship), laidStakes = laid.map((p) => ({ ...(p.vessel.paidShares ?? {}) }));
  for (const [stakes, which] of [[paidShares, "the ship"] as const, ...laid.map((p, i) => [laidStakes[i]!, `the ${p.type} laid up at ${p.port}`] as const)]) {
    for (const [key, n] of Object.entries(stakes)) {
      if (aboard.has(key)) continue;
      delete stakes[key];
      changed = true;
      const due = n * SHARE_CR, paid = Math.min(due, Math.max(0, credits));
      credits -= paid;
      const name = key.split("|")[0], gone = former.get(key);
      if (gone) cashedOut?.set(key, (cashedOut.get(key) ?? gone.benefits?.cash ?? 0) + paid);
      lines.push(`${logDate(g)} ${name} took ${cr(paid)} from the account for ${plural(n, "ship share")} in ${which}${paid < due ? ` (${cr(due)} due; the account held no more)` : ""}.`);
    }
  }
  if (!changed) return null;
  const said = [...cashLines, ...lines];
  return { ...g, ship: { ...g.ship, pooled: next, fundUnits: ownUnits, credits, books: booked(g.ship, "crew", credits - g.ship.credits), paidShares,
    ...(laid.length ? { laidUp: laid.map((p, i) => ({ ...p, vessel: { ...p.vessel, paidShares: laidStakes[i] } })) } : {}),
    ...(said.length ? { log: logWith(g.ship.log, ...said) } : {}) } };
}

/**
 * Money paid into the ship's account (positive) or taken out of it (negative) by hand: payments and expenses
 * outside the game's own, as at a tabletop game. It is the account like any other money, shared with any pooled
 * crew cash, profit or loss; a withdrawal can't take more than the account holds.
 */
export function moveFunds(g: GameState, amount: number): GameState | string {
  const moved = Math.round(amount);
  if (!moved) return "Say how much.";
  if (moved < 0 && -moved > Math.max(0, g.ship.credits)) return `The account holds ${cr(Math.max(0, g.ship.credits))}.`;
  const line = moved > 0 ? `Paid ${cr(moved)} into the ship's account.` : `Took ${cr(-moved)} out of the ship's account.`;
  return { ...g, ship: { ...g.ship, credits: g.ship.credits + moved, books: booked(g.ship, "bank", moved), log: logged(g, line) } };
}
