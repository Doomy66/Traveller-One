export type StationId = "astrogation" | "piloting" | "comms" | "gunnery" | "engineering";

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
  { id: "gunnery", label: "Gunnery", key: "4", colour: "#ff6b6b" },
  { id: "engineering", label: "Engineering", key: "5", colour: "#c99bff" },
];

export function station(id: StationId): Station {
  return STATIONS.find((s) => s.id === id)!;
}

/** Exposed by electron/preload.cjs; undefined in a plain browser. */
export interface TravellerBridge {
  hasSecondScreen(): Promise<boolean>;
  /** The PlanetHex .sector or .subsector document the game is played in. */
  readUniverse(): Promise<{ path: string; text: string }>;
  openTerminal(station: StationId): void;
  onStation(callback: (station: StationId) => void): void;
  /** Tell the bridge the terminal switched to this station by itself. */
  stationShown(station: StationId): void;
  /** On the bridge: the terminal switched station; turn to face it. */
  onLookAt(callback: (station: StationId) => void): void;
}

declare global {
  interface Window {
    traveller?: TravellerBridge;
  }
}
