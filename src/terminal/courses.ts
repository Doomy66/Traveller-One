/**
 * Piloting's courses: the ship where she is now, and the buttons that take her somewhere.
 */
import { cr, esc, possessive } from "../shared/text";
import { corsairToll } from "../shared/corsairstanding";
import { baseHostile } from "../shared/basedefence";
import { raidable } from "../shared/ground/raid";
import { baseEmpty } from "../shared/corsair";
import { planRaid } from "./raidview";
import { S } from "./session";
import { showMessage } from "./shell";
import { systemAtStart } from "../shared/whereabouts";
import { atBaseStation } from "../shared/bases";
import { portOf, bodyByKey, type Body } from "../shared/bodies";
import { bodyAt, shipPlace, tripPosition, progress, samePlace, changeCourse, tripHours, positionOf, clearFrom, clearSpot, clearOf, roundRing, type Location, isPort } from "../shared/travel";
import { hullAir } from "../shared/ship";
import { escortJob } from "../shared/escort";
import { courseBlock, cannotLandOn, wildRiskOn } from "../shared/course";
import { fuelLacks, navyWantedAt, wantedAt } from "../shared/trade/contraband";
import { travelLabel } from "@planethex/gen/travel";
import { TARGET_NAME, onWater, type LandingTarget, townKm } from "../shared/landing";
import { atWater, wildWater, ftu, fuelOptions } from "../shared/refuel";
import { portFeature } from "../shared/ports";
import { parseUwp } from "@planethex/planet";
import { setCourse } from "./helm";
import { surchargeAt } from "../shared/mortgage";
import { placesOf } from "./planetview";
import type { Universe } from "../shared/universe";

/** The ship where she is now: the system round her, the trip she is on, and the way out of the jump shadows. */
export type Chart = ReturnType<typeof chartOf>;

export function chartOf(u: Universe) {
  const { here, system, names, bodies } = systemAtStart(S.game!, u);
  const main = bodies.find((b) => b.main);
  const highport = bodies.find((b) => b.kind === "highport");
  const g = S.game!;
  const loc = g.ship.loc;
  const at = bodyAt(loc, bodies);
  // The body the ship is round: the main world when docked at its highport.
  const round = loc.mode === "docked" && at.parent ? at.parent : at;
  const trip = g.ship.trip;
  const shipAt = shipPlace(loc, system, bodies);
  // Where the ship is drawn: moving along the trip while one is under way.
  const shipNow = () => (trip ? tripPosition(trip, progress(trip), system, bodies) : shipAt);
  // Out of the shadows: from the body the ship is round, or from where it really is in open space.
  const clear = loc.mode === "space" ? clearFrom(system, bodies, shipAt.x, shipAt.y) : clearOf(system, bodies, round);
  const clearPlace: Location = (() => {
    if (loc.mode !== "space") return { mode: "clear", body: round.key };
    return clearSpot(clear, bodies);
  })();
  const shadowNames = [clear.insideStar ? "the star's" : "", ...clear.inside.map((b) => `${possessive(esc(b.name))}`)]
    .filter(Boolean).join(", ") || "none";
  // Fuel the pilot takes on: skimming a gas giant (a Pilot check) and water from the wilds. Buying it at the port is Engineering's.
  const fuel = trip ? [] : fuelOptions(g, loc, at, main, surchargeAt(g, here)).filter((o) => o.task !== "Refuelling");
  return { u, main, highport, g, loc, at, round, trip, shipAt, shipNow, clear, clearPlace, shadowNames, fuel, here, system, names, bodies };
}

/** The buttons that take the ship somewhere, each with how long it takes; nothing where she can't or needn't go. */
export type Courses = ReturnType<typeof coursesFrom>;

export function coursesFrom(c: Chart) {
  const { u, g, loc, trip, shipNow, here, system, bodies } = c;
  /** A button that takes the ship somewhere, with how long it takes. */
  const go = (to: Location, label: string) => {
    const toPort = isPort(to, bodies);
    // Where she is, or already bound: nothing to set.
    if (trip ? samePlace(trip.to, to, bodies) : samePlace(loc, to, bodies)) return "";
    const why = courseBlock(g, S.crew, to, here, bodies, u);
    if (why) return `<button type="button" class="act" disabled title="${esc(why)}">${label}</button>`;
    // Wanted at this starport or naval base (contraband.ts wantedAt, navyWantedAt): a warning icon, and why in the tooltip.
    const wanted = atBaseStation(to) ? (to.body === "naval" ? navyWantedAt(g, here) : null) : toPort ? wantedAt(g, u, here) : null;
    const warn = wanted ? ` data-icon="⚠️" title="${esc(wanted)}"` : "";
    // Under way: a change of course from where she is now.
    if (trip) return `<button type="button" class="act" data-mode="${to.mode}" data-body="${to.body}"${posAttrs(to)}${placeAttrs(to)}${warn}>${label} · ${travelLabel(changeCourse(trip, to, system, bodies).hours)}</button>`;
    const hours = tripHours(loc, to, system, bodies);
    return `<button type="button" class="act" data-mode="${to.mode}" data-body="${to.body}"${posAttrs(to)}${placeAttrs(to)}${warn}>${label} · ${travelLabel(hours)}</button>`;
  };
  /**
   * Under way inside a jump shadow, and not already bound out of them: out to the nearest clear point from where the
   * ship is now, killing her speed first like any change of course.
   */
  const clearUnderWay = (): string => {
    if (!trip || trip.to.mode === "clear") return "";
    const end = positionOf(trip.to, system, bodies), endClear = clearFrom(system, bodies, end.x, end.y);
    if (!endClear.inside.length && !endClear.insideStar) return "";
    const p = shipNow(), c = clearFrom(system, bodies, p.x, p.y);
    if (!c.inside.length && !c.insideStar) return "";
    return go(clearSpot(c, bodies), "Travel clear of the jump shadows");
  };
  /**
   * A point in open space, on the button: held to a body (its offset), or fixed in the system (clear of the star's
   * shadow: travel.ts clearSpot). Without them she would arrive at the body's centre (Ficant, 140-1116).
   */
  const posAttrs = (to: Location) => to.rel ? ` data-rx="${to.rel.x}" data-ry="${to.rel.y}"`
    : to.mode === "space" && to.x !== undefined && to.y !== undefined ? ` data-x="${to.x}" data-y="${to.y}"` : "";
  /** Landing in the wilds: where, on the button (read back by the handler below). */
  const placeAttrs = (to: Location) => `${to.rock ? ` data-rock="${esc(to.rock)}"` : ""}${to.field ? ` data-farc="${to.field.arc}" data-fname="${esc(to.field.name)}"` : ""}${to.site ? ` data-site="${to.site}"` : ""}${to.spot ? ` data-sx="${to.spot.x}" data-sy="${to.spot.y}" data-st="${to.spot.target}"${to.spot.base ? ` data-sb="1"` : ""}${to.spot.raid ? ` data-sr="1"` : ""}${to.spot.safe ? ` data-ss="1"` : ""}${to.spot.near ? ` data-sn="${esc(to.spot.near)}"` : ""}` : ""}`;
  /** A corsair base's toll on a landing button, while they dislike us. */
  const tollText = corsairToll(g) ? `, ${cr(corsairToll(g))} toll` : "";
  /** A corsair base here: raid it, down on its field; or come down on the field by force, if it won't have us (ground/raid.ts). */
  const raidHere = (): string => {
    if (raidable(g)) return `<button type="button" class="act" data-raid-plan>Raid the corsair base</button>`;
    if (!baseHostile(g, here.at)) return "";
    return (g.ship.corsairs ?? []).filter((c) => c.at === here.at && c.x !== undefined && c.y !== undefined && bodyByKey(bodies, c.body) && !cannotLandOn(bodyByKey(bodies, c.body)!))
      .map((c) => go({ mode: "landed", body: c.body, site: "spot", spot: { x: c.x!, y: c.y!, target: 6, base: true, raid: true } }, `Land on the corsair base's field to raid it (${TARGET_NAME[6]})`)).join("");
  };
  /** A landing site marked on the Planet map (landing.ts), on a body of this system: land there. */
  const markHere = (): string => raidHere() + marksHere();
  const marksHere = (): string => {
    const none = baseEmpty(g, here.at), theirs = none ? "the empty corsair base" : "the corsair base", toll = none ? "" : tollText;
    const m = g.ship.mark;
    // The corsair bases found in this system (corsair.ts), whether or not one is marked: their landing fields.
    const bases = (g.ship.corsairs ?? []).filter((c) => c.at === here.at && c.x !== undefined && c.y !== undefined && bodyByKey(bodies, c.body)
      && !(m?.base && m.at === c.at && m.body === c.body) && !cannotLandOn(bodyByKey(bodies, c.body)!))
      .map((c) => go({ mode: "landed", body: c.body, site: "spot", spot: { x: c.x!, y: c.y!, target: 6, base: true } }, `Land at ${theirs} on ${esc(c.name)} (${TARGET_NAME[6]}${toll})`)).join("");
    if (!m || m.at !== here.at || !bodyByKey(bodies, m.body)) return bases;
    return bases + go({ mode: "landed", body: m.body, site: "spot", spot: { x: m.x, y: m.y, target: m.target, ...(m.base ? { base: true } : {}) } },
      `Land at ${m.base ? theirs : m.site ? "the safe site the sensors found" : "the marked site"} on ${esc(m.name)} (${TARGET_NAME[m.base || m.site ? 6 : m.target]}${m.base ? toll : m.site ? "" : `: ${wildRiskOn(g, S.crew, S.universe!, m.body, m.target)}`})`);
  };
  /** Wild Refuel (refuel.ts): land in the wilds on a world with water and pump it aboard, or melt its ice. */
  const wildHtml = (b: Body): string => {
    const w = wildWater(b, system, !(b.main && fuelLacks(g, here) === "fuel"));
    if (!w) return "";
    if ("why" in w) return `<button type="button" class="act" disabled title="${esc(w.why)}">Wild refuelling: land on ${esc(b.name)}</button><p class="note">${esc(w.why)}.</p>`;
    const ice = w.kind === "ice", n = ftu();
    return `${go({ mode: "landed", body: b.key, site: ice ? "ice" : "shore" }, `Wild refuelling: land on ${esc(b.name)}${ice ? "'s ice" : ""}`)}
      <p class="note">${ice ? `Land out on ${possessive(esc(b.name))} frozen sea and melt the ice: about ${Math.round(3.5 * n)} t an hour (1D an hour${n > 1 ? ` for each of ${n} transfer units` : ""})`
        : `Land on dry ground at the shoreline and pump water aboard: about ${6 * n} t an hour (3D3 an hour${n > 1 ? ` for each of ${n} transfer units` : ""})`}, unrefined. Setting down on unprepared ground is an Average (8+) Pilot check, its Effect on the Wilderness Landing table (Companion p92): a bad one tilts the ship, hurts the crew, or crashes her. As we are, ${wildRiskOn(g, S.crew, S.universe!, b.key)}.</p>`;
  };
  const wildOk = (b: Body) => { const w = wildWater(b, system, !(b.main && fuelLacks(g, here) === "fuel")); return !!w && "kind" in w; };
  /** The Wild Refuel button for the quick actions, without its note; nothing once down at water or ice there. From anywhere else in the wilds it is a hop (the user's report, 1 January 2027: down at a ruin, she had to go up to orbit first). */
  const wildHere = (b: Body | null | undefined) => {
    if (!b || (atWater(loc) && loc.body === b.key)) return "";
    const ice = (wildWater(b, system, !(b.main && fuelLacks(g, here) === "fuel")) as { kind: string }).kind === "ice";
    return go({ mode: "landed", body: b.key, site: ice ? "ice" : "shore" }, `Wild refuelling: land on ${esc(b.name)}${ice ? "'s ice" : ""} (Average 8+: ${wildRiskOn(g, S.crew, S.universe!, b.key)})`);
  };
  const canLand = (b: Body) => {
    if (!portOf(b)) return false;
    // No downport at the main world (ports.ts, a feature): ships dock at the highport.
    if (b.main && portFeature(here)?.noDownport) return false;
    const atm = parseUwp(b.uwp ?? "")?.atmosphere ?? 0;
    return hullAir(atm).can;
  };

  /** Docking at the bases' stations (bases.ts), each its own button. */
  const baseDocks = () => bodies.filter((b) => b.kind === "naval" || b.kind === "scout").map((b) => go({ mode: "docked", body: b.key }, `Dock at ${esc(b.name)}`)).join("");
  /** Back to the ship in our charge, where she waits for us (escort.ts leaveHer). */
  const backToHer = () => { const e = escortJob(g)?.mission.escort; return e?.waits ? go(e.waits, `Back to the ${esc(e.name)}`) : ""; };
  return { go, clearUnderWay, markHere, wildHtml, wildOk, wildHere, canLand, baseDocks, backToHer };
}

/** Where a course button goes, read back from it (coursesFrom's posAttrs and placeAttrs). */
function placeOn(btn: HTMLButtonElement, bodies: Body[]): Location {
  const rel = btn.dataset.rx !== undefined ? { x: Number(btn.dataset.rx), y: Number(btn.dataset.ry) } : null;
  const kept = rel ? bodies.find((b) => b.key === btn.dataset.body) : undefined;
  const fixed = btn.dataset.x !== undefined && btn.dataset.mode === "space" ? { x: Number(btn.dataset.x), y: Number(btn.dataset.y) } : null;
  const field = btn.dataset.farc !== undefined ? { arc: Number(btn.dataset.farc), name: btn.dataset.fname ?? "" } : undefined;
  const fAt = kept && field ? roundRing(kept, field.arc) : kept;
  const to: Location = rel && kept && fAt ? { mode: "space", body: kept.key, x: fAt.x + rel.x, y: fAt.y + rel.y, rel, ...(btn.dataset.rock ? { rock: btn.dataset.rock } : {}), ...(field ? { field } : {}) }
    : fixed ? { mode: "space", body: btn.dataset.body!, ...fixed }
    : { mode: btn.dataset.mode as Location["mode"], body: btn.dataset.body!, ...(btn.dataset.site ? { site: btn.dataset.site as "shore" | "ice" | "spot" } : {}),
      ...(btn.dataset.sx ? { spot: { x: Number(btn.dataset.sx), y: Number(btn.dataset.sy), target: Number(btn.dataset.st) as LandingTarget, ...(btn.dataset.sb ? { base: true } : {}), ...(btn.dataset.sr ? { raid: true as const } : {}), ...(btn.dataset.ss ? { safe: true as const } : {}), ...(btn.dataset.sn ? { near: btn.dataset.sn } : {}) } } : {}) };
  // Landing at a mark made at a settlement (Land near it): the town goes with her, its people from the scan, a
  // couple of km off, or as far as the safe site the sensors found (the bridge builds it beside her).
  const mk = S.game!.ship.mark;
  if (to.spot && mk?.near && !to.spot.base && Math.abs(mk.x - to.spot.x) < 1e-6 && Math.abs(mk.y - to.spot.y) < 1e-6) {
    const b = bodies.find((x) => x.key === to.body), people = b?.seed ? placesOf(b.seed)?.find((p) => p.name === mk.near)?.people ?? 0 : 0;
    to.spot = { ...to.spot, town: { name: mk.near, people, km: townKm(mk) } };
  }
  return to;
}

/** The course buttons on a panel: each sets its course. */
export function wireCourses(side: HTMLElement, bodies: Body[]): void {
  side.querySelector("[data-raid-plan]")?.addEventListener("click", planRaid);
  for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-mode]")) {
    btn.addEventListener("click", () => {
      // In a fight the ship manoeuvres at Sensors, round by round.
      if (S.game!.ship.combat) return;
      // Stuck fast after a crash landing (landing.ts): nowhere until dug free.
      if (S.game!.ship.stuck && S.game!.ship.loc.mode === "landed") { showMessage(onWater(S.game!) ? "Holed: pump her out first." : "Stuck fast: dig her free first."); return; }
      setCourse(placeOn(btn, bodies));
    });
  }
}
