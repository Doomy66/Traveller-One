/**
 * Setting a course from a button, at Piloting or on Sensors' maps.
 */
import { samePlace, changeCourse, tripHours, type Location } from "../shared/travel";
import { S } from "./session";
import { V } from "./view";
import { esc } from "../shared/text";
import { travelLabel } from "@planethex/gen/travel";
import { courseBlock, courseTo } from "../shared/course";
import type { Body } from "../shared/bodies";
import type { Site, BeltScan } from "../shared/prospect";
import { sitePlace } from "./prospectview";
import { showMessage } from "./shell";
import { frameCourse } from "./systemview";
import { writeGame } from "../shared/store";
import { systemAtStart } from "../shared/whereabouts";

/**
 * A Travel to button on Sensors' Belt tab, as Piloting's would be (out in space there is no port, base or law to mind):
 * a change of course when under way, held back while busy or before the court; a word where she is already. `data`:
 * the button's attribute, read back by its handler.
 */
export function courseButton(to: Location, label: string, data: string): string {
  const u = S.universe!, g = S.game!, { here, system, bodies } = systemAtStart(g, u), trip = g.ship.trip;
  // Greyed with the reason in its tooltip only (data-quiet): repeated under every row of the site table it was clutter
  // (the user's, 10 December 2026).
  const off = (why: string) => `<button type="button" class="small" disabled data-quiet title="${esc(why)}">${label}</button>`;
  const on = (hours: number) => `<button type="button" class="small" ${data}>${label} · ${travelLabel(hours)}</button>`;
  if (trip && samePlace(trip.to, to, bodies)) return `<span class="m">Under way to it</span>`;
  if (!trip && samePlace(g.ship.loc, to, bodies)) return `<span class="m">Here</span>`;
  const why = courseBlock(g, S.crew, to, here, bodies, u);
  if (why) return off(why);
  return on(trip ? changeCourse(trip, to, system, bodies).hours : tripHours(g.ship.loc, to, system, bodies));
}

/** Where a belt's site is, to travel to: by its field (`scan`'s), or by the belt's own place for a scan from before fields. */
export const siteLoc = (belt: Body, s: Site, scan?: BeltScan): Location => {
  const p = sitePlace(belt, s, scan?.arc);
  return { mode: "space", body: belt.key, x: p.x, y: p.y, rel: s.rel, rock: s.id, ...(scan?.arc !== undefined ? { field: { arc: scan.arc, name: scan.belt } } : {}) };
};

/** Set a course (courseTo): Piloting's buttons, and a belt's sites on Sensors' Belt tab. */
export function setCourse(to: Location): void {
  const r = courseTo(S.game!, S.crew, S.universe!, to);
  if (typeof r === "string") { showMessage(r); return; }
  // Show the ship and where it's going, both in view, as the course is set.
  if (r.aim) frameCourse(r.aim);
  // The Planet tab goes with her, whatever was picked before (the user's, 23 December 2026: it kept to an old pick).
  V.planetPick = null;
  writeGame(r.g);
}
