/**
 * A crew member back from Traveller-Char-Gen with what they bought, sold and spent there (the user's, 12 and 26 December
 * 2026): by Edit in Char-Gen, or a .traveller file loaded over them. Only what was done there is taken, once, so what
 * they have done here since they went stands.
 */
import { itemOf, salePrice } from "@chargen/engine/buy";
import { itemStatChanges } from "@chargen/rules/equipment";
import { travellerOf } from "./ageing";
import { changedText, fromSaved, MADE, updatedFrom, without, withTraveller, type CrewMember, type Dealt } from "./crew";
import { drawnOut, memberKey, ownCash } from "./funds";
import type { GameState } from "./game";
import { cr, possessive } from "./text";

/** "3 × Autopistol magazine, Blade" */
const things = (ps: readonly string[]): string => [...new Set(ps)].map((p) => { const n = ps.filter((x) => x === p).length; return n > 1 ? `${n} × ${p}` : p; }).join(", ");
/** A line of their record as Char-Gen names the thing: "Cutlass (Range Melee, Dmg 3D)" without the detail, which some names have a bracket of their own before. */
const named = (text: string): string => (itemOf({ name: text }) ? text : text.replace(/ \((?:[^()]|\([^()]*\))*\)$/, ""));
const itemFor = (text: string) => itemOf({ name: named(text) });
/** What it costs there, and what it is sold for (nothing for an augment). */
const priceOf = (text: string): number => itemFor(text)?.cost ?? 0;
const halfOf = (text: string): number => salePrice({ name: named(text), source: "" }) ?? 0;
const total = (ps: readonly string[], f: (p: string) => number): number => ps.reduce((n, p) => n + f(p), 0);

/** `dealt`, and of the cash in it what was got for things that had gone here already. */
interface Since extends Dealt { missing: string[]; unpaid: number }

/**
 * What `m` did in Char-Gen by a file read for them (`f`, fromSaved), less what has been taken of the same going already
 * (CrewMember.charGen). Null if there is no telling: a file from before Char-Gen noted how they went, or one of a
 * character made there who wasn't hired from it.
 */
export function dealtSince(m: CrewMember, f: CrewMember): Since | null {
  const all = f.charGen?.[0], last = all && (m.charGen?.find((x) => x.id === all.id) ?? (all.id.startsWith(MADE) ? null : { cash: 0, got: [], gone: [] }));
  if (!all || !last) return null;
  const bought = without(all.got, last.got), unsold = without(last.gone, all.gone), returned = without(last.got, all.got), sold = without(all.gone, last.gone);
  const got = without([...bought, ...unsold], [...returned, ...sold]), gone = without([...returned, ...sold], [...bought, ...unsold]), cash = all.cash - last.cash;
  // Something sold, used up or lost here since can't be sold there too: what came in for it there isn't theirs. It went back
  // at its price or was sold at half, unless it was only struck off, when less came in than that.
  const missing = without(gone, m.benefits?.possessions ?? []), back = without(missing, without(missing, returned));
  const came = cash + total(bought, priceOf) + total(unsold, halfOf);
  return { cash, got, gone, missing, unpaid: Math.min(Math.max(0, came), total(back, priceOf) + total(without(missing, back), halfOf)) };
}

/**
 * Which of `crew` a file is of, or -1: whoever a file of the same going was read for, whoever `key` says it was sent for,
 * then by the name they went with, and by the name it has (the same name is the same person: the user's, 5 December 2026).
 */
export function whose(crew: readonly CrewMember[], text: string, key?: string): number {
  const t = (JSON.parse(text) as { traveller?: { name?: string; pooled?: { sent?: { id?: string; name?: string } } } }).traveller, sent = t?.pooled?.sent;
  const tests: ((m: CrewMember) => boolean)[] = [(m) => !!sent?.id && !!m.charGen?.some((x) => x.id === sent.id), (m) => memberKey(m) === key, (m) => m.name === sent?.name, (m) => m.name === (key ? key.split("|")[0] : t?.name)];
  for (const is of tests) { const j = crew.findIndex(is); if (j >= 0) return j; }
  return -1;
}

/** Whether a file is from before something in their history here: a term aboard, a medal, training. Read whole, it would undo it. */
const outOfDate = (m: CrewMember, f: CrewMember): boolean => { const has = new Set(f.history.map((h) => h.text)); return (m.history ?? []).some((h) => !has.has(h.text)); };

/** `m` with what the augments bought or returned there do to their characteristics, their record otherwise as it is. */
function fitted(m: CrewMember, dealt: Dealt): CrewMember {
  const changes = (ps: readonly string[], way: 1 | -1) => ps.flatMap((p) => { const i = itemFor(p); return i ? itemStatChanges(i).map((c) => ({ ...c, by: c.by * way })) : []; });
  const all = [...changes(dealt.gone, -1), ...changes(dealt.got, 1)];
  if (!all.length) return m;
  const t = travellerOf(m);
  for (const { stat, by, max } of all) if (t.stats[stat] !== undefined) t.stats[stat] = Math.max(0, Math.min(t.stats[stat]! + by, by > 0 ? Math.max(max ?? 15, t.stats[stat]!) : 15));
  const now = withTraveller(m, t);
  return { ...now, salary: Math.max(m.salary, now.salary) };
}

/**
 * `m` brought up to date from a Char-Gen file (crew.ts updatedFrom) with what they did there, and what to log. What they
 * spent beyond their own cash comes out of their part of the ship's account (funds.ts drawnOut); beyond that too, it is
 * owed: taken when a file of that going is next read, and never given back. The dead's things and cash stay as they are,
 * as do anyone's if the file can't say what was done. `from`: what it came from, for the log.
 */
export function readBack(g: GameState, m: CrewMember, text: string, post: string, from: string): { g: GameState; now: CrewMember; line: string } {
  const f = fromSaved(text, "steward"), all = f.charGen?.[0], old = outOfDate(m, f), read = old ? m : updatedFrom(m, text, post);
  const said = (now: CrewMember, did: string[]) => old && !did.length ? `Nothing new in ${from} for ${m.name}: it is from before what has happened to them since, so their record stays as it is.` : `${possessive(now.name)} record was updated from ${from}${changedText(m, now)}${now.name !== m.name ? `, once ${m.name}` : ""}${did.length ? `: ${did.join("; ")}` : ""}. ${old ? "The file is from before what has happened to them since, so nothing else was taken from it." : "Their roles stay as they were."}`;
  if (m.dead || !m.benefits || !all) return { g, now: read, line: said(read, []) };
  const dealt = dealtSince(m, f), others = (m.charGen ?? []).filter((x) => x.id !== all.id);
  if (!dealt) return { g, now: { ...read, charGen: [...others, all] }, line: said(read, []) };
  const had = m.benefits.cash ?? 0, due = dealt.cash - dealt.unpaid, drawn = due < 0 ? drawnOut(g, memberKey(m), Math.max(0, had + due), -due) : { g, cash: had + due };
  const gone = without(dealt.gone, dealt.missing), benefits = { ...m.benefits, possessions: [...without(m.benefits.possessions ?? [], gone), ...dealt.got], cash: drawn.cash };
  // What was really paid, from their own cash and the account; the rest is owed.
  const paid = due < 0 ? Math.min(-due, ownCash(g, m) - ownCash(drawn.g, { ...m, benefits }) + g.ship.credits - drawn.g.ship.credits) : 0, owed = due < 0 ? -due - paid : 0;
  const taken = { ...all, cash: all.cash + owed };
  const now: CrewMember = { ...(old ? fitted(m, dealt) : read), benefits, charGen: [...others, taken] };
  return { g: drawn.g, now, line: said(now, [
    dealt.got.length ? `bought ${things(dealt.got)}` : "", gone.length ? `gave up ${things(gone)}` : "",
    dealt.missing.length ? `${things(dealt.missing)} had gone here already${dealt.unpaid ? ", so the money for it was not paid" : ""}` : "",
    paid ? `spent ${cr(paid)} of their own cash` : due > 0 ? `got back ${cr(due)}` : "", owed ? `owes ${cr(owed)} more than they had` : "",
  ].filter(Boolean)) };
}
