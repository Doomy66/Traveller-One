/**
 * The terminal's frame: which station is shown, drawing it again in place, and a message at the top of its panel.
 */
import { type GameState } from "../shared/game";
import { station, type StationId } from "../shared/stations";
import { S } from "./session";
import { V } from "./view";
import { esc, cr } from "../shared/text";
import { endText } from "../shared/ending";
import { jumpProgress } from "../shared/gameclock";
import { writeGame } from "../shared/store";
import type { CrewMember } from "../shared/crew";
import { SETTINGS_INK } from "./inks";
import { logLine } from "./logicons";

export const params = new URLSearchParams(location.search);

/** On a second monitor the terminal is its own window; with one monitor the bridge shows it over itself (embedded=1). */
export const embedded = params.get("embedded") === "1";

export const tabs = document.getElementById("tabs")!;

export const content = document.getElementById("content")!;

/** Each station's screen, and Settings': draws it, and gives back what takes it down. main.ts fills them in. */
export const PANELS = {} as Record<Tab, () => () => void>;

let unmount: (() => void) | null = null;

/**
 * Out of sight (the pop-up closed, or the terminal's window, whose closing only hides it): the terminal still runs the
 * game's rules (watchTrips and onGame, main.ts), but its station is taken down, so nothing is drawn (the star map and
 * the ship view draw every frame). The station is put back as it was when it is seen again.
 */
let asleep = embedded && (window.frameElement as HTMLElement | null)?.checkVisibility?.() === false;

export function setAsleep(on: boolean): void {
  if (on === asleep) return;
  asleep = on;
  show(current);
}

/**
 * A fight begun, or an event waiting on the captain (a distress call, a salvage), while the terminal is out of sight: it
 * opens itself at the station that answers it, Sensors for a fight, Piloting for an event (the user's, 15 December
 * 2026). Once for each: closed again while it lasts, it stays closed.
 */
let calledFor: Tab | null = null;

export function callCaptain(g: GameState): void {
  const need: Tab | null = g.ship.combat && !g.ship.combat.outcome ? "sensors" : g.ship.event ? "piloting" : null;
  if (need === calledFor) return;
  calledFor = need;
  if (!need || !asleep) return;
  if (embedded) parent.postMessage({ openStation: need }, "*");
  else window.traveller?.openTerminal(need, true);
}

/** A station, or the Settings tab. */
export type Tab = StationId | "settings";

export let current: Tab | null = null;

/** The player changed station here: show it, and turn the bridge view to its console. */
export function switchTo(id: StationId): void {
  show(id);
  if (embedded) parent.postMessage({ lookAt: id }, "*");
  else window.traveller?.stationShown(id);
}

/** Whether the station being shown was just opened (not redrawn in place). */
export let freshShow = true;

/**
 * Show a station. Redrawing the one already shown (after a purchase, a tick
 * of the clock) keeps where each of its panels was scrolled to.
 */
export function show(id: Tab | null): void {
  freshShow = id !== current;
  // The ship picked at Piloting (on its map, or targeted) is the one picked at Sensors, and back again (the user's,
  // 14 December 2026: a ship targeted at Piloting wasn't targeted at Sensors).
  if (id === "sensors" && current === "piloting" && S.game) {
    const tg = S.game.ship.target, pick = V.pilotContact ?? (tg?.at === S.game.at ? tg.id : null);
    if (pick) V.sensorsTarget = pick;
  } else if (id === "piloting" && current === "sensors" && V.sensorsTarget) V.pilotContact = V.sensorsTarget;
  if (freshShow) heldMessage = null;
  const scrollers = "section, aside";
  const kept = id === current ? [...content.querySelectorAll<HTMLElement>(scrollers)].map((e) => e.scrollTop) : [];
  showStation(id);
  if (heldMessage) putMessage(heldMessage.text, heldMessage.bad);
  if (kept.length) [...content.querySelectorAll<HTMLElement>(scrollers)].forEach((e, i) => { if (kept[i]) e.scrollTop = kept[i]!; });
}

function showStation(id: Tab | null): void {
  current = id;
  V.tickPanel = null;
  unmount?.();
  unmount = null;
  content.className = "";
  content.innerHTML = "";
  for (const b of tabs.querySelectorAll<HTMLButtonElement>("button")) {
    b.setAttribute("aria-current", String(b.dataset.station === id));
  }
  if (asleep) return;
  if (!id) {
    content.className = "standby";
    content.textContent = "Standby · choose a station on the bridge";
    return;
  }
  if (id === "settings") {
    content.style.setProperty("--c", SETTINGS_INK);
    unmount = PANELS.settings();
    return;
  }
  content.style.setProperty("--c", station(id).colour);
  const ended = S.game?.ship.ended;
  if (ended) {
    content.className = "standby";
    // A court's sentence names the court; a fight, the system it was fought in (playtest: "1626's court" for a ship destroyed).
    content.innerHTML = `<div>${esc(endText(ended, (hex) => S.universe?.byHex.get(hex)?.name))}. The ship's story ends here.<br>
      <span class="m">Start a new game, or load a saved one, under Settings (0).</span></div>
      <section class="last-log"><h3>The ship's log</h3><ol class="log full">${(S.game!.ship.log ?? []).map((l) => logLine(l, esc)).join("")}</ol></section>`;
    return;
  }
  const repo = S.game?.ship.repossessed;
  if (repo) {
    content.className = "standby";
    content.innerHTML = `<div>The bank repossessed the ship at ${esc(repo.where)} on ${repo.date}.<br>
      <span class="m">It sold for ${cr(repo.sale)} against ${cr(repo.debt)} owed. Choose another ship under Settings (0) to go on.</span></div>`;
    return;
  }
  if (S.game?.ship.jump && S.universe) {
    // Nothing to do at any station in jump space but wait.
    content.className = "standby";
    const to = S.universe.byHex.get(S.game.ship.jump.to);
    content.innerHTML = `<div>In Jump Space · emerging at ${esc(to?.name ?? S.game.ship.jump.to)}<br><span id="jumpleft"></span></div>`;
    V.tickPanel = () => {
      const el = content.querySelector("#jumpleft"), j = S.game?.ship.jump;
      if (el && j) el.textContent = `${Math.round(j.hours * (1 - jumpProgress(j)))} hours to go`;
    };
    V.tickPanel();
    return;
  }
  if (!S.universe || !S.game) {
    content.className = "standby";
    content.textContent = V.universeNote;
    return;
  }
  unmount = PANELS[id]();
}

/**
 * A message at the top of the panel showing: what came of something done there, or (bad) why it couldn't be done.
 * It stays until dismissed or the panel is drawn again. The terminal's one way of saying so, in place of alert boxes.
 */
export function showMessage(text: string, bad = true, held = false): boolean {
  heldMessage = held ? { text, bad } : null;
  return putMessage(text, bad) && !asleep;
}

/** What a rule came to, put to use; or, where it gave a sentence instead, why it can't be done shown. True: it was done. */
export function did<T extends object>(r: T | string, use: (r: T) => void): boolean {
  if (typeof r === "string") { showMessage(r); return false; }
  use(r);
  return true;
}

/** A rule's outcome written, the crew's record with it where it changed that; or why not shown. True: it was done. */
export const written = (r: GameState | { g: GameState; crew?: CrewMember[] } | string): boolean =>
  did(r, (x) => { if ("g" in x) { if (x.crew) S.crew = x.crew; writeGame(x.g, x.crew); } else writeGame(x); });

/**
 * A message kept through the panel's redrawing (showMessage `held`), until OK or another station: what came of work
 * that fast-forwards, whose redraws wiped it (the user's, 12 December 2026: a salvage told nothing).
 */
let heldMessage: { text: string; bad: boolean } | null = null;

function putMessage(text: string, bad: boolean): boolean {
  const panel = content.querySelector<HTMLElement>(".panel-body") ?? content.querySelector<HTMLElement>(".side");
  if (!panel) return false;
  panel.querySelector(":scope > .msg")?.remove();
  const p = document.createElement("p");
  p.className = bad ? "msg bad" : "msg";
  p.innerHTML = `<span></span><button type="button" class="small">OK</button>`;
  p.querySelector("span")!.textContent = text;
  p.querySelector("button")!.addEventListener("click", () => { p.remove(); heldMessage = null; });
  panel.prepend(p);
  panel.scrollTop = 0;
  return true;
}
