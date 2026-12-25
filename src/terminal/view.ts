/**
 * What the player has picked and where each station was left, where more than one of them reads or sets it: kept while a
 * station is drawn again or left and come back to, and never saved. What only one station minds is in its own file.
 */
export type CommsPanel = "market" | "black" | "freight" | "passengers" | "yard";
export type AdminTab = "accounts" | "crew" | "kit" | "law" | "log" | "help";

export const V: {
  /** What the universe's loading is doing (a first run fetches the sector: universe.ts), shown until it is read. */
  universeNote: string;
  /** Called a few times a second while a trip is under way, to update the panel's countdown. */
  tickPanel: (() => void) | null;
  /** A place picked elsewhere (a mission's, on Contacts) for Astrogation to open on, once. */
  astroFocus: string | null;
  /** Where the last course of more than one jump goes (a hex): its last jump stays on Comms' Route. */
  longCourseTo: string | null;
  /** The ship picked on Piloting's map (a contact's id). */
  pilotContact: string | null;
  /** Another system Piloting is showing (a hex), looked at from afar; null for the ship's own. */
  pilotView: string | null;
  /**
   * The body the Planet tab shows (its key, in the system at hex `at`): the last clicked there or on Piloting's map. A
   * course set drops it (helm.ts): none, the tab follows the ship, to where she is bound or where she is.
   */
  planetPick: { at: string; body: string } | null;
  /** The outcome of the last encounter settled (salvage found, a rescue's reward), shown at Piloting until dismissed. */
  eventResult: { title: string; lines: string[]; until?: number; work?: string; hours?: number; find?: string } | null;
  /** Which of the Comms panels is shown. */
  commsPanel: CommsPanel;
  /** The mission or offer picked on Contacts, shown in full in the right panel (a patron's id). */
  missionPick: string | null;
  /** The contact picked on the Sensors plot; and her answer if we hailed her. */
  sensorsTarget: string | null;
  sensorsHail: { id: string; text: string; when: string } | null;
  /** Sensors' main view: the range plot, the list of the system's traffic... */
  sensorsSheet: "plot" | "traffic" | "training" | "planet" | "belt" | "port" | "lastfight";
  /** Admin's tab. */
  adminTab: AdminTab;
  /**
   * Settings' tab (the user's, 28 November 2026): Preferences, the game itself (ship, date, place, funds, saves, a new
   * game), and About, shown once when a new game has been set up.
   */
  settingsTab: "prefs" | "game" | "about";
} = {
  universeNote: "Reading the universe…", tickPanel: null, astroFocus: null, longCourseTo: null, pilotContact: null, pilotView: null, planetPick: null, eventResult: null,
  commsPanel: "market", missionPick: null, sensorsTarget: null, sensorsHail: null, sensorsSheet: "plot", adminTab: "accounts", settingsTab: "prefs",
};
