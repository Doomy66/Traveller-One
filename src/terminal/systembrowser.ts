/**
 * Another system's map, looked at from afar, and the box to find one by name.
 */
import { viewAndSide } from "./html";
import { findBox, wireFind } from "./findworld";
import { esc } from "../shared/text";
import { S } from "./session";
import { V } from "./view";
import { show, content } from "./shell";
import { systemOfWorld, subsectorOfWorld, parsecs, type World } from "../shared/universe";
import { hereOf } from "../shared/whereabouts";
import { starportOf } from "../shared/starport";
import { bodiesFor } from "../shared/bases";
import type { Body } from "../shared/bodies";
import { lackNote } from "./fuelview";
import { mountSystemView } from "./systemview";
import { knownMarks, corsairRow, chartRows, installationRows, jobRow, ruinRow } from "./pilotmap";
import { bodyHead, bodyRows, systemRows } from "./bodyrows";

/** The find-a-system box on Piloting: view another system's map, or come back. */
export const systemFinder = (): string => `<p class="finder">${findBox("sysfind", "View another system's map")}</p>`;

export function wireSystemFinder(root: HTMLElement): void {
  wireFind(root.querySelector<HTMLInputElement>("#sysfind"), (w) => {
    V.pilotView = w.at === S.game!.at ? null : w.at;
    show("piloting");
  });
}

/**
 * Another system's map, looked at from afar (from the find box, or from
 * Astrogation's destination): its bodies, starport and gas giants, where they
 * will be today; nothing here can be flown to.
 */
export function systemBrowser(w: World): () => void {
  const u = S.universe!, g = S.game!, here = hereOf(u, g);
  const { system, names } = systemOfWorld(u, w, g.date, g.hour);
  const { view, side } = viewAndSide(content);
  const port = starportOf(w.uwp, w.seed);
  const bodies = bodiesFor(system, names, w);
  const render = (sel: Body | null) => {
    const info = sel ? `${bodyHead(sel)}
      <dl>${bodyRows(system, bodies, sel)}</dl>` : `<p class="note">Click a world, gas giant or moon for what is there.</p>`;
    side.innerHTML = `<h2>Piloting</h2>
      <div class="event"><p class="world"><b>Viewing ${esc(w.name)}</b> <span class="m">${w.at} · ${esc(subsectorOfWorld(u, w))} · ${parsecs(here, w)} pc away</span></p>
        <p class="m">Its map as it will be today. The ship is at ${esc(here.name)}.</p>
        <button type="button" class="small" id="backhere">Back to ${esc(here.name)}</button></div>
      ${systemFinder()}
      <h3>System</h3>
      ${systemRows(system, names, bodies)}
      ${(() => { const r = installationRows(w) + chartRows(u, w) + corsairRow(w.at, bodies, false) + ruinRow(w.at, bodies, false) + jobRow(w.at); return r ? `<dl>${r}</dl>` : ""; })()}
      <h3>Starport</h3>
      <dl><dt>Class</dt><dd>${port.cls} <span class="m">${port.quality}</span></dd>
        <dt>Highport</dt><dd>${port.highport ? "yes" : port.cls === "X" ? "no starport" : "no, downport only"}</dd>
        <dt>Fuel</dt><dd>${port.fuel}${lackNote(w, "fuel")}</dd><dt>Shipyard</dt><dd>${port.shipyard}${lackNote(w, "shipyard")}</dd></dl>
      <h3>${sel ? "Selected" : "Bodies"}</h3>${info}`;
    side.querySelector<HTMLButtonElement>("#backhere")!.addEventListener("click", () => { V.pilotView = null; show("piloting"); });
    wireSystemFinder(side);
  };
  render(null);
  // No ship in this system: none is drawn, and no line to the body picked.
  return mountSystemView(view, system, bodies, { onSelect: render, ...knownMarks(w.at, bodies) });
}
