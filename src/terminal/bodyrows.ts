/**
 * What is known of a body or a system, for the panels that show one.
 */
import { dayOf } from "../shared/calendar";
import { esc } from "../shared/text";
import { goalsOf } from "../shared/missionplay";
import { S } from "./session";
import { systemOfWorld } from "../shared/universe";
import { portOf, type Body } from "../shared/bodies";
import { periodDaysOf, type StarSystem } from "@planethex/gen/system";
import { starsLabel } from "@planethex/gen/star";
import { lastScan } from "../shared/scan";
import { kmText } from "../shared/distance";

/** What each kind of body is called. */
const KIND: Record<string, string> = { world: "World", belt: "Asteroid belt", moon: "Moon", highport: "Orbital starport", naval: "Naval station, restricted", scout: "Scout station, restricted" };

/** A body's name and profile, at the head of its panel. */
export const bodyHead = (b: Body): string => `<p class="world"><b>${esc(b.name)}</b>${b.uwp ? ` <span class="uwp">${b.uwp}</span>` : ""}</p>`;

/** What is known of a body: what it is, its orbit, size, port, moons and scan. `portNote` and `away`: what the ship's own system adds. */
export function bodyRows(system: StarSystem, bodies: Body[], b: Body, portNote = "", away = ""): string {
  const c = b.orbit.content, moons = bodies.filter((m) => m.parent === b && m.kind === "moon"), p = portOf(b);
  const kind = b.kind === "giant" && c.kind === "giant" ? (c.large ? "Large gas giant" : "Small gas giant") : KIND[b.kind] ?? b.kind;
  return `<dt>Type</dt><dd>${kind}${b.parent ? ` <span class="m">of ${esc(b.parent.name)}</span>` : ""}</dd>
    ${b.parent
      ? `<dt>Orbit</dt><dd>${kmText(b.orbitKm ?? 0)} from ${esc(b.parent.name)}</dd>`
      : `<dt>Orbit</dt><dd>${b.orbit.au.toFixed(2)} AU, year ${Math.round(periodDaysOf(system, b.orbit.au))} days</dd>`}
    ${b.diameterKm ? `<dt>Diameter</dt><dd>${kmText(b.diameterKm)}</dd>` : ""}
    ${p ? `<dt>Port</dt><dd>${p}${portNote}</dd>` : ""}
    ${away}
    ${moons.length ? `<dt>Moons</dt><dd>${moons.map((m) => esc(m.name)).join(", ")}</dd>` : ""}
    ${b.kind === "giant" ? `<dt>Fuel</dt><dd>can be skimmed</dd>` : ""}
    ${scannedRow(b)}`;
}

/** The system as a whole: its stars, and how many bodies, gas giants and belts. */
export function systemRows(system: StarSystem, names: ReturnType<typeof systemOfWorld>["names"], bodies: Body[]): string {
  return `<p class="world"><b>${esc(names.system)}</b> <span class="uwp">${starsLabel(system.stars)}</span></p>
    <dl>
      <dt>Bodies</dt><dd>${system.orbits.filter((o) => o.content.kind !== "empty").length} in ${system.orbits.length} orbits</dd>
      <dt>Gas giants</dt><dd>${system.placed.gasGiants}, ${bodies.filter((m) => m.kind === "moon").length} moons</dd>
      <dt>Belts</dt><dd>${system.placed.belts}</dd>
    </dl>`;
}

/**
 * A body's detailed scan (scan.ts), on Piloting's panel for it or for the ship where she is (`named`, the body named):
 * when, if it has been scanned; nothing if not.
 */
export function scannedRow(b: Body, named = false): string {
  const g = S.game!, s = b.seed ? lastScan(g.ship.scans, b.seed, g.date) : null;
  // A survey of this body, or of its whole system (patrons.ts): who wants it, until it's done.
  const job = b.seed ? (g.ship.patrons ?? []).find((p) => p.taken && !p.done && p.mission.kind === "survey" && (p.mission.seed === b.seed || !!p.mission.seeds?.includes(b.seed!))) : undefined;
  const thisDone = job?.mission.seeds ? !!s?.ok && dayOf(s.date) >= dayOf(job.taken!) : !!job && goalsOf(g, job).every((x) => x.done);
  const wanted = job && !thisDone ? `<dt>Mission</dt><dd class="mission-note">${named ? `${esc(b.name)}: ` : ""}a Detailed Scan for ${esc(job.who)} (Sensors)</dd>` : "";
  if (!s?.ok) return wanted;
  return `${wanted}<dt>Scanned</dt><dd>${named ? `${esc(b.name)}, ` : ""}${s.date} <span class="m">${s.holds ? `settlements on the Planet map until ${s.until}` : "out of date now"}</span></dd>`;
}
