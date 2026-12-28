/**
 * Whose world it is, as far as the law, the Navy and the Scouts go (the user's, 24 December 2026): worked out from what
 * the published map calls the world's allegiance, not from its code. The map's codes won't do: one code is several
 * polities in different sectors ("Sa" is five), one polity has several codes ("Kk" and "KkTw"), and the Aslan's mostly
 * say what kind of clan holds a world, not which.
 *
 * The map names a part of a power "Power, part" ("Solomani Confederation, Bootean Federation"), which gives the rule:
 *
 * - A polity named without a part is one throughout. So are the Imperium and the Zhodani Consulate, each with one
 *   government whatever the domain or province.
 * - A part of any other power is an authority of its own: its standing and its law are its own, and our honours with
 *   it count a level less in the rest of the power (honours.ts levelIn).
 * - Where the map doesn't name the part ("Aslan Hierate, vassal clan dominates"), each world stands alone.
 * - So do the non-aligned, the client states, the unclaimed and the unknown, which belong to no power at all.
 *
 * An authority's id says all of that, so what is kept in a save needs no charts to compare:
 *   "Im" a great power · "Federation of Amil" a polity · "Solomani Confederation, Bootean Federation" a part of one ·
 *   "Aslan Hierate@Beyo 2826" a part known only by its world · "@1910" an independent world.
 */
import type { Universe, World } from "./universe";

/** Whose law it is: an authority's key (in ShipState.laws) and what it's called. */
export interface Authority { id: string; name: string }

/** The great powers, one each whatever the part: by what the map calls them, or by code where it says nothing. */
const GREAT: readonly { id: string; name: string; called: RegExp; code: RegExp }[] = [
  { id: "Im", name: "the Imperium", called: /^(third imperium\b|imperium$)/i, code: /^Im([A-Z][A-Za-z])?$/ },
  { id: "Sw", name: "the Sword Worlds", called: /^sword worlds\b/i, code: /^Sw(Cf)?$/ },
  { id: "Da", name: "the Darrian Confederation", called: /^darrian\b/i, code: /^Da(Cf)?$/ },
  { id: "Zh", name: "the Zhodani Consulate", called: /^zhodani\b/i, code: /^Zh([A-Z][A-Za-z])?$/ },
];

/** The Aslan: a power that is nothing but its parts, each a clan. */
const HIERATE = "Aslan Hierate";

/** The non-aligned and client states' codes (PyRoute's AllyGen; fartrader.ts trades by them too). */
export const NON_ALIGNED: ReadonlySet<string> = new Set(["Na", "Ns", "Va", "Cs", "Hc", "Kc", "NaHu", "NaHv", "NaDr", "NaVa", "NaAs", "NaXx", "NaXX", "NaSo", "NaZh",
  "VaEx", "CsCa", "CsHv", "CsIm", "CsMP", "CsVa", "CsZh", "CsRe", "CsMo", "CsRr", "CsTw", "Wild"]);
/** Whether a world of this allegiance answers to nobody: by its name on the map, else by its code. */
const standsAlone = (code: string, name: string): boolean =>
  !code || (name ? /^(non-?\s?aligned|unaligned|unclaimed|unknown|independent$)|client state/i.test(name) : NON_ALIGNED.has(code) || /^(Na|Cs|--|X[Xx])/.test(code));
/** A part the map describes and doesn't name. */
const NAMELESS = /dominates|split control|unknown|small facility/i;

function idOf(w: { at: string; allegiance?: string; holder?: string; owner?: World["owner"] }): string {
  const code = w.allegiance ?? "", name = (w.holder ?? "").replace(/\u00ad/g, "-").trim().replace(/^the /i, "");
  // An independent world that another owns answers to its owner, or to whoever that answers to.
  if (standsAlone(code, name)) return w.owner?.name ? idOf(w.owner) : `@${w.at}`;
  const great = GREAT.find((p) => (name && code.length < 4 ? p.called.test(name) : p.code.test(code) || p.called.test(name)));
  if (great) return great.id;
  if (!name) return /^As/.test(code) ? `${HIERATE}@${w.at}` : code;
  const at = name.indexOf(","), power = at < 0 ? name : name.slice(0, at).trim();
  // The Tlaukhu's worlds are named by the clans that hold them together, by rank: the first speaks for them.
  const part = at < 0 ? "" : name.slice(at + 1).trim().replace(/^tlaukhu control,\s*/i, "");
  if (NAMELESS.test(part) || (!part && power === HIERATE)) return `${power}@${w.at}`;
  if (!part) return power;
  return `${power}, ${power === HIERATE ? part.split(",")[0]!.replace(/\s*\(\d+\)$/, "").replace(/ clan$/i, "") : part}`;
}

const known = new WeakMap<World, Authority>();
/** Whose law holds at a world: a power, a part of one, or an independent world its own. */
export function authorityOf(w: World): Authority {
  let a = known.get(w);
  if (!a) { const id = idOf(w); known.set(w, (a = { id, name: nameOf(id, w.owner?.name && id === `@${w.owner.at}` ? w.owner.name : w.name) })); }
  return a;
}

/** The powers at odds, each with whom it is against: whom it grants letters of marque against, and whose bases its navy raids. */
export const ENEMIES: Readonly<Record<string, readonly string[]>> = { Im: ["Zh", "Sw"], Sw: ["Im", "Da"], Da: ["Sw"], Zh: ["Im"] };
/** An independent world, answering for itself. */
export const independent = (id: string): boolean => id.startsWith("@");
/** An authority of one world: an independent one, or one whose part of its power the map doesn't name. */
export const oneWorld = (id: string): boolean => id.includes("@");
/** The power an authority is, or is part of; null for an independent world. */
export const powerOf = (id: string): string | null => (independent(id) ? null : id.split(/, |@/)[0]!);
/** Whether two authorities are the same, or parts of one power. */
export const samePower = (a: string, b: string): boolean => a === b || (powerOf(a) !== null && powerOf(a) === powerOf(b));

/** An authority's name by its id. `world`: the name of its world, for one of a single world. */
function nameOf(id: string, world?: string): string {
  const great = GREAT.find((p) => p.id === id);
  if (great) return great.name;
  if (independent(id)) return world ?? id;
  const power = powerOf(id)!, part = id.slice(power.length + 2), clan = power === HIERATE;
  if (oneWorld(id)) return clan ? (world ? `the clan of ${world}` : `a clan of the ${HIERATE}`) : world ?? power;
  return part ? (clan ? `the ${part} clan` : part) : power;
}

/** An authority's name by its id alone: "the Imperium". */
export const powerName = (id: string): string => nameOf(id);
/** An authority as a government (an independent world, by the name of the world it was met at). */
export const officialName = (id: string, world: string): string => (independent(id) ? `the government of ${world}` : nameOf(id, world));
/** An authority named by its world where it has only the one: `world`, its name. */
export const namedAt = (id: string, world?: string): Authority => ({ id, name: nameOf(id, world) });
/** An authority's name by its id, with the charts to find a single world's. */
export const polityName = (id: string, u?: Universe | null): string => nameOf(id, oneWorld(id) ? u?.byHex.get(id.slice(id.indexOf("@") + 1))?.name : undefined);
/** The whole of the power an authority is part of, by name; its own name if it is part of none. */
export function realmName(id: string, u?: Universe | null): string {
  const power = powerOf(id);
  return power === null || power === id ? polityName(id, u) : power === HIERATE ? `the ${HIERATE}` : power;
}
/** Whether there is more of its power than the authority itself, on the charts. */
export const partOfMore = (id: string, u: Universe): boolean => !independent(id) && u.worlds.some((w) => { const x = authorityOf(w).id; return x !== id && samePower(x, id); });
