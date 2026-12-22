export type StationId = "astrogation" | "piloting" | "comms" | "sensors" | "engineering" | "admin";

export interface Station {
  id: StationId;
  label: string;
  key: string;
  colour: string;
}

export const STATIONS: Station[] = [
  { id: "astrogation", label: "Astrogation", key: "1", colour: "#5fd4ff" },
  { id: "piloting", label: "Piloting", key: "2", colour: "#7dffb0" },
  { id: "comms", label: "Comms", key: "3", colour: "#ffc96b" },
  { id: "sensors", label: "Sensors", key: "4", colour: "#ff6b6b" },
  { id: "engineering", label: "Engineering", key: "5", colour: "#c99bff" },
  // Not a console on the bridge: the crew roster and the ship's business.
  { id: "admin", label: "Admin", key: "6", colour: "#d6dde6" },
];

export function station(id: StationId): Station {
  return STATIONS.find((s) => s.id === id)!;
}

/** Exposed by electron/preload.cjs; undefined in a plain browser. */
export interface TravellerBridge {
  hasSecondScreen(): Promise<boolean>;
  /** The PlanetHex .sector or .subsector document the game is played in, or null where the default file isn't there. */
  readUniverse(): Promise<{ path: string; text: string } | null>;
  /**
   * Open a station in the terminal window; `anyScreen` opens the window on the main monitor if there is no second;
   * `hidden` opens it out of sight (its rules running), or leaves it as it is if it is open already.
   */
  openTerminal(station: StationId | null, anyScreen?: boolean, hidden?: boolean): void;
  /** Close the terminal window, if it is open. */
  closeTerminal(): void;
  onStation(callback: (station: StationId) => void): void;
  /** Tell the bridge the terminal switched to this station by itself. */
  stationShown(station: StationId): void;
  /** The terminal window shown or hidden (closing it only hides it): told to the terminal itself. */
  onShown(callback: (shown: boolean) => void): void;
  /** On the bridge: the terminal switched station; turn to face it. */
  onLookAt(callback: (station: StationId) => void): void;
  /** Save a game's text to a file the player picks (Documents\TravellerOne by default); the path, or null if cancelled. */
  saveGame(text: string, name: string): Promise<string | null>;
  /** A saved game the player picks, or null if cancelled. */
  loadGame(): Promise<{ path: string; text: string } | null>;
  /** Save a crew member as a Char-Gen file the player picks; the path, or null if cancelled (an app started before this was added hasn't it). */
  saveCharacter?(text: string, name: string): Promise<string | null>;
  /** Char-Gen files in a folder beside the saved game at `gamePath`, "<its name>.chargen", replacing those there; the folder. */
  saveCharGen?(gamePath: string, files: { name: string; text: string }[]): Promise<string>;
  /** Open a crew member's Char-Gen file in Char-Gen, in a window of the game's; `key` says who they are here. */
  editInCharGen?(text: string, key: string): Promise<boolean>;
  /** A character saved in that Char-Gen window: who it was sent for, and the file's text. */
  onCharGenReturned?(callback: (r: { key: string; text: string }) => void): void;
  /** Open the ship's design (a .ship file's text) in the Ship Designer, in a window of the game's. */
  editInShipDesigner?(text: string, name: string): Promise<boolean>;
  /** The design saved in that window: the text that was sent (`key`), and the text saved. */
  onShipReturned?(callback: (r: { key: string; text: string }) => void): void;
  /** Open PlanetHex or CharGen in the system's browser (an app started before this was added hasn't it). */
  openApp?(which: SisterApp): void;
  /** A later release of the game on GitHub, asked for once (null: none, offline, or run from source). */
  checkUpdate?(): Promise<UpdateInfo | null>;
  /** Open the later release's notes, or the download for this copy (installer or portable), in the system's browser. */
  openUpdate?(which: "notes" | "download"): void;
}

/** A later release than this copy: its version, this copy's, and whether this copy is the portable .exe. */
export interface UpdateInfo { version: string; current: string; portable: boolean }

/** The sister apps the game is built on, published on GitHub Pages. */
export const SISTER_APPS = {
  planethex: { name: "PlanetHex", url: "https://doomy66.github.io/PlanetHex/" },
  chargen: { name: "CharGen", url: "https://doomy66.github.io/Traveller-Char-Gen/" },
} as const;
export type SisterApp = keyof typeof SISTER_APPS;

declare global {
  interface Window {
    traveller?: TravellerBridge;
  }
}
