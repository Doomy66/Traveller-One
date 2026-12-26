/**
 * The ship's log past its newest LOG_KEEP entries (the user's ruling, 14 December 2026: in the mining playtest 500
 * entries covered only 145 days). The save (localStorage) is written several times a second, so it keeps the newest
 * 500; writeGame moves the rest here, to IndexedDB, where nothing is lost and the save stays small. The Ship's log tab
 * pages back through it and searches it.
 *
 * Each entry is keyed by its game (the crew seed) and its number in the whole log, the oldest 0 (ShipState
 * logArchived counts those moved): the two windows writing the same overflow write the same keys, so nothing is
 * kept twice.
 */
export const LOG_KEEP = 500;

/** How far a log may grow between writes before anything is dropped (a long fast-forward's lines): writeGame archives the rest. */
export const LOG_CAP = 5000;

/** The log with lines put on top, dated already; the oldest past the cap go (archiveLog has them by then). */
export const logWith = (log: readonly string[] | undefined, ...dated: string[]): string[] => [...dated, ...(log ?? [])].slice(0, LOG_CAP);

const DB = "traveller1.log", STORE = "entries";

interface Entry { game: number; n: number; line: string }

let opened: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: ["game", "n"] });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { opened = null; reject(r.error); };
  });
  return opened;
}

/** The first `count` lines of a game's archive: the save's own (logArchived). Any past it are from play since gone back on (an older save loaded). */
const range = (game: number, count: number) => IDBKeyRange.bound([game, 0], [game, count - 1]);

/** Keep log lines, oldest first, numbered from `from`. Not waited for in play: a failure loses only those lines, as the cap did. */
export function archiveLog(game: number, from: number, oldestFirst: readonly string[]): Promise<void> {
  if (!oldestFirst.length || typeof indexedDB === "undefined") return Promise.resolve();
  return db().then((d) => new Promise<void>((resolve, reject) => {
    const s = d.transaction(STORE, "readwrite").objectStore(STORE);
    oldestFirst.forEach((line, i) => s.put({ game, n: from + i, line } satisfies Entry));
    s.transaction.oncomplete = () => resolve();
    // Out of room as it ends, it only aborts.
    s.transaction.onerror = s.transaction.onabort = () => reject(s.transaction.error);
  })).catch((e) => console.warn("[log] couldn't archive", oldestFirst.length, "lines:", e));
}

/** Archived lines of the save's `count`, newest first: `skip` the newest, then up to `limit`; and how many there are in all. */
export async function archivedLog(game: number, count: number, skip: number, limit: number): Promise<{ lines: string[]; total: number }> {
  if (typeof indexedDB === "undefined" || count <= 0) return { lines: [], total: 0 };
  const d = await db();
  return new Promise((resolve, reject) => {
    const s = d.transaction(STORE, "readonly").objectStore(STORE);
    const lines: string[] = [];
    let total = 0, skipped = false;
    const c = s.count(range(game, count));
    c.onsuccess = () => { total = c.result; };
    const r = s.openCursor(range(game, count), "prev");
    r.onsuccess = () => {
      const cur = r.result;
      if (!cur || lines.length >= limit) { resolve({ lines, total }); return; }
      if (!skipped && skip > 0) { skipped = true; cur.advance(skip); return; }
      lines.push((cur.value as Entry).line);
      cur.continue();
    };
    r.onerror = () => reject(r.error);
  });
}

/** All of a game's archive, oldest first, to go in a saved game's file; none if it can't be read. */
export const wholeArchive = (game: number, count: number): Promise<string[]> =>
  archivedLog(game, count, 0, Infinity).then((r) => r.lines.reverse(), () => []);

/** Archived lines of the save's `count` containing `q` (any case), newest first, up to `limit`. */
export async function searchArchive(game: number, count: number, q: string, limit = 500): Promise<string[]> {
  if (typeof indexedDB === "undefined" || !q.trim() || count <= 0) return [];
  const d = await db(), needle = q.trim().toLowerCase();
  return new Promise((resolve, reject) => {
    const out: string[] = [];
    const r = d.transaction(STORE, "readonly").objectStore(STORE).openCursor(range(game, count), "prev");
    r.onsuccess = () => {
      const cur = r.result;
      if (!cur || out.length >= limit) { resolve(out); return; }
      const line = (cur.value as Entry).line;
      if (line.toLowerCase().includes(needle)) out.push(line);
      cur.continue();
    };
    r.onerror = () => reject(r.error);
  });
}
