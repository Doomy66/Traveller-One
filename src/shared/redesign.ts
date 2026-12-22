/**
 * The ship drawn again in the Ship Designer and brought back (the user's, 22 December 2026): what a refit of her comes
 * to beyond the fittings Engineering's own page changes (refit.ts), read from the design sheet's own priced lines, so
 * anything the designer can change is priced by the designer's rules.
 *
 * The book (High Guard p72, Refitting Ships): the hull, her armour and anything built into her can't be changed. The
 * power plant, the drives, spinal mounts and launch tubes are a major refit: half the old one's price to take out, one
 * and a half times the new one's to take out and fit another, never bigger than what was there; a jump drive only at a
 * class A starport. The rest is a minor refit, as on Engineering's page.
 *
 * What isn't a yard's work stays as the ship has it (asDrawn): her software and ammunition are bought at Engineering, and
 * how she is crewed is chosen in Settings. Her crew list, her floor plan and her description come back as drawn, free.
 */
import type { Sheet, SheetLine } from "@shipdesign/engine/sheet";
import type { Design } from "@shipdesign/engine/design";

export type OtherCat = "plant" | "thrust" | "jump" | "spinal" | "launch" | "heavy" | "bridge" | "craft" | "other";
export const OTHER_LABEL: Record<OtherCat, string> = {
  plant: "Power plant", thrust: "Manoeuvre drive", jump: "Jump drive", spinal: "Spinal mount", launch: "Launch tubes",
  heavy: "Bays, screens and point defence", bridge: "Bridge", craft: "Craft and berths", other: "Other fittings",
};
/** A major refit's: dearer, and never bigger than before. */
export const MAJOR: ReadonlySet<string> = new Set<OtherCat>(["plant", "thrust", "jump", "spinal", "launch"]);

/** What a change comes to: what goes in and what it costs, what comes out and what that cost (MCr). */
export interface Change { cat: OtherCat; fit?: string; fitCr: number; out?: string; outCr: number; why?: string }

/** The same whatever order it was written in, and whether a thing left out is left out or undefined. */
const plain = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v) ?? "";
const same = (a: unknown, b: unknown) => plain(a) === plain(b);

/** The systems Engineering's page writes and prices itself (refit.ts Fit). */
const PRICED = new Set(["medicalBay", "mineralDetectionSuite", "miningDrones", "armoury", "breachingTube", "brig", "countermeasuresSuite", "militaryCountermeasuresSuite",
  "fuelProcessor", "barracks", "concealedCompartment", "fuelTankCompartment", "repairDrones"]);

interface Fixture { cat: OtherCat; label: string; tons: number; cost: number; choice: string }

/** A design's fittings that Engineering's page doesn't price, by what they are, not where they stand in the list. */
function fixturesOf(d: Design, s: Sheet): Map<string, Fixture> {
  const out = new Map<string, Fixture>();
  const add = (id: string, cat: OtherCat, l: SheetLine, choice: unknown) => {
    const was = out.get(id), tons = l.tons ?? 0, cost = l.cost ?? 0;
    out.set(id, was ? { ...was, label: was.label === l.label ? was.label : `${was.label}, ${l.label}`, tons: was.tons + tons, cost: was.cost + cost, choice: was.choice + plain(choice) }
      : { cat, label: l.label, tons, cost, choice: plain(choice) });
  };
  for (const l of s.lines) {
    const [kind, at, part] = l.key.split(":") as [string, string?, string?];
    if (kind === "jump") add(kind, "jump", l, d.jump);
    else if (kind === "manoeuvre") add(kind, "thrust", l, d.manoeuvre);
    else if (kind === "reaction") add(kind, "thrust", l, d.reaction);
    else if (kind === "highBurn") add(kind, "thrust", l, d.highBurnThruster);
    // The weeks it runs are its fuel's, below.
    else if (kind === "powerPlant") add(kind, "plant", l, { ...d.powerPlant, weeks: 0 });
    else if (kind === "bridge") add(kind, "bridge", l, d.bridge);
    else if (kind === "commonAreas") add(kind, "other", l, d.commonAreaTons);
    else if (kind === "emergencyLowBerths") add(kind, "other", l, d.emergencyLowBerths);
    else if (kind === "capacitors") add(kind, "other", l, d.extraCapacitorTons);
    else if (kind === "automation") add(kind, "other", l, d.automation);
    else if (kind === "craft") { const c = d.craft?.[Number(at)]; add(`${part ?? "craft"}:${c?.label}:${c?.berth}`, "craft", l, c); }
    else if (kind === "weapon") {
      const w = d.weapons?.[Number(at)];
      if (!w || w.kind === "turret" || w.kind === "barbette") continue;
      const id = w.kind === "bay" ? `${w.size}:${w.weapon}` : w.kind === "pointDefence" ? `${w.battery}:${w.type}` : w.kind === "screen" ? w.screen : w.kind;
      add(`weapon:${id}`, w.kind === "spinal" ? "spinal" : "heavy", l, w);
    } else if (kind === "system") {
      const x = d.systems?.[Number(at)];
      if (!x || "fuelScoops" in x) continue;
      const id = "flat" in x ? x.flat : "perTon" in x ? x.perTon : "perHullTon" in x ? x.perHullTon : "solar" in x ? `${x.solar}:${part}` : x.custom.label;
      if (!PRICED.has(id)) add(`system:${id}`, /^(launchTube|recoveryDeck)$/.test(id) ? "launch" : "other", l, x);
    }
  }
  return out;
}

const about = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Every change between two designs that Engineering's page doesn't price. `sheets`: the two designs' own. */
export function changesOf(was: Design, now: Design, sheets: readonly [Sheet, Sheet]): Change[] {
  const a = fixturesOf(was, sheets[0]), b = fixturesOf(now, sheets[1]), out: Change[] = [];
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(id), y = b.get(id);
    if (x && y && (x.choice === y.choice || (about(x.cost, y.cost) && about(x.tons, y.tons) && x.label === y.label))) continue;
    const cat = (y ?? x)!.cat;
    if (!MAJOR.has(cat) && x && y && x.tons > 0 && y.tons > 0 && about(x.cost / x.tons, y.cost / y.tons)) {
      // More or less of the same: only the difference is work, as with staterooms.
      const grown = y.tons > x.tons, of = `${Math.round(Math.abs(y.tons - x.tons) * 100) / 100} t of ${y.label}`;
      out.push(grown ? { cat, fit: of, fitCr: y.cost - x.cost, outCr: 0 } : { cat, out: of, fitCr: 0, outCr: x.cost - y.cost });
      continue;
    }
    const bigger = MAJOR.has(cat) && y && y.tons > (x?.tons ?? 0) + 1e-6;
    out.push({ cat, ...(y ? { fit: y.label } : {}), fitCr: y?.cost ?? 0, ...(x ? { out: x.label } : {}), outCr: x?.cost ?? 0,
      ...(bigger ? { why: x ? `${y.label} takes ${y.tons} t; what it replaces takes ${x.tons} t, and a refit can't make it bigger (High Guard p72).`
        : `She has nothing for ${y.label} to replace: a refit can't add one (High Guard p72).` } : {}) });
  }
  return out;
}

/** Why a design can't be a refit of the ship: her hull or her armour is another (none: it can). */
export function notHer(was: Design, now: Design): string[] {
  const why: string[] = [];
  if (was.hull.tons !== now.hull.tons) why.push(`She is ${was.hull.tons} tons and this is ${now.hull.tons}: a refit can't change the hull (High Guard p72).`);
  else if (!same(was.hull, now.hull)) why.push("Her hull's shape, structure and coatings are built in: a refit can't change them (High Guard p72).");
  if (!same(was.armour, now.armour)) why.push("Her armour is part of the hull: a refit can't change it (High Guard p72).");
  return why;
}

/** A design from the designer as a refit of the ship: what isn't the yard's to change is kept as she has it. */
export function asDrawn(was: Design, now: Design): Design {
  const { software: _s, ordnance: _o, military: _m, standardDesign: _d, ...rest } = now;
  const kept = { software: was.software, ordnance: was.ordnance, military: was.military, standardDesign: was.standardDesign };
  return { ...rest, tl: was.tl, ...Object.fromEntries(Object.entries(kept).filter(([, v]) => v !== undefined)) } as Design;
}

/** Whether two designs differ at all: a crew list or a floor plan alone is no yard work, but is kept. */
export const differs = (a: Design, b: Design): boolean => !same({ ...a, version: 0 }, { ...b, version: 0 });
