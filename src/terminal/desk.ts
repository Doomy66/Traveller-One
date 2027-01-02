/**
 * What Sensors' tabs share.
 */
import type { Contact } from "../shared/traffic";
import type { Charted, Site } from "../shared/sitejobs";
import type { Universe, World } from "../shared/universe";

/** A ship about, and where she is from ours: km east and north, and in all. */
export type Sighting = { c: Contact; dx: number; dy: number; km: number; known: boolean };

/** What Sensors' tabs work from: the panels they draw in, the ships about, and drawing it again. */
export interface Desk {
  u: Universe;
  here: World;
  /** The tab's page in the plot's place, the right-hand panel, and the strip under the plot. */
  sheet: HTMLElement;
  side: HTMLElement;
  status: HTMLElement;
  contacts: () => Sighting[];
  /** Stations in orbit near enough to plot, those jobs of ours are at and those on the charts, each from the ship as the contacts are. */
  stations: () => { q?: Site; c?: Charted; dx: number; dy: number; km: number }[];
  /** A ship picked (the one picked already, if none is given): marked on the plot, her reading shown. */
  pick: (id?: string | null) => void;
  showSide: () => void;
  /** The tabs, the page and the panels again. */
  redraw: () => void;
}
