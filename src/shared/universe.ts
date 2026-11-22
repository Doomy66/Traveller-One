/**
 * The universe the game is played in: a PlanetHex document, read whole.
 *
 * Either a .sector (sixteen subsectors, such as an imported Spinward Marches)
 * or a single .subsector. PlanetHex builds everything from it the way its own
 * app does: the subsector worlds from the document, and each system from the
 * world's seed with the published profile, PBG and stars laid on top.
 */
import { parseSectorDoc, sectorOf, type SectorDoc } from "@planethex/sector";
import { parseSubsectorDoc, savedSystem, subsectorOf, type SubsectorDoc } from "@planethex/subsector";
import { newSystemDoc, savedWorld, systemOf } from "@planethex/system";
import type { Planet } from "@planethex/planet";
import { namesOf, type StarSystem, type SystemNames } from "@planethex/gen/system";
import { pbgOf, type Route, type SubsectorWorld } from "@planethex/gen/subsector";
import { starsFor, starsLabel } from "@planethex/gen/star";
import { hexDistance, subsectorLetter } from "@planethex/location";
import type { BorderPath, ChartedMap } from "@planethex/charted-map";
import { dayFromEpoch, dateOrEpoch } from "@planethex/traveller";
import { fetchCatalogue, fetchMetadata, fetchSectorTable, MILIEU, type CataloguedSector } from "@planethex/io/travellermap";
import { importSector } from "@planethex/io/charted";
import { chooseSector } from "./firstrun";

export type World = SubsectorWorld;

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
}

let loading: Promise<Universe> | null = null;

/**
 * The universe, read once per page. `say` hears what is happening while it takes a while (a first run, fetching the
 * sector from travellermap.com).
 */
export function loadUniverse(say: (text: string) => void = () => {}): Promise<Universe> {
  loading ??= read(say).then(({ path, text }) => fromText(text, path));
  return loading;
}

async function read(say: (text: string) => void): Promise<{ path: string; text: string }> {
  // A file loaded on the Settings tab (or fetched on a first run) comes first.
  const stored = await storedUniverse().catch(() => null);
  if (stored) return stored;
  // Then the default file on disk, where there is one.
  const local = await defaultFile().catch(() => null);
  if (local) return local;
  // A first run with neither: a sector the player picks, from travellermap.com, kept for next time.
  return fetchDefaultSector(say);
}

/** The default universe file, or null where there is none: from Electron, or the dev server in a plain browser. */
async function defaultFile(): Promise<{ path: string; text: string } | null> {
  if (window.traveller) return window.traveller.readUniverse();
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
async function fetchDefaultSector(say: (text: string) => void): Promise<{ path: string; text: string }> {
  try {
    const got = await pickUniverse((t) => say(`First run: ${t}`), DEFAULT_SECTOR, false);
    if (!got) throw new Error("nothing was chosen");
    await storeUniverse(got.path, got.text);
    return got;
  } catch (err) {
    throw new Error(`There is no universe file yet, and the sector couldn't be fetched from travellermap.com (${err instanceof Error ? err.message : String(err)}). Check the internet connection and start again.`);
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
export async function pickUniverse(say: (text: string) => void, start: string, cancellable = true): Promise<{ path: string; text: string } | null> {
  say("Asking travellermap.com which sectors there are…");
  let sectors: CataloguedSector[] = [], offline = "";
  try {
    sectors = await fetchCatalogue();
  } catch (err) {
    offline = `travellermap.com can't be reached (${err instanceof Error ? err.message : String(err)}), so only a file of your own can be picked. Check the internet connection and start again to see the published sectors.`;
  }
  say("Choose a sector.");
  const first = sectors.find((s) => s.abbreviation === start || s.name === start) ?? sectors.find((s) => s.abbreviation === DEFAULT_SECTOR) ?? sectors[0];
  const chosen = await chooseSector(sectors, first?.abbreviation ?? "", cancellable, (text, name) => void fromText(text, name), offline);
  if (!chosen) return null;
  if (chosen.kind === "file") return { path: chosen.name, text: chosen.text };
  const sector = chosen.sector;
  say(`Fetching ${sector.name} from travellermap.com…`);
  const [table, meta] = await Promise.all([fetchSectorTable(sector.abbreviation), fetchMetadata(sector.abbreviation)]);
  const { doc } = importSector(table.rows, { origin: "travellermap", sector: sector.name, abbreviation: sector.abbreviation, x: sector.x, y: sector.y, milieu: MILIEU }, meta);
  return { path: `${sector.name} (travellermap.com)`, text: JSON.stringify(doc) };
}

// ---- A universe file loaded on the Settings tab -------------------------------
// Kept in IndexedDB (a sector file is half a megabyte, too much for
// localStorage); both windows read it from there. Changing it bumps a key in
// localStorage so the other window knows to reload.

export const UNIVERSE_REV_KEY = "traveller1.universe.rev";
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
  const u = fromText(text, path);
  await tx("readwrite", (s) => s.put({ path, text }, FILE));
  localStorage.setItem(UNIVERSE_REV_KEY, String(Date.now()));
  return u;
}

/** Go back to the default universe file. */
export async function clearStoredUniverse(): Promise<void> {
  await tx("readwrite", (s) => s.delete(FILE));
  localStorage.setItem(UNIVERSE_REV_KEY, String(Date.now()));
}

export function fromText(text: string, path: string): Universe {
  const level = (JSON.parse(text) as { level?: unknown }).level;
  if (level === "sector") return fromSector(parseSectorDoc(text), path);
  if (level === "subsector") return fromSubsector(parseSubsectorDoc(text), path);
  throw new Error(`${path} is a PlanetHex ${String(level)}, not a sector or subsector.`);
}

function fromSector(doc: SectorDoc, path: string): Universe {
  const sector = sectorOf(doc);
  const docs = new Map(doc.subsectors.map((s) => [s.letter.toUpperCase(), s.doc]));
  return build(doc.name, path, doc.date, sector.worlds, sector.routes, doc.charted, docs);
}

function fromSubsector(doc: SubsectorDoc, path: string): Universe {
  const sub = subsectorOf(doc);
  return build(doc.name, path, doc.date, sub.worlds, sub.routes, doc.charted, new Map([[doc.letter.toUpperCase(), doc]]));
}

function build(
  name: string, path: string, date: string, worlds: readonly World[], routes: readonly Route[],
  charted: ChartedMap | undefined, docs: Map<string, SubsectorDoc>,
): Universe {
  const subsectorNames = new Map<string, string>();
  for (const [letter, d] of docs) subsectorNames.set(letter, d.name.trim() || `Subsector ${letter}`);
  return {
    name,
    path,
    date,
    worlds,
    byHex: new Map(worlds.map((w) => [w.at, w])),
    routes,
    borders: charted?.borders ?? [],
    subsectorNames,
    allegianceNames: new Map((charted?.allegiances ?? []).map((a) => [a.code, a.name])),
    subsectorDocs: docs,
  };
}

/** Jump distance in parsecs, by PlanetHex's hex rule. */
export function parsecs(a: World, b: World): number {
  return hexDistance(a.hex, b.hex);
}

export function subsectorOfWorld(u: Universe, w: World): string {
  return u.subsectorNames.get(subsectorLetter(w.hex)) ?? "";
}

export interface SystemView {
  system: StarSystem;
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
  const doc = u.subsectorDocs.get(subsectorLetter(w.hex));
  const sys = (doc && savedSystem(doc, w.at)) ?? newSystemDoc(w.systemSeed, w.name);
  sys.mainWorldUwp = w.uwp;
  sys.mainWorldPbg = pbgOf(w);
  sys.name = w.name;
  sys.hex = w.at;
  sys.date = date;
  // The stars the sector lists, where the document has not already set them.
  if (sys.star === null) {
    const listed = starsLabel(w.stars);
    if (listed !== starsLabel(starsFor(sys.seed))) sys.star = listed;
  }
  // PlanetHex places every body by the date (whole days from its epoch); the
  // game's hour is added as a fraction of a day so bodies move with the clock.
  const built = systemOf(sys);
  const system = { ...built, atDay: dayOf(date) + hour / 24 };
  const view = { system, names: namesOf(system, w.name) };
  systems.set(key, view);
  return view;
}

/**
 * A world of a system as somebody worked it up in PlanetHex and saved it in the universe document (its system carries
 * it, by seed: PlanetHex AppSpec 4.1.2), with what they wrote on it: its points of interest, its notes among them.
 * Undefined for a world nobody has touched.
 */
export function savedWorldOf(u: Universe, w: World, seed: string): Planet | undefined {
  const doc = u.subsectorDocs.get(subsectorLetter(w.hex));
  const sys = doc && savedSystem(doc, w.at);
  return sys ? savedWorld(sys, seed) : undefined;
}

/**
 * A world's published remarks (the T5 Second Survey's: "Ri Pa Ph An Cp" for Regina), as PlanetHex's import keeps them,
 * in its hex's note in the sector document ("Published remarks: ..."; io/charted.ts). None for a generated world.
 */
export function remarksOf(u: Universe, w: World): string[] {
  const note = u.subsectorDocs.get(subsectorLetter(w.hex))?.overrides.find((o) => o.at === w.at)?.note ?? "";
  const m = /Published remarks:\s*(.*)/.exec(note);
  return m ? m[1]!.trim().split(/\s+/) : [];
}

/** Days since the PlanetHex epoch for an imperial date string. */
export function dayOf(date: string): number {
  return dayFromEpoch(dateOrEpoch(date));
}
