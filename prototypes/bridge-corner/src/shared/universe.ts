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
import { newSystemDoc, systemOf } from "@planethex/system";
import { namesOf, type StarSystem, type SystemNames } from "@planethex/gen/system";
import { pbgOf, type Route, type SubsectorWorld } from "@planethex/gen/subsector";
import { starsFor, starsLabel } from "@planethex/gen/star";
import { hexDistance, subsectorLetter } from "@planethex/location";
import type { BorderPath, ChartedMap } from "@planethex/charted-map";
import { dayFromEpoch, dateOrEpoch } from "@planethex/traveller";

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

/** The universe, read once per page. */
export function loadUniverse(): Promise<Universe> {
  loading ??= read().then(({ path, text }) => fromText(text, path));
  return loading;
}

async function read(): Promise<{ path: string; text: string }> {
  if (window.traveller) return window.traveller.readUniverse();
  // Browser-only mode: the dev server hands the file over.
  const res = await fetch("/universe");
  if (!res.ok) throw new Error(`No universe file: ${await res.text()}`);
  return { path: decodeURIComponent(res.headers.get("X-Universe-Path") ?? "universe"), text: await res.text() };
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

/** Days since the PlanetHex epoch for an imperial date string. */
export function dayOf(date: string): number {
  return dayFromEpoch(dateOrEpoch(date));
}
