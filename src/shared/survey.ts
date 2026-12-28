/**
 * What the published map says of a sector that PlanetHex's documents don't carry yet (the user's, 28 December 2026): the T5
 * Second Survey's extensions and nobility, how many worlds a system has, the map's labels and regions, and what its peoples
 * are called. Read here from the same answers as PlanetHex's import, and kept in the sector's document under `survey`, which
 * PlanetHex passes over. When PlanetHex holds them itself (its TODO.md), this reader can go.
 * The remarks say more: who owns a world and who is native to it (ownerIn, nativesIn).
 */
import { TRAVELLER_MAP } from "@planethex/io/travellermap";
import { errText } from "./text";

/** What the survey has on a world, each part where it gives one. */
export interface Survey {
  /** {Ix}: how much it matters, about -3 to 5. */
  importance?: number;
  /** (Ex): resources, labour and infrastructure, an eHex digit each, and efficiency, -5 to +5: "D7E+5". */
  economy?: string;
  /** [Cx]: how mixed, accepting, strange and given to symbols its people are, an eHex digit each: "9C6D". */
  culture?: string;
  /** The nobles who hold it, a letter each, low to high: "BcCeF" (NOBLES). */
  nobles?: string;
  /** Worlds in the system: the main world, belts, gas giants and the rest. */
  worlds?: number;
}
/** Words on the map, at a hex; and a region it shades, a nebula or the like. */
export interface MapLabel { at: string; text: string }
export interface MapRegion { name: string; at: string; hexes: readonly string[] }
export interface SectorSurvey { worlds: Readonly<Record<string, Survey>>; labels: readonly MapLabel[]; regions: readonly MapRegion[]; /** What the remarks' four letters for a people stand for. */ peoples: Readonly<Record<string, string>> }

/** Imperial nobles by the survey's letters: capitals and small letters are different ranks. */
export const NOBLES: Readonly<Record<string, string>> = { B: "Knight", c: "Baronet", C: "Baron", D: "Marquis", e: "Viscount", E: "Count", f: "Duke", F: "Subsector Duke", G: "Archduke", H: "Emperor" };

const str = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
const list = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x : []);
/** A cell without its brackets and spaces: "{ 4 }", "(D7E+5)". */
const bare = (x: string | undefined): string => (x ?? "").replace(/[{}()[\]\s]/g, "");

/** The survey from the sector's table (tab-delimited, its columns by name), its metadata, and the site's list of peoples. */
export function readSurvey(table: string, meta: unknown, peoples: unknown): SectorSurvey {
  const lines = table.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#")), head = (lines[0] ?? "").split("\t").map((h) => h.trim()), worlds: Record<string, Survey> = {};
  const col = (name: string) => head.indexOf(name), at = { hex: col("Hex"), ix: col("{Ix}"), ex: col("(Ex)"), cx: col("[Cx]"), nobles: col("Nobility"), worlds: col("W") };
  for (const line of lines.slice(1)) {
    const cells = line.split("\t"), hex = str(cells[at.hex]);
    if (!/^\d{4}$/.test(hex)) continue;
    const ix = bare(cells[at.ix]), ex = bare(cells[at.ex]), cx = bare(cells[at.cx]), nobles = bare(cells[at.nobles]).replace(/[^BcCDeEfFGH]/g, ""), n = Number(bare(cells[at.worlds]));
    const s: Survey = { ...(/^[+-]?\d+$/.test(ix) ? { importance: Number(ix) } : {}), ...(/^[0-9A-Z]{3}[+-]\d$/i.test(ex) ? { economy: ex.toUpperCase() } : {}), ...(/^[0-9A-Z]{4}$/i.test(cx) ? { culture: cx.toUpperCase() } : {}),
      ...(nobles ? { nobles } : {}), ...(n > 0 ? { worlds: n } : {}) };
    if (Object.keys(s).length) worlds[hex] = s;
  }
  const m = (typeof meta === "object" && meta !== null ? meta : {}) as Record<string, unknown>;
  return {
    worlds,
    labels: list(m["Labels"]).map((l) => ({ at: str(l["Hex"]), text: str(l["Text"]).replace(/\s*\n\s*/g, " ") })).filter((l) => l.at && l.text),
    regions: list(m["Regions"]).map((r) => ({ name: str(r["Label"]), at: str(r["LabelPosition"]), hexes: str(r["Path"]).split(/\s+/).filter(Boolean) })).filter((r) => r.hexes.length > 2),
    peoples: Object.fromEntries(list(peoples).map((p) => [str(p["Code"]), str(p["Name"])]).filter(([code, name]) => code && name)),
  };
}

let called: Promise<unknown> | null = null;
/** The site's list of peoples and their four letters, asked for once. */
export function fetchPeoples(): Promise<unknown> {
  called ??= fetch(`${TRAVELLER_MAP}/t5ss/sophonts`).then((r) => { if (!r.ok) throw new Error(`travellermap.com answered ${r.status}`); return r.json() as Promise<unknown>; }).catch((err) => { called = null; throw new Error(errText(err)); });
  return called;
}

/** A world's remarks, a remark each: a people's name in brackets may have spaces in it, "(Little People)4". */
export const remarkList = (text: string): string[] => text.match(/[^\s([{]*[([{][^)\]}]*[)\]}]\S*|\S+/g) ?? [];

/** The world that owns this one (O:0304, or O:Troj-2402 in another sector): its hex, and its sector where that is given. */
export function ownerIn(remarks: readonly string[]): { hex: string; sector?: string } | undefined {
  const m = remarks.map((r) => /^O:(?:([A-Za-z']{4})-)?(\d{4})$/.exec(r)).find((x) => x);
  return m ? { hex: m[2]!, ...(m[1] ? { sector: m[1] } : {}) } : undefined;
}

/** A people at a world besides humans, or a human race of its own. */
export interface People {
  name: string;
  /** Of everybody there, 0 to 1. */
  share: number;
  /** It is their home world; `gone`: it was, and they died out. */
  home?: true; gone?: true;
}
/**
 * The peoples the remarks give: "(Ebokin)" is a home world, all of it unless a figure gives the tenths; "[Droyne]" a major race's;
 * "Di(Daccamites)" that of one died out; "Droy4" four tenths Droyne, "DaryW" the whole world, "Varg0" a few.
 */
export function nativesIn(remarks: readonly string[], names: Readonly<Record<string, string>>): People[] {
  const tenths = (x: string) => (x === "" || x === "W" ? 1 : x === "0" ? 0.02 : Number(x) / 10);
  return remarks.flatMap((r): People[] => {
    const home = /^(Di)?[([](.+)[)\]]([0-9W]?)$/.exec(r);
    // "(minor)": a race with no name on the map.
    if (home) return [{ name: home[2] === "minor" ? "native" : home[2]!, share: home[1] ? 0 : tenths(home[3]!), home: true, ...(home[1] ? { gone: true as const } : {}) }];
    const some = /^([A-Z][A-Za-z']{3})([0-9W])$/.exec(r);
    return some && names[some[1]!] ? [{ name: names[some[1]!]!.replace(/[/(].*$/, "").trim(), share: tenths(some[2]!) }] : [];
  });
}
