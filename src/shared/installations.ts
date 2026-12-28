/**
 * What there is at a world besides its starport and the Navy's and Scouts' stations (the user's, 28 December 2026): army
 * bases, research stations and prisons where the published map marks them (Bases M; Remarks Rs and Px), and army bases,
 * defence bases and maintenance facilities where the port's feature is an installation (Companion pp134, 138-140: the map
 * marks none of the last two). They stand on the ground well away from the starport; at a belt, in orbit. A research station
 * is somewhere odd in the system (researchSeat).
 * What each is for: jobs on foot at them (sitejobs.ts), army surplus (ground/permits.ts), and the overhaul (upkeep.ts).
 */
import { isStation, type Body } from "./bodies";
import { portFeature, type PortInstallation } from "./ports";
import { mixedUnit } from "./seeded";
import type { World } from "./universe";

export type InstallationKind = PortInstallation | "research" | "prison";
export interface Installation { kind: InstallationKind; /** "the Vip army base", "Research Station Beta". */ name: string; /** On the ground, or, at a belt, which has none, a station there; for a research station see researchSeat. */ from: "ground" | "orbit" }

/** Each kind's mark on the star map, what it is called, and what it is good for, for the player. */
export const INSTALLATION_MARK: Readonly<Record<InstallationKind, { glyph: string; ink: string; name: string; text: string }>> = {
  army: { glyph: "■", ink: "#a9c77a", name: "Army base", text: "away from the starport, with a port of its own. Surplus arms and armour for anyone who served in an army or the Marines, or in good standing here with the Navy or the Scouts" },
  defence: { glyph: "■", ink: "#a9c77a", name: "Defence base", text: "missiles, fighters and patrol craft to guard the system, away from the starport" },
  maintenance: { glyph: "⚙", ink: "#8fc7d8", name: "Maintenance facility", text: "does the annual overhaul in one week, not two, and every repair, whatever the class of the port" },
  research: { glyph: "⌬", ink: "#7fd6c2", name: "Research station", text: "secret work, and guarded, somewhere out of the way in the system" },
  prison: { glyph: "▦", ink: "#c9b08a", name: "Prison", text: "an exile camp or a prison, a long way from anywhere" },
};

/** The research stations' Greek letters, as the map has them: "RsB" is Research Station Beta. */
const GREEK: Readonly<Record<string, string>> = { A: "Alpha", B: "Beta", G: "Gamma", D: "Delta", E: "Epsilon", Z: "Zeta", H: "Eta", T: "Theta", I: "Iota", K: "Kappa", L: "Lambda", M: "Mu", N: "Nu", X: "Xi", O: "Omicron", P: "Pi", R: "Rho", S: "Sigma", U: "Upsilon", F: "Phi", C: "Chi", Y: "Psi", W: "Omega" };

const made = new WeakMap<World, Installation[]>();
/** Every installation at a world, those the map marks first. */
export function installationsAt(w: World): readonly Installation[] {
  const had = made.get(w);
  if (had) return had;
  const from = w.uwp.charAt(1) === "0" ? "orbit" : "ground", out: Installation[] = [];
  const add = (kind: InstallationKind, name = `the ${w.name} ${INSTALLATION_MARK[kind].name.toLowerCase()}`) => { if (!out.some((x) => x.kind === kind)) out.push({ kind, name, from }); };
  if (w.publishedBases?.includes("M")) add("army");
  for (const r of w.remarks ?? []) {
    const letter = /^Rs([A-Z]?)$/.exec(r)?.[1];
    if (letter !== undefined) add("research", GREEK[letter] ? `Research Station ${GREEK[letter]}` : undefined);
    else if (r === "Px") add("prison");
  }
  const port = portFeature(w)?.installation;
  if (port) add(port);
  made.set(w, out);
  return out;
}
export const installationAt = (w: World, kind: InstallationKind): Installation | undefined => installationsAt(w).find((x) => x.kind === kind);
/** Where the Traveller Wiki's pages put the research stations of the Spinward Marches, Trojan Reach and Deneb, if they say: out in the wilds of the main world, round a gas giant, or on a gas giant's moon. */
const SEATS: Readonly<Record<string, "main" | "giant" | "moon">> = { "Vreibefger RsE": "main", "Vanejen RsG": "main", "Froin RsZ": "main", "Judice RsT": "main", "Saarinen RsE": "main", "627-301 RsB": "giant", "Yori RsB": "moon" };
/**
 * The body a research station is on or round: where it is known to be, else, by the seed, somewhere odd (the user's, 28 December 2026):
 * not the main world, and somewhere nobody lives if there is such a place. The main world only where there is nowhere else.
 */
export function researchSeat(w: World, bodies: readonly Body[]): Body | null {
  const known = SEATS[`${w.name} ${w.remarks?.find((r) => /^Rs/.test(r)) ?? ""}`], all = bodies.filter((b) => !isStation(b)), main = all.find((b) => b.main) ?? null;
  if (known === "main") return main;
  const odd = all.filter((b) => !b.main), fit = known === "giant" ? odd.filter((b) => b.kind === "giant") : known === "moon" ? odd.filter((b) => b.kind === "moon" && b.parent?.kind === "giant") : [], empty = odd.filter((b) => (b.uwp?.charAt(4) ?? "0") === "0");
  const from = fit.length ? fit : empty.length ? empty : odd;
  return from[Math.floor(mixedUnit(`${w.seed}|research`) * from.length)] ?? main;
}
/** An army or a defence base: soldiers, and what they guard. */
export const garrisonAt = (w: World): Installation | undefined => installationAt(w, "army") ?? installationAt(w, "defence");

/** Whether the map marks a site of the Ancients in the system (Remarks An): somewhere in it are their ruins (ruins.ts). */
export const ancientSite = (w: World): boolean => !!w.remarks?.includes("An");

/** Whether the map has it as a reserve (Remarks Re): set aside, with whatever lives there, and nobody to land away from the port. */
export const isReserve = (w: World): boolean => !!w.remarks?.includes("Re");
