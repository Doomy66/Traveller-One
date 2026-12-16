/**
 * A new game set up: the ship, the date, the place and the funds.
 */
import { subsectorChoices, subsectorKey, systemOfWorld, type Universe } from "../shared/universe";
import { defaultStart, startLoc, beginGame } from "../shared/game";
import { DESIGNS, writeShipChoice } from "../shared/ship";
import { esc } from "./html";
import { shipName } from "../shared/shipnames";
import { bodyAt, type Location } from "../shared/travel";
import { bodiesFor } from "../shared/bases";
import { placesIn } from "./gamesettings";

/** Set by newGameSetup for the terminal's start after it: open on the About tab. */
export const WELCOME_KEY = "traveller1.welcome";

/**
 * A new game's setup (the user's, 28 November 2026): on a first run, once the sector is chosen, and after New game.
 * The ship's name (a random one to begin with, and another at a click), her design, the date, where she starts (any
 * system, and where in it) and the money in the account; then the game is made, with a crew rolled afresh (game.ts
 * beginGame). It covers the terminal until then; the bridge waits for it.
 */
export function newGameSetup(u: Universe): void {
  const start = defaultStart(u), farTrader = DESIGNS.findIndex((d) => /far trader/i.test(d.name));
  const el = document.createElement("div");
  el.className = "newgame";
  el.innerHTML = `<div class="newgame-card">
    <h2>A new game</h2>
    <p class="m">In ${esc(u.name)}. All of it can be changed later, on Settings' The game tab.</p>
    <fieldset><legend>The ship</legend>
      <label class="row">Name <input type="text" id="ng-name" maxlength="40" value="${esc(shipName(Math.random))}"> <button type="button" class="small" id="ng-reroll" title="Another name">Another</button></label>
      <label class="row">Design <select id="ng-design">${DESIGNS.map((d, i) => ({ d, i })).filter(({ d }) => d.tons >= 100).map(({ d, i }) => `<option value="${i}" ${i === farTrader ? "selected" : ""}>${esc(d.name)} · ${d.tons.toLocaleString()} t</option>`).join("")}</select></label>
      <p class="m">She comes with a mortgage on her price, and a crew to fly her, rolled up by the Traveller Generator for the posts she needs.</p>
    </fieldset>
    <fieldset><legend>When</legend>
      <label class="row">Imperial date <input type="text" id="ng-date" size="9" value="${esc(u.date)}"> <span class="m">day-year: 001-1105 is the first day of 1105</span></label>
    </fieldset>
    <fieldset><legend>Where</legend>
      <label class="row">Subsector <select id="ng-sub">${subsectorChoices(u).map((c) => `<option value="${esc(c.key)}" ${c.key === subsectorKey(u, start) ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label>
      <label class="row">System <select id="ng-sys"></select></label>
      <label class="row">Place <select id="ng-place"></select></label>
    </fieldset>
    <fieldset><legend>Funds</legend>
      <label class="row">Credits <input type="text" inputmode="numeric" class="money" id="ng-credits" value="100,000"> <span class="m">in the ship's account at the start</span></label>
    </fieldset>
    <p class="loss" id="ng-err" hidden></p>
    <p><button type="button" class="act" id="ng-start">Start the game</button></p>
  </div>`;
  document.body.append(el);
  const $ng = <T extends HTMLElement>(id: string) => el.querySelector<T>(`#${id}`)!;
  const sub = $ng<HTMLSelectElement>("ng-sub"), sys = $ng<HTMLSelectElement>("ng-sys"), place = $ng<HTMLSelectElement>("ng-place");
  let places: { label: string; loc: Location; key: string }[] = [];
  const fillPlaces = () => {
    const w = u.byHex.get(sys.value);
    places = w ? placesIn(u, w, u.date) : [];
    // Picked to begin with: the main world's highport, or its orbit (game.ts startLoc), keyed as placesIn keys places.
    const want = w ? (() => { const { system, names } = systemOfWorld(u, w, u.date), l = startLoc(w); return `${l.mode}|${bodyAt(l, bodiesFor(system, names, w)).key}`; })() : "";
    place.innerHTML = places.map((p, i) => `<option value="${i}" ${p.key === want ? "selected" : ""}>${esc(p.label)}</option>`).join("");
  };
  const fillSystems = (pick?: string) => {
    const ws = u.worlds.filter((w) => subsectorKey(u, w) === sub.value).sort((a, c) => a.at.localeCompare(c.at));
    sys.innerHTML = ws.map((w) => `<option value="${w.at}" ${w.at === pick ? "selected" : ""}>${w.at} ${esc(w.name)} · ${w.uwp}</option>`).join("");
    fillPlaces();
  };
  fillSystems(start.at);
  sub.addEventListener("change", () => fillSystems());
  sys.addEventListener("change", fillPlaces);
  $ng<HTMLButtonElement>("ng-reroll").addEventListener("click", () => { $ng<HTMLInputElement>("ng-name").value = shipName(Math.random); });
  $ng<HTMLButtonElement>("ng-start").addEventListener("click", () => {
    const err = $ng<HTMLElement>("ng-err");
    const fail = (why: string) => { err.textContent = why; err.hidden = false; };
    const name = $ng<HTMLInputElement>("ng-name").value.trim();
    const design = DESIGNS[Number($ng<HTMLSelectElement>("ng-design").value)];
    const date = $ng<HTMLInputElement>("ng-date").value.trim();
    const credits = Number($ng<HTMLInputElement>("ng-credits").value.replace(/[^0-9]/g, ""));
    const at = place.value === "" ? undefined : places[Number(place.value)];
    if (!name) return fail("The ship needs a name.");
    if (!design) return fail("Pick a design.");
    const d = /^(\d{1,3})-(\d{4})$/.exec(date);
    if (!d || Number(d[1]) < 1 || Number(d[1]) > 365) return fail("The date is day-year: 001-1105 to 365-1105, say.");
    if (!sys.value || !at) return fail("Pick where she starts.");
    writeShipChoice({ name, design: design.text });
    beginGame({ at: sys.value, date: `${d[1]!.padStart(3, "0")}-${d[2]}`, loc: at.loc, credits });
    try { sessionStorage.setItem(WELCOME_KEY, "1"); } catch { /* no storage */ }
    location.reload();
  });
}
