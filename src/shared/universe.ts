/**
 * The universe the game is played in: a PlanetHex document, read whole.
 *
 * Either a .sector (sixteen subsectors, such as an imported Spinward Marches)
 * or a single .subsector. PlanetHex builds everything from it the way its own
 * app does: the subsector worlds from the document, and each system from the
 * world's seed with the published profile, PBG and stars laid on top.
 */
import { appFiles } from "./appfiles";
import { errText } from "./text";
import { parseSectorDoc, sectorOf, type SectorDoc } from "@planethex/sector";
import { parseSubsectorDoc, savedSystem, subsectorOf, type SubsectorDoc } from "@planethex/subsector";
import { newSystemDoc, savedWorld, systemOf } from "@planethex/system";
import type { Planet } from "@planethex/planet";
import { namesOf, type SystemNames } from "@planethex/gen/system";
import { pbgOf, type Route, type SubsectorWorld } from "@planethex/gen/subsector";
import { starsFor, starsLabel } from "@planethex/gen/star";
import { hexDistance, parseSectorHex, subsectorLetter } from "@planethex/location";
import type { BorderPath, ChartedMap } from "@planethex/charted-map";
import { fetchCatalogue, fetchMetadata, fetchSectorTable, MILIEU, TRAVELLER_MAP, type CataloguedSector } from "@planethex/io/travellermap";
import { importSector } from "@planethex/io/charted";
import { fetchPeoples, nativesIn, ownerIn, readSurvey, remarkList, type MapLabel, type People, type SectorSurvey, type Survey } from "./survey";
import { withMainMoon, type MoonSystem } from "./moonworld";
import { flavourFor, worldNameFor, ZHODANI } from "@planethex/gen/settle";
import type { chooseSector } from "../ui/firstrun";
import { dayOf } from "./calendar";
import { UNIVERSE_REV_KEY, GALAXY_REV_KEY } from "./keys";

/** A world, with what its own sector calls its allegiance (polity.ts): the codes mean different things in different sectors. */
export type World = SubsectorWorld & {
  holder?: string;
  /** Its published remarks (remarksOf), but for its trade codes: those that say what is there (installations.ts), or what it is. */
  remarks?: readonly string[];
  /** The world that owns it, where the map says (survey.ts ownerIn); without a name, one not on our charts. */
  owner?: { at: string; name?: string; allegiance?: string; holder?: string };
  /** The peoples there besides plain humans, and what else the survey says of it. */
  peoples?: readonly People[]; survey?: Survey;
};

export interface Universe {
  /** The sector's or subsector's name. */
  name: string;
  /** Where it was read from, for the status line. */
  path: string;
  /** The setting's date as the document has it, "001-1105". */
  date: string;
  worlds: readonly World[];
  byHex: ReadonlyMap<string, World>;
  /** X-boat and trade routes. */
  routes: readonly Route[];
  borders: readonly BorderPath[];
  /** Subsector names by letter. */
  subsectorNames: ReadonlyMap<string, string>;
  /** What each allegiance code is called. */
  allegianceNames: ReadonlyMap<string, string>;
  /** The subsector documents, for systems somebody has worked on in PlanetHex. */
  subsectorDocs: ReadonlyMap<string, SubsectorDoc>;
  /** The worlds the published map leaves unnamed, named here by PlanetHex (nameUnnamed), by `at`. */
  namedHere: ReadonlySet<string>;
  /** The published map's own words and shaded regions (survey.ts), their hexes as the worlds' are. */
  labels: readonly (MapLabel & { hex: World["hex"] })[];
  regions: readonly { name: string; hexes: readonly World["hex"][] }[];
  /**
   * The whole galaxy (several sectors from travellermap.com, fetched as the ship travels): every sector loaded, the home
   * one first. The home sector's worlds are as in a one-sector universe; the others' are told apart by their sector
   * ("Dene 0101"), their hexes moved to where they lie from the home sector, and are found in the maps below.
   */
  galaxy?: {
    sectors: readonly GalaxySector[];
    /** A world's sector, its subsector's document, and its own hex in it, by `at` (not the home sector's worlds). */
    sectorOf: ReadonlyMap<string, GalaxySector>;
    docOf: ReadonlyMap<string, SubsectorDoc>;
    localOf: ReadonlyMap<string, string>;
  };
}

/** A sector of the whole galaxy: travellermap.com's abbreviation, name and place, and its hexes' shift from home. */
export interface GalaxySector {
  abbr: string; name: string; x: number; y: number; dx: number; dy: number; home: boolean;
  subsectorNames: ReadonlyMap<string, string>;
}

let loading: Promise<Universe> | null = null;

/**
 * The universe, read once per page. `say` hears what is happening while it takes a while (a first run, fetching the
 * sector from travellermap.com). `choose`: how the player picks a sector on a first run, in the window that asks (the terminal).
 */
export function loadUniverse(say: (text: string) => void = () => {}, choose?: typeof chooseSector): Promise<Universe> {
  loading ??= read(say, choose).then(({ path, text }) => universeFrom(text, path));
  return loading;
}

async function read(say: (text: string) => void, choose?: typeof chooseSector): Promise<{ path: string; text: string }> {
  // A file loaded on the Settings tab (or fetched on a first run) comes first.
  const stored = await storedUniverse().catch(() => null);
  // Read again after: this window or the other may have made it afresh.
  if (stored) { await upgradeSectors(say).catch(() => {}); return (await storedUniverse()) ?? stored; }
  // Then the default file on disk, where there is one.
  const local = await defaultFile().catch(() => null);
  if (local) return local;
  // A first run with neither: a sector the player picks, from travellermap.com, kept for next time.
  return fetchDefaultSector(say, choose);
}

/** The default universe file, or null where there is none: from Electron, or the dev server in a plain browser. */
async function defaultFile(): Promise<{ path: string; text: string } | null> {
  const app = appFiles();
  if (app) return app.readUniverse();
  const res = await fetch("/universe");
  if (!res.ok || !/json/.test(res.headers.get("Content-Type") ?? "")) return null;
  return { path: decodeURIComponent(res.headers.get("X-Universe-Path") ?? "universe"), text: await res.text() };
}

/** The sector picked to begin with on a first run, by its travellermap.com abbreviation. */
const DEFAULT_SECTOR = "Spin";

/**
 * The first run's universe (pickUniverse), kept for next time as if loaded on Settings. A published sector's data is
 * Mongoose Publishing's, published on travellermap.com under their Fair Use Policy, and is not ours to ship: the game
 * carries no sector, and what is fetched stays on the player's machine.
 */
async function fetchDefaultSector(say: (text: string) => void, choose?: typeof chooseSector): Promise<{ path: string; text: string }> {
  // Chosen on the terminal only (the user's, 28 November 2026): the bridge waits, and starts again when it is kept
  // (bridge/windows.ts reloads on UNIVERSE_REV_KEY).
  if (!choose) {
    say("Choose a sector on the terminal.");
    return new Promise(() => {});
  }
  try {
    const got = await pickUniverse((t) => say(`First run: ${t}`), DEFAULT_SECTOR, choose, false);
    if (!got) throw new Error("nothing was chosen");
    await storeUniverse(got.path, got.text);
    return got;
  } catch (err) {
    throw new Error(`There is no universe file yet, and the sector couldn't be fetched from travellermap.com (${errText(err)}). Check the internet connection and start again.`);
  }
}

/**
 * The universe the player picks (firstrun.ts): one of the published sectors travellermap.com lists (`start`, a
 * travellermap.com abbreviation or a sector's name, picked to begin with), fetched and made into a PlanetHex sector
 * document as PlanetHex's own importer does (ui/importer.ts: the official catalogue, the sector's world table and its
 * metadata, io/charted.ts importSector); or a PlanetHex file of their own. With travellermap.com out of reach, only a
 * file can be picked. Its text, not yet kept: the first run keeps it, and so does Settings once the ship has a place in
 * it. Null if the player thought better of it (`cancellable`: not on a first run).
 */
export async function pickUniverse(say: (text: string) => void, start: string, choose: typeof chooseSector, cancellable = true): Promise<{ path: string; text: string } | null> {
  say("Asking travellermap.com which sectors there are…");
  let sectors: CataloguedSector[] = [], offline = "";
  try {
    sectors = await catalogue();
  } catch (err) {
    offline = `travellermap.com can't be reached (${errText(err)}), so only a file of your own can be picked. Check the internet connection and start again to see the published sectors.`;
  }
  say("Choose a sector.");
  const first = sectors.find((s) => s.abbreviation === start || s.name === start) ?? sectors.find((s) => s.abbreviation === DEFAULT_SECTOR) ?? sectors[0];
  const chosen = await choose(sectors, first?.abbreviation ?? "", cancellable, (text, name) => void fromText(text, name), offline);
  if (!chosen) return null;
  if (chosen.kind === "file") return { path: chosen.name, text: chosen.text };
  const sector = chosen.sector;
  if (!chosen.galaxy) return { path: `${sector.name} (travellermap.com)`, text: await sectorText(sector, say) };
  // The whole galaxy: this sector and the eight round it to begin with; the rest as the ship gets near them (growGalaxy).
  const all = [sector, ...(await chartedSpace()).filter((s) => s.abbreviation !== sector.abbreviation && Math.abs(s.x - sector.x) <= 1 && Math.abs(s.y - sector.y) <= 1)];
  for (const s of all) await sectorText(s, say);
  const doc: GalaxyDoc = { level: "galaxy", version: 1, home: sector.abbreviation, sectors: all.map((s) => s.abbreviation) };
  return { path: `The whole galaxy, from ${sector.name} (travellermap.com)`, text: JSON.stringify(doc) };
}

const DB = "traveller1", STORE = "files", FILE = "universe";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const r = f(d.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** The universe file loaded on the Settings tab, if there is one. */
export async function storedUniverse(): Promise<{ path: string; text: string } | null> {
  return (await tx("readonly", (s) => s.get(FILE) as IDBRequest<{ path: string; text: string } | undefined>)) ?? null;
}

/** Keep a universe file to play in (checked first: throws if it is not a sector or subsector). */
export async function storeUniverse(path: string, text: string): Promise<Universe> {
  const u = await universeFrom(text, path);
  await tx("readwrite", (s) => s.put({ path, text }, FILE));
  localStorage.setItem(UNIVERSE_REV_KEY, String(Date.now()));
  return u;
}

/**
 * A universe from its text: a PlanetHex sector or subsector, or the whole galaxy's list of sectors (each read from
 * where it is kept: universeFromGalaxy).
 */
export async function universeFrom(text: string, path: string): Promise<Universe> {
  const level = (JSON.parse(text) as { level?: unknown }).level;
  return level === "galaxy" ? universeFromGalaxy(text, path) : fromText(text, path);
}

export function fromText(text: string, path: string): Universe {
  const level = (JSON.parse(text) as { level?: unknown }).level;
  if (level === "sector") return fromSector(parseSectorDoc(text), path, surveyOf(text));
  if (level === "subsector") return fromSubsector(parseSubsectorDoc(text), path);
  throw new Error(`${path} is a PlanetHex ${String(level)}, not a sector or subsector.`);
}

/** What the published map says beyond PlanetHex's document of a sector (survey.ts), as kept in its text; nothing for one from before, or of the player's own. */
const surveyOf = (text: string): SectorSurvey | undefined => (JSON.parse(text) as { survey?: SectorSurvey }).survey;

function fromSector(doc: SectorDoc, path: string, survey?: SectorSurvey): Universe {
  const sector = sectorOf(doc);
  const docs = new Map(doc.subsectors.map((s) => [s.letter.toUpperCase(), s.doc]));
  return build(doc.name, path, doc.date, sector.worlds, sector.routes, doc.charted, docs, survey);
}

function fromSubsector(doc: SubsectorDoc, path: string): Universe {
  const sub = subsectorOf(doc);
  return build(doc.name, path, doc.date, sub.worlds, sub.routes, doc.charted, new Map([[doc.letter.toUpperCase(), doc]]));
}

function build(
  name: string, path: string, date: string, worlds0: readonly World[], routes: readonly Route[],
  charted: ChartedMap | undefined, docs: Map<string, SubsectorDoc>, survey?: SectorSurvey, abbr?: string,
): Universe {
  const subsectorNames = new Map<string, string>();
  for (const [letter, d] of docs) subsectorNames.set(letter, d.name.trim() || `Subsector ${letter}`);
  const named = nameUnnamed(worlds0, name);
  const allegianceNames = new Map((charted?.allegiances ?? []).map((a) => [a.code, a.name]));
  const worlds = heldAll(named.worlds, allegianceNames, docs, survey, (hex, sector) => (sector && sector !== abbr ? `${sector} ${hex}` : hex));
  return {
    name,
    path,
    date,
    worlds,
    namedHere: new Set(named.named),
    ...wordsOn(survey, 0, 0),
    byHex: new Map(worlds.map((w) => [w.at, w])),
    routes,
    borders: charted?.borders ?? [],
    subsectorNames,
    allegianceNames,
    subsectorDocs: docs,
  };
}

/** The published remarks we go by as they stand: a research station, a prison, a site of the Ancients; a gas giant's moon, far out or close in; a reserve. */
const TOLD = /^(Rs[A-Z]?|Px|An|Sa|Lk|Re)$/;
/** A sector's worlds as it gives them: each with its holder's name, what is there, who owns it and who lives on it. `keyOf`: a hex, of this sector or another, as a world's `at`. */
function heldAll(worlds: readonly World[], names: ReadonlyMap<string, string>, docs: ReadonlyMap<string, SubsectorDoc>, survey: SectorSurvey | undefined, keyOf: (hex: string, sector?: string) => string): World[] {
  const byHex = new Map(worlds.map((w) => [w.at, w]));
  return worlds.map((w) => {
    const holder = names.get(w.allegiance), hex = parseSectorHex(w.at), said = remarksIn(hex ? docs.get(subsectorLetter(hex)) : undefined, w.at), told = said.filter((r) => TOLD.test(r));
    const by = ownerIn(said), lord = by && !by.sector ? byHex.get(by.hex) : undefined, called = lord && names.get(lord.allegiance), peoples = nativesIn(said, survey?.peoples ?? {}), found = survey?.worlds[w.at];
    return { ...w, ...(holder ? { holder } : {}), ...(told.length ? { remarks: told } : {}), ...(peoples.length ? { peoples } : {}), ...(found ? { survey: found } : {}),
      ...(by && lord !== w ? { owner: { at: keyOf(by.hex, by.sector), ...(lord ? { name: lord.name, allegiance: lord.allegiance, ...(called ? { holder: called } : {}) } : {}) } } : {}) };
  });
}
/** The map's words and regions, moved to where their sector lies. */
function wordsOn(survey: SectorSurvey | undefined, dx: number, dy: number): Pick<Universe, "labels" | "regions"> {
  const moved = (at: string) => { const h = parseSectorHex(at); return h ? [{ col: h.col + dx, row: h.row + dy }] : []; };
  return { labels: (survey?.labels ?? []).flatMap((l) => moved(l.at).map((hex) => ({ ...l, hex }))), regions: (survey?.regions ?? []).map((r) => ({ name: r.name, hexes: r.hexes.flatMap(moved) })) };
}
/** The remarks published for a hex, from its note in the document it is in ("Published remarks: ..."; io/charted.ts). */
function remarksIn(doc: SubsectorDoc | undefined, at: string): string[] {
  const m = /Published remarks:\s*(.*)/.exec(doc?.overrides.find((o) => o.at === at)?.note ?? "");
  return m ? remarkList(m[1]!) : [];
}

/**
 * Names for the worlds travellermap.com publishes without one (most of Foreven in 1105: "???????-?" and no name, which
 * PlanetHex's import names by its hex number and rolls a whole system for). PlanetHex names them from each system's
 * seed, so a world has the same name every time: in the Zhodani Consulate's space (an allegiance beginning Zh) the
 * Zhodani way, elsewhere the way its subsector names things. No name twice in a sector. The user's request,
 * 2026-11-25; Astrogation says the name isn't published. Which worlds were named, by their hex in the sector.
 */
function nameUnnamed(worlds: readonly World[], sector: string): { worlds: World[]; named: string[] } {
  const used = new Set(worlds.map((w) => w.name.toLowerCase()));
  const named: string[] = [];
  const out = worlds.map((w) => {
    if (!/^\d{4}$/.test(w.name) || w.name !== w.at) return w;
    const flavour = /^Zh/.test(w.allegiance ?? "") ? ZHODANI : flavourFor(`${sector}|${subsectorLetter(w.hex)}:flavour`);
    let name = worldNameFor(`${w.systemSeed}:names`, flavour);
    for (let attempt = 1; attempt < 12 && used.has(name.toLowerCase()); attempt++) name = worldNameFor(`${w.systemSeed}:names`, flavour, attempt);
    used.add(name.toLowerCase());
    named.push(w.at);
    return { ...w, name };
  });
  return { worlds: out, named };
}

/** Jump distance in parsecs, by PlanetHex's hex rule. */
export function parsecs(a: World, b: World): number {
  return hexDistance(a.hex, b.hex);
}

/** The subsector a world is in: its name, and in the whole galaxy, outside the home sector, its sector's too. */
export function subsectorOfWorld(u: Universe, w: World): string {
  const s = u.galaxy?.sectorOf.get(w.at);
  if (!s) return u.subsectorNames.get(subsectorLetter(w.hex)) ?? "";
  return `${s.name}: ${s.subsectorNames.get(letterOfLocal(u, w)) ?? ""}`;
}

/** A world's own hex in its sector ("1910"): its `at`, but for a world of the whole galaxy outside the home sector. */
export function localAt(u: Universe, w: World): string {
  return u.galaxy?.localOf.get(w.at) ?? w.at;
}
const letterOfLocal = (u: Universe, w: World) => { const h = parseSectorHex(localAt(u, w)); return h ? subsectorLetter(h) : ""; };
/** The subsector document a world is in. */
function docFor(u: Universe, w: World): SubsectorDoc | undefined {
  return u.galaxy?.docOf.get(w.at) ?? u.subsectorDocs.get(subsectorLetter(w.hex));
}

/** A subsector, as Settings picks one under Where: its letter, or in the whole galaxy, outside home, sector and letter. */
export function subsectorKey(u: Universe, w: World): string {
  const s = u.galaxy?.sectorOf.get(w.at);
  return s ? `${s.abbr}|${letterOfLocal(u, w)}` : subsectorLetter(w.hex);
}
/** Every subsector there is to pick (subsectorKey), named: the home sector's, then the others'. */
export function subsectorChoices(u: Universe): { key: string; label: string }[] {
  const home = [...u.subsectorNames].sort(([a], [b]) => a.localeCompare(b)).map(([l, n]) => ({ key: l, label: `${u.galaxy ? `${u.name} ` : ""}${l} · ${n}` }));
  const rest = (u.galaxy?.sectors ?? []).filter((s) => !s.home).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((s) => [...s.subsectorNames].sort(([a], [b]) => a.localeCompare(b)).map(([l, n]) => ({ key: `${s.abbr}|${l}`, label: `${s.name} ${l} · ${n}` })));
  return [...home, ...rest];
}
/** Whether a world is in the home sector (always, in a one-sector universe). */
export const inHomeSector = (u: Universe, w: World) => !u.galaxy?.sectorOf.has(w.at);

export interface SystemView {
  system: MoonSystem;
  names: SystemNames;
}

const systems = new Map<string, SystemView>();

/**
 * A world's whole system, built as PlanetHex builds it when a hex is opened:
 * the system it saved if somebody worked on it there, otherwise one from the
 * hex's seed, with the subsector's profile, PBG and stars laid on.
 */
export function systemOfWorld(u: Universe, w: World, date: string, hour = 0): SystemView {
  const key = `${w.at}|${date}|${hour}`;
  const held = systems.get(key);
  if (held) return held;
  const view = builtSystem(u, w, date, hour);
  // The newest few hundred kept: following a ship asks for a new moment ten times a second.
  if (systems.size >= 300) systems.delete(systems.keys().next().value!);
  systems.set(key, view);
  return view;
}

/** A world's whole system (systemOfWorld), built afresh and not kept: for a look at many systems once each (route.ts). */
export function builtSystem(u: Universe, w: World, date: string, hour = 0): SystemView {
  const doc = docFor(u, w);
  const sys = (doc && savedSystem(doc, localAt(u, w))) ?? newSystemDoc(w.systemSeed, w.name);
  sys.mainWorldUwp = w.uwp;
  sys.mainWorldPbg = pbgOf(w);
  sys.name = w.name;
  sys.hex = localAt(u, w);
  sys.date = date;
  // The stars the sector lists, where the document has not already set them.
  if (sys.star === null) {
    const listed = starsLabel(w.stars);
    if (listed !== starsLabel(starsFor(sys.seed))) sys.star = listed;
  }
  // PlanetHex places every body by the date (whole days from its epoch); the
  // game's hour is added as a fraction of a day so bodies move with the clock.
  const built = systemOf(sys);
  const system = withMainMoon({ ...built, atDay: dayOf(date) + hour / 24 }, w.remarks);
  return { system, names: namesOf(system, w.name) };
}

/**
 * A world of a system as somebody worked it up in PlanetHex and saved it in the universe document (its system carries
 * it, by seed: PlanetHex AppSpec 4.1.2), with what they wrote on it: its points of interest, its notes among them.
 * Undefined for a world nobody has touched.
 */
export function savedWorldOf(u: Universe, w: World, seed: string): Planet | undefined {
  const doc = docFor(u, w);
  const sys = doc && savedSystem(doc, localAt(u, w));
  return sys ? savedWorld(sys, seed) : undefined;
}

/**
 * A world's published remarks (the T5 Second Survey's: "Ri Pa Ph An Cp" for Regina), as PlanetHex's import keeps them,
 * in its hex's note in the sector document ("Published remarks: ..."; io/charted.ts). None for a generated world.
 */
export function remarksOf(u: Universe, w: World): string[] {
  return remarksIn(docFor(u, w), localAt(u, w));
}

/**
 * What the published map doesn't give for a world, so PlanetHex made it up: its name (nameUnnamed) and its profile
 * (the import rolls one where the published UWP can't be read, such as Foreven's "???????-?").
 */
export function unpublishedOf(u: Universe, w: World): { name: boolean; profile: boolean } {
  const note = docFor(u, w)?.overrides.find((o) => o.at === localAt(u, w))?.note ?? "";
  return { name: u.namedHere.has(w.at), profile: /is not a readable UWP/.test(note) };
}

// ---- The whole galaxy ------------------------------------------------------------
// Sectors fetched from travellermap.com as the ship travels, joined round the home sector (the one picked). Each sector
// is fetched once and kept in IndexedDB beside the universe, whose text is only the list of them (GalaxyDoc). The home
// sector's worlds keep their own hexes ("1910"), so a game begun in that sector alone carries on; another sector's are
// told apart by its abbreviation ("Dene 0101"), their hexes moved to where they lie from home (32 columns and 40 rows a
// sector; travellermap.com's sector x runs trailing, y rimward), so distances, courses and the star map run across.

interface GalaxyDoc { level: "galaxy"; version: 1; home: string; sectors: string[] }
const sectorKey = (abbr: string) => `sector:${abbr}`;
/** Beside a sector the player has put a PlanetHex file of their own in place of: the file's name (replaceSector). */
const ownKey = (abbr: string) => `own:${abbr}`;
/** Beside a sector fetched: the edition of it kept (EDITION). */
const madeKey = (abbr: string) => `made:${abbr}`;
/**
 * What the game keeps of a published sector, by number: raised whenever it comes to need something more of one, so that those
 * kept from before are fetched again as the game opens (upgradeSectors; the user's, 28 December 2026). 2: the base letters, for army
 * bases and naval depots among others. 3: the rest of what the map says of a world (survey.ts).
 */
const EDITION = 3;
/** A survey the site gave no list of peoples for: the sector is of use without it, and is asked for again another day. */
const NO_PEOPLES = '"peoples":{}';
const editionOf = (text: string, made?: number): number => made ?? (text.includes('"survey":{') && !text.includes(NO_PEOPLES) ? 3 : text.includes('"publishedBases"') ? 2 : 1);
const CATALOGUE_KEY = "catalogue", CHARTED_KEY = "charted";

/** travellermap.com's official sectors, fetched once and kept. */
async function catalogue(): Promise<CataloguedSector[]> {
  const kept = await tx("readonly", (s) => s.get(CATALOGUE_KEY) as IDBRequest<CataloguedSector[] | undefined>).catch(() => undefined);
  if (kept?.length) return kept;
  const list = await fetchCatalogue();
  await tx("readwrite", (s) => s.put(list, CATALOGUE_KEY)).catch(() => {});
  return list;
}

/**
 * A sector of charted space: where it is and what it's called. PlanetHex's catalogue entry less its standing, which
 * only the dialog's list (PlanetHex's three tags) carries; the whole of OTU is wider than those three.
 */
export type ChartedSector = Pick<CataloguedSector, "name" | "abbreviation" | "x" | "y">;

/**
 * Every sector of the setting travellermap.com has data for in 1105 (tagged OTU: the official ones and those in review
 * or kept as published, such as Foreven and Tuglikki), for the whole galaxy: no gap where a neighbour isn't Official.
 * Fetched once and kept. (The dialog offers only the official ones: PlanetHex's catalogue.)
 */
async function chartedSpace(): Promise<ChartedSector[]> {
  const kept = await tx("readonly", (s) => s.get(CHARTED_KEY) as IDBRequest<ChartedSector[] | undefined>).catch(() => undefined);
  if (kept?.length) return kept;
  const res = await fetch(`${TRAVELLER_MAP}/api/universe?requireData=1&milieu=${MILIEU}`);
  if (!res.ok) throw new Error(`travellermap.com answered ${res.status}`);
  const listed = ((await res.json()) as { Sectors?: unknown }).Sectors;
  if (!Array.isArray(listed)) throw new Error("the sector list came back in a shape that can't be read");
  const out: ChartedSector[] = [];
  for (const s of listed as Record<string, unknown>[]) {
    const tags = typeof s["Tags"] === "string" ? s["Tags"].split(/\s+/) : [];
    const name = ((s["Names"] as { Text?: unknown }[] | undefined)?.[0]?.Text);
    if (!tags.includes("OTU") || typeof s["Abbreviation"] !== "string" || typeof name !== "string") continue;
    if (typeof s["X"] !== "number" || typeof s["Y"] !== "number") continue;
    out.push({ name, abbreviation: s["Abbreviation"], x: s["X"], y: s["Y"] });
  }
  await tx("readwrite", (s) => s.put(out, CHARTED_KEY)).catch(() => {});
  return out;
}

/** A sector just fetched, kept with its edition. */
async function keepSector(abbr: string, text: string): Promise<void> {
  await tx("readwrite", (s) => s.put(text, sectorKey(abbr)));
  await tx("readwrite", (s) => s.put(editionOf(text), madeKey(abbr)));
}
/** A sector kept from travellermap.com, or undefined. */
const keptSector = (abbr: string) => tx("readonly", (s) => s.get(sectorKey(abbr)) as IDBRequest<string | undefined>).catch(() => undefined);

/**
 * A published sector as a PlanetHex sector document, made as PlanetHex's own importer makes it (ui/importer.ts: the
 * sector's world table and its metadata, io/charted.ts importSector): fetched once from travellermap.com, then kept.
 */
async function sectorText(sector: ChartedSector, say: (text: string) => void): Promise<string> {
  const kept = await keptSector(sector.abbreviation);
  if (kept) return kept;
  say(`Fetching ${sector.name} from travellermap.com…`);
  const text = await fetchSectorAgain(sector);
  await keepSector(sector.abbreviation, text);
  return text;
}

/** The whole galaxy, from its list of sectors and the sectors kept: one universe of them all, round the home sector. */
async function universeFromGalaxy(text: string, path: string): Promise<Universe> {
  const g = JSON.parse(text) as GalaxyDoc;
  const list = await chartedSpace();
  const homeAt = list.find((s) => s.abbreviation === g.home), kept = await keptSector(g.home);
  if (!homeAt) throw new Error(`travellermap.com doesn't list the home sector, ${g.home}`);
  if (!kept) throw new Error(`The home sector, ${homeAt.name}, isn't kept: import it again from travellermap.com`);
  const doc = parseSectorDoc(kept), docs = new Map(doc.subsectors.map((s) => [s.letter.toUpperCase(), s.doc]));
  const sec = sectorOf(doc);
  const home: GalaxySector = { abbr: g.home, name: doc.name || homeAt.name, x: homeAt.x, y: homeAt.y, dx: 0, dy: 0, home: true, subsectorNames: namesOf16(docs) };
  const u0 = build(home.name, path, doc.date, [...sec.worlds], [...sec.routes], doc.charted, docs, surveyOf(kept), g.home);
  const u: Universe = { ...u0, allegianceNames: new Map(u0.allegianceNames), galaxy: { sectors: [home], sectorOf: new Map(), docOf: new Map(), localOf: new Map() } };
  await joinSectors(u, g.sectors.filter((a) => a !== g.home), list);
  return u;
}

const namesOf16 = (docs: ReadonlyMap<string, SubsectorDoc>) => new Map([...docs].map(([l, d]) => [l, d.name.trim() || `Subsector ${l}`]));

// The sectors each universe is joining now: two joins at once (the terminal's own fetch and its storage listener) both
// passed the "already joined" check while waiting for the kept sector, and added its worlds twice. Taken before the
// wait and given back after, joined or not.
const joining = new WeakMap<Universe, Set<string>>();

/**
 * Join kept sectors to the whole galaxy in place, round its home sector: the same universe, more worlds. Everything
 * reads the worlds afresh, and what keeps workings from them (the trade lanes, traffic) notices their number change;
 * so neither window has to reload. The names of those joined.
 */
async function joinSectors(u: Universe, abbrs: readonly string[], list?: readonly ChartedSector[]): Promise<string[]> {
  const gx = u.galaxy;
  if (!gx) return [];
  const home = gx.sectors.find((s) => s.home)!;
  const all = list ?? await chartedSpace();
  const worlds = u.worlds as World[], routes = u.routes as Route[], byHex = u.byHex as Map<string, World>;
  const sectors = gx.sectors as GalaxySector[], bySector = gx.sectorOf as Map<string, GalaxySector>;
  const docOf = gx.docOf as Map<string, SubsectorDoc>, localOf = gx.localOf as Map<string, string>, allegiances = u.allegianceNames as Map<string, string>;
  const joined: string[] = [];
  const busy = joining.get(u) ?? new Set<string>();
  joining.set(u, busy);
  for (const abbr of abbrs) {
    if (sectors.some((s) => s.abbr === abbr) || busy.has(abbr)) continue;
    busy.add(abbr);
    try {
      const at = all.find((s) => s.abbreviation === abbr), kept = await keptSector(abbr);
      if (!at || !kept) continue;
      const doc = parseSectorDoc(kept), docs = new Map(doc.subsectors.map((s) => [s.letter.toUpperCase(), s.doc])), survey = surveyOf(kept);
      const gs: GalaxySector = {
        abbr, name: doc.name || at.name, x: at.x, y: at.y, dx: (at.x - home.x) * 32, dy: (at.y - home.y) * 40, home: false, subsectorNames: namesOf16(docs),
      };
      const keyOf = (local: string) => `${abbr} ${local}`;
      const sec = sectorOf(doc);
      const named = nameUnnamed(sec.worlds, gs.name), names = new Map((doc.charted?.allegiances ?? []).map((a) => [a.code, a.name]));
      for (const at of named.named) (u.namedHere as Set<string>).add(keyOf(at));
      const words = wordsOn(survey, gs.dx, gs.dy);
      (u.labels as Universe["labels"][number][]).push(...words.labels);
      (u.regions as Universe["regions"][number][]).push(...words.regions);
      for (const w of heldAll(named.worlds, names, docs, survey, (hex, sector) => (sector === home.abbr ? hex : `${sector ?? abbr} ${hex}`))) {
        const key = keyOf(w.at), moved: World = { ...w, at: key, hex: { col: w.hex.col + gs.dx, row: w.hex.row + gs.dy } };
        worlds.push(moved);
        byHex.set(key, moved);
        bySector.set(key, gs);
        const d = docs.get(subsectorLetter(w.hex));
        if (d) docOf.set(key, d);
        localOf.set(key, w.at);
      }
      for (const r of sec.routes) routes.push({ ...r, from: keyOf(r.from), to: keyOf(r.to) });
      for (const [code, called] of names) if (!allegiances.has(code)) allegiances.set(code, called);
      sectors.push(gs);
      joined.push(gs.name);
    } finally {
      busy.delete(abbr);
    }
  }
  return joined;
}

/**
 * The whole galaxy grows as the ship travels: the sector `at` is in (during a jump, the one it comes out in), if its
 * eight neighbours aren't all loaded, has those travellermap.com lists fetched, kept and joined to this universe in
 * place; the other windows are told (GALAXY_REV_KEY) and join them too. Nothing reloads. The names of those joined.
 */
export async function growGalaxy(u: Universe, at: string, say: (text: string) => void = () => {}): Promise<string[]> {
  if (!u.galaxy) return [];
  const here = u.galaxy.sectorOf.get(at) ?? u.galaxy.sectors.find((s) => s.home);
  if (!here) return [];
  const have = new Set(u.galaxy.sectors.map((s) => s.abbr)), list = await chartedSpace();
  const want = list.filter((s) => !have.has(s.abbreviation) && Math.abs(s.x - here.x) <= 1 && Math.abs(s.y - here.y) <= 1);
  return addSectors(u, want, list, say);
}

/**
 * Sectors fetched (where they aren't kept), added to the whole galaxy's list and joined in place; the other windows
 * are told (GALAXY_REV_KEY). The names of those joined.
 */
async function addSectors(u: Universe, want: readonly ChartedSector[], list: readonly ChartedSector[], say: (text: string) => void): Promise<string[]> {
  if (!want.length) return [];
  for (const s of want) await sectorText(s, say);
  // The list kept with them, quietly: the windows join them in place rather than reloading (as storeUniverse would).
  const stored = await storedUniverse();
  if (!stored) return [];
  const doc = JSON.parse(stored.text) as GalaxyDoc;
  if (doc.level !== "galaxy") return [];
  doc.sectors = [...new Set([...doc.sectors, ...want.map((s) => s.abbreviation)])];
  await tx("readwrite", (s) => s.put({ path: stored.path, text: JSON.stringify(doc) }, FILE));
  const joined = await joinSectors(u, want.map((s) => s.abbreviation), list);
  try { localStorage.setItem(GALAXY_REV_KEY, String(Date.now())); } catch { /* no storage */ }
  return joined;
}

/**
 * Every sector a game names (its text: the game as saved), fetched and joined to the whole galaxy if it isn't loaded,
 * before the game starts (the user's, 28 November 2026): a saved game loaded after the sectors were cleared, or in a
 * galaxy begun afresh, has the ship somewhere it doesn't yet reach (the Vanguard Reaches, from a new Spinward Marches),
 * and her jobs, course and log name others. Sectors outside the home one are named in the game's world keys
 * ("Vang 2705"); only those travellermap.com lists count. The names of those joined.
 *
 * A universe of one published sector (the developer's default file, read when nothing is kept) with a game that names
 * others: the whole galaxy is made round it and kept, and "reload" says the window must start again in it.
 */
export async function fetchGameSectors(u: Universe, game: string | null, say: (text: string) => void = () => {}): Promise<string[] | "reload"> {
  if (!game) return [];
  const named = new Set([...game.matchAll(/"([A-Z][A-Za-z']{2,3}) \d{4}"/g)].map((m) => m[1]!));
  if (!u.galaxy) {
    if (!named.size) return [];
    const list = await chartedSpace(), home = list.find((s) => s.name === u.name);
    if (!home || !list.some((s) => named.has(s.abbreviation) && s.abbreviation !== home.abbreviation)) return [];
    return (await rehomeGalaxy(home.abbreviation, say)) ? "reload" : [];
  }
  const have = new Set(u.galaxy.sectors.map((s) => s.abbr));
  if ([...named].every((a) => have.has(a))) return [];
  const list = await chartedSpace();
  return addSectors(u, list.filter((s) => named.has(s.abbreviation) && !have.has(s.abbreviation)), list, say);
}

/** The whole galaxy's home sector (travellermap.com's abbreviation), or undefined for a universe of one sector or file. */
export function galaxyHome(u: Universe): string | undefined {
  return u.galaxy?.sectors.find((s) => s.home)?.abbr;
}

/**
 * The whole galaxy made round another home sector (a saved game from a galaxy begun elsewhere: its home sector's
 * worlds have no sector in their keys), the sectors loaded kept, the home fetched if it isn't kept. Both windows reload
 * (UNIVERSE_REV_KEY). In place of a universe of one sector or file, the whole galaxy of that one sector to begin with
 * (fetchGameSectors adds the rest). False if travellermap.com doesn't list that sector.
 */
export async function rehomeGalaxy(home: string, say: (text: string) => void = () => {}): Promise<boolean> {
  const moved = await galaxyMoved(home, say);
  moved?.tell();
  return !!moved;
}

/** The same, the windows not told until `tell`; `undo` puts back what was there, and nobody need know. Null: it couldn't be done. */
export async function galaxyMoved(home: string, say: (text: string) => void = () => {}): Promise<{ tell: () => void; undo: () => Promise<void> } | null> {
  const stored = await storedUniverse().catch(() => null);
  const kept = stored ? JSON.parse(stored.text) as GalaxyDoc | { level?: undefined } : null;
  const doc: GalaxyDoc = kept?.level === "galaxy" ? kept : { level: "galaxy", version: 1, home, sectors: [] };
  if (kept?.level === "galaxy" && doc.home === home) return { tell: () => {}, undo: async () => {} };
  const at = (await chartedSpace()).find((s) => s.abbreviation === home);
  if (!at) return null;
  await sectorText(at, say);
  const next: GalaxyDoc = { ...doc, home, sectors: [home, ...doc.sectors.filter((a) => a !== home)] };
  await tx("readwrite", (s) => s.put({ path: `The whole galaxy, from ${at.name} (travellermap.com)`, text: JSON.stringify(next) }, FILE));
  return {
    tell: () => localStorage.setItem(UNIVERSE_REV_KEY, String(Date.now())),
    undo: async () => { if (stored) await tx("readwrite", (s) => s.put(stored, FILE)); else await tx("readwrite", (s) => s.delete(FILE)); },
  };
}

/** Join to this window's whole galaxy whatever sectors another window has (GALAXY_REV_KEY): their names. */
export async function joinKeptSectors(u: Universe): Promise<string[]> {
  if (!u.galaxy) return [];
  const stored = await storedUniverse();
  if (!stored) return [];
  const doc = JSON.parse(stored.text) as GalaxyDoc;
  return doc.level === "galaxy" ? joinSectors(u, doc.sectors) : [];
}

/** A sector fetched from travellermap.com, made into a sector document (sectorText keeps it): its text. */
export async function fetchSectorAgain(sector: ChartedSector): Promise<string> {
  // The answers as they came as well, for what PlanetHex doesn't read of them (survey.ts).
  const came: Record<"table" | "meta", string> = { table: "", meta: "" };
  const keeping = (what: keyof typeof came) => async (url: string) => { const r = await fetch(url); came[what] = await r.clone().text(); return r; };
  const [table, meta, peoples] = await Promise.all([fetchSectorTable(sector.abbreviation, keeping("table")), fetchMetadata(sector.abbreviation, keeping("meta")), fetchPeoples().catch(() => null)]);
  if (!table.rows.length) throw new Error(`travellermap.com gave no worlds for ${sector.name}`);
  const { doc } = importSector(table.rows, { origin: "travellermap", sector: sector.name, abbreviation: sector.abbreviation, x: sector.x, y: sector.y, milieu: MILIEU }, meta);
  return JSON.stringify({ ...doc, survey: readSurvey(came.table, JSON.parse(came.meta), peoples) });
}

/** The sector of travellermap.com's that the universe is, where it is one alone, imported from there and not a file of the player's own. */
function importedAlone(stored: { path: string; text: string } | null): string | undefined {
  if (!stored?.path.endsWith("(travellermap.com)")) return undefined;
  const doc = JSON.parse(stored.text) as { level?: unknown; source?: { abbreviation?: unknown } };
  return doc.level === "sector" && typeof doc.source?.abbreviation === "string" ? doc.source.abbreviation : undefined;
}

/** How long a sector may take to come before the map site is given up on for now, ms; and how many are asked for at once. */
const SECTOR_WAIT = 12_000, AT_ONCE = 4;
/**
 * Every sector kept from before today's edition (EDITION) fetched again as the game opens, in place: the same worlds, with what was
 * missing. Those of the player's own are left alone. One the site doesn't give stays as it was, to be tried again the next time; after a few in a row it is given up on for now.
 * One window does it, and the other waits for it.
 */
async function upgradeSectors(say: (text: string) => void): Promise<void> {
  const work = async (): Promise<void> => {
    const keys = (await tx("readonly", (s) => s.getAllKeys())).map(String), old: string[] = [];
    for (const k of keys) {
      const abbr = k.startsWith("sector:") ? k.slice("sector:".length) : "";
      if (!abbr || keys.includes(ownKey(abbr))) continue;
      const made = await tx("readonly", (s) => s.get(madeKey(abbr)) as IDBRequest<number | undefined>);
      if ((made ?? 0) >= EDITION) continue;
      const text = await keptSector(abbr);
      if (text && editionOf(text, made) < EDITION) old.push(abbr);
      else if (text) await tx("readwrite", (s) => s.put(EDITION, madeKey(abbr)));
    }
    const stored = await storedUniverse() as { path: string; text: string; made?: number } | null, alone = importedAlone(stored), single = alone && editionOf(stored!.text, stored!.made) < EDITION ? alone : undefined;
    if (!old.length && !single) return;
    say("Bringing the star charts up to date from travellermap.com…");
    const soon = <T>(p: Promise<T>): Promise<T> => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("no answer")), SECTOR_WAIT))]);
    const list = await soon(chartedSpace()), want = list.filter((s) => old.includes(s.abbreviation) || s.abbreviation === single), total = want.length;
    let done = 0, missed = 0;
    const next = async (): Promise<void> => {
      for (let s = want.shift(); s && missed < AT_ONCE; s = want.shift()) try {
        const { abbreviation: abbr } = s, text = await soon(fetchSectorAgain(s));
        if (old.includes(abbr)) await keepSector(abbr, text);
        if (abbr === single) await tx("readwrite", (x) => x.put({ path: stored!.path, text, made: editionOf(text) }, FILE));
        say(`Bringing the star charts up to date from travellermap.com: ${s.name}, ${++done} of ${total}…`);
        missed = 0;
      } catch { missed++; }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, next));
  };
  if (navigator.locks) await navigator.locks.request("traveller1.sectors", work); else await work();
}

/**
 * Fetch every sector kept from travellermap.com again, in place: the same sectors, keys and hexes, so the whole galaxy,
 * the game and the ship's place in it are kept, but each made by today's importer (PlanetHex now keeps the published
 * base letters: bases.ts). A single sector imported from travellermap.com (the universe itself) is fetched again too;
 * a PlanetHex file of the player's own is left alone. Both windows reload. The names of those fetched.
 */
export async function refreshFetchedSectors(say: (text: string) => void = () => {}): Promise<string[]> {
  const keys = (await tx("readonly", (s) => s.getAllKeys())).filter((k): k is string => typeof k === "string" && k.startsWith("sector:"));
  const list = await chartedSpace();
  const done: string[] = [];
  // Fetched first, then kept: travellermap.com out of reach part-way, nothing is half changed.
  const fresh: [string, string][] = [];
  for (const key of keys) {
    const at = list.find((s) => sectorKey(s.abbreviation) === key);
    if (!at) continue;
    say(`Fetching ${at.name} from travellermap.com…`);
    fresh.push([key, await fetchSectorAgain(at)]);
    done.push(at.name);
  }
  const stored = await storedUniverse();
  let single: { path: string; text: string } | null = null;
  if (stored) {
    const doc = JSON.parse(stored.text) as { level?: unknown; source?: { origin?: unknown; abbreviation?: unknown } };
    const abbr = doc.level === "sector" && doc.source?.origin === "travellermap" ? doc.source.abbreviation : undefined;
    const at = typeof abbr === "string" ? list.find((s) => s.abbreviation === abbr) : undefined;
    if (at) {
      say(`Fetching ${at.name} from travellermap.com…`);
      single = { path: stored.path, text: await fetchSectorAgain(at) };
      if (!done.includes(at.name)) done.push(at.name);
    }
  }
  for (const [key, text] of fresh) await keepSector(key.slice("sector:".length), text);
  // A sector of the player's own (replaceSector) is travellermap.com's again.
  for (const key of keys) await tx("readwrite", (s) => s.delete(`own:${key.slice("sector:".length)}`));
  if (single) await tx("readwrite", (s) => s.put(single, FILE));
  localStorage.setItem(UNIVERSE_REV_KEY, String(Date.now()));
  return done;
}

/** The sectors a PlanetHex file of the player's own could take the place of: every one of the setting's, by name. */
export async function replaceableSectors(): Promise<ChartedSector[]> {
  return [...await chartedSpace()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The sectors the player has put a PlanetHex file of their own in place of: the sector and the file's name. */
export async function ownSectors(): Promise<{ abbr: string; path: string }[]> {
  const keys = (await tx("readonly", (s) => s.getAllKeys())).filter((k): k is string => typeof k === "string" && k.startsWith("own:"));
  const out: { abbr: string; path: string }[] = [];
  for (const k of keys) {
    const v = await tx("readonly", (s) => s.get(k) as IDBRequest<{ path?: string } | undefined>);
    out.push({ abbr: k.slice("own:".length), path: v?.path ?? "a PlanetHex file" });
  }
  return out;
}

/** The travellermap.com sector a PlanetHex sector file says it was made from, if it says. */
export function sourceSectorOf(text: string): string | undefined {
  const doc = JSON.parse(text) as { source?: { abbreviation?: unknown } };
  return typeof doc.source?.abbreviation === "string" ? doc.source.abbreviation : undefined;
}

/**
 * A PlanetHex sector of the player's own in place of one of the whole galaxy's (the user's design, 25 November 2026:
 * Foreven is meant to be the players' to make, its stars where they are and the worlds their own, or another map
 * altogether). Kept where travellermap.com's copy was, so the rest of the galaxy stays as it is and the sector is in
 * the galaxy now, not only when the ship comes near. Refresh fetched sectors and Forget fetched sectors put
 * travellermap.com's back. A ship left somewhere that isn't there any more is put in orbit round the nearest world
 * as the game loads (shared/newgame.ts startState). Both windows reload. The sector's name.
 */
export async function replaceSector(abbr: string, path: string, text: string): Promise<string> {
  const level = (JSON.parse(text) as { level?: unknown }).level;
  if (level !== "sector") throw new Error(`${path} is a PlanetHex ${String(level)}, not a sector of sixteen subsectors`);
  parseSectorDoc(text);
  const at = (await chartedSpace()).find((s) => s.abbreviation === abbr);
  if (!at) throw new Error(`travellermap.com doesn't list a sector ${abbr}`);
  const stored = await storedUniverse();
  const galaxy = stored ? (JSON.parse(stored.text) as GalaxyDoc & { level?: unknown }) : null;
  if (!stored || galaxy?.level !== "galaxy") throw new Error("Only in the whole galaxy: import a sector from travellermap.com with Whole galaxy ticked");
  await tx("readwrite", (s) => s.put(text, sectorKey(abbr)));
  await tx("readwrite", (s) => s.put({ path }, ownKey(abbr)));
  await tx("readwrite", (s) => s.delete(madeKey(abbr)));
  if (!galaxy.sectors.includes(abbr)) await tx("readwrite", (s) => s.put({ path: stored.path, text: JSON.stringify({ ...galaxy, sectors: [...galaxy.sectors, abbr] }) }, FILE));
  localStorage.setItem(UNIVERSE_REV_KEY, String(Date.now()));
  return at.name;
}

/**
 * Forget every sector fetched from travellermap.com, and its lists of sectors: they are fetched afresh when next needed.
 * Playing in the whole galaxy, that is the universe too (it is made of them), so the game goes back to the default
 * file, or a first run's choice; a single sector imported, or a file loaded, is kept whole and stays. Both windows
 * reload. How many sectors were forgotten.
 */
export async function forgetFetchedSectors(): Promise<number> {
  const keys = await tx("readonly", (s) => s.getAllKeys());
  // A sector of the player's own (replaceSector) goes with them: travellermap.com's comes back when it is fetched.
  const fetched = keys.filter((k) => typeof k === "string" && (k.startsWith("sector:") || k.startsWith("own:") || k.startsWith("made:") || k === CATALOGUE_KEY || k === CHARTED_KEY));
  for (const k of fetched) await tx("readwrite", (s) => s.delete(k));
  const stored = await storedUniverse();
  if (stored && (JSON.parse(stored.text) as { level?: unknown }).level === "galaxy") await tx("readwrite", (s) => s.delete(FILE));
  localStorage.setItem(UNIVERSE_REV_KEY, String(Date.now()));
  return fetched.filter((k) => String(k).startsWith("sector:")).length;
}

/**
 * A world by what the player typed: its name or hex, else a name starting with that, else one with it anywhere. Of two
 * with one name (the Marches have two Heronis), one we have business at (`wanted`, hexes) first.
 */
export function worldNamed(u: Universe, text: string, wanted: readonly string[] = []): World | undefined {
  const q = text.trim().toLowerCase();
  const same = u.worlds.filter((x) => x.name.toLowerCase() === q || x.at.toLowerCase() === q);
  return same.find((x) => wanted.includes(x.at)) ?? same[0]
    ?? u.worlds.find((x) => x.name.toLowerCase().startsWith(q)) ?? u.worlds.find((x) => x.name.toLowerCase().includes(q));
}
