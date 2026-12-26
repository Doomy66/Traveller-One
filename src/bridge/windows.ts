/**
 * The terminal beside the bridge: over it as a pop-up, or in a window of its own; and what passes between the two.
 */
import { type StationId } from "../shared/stations";
import { UNIVERSE_REV_KEY, SHIP_KEY, NEW_GAME_KEY } from "../shared/keys";
import { readSettings } from "../shared/settings";
import { canvas, overlay, overlayFrame, view } from "./page";
import { readGame } from "../shared/store";
import { APP_PARAM, serveApp } from "../shared/appfiles";

let secondScreen: Promise<boolean> | null = null;

/**
 * The terminal over the bridge (the pop-up): loaded once and kept, shown or hidden, not unloaded while it is the
 * terminal in use. It runs the game's rules (encounters, upkeep, arrivals: terminal/main.ts) whether it is seen or not
 * (the review, 15 December 2026: with it closed, a trip met nothing and the bank, the doctor and the port waited).
 */
let popUpWant: { station: StationId | "settings" | null; open: boolean } = { station: null, open: false };
/** Whether the pop-up's page has loaded; and a station chosen before it had, to be told once it has. */
let popUpReady = false, popUpOwed: StationId | "settings" | null = null;
export function popUp(station: StationId | "settings" | null, open: boolean): void {
  popUpWant = { station, open };
  overlay.hidden = !open;
  if (!overlayFrame.getAttribute("src")) overlayFrame.src = `terminal.html?${station ? `station=${station}&` : ""}embedded=1${window.traveller ? `&${APP_PARAM}` : ""}`;
  else if (popUpReady) overlayFrame.contentWindow?.postMessage({ terminal: popUpWant }, "*");
  else popUpOwed = station;
  if (open) overlayFrame.focus();
}
/** The terminal in a window of its own now (the settings changed): the pop-up's goes, so one terminal runs the rules. */
function dropPopUp(): void {
  overlay.hidden = true;
  overlayFrame.removeAttribute("src");
  popUpReady = false; popUpOwed = null;
}

/** A station opened: the view turned to its console, and the terminal at it, where the settings want it. */
export async function openStation(id: StationId): Promise<void> {
  view?.at(id);
  // Where the settings want the terminal: its own window (on a second monitor, or
  // always), or a pop-up over the bridge.
  const mode = readSettings().terminal;
  if (window.traveller && mode !== "popup") {
    secondScreen ??= window.traveller.hasSecondScreen();
    if (mode === "window" || await secondScreen) {
      dropPopUp();
      window.traveller.openTerminal(id, mode === "window");
      return;
    }
  }
  window.traveller?.closeTerminal();
  // The pop-up: the terminal takes over the main screen.
  popUp(id, true);
}

/** The pop-up closed: hidden, its terminal still running the rules. */
export function closeOverlay(): void {
  popUp(null, false);
  canvas.focus();
}

/** What the terminal and the settings tell this window, and the terminal loaded where the settings want it. */
export function startTerminal(): void {
  // A new ship or universe, chosen on the terminal's Settings tab: start again from it.
  window.addEventListener("storage", (e) => { if (e.key === SHIP_KEY || e.key === UNIVERSE_REV_KEY || e.key === NEW_GAME_KEY) location.reload(); });

  // The app's files and dialogs, for the pop-up, which can't reach them itself.
  serveApp(() => overlayFrame.contentWindow);
  // What the pop-up's terminal says, and nobody else.
  window.addEventListener("message", (e) => {
    if (e.source !== overlayFrame.contentWindow) return;
    // Loaded (or reloaded itself): whether it is in sight. Its station it keeps.
    if (e.data === "terminal-ready") {
      overlayFrame.contentWindow?.postMessage({ terminal: { station: popUpOwed, open: popUpWant.open } }, "*");
      popUpReady = true; popUpOwed = null;
    }
    if (e.data === "close-terminal") closeOverlay();
    const { openStation: call, lookAt } = (e.data ?? {}) as { openStation?: StationId; lookAt?: StationId };
    // Calling the captain (a fight, an event waiting): it opens at that station.
    if (call) void openStation(call);
    if (lookAt) view?.at(lookAt);
  });

  // At the start, the terminal loaded where the settings want it, so its rules run from the first: its own window on a
  // second monitor; on one monitor, its own window hidden until a station is chosen (set to a window), or the pop-up
  // hidden. A new game (no game yet) is set up as main() has it.
  void (async () => {
    const mode = readSettings().terminal;
    if (window.traveller && mode !== "popup") {
      secondScreen = window.traveller.hasSecondScreen();
      if (await secondScreen) { window.traveller.openTerminal(null); return; }
      if (mode === "window") { if (readGame()) window.traveller.openTerminal(null, true, true); return; }
    }
    if (readGame() && !overlayFrame.getAttribute("src")) popUp(null, false);
  })();

  window.traveller?.onStation((id) => {
    // Only reaches the bridge when there is no second window.
    popUp(id, true);
  });
  // The terminal switched station itself (its tabs or keys): face that console.
  window.traveller?.onLookAt((id) => view?.at(id));
  overlay.addEventListener("click", (e) => { if (e.target === overlay) closeOverlay(); });
}
