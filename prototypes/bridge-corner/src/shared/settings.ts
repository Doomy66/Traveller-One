/**
 * The player's settings. There is no settings menu yet (it is on the to-do
 * list); until there is, these are the defaults, kept where the menu will
 * read and write them.
 */
export interface Settings {
  /** Which jump-space style a jump shows: 0 Vortex, 1 Ink, 2 Membrane, or -1 for a random one each jump. */
  jumpStyle: number;
}

const KEY = "traveller1.settings";
const DEFAULTS: Settings = { jumpStyle: 1 };

export function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writeSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // No storage: settings last only this session.
  }
}
