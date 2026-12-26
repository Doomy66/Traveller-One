/**
 * The game itself on Settings: the ship, the date, the place and the funds changed, saves, and another universe.
 */
import { type ShipState } from "../shared/shipstate";
import { addDays, clockHours, hhmm } from "../shared/calendar";
import { chooseSector } from "../ui/firstrun";
import { freshShip } from "../shared/fleet";
import { logWith, wholeArchive } from "../shared/logarchive";
import { systemOfWorld, subsectorChoices, subsectorKey, galaxyHome, galaxyMoved, refreshFetchedSectors, replaceableSectors, ownSectors, sourceSectorOf, replaceSector, forgetFetchedSectors, fromText, storeUniverse, pickUniverse, universeFrom, parsecs, type Universe, type World } from "../shared/universe";
import { describe, bodyAt, type Location } from "../shared/travel";
import { bodiesFor } from "../shared/bases";
import { isStation, portOf } from "../shared/bodies";
import { type GameState } from "../shared/game";
import { S } from "./session";
import { appFiles } from "../shared/appfiles";
import { hereOf } from "../shared/whereabouts";
import { readShipChoice, DESIGNS, SHIP, writeShipChoice, shipOf } from "../shared/ship";
import { downloadText, moneyInput, noHandler } from "./html";
import { esc, errText, possessive, cr } from "../shared/text";
import { QUIRKS, stepComputer, type QuirkId } from "../shared/shipyard";
import { mortgageState, freshMortgage } from "../shared/mortgage";
import { crewPooledShares } from "../shared/funds";
import { saveCrewAsCharGen } from "./chargen";
import { CHARGEN_PREF, MOVED_NOTE_KEY } from "../shared/keys";
import { showMessage } from "./shell";
import { charGenFiles } from "../shared/chargen-export";
import { parseImperialDate } from "@planethex/traveller";
import { compartmentsOf } from "../shared/trade/contraband";
import { withHud } from "../shared/hudlines";
import { now } from "../shared/gameclock";
import { logDate } from "../shared/shiplog";
import { saveGameText, savedGame, savedHome, loadGameText, newGame, writeGame } from "../shared/store";

// ---- Settings ---------------------------------------------------------------

/** Every place in a system the ship can be put: in orbit, landed, docked, clear of the shadows. */
export function placesIn(u: Universe, w: World, date: string): { label: string; loc: Location; key: string }[] {
  const { system, names } = systemOfWorld(u, w, date);
  const bodies = bodiesFor(system, names, w);
  const out: { label: string; loc: Location; key: string }[] = [];
  const add = (loc: Location) => out.push({ label: describe(loc, bodies), loc, key: `${loc.mode}|${bodyAt(loc, bodies).key}` });
  for (const b of bodies) {
    if (b.kind === "highport") { add({ mode: "docked", body: b.key }); continue; }
    if (isStation(b)) continue; // a base: restricted, reached from Piloting
    if (b.kind === "belt" && !b.main) continue;
    if (portOf(b)) add({ mode: "landed", body: b.key });
    add({ mode: "orbit", body: b.key });
  }
  add({ mode: "clear", body: "main" });
  return out;
}

/**
 * The pickers for where the ship is: the subsector's systems, and the places in the one picked. `first`: the place
 * picked to begin with in a system, by its key. `systems` fills the list for the subsector, with one picked or none.
 */
export function wherePicker(u: Universe, sub: HTMLSelectElement, sys: HTMLSelectElement, place: HTMLSelectElement, date: string, first: (w: World) => string) {
  let places: ReturnType<typeof placesIn> = [];
  const fillPlaces = () => {
    const w = u.byHex.get(sys.value), want = w ? first(w) : "";
    places = w ? placesIn(u, w, date) : [];
    place.innerHTML = places.map((p, i) => `<option value="${i}" ${p.key === want ? "selected" : ""}>${esc(p.label)}</option>`).join("");
  };
  sys.addEventListener("change", fillPlaces);
  return {
    systems(pick?: string) {
      const ws = u.worlds.filter((w) => subsectorKey(u, w) === sub.value).sort((a, c) => a.at.localeCompare(c.at));
      sys.innerHTML = ws.map((w) => `<option value="${w.at}" ${w.at === pick ? "selected" : ""}>${w.at} ${esc(w.name)} · ${w.uwp}</option>`).join("");
      fillPlaces();
    },
    place: () => (place.value === "" ? undefined : places[Number(place.value)]),
  };
}

/** "landed|o3": a location as placesIn keys it, whatever body key it was saved with. */
function placeKey(u: Universe, w: World, g: GameState): string {
  const { system, names } = systemOfWorld(u, w, g.date);
  const bodies = bodiesFor(system, names, w);
  return `${g.ship.loc.mode}|${bodyAt(g.ship.loc, bodies).key}`;
}

/** The Settings tab's Game section: the ship, the date, where, the funds. Anything can be changed, mid-game too. */
export function gameSettings(): string {
  const g = S.game!, u = S.universe!;
  const here = hereOf(u, g);
  const choice = readShipChoice();
  const known = DESIGNS.findIndex((d) => d.text === choice.design);
  // The running clock, as the HUD shows it, not the time last saved.
  const t = now(g), h = Math.floor(t.hour), m = Math.floor((t.hour - h) * 60);
  return `
    <fieldset><legend>Ship</legend>
      <label class="row">Name <input type="text" id="g-name" value="${esc(SHIP.name)}" maxlength="40"></label>
      <label class="row">Design <select id="g-design">
        ${known < 0 ? `<option value="-1" selected>${esc(SHIP.type)} (from a file)</option>` : ""}
        ${DESIGNS.map((d, i) => ({ d, i })).filter(({ d, i }) => d.tons >= 100 || i === known).map(({ d, i }) => `<option value="${i}" ${i === known ? "selected" : ""}>${esc(d.name)} · ${d.tons.toLocaleString()} t</option>`).join("")}
      </select></label>
      <button type="button" class="small" id="g-loadship">Ship design from a file…</button>
      <input type="file" id="g-shipfile" accept=".ship,.json,application/json" hidden>
      <div id="g-shipask" hidden></div>
      <label class="row">Crewing <select id="g-crewing">
        <option value="commercial" ${SHIP.militaryCrew ? "" : "selected"}>Commercial${SHIP.military ? "" : " (as designed)"}</option>
        <option value="military" ${SHIP.militaryCrew ? "selected" : ""}>Military${SHIP.military ? " (as designed)" : ""}</option>
      </select></label>
      <p class="m">The Crew Requirements table's two columns (High Guard p23). Military adds a captain, three pilots rather than one, two gunners to a turret, barbette or screen, twice the maintenance crew and administrators, three times the sensor operators, and an officer for every ten crew rather than twenty; its medics count the crew alone, not the passengers. Bay and spinal weapons are crewed at the military rate either way. A design that sets its own crew keeps it, and Military adds the column's posts where it asks for more. Changing it reloads both windows and hires nobody: the posts it adds show as vacant in Admin, and crew it has no post for wait there.</p>
      <p class="m">${esc(SHIP.type)}: ${SHIP.tons.toLocaleString()} t, Thrust ${SHIP.thrust}, Jump-${SHIP.jump}, fuel ${SHIP.fuelCapacity} t, cargo ${SHIP.cargoCapacity} t${SHIP.streamlined ? ", streamlined" : ""}${SHIP.fuelScoops ? ", fuel scoops" : ""}. Another design reloads both windows. Nobody is hired for it: crew whose post it still has keep it, its other posts show as vacant in Admin (Hire, at a starport), and crew it has no post for wait there for another post or to be let go.</p>
    </fieldset>
    <fieldset><legend>Quirks</legend>
      ${Object.values(QUIRKS).map((q) => {
        const on = (g.ship.quirks ?? []).includes(q.id);
        const why = q.id === "computer" && !stepComputer(choice.design, on ? -1 : 1) ? (on ? "Her computer is the smallest of its kind already" : "Her computer is the best of its kind already") : "";
        return `<label class="row" title="${esc(why || q.effect)}"><input type="checkbox" data-quirk="${q.id}" ${on ? "checked" : ""} ${why ? "disabled" : ""}> ${esc(q.name)} <span class="m">${esc(q.effect)}</span></label>`;
      }).join("")}
      <p class="m">The Spacecraft Quirks table's Trader column (an older ship's). They belong to this ship: buying another at a yard, or picking a new ship above, gives her the new ship's quirks. An upgraded computer changes the design (her computer one up, or back down), and reloads both windows; severely damaged takes 10% off the hull when it is ticked (repairs put it back).</p>
    </fieldset>
    <fieldset><legend>Date and time</legend>
      <label class="row">Imperial date <input type="text" id="g-date" value="${t.date}" size="9"></label>
      <label class="row">Time <input type="time" id="g-time" value="${hhmm(h * 60 + m)}"></label>
      <p class="m" id="g-dateerr"></p>
    </fieldset>
    <fieldset><legend>Where</legend>
      <p class="m">Universe: <b>${esc(u.name)}</b> · ${esc(u.path)}</p>
      <button type="button" class="small" id="g-loaduni">Sector from a PlanetHex file…</button>
      <input type="file" id="g-unifile" accept=".sector,.subsector,.json" hidden>
      <button type="button" class="small" id="g-tmuni">Import from Traveller Map…</button>
      <button type="button" class="small" id="g-refresh" title="Fetch each sector again from travellermap.com, keeping the galaxy, the game and the ship where they are">Refresh fetched sectors</button>
      <button type="button" class="small" id="g-forget">Forget fetched sectors</button>
      <button type="button" class="small" data-app="planethex">Open PlanetHex</button>
      ${u.galaxy ? `<label class="row">A sector of your own <select id="g-ownsec"><option>…</option></select></label>
      <button type="button" class="small" id="g-ownload">Replace it with a PlanetHex file…</button>
      <input type="file" id="g-ownfile" accept=".sector,.json" hidden>
      <p class="m" id="g-ownlist">A PlanetHex sector of your own (Foreven is the players' to make) in place of travellermap.com's; the rest of the galaxy stays as it is. Refresh or Forget fetched sectors puts travellermap.com's back.</p>` : ""}
      <label class="row">Subsector <select id="g-sub">${subsectorChoices(u).map((c) => `<option value="${esc(c.key)}" ${c.key === subsectorKey(u, here) ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label>
      <label class="row">System <select id="g-sys"></select></label>
      <label class="row">Place <select id="g-place"></select></label>
      <button type="button" class="act" id="g-move">Move the ship there</button>
      <p class="m">Moving ends any manoeuvre, jump or plotted course.</p>
    </fieldset>
    <fieldset><legend>Funds</legend>
      <label class="row">Credits <input type="text" inputmode="numeric" class="money" id="g-credits" value="${Math.round(g.ship.credits).toLocaleString()}"></label>
      <label class="row">Mortgage repaid <input type="text" inputmode="numeric" class="money" id="g-repaid" value="${Math.round(g.ship.mortgageRepaid ?? 0).toLocaleString()}"></label>
      <p class="m">Of ${`${cr(mortgageState(g).total)}`} owed in all on the ${esc(SHIP.type)} (its price, less the ship shares aboard, twice over). Set it to what the ship has already paid off.</p>
      <label class="row">Additional shares <input type="text" inputmode="numeric" class="money" id="g-extrashares" value="${Math.round(g.ship.extraShares ?? 0).toLocaleString()}"></label>
      <p class="m">Ship shares this ship counts besides the crew's (${crewPooledShares(g).toLocaleString()} pooled now): MCr1 each off the mortgage, and counted wherever ship shares are. Only ever changed here; paying the ship off leaves them as they are. They belong to this ship: changing to another, bought at a yard or picked above, clears them.</p>
    </fieldset>
    <fieldset><legend>Saved games</legend>
      <button type="button" class="act" id="g-save">Save game…</button>
      ${appFiles()?.saveCharGen ? `<label class="row"><input type="checkbox" id="g-chargen"${saveCrewAsCharGen() ? " checked" : ""}> Save the crew as Char-Gen characters too</label>
      <p class="m">Each of the crew as a .traveller file Traveller-Char-Gen opens, in a folder beside the saved game with its name and ".chargen" on the end. Saving over a game replaces the characters in its folder.</p>` : ""}
      <button type="button" class="act" id="g-load">Load game…</button>
      <input type="file" id="g-loadfile" accept=".travellerone,.json,application/json" hidden>
      <p class="m">Save keeps a copy of this game in a file (Documents\\TravellerOne by default). Load replaces the game being played with a saved one. Either way the game in play keeps autosaving as before.</p>
    </fieldset>
    <fieldset><legend>New game</legend>
      <button type="button" class="act" id="g-new">Start a new game</button>
      <p class="m">The ship, its crew, the money and the voyage so far are lost: a new game begins in a Far Trader with a newly rolled crew, at the sector's most populous rich capital with a class A starport (Regina, in the Spinward Marches). Settings and the universe file are kept.</p>
    </fieldset>`;
}

export function wireGameSettings(b: HTMLElement): void {
  const u = S.universe!;
  const $ = <T extends HTMLElement>(id: string) => b.querySelector<T>(`#${id}`)!;
  // Saved games: the game's text to a file, or a file's in place of this game (store.ts).
  const say = (t: string) => showMessage(t, /^(Could not|Not )/.test(t));
  const app = appFiles(), withCrew = b.querySelector<HTMLInputElement>("#g-chargen");
  withCrew?.addEventListener("change", () => { try { localStorage.setItem(CHARGEN_PREF, withCrew.checked ? "1" : "0"); } catch { /* no storage */ } });
  $<HTMLButtonElement>("g-save").addEventListener("click", async () => {
    const text = saveGameText(galaxyHome(u), await wholeArchive(S.game!.ship.crewSeed, S.game!.ship.logArchived ?? 0));
    const name = `${SHIP.name} ${S.game!.date}.travellerone`.replace(/[\\/:*?"<>|]/g, "-");
    const files = withCrew?.checked ? charGenFiles(text) : [];
    const them = `${files.length} crew as Char-Gen characters`;
    // In a plain browser, or an app started before saving was added: download it instead. Not the characters: a page
    // can't make a folder, and each on its own would ask where to go (the user's, 26 December 2026).
    const download = () => {
      downloadText(text, name);
      say(`Saved as ${name} (downloaded).`);
    };
    try {
      if (!app?.saveGame) { download(); return; }
      const at = await app.saveGame(text, name);
      if (!at) return;
      if (!files.length) { say(`Saved to ${at}.`); return; }
      try {
        if (!app.saveCharGen) throw new Error("No handler registered");
        const folder = await app.saveCharGen(at, files);
        say(`Saved to ${at}, and ${them} in ${folder}.`);
      } catch (err) {
        say(noHandler(err)
          ? `Saved to ${at}. Could not save the crew as Char-Gen characters: restart TravellerOne (this window predates it) and save again.`
          : `Saved to ${at}. Could not save the crew as Char-Gen characters: ${errText(err)}`);
      }
    } catch (err) {
      if (noHandler(err)) download();
      else say(`Could not save: ${errText(err)}`);
    }
  });
  const load = async (text: string, from: string) => {
    if (!confirm(`Load the game saved in ${from}?

The game being played now is replaced. Save it first if you want to keep it.`)) return;
    let moved: Awaited<ReturnType<typeof galaxyMoved>> = null;
    try {
      // Read through first: a file that can't be loaded moves nothing.
      savedGame(text);
      // Saved in a whole galaxy round another home sector: this one made round it first (its worlds' keys are bare).
      const home = savedHome(text);
      // Not moved, the save isn't loaded: its worlds' keys would be read against this home sector, and the ship put
      // somewhere else (the reload hid the message).
      if (home && home !== galaxyHome(u) && !(moved = await galaxyMoved(home, say))) {
        say(`Could not load it: the galaxy's home couldn't be moved to ${home} (travellermap.com doesn't list it). The game being played is as it was.`);
        return;
      }
      // The other windows are told of both together: reloading for the galaxy alone, the pop-up would go before the game was in.
      await loadGameText(text);
      moved?.tell();
      location.reload();
    } catch (err) {
      say(`Could not load: ${errText(err)}`);
      // The galaxy back as it was for the game being played after all.
      await moved?.undo().catch(() => undefined);
    }
  };
  const file = $<HTMLInputElement>("g-loadfile");
  file.addEventListener("change", async () => { const f = file.files?.[0]; if (f) load(await f.text(), f.name); file.value = ""; });
  $<HTMLButtonElement>("g-load").addEventListener("click", async () => {
    if (!app?.loadGame) { file.click(); return; }
    try {
      const r = await app.loadGame();
      if (r) load(r.text, r.path);
    } catch (err) {
      // An app started before loading was added: the browser's own file picker instead.
      if (noHandler(err)) file.click();
      else say(`Could not load: ${errText(err)}`);
    }
  });
  // The sectors kept from travellermap.com (universe.ts forgetFetchedSectors): gone, to be fetched afresh.
  // Fetch the kept sectors again in place (universe.ts refreshFetchedSectors): the galaxy and the game stay as they are.
  $<HTMLButtonElement>("g-refresh").addEventListener("click", async () => {
    if (!confirm("Fetch every sector kept from travellermap.com again? The galaxy, the game in play, its crew and the settings are kept; the sectors are made afresh (with the published base kinds). Both windows reload.")) return;
    const btn = $<HTMLButtonElement>("g-refresh");
    btn.disabled = true;
    try {
      const names = await refreshFetchedSectors((t) => { btn.textContent = t; });
      showMessage(names.length ? `Fetched again: ${names.join(", ")}.` : "No sectors fetched from travellermap.com to refresh.");
      location.reload();
    } catch (err) { btn.disabled = false; btn.textContent = "Refresh fetched sectors"; showMessage(`Could not refresh the sectors: ${errText(err)}. Nothing was changed.`); }
  });
  // A sector of the player's own in place of travellermap.com's (universe.ts replaceSector): the ship's sector to begin with.
  if (u.galaxy) {
    const gx = u.galaxy, sel = $<HTMLSelectElement>("g-ownsec"), ownFile = $<HTMLInputElement>("g-ownfile");
    const shipSector = (gx.sectorOf.get(S.game!.at) ?? gx.sectors.find((x) => x.home))?.abbr;
    void Promise.all([replaceableSectors(), ownSectors()]).then(([list, own]) => {
      sel.innerHTML = list.map((x) => `<option value="${esc(x.abbreviation)}" ${x.abbreviation === shipSector ? "selected" : ""}>${esc(x.name)}${own.some((o) => o.abbr === x.abbreviation) ? " (your own)" : ""}</option>`).join("");
      if (own.length) $("g-ownlist").textContent = `Your own: ${own.map((o) => `${list.find((x) => x.abbreviation === o.abbr)?.name ?? o.abbr} (from ${o.path})`).join(", ")}. The rest are travellermap.com's. Refresh or Forget fetched sectors puts travellermap.com's back.`;
    }).catch((err) => { $("g-ownlist").textContent = `The list of sectors couldn't be read: ${errText(err)}`; });
    $("g-ownload").addEventListener("click", () => ownFile.click());
    ownFile.addEventListener("change", async () => {
      const f = ownFile.files?.[0];
      ownFile.value = "";
      if (!f) return;
      try {
        const text = await f.text(), abbr = sel.value, name = sel.selectedOptions[0]?.textContent?.replace(/ \(your own\)$/, "") ?? abbr;
        const from = sourceSectorOf(text), made = from && from !== abbr ? `

(The file says it was made from ${from}.)` : "";
        if (!confirm(`Put ${f.name} in place of ${name}?${made}

The rest of the galaxy stays as it is. If the ship is somewhere ${name} no longer has, she is put in orbit round the nearest world. Refresh or Forget fetched sectors puts travellermap.com's ${name} back. Both windows reload.`)) return;
        await replaceSector(abbr, f.name, text);
        location.reload();
      } catch (err) { showMessage(`Could not use that file: ${errText(err)}. Nothing was changed.`); }
    });
  }
  $<HTMLButtonElement>("g-forget").addEventListener("click", async () => {
    const galaxy = !!u.galaxy;
    const more = galaxy ? "\n\nThe whole galaxy is made of them, so the game goes back to the default sector file (or asks for a sector): import it again on Settings, under Where." : "";
    if (!confirm(`Forget every sector fetched from travellermap.com? They are fetched again when needed.${more}\n\nThe game in play, its crew and the settings are kept.`)) return;
    try {
      await forgetFetchedSectors();
      location.reload();
    } catch (err) { showMessage(`Could not forget the sectors: ${errText(err)}`); }
  });
  // A new game: everything about this one goes (store.ts newGame), and both windows start afresh.
  $<HTMLButtonElement>("g-new").addEventListener("click", () => {
    if (!confirm(`Start a new game?

The current game (the ${SHIP.name}, her crew, her money and everything done so far) will be lost unless you save it first: Cancel, then Save game… under Saved games on this tab.

OK starts the new game now. This cannot be undone.`)) return;
    newGame();
    location.reload();
  });
  // Ship: name and design.
  $<HTMLInputElement>("g-name").addEventListener("change", (e) => {
    const name = (e.target as HTMLInputElement).value.trim();
    if (name) { writeShipChoice({ name }); location.reload(); }
  });
  // Another design: a modification of this ship (her price, mortgage and shares stay as they are) or a new ship.
  const ask = $("g-shipask");
  const askKind = (design: string, label: string) => {
    let read: string;
    try { read = shipOf(design, SHIP.name).type; } catch (err) { showMessage(errText(err)); return; }
    ask.hidden = false;
    // The bank has the last one: nothing to modify.
    ask.innerHTML = `<p>${S.game!.ship.repossessed ? `Go on with <b>${esc(label || read)}</b>, a new ship?` : `Is <b>${esc(label || read)}</b> a modification of the ${esc(SHIP.type)}, or a new ship?`}</p>
      <p>${S.game!.ship.repossessed ? "" : `<button type="button" class="small" data-kind="mod">A modification</button> `}<button type="button" class="small" data-kind="new">A new ship</button> <button type="button" class="small" data-kind="cancel">Cancel</button></p>
      <p class="note">${S.game!.ship.repossessed ? "" : "A modification keeps the ship's price, mortgage, ship shares, quirks and what refits have added to her worth: only the design changes. "}A new ship is priced at its design's cost, with no quirks and none of the old ship's additional shares; the mortgage is worked out again on that price.</p>`;
    ask.onclick = (ev) => {
      const kind = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-kind]")?.dataset.kind;
      if (!kind) return;
      if (kind === "cancel") { ask.hidden = true; ask.innerHTML = ""; $<HTMLSelectElement>("g-design").value = String(DESIGNS.findIndex((d) => d.text === readShipChoice().design)); return; }
      if (kind === "mod") {
        // The mortgage is lent on the price: pinned at what it is now, so the new design's cost changes nothing.
        writeGame({ ...S.game!, ship: { ...S.game!.ship, price: S.game!.ship.price ?? Math.round(SHIP.cost * 1_000_000) } });
      } else {
        // Picked here, not bought: the design's own price, no quirks, and none of the old ship's additional shares.
        const { price: _p, quirks: _q, extraShares: _x, refitValue: _v, ...rest } = (S.game!.ship.repossessed ? freshMortgage(S.game!) : S.game!).ship;
        writeGame(freshShip({ ...S.game!, ship: rest }, shipOf(design, SHIP.name).fuelCapacity));
      }
      try { writeShipChoice({ design }); location.reload(); } catch (err) { showMessage(errText(err)); }
    };
  };
  // Her crewing: the Military or Commercial column of the crew table (ship.ts ShipChoice.military).
  $<HTMLSelectElement>("g-crewing").addEventListener("change", (e) => {
    try { writeShipChoice({ military: (e.target as HTMLSelectElement).value === "military" }); location.reload(); } catch (err) { showMessage(errText(err)); }
  });
  $<HTMLSelectElement>("g-design").addEventListener("change", (e) => {
    const i = Number((e.target as HTMLSelectElement).value);
    if (i >= 0) askKind(DESIGNS[i]!.text, DESIGNS[i]!.name);
  });
  const shipFile = $<HTMLInputElement>("g-shipfile");
  $("g-loadship").addEventListener("click", () => shipFile.click());
  shipFile.addEventListener("change", async () => {
    const f = shipFile.files?.[0];
    if (!f) return;
    const design = await f.text();
    shipFile.value = "";
    askKind(design, "");
  });
  // Date and time.
  const setWhen = () => {
    const date = $<HTMLInputElement>("g-date").value.trim();
    const [hh, mm] = $<HTMLInputElement>("g-time").value.split(":").map(Number);
    if (!parseImperialDate(date)) { $("g-dateerr").textContent = "A date is three digits for the day (001 to 365), a dash and the year: 007-1105."; return; }
    $("g-dateerr").textContent = "";
    // Exactly this date and time: the idle clock starts again from it.
    // Under way, or at work, the date kept is when that began: set back by what has run, so the clock shows this one now.
    const g = S.game!, { idleSince: _i, ...ship } = g.ship;
    const ran = ship.trip || ship.jump || ship.busy ? clockHours(now(g)) - clockHours(g) : 0;
    const at = (hh ?? 0) + (mm ?? 0) / 60 - ran, days = Math.floor(at / 24);
    writeGame({ ...g, date: addDays(date, days), hour: at - days * 24, ship });
  };
  $("g-date").addEventListener("change", setWhen);
  $("g-time").addEventListener("change", setWhen);
  // Where: subsector, system, place.
  const sub = $<HTMLSelectElement>("g-sub"), sys = $<HTMLSelectElement>("g-sys"), place = $<HTMLSelectElement>("g-place");
  const pick = wherePicker(u, sub, sys, place, S.game!.date, (w) => (w.at === S.game!.at ? placeKey(u, w, S.game!) : ""));
  sub.addEventListener("change", () => pick.systems(S.game!.at));
  pick.systems(S.game!.at);
  $("g-move").addEventListener("click", () => {
    const p = pick.place(), w = u.byHex.get(sys.value);
    if (!p || !w) return;
    const g = now(S.game!);
    writeGame({ ...g, at: w.at, ship: { ...uprooted(g.ship), loc: p.loc } });
  });
  // Universe: a PlanetHex file, kept for both windows.
  const uniFile = $<HTMLInputElement>("g-unifile");
  $("g-loaduni").addEventListener("click", () => uniFile.click());
  uniFile.addEventListener("change", async () => {
    const f = uniFile.files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      const move = moveInto(fromText(text, f.name));
      await storeUniverse(f.name, text);
      move?.();
      location.reload();
    } catch (err) { showMessage(errText(err)); }
  });
  // A published sector picked from travellermap.com's list, this one picked to begin with, or a file of the player's own
  // (universe.ts pickUniverse).
  $<HTMLButtonElement>("g-tmuni").addEventListener("click", async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    try {
      const got = await pickUniverse((t) => showMessage(t, false), u.name, chooseSector);
      if (!got) return;
      const move = moveInto(await universeFrom(got.text, got.path));
      await storeUniverse(got.path, got.text);
      move?.();
      location.reload();
    } catch (err) { showMessage(`Could not import from travellermap.com: ${errText(err)}`); }
    finally { btn.disabled = false; }
  });
  // Quirks: ticked on or off. An upgraded computer is in the design; concealed compartments can't go with goods in them.
  b.querySelectorAll<HTMLInputElement>("input[data-quirk]").forEach((box) => box.addEventListener("change", () => {
    const id = box.dataset.quirk as QuirkId, on = box.checked, g = S.game!;
    const quirks = on ? [...(g.ship.quirks ?? []), id] : (g.ship.quirks ?? []).filter((q) => q !== id);
    if (!on && id === "smuggling") {
      const c = compartmentsOf(g), left = c.concealed - Math.max(1, Math.round(SHIP.tons * 0.02));
      if (c.inConcealed > left + 1e-9) { showMessage(`${c.inConcealed} t is stowed in the concealed compartments, which would leave ${left} t of them. Bring some out first (Comms).`); box.checked = true; return; }
    }
    const condition = on && id === "damaged" ? Math.max(0.3, (g.ship.condition ?? 1) - 0.1) : g.ship.condition;
    writeGame({ ...g, ship: { ...g.ship, quirks, ...(condition !== undefined ? { condition } : {}) } });
    if (id === "computer") {
      const design = stepComputer(readShipChoice().design, on ? 1 : -1);
      if (design) { writeShipChoice({ design }); location.reload(); }
    }
  }));
  // Funds: typed with thousands separators, kept as they are typed.
  moneyInput($<HTMLInputElement>("g-repaid"), (v) => writeGame({ ...S.game!, ship: { ...S.game!.ship, mortgageRepaid: Math.max(0, v) } }));
  moneyInput($<HTMLInputElement>("g-credits"), (v) => writeGame({ ...S.game!, ship: { ...S.game!.ship, credits: v } }));
  moneyInput($<HTMLInputElement>("g-extrashares"), (v) => writeGame({ ...S.game!, ship: { ...S.game!.ship, extraShares: Math.max(0, v) } }));
}

/** The ship lifted out of where she was: nothing begun there goes with her, not work under way, a chase, a fight, a rescue or the ground she was stuck in. */
function uprooted(s: ShipState): ShipState {
  const { trip: _t, jump: _j, plot: _p, busy: _b, wait: _w, combat: _c, target: _g, chase: _h, event: _e, raid: _r, sos: _s, stuck: _k, tilt: _l, idleSince: _i, ...ship } = s;
  return ship;
}

/**
 * The ship moved into a new universe where her world isn't (or is another), not yet written: put into the game only
 * once the universe is stored (storeUniverse failing left the game pointing into a universe that was never kept).
 * Throws if the file has no worlds.
 */
function moveInto(nu: Universe): (() => void) | null {
  const g = now(S.game!);
  const old = S.universe?.byHex.get(g.at), there = nu.byHex.get(g.at);
  if (there && (!old || there.name === old.name)) return null;
  const w = old ? [...nu.worlds].sort((a, b) => parsecs(old, a) - parsecs(old, b))[0] : nu.worlds[0];
  if (!w) throw new Error("That file has no worlds in it.");
  const ship = uprooted(g.ship);
  const loc: Location = { mode: "clear", body: "main" };
  const note = `The new map doesn't have ${old ? old.name : "her world"} at hex ${g.at}, so the ship is in empty space, clear of ${possessive(w.name)} jump shadow. To put her somewhere else, use Settings, under Where.`;
  return () => {
    sessionStorage.setItem(MOVED_NOTE_KEY, note);
    writeGame(withHud({ ...g, at: w.at, ship: { ...ship, loc, log: logWith(ship.log, `${logDate(g)} ${note}`) } }, [note], true));
  };
}
